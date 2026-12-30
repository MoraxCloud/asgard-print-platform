# 表格属性面板插入行列实施计划（Gitee Issue IL5F7V）

> **For agentic workers:** 按本计划逐项执行，采用 TDD。完成一项即在对应复选框打勾。关联设计文档：`docs/superpowers/2026-12-29-table-props-insert-row-col/2026-12-29-table-props-insert-row-col-design.md`。

**Goal:** 在表格属性面板提供不依赖右键菜单的插入行/列入口，覆盖绝对位置与选中行/列的相对位置，并与右键菜单共用同一套校验、写回、同步与撤销逻辑。

**Architecture:** `packages/core/src/designer/utils/table-matrix.ts` 新增纯函数 `planTableInsert`，在深拷贝上完成位置映射、列宽上限校验与 `gridEditError` / `gridReplacesContent` 检查；`packages/canvas/src/shell/table-actions.ts` 新增共用执行器 `applyTableInsert`，由属性面板与 `table.ts` 右键菜单共同调用；属性面板新增 `table-structure` 分组，搜索注册、三语文案与帮助文档同步补齐。

**Tech Stack:** TypeScript（ES2022 strict）、Vitest、happy-dom、`@worm-print-platform/core/designer` 纯函数、`core/i18n` 三语。不新增依赖。

**Spec:** `docs/superpowers/2026-12-29-table-props-insert-row-col/2026-12-29-table-props-insert-row-col-design.md`

## Global Constraints

- 本轮只实现设计文档范围：不改模板 JSON 契约，不改渲染/分页/PDF/OFD/客户端产出，不新增元素类型或插件分支，不新增 CSS。
- **禁止提交、推送、创建分支**；不修改 Gitee Issue；不修改 `.memory/`；不动未跟踪文件 `AI-协同开发流程.md` 与 `generated-images/`。
- 编码前加载 `worm-print-typescript-standards`、`worm-print-architecture-standards`、`worm-print-units-standards`（涉及 mm 与列宽上限）；严格保持 `core` → `plugin-kit` → `canvas` 单向依赖，跨包引用只走 `exports` 子路径。
- 单位铁律：模板数据与出纸样式禁止 `px`；本次仅复用既有 `.pd-field` / `.pd-button-group` / `.pd-button small`，不新增尺寸与样式令牌。
- 文案全部走 `core/i18n`，中文 / 英文 / 泰文三语齐全，禁止硬编码中文或英文；改完消息文件必须运行 `npm run i18n:keys -w @worm-print-platform/core` 重建 `locale-keys.json`。
- 禁止手改 `packages/canvas/src/styles/designer.css`、`packages/canvas/src/core/icons.ts` 等派生产物。
- 文件编码 UTF-8 无 BOM；单次写入不超过 500 行；注释与提交信息（若有）用简体中文。
- 每项测试必须先写失败用例再实现；失败、取消与拒绝路径不得写数据、不得记历史。
- 最终报告只写实际执行过的命令、退出码与结果；未验证项必须如实标注。

## Review Focus

1. 10 个位置语义必须与设计表一致：`row-first-after` 为 `insertRow(rows, 0, 'below')`，`row-last-after` 为末行 `below`，`col-first-after` 为首列 `right`，`col-last-after` 为末列 `right`；单行/单列时等价位置都落到同一插入点且不崩溃。
2. 合并单元格跨边界扩展、`data → header` 行类型降级、行高复制、表头/表脚 `repeatOnPage` 继承全部沿用 `insertRow` / `insertCol`，不在属性面板另写规则；首行前 / 首列前插入不破坏原合并。
3. 插入列前按“原总宽 + 参照列宽 > `maxTableWidth`”拒绝并返回 `table.k460`；失败时输入 `options`、模板数据、历史栈与选区都不变。
4. 插入成功后清空单元格选区、保持被操作表格选中（顶层 `selectOne(el.id)`，嵌套 `setNestedSelection(表格路径)`），属性面板保持打开且可连续插入，`store.undo()` 一次回到插入前。
5. 右键菜单四个插入动作与属性面板共用 `applyTableInsert`；右键动作成功后仍触发原 `table-insert-*` 事件。搜索「插入行 / 插入列」命中分组与字段，三语文案与帮助文档一致。

