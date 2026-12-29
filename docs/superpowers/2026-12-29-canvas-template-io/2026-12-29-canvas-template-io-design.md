# Canvas 内置模板导入 / 导出设计

- 关联 Issue：Gitee #IL4STE「评估是否在 canvas 当中增加导出模板和导入模板功能」
- 日期：2026-12-29
- 状态：已实施完成（2026-12-29）

## 1. 意图与原因

四个宿主 demo（Vue 3 / Vue 2 / React / jQuery）各自实现了一套几乎相同的模板 JSON 导入导出：拼版校验 + `getTemplateJson()` 格式化下载、`<input type="file">` + `FileReader` + 轻量结构校验 + 写回模板。Issue 建议在 `<print-designer>`（canvas）内置这两个按钮，并做成**两个独立配置**控制显隐，让接入方按需开启、不必重复实现文件级能力。

本次把导入导出的**模板抽象能力（API 接口）全部收口到 canvas**：canvas 内部按钮与四个 demo 顶栏按钮共用同一对 API；demo 保留自己的顶栏按钮，但不再自己实现导入导出逻辑。

## 2. 目标 / 非目标 / 反目标

**目标**
- canvas 暴露文件级 API：`exportTemplate(fileName?)` 与 `importTemplate(file: File)`。
- 工具栏新增「导入模板」「导出模板」两个按钮，各自有独立开关 `showImportTemplate` / `showExportTemplate`（对应 `show-import-template` / `show-export-template` attribute），默认 `true`。
- 两按钮属于**低优先级可收纳单元**：宽度不足时整体折叠进「更多」，与剪贴板等普通编辑单元同级，不享有「预览 / 保存」的常驻优先权。
- 四个 demo 保留顶栏按钮，改为调用 canvas API，删除 demo 侧重复实现。
- 宿主契约升 `MINOR` 至 `1.5.0`，三语（zh-CN / en-US / th-TH）文案与 `locale-keys.json` 同步。

**非目标**
- 不扩展导出格式（PDF / OFD / XLSX 仍由插件链路负责），本次只处理模板 JSON 文件。
- 不改动历史模板、不改变渲染与分页规则、不新增核心元素或插件。
- 不移除四个 demo 的顶栏「导入模板 / 导出模板」按钮。

**反目标**
- 不让存量宿主升级后工具栏出现无法关闭的意外变化（因此 4 个 demo 需显式关闭内置按钮以避免重复入口；非 demo 宿主默认显示两个按钮，可用两个独立开关关闭）。
- 不在宿主侧继续保留任何模板 JSON 的文件读写或结构校验副本。

## 3. 约束

- 遵循 `AGENTS.md`：分层单向依赖（`core → plugin-kit → canvas → 宿主`）；界面文案走 `core/i18n`，禁止硬编码中英文；单一真源，禁手改派生产物；最小实现与外科手术式修改；UTF-8 无 BOM。
- 宿主契约单一真源为 `packages/canvas/src/host-contract.ts`，`packages/canvas/src/__tests__/host-contract.spec.ts` 逐项对拍声明面与运行时；新增可观察面必须升 MINOR。
- 布尔开关沿用 `showPreview` / `showSave` 的既有口径：property setter 写 attribute 并 repaint；attribute 不进 `observedAttributes`，声明式挂载时按 `getAttribute(...) !== 'false'` 读取。
- 导入只接受经结构校验的模板 JSON，不得把任意对象灌入 `DesignerStore`；遵循安全铁律，不引入 `eval` / `new Function` 或未净化 HTML 注入。

## 4. 方案对比（Approaches）

