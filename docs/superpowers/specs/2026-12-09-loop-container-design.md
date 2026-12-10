# 循环元素容器（复合项模板）设计

日期：2026-12-09
状态：已按 2026-12-10 联合评审修订（仅方案，不含实现）

## 意图与背景

用户需要一个「元素容器」：容器内按数组循环生成多个项，每个项是一个固定宽高的小画布，项内可以放文本、图片、条形码、二维码和形状。容器支持两种高度模式：

- 固定高度：超出容器的内容直接截断。
- 动态高度：按行分页，保证每一行的项完整输出；当前页放不下整行时换页，不拆行。

现状盘点：

- 已有 `flowList`（流式列表）支持固定/动态高度、按行分页、数组循环，但循环项只能输出纯文本，不能放复合子元素。
- `packages/core/src/render/data-binder.ts` 的 `bindFlowListData` 已实现「列表源解析 → 逐项求值 → `_flowItems` / `_flowRows`」；`detectFlowListKey` / `resolveListSource` 支持 `dataSource → fields → 顶层第一个数组` 三级解析。
- `packages/core/src/render/flow-list.ts` 已有列宽、跨列、占位换行、行高和间距的纯逻辑；`layoutFlowList` 当前按文本估算宽度。
- `packages/core/src/render/pagination-engine.ts` 的 `paginateFlowList` 已支持按排布行切片、逐行测量、页面切片重复容器边框/背景/内边距；动态列表判据写死 `type === 'flowList'`。
- `packages/core/src/render/html-generator.ts` 的 `case 'flowList'` 已实现固定/动态两种输出；动态切片走 `flow-list-slice`。
- `packages/canvas/src/shell/flow-list.ts` 与 `property-panel.ts` 已有流式列表的画布预览、属性台和文本模式编辑入口。
- 表格单元格不是顶层元素，而是表格内部的子结构；这为「项模板子元素不进顶层 `elements`」提供了现成先例。
- 仓内没有独立 `svg` 元素类型；用户所说的「SVG」已澄清为矩形、椭圆、横线、竖线等形状，直接复用 `rect / oval / hline / vline`。

## 已确认决策

| 编号 | 决策 |
| --- | --- |
| D1 | 载体：扩展现有 `flowList`，不新增元素类型；新增可选的 `flowItemTemplate`，没有该字段时保持旧文本模式。 |
| D2 | 一个容器绑定一个数组；每次循环生成一个项容器；多个列表用多个 `flowList` 纵向拼。 |
| D3 | 方向由负责排布直接子级的容器持有：`row` 从左到右满列换行；`column` 一项一行。项内部子元素绝对定位，不继承方向。 |
| D4 | 项是固定宽高的小画布；子元素按相对项框的 mm 坐标绝对定位，不随跨列缩放。 |
| D5 | 复合项按 `flowItemWidth` 设计宽度判断跨列，不按文本测量；跨列后项框变宽，子元素不缩放，超出项框裁切。 |
| D6 | 高度模式复用 `flowLayoutMode: 'fixed' | 'dynamic'`；固定模式截断，动态模式按行分页。 |
| D7 | 项模板 v1 子元素白名单：`text / image / barcode / qrcode / hline / vline / rect / oval`；`longText / html / table / 嵌套 flowList` 不纳入。白名单常量 `FLOW_ITEM_CHILD_TYPES` 由 core 单一导出，contract / canvas / MCP 文档引用同一清单。 |
| D8 | 项模板使用独立编辑态；子元素不进入顶层图层，选中/拖拽/撤销重做在项模板上下文内完成；进出编辑态本身不修改模板 JSON。 |
| D9 | 项本身支持独立背景、边框、圆角，铺满分配到的实际项框。 |
| D10 | 横向列间距复用 `flowGapX`，新增纵向行间距 `flowGapY`；`column` 方向只用 `flowGapY`。 |

## 目标 / 非目标 / 反目标

**目标**

1. 在现有 `flowList` 上支持「数组循环 + 复合项模板 + 固定/动态高度」。
2. 项模板内支持文本、图片（含 `.svg` 资源）、条码、二维码、横线、竖线、矩形、椭圆。
3. `row` 方向按 `flowColumns` 排布，按 `flowItemWidth` 自动跨列；`column` 方向一项一行。
4. 固定模式按容器高度裁切；动态模式按行分页，整行移页，不拆项、不拆行。
5. 项级背景、边框、圆角自动铺满实际项框；子元素坐标始终相对项框内容区。
6. 复用现有列表源解析、表达式求值、`textFit`、分页切片、画布属性台和契约校验。
7. 存量模板零迁移：没有 `flowItemTemplate` 时，`flowList` 的文本模式行为逐字不变。

**非目标**

