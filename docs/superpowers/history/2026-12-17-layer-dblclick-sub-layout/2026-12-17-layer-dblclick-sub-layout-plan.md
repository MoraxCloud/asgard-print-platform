# 图层双击打开子布局画布实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 双击图层列表中的 div/cell/table 图层可打开铺满 `.canvas-area` 的子布局画布浮层（表格先选单元格），内部舞台随可用区域自适应缩放。

**Architecture:** 扩展 `cell-canvas.ts` 为统一子布局浮层：支持容器路径（div/cell）、单元格选择面板（table）和单元格子布局路径（末尾 `{ relation: 'cell' }`），按 `.canvas-area` 实测矩形定位并计算舞台倍率；`print-designer.ts` 统一持有 `cellCanvasPath` / `cellPickerPath` 状态与双击、落点、失效关闭、ResizeObserver 跟随；`panels.ts` 图层项通过 shell 事件委托双击判定；文案走 core i18n，样式改 `core/src/styles/designer.css` 后派生。

**Tech Stack:** TypeScript、原生 Custom Elements + Shadow DOM、happy-dom + vitest、core i18n 与样式派生脚本。

**Spec:** `docs/superpowers/history/2026-12-17-layer-dblclick-sub-layout/2026-12-17-layer-dblclick-sub-layout-design.md`

## Global Constraints

- 禁用结构化提问；文案全部走 core i18n（zh / en / th + `locale-keys.json`），不得硬编码。
- 模板数据/几何禁止 px，设计器量测换算 mm 使用 `mmToPx`；样式真源只改 `packages/core/src/styles/designer.css`，运行 `packages/canvas` 的 `styles` 脚本生成派生文件，不手改 `packages/canvas/src/styles/designer.css`。
- 不改渲染管线、分页、导出；不改表格矩阵与单元格双击既有行为。
- 图层单击行为保持不变；锁定元素双击只选中不打开。

## Review Focus

- 合并单元格从属格（`merged: true`）不得出现可点击按钮；主格按 `rowspan/colspan` 占位。
- 空表格/无单元格时面板显示空态不崩溃。
- 单元格画布拖入落点超出单元格宽高时按 store 既有规则夹取；cell 内嵌套 div/cell 下钻路径正确。
- 浮层打开后目标表格/单元格/容器被删除或路径失效时自动关闭，不留残留 overley。
- `.canvas-area` 尺寸变化后浮层定位矩形与舞台 scale 同步更新；Esc 同时能关闭画布浮层与单元格选择面板。

---

### Task 1: 浮层状态与图层双击入口

**Files:**
- Modify: `packages/canvas/src/shell/panels.ts`（layersPane layer-item）
- Modify: `packages/canvas/src/shell/controls.ts`（ShellState 增加图层双击判定时间戳状态或复用外部）
- Modify: `packages/canvas/src/print-designer.ts`（taps 判定、cellPickerPath、openCellPicker/closeCellCanvas、paintInternal）
- Test: `packages/canvas/src/shell/__tests__/cell-canvas.spec.ts`

**Interfaces:**
- `layer-item` 的 `onMouseDown` 在左键时触发选择并 `ctx.fire('layer-item-click', { id, event })`；保持 `onClick` 选中，或改由 fire 处理。采用：`onMouseDown` 只上报 `layer-mousedown`（不阻止单击选中），`print-designer.ts` 在 `runAction` 中选中元素并用 `isDoubleTap('layer:' + id, event)` 判定；命中后 `div/cell` 调 `openCellCanvas`，`table` 调 `openCellPicker(tablePath)`，锁定直接返回。
- 为避免重复选中：panels `onMouseDown` 仅左键 `ctx.fire('layer-mousedown', { id, event })`；`print-designer` 处理中先 `store.selectElement(id, ctrl/meta)`（原单击语义），再判定双击。
- `openCellPicker(path: ElementPath)` 校验 `resolvePath(path)?.element` 类型为 `table`，清空 `cellCanvasPath`、`resetSelection()`、`cellPickerPath = path`、`repaint()`。
- `closeCellCanvas()` 同时清空 `cellCanvasPath` 与 `cellPickerPath`，任一存在时 `repaint()`。
- `paintInternal` 校验并渲染：`cellCanvasPath` 支持 `div/cell` 路径或末尾 `cell` 路径；`cellPickerPath` 解析为 table；无效清空。

