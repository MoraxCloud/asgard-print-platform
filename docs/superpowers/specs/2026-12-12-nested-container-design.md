# 两级布局容器与可配置换行循环容器设计

> 2026-12-14：本文已整合进 [容器与嵌套统一设计（单元格容器 + 布局容器 + 循环容器）](2026-12-14-container-nesting-unified-design.md)。本文仅供追溯，不再作为实现依据。

日期：2026-12-12
状态：设计定稿，待实现（2026-12-14 更新换行要求）
owner 决策：已批准本文的数据结构、父子约束、渲染绑定与溢出策略
校准说明：本次修订只收敛与现有代码及其他设计文档的冲突，不扩大已批准的能力范围。本文是「单元格嵌套元素 + 两级容器」的当前规范来源；与 `2026-12-10-checkbox-element-and-cell-container-design.md` §6 冲突时以本文为准（见 §5.2、§7.4、§8）。校准依据：`TableCell` 尚无 `children`；`BuiltinElementType` 只有 `checkboxLabel`；`grid` 行已实现；`layoutContainer` / `loopContainer` 尚未存在。
换行要求：2026-12-14 新增 owner 决策，`loopContainer` 是否换行必须可配置。换行只改变容器内部排列；容器外框的宽和高始终固定，不随项数、行数或内容自动变化。多行使用固定的 `itemHeight` 与 `itemGapY`。本文原「永不换行」的 D5、D8 及相关渲染规则由本次要求取代。
关联需求：`docs/print-template-requirements/sample-registration-form.pdf`
## 1. 目标

为采样登记表的动物类别等表单场景提供一组通用容器能力：

1. 表格任意行类型的单元格都可作为容器，容纳多个叶子元素或一个循环容器。
2. 页面三区可放置普通静态容器；静态容器可容纳多个叶子元素或一个循环容器。
3. 循环容器按数组逐项重复固定宽度的项模板，可按配置选择单行或换行，支持动物类别每行 3/5/5/3 个选项。
4. 最大结构深度固定，不允许失控递归：

```text
单元格 / layoutContainer
  ├─ 叶子元素
  └─ loopContainer
       └─ 叶子元素
```
5. 浏览器预览、`services/render` PDF 与客户端静默打印使用同一套模型、绑定和渲染规则。

## 2. 非目标

- 不支持单元格内再放普通容器，即禁止 `单元格 > layoutContainer`（与其中再放什么无关）。
- 不支持普通容器、循环容器或循环项继续嵌普通容器。
- 不支持跨页继续循环、自动增高容器、按内容自动改变项宽或按数据逐项设置宽度。容器内部可以配置换行，但仍在固定宽高的外框内裁切。
- 不支持容器内部再分页；顶层 `layoutContainer` 作为原子元素参与现有分页。
- 不允许容器内嵌 `table`、`flowList`、`html`、`pageNumber` 或第三方插件元素。
- 不新增 `repeat-grid`、`cellBox`、多态 `container` 等平行模型。
## 3. 最终决策

| 编号 | 决策 |
| --- | --- |
| D1 | 新增两个显式内置类型：`layoutContainer` 与 `loopContainer`，不采用单类型 `mode` 分流，也不继续扩展 `flowList`。 |
| D2 | 单元格通过 `TableCell.children` 进入容器模式；不存在该字段时保持现有叶子格行为。 |
| D3 | 单元格与 `layoutContainer` 是并列外层宿主，单元格内禁止再放 `layoutContainer`。 |
| D4 | 单元格容器不按表头/数据/小计/表脚/汇总行设门禁；展开型行（`grid` 行与记录网格数据行）v1 禁止 `children`，见 §5.4。 |
| D5 | 循环容器默认单行水平排列；是否允许换行由配置决定。开启换行后，数组按从左到右、从上到下排列，外框宽高仍保持固定。 |
| D6 | 循环项统一固定宽度，由 `itemWidth` 控制。不换行时项高等于容器内容高；开启换行时所有项使用显式设置的固定 `itemHeight`，行之间使用 `itemGapY`。 |
| D7 | 项间距由 `itemGapX` 控制，默认 1 mm，允许为 0。 |
| D8 | 不换行时只排一行；允许换行时可在固定内容区内排多行。容量同时受可用宽度、高度和行间距限制，只输出能完整放下的项，不压缩、不自动增高、不跨页，不输出半个项。 |
| D9 | 循环项和嵌套子元素不进入页面测量、字号回写与分页输入；容器内部超出即裁切。 |
| D10 | 新类型经 `defineElementPlugin` 与 `defineElementUI` 双层注册；canvas 壳层不得按容器类型写死判断。 |
| D11 | 存量模板零迁移；没有 `children` / `itemTemplate` 的模板行为不变。 |
| D12 | 动物类别验收使用 4 个循环容器纵向堆叠，分别渲染 3、5、5、3 项。 |
## 4. 数据模型

