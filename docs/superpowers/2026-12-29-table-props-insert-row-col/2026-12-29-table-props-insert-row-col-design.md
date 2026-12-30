# 表格属性面板插入行列设计（Gitee Issue IL5F7V）

关联：Gitee Issue `IL5F7V`。

## 背景与目标

目前表格增加行与列只有单元格右键菜单一个入口（`packages/canvas/src/shell/table.ts` 的 `onMenuAction`）。触屏、无鼠标，或选中状态与右键目标不一致时，用户找不到插入入口。底层矩阵能力已在 `packages/core/src/designer/utils/table-matrix.ts` 实现（`insertRow` / `insertCol`），但属性面板没有暴露。

目标：

- 表格属性面板新增「行与列」分组：首行前 / 首行后 / 末行后插入行，首列前 / 首列后 / 末列后插入列；有单元格选区时追加选中行上方/下方、选中列左侧/右侧。
- 属性面板与右键菜单共用同一套校验、写回与选区同步逻辑，禁止两套实现漂移。
- 模板 JSON 契约不变；不改渲染、分页、PDF、客户端静默打印产出；不新增元素类型或插件分支。

## 已确认口径

1. **位置语义按矩阵下标显式定义**（见下表），全部复用 `insertRow(rows, index, 'above'|'below')` / `insertCol(rows, colWidths, index, 'left'|'right')`，不新增矩阵函数。
2. **行列复制规则**：新行继承参照行类型与行高（参照行为 `data` 时新行降级 `header`，与右键一致）；新列复制参照列宽；插入后总列宽超过页面打印范围（`paperSize.width - margins.left - margins.right`）时拒绝并提示。
3. **合并单元格与行类型**：完全沿用 `insertRow` / `insertCol` 的跨边界扩展规则（主格 `rowspan/colspan + 1`、新格 `merged: true`），不在属性面板另加规则。
4. **校验顺序**：先深拷贝试算 → `gridEditError` 校验 → `gridReplacesContent` 确认 → 记一次历史 → 写回真实数据并同步尺寸；失败或取消不写数据、不留历史快照。
5. **选区规则**：插入成功后清空单元格选区（避免旧坐标与嵌套路径失效），保持被操作表格元素选中（顶层 `selectOne`、嵌套 `setNestedSelection(表格路径)`），属性面板保持打开，支持连续插入。右键菜单插入走同一执行器，行为一致。
6. **属性面板入口**：新增独立分组 `table-structure`（「行与列」），在表格元素选中且不在下钻作用域内时显示，位于行/单元格分组与「表格设置」之间；默认展开。
7. **搜索与文案**：分组通过 `GROUP_ALIAS` 映射到 `content`，字段 `ct-table-insert-row` / `ct-table-insert-col` 登记到 `PROPERTY_REGISTRY`；文案全部走 `core/i18n` 三语。

## 非目标

- 不实现批量插入多行/多列，不新增删除行/列入口。
- 不改变删除、合并/拆分、行类型切换等其它结构操作的现有行为。
- 不新增模板字段、不改契约、不改渲染与分页管线；不处理 Vue 3 分叉仓同步。
- 不新增 CSS 令牌或自定义样式，沿用 `.pd-field` / `.pd-button-group` / `.pd-button`。

## 方案选择

1. **三按钮 + 无选区时隐藏相对项（采用）**：每轴固定 3 个绝对位置按钮（首行前/后、末行后；首列前/后、末列后）；存在单元格选区时多出 2 个相对位置按钮（选中行上方/下方、选中列左侧/右侧）。一次点击完成，无需维护草稿状态，覆盖右键菜单全部插入位置。
2. **位置下拉 + 插入按钮**：更省空间，但每次插入需两次点击；Common 每次重绘重建 DOM，还需把选择值存进 `ShellState` 才能保持，为小功能引入状态，不采用。
3. **只提供绝对位置**：最简，但无法替代右键菜单的任意行/列插入，不满足「不依赖右键菜单」，不采用。

选择方案 1。

## 设计

### 1. 位置语义