- `longText`：默认 `textFit=autoHeight`，会撑高项框，破坏固定项高假设；v1 用 `text` 的 `clip/shrink` 处理。
- `html`：涉及脚本/样式清洗与三端一致性，v1 不纳入项模板。
- `table`、嵌套 `flowList`：会引入二级布局与分页，v1 不做。
- 内联可编辑 SVG：v1 只支持形状和 `.svg` 图片资源。
- 项高自动增长：项始终固定高；内容超出由 `textFit` 或 `overflow:hidden` 处理。
- 外层静态容器 + 内层循环子容器：v1 的容器本身就是循环容器；静态内容放在容器外。
- 多列表统一分页：v1 每个容器独立分页。
- 项模板内再嵌项模板。

**反目标**

- 不绕过契约校验用未知字段承载语义。
- 不引入第三方依赖；不破坏 `core → plugin-kit → canvas → 宿主` 分层。
- 不让新增字段在出纸静默丢失。
- 不为一次性代码提前抽象；每行改动都能追溯到本需求。

## 数据模型

`flowList.options` 字段：

```text
dataSource?: string                     // 显式列表源；缺省时尝试自动识别
flowLayoutMode: 'fixed' | 'dynamic'     // 复用现有
flowDirection: 'row' | 'column'         // 新增，缺省 row
flowColumns?: number                    // 现有，仅 row 生效，缺省 4
flowItemWidth?: number                  // mm，跨列需求宽度；缺省=单列宽
flowItemHeight?: number                 // mm，项高；缺省回落 flowRowHeight(8)
flowGapX?: number                       // 现有，row 横向列间距
flowGapY?: number                       // 新增，纵向行间距，缺省 0
flowAutoSpan?: boolean                  // 现有，仅 row 生效
flowMaxSpan?: number                    // 现有，仅 row 生效
flowItemTemplate?: FlowItemElement[]    // 新增，项模板
flowItemBackgroundColor?: string        // 项背景
flowItemBorderWidth?: number            // pt
flowItemBorderColor?: string
flowItemBorderRadius?: number           // mm
formatter?: string                      // 旧文本模式专用
flowRowHeight?: number                  // 旧文本模式；项高缺省回落值
```

单位约定：

- 项宽、项高、间距、圆角、子元素 `left/top/width/height` 一律用 `mm`。
- 边框宽度用 `pt`。
- 不向模板写入 `px`；画布 DOM 量测值必须经 `packages/core/src/unit-system.ts` 换算回 `mm` 才能写回模型。

`FlowItemElement` 复用现有元素结构，只限制类型白名单（`FlowItemChildType`，白名单常量 `FLOW_ITEM_CHILD_TYPES` 由 core 单一导出）：

```ts
type FlowItemChildType =
  | 'text'
  | 'image'
  | 'barcode'
  | 'qrcode'
  | 'hline'
  | 'vline'
  | 'rect'
  | 'oval'

interface FlowItemElement {
  id: string
  type: FlowItemChildType
  options: {
    left: number
    top: number
    // width / height 按子类型必填：hline 用 width、vline 用 height，其余类型四键齐全
    width?: number
    height?: number
    // 其余字段沿用各元素现有 options
  }
}
```

约束：

- `flowItemTemplate` 不存在：走现有文本模式，`formatter` / `flowRowHeight` 语义不变。
- `flowItemTemplate` 存在：进入复合项模式；`formatter` 不再参与渲染。
- `flowItemTemplate: []` 合法，表示项模板没有子元素，渲染为空项框；但设计器的「进入编辑态」不得主动写入 `[]`，首个项内子元素添加时才创建该字段，保证仅进出编辑态不改变出纸结果。
- 子元素 `left/top/width/height` 相对项框内容区；边框宽度从内容区外沿扣除。
- 子元素不允许 `flowList`、`table`、`html`、`longText`，契约层直接拒绝。

### 项级样式

- `flowItemBackgroundColor`：缺省透明；铺满实际项框。
- `flowItemBorderWidth`：缺省 `0`，单位 `pt`；四边同宽，v1 不做分边。
- `flowItemBorderColor`：缺省沿用元素边框色或 `#333`。
- `flowItemBorderRadius`：缺省 `0`，单位 `mm`；四角同值，v1 不做分角。
- 项框使用 `box-sizing: border-box`；背景铺满边框盒，子元素相对内容盒定位，`overflow:hidden` + 圆角裁切。

## 排布算法

### 基础量

```text
contentWidth = flowContentWidthMm(element.width, flowPadding)
columns      = flowDirection === 'row' ? resolveFlowColumns(flowColumns) : 1
gapX         = flowDirection === 'row' ? resolveFlowGapX(flowGapX) : 0
gapY         = resolveFlowGapY(flowGapY)        // 缺省 0
colW         = (contentWidth - (columns - 1) * gapX) / columns
itemHeight   = flowItemHeight ?? flowRowHeight ?? 8
```

`colW <= 0` 时按 1 列、`gapX = 0` 兜底，并记诊断，不输出负宽度。

