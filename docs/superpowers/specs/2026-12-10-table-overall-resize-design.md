# 表格整体缩放落到列宽/行高（设计）

- 关联缺陷：Gitee #IL1PKV「表格整体缩放时列宽不变，导致设计器与预览/打印结果不一致」
- 日期：2026-12-10（同日评审修订）
- 涉及包：`packages/core`、`packages/canvas`

## 意图

表格元素的 `width/height` 是**派生物**：真源是 `tableColWidths` 之和与 `tableRows[].height` 之和。整体缩放手柄只改了元素框，没有改矩阵，导致设计态与预览/打印不一致。本次让整体缩放**按比例分摊**到列宽与行高，使 `width` 与矩阵保持同步。

## 目标

- 拖动表格选中框手柄改变宽高时，按比例缩放 `tableColWidths` 与 `tableRows[].height`。
- 缩放结束后 `options.width === 列宽和`（严格相等，量化口径见 §1）。
- 行高是 min-height 语义：无内容溢出时 `options.height === 行高和`；内容撑高时允许设计态实测自愈改写 `options.height`（见 §4）。
- 保留既有约束：最小列宽 5mm、最小行高 3mm（编辑下限）、表格总宽不超过页面可打印宽度。
- 整体缩放与列宽手柄、属性面板共用同一套矩阵真源，不引入设计态专用渲染口径。
- 缩放在元素当前区内完成，不因缩放改写 `zone`。

## 非目标

- 不改渲染端 `matrixTableHtml` 以「列宽和」为宽的既有真源。
- 不改列宽手柄、属性面板、增删行列的既有路径（属性面板行高下限改为消费 core 常量另行小改，见 §1）。
- 不改分页算法（行高变化自然进入既有分页测量，但引擎代码不动）。
- 不改 `syncTableElementSize` / `store.updateElement` 的派生回写。
- 不改移动拖拽的交互行为；归区钳制的矩阵同步属于缺陷修复（见 §3）。

## 反目标

- 让渲染端改按 `options.width` 拉伸列（会把列宽手柄、契约校验、分页测量一起破坏）。
- 只在设计器给表格加 CSS 拉伸来「看起来一致」。
- 缩放时逐次增量改列宽（会累积取整漂移）。

## 已定案的决策

- `maxWidth`：元素所在父容器最大宽度，即 `纸宽 − 左右页边距`。三区（页眉/内容/页脚）矩形同宽，公式无歧义。
- 归区钳制：本次统一收敛，移动与缩放两条路径一起修（§3）。
- 纯高度缩放：接受分页切点静默变化，文档声明并补分页回归用例。
- 存量低于下限的列/行：下限取 `min(标准下限, 原值)`，不强行拉宽；5mm/3mm 是编辑下限而非归一化。
- 缩放不跨区：西/北手柄缩放后中心点不得跨区，跨区仍由移动拖拽完成。

## 方案对比

1. **整体缩放分摊到矩阵（选定）**：交互层把目标宽高换算为列宽/行高，设计=预览，且缩放真正生效。
2. 锁定表格整体缩放（手柄弹回矩阵尺寸）：体验最差，但作为边界组合无法收敛时的降级预案保留（见「留给实现者的决定」）。
3. 渲染端按元素框拉伸列：破坏列宽真源、列宽手柄与分页测量，否决。

## 设计

### 1. core：纯函数 `scaleTableMatrix`

位置：`packages/core/src/designer/utils/table-matrix.ts`（与 `syncTableElementSize` 同模块）。

```ts
export const MIN_ROW_HEIGHT_MM = 3

export interface TableResizePatch {
  width: number
  height: number
  tableColWidths: number[]
  tableRows: TableRow[]
}

export function scaleTableMatrix(
  source: Pick<ElementOptions, 'tableColWidths' | 'tableRows'>,
  targetWidth: number,
  targetHeight: number,
  maxWidth?: number,
): TableResizePatch
```

行为：