### 4.1 类型补充

```ts
// packages/core/src/designer/types.ts
type BuiltinElementType =
  | 'text' | 'image' | 'longText' | 'table' | 'flowList'
  | 'hline' | 'vline' | 'rect' | 'oval'
  | 'checkboxLabel'
  | 'barcode' | 'qrcode' | 'html'
  | 'pageNumber'
  | 'layoutContainer' | 'loopContainer'

interface TableCell {
  // 其他原有字段不变
  children?: PrintElementData[] // 存在即容器模式；[] 合法
}

interface ElementOptions {
  // 其他原有字段不变
  children?: PrintElementData[]       // 仅 layoutContainer
  dataSource?: string                 // 复用现有列表源字段
  itemWidth?: number                  // 仅 loopContainer，mm
  itemGapX?: number                   // 仅 loopContainer，mm
  wrap?: boolean                      // 仅 loopContainer；是否允许排到下一行
  itemHeight?: number                 // 仅 loopContainer；开启换行时必填，mm
  itemGapY?: number                   // 仅 loopContainer；开启换行时使用的行间距，mm
  itemTemplate?: PrintElementData[]   // 仅 loopContainer
}
```
字段归属由类型校验和跨字段检查共同约束。未知类型携带这些字段时不得静默生效。

### 4.2 坐标与尺寸

- `TableCell.children[*]` 的坐标原点为单元格扣除边框和内边距后的内容区左上角。
- `layoutContainer.children[*]` 的坐标原点为普通容器内容区左上角。
- `loopContainer.itemTemplate[*]` 的坐标原点为单个循环项内容区左上角。
- 全部位置与尺寸使用 mm；线宽与字号继续使用 pt。
- 子元素盒为固定宽高，不因内容撑高父容器。
- 子元素背景、边框、圆角、透明度和 `zIndex` 沿用现有元素语义。

### 4.3 容器模式判据

- `TableCell.children !== undefined`：单元格进入容器模式，忽略本格
  `formatter`、`cellType`、条形码、二维码、图片等叶子格内容字段。
- `children: []`：合法空容器，保持容器模式，不回退成叶子格。
- `layoutContainer.children`：可为空数组。
- `loopContainer.itemTemplate`：可为空数组；数据项仍生成空项框。
- 新建容器时统一写入空数组，避免“字段不存在”和“空容器”出现第三种含义。

## 5. 父子关系与白名单

### 5.1 允许放置的宿主

| 元素 | 页面三区 | 单元格 | layoutContainer | loopContainer 项模板 |
| --- | --- | --- | --- | --- |
| `layoutContainer` | 允许 | 禁止 | 禁止 | 禁止 |
| `loopContainer` | 禁止 | 允许 | 允许 | 禁止 |
| 叶子元素 | 允许 | 允许 | 允许 | 允许 |

`loopContainer` 不是页面顶层素材；只能从单元格或普通容器的编辑态中加入。

### 5.2 叶子白名单与分层组合

core 只定义一份叶子白名单 `CONTAINER_LEAF_TYPES`：

```text
text
longText
checkboxLabel
barcode
qrcode
image
hline
vline
rect
oval
```

各宿主的允许集合由同一常量组合，不得各自维护副本：