---

## Task 1: core 纯函数 `planTableInsert` 与单测

**Files:**
- Modify: `packages/core/src/designer/utils/table-matrix.ts`
- Modify: `packages/core/src/i18n/messages/shell-zh.ts`、`shell-en.ts`、`shell-th.ts`（仅新增 `table.insertUnavailable`）
- Generate: `packages/core/src/i18n/locale-keys.json`
- Create: `packages/core/src/designer/utils/__tests__/table-insert.spec.ts`

**Interfaces:**
- Consumes: `insertRow`、`insertCol`、`deepClone`、`gridEditError`、`gridReplacesContent`、`tr`（均已在本包或 `table-grid.ts` 存在）。
- Produces:
  - `export type TableInsertPosition = 'row-first-before' | 'row-first-after' | 'row-last-after' | 'row-above' | 'row-below' | 'col-first-before' | 'col-first-after' | 'col-last-after' | 'col-left' | 'col-right'`
  - `export type TableInsertPlan = { ok: true; tableRows: TableRow[]; tableColWidths: number[]; replacesGridContent: boolean } | { ok: false; error: string }`
  - `export function planTableInsert(options: ElementOptions, position: TableInsertPosition, selection: CellRect | null, maxTableWidth: number): TableInsertPlan`

- [x] **Step 1: 写失败测试**

新建 `packages/core/src/designer/utils/__tests__/table-insert.spec.ts`，至少覆盖：

1. 10 个位置逐一断言插入后的行/列数量、插入下标与内容位置；构造单行表格与单列表格，断言 `row-first-after` / `row-last-after`、`col-first-after` / `col-last-after` 的等价落点。
2. 行类型继承：`header` 保持 `header`、`data` 降级为 `header`、`footer` 保持 `footer`；新行行高等于参照行；表头/表脚 `repeatOnPage` 继承相邻同类型行。
3. 合并单元格：纵向合并中间插行后主格 `rowspan + 1`、新行对应格 `merged: true`；横向合并中间插列后主格 `colspan + 1`、新列对应格 `merged: true`；在首行之前 / 首列之前插入不改变原合并。
4. 列宽：新列宽复制参照列宽；构造总宽加新列宽超过 `maxTableWidth` 的场景，断言返回 `ok: false` 且错误文本等于 `tr('table.k460', { v0, v1 })`，输入 `options.tableRows` / `tableColWidths` 未被修改。
5. 校验与确认标志：动态网格表加行被 `gridEditError` 拒绝（`ok: false`）；网格模板替换场景 `replacesGridContent` 为 `true`；无需替换时为 `false`；普通表格插入后 `ok: true`。
6. 边界：`tableRows` 或 `tableColWidths` 为空返回 `ok: false` 且错误为 `table.insertUnavailable`；相对位置缺少选区或选区越界返回 `ok: false`（`table.k462`）；成功路径不得原地修改传入 `options`。

- [x] **Step 2: 运行测试确认失败**

Run: `npx vitest run --root packages/core src/designer/utils/__tests__/table-insert.spec.ts`

Expected: FAIL（`planTableInsert` 未实现、`table.insertUnavailable` 键不存在）。

- [x] **Step 3: 实现 `planTableInsert` 与文案**

在 `packages/core/src/designer/utils/table-matrix.ts` 中：