| 动作标识 | 面板文案 | 矩阵调用 | 落点 |
| --- | --- | --- | --- |
| `row-first-before` | 首行前 | `insertRow(rows, 0, 'above')` | 成为第 1 行 |
| `row-first-after` | 首行后 | `insertRow(rows, 0, 'below')` | 成为第 2 行 |
| `row-last-after` | 末行后 | `insertRow(rows, rows.length - 1, 'below')` | 追加到最后一行之后 |
| `row-above` | 选中行上方 | `insertRow(rows, sel.r1, 'above')` | 选区首行之前 |
| `row-below` | 选中行下方 | `insertRow(rows, sel.r2, 'below')` | 选区末行之后 |
| `col-first-before` | 首列前 | `insertCol(rows, cols, 0, 'left')` | 成为第 1 列 |
| `col-first-after` | 首列后 | `insertCol(rows, cols, 0, 'right')` | 成为第 2 列 |
| `col-last-after` | 末列后 | `insertCol(rows, cols, cols.length - 1, 'right')` | 追加到最后一列之后 |
| `col-left` | 选中列左侧 | `insertCol(rows, cols, sel.c1, 'left')` | 选区首列左侧 |
| `col-right` | 选中列右侧 | `insertCol(rows, cols, sel.c2, 'right')` | 选区末列右侧 |

- 单行表格时 `row-first-after` 与 `row-last-after` 都落在末尾（`insertAt = 1`），单列表格 `col-first-after` 与 `col-last-after` 同理；保留固定按钮，不动态增删。
- 选区相对位置仅在 `store.tableSelection?.elementId === el.id` 时渲染，防止跨表误操作。

### 2. core 纯函数

在 `packages/core/src/designer/utils/table-matrix.ts` 增加并导出：

```ts
export type TableInsertPosition =
  | 'row-first-before' | 'row-first-after' | 'row-last-after' | 'row-above' | 'row-below'
  | 'col-first-before' | 'col-first-after' | 'col-last-after' | 'col-left' | 'col-right'

export type TableInsertPlan =
  | { ok: true; tableRows: TableRow[]; tableColWidths: number[]; replacesGridContent: boolean }
  | { ok: false; error: string }

export function planTableInsert(
  options: ElementOptions,
  position: TableInsertPosition,
  selection: CellRect | null,
  maxTableWidth: number,
): TableInsertPlan
```

- 输入对象只读：深拷贝 `tableRows` / `tableColWidths` 后在副本上执行 `insertRow` / `insertCol`，返回新数组。
- 列宽上限：新列复制参照列宽 `cols[referenceIndex]`，插入后总宽 `sum(cols) + cols[referenceIndex] > maxTableWidth` 时返回 `tr('table.k460', { v0: 总宽(0.1mm), v1: maxTableWidth })`；把 `table.ts` 现有 `colWidthLimitError` 的公式迁入此函数，右键与面板共用。
- 校验：对试算结果调用 `gridEditError({ ...options, tableRows, tableColWidths })`；返回错误字符串则 `ok: false`。`replacesGridContent` 取 `gridReplacesContent(...)` 结果供调用方弹确认。
- 边界兜底：`tableRows` 或 `tableColWidths` 为空时返回 `ok: false`（新增文案 `table.insertUnavailable`）；相对位置缺少选区时返回 `ok: false`（复用 `table.k462`）。正常模板不会走到，但避免越界崩溃。

### 3. 共用执行器与右键接线

新增 `packages/canvas/src/shell/table-actions.ts`（`nestedTablePath` / `commitTableOptions` 可一并迁入并由 `table-props.ts` 转出，避免循环依赖）：

```ts
export function applyTableInsert(
  ctx: ShellCtx,
  el: RuntimeElement,
  position: TableInsertPosition,
): boolean
```

流程与现有 `executeMatrix` 保持同一顺序：