- 不修改入参；行对象浅拷贝后仅改 `height`，`cells` 引用保持不变。
- 空列/空行：该维度保持原值，不做结构创建。
- 单维目标与当前和相等（在 0.1mm 内）：该维原样返回，避免纯高度缩放时重写列宽。
- 量化：按 0.1mm 整数（tenth）计算，用最大余数法保证分摊后**总和精确等于量化后的目标** `round(target × 10) / 10`；返回值与指针目标最多相差 0.05mm。
- 每项下限：列为 `min(5, 原值)`，行为 `min(MIN_ROW_HEIGHT_MM, 原值)`；目标被下限托底时整体目标同步抬高，保证不越界。
- 宽度上限：`maxWidth` 为内容区宽；以 `effectiveMax = max(maxWidth, 当前列宽和)` 为界，且仅在宽度维度真正变化时生效。这样纸型变小不会强制收缩，表格也不会再增长。`sum(下限) ≤ 当前列宽和 ≤ effectiveMax`，上限与托底不存在不可满足组合。
- 返回的 `width/height` 为量化后矩阵之和，调用方直接使用，不再二次派生。

精度口径：既有 `syncTableElementSize` 为 0.01mm；本函数为 0.1mm。存量列宽可能含 0.01 精度，首次整体缩放会统一到 0.1mm（需在验收中声明）；属性面板行高 stepper 步长 0.5mm 只影响输入增量，不破坏不变式。若复审坚持完全保留既有精度，可把量化粒度改为 0.01mm（留给实现者，默认 0.1mm）。

常量：`MIN_ROW_HEIGHT_MM` 由 `core/designer` 导出；属性面板现有硬编码 `min: 3`（`packages/canvas/src/shell/table-props.ts:144`）后续改为消费该常量（另开小改动）。与 `FLOW_MIN_ROW_HEIGHT_MM`（`packages/core/src/render/flow-list.ts:15`）语义不同，不合并。

### 2. canvas：整体缩放手柄接入

位置：`packages/canvas/src/print-designer.ts`。

- `ResizeState` 顶层新增 `tableSnapshot`（列宽数组副本、行高数组副本、当前区矩形、`isTable`），在 `beginResize` 一次缓存；`origin` 保持几何四元组不变。
- `resize` 的 mousemove 分支：
  1. `calcResizeRect(point, origin, dx, dy, 3.5, 3.5)`；
  2. 若元素为表格，先把矩形约束在当前区矩形内（宽与高），保证中心点不跨区；
  3. 调 `scaleTableMatrix(tableSnapshot, rect.width, rect.height, maxWidth)`；
  4. 用返回值覆盖 `rect.width/height`，并显式构造 live patch：`{ ...rect, width, height, tableColWidths, tableRows }`，去掉现有 `rect as never`；
  5. 西/北向手柄以 `origin.left + origin.width`、`origin.top + origin.height` 为锚回算 `left/top`。
- 钳制顺序固定：`calcResizeRect` 3.5mm → 区约束 → 矩阵下限 → `maxWidth`（effectiveMax）。矩阵结果是表格尺寸的最终权威，不得把矩阵钳制塞进 `calcResizeRect`。
- 拖拽中不重绘 `colgroup`/`tr`，仅外框跟手（`patchElementDom` 现状）；提交后按新矩阵重绘。若实测发现 `width:100%` 的浏览器列分配与矩阵比例不一致导致跳变，再在 live 层补定点更新（参考列宽手柄 `packages/canvas/src/shell/table.ts:774-784`），作为验收项。
- `commitLive` 不变：一次交互仍只记一条历史。
- 缩放不跨区：mouseup 后 `dragStop` 的 `finalizeElementZone` 不再因缩放改写 `zone`。

### 3. 归区钳制的矩阵同步（统一收敛）

现状：`dragStop → finalizeElementZone → clampToZone` 直接改写 `width/height`（`packages/core/src/designer/utils/zone-layout.ts:62-68`），表格矩阵不跟随；下次加载又按矩阵重派生（自愈），形成钳制/自愈振荡。表格没有 `zoneAllowed`，中心点跨入页眉/页脚即被拒并钳回。