1. 导入 `gridEditError`、`gridReplacesContent`（从 `./table-grid.js`），保持现有 `tr` 导入不变。
2. 导出 `TableInsertPosition`、`TableInsertPlan` 与 `planTableInsert`：
   - 先用 `!options.tableRows?.length || !options.tableColWidths?.length` 返回 `{ ok: false, error: tr('table.insertUnavailable') }`。
   - 相对位置（`row-above` / `row-below` / `col-left` / `col-right`）从 `selection` 取参照行/列；`selection` 为空或 `r1/r2/c1/c2` 超出当前矩阵范围时返回 `{ ok: false, error: tr('table.k462') }`。
   - 用 `deepClone` 复制 `tableRows` 与 `tableColWidths`；行位置映射为 `insertRow(rows, index, 'above' | 'below')`，列位置映射为 `insertCol(rows, cols, index, 'left' | 'right')`。
   - 列插入前计算 `totalWidth = cols.reduce((s, w) => s + w, 0) + (cols[index] ?? 0)`；若 `totalWidth > maxTableWidth` 返回 `{ ok: false, error: tr('table.k460', { v0: Math.round(totalWidth * 10) / 10, v1: maxTableWidth }) }`，不得先改副本以外的任何对象。
   - 插入后在试算结果上调用 `gridEditError({ ...options, tableRows: rows, tableColWidths: cols })`；有错误返回 `{ ok: false, error }`。
   - `replacesGridContent = gridReplacesContent({ ...options, tableRows: rows, tableColWidths: cols })`；成功返回 `{ ok: true, tableRows: rows, tableColWidths: cols, replacesGridContent }`。
3. 在 `shell-zh.ts` / `shell-en.ts` / `shell-th.ts` 的 `table.k460` 附近新增 `table.insertUnavailable`（中文「表格缺少行或列，无法插入」，英文与泰文按同义翻译）。
4. 运行 `npm run i18n:keys -w @worm-print-platform/core` 重建 `locale-keys.json`。

- [x] **Step 4: 运行单测与 core 全量测试**

Run: `npx vitest run --root packages/core src/designer/utils/__tests__/table-insert.spec.ts`

Expected: PASS。

Run: `npm test -w @worm-print-platform/core`

Expected: PASS（含 `i18n:check`）。

---

## Task 2: canvas 共用执行器 `applyTableInsert` 与右键菜单接线

**Files:**
- Create: `packages/canvas/src/shell/table-actions.ts`
- Modify: `packages/canvas/src/shell/table.ts`
- Modify: `packages/canvas/src/shell/table-props.ts`（迁出并转出 `nestedTablePath` / `commitTableOptions`）
- Create/Modify: `packages/canvas/src/shell/__tests__/table-structure.spec.ts`、`packages/canvas/src/shell/__tests__/table.spec.ts`

**Interfaces:**
- Consumes: `planTableInsert`、`TableInsertPosition`（来自 `@worm-print-platform/core/designer`）；`nestedTablePath`、`commitTableOptions` 原实现；`DesignerStore`。
- Produces:
  - `export function applyTableInsert(ctx: ShellCtx, el: RuntimeElement, position: TableInsertPosition): boolean`
  - `export { nestedTablePath, commitTableOptions }` 继续由 `table-props.ts` 转出，保证 `property-panel.ts` / `rules-tab.ts` 现有导入不变。

- [x] **Step 1: 写失败测试**

在 `table-structure.spec.ts`（需要时在 `table.spec.ts` 追加右键用例）中写：

1. 顶层表格：选中表格并设置单元格选区，调用 `applyTableInsert` 执行 `row-above` / `row-below` / `col-left` / `col-right`，断言行/列数量、插入位置、行类型、列宽、`options.width/height` 正确；历史只增加一条；`store.undo()` 一次恢复插入前状态。
2. 选区与面板状态：插入后 `store.tableSelection` 为空、`store.selectedIds` 仍包含该表格、`resolveSelection()` 指向表格；连续调用两次可连续插入；属性面板仍显示表格分组。
3. 拒绝与确认：`maxTableWidth` 超限时 `window.alert` 收到 `table.k460` 文案，表格数据与历史长度不变；`gridReplacesContent` 为真时 `window.confirm` 取消不写入、确认才写入。
4. 边界：空矩阵触发 `window.alert` 且返回 `false`；嵌套表格经 ElementPath 原位写回，成功后 `store.nestedSelection` 指向表格路径且 `tableSelection` 为空。
5. 右键菜单：打开单元格右键菜单并点击「在上方插入行 / 在下方插入行 / 在左侧插入列 / 在右侧插入列」，断言与属性面板相同的数据结果，并仍触发对应 `table-insert-*` 事件；删除、合并、行类型动作行为不变。