### 跨列

`flowDirection === 'row'` 时：

```text
if flowAutoSpan !== true:
    span = 1
else if flowItemWidth <= colW:
    span = 1
else:
    span = ceil((flowItemWidth + gapX) / (colW + gapX))
    span = min(span, flowMaxSpan, columns)
```

对应不等式：

```text
span * colW + (span - 1) * gapX >= flowItemWidth
```

边界：

- `flowItemWidth` 缺省取 `colW`，即默认单列。
- `flowMaxSpan` 缺省沿用现有 `resolveFlowMaxSpan` 口径，受 `columns` 上限约束。
- 计算出的 `span > columns` 时钳到 `columns`，并记「项宽超过可分配宽度」诊断。
- `flowAutoSpan !== true` 且 `flowItemWidth > colW`：固定 1 列，记「项将裁切」诊断，不偷偷改用户值。

### 行排布

`row` 方向按占位式排布：

1. 维护当前行剩余列数 `remaining = columns`。
2. 对每个项计算 `span`。
3. 若 `span > remaining`，结束当前行，新开一行，`remaining = columns`。
4. 将项放入当前行，`remaining -= span`。
5. 行内项之间用 `flowGapX`；行与行之间用 `flowGapY`。
6. 末行不补足：最后一行按实际项数排布，剩余列位自然留空；不生成空项框、不拉伸已有项宽。

`column` 方向：

1. 每项单独一行。
2. `span = 1`，实际项框宽 = `contentWidth`。
3. 忽略 `flowColumns`、`flowAutoSpan`、`flowMaxSpan`。
4. 项与项之间用 `flowGapY`。

### 实际项框

- `row`：实际项框宽 = `span * colW + (span - 1) * gapX`。
- `column`：实际项框宽 = `contentWidth`。
- 实际项框高 = `itemHeight`。
- `flowItemHeight` 在项模板模式下是固定高度，不是旧文本模式的 `min-height` 语义；旧模式仍按 `flowRowHeight` 的最小高撑开。
- `flowItemWidth` 只是「跨列需求宽度」，不是最终渲染宽度；项框可以比它宽，多出的区域由项背景/边框铺满，子元素保持左上角坐标，不缩放。
- 子元素超出项框内容区时按元素自身 `textFit` 或 `overflow:hidden` 裁切。

### 默认值

| 字段 | 缺省 |
| --- | --- |
| `flowDirection` | `row` |
| `flowColumns` | 4 |
| `flowItemWidth` | 单列宽 `colW` |
| `flowItemHeight` | `flowRowHeight`，再缺省 8mm |
| `flowGapX` | 沿用现有 `resolveFlowGapX` |
| `flowGapY` | 0 |
| `flowAutoSpan` | `false` |
| `flowMaxSpan` | 沿用现有 `resolveFlowMaxSpan` |
| `flowItemBackgroundColor` | 透明 |
| `flowItemBorderWidth` | 0pt |
| `flowItemBorderColor` | 沿用元素边框色或 `#333` |
| `flowItemBorderRadius` | 0mm |

默认值变更需同步 `createDefaultOptions('flowList')`（`packages/core/src/designer/utils/element-factory.ts`）与 `element-factory.spec.ts` 快照；不改默认值的字段保持缺省即旧行为。

## 数据绑定

绑定入口仍是 `packages/core/src/render/data-binder.ts` 的 `bindFlowListData`。以 `Array.isArray(el.options.flowItemTemplate)` 分流：

### 旧文本模式

- `flowItemTemplate` 不存在：完全走现有逻辑，`formatter` 逐项求值，固定模式写 `_flowItems`，动态模式写 `_flowRows`。
- 不为旧模板补任何新字段，保证存量模板的绑定产物逐字不变。

### 复合项模式

1. 解析列表源：
   - 显式 `dataSource` 优先，沿用 `resolveListSource` 的「显式键不存在就返回空列表」语义，不再扫顶层数组兜底。
   - 未显式声明时，从项模板子元素的表达式里收集候选数组键：`text` 看 `formatter`，`image` 看 `src`，`barcode` / `qrcode` 看 `formatter`，形状不参与。
   - 候选键唯一：用它作为列表源。
   - 候选键多于一个：回退 `resolveListSource` 的「顶层第一个数组」，并记诊断，提示显式配置 `dataSource`。
   - 没有候选键：同样回退顶层第一个数组，保持与旧模式一致的兜底口径。