```ts
const CONTAINER_LEAF_TYPES = [/* 上表十类 */]
const TABLE_CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer']
const LAYOUT_CONTAINER_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer']
const LOOP_ITEM_CHILD_TYPES = [...CONTAINER_LEAF_TYPES]
```

所有容器子树禁止：

```text
table
flowList
html
pageNumber
layoutContainer
loopContainer（仅 TableCell.children 与 layoutContainer.children 允许）
任何插件类型
```

`checkbox` 不是独立类型：当前代码只有 `checkboxLabel`（`packages/core/src/designer/types.ts` 的 `BuiltinElementType`），旧设计中的 `checkbox` 条目不再存在。

组合常量在 core 定义，contract、canvas、MCP 与测试必须引用或对拍同一份值。

### 5.3 最大嵌套

允许的最长结构为：

```text
顶层 layoutContainer > loopContainer > 叶子
表格 > 单元格 children > loopContainer > 叶子
```

以下结构全部拒绝并产生诊断：

```text
layoutContainer > layoutContainer
layoutContainer > loopContainer > loopContainer
TableCell.children > layoutContainer
loopContainer.itemTemplate > loopContainer
loopContainer.itemTemplate > layoutContainer
```

### 5.4 展开型行

`grid` 行已由 `table-grid-v1` 实现为「模板格按记录展开并深拷贝」。若其单元格携带 `children`：

- `syncGridRows` 的深拷贝会产生多份相同嵌套 id（`packages/core/src/designer/utils/table-grid.ts`）；
- 编辑同步、路径定位与撤销都没有单实例可依。

因此 v1 规定：

- `TableRow.type === 'grid'` 的单元格携带 `children`：contract error，设计器拒绝写入。
- 记录网格（`tableRecordGrid`）数据格同样禁止 `children`，与 `2026-12-12-print-capability-unified-design.md` 的「数据行单元格禁止 `children`」一致。
- 其余行类型（`header` / `data` / `subtotal` / `footer` / `summary`）不设门禁。

后续若要放开，必须先定义「模板格唯一真源 + 展开时递归重映射 id + 只有模板实例可编辑」三件事，另立设计。

## 6. 循环容器语义

### 6.1 数据绑定

- `dataSource` 必须是非空字符串，并解析为数组。
- 显式 `dataSource` 优先；缺失或类型不符时渲染 0 项并产生诊断，不扫描其他顶层数组兜底。
- `wrap` 只决定同一固定外框内是否允许排到下一行。它不参与尺寸计算，不会因为开启换行而把容器变成自动高度。
- `itemHeight` 是开启换行后每个项盒统一使用的高度，不等于容器高度，也不由项模板内容反算。
- `itemGapY` 是相邻两行之间的间距，只出现在行与行之间；末行之后不追加。关闭换行时不使用纵向间距。
- 每个数据项上下文沿用表格与流式列表的既有口径：

```ts
{
  ...数据根,
  ...当前项,
  [dataSource]: 当前项,
}
```

- 单元格内循环容器的数据根包含当前表格行上下文；普通容器内循环容器的数据根为页面数据根。
- `itemTemplate` 内所有 `formatter`、`checked`、`src`、图片与码类选项逐项求值。
- 绑定产物使用运行时内部字段保存，不进入模板序列化：

```ts
interface BoundLoopItem {
  key: string
  data: Record<string, unknown>
  elements: PrintElementData[]
}

options._loopItems?: BoundLoopItem[]
```

`_loopItems` 必须由绑定阶段重新生成；读取模板时忽略或删除任何外部输入的同名字段。

### 6.2 可用宽度与容量

```text
内容宽 = 循环容器宽 - 左右内边距 - 边框占用
内容高 = 循环容器高 - 上下内边距 - 边框占用
每项横向占位 = itemWidth + itemGapX
每行可容纳数 = floor((内容宽 + itemGapX + ε) / 每项横向占位)
可容纳行数 = wrap ? floor((内容高 + itemGapY + ε) / (itemHeight + itemGapY)) : 1
总容量 = 每行可容纳数 × 可容纳行数
```

