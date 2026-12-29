# 图层元素稳定编号设计（2026-12-29）

关联：Gitee Issue `IL6SPA`。

## 背景与目标

图层面板中未设置自定义 `title` 的元素统一显示类型名（如多个「文本」），排查版式问题或与人沟通时无法快速指明具体元素。需要在同一类型元素上显示稳定编号（「文本 1」「文本 2」「文本 3」），并在图层面板、作用域面包屑、选中图层的 AI 提示词等位置保持同一口径。

目标：

- 同类元素绑定稳定序号；删除元素后其余元素编号不重排，沟通时引用不漂移。
- 自定义 `title` 优先，已命名图层不被覆盖。
- 旧模板零迁移：打开旧模板即可显示编号；修改并保存时自动补齐稳定序号。
- 只影响设计态展示，不改变模板渲染结果、预览打印、服务端 PDF 与桌面静默打印产出。

## 已确认口径

1. **方案 1：元素级 `options.layerNo` + 按类型取号**。新增可选正整数字段 `options.layerNo`，作为纯设计态元数据。
2. **取号规则**：新元素（含复制/粘贴产生的副本）取同类型当前最大号 + 1；删除元素不重排、不复用该号；删除同类型最大号后再新建可能复用该号（可接受，避免模板级计数器）。
3. **编号范围**：全模板按元素类型统一号池，含嵌套子元素与表格单元格内子元素，保证「文本 3」在全模板唯一。表格单元格中间节点继续显示「单元格 (行,列)」，不参与类型编号。
4. **旧模板兜底**：加载时在内存按模板顺序为缺失 `layerNo` 的元素临时分配；首次结构性修改或保存/导出时一次性回写全模板。
5. **显示格式**：`{类型名} {序号}`，三语走 `core/i18n` 带参数译文，不硬编码「文本」。

## 非目标

- 不改模板 JSON 的渲染语义，不新增模板级计数器字段，不做历史模板批量迁移。
- 不覆盖用户自定义 `title`，不把编号写入画布出纸内容或 AI 提示词以外的模板文案。
- 不实现元素右键菜单的新增/删除快捷入口。

## 方案选择

比较过三种方案：

1. **按当前列表连续重排**：渲染时按显示顺序编号，零模板改动，但删除后序号前移，跨人沟通易指向错误元素。不满足稳定诉求。
2. **元素级 `options.layerNo` + 按类型取号（采用）**：编号绑定元素、删除不重排，旧模板按需兜底，字段与改动面最小。
3. **元素级 `options.layerNo` + 模板级 `layerSequence` 计数器**：严格禁止复用已删编号，但多一个顶层字段与序列化维护点；「永不复用」非硬需求。

选择方案 2。

## 设计

### 1. 字段与契约

- 元素 `options.layerNo`：正整数，纯设计态元数据；三端渲染忽略。
- `packages/contract/src/option-meta.ts` 登记 `layerNo: { kind: 'count', min: 1 }`，使 `createElementOptionsSchema`（`packages/contract/src/schema/element.ts:249`）按正整数校验；`catchall(z.unknown())` 保证旧模板不因缺字段报错。
- `packages/core/src/designer/plugins/runtime-fields.ts` 的 `RUNTIME_OPTION_FIELDS` 不含 `layerNo`，序列化时保留。

### 2. 统一补齐函数

在 `packages/canvas/src/core/` 新增纯函数（例如 `layer-numbering.ts`）：

```ts
/** 遍历单页全树（根层、页眉页脚、嵌套 children、表格单元格内 children），按类型号池补齐缺失的 layerNo。 */
export function ensureLayerNumbers(pages: TemplateData[]): void
```

- 遍历顺序：`collectLayerTree` 的模板顺序（页面顺序 → elements / header / footer → 嵌套 children / 单元格 children），保证兜底结果确定。
- 对缺失或非正整数 `layerNo` 的元素，按 `printElementType.type`（或 `type`）取号池 `max + 1` 写回 `options.layerNo`；已有合法值原样保留。
- 号池按页还是按多页模板共享：全模板共享（与「全模板按类型唯一」口径一致）。

### 3. 调用时机

- `toRuntimePool()`（`packages/canvas/src/core/store.ts:120`）：加载时调用 `ensureLayerNumbers([rt])`，旧模板打开即可显示编号，不改磁盘文件。
- `DesignerStore.emit(markDirty = true)`（`store.ts:249`）：在 `markDirty` 为真、通知订阅者之前调用 `ensureLayerNumbers(this.pages)`。所有新增、复制、粘贴、嵌套添加、导入等结构性变更都走此入口，因此新元素自动获得 `max + 1`，旧模板首次修改时自动补齐全模板编号。
- `DesignerStore.getTemplateJson()`（`store.ts:1970`）：序列化前再调用一次作为保存兜底，保证任何路径导出的模板都带编号。

### 4. 显示口径

- `layerLabel()`（`packages/canvas/src/shell/panels.ts:258`）：自定义 `title` 优先；否则取 `layerTypeLabel(layer, ctx)`，若 `layer.options.layerNo` 为合法正整数，拼接 `tr(ctx, 'panels.layerNumbered', { name: typeLabel, n: layerNo })`。
- 三语文案：`packages/core/src/i18n/messages/shell-zh.ts`、`shell-en.ts`、`shell-th.ts` 新增 `panels.layerNumbered`（中文「{name} {n}」，英文与泰文同构）。
- 统一显示入口 `layerLabel()` 供 `scopePathLabel`（`panels.ts:307`）、`layerAiPrompt`（`panels.ts:320`）、`rules-tab.ts:92,196`、`scope-stage.ts:33,45`、`container-props.ts:54,79` 复用。`scopePathLabel` 的容器节点（原 `elementDefinitions.k569/k570`）与 `tableLabelOf` 也改为走 `layerLabel`，使面包屑与图层面板编号一致；单元格位置仍用 `单元格(行,列)`。`elementTypeLabel` / `layerTypeLabel` 单独调用处（纯类型名，如提示文案）保持原语义。

### 5. 测试

- 新增单测覆盖：同类型多元素编号、自定义 title 优先、删除不重排、新增取 max+1、旧模板加载内存补齐与保存兜底、嵌套与表格单元格内元素参与号池、三语文案走 i18n。
- 回归 `npm test -w @worm-print-platform/canvas`、`npm test -w @worm-print-platform/contract`、`npm run verify:i18n`。