2. 逐项生成绑定实例：
   - 深拷贝 `flowItemTemplate`，避免多个项共享同一份子元素对象。
   - 每项上下文沿用 `{ ...data, ...item, [key]: item }`，并连同 `key` 一起写入实例（`itemCtx` / `key`），供页码最终趟还原 `{列表.字段}` 前缀。
   - 对每个子元素调用现有 `bindElement` 的内容绑定语义（含 `baseUrl` 图片基址贯通）；项内子元素只做内容求值，不应用 `dynamic` 几何/可见性规则，避免项内布局在逐项求值后变化。
   - 引用了 `{pageIndex}` / `{totalPages}` 的子元素沿用 `rawFormatter` 机制：绑定阶段保留原表达式，渲染趟在项内用 `{ ...pageVars, data: itemCtx }` 重新求值（唯一求值点）。
   - 子元素 `left/top/width/height` 不做表达式求值，保持模板作者填写的 mm 数值。
3. 写入内部字段：
   - `_flowItemInstances`：按项序号保存 `{ index, key?, itemCtx, children }`，供渲染、测量回写和页码重算使用。
   - `_flowItemRows`：动态模式下的排布行，元素为 `{ items: [{ index, span }] }`；固定模式不写，避免为兼容模式增加字段。
   - 不再写 `_flowItems` / `_flowRows`，防止旧渲染分支误读；无 `flowItemTemplate` 时也不写任何 `_flowItem*` 字段。
4. 诊断：
   - `flowItemTemplate` 与 `formatter` 同时存在：模板优先，`formatter` 不参与渲染，并提示「项模板已接管，旧单元模板被忽略」。
   - 候选列表源不唯一：提示显式 `dataSource`。
   - 列表为空：照常输出空实例数组，由渲染阶段决定空容器表现。
   - 诊断写入 `_flowItemDiagnostics`（仅非空时），由属性台展示；不写回设计态 JSON。

### 内部类型

命名以实施计划为准（2026-12-10 评审统一），设计文档此前使用的 `elements` / `cells` / `itemIndex` 不再保留：

```ts
interface FlowItemInstance {
  index: number
  key?: string                                  // 列表源字段名，用于还原 {list.field} 上下文
  itemCtx: Record<string, unknown>               // { ...data, ...item, [key]: item }
  children: TemplateElement[]
}

interface FlowItemPlacement {
  index: number
  span: number
}

interface FlowItemRow {
  items: FlowItemPlacement[]
}
```

`_flowItemInstances` 与 `_flowItemRows` 只存在于绑定后的运行态模板，不写回设计态 JSON。

## 渲染

`packages/core/src/render/html-generator.ts` 的 `case 'flowList'` 继续保留旧分支；仅当 `_flowItemInstances` 存在时走新的项模板渲染。动态切片 `renderFlowListSlice` 与 `paginateFlowList` 同样按 `_flowItemRows` 是否存在分流。

### 项框

每个项框：

```text
position: relative
box-sizing: border-box
width: 实际分配宽度
height: flowItemHeight
background: flowItemBackgroundColor
border: flowItemBorderWidth(pt) solid flowItemBorderColor
border-radius: flowItemBorderRadius(mm)
overflow: hidden
```

- 子元素绝对定位在项框内，`left/top/width/height` 直接输出 mm。
- 子元素坐标基准是项框内容盒（边框以内）；`overflow:hidden` 与圆角共同裁切越界内容。
- 跨列只改变项框宽度，不改变子元素坐标和尺寸。
- 项框宽度由排布结果决定，不使用 `flowItemWidth` 直接落纸。

### 固定模式

- 容器沿用现有定位、宽、高、`overflow:hidden`。
- 网格：`display:grid`、`grid-template-columns:repeat(N,minmax(0,1fr))`、`column-gap:flowGapX`、`row-gap:flowGapY`、`grid-auto-rows:flowItemHeight`。
- 每个项框按 `span` 写 `grid-column:span k`。
- 超出容器高度的行由 `overflow:hidden` 裁掉，允许出现半行；不因裁切换页。
- 空列表仍渲染空容器框，保留背景、边框和内边距。

### 动态模式

- 容器不写死高度，`height:auto`、`overflow:visible`，使用现有 `flowSliceChromeStyle` 的边框、背景、内边距和 `box-sizing:border-box`。
- 每一排项输出一个 `.print-flow-row`，行内用网格排布；行高固定为 `flowItemHeight`，便于测量和分页。
- `flowGapY` 加在行与行之间：同一片内第一行前不加，最后一行后不加；分页切片跨页时，新片第一行前不加。
- 每个分页切片重复容器边框、背景和内边距；切片的 `startFlowRow` / `endFlowRow` 仍是全局行索引。
- 单行高于整页可用高度时，按现有分页口径留在空页并标 `overflow`，不拆项、不拆行。
- 空列表不输出空切片，也不产出只有边框的空白页。

### 子元素渲染