- `itemWidth` 必须为有限正数。
- `itemGapX` 必须为有限非负数；缺省 1 mm。
- 开启换行时，`itemHeight` 必须显式配置为有限正数，不能省略，也不设通用默认值；`itemGapY` 必须是有限非负数，缺省为 0。关闭换行时沿用项高等于容器内容高的单行口径，不读取这两个字段决定布局。
- 外框宽高始终来自元素自身。绑定后的项数、行数和内容高度都不能反写它们。多行内容超过 `可容纳行数` 时仍按上述容量截断，不扩高外框。
- 容量为 0 时输出空容器并提示。
- 只渲染前 `容量` 项；末项后不追加间距。
- 设计器基于当前示例数据提示：“可容纳 N 项，共有 M 项”。
- 出纸端不抛业务异常，保持确定性输出；契约体检只能在已知样例行数时提示潜在截断。

### 6.3 项盒

- 每个项盒宽 `itemWidth`。不换行时项盒高等于循环容器内容高；开启换行时所有项盒高均等于 `itemHeight`，不能按内容或所在行改变。
- 项盒默认透明、无边框、无内边距，视觉由项模板子元素自行绘制。
- 项盒 `overflow:hidden`，子元素超出项盒时裁切。
- 多个项共享同一份 `itemTemplate` 结构；绑定阶段逐项深拷贝，禁止共享可变对象。

## 7. 渲染规则

### 7.1 layoutContainer

- 外层按现有元素定位、边框、背景、内边距和旋转规则输出。
- 内容区建立独立定位上下文，子元素绝对定位于内容区。
- 固定宽高，内容区 `overflow:hidden`。
- 顶层 `layoutContainer` 作为原子页元素参与现有分页；内部不切片。
- `repeatOnEveryPage`、`fixed`、`pagination` 等顶层能力沿用现有元素语义。

### 7.2 loopContainer

- 外层按普通元素输出边框、背景与内边距。
- 内层使用确定性的行式布局，从左到右排列完整项。`wrap` 关闭时只排一行；开启时排满一行后进入下一行，行间距使用统一配置。
- 换行只决定内部排列，不改变容器宽高，也不自动缩放 `itemWidth` 或项高。
- 每个项盒内建立独立定位上下文，递归输出 `itemTemplate`。
- 循环容器自身不参与顶层分页；它只能存在于单元格或普通容器内部。

### 7.3 嵌套渲染标识

- 单元格子元素、普通容器子元素和循环项子元素均不输出顶层
  `data-element-id`、`data-measure-id`、`data-fit`。
- 设计态使用 `data-element-path` 标识可交互节点，运行时 HTML 可省略。
- 循环项实例可输出 `data-loop-index` 供调试与设计态提示，不参与业务绑定。
- 现有 `readMeasurements`、`readElementRects`、`applyTextFitSizes` 只处理顶层元素，不得被嵌套节点污染。

### 7.4 文本溢出

- v1 嵌套叶子只允许 `textFit: clip`。
- `autoHeight` 与 `shrink` 都被忽略，按 `clip` 处理并产生诊断：嵌套节点不输出 `data-fit`，现有字号回写（`packages/core/src/print/apply-text-fit.ts`）无法作用到它们；要支持 `shrink` 必须先设计嵌套测量与复合键回写。
- 单元格行高、普通容器高度和循环项高度都不因子元素文本改变。

## 8. 嵌套寻址与编辑态

### 8.1 ElementPath

```ts
type ElementPathStep =
  | { relation: 'cell'; row: number; column: number }
  | { relation: 'children'; id: string }
  | { relation: 'itemTemplate'; id: string }

interface ElementPath {
  rootId: string
  steps: ElementPathStep[]
}
```

示例：

```text
顶层普通容器：
{ rootId: 'layout-1', steps: [] }

普通容器内循环项中的复选框：
{
  rootId: 'layout-1',
  steps: [
    { relation: 'children', id: 'loop-1' },
    { relation: 'itemTemplate', id: 'checkbox-1' }
  ]
}

表格单元格内循环项中的复选框：
{
  rootId: 'table-1',
  steps: [
    { relation: 'cell', row: 2, column: 1 },
    { relation: 'children', id: 'loop-1' },
    { relation: 'itemTemplate', id: 'checkbox-1' }
  ]
}
```