- [x] **Step 2: 运行测试确认失败**

Run: `npx vitest run --root packages/canvas src/shell/__tests__/table-structure.spec.ts src/shell/__tests__/table.spec.ts`

Expected: FAIL（`table-actions.ts` 与 `applyTableInsert` 不存在）。

- [x] **Step 3: 实现共用执行器**

1. 新建 `packages/canvas/src/shell/table-actions.ts`：
   - 将 `nestedTablePath` 与 `commitTableOptions` 原样迁入；`table-props.ts` 改为从本文件导入并 `export { nestedTablePath, commitTableOptions } from './table-actions'`。
   - 实现 `applyTableInsert(ctx, el, position)`：
     - `selection = ctx.store.tableSelection?.elementId === el.id ? ctx.store.tableSelection : null`。
     - `maxTableWidth = ctx.store.paperSize.width - ctx.store.templateData.margins.left - ctx.store.templateData.margins.right`。
     - 调用 `planTableInsert(el.options, position, selection, maxTableWidth)`；`!ok` 时 `window.alert(plan.error)` 并返回 `false`。
     - `plan.replacesGridContent && !window.confirm(tr(ctx, 'grid.replace'))` 时返回 `false`。
     - 先取 `tablePath = nestedTablePath(ctx.store, el)`；再 `ctx.store.recordHistory()`；将 `{ tableRows: plan.tableRows, tableColWidths: plan.tableColWidths }` 写回：底层表格调用 `ctx.store.updateElement(el.id, patch, false)`，嵌套表格调用 `ctx.store.updateElementAtPath(tablePath, patch, false, true)`（`record=false` 避免重复历史；store 既有实现会触发 `syncGridRows` 与 `syncTableElementSize`）。
     - 写回后保持表格选中：顶层 `ctx.store.selectOne(el.id)`，嵌套 `ctx.store.setNestedSelection(tablePath)`；二者都会清空 `tableSelection`，不调用 `resetSelection()`。
     - 返回 `true`。
2. 修改 `table.ts` 的 `onMenuAction`：
   - `insert-row-above` 映射 `applyTableInsert(ctx, ctx.real, 'row-above')`，`insert-row-below` 映射 `'row-below'`，`insert-col-left` 映射 `'col-left'`，`insert-col-right` 映射 `'col-right'`；仅成功后触发原有 `table-insert-row-above` / `table-insert-row-below` / `table-insert-col-left` / `table-insert-col-right` 事件。
   - 删除仅用于插入的本地 `colWidthLimitError` 与 `insertRow` / `insertCol` 导入；`executeMatrix` 仍服务删除、合并、拆分与行类型分支，保持不动。
3. 检查 `table-actions.ts` 不反向依赖 `table-props.ts`，避免循环依赖。

- [x] **Step 4: 运行定向测试与类型检查**

Run: `npx vitest run --root packages/canvas src/shell/__tests__/table-structure.spec.ts src/shell/__tests__/table.spec.ts`

Expected: PASS。

Run: `npm run typecheck -w @worm-print-platform/canvas`

Expected: PASS。

---

## Task 3: 属性面板「行与列」分组、搜索登记、三语文案与帮助文档

**Files:**
- Modify: `packages/canvas/src/shell/table-props.ts`（新增 `tableStructureGroup`）
- Modify: `packages/canvas/src/shell/property-panel.ts`
- Modify: `packages/core/src/designer/utils/property-search.ts`
- Modify: `packages/canvas/src/shell/property-search.ts`
- Modify: `packages/core/src/i18n/messages/shell-zh.ts`、`shell-en.ts`、`shell-th.ts`
- Generate: `packages/core/src/i18n/locale-keys.json`
- Modify: `packages/canvas/src/shell/help-content/zh-CN/features.ts`、`en-US/features.ts`、`th-TH/features.ts`
- Modify: `packages/canvas/src/shell/__tests__/table-structure.spec.ts`、`property-search.spec.ts`、`nested-table-props.spec.ts`、`i18n-shell.spec.ts`

