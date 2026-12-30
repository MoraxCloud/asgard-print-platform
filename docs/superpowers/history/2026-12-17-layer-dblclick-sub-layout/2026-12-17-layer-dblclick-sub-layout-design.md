# 图层双击打开子布局画布弹出框设计

日期：2026-12-17
范围：`packages/canvas`（设计器壳层与交互），`packages/core` 语言包补充文案

## 1. 背景与目标

当前画布上双击 `div` / `cell` 已能打开子布局小画布浮层（`cell-canvas.ts`），
但左侧「图层」页签只支持单击选中，没有双击入口；且浮层是固定 620px 居中对齐的弹窗，
内部画布舞台最大 520×360、放大倍率上限 3，不适合在更大的画布区域内微调子布局。

本次目标：

1. 双击图层列表中的顶层 `div` / `cell` 图层，打开该元素的子布局画布弹出框，便于微调其内部元素。
2. 双击图层列表中的顶层 `table` 图层，先弹出单元格选择面板，再进入所选单元格的子布局画布。
3. 子布局画布弹出框默认占据「画布所在区域」（`.canvas-area`）的 100% 大小，内部舞台随可用空间自适应缩放。

## 2. 已确认需求与口径

1. **图层列表保持顶层平铺**，本次不改成树形图层列表，不显示嵌套子布局图层。
2. **触发对象**：
   - `div` / `cell`：与画布双击口径一致，无论当前是否已有子元素都可打开；锁定状态双击只选中、不打开。
   - `table`：双击打开单元格选择面板；面板列出整张表的所有单元格（行×列网格，合并单元格只保留合并主格并占位），
     空单元格也可选择；选择单元格后进入该单元格子布局画布。锁定表格双击只选中、不打开。
3. **单元格子布局画布**：展示并编辑该单元格的 `children`（允许叶子元素、`div`、`cell`），
   支持从左侧拖入元素/字段落点、选中、拖动、缩放、删除等已有嵌套编辑能力；
   单元格内若再含 `div` / `cell`，继续按既有子布局浮层路径下钻。
4. **路径导航**：容器浮层沿用现有面包屑；表格单元格浮层与容器路径的面包屑需可回到上层
   （表格 → 单元格选择面板；单元格子布局 → 其父容器或单元格/整表）。
5. **弹出框尺寸**：默认宽高 = `.canvas-area` 的 100%，不覆盖工具栏、左右面板、页签栏与状态栏；
   窗口缩放、左右面板折叠/展开时跟随重算。
6. **内部舞台缩放**：根据弹出框可用区域自动适配，保持画布宽高比；超过可用区域时缩小，空间富余时放大，
   沿用最小/最大倍率约束（最大 3 倍，最小 0.05 倍）；舞台过大时允许在弹出框体内滚动。

## 3. 非目标

- 不改图层列表结构、不新增树形展开/折叠。
- 不改表格自身的数据、合并、行列工具；表格单元格子布局画布只编辑 `children`。
- 不改主画布上双击元素/单元格的既有行为。
- 不改渲染管线、分页与导出产物。

## 4. 现状与关键约束

- `packages/canvas/src/shell/panels.ts:220` 的 `layersPane` 只渲染顶层元素，`layer-item` 仅挂 `onClick` 选中。
- 图层单击会触发 store 重绘并替换整棵 shell DOM，原生 `dblclick` 会因节点被替换而失效；
  必须复用 `print-designer.ts` 的 `isDoubleTap` 双击判定（现有元素双击、表格单元格双击均如此）。
- `cell-canvas.ts` 当前 `style` 为 `position: fixed; inset: 0` 居中，对话框固定 `min(620px, 92vw)`；
  渲染根要求 `resolvePath(path)?.element` 为 `div`/`cell`。
- `packages/core/src/designer/element-path.ts`：路径末尾为 `{ relation: 'cell' }` 时
  `resolveElementPath` 返回 `undefined`（节点为单元格而非元素），因此单元格子布局不能只靠 `resolvePath`，
  需按表格行列直接解析单元格及其 `children`。
- `print-designer.ts` 已有 `.canvas-area` 的 `ResizeObserver`（`ro` / `observeCanvasArea`），
  可用于弹出框尺寸与舞台缩放跟随。