| 方案 | 做法 | 取舍 | 结论 |
| --- | --- | --- | --- |
| A. 文件级 API（选定） | canvas 提供 `exportTemplate(fileName?)` 与 `importTemplate(file: File)`，内部完成校验、下载、读文件、结构校验、载入与事件派发；内部按钮与 demo 全部调用之 | 宿主零样板代码；API 绑定浏览器 `File` 与下载行为（canvas 本身即浏览器 Web Component） | **选定** |
| B. 纯数据 API | canvas 只提供 `exportTemplateJson()` / `importTemplateJson(textOrObject)`，文件读写留在宿主 | API 更纯易测，但 4 个 demo 仍需保留 `FileReader` / `Blob` 样板，违背「demo 不再自己实现」 | 否决 |
| C. 两层都暴露 | 纯数据 API + 文件级 API 并存 | 宿主最灵活，但契约面、文档与测试成本翻倍，超出 Issue 范围 | 否决 |

按钮位置对比：
- **右侧模板级操作区常驻**（曾评估）：折叠策略与「低优先级」要求冲突，否决。
- **可收纳单元 `.tb-ou[data-unit="template-io"]`（选定）**：插入在剪贴板单元与「更多」之间，两个按钮同进同出；注册 `TOOLBAR_UNITS`，`order: -1`（比现有单元都小，宽度不足时最先折叠），不设 `pinned`；不改变任何既有单元的 `order`，存量收纳顺序零影响。
- 拆成两个独立收纳单元：折叠时「更多」面板出现两组标题，偏碎，否决；两个按钮的显隐仍由两个独立开关各自控制。

## 5. 已确定的设计

### 5.1 工具栏线框效果

宽度充足（无单元被收纳，「更多▾」隐藏）：
```
┌──────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ ▤ 编辑模板 │ ↶ ↷ │ ＋插入▾ │ 格式栏(格式刷/边框/颜色/对齐/样式/字体) │ 排列▾ 视图▾ │ ⤢ −100% + │ ⧉ ⎘ 🗑 │ 导入模板 │ 导出模板 │  ⇢  │ ? │ 预览 │ 保存 │
└────────────┴─────┴────────┴───────────────────────────────────────┴────────────┴───────────┴────────┴──────────┴──────────┴────┴───┴──────┴──────┘
                                                                                            └── .tb-ou[data-unit=template-io] ──┘
```

宽度不足（该单元被搬进「更多」，行内消失；点击「更多▾」展开）：
```
┌───────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ ▤ 编辑模板 │ ↶ ↷ │ ＋插入▾ │ 格式栏(…) │ 排列▾ 视图▾ │ ⤢ −100% + │ ⧉ ⎘ 🗑 │ 更多▾ │  ⇢  │ ? │ 预览 │ 保存 │
└────────────┴─────┴────────┴───────────┴────────────┴───────────┴────────┴──────┴────┴───┴──────┴──────┘
                                                                            └─ 点击展开 ↓
                                      ┌─────────────────────────────────────────────┐
                                      │ 模板文件                                    │
                                      │  ┌────────────┐  ┌────────────┐             │
                                      │  │ 导入模板    │  │ 导出模板    │             │
                                      │  └────────────┘  └────────────┘             │
                                      │ ─────────────────────────────────────────── │
                                      │ 剪贴板 / 排列与视图 …（其余被收纳单元按序）  │
                                      └─────────────────────────────────────────────┘
```

按钮样式使用与「预览」同档的次按钮风格（`.btn-secondary` 或等价轻量按钮），「保存」仍是唯一 `.btn-primary` 主按钮；不新增图标，避免图标清单派生改动。

### 5.2 开关（两个独立配置）

| property | attribute | 默认值 | 隐藏写法 |
| --- | --- | --- | --- |
| `showImportTemplate` | `show-import-template` | `true` | `show-import-template="false"` 或 `el.showImportTemplate = false` |
| `showExportTemplate` | `show-export-template` | `true` | `show-export-template="false"` 或 `el.showExportTemplate = false` |

- 只影响按钮出图；`exportTemplate()` / `importTemplate(file)` 两个 API 与 `loadTemplate()` 等旁路不受影响（对齐 `showSave` 与 `save()` 的既有口径）。
- 两者都为 `false` 时 `.tb-ou[data-unit="template-io"]` 整单元不渲染。