- `id` 只要求在同一父数组内唯一，不使用全局 id 定位嵌套节点。
- 设计态事件从目标节点向上寻找最近的 `[data-element-path]`。
- 动态数据行可能同时渲染多份相同模板；只有进入编辑作用的实例可交互。
- 本模型取代 P3 设计 §6.2 的 `{ elementId, cell?, childId? }`；DOM 标记统一为 `data-element-path`，不再使用 `data-cell-child`。

### 8.2 选择状态

- 新增 `nestedSelection: ElementPath | null`，取代 P3 设计的 `cellChildSelection`。
- 嵌套节点选中时清空 `selectedIds` 与 `tableSelection`；反向选择时清空
  `nestedSelection`。
- `resolvePath`、`updateAt`、`deleteAt`、`duplicateAt` 以路径为唯一入口。
- 顶层 `updateElement` / `deleteSelected` 保持现有外部行为，内部可复用路径实现。
- 属性台判定顺序：`nestedSelection` → `tableSelection` → `selectedElement` → 页面属性。

### 8.3 编辑作用域

- 双击 `layoutContainer` 进入普通容器编辑态。
- 双击单元格进入单元格容器编辑态；沿用 P3 的进入与退出规则。
- 双击 `loopContainer` 进入项模板编辑态。
- 同一时刻只允许一个编辑作用域；Esc 或点击作用域外退出。
- 编辑态内父容器不可整体拖动或缩放，避免子元素坐标与父几何同时变化。
- 素材台按当前作用域过滤：页面编辑只显示 `layoutContainer` 和页面叶子；
  单元格/普通容器编辑显示可放叶子与 `loopContainer`；循环项编辑只显示叶子。
- 不可放置的素材卡应禁用并说明原因，不能拖入后静默丢弃。

### 8.4 循环项编辑

- 循环容器编辑态显示示例数据按当前 `wrap` 配置生成的预览；开启换行时只预览固定外框容量内的内容。
- 只有第一个完整项实例可交互；其余实例是同一模板的只读预览。
- 修改第一个项实例等同修改 `itemTemplate`，不写某个数据项的私有字段。
- 数据不足 1 项时显示一个使用空数据的临时项，供作者布置模板；临时项不进入序列化。

## 9. 注册与分层

### 9.1 core

- 在 core 内定义并注册 `layoutContainer` / `loopContainer` 两个 kind，声明：
  `label`、`icon`、`requiredOptionKeys`、`optionMeta`、`capabilities`、
  `defaultOptions`、`binding` 与 `render`。
- 增加容器放置能力声明，至少覆盖：

```ts
placement: readonly ('page' | 'cell' | 'layoutChild' | 'itemTemplate')[]
containerMode?: 'layout' | 'repeat'
acceptsChildTypes?: readonly ContainerChildType[]
```

- 绑定与渲染使用通用嵌套机制，不新增 canvas 私有分支。
- `ElementRenderSpec` 增加内部嵌套渲染入口，由 core 渲染管线注入递归函数；
  容器 kind 通过该入口出图。

### 9.2 plugin-kit

- 使用 `defineElementUI` / `registerElementUI` 注册两类容器的设计态 UI。
- 扩展一个通用 `nested` 画布上下文，由宿主提供：

```ts
interface ElementUINestedContext {
  scope: 'cell' | 'layout' | 'loopItem'
  renderChildren(): ElementUIRenderResult
  renderItemTemplate(): ElementUIRenderResult
}
```

- 上下文只暴露渲染与当前作用域，不把 `DesignerStore`、DOM 查询或 canvas 路径实现泄漏到插件 UI。

### 9.3 canvas

- 通过 `registerElementUI` 的既有桥接路径渲染容器内容。
- 交互壳层只处理通用的 `[data-element-path]`、编辑作用域和路径事件，
  不出现 `type === 'layoutContainer'` 或 `type === 'loopContainer'` 的业务分支。