- 复用现有 `renderElement` 整壳渲染子元素（不另抽内容助手），由 `RenderCtx.elementKeyPrefix` 提供项内复合键；项框负责外层定位与尺寸，子元素不写页面定位。
- `text` 的 `textFit` 只允许 `clip` / `shrink`；`autoHeight` 在契约层拒绝，渲染层兜底按 `clip` 并提示，防止撑高项框。
- `shrink` 的 `data-fit-key` 使用项模板复合键，例如 `fi|flowId|itemIndex|childId`，不能直接用子元素 `id`：同一个子元素在 N 个项实例里会重复。`flowId` / `childId` 不得含 `|`。
- 项内子元素只输出 `data-fit-key`，不输出 `data-measure-id`：测量结果按顶层元素 id 归一，子元素记录只会成为垃圾条目；前缀 `data-element-id` 还会让最终趟跳过容器自身的落位回读。
- 测量趟把复合键对应的字号写回 `_flowItemInstances[itemIndex].children` 的对应子元素；最终趟用同一键读取 `_fitFontSize`。
- 页码表达式只在渲染趟处理：`renderFlowItemInstance` 对子元素 `rawFormatter` 用 `{ ...pageVars, data: itemCtx }` 重新求值。`withPageNumbers` / `templateReferencesPageNumbers` 不递归项实例（它们只有顶层上下文，递归会用错数据），避免双重求值串值。
- 旧 `flowRowsHtml` 只服务文本模式；新增项模板行输出，避免改动旧输出。

## 测量与分页

### 测量

- 项模板模式下每一行高度固定为 `flowItemHeight`，不随子元素内容撑高。
- 测量趟仍渲染完整的动态列表（所有行、所有项实例），以便：
  - 子元素 `shrink` 字号能按实际 DOM 宽度/高度求解；
  - `dom-executor` 仍按 `.print-flow-row[data-flow-row-index]` 读取行高；
  - `normalizeMeasurements` 继续把行高写入 `measuredFlowRowHeights`。
- 行高实测值应与 `flowItemHeight` 一致；若测量链路缺行，分页回退到 `flowItemHeight`，不按短数组截断。
- `applyTextFitSizes` 增加项模板复合键解析；**先**处理 `fi|...`，再走现有元素级/单元格级逻辑（现有实现只在元素 id 命中时才 `continue`，顺序反了会把 `fi|...` 当作未知元素 id 静默丢弃）。
- 项模板子元素 `id` 在单个模板内必须唯一；跨项实例允许重复，由复合键区分。

### 分页

`paginateFlowList` 的改动：

1. 行数据源从 `_flowRows` 改为 `_flowItemRows ?? _flowRows`，旧文本模式行为不变。
2. 行数仍由 `_flowItemRows.length` 决定；空行区间不产出切片。
3. 计算可用高度时，`flowGapY` 计入行间开销：

```text
need(r) = rowHeight(r) + (r > sliceStart ? gapY : 0)
```

4. 当前页放不下 `need(r)` 时，先把已积累的行收片，再换页重试；换页后的第一行不加 `gapY`。
5. 单行高于整页时，仍按现有「留在空页 + overflow」处理；`gapY` 不参与该判断。
6. 尾部让位/最后一行移页逻辑中的 `finalRowsH` 必须把行间 `gapY` 计入，避免最后一页假溢出或假放得下。
7. `flowGapY` 只在同一片内生效；分片边界不补间距。
8. 尾行移页分支中 `sliceRows` 的增减必须按 `need(r)` 换算，不能减裸 `rowHeight`；项模式下测量缺行回落 `flowItemHeight`。

`isDynamicFlowList` 判据不需要改：`type === 'flowList' && flowLayoutMode === 'dynamic'` 对两种模式都成立。

## 设计器

### 编辑态

- 双击 `flowList`：已有 `flowItemTemplate`（含空数组）时进入项模板编辑态；没有该字段时保留现有 `formatter` 弹窗，避免旧用户习惯被打断。
- 进入编辑态只切换状态，不写入 `flowItemTemplate`；首个项内子元素添加时才创建数组并记录一次可撤销的历史，退出编辑态不改模板。
- 属性台提供「编辑项模板」按钮；旧模板另提供「转为项模板」入口。
- 进入编辑态后，画布只显示一个项框，隐藏其他项实例；项框尺寸：
  - `row`：宽取 `flowItemWidth`（缺省单列宽），高取 `flowItemHeight`；
  - `column`：宽取容器内容宽，高取 `flowItemHeight`。
- 画布显示列边界、`flowGapX`、实际跨列宽度参考线；跨列后的实际宽度与设计宽度不同时，明确标出右侧/底部留白或裁切区。
- 素材面板只允许拖入白名单类型；拖入 `longText / html / table / flowList` 时拒绝并提示。
- 子元素坐标用现有 mm 吸附/网格；允许拖出项框，但标「出纸将裁切」警告。
- 项模板子元素不进入顶层图层；编辑态图层树只显示当前项模板的子元素，退出后恢复顶层图层。
- 选中、拖拽、缩放、属性修改、撤销重做都在项模板上下文内完成；N 个虚拟项实例不参与选中和撤销栈。

### 属性台

在现有 `flowList` 分组内新增/调整：

