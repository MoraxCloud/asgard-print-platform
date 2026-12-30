# 图层元素稳定编号实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为图层中未命名同类元素提供绑定元素、删除不重排的稳定编号，并在图层面板、作用域面包屑与 AI 提示词中一致显示；旧模板打开即可显示、修改并保存时自动补齐。

**Architecture:** 元素 `options.layerNo` 作为纯设计态元数据；`packages/canvas/src/core/layer-numbering.ts` 提供按类型号池的幂等补齐函数，挂到 `DesignerStore` 的加载、结构性变更与序列化三处；`layerLabel` 统一读取编号并通过 `core/i18n` 拼接三语显示文案。

**Tech Stack:** TypeScript（ES2022 strict）、Vitest、Zod（契约）、`core/i18n`；不新增依赖。

**Spec:** `docs/superpowers/2026-12-29-layer-stable-numbering/2026-12-29-layer-stable-numbering-design.md`

## Global Constraints

- 模板数据与出纸样式禁止 `px`；布局用 `mm`、字号与边框用 `pt`；本次不新增任何样式尺寸。
- 严格保持 `core` → `plugin-kit` → `canvas` → 宿主单向依赖；跨包引用走 `package.json` 的 `exports` 子路径。
- 界面文案一律走 `core/i18n`，中文 / 英文 / 泰文三语齐全，禁止硬编码中英文。
- 字符编码 UTF-8 无 BOM，单次写入不超过 500 行；提交信息与代码注释用简体中文。
- 旧模板零迁移：不批量改写存量模板；编号只影响设计态展示，不进入渲染、PDF、OFD、XLSX 或静默打印产出。
- 自定义 `title` 优先；删除元素不重排、不复用编号；表格单元格中间节点仍显示「单元格 (行,列)」。

## Review Focus

1. 旧模板包含非法 `layerNo`（0、负数、小数、字符串）时，必须按缺失处理并重新分配，不得产出重复或非法编号。→ Task 2 单测。
2. 多页模板 + 页眉页脚 + 表格单元格内嵌套子元素共用同一类型号池，编号在全模板唯一且遍历顺序确定。→ Task 2 单测。
3. 复制/粘贴产生的副本是新元素，必须获得新编号而非与原件重号；删除元素后新增取当前最大号 + 1。→ Task 2 单测。
4. 作用域面包屑与选中图层 AI 提示词必须显示与图层面板一致的编号，且英文实例下走英文译文。→ Task 3 单测。
5. 仅打开旧模板（未修改）不应写磁盘文件；首次结构性修改或 `getTemplateJson()` 保存时才补全编号。→ Task 2 单测。

---

### Task 1: 契约字段与三语文案

**Files:**
- Modify: `packages/contract/src/option-meta.ts`
- Modify: `packages/core/src/i18n/messages/shell-zh.ts`、`shell-en.ts`、`shell-th.ts`
- Test: `packages/contract/src/__tests__/element-options.test.ts`（或同目录已有契约用例文件）、`packages/canvas/src/shell/__tests__/i18n-shell.spec.ts`

**Interfaces:**
- Consumes: 无。
- Produces: `OPTION_META.layerNo`（`{ kind: 'count', min: 1 }`）、i18n 键 `panels.layerNumbered`（参数 `{ name, n }`，中文 `"{name} {n}"`）。

- [ ] **Step 1: 写失败测试**

在契约测试中断言 `elementOptionsSchema.parse({ left: 0, top: 0, width: 10, height: 5, layerNo: 2 })` 保留 `layerNo: 2`，且 `layerNo: 0` 与 `layerNo: 1.5` 抛错；在 `i18n-shell.spec.ts` 的键检查列表中加入 `'panels.layerNumbered'` 并断言三语 `translate(locale, 'panels.layerNumbered', { name: '文本', n: 1 })` 非空且含数字 1。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run --root packages/contract` 与 `npx vitest run --root packages/canvas src/shell/__tests__/i18n-shell.spec.ts`
Expected: FAIL（缺 `layerNo` 校验与 `panels.layerNumbered` 键）。

- [ ] **Step 3: 实现契约登记与三语文案**

`OPTION_META` 末尾增加 `layerNo: { kind: 'count', min: 1 }`；在三个 `shell-*.ts` 的 `panels.layerCell` 附近新增 `'panels.layerNumbered': "{name} {n}"`。

- [ ] **Step 4: 运行测试与 i18n 校验**

Run: `npx vitest run --root packages/contract`、`npx vitest run --root packages/canvas src/shell/__tests__/i18n-shell.spec.ts`、`npm run verify:i18n`
Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/contract/src/option-meta.ts packages/core/src/i18n/messages/shell-zh.ts packages/core/src/i18n/messages/shell-en.ts packages/core/src/i18n/messages/shell-th.ts <测试文件>
git commit -m "feat: 登记 layerNo 契约字段与三语编号文案"
```

---

### Task 2: 稳定编号补齐函数与 Store 挂载

**Files:**
- Create: `packages/canvas/src/core/layer-numbering.ts`
- Create: `packages/canvas/src/core/__tests__/layer-numbering.spec.ts`
- Modify: `packages/canvas/src/core/store.ts`

**Interfaces:**
- Consumes: `TemplateData`、`RuntimeElement`（来自 `@worm-print-platform/core/designer`）、`collectLayerTree`（来自 `@worm-print-platform/core`）。
- Produces: `export function ensureLayerNumbers(pages: TemplateData[]): void`——就地遍历 `pages` 全树，对每个元素按 `printElementType.type`（缺省时取 `type`）在全局类型号池中分配 `options.layerNo = max + 1`；已有合法正整数保持原值。

- [ ] **Step 1: 写失败测试**