- 属性台通用“位置与尺寸”继续只作用于当前选中节点。
- 容器专属内容分组由 core `optionMeta` 与通用嵌套上下文驱动。

### 9.4 依赖边界

- core 不依赖 plugin-kit、canvas 或宿主。
- plugin-kit 只依赖 core。
- canvas 依赖 core + plugin-kit。
- render / client 只依赖 core，不依赖 canvas 或 plugin-kit。

## 10. 契约、体检与 MCP

### 10.1 contract

- `elementTypeSchema` 增加 `layoutContainer`、`loopContainer`，保持与
  `BuiltinElementType` 双向漂移闸门。
- `tableCellSchema` 显式增加 `children` 递归 schema，不能依赖 `.catchall`。
- `STRUCTURED_OVERRIDES` 增加 `children` 与 `itemTemplate` 的递归“仅出现即校验”schema。
- 子元素和项模板 schema 使用白名单类型 enum，不允许递归 `table` / `flowList` /
  `layoutContainer` / `loopContainer` 越界。
- 跨字段检查：
  - 非对应类型携带 `children` / `itemTemplate` / `itemWidth` / `itemGapX` / `wrap` / `itemHeight` / `itemGapY`：error。
  - `grid` 行或记录网格数据格的单元格携带 `children`：error（§5.4）。
  - `itemWidth <= 0`：error。
  - `itemGapX < 0`：error。
  - `wrap=true` 缺少 `itemHeight`，或 `itemHeight <= 0`：error。
  - `itemGapY < 0`：error；缺省按 0。
  - `wrap=false` 时不使用 `itemHeight` / `itemGapY` 决定布局，不能据此放宽或收紧单行容量。
  - 超出允许父子位置：error。
  - 嵌套 `autoHeight` / `shrink`：warning。
  - 子元素几何越界：warning。

### 10.2 体检

- 递归遍历三区顶层元素、表格所有行与所有单元格。
- 递归扫描 `children` 与 `itemTemplate`；`_loopItems` 是运行时字段，体检与序列化都必须忽略。
- 重复 id 只在同一父数组内判定。
- 输出稳定的路径字符串，至少能定位：
  `elements[0].children[1].itemTemplate[0]`。
- 体检不依赖设计器 DOM，可在 Node、MCP 与 CI 中运行。

### 10.3 MCP

- `print_element_kinds` 增加两种容器及 required option 说明。
- MCP schema 快照包含 `children`、`itemTemplate`、`itemWidth`、`itemGapX`、
  `wrap`、`itemHeight`、`itemGapY`、白名单与最大层级。
- 整份模板写入允许合法容器结构，最终以 contract 递归校验为唯一门禁。
- 逐元素工具命中嵌套路径时返回明确错误或按独立任务实现；
  不得静默修改顶层同 id 元素。

## 11. 兼容与迁移

- 没有新字段的存量模板不补字段、不重排、不改渲染 HTML。
- `tableCellSchema` 的 `.catchall` 可能已经放行手写 `children`；本设计落地后必须从“未知放行”
  改为“结构化校验”，同时保留已符合白名单的数据可用。
- 旧 `flowList` 完全不动；新能力不复用其 `flowColumns`、`flowLayoutMode`、
  `flowAutoSpan` 或分页语义。
- 旧 `cellType` 内容继续走原路径；只有在设计器主动迁移为 `children` 后才忽略叶子格字段。
- 序列化前删除 `_loopItems` 等运行时字段；加载时忽略外部伪造的同名字段。
- 复制、粘贴、跨页复制与模板复制必须递归重映射所有嵌套 id 和 `groupId`。

## 12. 测试矩阵

### 12.1 模型与契约

- 合法：单元格直接叶子、单元格直接循环容器、普通容器直接叶子、普通容器直接循环容器。
- 合法：空 `children`、空 `itemTemplate`、`itemGapX=0`。
- 非法：任意第三层容器、单元格内普通容器、页面顶层循环容器、循环项内容器。
- 非法：未知叶子类型、插件叶子类型、非法 `itemWidth`、负 `itemGapX`。
- 非法：`grid` 行单元格或记录网格数据格携带 `children`。
- 漂移闸门：core 的叶子白名单与三个组合常量，与 contract 各宿主 enum 逐字一致。