本次改动：对表格元素，钳制后按钳后矩形重跑 `scaleTableMatrix` 并回写矩阵与 `width/height`；若钳后矩形小于矩阵下限和，保留矩阵并接受溢出（与加载自愈口径一致）。移动与缩放两条路径同时生效；缩放路径由 §2 的区约束保证通常不触发。

### 4. 行高语义与实测自愈

`TableRow.height` 是 min-height 语义（`packages/core/src/designer/types.ts:276`）。设计态每次绘制后 `measureTableDom` 用 `<table>` 实测高度回写 `options.height`（`packages/canvas/src/shell/table.ts:805-831`，容差 `HEIGHT_EPSILON_MM = 0.1`）。因此：

- 不变式：`width` 严格等于列宽和；`height` 是 min-height 语义下的派生值，允许实测自愈。
- 分页端按 `max(options.height, 行高和)` 取值（`packages/core/src/render/pagination-engine.ts:163-178`），设计态与出纸一致性由 min-height 语义保证，而非严格相等。
- 集成断言只在无内容溢出的行上断言 `height === 行高和`；另补「缩到内容高度以下 → `height` 被自愈改写、矩阵不变」的守护用例。

### 5. 渲染与契约

不改。`matrixTableHtml` 继续以列宽和出纸，正因为矩阵已被同步，设计态与出纸才一致。契约的 `TABLE_COL_WIDTH_MISMATCH` 只校验列宽和与 `width` 的差，方案保证精确相等，不会新增告警；契约不校验 `height` 与行高和。

## 验证

- core 单测（`packages/core/src/designer/utils/__tests__/table-matrix.spec.ts`）：
  - 等比分摊且总和精确等于量化目标（含除不尽的小数，如 3 列分 100/101）；
  - 缩小方向触底：目标低于「列数×5mm / 行数×3mm」时返回值恰为下限和，未触底项比例保持；
  - legacy 低于下限：列 3mm / 行 2mm 输入下下限为 3/2，不强行抬到 5/3；
  - 宽度上限：`maxWidth < 当前列宽和` 时不强制收缩、也不再增长；`maxWidth ≥ 当前和` 时仅封顶增长；
  - 纯高度缩放不改列宽（值断言）；纯宽/纯高单维原样返回；
  - 空矩阵不报错；行对象浅拷贝且 `cells` 引用不变（`toBe`）；
  - 缩放后再调 `syncTableElementSize` 不改变 `width/height`。
- canvas 集成测试：挂载 `<print-designer>`，插入表格，选中后在手柄上派发 `mousedown` → `window mousemove/mouseup`：
  - se/e/w/n/s 各手柄提交后 `width === 列宽和`、列宽等比变化（无溢出内容行时 `height === 行高和`）；
  - 西/北手柄锚点：`left/top === 原右/下边界 − 新尺寸`，钳制时不漂移；
  - 撤销同时恢复矩阵与矩形（`toEqual`）；
  - locked 元素不启动缩放（`beginResize` 既有守护）；
  - 缩放不跨区、不改写 `zone`；归区钳制后的矩阵同步守护用例。
- 分页回归（强制）：行高写入 `tr height`（`html-generator.ts:931`）→ DOM 实测行高（`print/measure.ts:27`）→ 分页切片（`pagination-engine.ts:1140`），属于「影响分页的行为」。必须执行 `npm run test:pagination` 与 `npm test -w @worm-print-platform/core`，并补行高放大导致跨页/续页、尾元素落位变化的用例。
- 命令：`npm test -w @worm-print-platform/core`、`npm test -w @worm-print-platform/canvas`、`npm run typecheck -w @worm-print-platform/canvas`、`npm run build`；真实浏览器八手柄实测（含 w/n 锚点与跨区场景）。

## 留给实现者的决定

- 量化辅助函数的实现细节（最大余数 + 下限托底的具体写法）。
- 集成测试的拖拽像素换算与容差。
- live 层是否补 `colgroup`/`tr` 定点更新（以实测是否跳变为准）。
- 若 §3 的边界组合无法收敛，降级为锁定表格整体缩放（方案 2），保留列宽手柄。