- 方向：`row` / `column`。
- 列数：仅 `row` 显示；沿用现有列数输入与建议值。
- 项宽：仅 `row` 显示，单位 mm；提示「这是跨列需求宽度，实际项框可能更宽」。
- 项高：单位 mm；缺省显示回落后的 `flowRowHeight`。
- 横向间距：仅 `row` 显示，沿用 `flowGapX`。
- 纵向间距：`flowGapY`，`row` 与 `column` 都显示。
- 自动跨列、最大跨列：仅 `row` 显示。
- 项背景、项边框宽度（pt）、项边框颜色、项圆角（mm）。
- 编辑项模板按钮。
- 数据源：显式 `dataSource` 输入，允许留空自动识别；自动识别歧义时显示 `_flowItemDiagnostics` 中的诊断（同一区域也展示模板与 `formatter` 并存提示）。

`column` 下隐藏 `flowColumns`、`flowItemWidth`、`flowGapX`、`flowAutoSpan`、`flowMaxSpan`；保留 `flowGapY`、项高和项样式。

### 预览与提示

- 非编辑态按测试数据渲染实际项布局；无数据时渲染一个空项框，保证画布可见。
- 画布预览必须与出纸共用 `layoutFlowItems` / `flowSpanWidthMm`，不能另写一份跨列算法。
- 提示项：
  - `flowItemWidth` 超过最大可跨列宽度；
  - `flowAutoSpan` 关闭且 `flowItemWidth > colW`；
  - 子元素超出项框；
  - 项内 `textFit=autoHeight`；
  - `flowItemTemplate` 与 `formatter` 同时存在；
  - 列表源识别歧义。

## 兼容性与迁移

- 没有 `flowItemTemplate` 的模板：绑定、排布、渲染、分页、画布预览全部保持旧路径；新增字段不参与，旧快照应逐字通过。设计器仅进入/退出编辑态不会创建 `flowItemTemplate`，因此不会触发项模式分流。
- `flowItemTemplate` 存在：`formatter` 不再参与渲染；保留字段用于回退和「转为项模板」。
- `flowItemWidth` 缺省取单列宽；`flowItemHeight` 缺省回落 `flowRowHeight`，再缺省 8mm；不改变旧文本模式的行高语义。
- `flowColumns` 继续保留现有必填契约，`column` 模式忽略该值但仍保留字段，避免静态能力清单与存量模板分叉。
- 既有等分需求文档里的 `flowAxis`、`flowEqualSize` 尚未实现；本设计不实现等分。若两条需求都落地，`flowAxis` 与本设计的 `flowDirection` 合并为一个字段，不保留双字段。
- 「转为项模板」建议：把旧 `formatter` 转成一个 `text` 子元素，坐标 `0,0`，宽高为项框内容区，`textFit='clip'`；保留原 `formatter`，用户可回退。该操作是显式入口且一次可撤销；模板与 `formatter` 并存会触发 `FLOW_ITEM_TEMPLATE_BOTH` 提示。

## 契约、i18n、MCP、PARITY

### 契约

- `packages/contract/src/schema/element.ts`：`flowItemTemplate` 作为结构化字段登记到 `STRUCTURED_OVERRIDES['flowItemTemplate']`（该表按 option 键扁平索引，不存在按元素类型的嵌套）；子元素 schema 只允许白名单类型；`flowDirection` 为 `row|column` 枚举。
- 子元素 options 复用 `elementOptionsSchema` 的字段定义，几何必填按子类型走 `ELEMENT_KINDS` 口径（hline 不要求 `height`、vline 不要求 `width`），不做「四键一律必填」。
- `packages/contract/src/kinds.ts`：`flowList` 的说明补充项模板与方向；`flowColumns` 必填口径保持不变，`dataSource` 移除必填。
- `packages/contract/src/inspect.ts` 新增诊断，并同步 `InspectCode` 联合类型：
  - `FLOW_ITEM_TEMPLATE_BOTH`：模板与 `formatter` 同时存在（warning）。
  - `FLOW_ITEM_UNSUPPORTED_TYPE`：子元素类型不在白名单（error）。
  - `FLOW_ITEM_TEXT_FIT_AUTOHEIGHT`：项内 `text` 使用 `autoHeight`（error 或归一化 warning）。
  - `FLOW_ITEM_WIDTH_CLIPPED`：项宽超过可分配宽度或关闭自动跨列（warning）。
  - `FLOW_ITEM_CHILD_OUT_OF_BOUNDS`：子元素超出项框（warning）。
  - `FLOW_ITEM_DUPLICATE_ID`：同一项模板内子元素 id 重复（error）。
  - `FLOW_ITEM_ON_NON_FLOW_ELEMENT`：非 `flowList` 元素携带 `flowItemTemplate`（error）。