1. `selection = store.tableSelection?.elementId === el.id ? store.tableSelection : null`；`maxTableWidth = store.paperSize.width - store.templateData.margins.left - store.templateData.margins.right`（与 `tableSettingsGroup` / `maxTableWidthOf` 同口径）。
2. 调用 `planTableInsert(el.options, position, selection, maxTableWidth)`。
3. 失败：`window.alert(error)`，返回 `false`，不记历史、不写数据。
4. `replacesGridContent && !window.confirm(tr(ctx, 'grid.replace'))`：返回 `false`，不改数据。
5. 成功：`store.recordHistory()` → 写回 `tableRows` / `tableColWidths`（嵌套表格经 `updateElementAtPath` 路径原位写回）→ `syncGridRows` → `syncTableElementSize` → 清空单元格选区并保持表格选中 → `store.emit()`。
6. 顶层表格用 `store.selectOne(el.id)`；嵌套表格用 `store.setNestedSelection(nestedTablePath(store, el))`；不再调用 `store.resetSelection()` 清掉表格本身。

`table.ts` 的 `onMenuAction` 仅把 `insert-row-above` / `insert-row-below` / `insert-col-left` / `insert-col-right` 四个分支改为调用 `applyTableInsert`（仍 `closeMenu`，成功后触发原 `table-insert-*` 事件）；删除本地 `colWidthLimitError` 与 `insertRow` / `insertCol` 直接调用。删除、合并、拆分、行类型分支保持原地不动。

### 4. 行类型、合并单元格、列宽与尺寸

- 新行继承参照行类型：`header` / `subtotal` / `summary` / `footer` / `grid` 原样；`data` 参照行 → `header`（数据行全表唯一）；行高复制参照行；`header` / `footer` 的 `repeatOnPage` 沿用相邻同类型行（`insertRow` 内已处理）。
- 跨边界合并：纵向合并中间插行 → 主格 `rowspan + 1`、新行对应格 `merged = true`；横向合并中间插列 → 主格 `colspan + 1`、新列对应格 `merged = true`；首行之前 / 首列之前插入不影响原合并。
- 列宽：新列宽 = 参照列宽；写回后 `syncTableElementSize` 重算 `options.width` / `options.height`；超上限拒绝且原矩阵不变。
- 网格表（`row.type === 'grid'`）：沿用 `insertRow` 的单元格复制与 `gridEditError` 校验（动态网格禁止新增模板行、前缀列合并越界等按现有错误提示），仍需 `gridReplacesContent` 二次确认。

### 5. 属性面板分组与渲染

- `table-props.ts` 新增 `tableStructureGroup(ctx, el)`：`group(ctx, 'table-structure', tr(ctx, 'tableProps.rowColGroup'), 'Grid', [pdForm([...])])`。
- 两个 `.pd-field`：
  - 标签「插入行」+ 三个绝对位置按钮 +（有选区时）两个相对位置按钮；
  - 标签「插入列」+ 三个绝对位置按钮 +（有选区时）两个相对位置按钮。
- 每个按钮：`class: 'pd-button small'`，`dataset: { tableInsert: position }`，`onClick` 调 `applyTableInsert(ctx, el, position)`；按钮文本取 `tr(ctx, 'tableProps....')`。矩阵为空时按钮 `disabled` 并设置禁用 `title`，其它情况由执行器统一 `alert` 拒绝原因。
- 相对位置按钮另起一个 `.pd-button-group`，避免 5 个按钮挤压；不新增样式。
- `property-panel.ts` 在 `isTable` 分支、`!scopePath` 时先 `rows.push(tableStructureGroup(ctx, el))`，再 `rows.push(tableSettingsGroup(ctx, el))`；`scopePath` 下保持只显示 `tableDataSourceGroup`（与行/单元格分组现行规则一致）。
- 行/单元格分组仅在单元格选中时显示；「行与列」分组只在表格元素选中时显示，不需要先选单元格。

### 6. 搜索与国际化

- `packages/core/src/designer/utils/property-search.ts` 的 `content` 分组新增：
  - `ct-table-insert-row`：keywords `['插入行', '增加行', '添加行', '首行', 'insert row']`
  - `ct-table-insert-col`：keywords `['插入列', '增加列', '添加列', '首列', 'insert column']`