**Tests（先写并观察失败）:**
- `双击图层列表的 div/cell 打开子布局浮层；单击不打开`
- `锁定图层双击只选中不打开浮层`
- `双击图层列表的 table 打开单元格选择面板`

---

### Task 2: 单元格选择面板与单元格子布局画布

**Files:**
- Modify: `packages/canvas/src/shell/cell-canvas.ts`
- Modify: `packages/canvas/src/print-designer.ts`（事件、drop、render、Esc）
- Test: `packages/canvas/src/shell/__tests__/cell-canvas.spec.ts`

**Interfaces:**
- `cell-canvas.ts` 导出 `isCellCanvasPathValid(store, path): boolean` 或内部解析：
  - 末尾 `{relation:'cell', row, column}`：前缀解析为 table，取 `table.options.tableRows[row].cells[column]` 存在；
  - 否则 `resolvePath(path)?.element` 固定为 `div`/`cell`。
- `renderTableCellPickerOverlay(ctx, tablePath)`：解析 table，读取 `tableRows` 与列数（`max(行 cells 长度, tableColWidths.length)`），按 rowspan/colspan 保留主格，`merged: true` 从属格渲染为不可点击占位/跳过按钮。网格按钮 `data-table-cell-picker="r-c"`，点击 `ctx.fire('cell-canvas-open', cellPath)`，其中 `cellPath = { rootId: tablePath.rootId, steps: [...tablePath.steps, { relation: 'cell', row, column }] }`。空表显示 `cellCanvas.k10` 空态。
- `renderCellCanvasOverlay` 支持末尾 cell 路径：解析 cell children、列宽/行高（复用 `resolveContainerViewportMm`，opts 传 `{ width: colWidth, height: rowHeight }`，路径取 cell 前缀），childPath 规则为 `[...path.steps, {relation:'children', id}]`；`type` 固定按 cell 处理，`childLayout` 按单元格绝对坐标（不进入 flow 分支）；标题用单元格标题文案。`onDrop` 路径为 cell 路径，走现有 `cell-canvas-drop` 与 `store.addNestedElement`。
- 事件：`cell-picker-open`（打开选择面板）、`cell-canvas-close`（全部关闭）、`cell-canvas-open`（打开容器/单元格画布并清 picker）。
- 面包屑：根为 table 时首项为表格标签（点击 `cell-picker-open` 当前表路径）；cell step 项 path 为 cell 路径（可点击返回该单元格画布）；容器项沿用。根 div/cell 保持原逻辑。
- Esc：存在 `cellCanvasPath` 或 `cellPickerPath` 时关闭。
- `dblEditElement` / `dblEditElementAtPath`：`table` 类型且未锁定时打开 picker；嵌套 table 走 `openCellPicker(path)`。

**Tests（先写并观察失败）:**
- `表格单元格选择面板列出主格与空单元格，合并从属格不生成按钮`（构造 2×2 表格 + 1 个 colspan=2 合并主格/merged 占位）
- `选择单元格进入子布局画布，展示其 children 且空单元格显示提示`
- `单元格画布内拖入元素按列宽/行高与缩放换算写回该单元格 children，越界夹取`
- `单元格内嵌套 div 可继续下钻，面包屑可返回单元格画布与单元格选择面板`
- `单元格路径或表格删除后浮层自动关闭`

---

### Task 3: 铺满画布区域与舞台自适应缩放