### 12.2 绑定

- `dataSource` 为 0、1、3、5 项。
- 数组项为对象与标量。
- 当前项字段、数据根字段、`[dataSource]` 三项同时可访问。
- 单元格数据行上下文优先于数据根同名字段。
- `checked`、`formatter`、图片 `src`、条码内容逐项求值。
- 缺失 `dataSource`、类型不是数组、对象项为空时确定性输出。

### 12.3 渲染

- 动物类别 3/5/5/3 项在固定 `itemWidth` 下完整输出。
- `wrap=false` 只排一行；`wrap=true` 从左到右、从上到下排列，达到固定宽度或高度边界时整项换行或停止。
- 开、关换行都不改变容器宽度和高度；项数或行数变化不能触发布局外框扩高。
- 超出容量时只输出完整项，不输出半个项。
- `itemGapX=0` 与大于 0 的边界。
- 普通容器与单元格容器均裁切越界子元素。
- 子元素不产生顶层测量、字号回写和分页标识。
- 嵌套 `shrink` / `autoHeight` 按 `clip` 输出并产生诊断。
- 顶层普通容器原子落页；内部内容不切片。
- 三端 HTML/PDF/client 对同一模板产出一致。

### 12.4 设计器

- 页面、单元格、普通容器、循环项四种作用域的素材过滤正确。
- 拖入合法/非法元素时有明确禁用或报错。
- 嵌套节点选择、拖动、缩放、删除、撤销、重做。
- 复制粘贴与跨页复制后嵌套 id 唯一。
- 循环项只编辑模板，不写数据项私有字段。
- 切出编辑作用域后选择态清空，父容器几何可继续编辑。

### 12.5 强制回归

- `npm run test:pagination`
- `npm test -w @worm-print-platform/core`
- `npm test -w @worm-print-platform/canvas`
- `npm test -w @worm-print-platform/contract`
- `npm run test -w @worm-print-platform/render`
- client 对应测试与构建
- 浏览器预览、render PDF、client 静默打印三端样张对照

## 13. 实施顺序

1. 完成 P3 `TableCell.children` 与统一 `ElementPath`，把单元格容器先做到可用。
2. 扩展 core 容器能力声明、白名单、绑定与递归渲染基础。
3. 注册 `layoutContainer`，完成页面顶层静态容器与三端渲染。
4. 注册 `loopContainer`，完成固定项宽的关闭/开启换行、二维容量、溢出裁切与设计器项模板编辑。
5. 同步 contract、inspect、MCP、i18n、样式与默认值。
6. 完成 canvas 编辑态、路径事件、复制/撤销和素材过滤。
7. 用动物类别 3/5/5/3 跑通浏览器、PDF、client 与分页全量回归。

## 14. 动物类别验收形态

右侧内容单元格使用 `children` 容器模式，纵向放置 4 个
`loopContainer`：

| 行 | 项数 | 数据源示例 | 配置 |
| --- | --- | --- | --- |
| 1 | 3 | `animalTypesRow1` | 固定 `itemWidth`、单行、无换行 |
| 2 | 5 | `animalTypesRow2` | 固定 `itemWidth`、单行、无换行 |
| 3 | 5 | `animalTypesRow3` | 固定 `itemWidth`、单行、无换行 |
| 4 | 3 | `animalTypesRow4` | 固定 `itemWidth`、单行、无换行 |

每个 `itemTemplate` 的最小实现包含一个 `checkboxLabel`：

```text
left: 0
top: 0
width: itemWidth
height: 循环容器内容高
formatter: 当前项标签字段
labelPosition: left
```

验收必须同时证明：

- 四行数据分别完整显示 3、5、5、3 项。
- 标签较长项不撑宽项盒，不自动换行覆盖下一项。
- 数据项增加至超过容量时只截断完整项，设计器有提示。
- 表格现有分页、行高、合并、小计、表脚和摘要行为不变。