### 5.3 API 签名与行为

在 `packages/canvas/src/print-designer.ts` 的宿主 API 区新增：

```ts
/** 拼版校验后导出当前模板 JSON 文件；校验失败返回 undefined */
exportTemplate(fileName?: string): string | undefined
/** 读取并校验本地模板 JSON 文件、载入画布；失败提示并返回 undefined */
importTemplate(file: File): Promise<TemplateData | MultiPageTemplateData | undefined>
```

**`exportTemplate(fileName?)`**
1. 与 `save()` 同口径执行 `validateTemplate()`；有错时 `window.alert(issues[0].message)`、`this.state.propTab = 'page'`、`this.repaint()`，返回 `undefined`。不做几何裁切 confirm（导出 JSON 备份不涉及出纸，保持与 demo 原行为一致）。
2. 取当前模板 JSON，格式化为 2 空格缩进的 `JSON.stringify(..., null, 2)`。
3. 默认文件名 `template-${Date.now()}.json`；传入 `fileName` 时覆盖（非 `.json` 后缀由调用方负责）。
4. 通过 `Blob` + `URL.createObjectURL` + 临时 `<a download>` 触发下载，随后 `URL.revokeObjectURL`。
5. 派发 `template-export` 事件（detail 为模板 JSON 字符串，`bubbles + composed`），返回该 JSON 字符串。

**`importTemplate(file: File)`**
1. 用 `FileReader.readAsText(file)` 读取；读取失败提示 `templateIo.readFailed`，返回 `undefined`。
2. `JSON.parse` 失败提示 `templateIo.invalidJson`，返回 `undefined`。
3. 结构校验（沿用 demo 既有口径）：接受单页模板（`paperSize` 字符串、`margins` 对象、`elements` 数组），或 `{ pages: [...] }` 多页 wrapper（`pages` 非空且每项都是完整单页模板）；不合法提示 `templateIo.invalidStructure`，返回 `undefined`。
4. 成功则走 `this.applyTemplate(data)`（内部 `store.loadTemplate` 负责 `stripRuntimeOptionFields`、重置选区与记录历史，并 `syncFontFace()`）。
5. 取 `this.currentTemplateJson()` 作为载入后的模板结果，派发 `template-import` 事件（detail 为该模板 JSON 字符串，`bubbles + composed`），并返回该模板对象。
6. 错误提示统一用 `window.alert` 与 `save()` 口径一致（不复用 `showScopeNotice` 作用域浮层）。

### 5.4 事件与宿主契约

`packages/canvas/src/host-contract.ts` 升 `1.4.0 → 1.5.0`：
- `PRINT_DESIGNER_BOOLEAN_ATTRIBUTES` 增 `show-import-template`、`show-export-template`。
- `PrintDesignerProperties` 与 `PRINT_DESIGNER_PROPERTY_NAMES` 增 `showImportTemplate`、`showExportTemplate`。
- `PrintDesignerMethods` 与 `PRINT_DESIGNER_METHODS` 增 `exportTemplate`、`importTemplate`。
- `PrintDesignerEventMap` 增 `template-import: string`、`template-export: string`（与 `save` / `preview` 一致的模板 JSON 字符串载荷）；`PRINT_DESIGNER_EVENT` 与 `PRINT_DESIGNER_EVENTS` 同步。
- `packages/canvas/src/__tests__/host-contract.spec.ts` 的版本断言更新为 `1.5.0`，增加两个 property / 方法 / 事件的对拍覆盖。

### 5.5 模块改动清单