- `packages/canvas/src/shell/property-search.ts` 的 `GROUP_ALIAS` 增加 `'table-structure': 'content'`。
- `tableStructureGroup` 用 `gateItem(ctx, 'ct-table-insert-row', ...)` / `gateItem(ctx, 'ct-table-insert-col', ...)` 包裹两行。
- 三语新增键（`shell-zh.ts`、`shell-en.ts`、`shell-th.ts`），并运行 `npm run i18n:keys -w @worm-print-platform/core` 重建 `locale-keys.json`：
  - `tableProps.rowColGroup`（行与列）
  - `tableProps.insertRow` / `tableProps.insertCol`（插入行 / 插入列）
  - `tableProps.insertRowFirstBefore` / `insertRowFirstAfter` / `insertRowLastAfter` / `insertRowAbove` / `insertRowBelow`
  - `tableProps.insertColFirstBefore` / `insertColFirstAfter` / `insertColLastAfter` / `insertColLeft` / `insertColRight`
  - `tableProps.insertUnavailable`（表格缺少行或列，无法插入）
  - `table.insertUnavailable`（core 纯函数拒绝原因）
- 帮助文档 `packages/canvas/src/shell/help-content/{zh-CN,en-US,th-TH}/features.ts` 的「表格操作」补一条属性面板插入行列说明。

### 7. 测试矩阵

- **core 单测**（`table-matrix.spec.ts` 或新增 `table-insert.spec.ts`）：
  - 10 个位置映射到正确的 `insertAt` / 方向；单行/单列等价位置。
  - 行类型继承（含 `data → header`）、行高复制、表头/表脚 `repeatOnPage` 继承。
  - 纵向/横向合并中间插入扩展；首行之前 / 首列之前插入不影响合并。
  - 列宽复制参照列宽；超过 `maxTableWidth` 返回 `table.k460` 且不改输入；`gridEditError` 拒绝动态网格加行与非法网格合并；`replacesGridContent` 标志正确。
  - 输入 `options` 不被原地修改；缺少选区与空矩阵返回 `ok: false`。
- **canvas 单测**（新增 `table-structure.spec.ts`，扩展 `table.spec.ts` / `nested-table-props.spec.ts` / `property-search.spec.ts`）：
  - 仅选中表格（无选区）时显示「行与列」分组与 6 个绝对按钮；选中单元格后出现 4 个相对按钮；下钻作用域内隐藏。
  - 点击各按钮后行/列数、位置、行类型、合并、列宽、`options.width/height` 正确；`store.undo()` 一次回到插入前。
  - 插入后单元格选区清空、表格保持选中，属性面板仍显示该表格；连续点击两次可连续插入。
  - 列宽超限 `alert` 且数据与历史不变；网格替换确认取消/确认两条路径。
  - 右键菜单与面板调用同一执行器，结果与选区规则一致；原 `table-insert-*` 事件仍触发。
  - 嵌套表格按 ElementPath 写回并重新选中嵌套表格路径。
  - 搜索「插入行/插入列」命中分组与对应字段；三语键齐全。
- **回归**：`npm test -w @worm-print-platform/core`、`npm test -w @worm-print-platform/canvas`、`npm run build`、`npm run verify:i18n`、`npm run test:tokens`、`node testing/harnesses/table-compat/src/cli.mjs --suite=designer`（真实 Chromium）。
- **真实浏览器冒烟**：不提交临时脚本；在 `demos/apps/vue3`（或 table-compat designer 页）验证分组显示、六个绝对按钮插入/撤销与中英文文案，确认无控制台错误。

## 风险与边界

- 插入后不再清空整表选中，与既有「结构操作后全部清空」的体感不同；仅插入动作改为保持表格选中，删除/合并/行类型维持现状，避免扩大行为变化面。
- 动态网格表（`tableGridMode === 'dynamic'`）加行会被现有 `grid.template-count` 拒绝，提示与右键一致；不额外提供自动切固定模式。
- 超宽列被拒时保留原列宽与选区，用户需先在列宽输入框缩小列宽；不自动分摊其他列宽，避免隐式改动。
- 若表格 `tableRows` / `tableColWidths` 缺失或为空，按钮禁用并在 core 兜底返回错误，不抛异常。