- 校验数值：`flowItemWidth/Height` 为正 mm，`flowGapY >= 0`，`flowItemBorderWidth >= 0` pt，`flowItemBorderRadius >= 0` mm；非法值按缺省/0 兜底并报错。
- 旧模板无 `flowItemTemplate` 时，不得因新增字段缺失报错。

### i18n

- 新增属性标签、分组标题、提示文案、诊断文案，落在 `packages/core/src/i18n/messages/`。
- `packages/core/src/i18n/locale-keys.json` 同步；执行 `npm run i18n:keys -w @worm-print-platform/core`。
- 三语同步：zh-CN / en-US / th-TH 均不得留空；不允许裸 key。
- 新增键采用语义命名（如 `flow.direction`）；存量编号键（`flowList.kNN`）保持不变，不做批量重命名。

### MCP

- 更新 `skills/worm-print/references/topics/mcp-template-schema.md`：`flowDirection`、`flowItemWidth/Height`、`flowGapY`、`flowItemTemplate` 子元素白名单、单位、项样式字段。
- `print_element_kinds` 不新增类型；`print_draft_template` 的 flowList 选项说明补充项模板。
- 明确 AI 不得生成 `longText / html / table / nested flowList` 作为项模板子元素。

### PARITY

- `packages/canvas` 原生实现为权威；`packages/canvas/src/vue3` 门面只负责属性透传与事件，不复制项模板编辑 UI。
- 逐字 parity 测试覆盖：旧文本模式输出不变；项模板模式的 fixed/dynamic、row/column、跨列、间距、项样式。

## 测试矩阵

### core 纯逻辑

- `packages/core/src/render/__tests__/flow-list.spec.ts`（在现有文件上扩展）：
  - row：1 列、多列、跨 k 列、当前行剩余不足整项下移、`flowMaxSpan` 钳制、`flowColumns` 上限、`flowAutoSpan=false` 固定 1 列。
  - column：一项一行、忽略列数/自动跨列、实际宽=内容宽。
  - 间距：`flowGapX` 只影响 row，`flowGapY` 行间生效，首行前/末行后不加。
  - 边界：`colW<=0`、项宽缺省、项宽超过可分配宽度、`flowAutoSpan=false` 且项宽超列宽、剩余列不足整项下移、空模板。

### 数据绑定

- `packages/core/src/render/__tests__/flow-item-binding.spec.ts`（新建）：
  - 显式 `dataSource` 优先，显式键不存在返回空列表。
  - 从 `text.formatter` / `image.src` / 码制 `formatter` 自动识别唯一数组键。
  - 多候选回退顶层第一个数组并记诊断。
  - 每项上下文同时暴露列表前缀与行内字段。
  - 模板与 `formatter` 并存时模板优先。
  - 旧 `formatter` 模式绑定产物不变；无 `flowItemTemplate` 时不写任何 `_flowItem*` 字段。
  - 页码表达式保留 `rawFormatter`，并写入正确的项实例。
  - 项内相对图片地址按 `baseUrl` 拼接。

### 渲染

- `packages/core/src/render/__tests__/flow-item-render.spec.ts`（新建）：
  - fixed：容器 `overflow:hidden`、项框背景/边框/圆角、子元素绝对定位 mm、半行裁切。
  - dynamic：逐行输出、行高=`flowItemHeight`、`flowGapY`、切片重复容器边框/背景/内边距。
  - 跨列：项框变宽、子元素不缩放、超出裁切。
  - 空列表：fixed 空框、dynamic 无切片。
  - 项内 `text` 的 `clip` / `shrink`；`autoHeight` 兜底。
  - 页码表达式在项内按页重算。
  - 项内子元素只输出 `data-fit-key`，不输出 `data-measure-id`。

### 测量与分页

- `packages/core/src/print/__tests__/measure.spec.ts`：项模板动态列表行高写入 `measuredFlowRowHeights`。
- `packages/core/src/print/__tests__/apply-text-fit.spec.ts`：复合键 `fi|flowId|itemIndex|childId` 写回指定项实例，未命中静默跳过。
- `packages/core/src/render/__tests__/flow-list-pagination.spec.ts`：整行移页、`flowGapY` 计入预算、跨页首行不加间距、单行超高 overflow、尾行让位、空列表无空页。
- `packages/core/src/browser/__tests__/dom-executor.spec.ts`：项模板行仍被 `data-flow-row-index` 正确测量。

### 契约 / 画布 / i18n / MCP

- `packages/contract/src/__tests__/element.test.ts`、`inspect.test.ts`、`option-meta.test.ts`：嵌套子元素 schema、白名单、诊断（`inspectTemplate(...).findings`）、旧模板兼容。
- `packages/canvas/src/shell/__tests__/flow-list.spec.ts`、`property-panel` 相关测试：方向切换、row 专属字段显隐、项宽提示、编辑项模板、图层隔离、撤销重做；`flowItemChild` 表达式目标在 `plugin-kit` 类型层与 canvas 保存分支各有测试。
- `packages/canvas/src/__tests__/expression-dblclick.spec.ts`：有模板时双击进入项模板编辑；无模板时保留 formatter 弹窗。
- `packages/canvas/src/shell/__tests__/i18n-shell.spec.ts`：新增标签/提示有译文，无裸 key。
- `skills/worm-print/references/topics/mcp-template-schema.md` 的 schema 快照：`flowItemTemplate` 字段与白名单。