- `packages/canvas/src/core/store.ts` 的 `addNestedElement` 已支持末尾为单元格的路径（`tableCell` 宿主），
  落点、容器规则（`canPlaceContainerChild`）与历史记录可复用。

## 5. 方案取舍

### 5.1 弹出框承载方式

- **方案 A（采用）**：保留现有 shell 级 `cell-canvas-overlay`，用 `.canvas-area` 实测矩形设置
  `position: fixed` 的 `left/top/width/height`，对话框宽高 100%；`.canvas-area` 尺寸变化时重算。
  优点：不影响主画布 DOM/滚动结构，保留现有 shell 层级与 z-index，改动集中。
- 方案 B：把浮层节点挪进 `.canvas-area` 内 `position: absolute`。`.canvas-area` 是滚动容器，
  浮层会随内容滚动并参与布局，需要额外处理滚动/裁剪，不采用。

### 5.2 子布局浮层状态建模

- **方案 A（采用）**：把现有 `cellCanvasPath` 扩展为统一的子布局视图状态：
  - `container`：`div` / `cell` 根（沿用 `ElementPath`）；
  - `tableCells`：表格根，显示单元格选择面板；
  - `tableCell`：表格某行某列的单元格根（用表格 id + row + column 或对应路径表示），显示该单元格的 `children` 画布。
  三者共用同一个弹出框外壳、标题栏、关闭按钮与 100% 画布区域尺寸。
- 方案 B：为表格单元格单独新建一套浮层组件。会重复舞台缩放、拖入、面包屑与关闭逻辑，不采用。

### 5.3 单元格选择面板

- 显示为按表格行列对齐的网格（合并主格按 `rowspan/colspan` 占位，`merged: true` 的从属格不显示按钮），
  每个可点击单元格按钮显示行列位置与已有子元素数量（可选提示），空单元格也可点击。
- 选中后切换到该单元格子布局画布；面包屑或返回入口可回到单元格选择面板。

## 6. 交互与实现要点

### 6.1 图层双击入口

- `panels.ts` 的 `layer-item` 保留单击选中；将点击事件连同元素 id 派发给 `print-designer`。
- `print-designer` 收到图层点击时：先执行原有选中逻辑；再用 `isDoubleTap('layer:' + id, event)` 判定双击，
  命中后按元素类型：
  - 锁定：不打开（保持选中）；
  - `div` / `cell`：打开子布局浮层（根路径 `{ rootId: id, steps: [] }`）；
  - `table`：打开单元格选择面板。
- 双击打开浮层时清空主画布选中态（沿用 `openCellCanvas` 的 `resetSelection` 行为）。

### 6.2 浮层尺寸与舞台缩放

- `renderCellCanvasOverlay` 渲染前读取 `.canvas-area` 的 `getBoundingClientRect()`，
  作为 overlay 的固定定位区域；无测量值时兜底为全窗口居中但不超出设计器。
- 对话框宽高 100% 铺满该区域，去除原有 `min(620px, 92vw)` 限制；标题栏/面包屑/脚注保持现有样式，
  主体区域滚动。
- 舞台可用尺寸 = 画布区域尺寸减去对话框头部、面包屑、主体内边距与脚注高度；
  按容器/单元格实际宽高（mm→px 自然尺寸）计算适配倍率：
  `min(可用宽 / 自然宽, 可用高 / 自然高, 3)`，下限 0.05；`transform-origin: 0 0` 居中显示。
- 通过现有 `.canvas-area` `ResizeObserver`：浮层打开期间区域尺寸变化时触发重绘，重算定位矩形与舞台倍率。

### 6.3 单元格子布局画布

- 从表格元素与行列解析单元格（`tableRows[row].cells[column]`），读取 `children` 与
  列宽 `tableColWidths[column]`、行高 `tableRows[row].height`（缺失时使用现有兜底尺寸）；
  宽高为 0 时按现有 `resolveContainerViewportMm` 逻辑兜底。
- 渲染子元素时相对该单元格构建 `ElementPath`：
  `{ rootId: tableId, steps: [{ relation: 'cell', row, column }, { relation: 'children', id }] }`，
  复用 `renderDesignElement` 与现有选中/拖动/缩放机制。