**Interfaces:**
- Consumes: `applyTableInsert`、`gateItem`、`group`、`pdForm`、`tr`。
- Produces: `export function tableStructureGroup(ctx: ShellCtx, el: RuntimeElement): El`；分组 key `table-structure`；搜索注册项 `ct-table-insert-row` / `ct-table-insert-col`。

- [x] **Step 1: 写失败测试**

1. 在 `table-structure.spec.ts` 追加属性面板用例：
   - 仅选中表格、无单元格选区：渲染 `tableStructureGroup` 与 `renderPropertyPanel` 后出现「行与列」分组，含 6 个绝对按钮（`row-first-before`、`row-first-after`、`row-last-after`、`col-first-before`、`col-first-after`、`col-last-after`），不含 4 个相对按钮；分组默认展开。
   - 同一表格设置单元格选区后：出现 `row-above`、`row-below`、`col-left`、`col-right` 四个相对按钮；跨表选区不显示相对按钮。
   - `tableRows` 或 `tableColWidths` 为空时，所有插入按钮 `disabled` 且 `title` 为 `tableProps.insertUnavailable` 文案。
   - 下钻作用域（`scopePath` 存在）时不渲染「行与列」分组；嵌套表格本身被选中时分组正常显示并走 `applyTableInsert` 路径写回。
   - 点击按钮后行/列变化、选区清空、表格保持选中，面板再次渲染仍显示「行与列」。
2. 在 `property-search.spec.ts` 追加：`searchGroupOf('table-structure') === 'content'`；搜索「插入行」「插入列」命中 `ct-table-insert-row` / `ct-table-insert-col` 与 `table-structure` 分组；面板搜索时分组与对应字段可见。
3. 在 `i18n-shell.spec.ts` 追加三语键断言（至少 `tableProps.rowColGroup`、`tableProps.insertRow`、`tableProps.insertCol` 与 10 个按钮键、`tableProps.insertUnavailable`、`table.insertUnavailable` 在 `zh-CN` / `en-US` / `th-TH` 均非空且英文/泰文不含中文）。
4. 在 `nested-table-props.spec.ts` 追加嵌套表格选中时「行与列」分组可见、写回后仍选中嵌套表格路径。

- [x] **Step 2: 运行测试确认失败**

Run: `npx vitest run --root packages/canvas src/shell/__tests__/table-structure.spec.ts src/shell/__tests__/property-search.spec.ts src/shell/__tests__/nested-table-props.spec.ts`

Expected: FAIL（分组、按钮、搜索登记与文案未实现）。

- [x] **Step 3: 实现分组与接线**

1. `tableStructureGroup(ctx, el)`：
   - 读取 `rows = el.options.tableRows ?? []`、`cols = el.options.tableColWidths ?? []`，`unavailable = rows.length === 0 || cols.length === 0`。
   - 使用 `group(ctx, 'table-structure', tr(ctx, 'tableProps.rowColGroup'), 'Grid', [pdForm([...])])`。
   - 两个 `.pd-field`：标签「插入行」与三个绝对按钮 + 有选区时的两个相对按钮；标签「插入列」同理。按钮统一 `class: 'pd-button small'`、`type: 'button'`、`dataset: { tableInsert: position }`、`onClick: () => applyTableInsert(ctx, el, position)`；`disabled` 与禁用 `title` 由 `unavailable` 决定；相对按钮放在单独的 `.pd-button-group` 中。
   - 仅当 `ctx.store.tableSelection?.elementId === el.id` 时渲染 4 个相对按钮。
   - 两组字段分别用 `gateItem(ctx, 'ct-table-insert-row', ...)`、`gateItem(ctx, 'ct-table-insert-col', ...)` 包裹。