**Files:**
- Modify: `packages/canvas/src/shell/cell-canvas.ts`
- Modify: `packages/canvas/src/print-designer.ts`（observeCanvasArea/syncRulers 触发重算）
- Modify: `packages/core/src/styles/designer.css`
- Regenerate: `packages/canvas/src/styles/designer.css`（运行 `npm run styles -w @worm-print-platform/canvas`）
- Test: `packages/canvas/src/shell/__tests__/cell-canvas.spec.ts`

**Interfaces:**
- 新增 `overlayRect(ctx)`：读取 shadowRoot `.canvas-area` 的 `getBoundingClientRect()`；若宽高 > 0，overlay inline style `{ left: rect.left+'px', top: rect.top+'px', width: rect.width+'px', height: rect.height+'px' }`；否则兜底 `inset: 0`（通过 CSS class 或内联）。overlay 仍 `position: fixed; z-index`，移除居中 padding，dialog 宽高 100%。
- 舞台可用尺寸：优先测量 `.cell-canvas-body` 的 `getBoundingClientRect()`（happy-dom 为 0 时回退为 `rect.width - 32` / `rect.height - 150`，下限 80）；scale = clamp(min(availW/naturalW, availH/naturalH), 0.05, 3)。viewport 尺寸仍按自然尺寸×scale；主体区域 `overflow: auto` 居中。
- 移除 `MAX_STAGE_WIDTH_PX/MAX_STAGE_HEIGHT_PX` 固定上限（保留 max 3/min 0.05）。
- `syncRulers()` 检测 `cellCanvasPath || cellPickerPath` 时同步更新 overlay 定位与 `.cell-canvas-surface` scale/viewport 尺寸（整树重绘也可）：若尺寸变化直接改 DOM style；复杂情形调用 `repaint()` 会换节点需避免 observer 递归，优先实现定点 `syncSubLayoutOverlay()`：更新 `.cell-canvas-overlay` rect，读取 body 可用尺寸重算 scale 并更新 viewport/surface dataset/style。
- CSS 新增 picker 样式与铺满布局：`.cell-canvas-overlay`、`.pd-dialog.cell-canvas-dialog`、`.cell-canvas-body`、`.cell-picker-overlay` / `.cell-picker-dialog` / `.cell-picker-body` / `.cell-picker-grid` / `.cell-picker-cell` 等；复用设计令牌，不硬编码颜色尺寸（除必要交互层）。

**Tests（先写并观察失败）:**
- `浮层默认铺满 canvas-area，区域变化后定位与舞台倍率更新`（mock `.canvas-area` rect，打开浮层断言 overlay inline left/top/width/height 与 surface scale；更新 rect 触发 ResizeObserver 回调/窗口 resize 断言更新）
- `超大容器舞台倍率受最小倍率约束且 body 可滚动`
- `Esc 关闭浮层与单元格选择面板`

---

### Task 4: 文案、样式派生与验收

**Files:**
- Modify: `packages/core/src/i18n/messages/shell-zh.ts`、`shell-en.ts`、`shell-th.ts`
- Modify: `packages/core/src/i18n/locale-keys.json`
- Regenerate: `packages/canvas/src/styles/designer.css`

**内容（示例 key，均走 tr）:**
- `cellCanvas.k8`: 选择单元格 / Select a cell / เลือกเซลล์
- `cellCanvas.k9`: 请选择一个单元格进入子布局画布 / Choose a cell to open its sub-layout canvas / …
- `cellCanvas.k10`: 此表格暂无可选单元格 / This table has no selectable cells / …
- `cellCanvas.k11`: 表格 / Table / ตาราง
- `cellCanvas.k12`: 返回选择单元格 / Back to cell picker / …
- `cellCanvas.k13`: 单元格布局画布 / Cell layout canvas / …

**验证：**
- [ ] `npm test -w @worm-print-platform/canvas` 全绿
- [ ] `npm run build -w @worm-print-platform/core && npm run build -w @worm-print-platform/plugin-kit && npm run build -w @worm-print-platform/canvas` 通过
- [ ] `git diff -- packages/core/src/styles/designer.css` 与生成后的 canvas 样式一致；`git status` 无意外产物