- 拖入落点调用现有 `cell-canvas-drop`，路径末尾为 `{ relation: 'cell', row, column }`，
  由 `store.addNestedElement` 写入该单元格的 `children`（宿主 `tableCell` 的容器规则已存在）。
- 单元格内嵌套的 `div` / `cell` 双击按既有 `dblEditElementAtPath` / `openCellCanvas` 下钻；
  容器内渲染与路径解析保持现有关系。
- 单元格子布局视口略去 `div` 的流式布局分支，按单元格内元素坐标布局；空单元格显示现有拖入提示文案。

### 6.4 面包屑与文案

- 容器路径面包屑保留现有逻辑；根为 `table` 时：
  - 当前在单元格选择面板：面包屑显示表格（当前项）；
  - 当前在单元格子布局或单元格内的 `div`/`cell`：表格项可点击返回单元格选择面板，
    其后依次显示单元格 `{row,column}` 与容器链；可返回的祖先项显示为按钮。
- 新增文案走 `packages/core/src/i18n/messages`（zh / en / th 及 `locale-keys.json`）：
  单元格选择面板标题/提示、表格路径/表格项标签、单元格子布局标题/脚注等；
  不硬编码中英文。

### 6.5 边界与错误处理

- 路径/表格/单元格在打开后被删除或无效：渲染时校验失败则关闭浮层，回到主画布（沿用现有失效关闭逻辑）。
- 双击锁定容器/表格：只选中不打开。
- 合并单元格从属格不作为可点击按钮；主格占据合并区域显示。
- 表格无行/列时面板显示空态提示，不崩溃。
- 浮层打开时 Esc 关闭行为沿用 `print-designer.ts` 现有逻辑。

## 7. 影响文件

- `packages/canvas/src/shell/panels.ts`：图层项派发点击/双击所需事件数据，保持样式与平铺结构。
- `packages/canvas/src/shell/cell-canvas.ts`：扩展为统一子布局浮层，支持区域铺满、舞台自适应、
  单元格选择面板与单元格子布局渲染、面包屑扩展。
- `packages/canvas/src/print-designer.ts`：图层双击判定与视图状态、浮层打开/关闭/落点处理、
  `.canvas-area` 尺寸变化时浮层重算、Esc/清理逻辑。
- `packages/core/src/styles/designer.css`：浮层铺满与单元格选择面板样式的单一真源；
  修改后运行 `packages/canvas` 的样式派生脚本生成 `packages/canvas/src/styles/designer.css`，不手改派生产物。
- `packages/core/src/i18n/*`：新增文案。
- 测试：`packages/canvas/src/shell/__tests__/cell-canvas.spec.ts` 及新增/补充图层双击、表格单元格浮层用例；
  必要时补充 `container-ui.spec.ts`。

## 8. 验证与验收

- 单测覆盖：
  1. 双击顶层 `div`/`cell` 图层打开子布局浮层；单击不打开；锁定不打开。
  2. 双击顶层 `table` 图层打开单元格选择面板，列出所有非合并从属单元格（含空单元格），
     选择单元格进入子布局画布；合并单元格主格可点击、从属格不重复。
  3. 单元格子布局画布展示该单元格 `children`，可拖入元素/字段落到该单元格，
     拖入位置按列宽/行高与缩放正确换算；嵌套 `div`/`cell` 可继续下钻。
  4. 浮层尺寸读取 `.canvas-area` 矩形为 100% 宽高；区域尺寸变化后舞台倍率与定位更新。
  5. 路径失效自动关闭、Esc 关闭、锁定守卫。
  6. 面包屑可从单元格子布局返回单元格选择面板/上层容器。
- 运行 `npm test -w @worm-print-platform/canvas` 及受影响包构建；涉及样式派生时校验派生一致性。
- 不涉及分页、PDF/OFD 导出、表格嵌套渲染管线核心文件（仅画布交互层），无需触发对应强制回归脚本；
  若改动扩展到 core 渲染/分页则按 AGENTS.md 必跑矩阵补跑。

## 9. 待确认 / 实现者自行决定

- 浮层是否可拖拽调整大小本次不做（「默认」即固定铺满画布区域）。
- 舞台最大倍率沿用 3 倍；若后续需要更大微调可再单独调整。