| 文件 | 改动 |
| --- | --- |
| `packages/canvas/src/host-contract.ts` | 契约升 1.5.0，声明两个开关、两个方法与两个事件 |
| `packages/canvas/src/print-designer.ts` | 两个 setter、ctx 传参、`fire` 新增 `'import-template'` / `'export-template'` 分支、两个 API 方法与事件派发 |
| `packages/canvas/src/shell/controls.ts` | `ShellCtx` 增 `showImportTemplate`、`showExportTemplate` |
| `packages/canvas/src/shell/toolbar.ts` | 在 clipboard 与 `renderMoreGroup` 之间插入 `.tb-ou[data-unit="template-io"]`，两个次按钮各绑独立开关 |
| `packages/canvas/src/shell/toolbar-overflow.ts` | `TOOLBAR_UNITS` 增 `{ id: 'template-io', order: -1, labelKey: 'toolbarOverflow.templateIo' }` |
| `packages/canvas/src/vue3/PrintDesigner.ts` | props 增两个布尔开关并 watch 同步；`PrintDesignerExpose` 增 `exportTemplate` / `importTemplate` 委托实现 |
| `packages/core/src/i18n/messages/shell-{zh,en,th}.ts` | 新增按钮文案、提示浮层分组标题与三类导入失败提示，走语义键 |
| `packages/core/src/i18n/locale-keys.json` | `npm run i18n:keys -w @worm-print-platform/core` 重建 |
| 4 个 demo 顶栏与 `<print-designer>` 接线 | 显式 `show-import-template="false"` / `show-export-template="false"`；`onExportTemplate`、`@save` 的下载与 `onImportTemplate` 全改调 canvas API；删除 `downloadTemplateFile` / `isTemplateLike` / `isSingleTemplateLike` / `FileReader` 副本 |
| 相关 README / 宿主契约文档 | 同步两个开关、两个方法与两个事件的说明（只改直接相关段落，不做大范围文档重构） |

### 5.6 Demo 接线口径

四个 demo（Vue 3 / Vue 2 / React / jQuery）共同改造：
- `<print-designer>` 上写 `show-import-template="false" show-export-template="false"`，保留宿主顶栏按钮，避免两组重复入口。
- `onExportTemplate` 调用 `designer.exportTemplate()`；`@save` 回调中的演示下载同样改调 `exportTemplate()`（彻底移除 demo 侧 `downloadTemplateFile`）。
- `onImportTemplate(event)` 从 `input.files?.[0]` 取文件、清空 `input.value`，调用 `designer.importTemplate(file)`；成功后用返回模板同步宿主 `templateData`、清 `currentSample`、调 `syncDesigner()`；失败则返回、不改动宿主状态。
- 导入不再由 demo 自己做结构校验或 `alert`；错误提示由 canvas API 统一输出。

## 6. 验证矩阵

1. `npm run build -w @worm-print-platform/canvas`（含 styles / icons / vue3 门面 / tsc）。
2. `npm run test -w @worm-print-platform/canvas`：覆盖工具栏两开关独立显隐、宽窄屏折叠进「更多」、API 导出下载与拼版失败、API 导入成功与三类失败、事件载荷、契约 `1.5.0`、Vue 3 门面 expose。
3. `npm run verify:i18n`、`npm run test:tokens`。
4. 真实 Chromium 验收：宽屏行内显示、窄屏折叠进「更多」并展开可见、两个开关分别关闭、导入导出闭环（含非法 JSON 提示）。
5. 四个 demo 的现有验证脚本（如 `node demos/scripts/verify-demo.mjs`、`verify-business-scenarios.mjs`）通过，确认宿主顶栏按钮仍可用且不再包含重复实现。

## 7. 留给实施者的判断

- 导入成功后的宿主状态同步优先走 API 返回值；事件 `template-import` 作为旁路通知（demo 可只用返回值）。
- 事件命名、默认文件名、错误文案与按钮的具体 `dataset.test` 取值按本文口径实现，除非实施期发现与既有测试冲突再微调并说明。
- 文档同步范围限于直接描述宿主契约与工具栏的段落，不附带无关重构。