在 `layer-numbering.spec.ts` 中构造含三个未命名 `text`、一个自定义 `title` 的 `text`、一个嵌套 `text`、一个表格单元格内 `text` 的多页模板，断言：
  - 调用后所有 `text` 的 `layerNo` 在全模板唯一且从 1 连续；
  - 已有合法 `layerNo: 7` 的元素保持 7，其余从 8 起；
  - `layerNo: 0` / `-1` / `1.5` / `'3'` 视为缺失并重分配。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run --root packages/canvas src/core/__tests__/layer-numbering.spec.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现 `ensureLayerNumbers`**

在 `layer-numbering.ts` 中按 `pages` 顺序对每个页面取 `collectLayerTree({ elements: page.elements, header: page.header, footer: page.footer } as never)` 遍历节点，对每个 `node.element` 分配编号；号池 `Map<string, number>` 跨页共享。合法值判定为 `Number.isInteger(v) && v > 0`。

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run --root packages/canvas src/core/__tests__/layer-numbering.spec.ts`
Expected: PASS。

- [ ] **Step 5: 写 Store 集成测试**

在同一测试文件追加：
  - `new DesignerStore({ initialTemplate: 旧模板 })` 后画布内存中所有元素带 `layerNo`，但 `getTemplateJson()` 未改变（打开不改磁盘语义）；
  - 调用 `addElement('text')` 后，旧模板原有元素与新元素都在 `getTemplateJson()` 结果中带 `layerNo`，且新元素取同类型最大号 + 1；
  - 删除一个 `text` 后其余编号不变，再新增 `text` 取当前最大号 + 1；
  - `copy()` + `paste()` 后副本编号与原件不同。

- [ ] **Step 6: 运行测试确认失败**

Run: `npx vitest run --root packages/canvas src/core/__tests__/layer-numbering.spec.ts`
Expected: FAIL（store 尚未挂载）。

- [ ] **Step 7: 挂载到 Store 三处**

在 `toRuntimePool()`（`store.ts:120`）返回前调用 `ensureLayerNumbers([rt])`；在 `DesignerStore.emit(markDirty = true)`（`store.ts:249`）中 `if (markDirty) { this.dirty = true; ensureLayerNumbers(this.pages) }`；在 `getTemplateJson()`（`store.ts:1970`）中 `serializePage` 前调用 `ensureLayerNumbers(this.pages)`。

- [ ] **Step 8: 运行测试**

Run: `npx vitest run --root packages/canvas src/core/__tests__/layer-numbering.spec.ts`
Expected: PASS。

- [ ] **Step 9: 提交**

```bash
git add packages/canvas/src/core/layer-numbering.ts packages/canvas/src/core/__tests__/layer-numbering.spec.ts packages/canvas/src/core/store.ts
git commit -m "feat: 画布 store 自动补齐并持久化图层稳定编号"
```

---

### Task 3: 编号显示口径与既有断言回归

**Files:**
- Modify: `packages/canvas/src/shell/panels.ts`
- Modify: 受影响测试：`layer-tree.spec.ts`、`layer-prompt.spec.ts`、`nested-scope.spec.ts`、`i18n-shell.spec.ts`（以实际运行结果为准）
- Test: `packages/canvas/src/shell/__tests__/layer-tree.spec.ts`、`layer-prompt.spec.ts`

**Interfaces:**
- Consumes: `ensureLayerNumbers`（Task 2）、`panels.layerNumbered`（Task 1）、`layerTypeLabel(ctx, layer)`。
- Produces: `layerLabel(layer, ctx)` 返回「自定义 title」或「`tr(ctx, 'panels.layerNumbered', { name: layerTypeLabel(layer, ctx), n: layer.options.layerNo })`，缺号时回落纯类型名」。

- [ ] **Step 1: 写显示层新测试**

在 `layer-tree.spec.ts` 追加：
  - 三个未命名 `text` 在图层面板显示「文本 1 / 文本 2 / 文本 3」；带自定义 `title: '标题A'` 的元素仍显示「标题A」；
  - 展开嵌套后子元素编号与面板一致，表格单元格中间节点仍为「单元格 (1,2)」。
在 `layer-prompt.spec.ts` 追加：选中「文本 2」复制提示词时「图层名称：文本 2」，且英文实例下为 `Text 2`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run --root packages/canvas src/shell/__tests__/layer-tree.spec.ts src/shell/__tests__/layer-prompt.spec.ts`
Expected: FAIL（当前显示无编号）。

- [ ] **Step 3: 实现显示口径**

修改 `layerLabel()`（`panels.ts:258`）：自定义 `title` 优先，否则 `layerTypeLabel` + 合法 `layerNo` 时走 `tr(ctx, 'panels.layerNumbered', { name, n })`。修改 `scopePathLabel()`（`panels.ts:276`）：容器节点与 `tableLabelOf()` 改用 `layerLabel` 取带编号名称，单元格位置文案保持不变。

- [ ] **Step 4: 运行相关测试并更新既有断言**

Run: `npm test -w @worm-print-platform/canvas`
Expected: 既有断言中精确匹配纯类型名/旧面包屑的用例失败；按新编号口径逐条更新期望值（如 `'布局容器'` → `'布局容器 1'`、`'图层路径：表格 › 单元格(1,2)'` → `'图层路径：表格 1 › 单元格(1,2)'`），不得通过关闭编号来迁就旧断言。

- [ ] **Step 5: 全量验证**

Run: `npm test -w @worm-print-platform/canvas`、`npm test -w @worm-print-platform/contract`、`npm run verify:i18n`
Expected: 全部 PASS。

- [ ] **Step 6: 提交**

```bash
git add packages/canvas/src/shell/panels.ts packages/canvas/src/shell/__tests__/*.spec.ts
git commit -m "feat: 图层面板与面包屑统一显示稳定编号"
```