### 三端出纸

- 浏览器打印、服务端 PDF、桌面客户端静默打印各跑一份 fixed/dynamic 样例；客户端一路至少运行 `npm test -w @worm-print-platform/client`，链路未覆盖时在验收记录中写「未验证」。
- PDF 截图/字节校验：项框边框、圆角、跨列宽度、行间距、分页切片重复容器、文本 shrink 结果一致。
- PARITY：旧文本模式输出快照逐字不变；项模板的 fixed/dynamic、row/column、跨列、间距、项样式以 canvas 原生实现测试为准（`packages/canvas` 为权威实现，`/vue3` 门面只透传属性与事件）。

## 验收

按 `worm-print-acceptance` 技能执行，至少包括：

```bash
npm run build
npm test -w @worm-print-platform/core
npm run test:pagination
npm test -w @worm-print-platform/contract
npm test -w @worm-print-platform/canvas
npm run test -w @worm-print-platform/render
npm test -w @worm-print-platform/client
npm run i18n:keys -w @worm-print-platform/core
```

手工验收：

1. 旧 `flowList` 文本模板的绑定、渲染、分页、画布预览与改动前一致；仅进入/退出项模板编辑态不改变模板 JSON。
2. 新建项模板，row 方向跨列、column 方向一项一行，均符合排布规则。
3. fixed 模式超出半行被裁切；dynamic 模式整行移页，切片重复容器边框。
4. 项背景/边框/圆角正确铺满实际项框；子元素越界被裁切。
5. 项内 text 的 clip/shrink 正常；autoHeight 被拒绝或归一化；shrink 回写到正确项实例。
6. 页码表达式在项内逐页正确。
7. 空列表：fixed 空框、dynamic 无空页。
8. `.svg` 图片资源、条码、二维码、形状在项内正常输出。
9. 三端出纸结果一致，无模板 px、无 BOM。

## 风险与待验证

- **项模板编辑态复杂度**：独立上下文要接入选中、拖拽、属性台、撤销重做。缓解：复用表格单元格编辑的上下文模式，虚拟项实例不进入顶层命令栈。
- **编辑态高度自愈**：`measureFlowList` 会回写 `options.height`。缓解：编辑态渲染路径不挂探针，并加「进出编辑态 height 不变」断言。
- **嵌套 text shrink 回写**：同一子元素在 N 个项实例里重复，必须用复合键。缓解：`apply-text-fit` 增加专门解析与单测。
- **项内页码重算**：`withPageNumbers` 只有顶层上下文。缓解：项内页码由渲染趟用 `itemCtx` 求值，不扩展 `withPageNumbers`，并加逐页测试。
- **分页间距边界**：`flowGapY` 在切片首尾容易多算/少算。缓解：对首行、末行、跨页首行分别断言。
- **契约嵌套 schema**：`flowItemTemplate` 不是顶层元素，`OPTION_META` 无法表达嵌套结构。缓解：登记到按 option 键扁平索引的 `STRUCTURED_OVERRIDES['flowItemTemplate']` + 独立子元素 schema，避免字符串化 JSON。
- **设计宽度与实际宽度混淆**：`flowItemWidth` 不是最终宽度。缓解：属性台显示实际跨列宽度，编辑态画参考线。
- **三端圆角/边框差异**：Chromium 打印、Electron、PDF 对 `overflow:hidden + border-radius` 的裁切可能有细微差异。缓解：PDF 截图对比，优先使用简单 CSS。
- **空列表语义**：fixed 空框、dynamic 无空页是刻意选择，需在属性台说明，避免用户误以为没渲染。
- **性能**：N 项 × M 子元素会放大绑定与 DOM 测量。沿用现有批量上限；若实测明显退化，再考虑虚拟化测量，不提前抽象。

## 留给实现者的决定

- 是否把 `flowItemBackgroundColor / BorderWidth / BorderColor / BorderRadius` 收进嵌套 `flowItemStyle` 对象。当前设计用扁平字段，契约和属性台更简单；若后续要支持分边/分角，再迁移。
- 「转为项模板」是否进入首个实现批次。建议进入，能显著降低旧模板迁移成本，但不阻塞核心渲染。
- 项内子元素 `rotate`：v1 允许，旋转外接盒超出项框的部分由 `overflow:hidden` 裁切，与其它越界一致，不额外加诊断。
- `flowDirection` 与既有等分需求 `flowAxis` 的最终命名合并时机。二者都未发布前，建议直接统一为 `flowDirection`。