2. `property-panel.ts`：`if (isTable)` 分支内，`!scopePath` 时先 `rows.push(tableStructureGroup(ctx, el))`，再 `rows.push(tableSettingsGroup(ctx, el))`；`scopePath` 时保持仅 `tableDataSourceGroup`。
3. `packages/core/src/designer/utils/property-search.ts` 的 `content` 分组新增：
   - `{ key: 'ct-table-insert-row', keywords: ['插入行', '增加行', '添加行', '首行', 'insert row'] }`
   - `{ key: 'ct-table-insert-col', keywords: ['插入列', '增加列', '添加列', '首列', 'insert column'] }`
4. `packages/canvas/src/shell/property-search.ts` 的 `GROUP_ALIAS` 增加 `'table-structure': 'content'`。
5. 三语消息文件新增全部面板键：`tableProps.rowColGroup`、`tableProps.insertRow`、`tableProps.insertCol`、`tableProps.insertRowFirstBefore`、`tableProps.insertRowFirstAfter`、`tableProps.insertRowLastAfter`、`tableProps.insertRowAbove`、`tableProps.insertRowBelow`、`tableProps.insertColFirstBefore`、`tableProps.insertColFirstAfter`、`tableProps.insertColLastAfter`、`tableProps.insertColLeft`、`tableProps.insertColRight`、`tableProps.insertUnavailable`；运行 `npm run i18n:keys -w @worm-print-platform/core`。
6. 三语帮助文档 `features.ts` 的「表格操作」章节各补一条：表格属性面板「行与列」可直接插入首行前/首行后/末行后与首列前/首列后/末列后，选中单元格后还可插入选中行上方/下方与选中列左侧/右侧。

- [x] **Step 4: 运行定向测试与国际化校验**

Run: `npx vitest run --root packages/canvas src/shell/__tests__/table-structure.spec.ts src/shell/__tests__/property-search.spec.ts src/shell/__tests__/nested-table-props.spec.ts src/shell/__tests__/i18n-shell.spec.ts src/shell/__tests__/help-i18n.spec.ts`

Expected: PASS。

Run: `npm run verify:i18n`

Expected: PASS。

---

## Task 4: 全量回归与验收报告

**Files:**
- 无新增业务文件；只做验证与问题修复（如需修复，仍遵循上述约束）。

- [x] **Step 1: 运行 core 与 canvas 全量测试**

Run: `npm test -w @worm-print-platform/core`

Expected: PASS。

Run: `npm test -w @worm-print-platform/canvas`

Expected: PASS（含 `typecheck` 与样式派生）。

- [x] **Step 2: 运行构建、国际化与设计令牌门禁**

Run: `npm run build`

Expected: PASS。

Run: `npm run verify:i18n`

Expected: PASS。

Run: `npm run test:tokens`

Expected: PASS。

- [x] **Step 3: 运行真实 Chromium 表格兼容性验收**

Run: `npm run test:table-compat -- --suite=designer`

Expected: PASS，记录 D1–D4 汇总与退出码；若本机环境缺少 Chromium 等导致无法执行，保留完整错误输出并在最终报告中如实标注，不得声称通过。

- [x] **Step 4: 静态检查与浏览器冒烟**

Run: `git diff --check`

Expected: 无输出、退出码 0。

在真实浏览器或 table-compat designer 页面验证：仅选中表格时显示「行与列」6 个绝对按钮；选中单元格后出现 4 个相对按钮；执行一次插入后属性面板保持显示并可撤销；中英文文案正确；控制台无报错。若无法在 worker 环境完成真实浏览器冒烟，明确写入最终报告为未验证项。

- [x] **Step 5: 输出最终报告**

报告必须包含：改动文件清单、每个验证命令与退出码、测试失败时修复过程、未验证项与剩余风险。**不得执行 `git commit`、`git push` 或修改 Gitee Issue。**
