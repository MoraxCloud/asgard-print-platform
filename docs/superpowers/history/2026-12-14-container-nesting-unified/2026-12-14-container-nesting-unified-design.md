# 容器与嵌套统一设计（单元格容器 + 布局容器 + 循环容器）

日期：2026-12-14
状态：设计定稿合并稿，待复审，不含实现
涉及包：`packages/core`、`packages/contract`、`packages/canvas`、`packages/plugin-kit`、`packages/mcp`

本文把容器与嵌套相关的三份设计收敛为唯一规范来源：

- `2026-12-10-checkbox-element-and-cell-container-design.md` §6（旧单元格容器方案，已失效）
- `2026-12-12-nested-container-design.md`（`layoutContainer` / `loopContainer`）
- `2026-12-14-table-cell-container-design.md`（P3 v2 单元格容器）

三份来源文档保留为历史记录，不再作为实现依据。本文与它们冲突时，以本文为准。`checkboxLabel` 自适应宽度是独立能力，见 `2026-12-12-checkbox-label-auto-width-design.md`，不在本文合并范围。

关联需求：`docs/print-template-requirements/sample-registration-form.pdf`、`sample-registration-form.md`
校准基线：代码 master `5576ba8`（2026-12-14）。下文明确区分“现有行为”与“本设计新增或改造”；新增类型、常量、路径 API、共享遍历和渲染入口都不代表代码中已经存在。

## 1. 目标与边界

1. 表格任意可容纳内容的行的单元格，除现有单一文本、条码、二维码或图片外，还能容纳多个叶子元素或一个循环容器。
2. 页面三区可以放置普通布局容器，也可以直接放置循环容器；布局容器可容纳叶子或一个循环容器。
3. 循环容器按数组逐项重复固定宽度的项模板，是否换行可配置，外框始终固定宽高，支持动物类别每行 3/5/5/3 个选项。
4. 结构最大深度固定，不允许失控递归：

```text
页面三区
  ├─ layoutContainer
  │    └─ loopContainer
  │         └─ 叶子
  └─ loopContainer
       └─ 叶子

表格 > 单元格
  ├─ 叶子
  └─ loopContainer
       └─ 叶子
```

5. 浏览器预览、`services/render` PDF 与客户端静默打印使用同一套模型、绑定和渲染规则。

不在本期范围：

- 单元格内再放普通布局容器，即禁止 `单元格 > layoutContainer`。
- 普通容器、循环容器或循环项继续嵌普通容器；禁止循环嵌套循环。
- 跨页继续循环、自动增高容器、按内容自动改变项宽、按数据逐项设置宽度。
- 容器内部再分页；顶层容器作为原子元素参与现有分页。
- 容器内嵌 `table`、`flowList`、`html`、`pageNumber` 或第三方插件元素。
- 子元素多选、编组、图层面板树形展示、跨格拖动。
- 新增 `repeat-grid`、`cellBox`、多态 `container` 等平行模型。

## 2. 最终决策

| 编号 | 决策 |
| --- | --- |
| D1 | 新增两个显式内置类型：`layoutContainer` 与 `loopContainer`，不采用单类型 `mode` 分流，也不继续扩展 `flowList`。 |
| D2 | 单元格通过 `TableCell.children` 进入容器模式；字段不存在时保持现有叶子格行为。 |
| D3 | 单元格与 `layoutContainer` 是并列外层宿主；单元格内禁止 `layoutContainer`。 |
| D4 | 单元格容器不按表头/数据/小计/表脚/汇总行设门禁；展开型行（`grid` 行与记录网格数据行）v1 禁止 `children`。 |
| D5 | 循环容器默认单行水平排列；是否换行由 `wrap` 配置。换行只改变内部排列，外框宽高不变。 |
| D6 | 循环项统一固定宽度 `itemWidth`。不换行时项高等于容器内容高；开启换行时所有项使用显式 `itemHeight`，行间使用 `itemGapY`。 |
| D7 | 项间距由 `itemGapX` 控制，默认 1 mm，允许为 0。 |
| D8 | 容量同时受可用宽度、高度和行间距限制；只输出能完整放下的项，不压缩、不自动增高、不跨页、不输出半个项。 |
| D9 | 循环项和嵌套子元素不进入页面测量、字号回写与分页输入；容器内部超出即裁切。 |
| D10 | 新类型经 `defineElementPlugin` 与 `defineElementUI` 双层注册；canvas 壳层不得按容器类型写死判断。 |
| D11 | 存量模板零迁移；没有 `children` / `itemTemplate` 的模板行为不变。 |
| D12 | 动物类别验收使用 4 个循环容器纵向堆叠，分别渲染 3、5、5、3 项。 |
| D13 | `loopContainer` 允许直接放在页面三区（owner 2026-12-14 要求）。顶层时作为原子页元素参与现有分页，内部不切片、不跨页续排。 |
| D14 | `ElementPath` 是嵌套节点的唯一编辑地址；禁止按子元素 `id` 做全局查询。 |
| D15 | 复制、粘贴、原位复制、跨页复制和整页复制递归重映射整棵子树的 `id` 与 `groupId`。 |

## 3. 公共数据模型

### 3.1 类型字段

```ts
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
  children?: PrintElementData[]     // 仅 layoutContainer
  dataSource?: string               // 复用现有列表源字段
  itemWidth?: number                // 仅 loopContainer，mm
  itemGapX?: number                 // 仅 loopContainer，mm
  wrap?: boolean                    // 仅 loopContainer
  itemHeight?: number               // 仅 loopContainer；wrap=true 时必填，mm
  itemGapY?: number                 // 仅 loopContainer；wrap=true 时的行间距，mm
  itemTemplate?: PrintElementData[] // 仅 loopContainer
}
```

字段归属由类型校验和跨字段检查共同约束。非对应类型携带这些字段不得静默生效。

### 3.2 坐标、尺寸与单位

- `TableCell.children[*]` 的坐标原点为单元格扣除边框和内边距后的内容区左上角。
- `layoutContainer.children[*]` 的坐标原点为普通容器内容区左上角。
- `loopContainer.itemTemplate[*]` 的坐标原点为单个循环项内框左上角。
- 位置与尺寸使用 `mm`；字号与线宽使用 `pt`。CSS px 只允许出现在设计器交互层量测和面板 UI，量测值必须经 `packages/core/src/unit-system.ts` 换算回 `mm`。
- 所有嵌套子元素都是固定宽高盒，内容不能撑大父容器；盒内文字只换行或裁切。
- 子元素背景、边框、圆角、透明度和 `zIndex` 沿用现有元素语义。

### 3.3 容器模式与内容归属

- `children === undefined`：沿用现有叶子格，模板不改、HTML 不改。
- `children !== undefined`：容器模式；显式空数组也是合法容器，不能自动退回叶子格。新建或转换的容器总写入数组。
- 单元格保留外框、背景、内边距、行高、跨行跨列和合并占位状态；子元素拥有自己的内容、位置、尺寸、边框、背景和字体。
- `formatter`、`cellType`、条码/二维码参数、图片参数属于叶子格。设计器转换时一次搬走并清除这些字段；外部模板同时携带非空叶子内容与 `children` 时契约报错，不能靠渲染时忽略其中一个决定真相。
- `layoutContainer` 与 `loopContainer` 自身始终是容器；`children: []` / `itemTemplate: []` 合法。数据项仍为循环容器生成空项框。

### 3.4 字段归属与继承

可继承选项由对应叶子类型的嵌套能力决定。`fixed`、`repeatOnEveryPage`、`groupId` 以及页面分页、区域归属等顶层概念不能用于子元素，契约遇到时报 error。`zIndex` 只决定同一宿主内子元素的叠放次序，不进入页面固定元素层。普通组的遍历只认识顶层元素，不因嵌套子元素是 `PrintElementData` 就被带入。

进入模板的每个子元素必须有非空 `id`。`id` 只在同一父数组内唯一；不同单元格可以各有一个 `checkbox-1`。

### 3.5 父子白名单与最大深度

| 元素 | 页面三区 | 单元格 | `layoutContainer` | `loopContainer` 项模板 |
| --- | --- | --- | --- | --- |
| `layoutContainer` | 允许 | 禁止 | 禁止 | 禁止 |
| `loopContainer` | 允许（D13） | 允许 | 允许 | 禁止 |
| 叶子元素 | 允许 | 允许 | 允许 | 允许 |

core 只定义一份叶子白名单：

```ts
const CONTAINER_LEAF_TYPES = [
  'text', 'longText', 'checkboxLabel', 'barcode', 'qrcode',
  'image', 'hline', 'vline', 'rect', 'oval',
]

const TABLE_CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer']
const LAYOUT_CONTAINER_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer']
const LOOP_ITEM_CHILD_TYPES = [...CONTAINER_LEAF_TYPES]
```

现有 `BuiltinElementType` 共十四类，还包含 `table`、`flowList`、`html`、`pageNumber`。`checkboxLabel` 虽已完成复选框语义收敛，类型名仍是 `checkboxLabel`。上述十类常量目前不存在，不能从“主体内置类型”直接替代；contract、canvas、MCP 与测试必须引用或对拍同一份值，不得各抄一份枚举。

所有容器子树禁止：`table`、`flowList`、`html`、`pageNumber`、`layoutContainer`、`loopContainer`（仅上表明确允许的宿主例外）、任何插件类型。

允许的最长结构：

```text
顶层 layoutContainer > loopContainer > 叶子
顶层 loopContainer > 叶子
表格 > 单元格 children > loopContainer > 叶子
```

以下结构全部拒绝并产生诊断：

```text
layoutContainer > layoutContainer
layoutContainer > loopContainer > loopContainer
TableCell.children > layoutContainer
loopContainer.itemTemplate > loopContainer
loopContainer.itemTemplate > layoutContainer
单元格 > 叶子 > 任意容器
```

父子规则由“父宿主 + 子类型”的注册信息决定，不由子元素里任意一个 `children` 字段决定。校验器从第一版就按宿主关系判断，并设置固定深度上限；不能开放任意递归。

### 3.6 展开型行

`grid` 行已由 `table-grid-v1` 实现为“模板格按记录展开并深拷贝”。若其单元格携带 `children`：

- `syncGridRows` 的深拷贝会产生多份相同嵌套 id（`packages/core/src/designer/utils/table-grid.ts`）；
- 编辑同步、路径定位与撤销都没有单实例可依。

因此 v1 规定：

- `TableRow.type === 'grid'` 的单元格携带 `children`：contract error，设计器拒绝写入。
- 记录网格（`tableRecordGrid`）数据格同样禁止 `children`。
- 其余行类型（`header` / `data` / `subtotal` / `footer` / `summary`）不设门禁。

后续若要放开，必须先定义“模板格唯一真源 + 展开时递归重映射 id + 只有模板实例可编辑”三件事，另立设计。

### 3.7 页面顶层循环容器

D13 允许 `loopContainer` 作为页面三区顶层元素。它与 `layoutContainer` 一样遵循现有顶层元素的定位、边框、背景、内边距、旋转和分页语义：

- 数据根为页面数据根。
- 作为原子元素参与现有分页，内部不切片，不能跨页继续排列剩余项。
- 超出自身固定宽高的项按 §5.6 容量规则裁切。
- `fixed`、`repeatOnEveryPage`、`pagination` 等顶层能力沿用现有元素语义；若 owner 对数据循环在这些场景下的重复口径有不同要求，另立设计。

## 4. 路径、选择与编辑作用域

### 4.1 ElementPath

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
    { relation: 'itemTemplate', id: 'checkbox-1' },
  ],
}

表格单元格内循环项中的复选框：
{
  rootId: 'table-1',
  steps: [
    { relation: 'cell', row: 2, column: 1 },
    { relation: 'children', id: 'loop-1' },
    { relation: 'itemTemplate', id: 'checkbox-1' },
  ],
}
```

- `rootId` 指向三区中的一个顶层元素；后续每段只在上一步得到的数组或表格中选择。
- `cell` 的行列是规范模板中的位置，不是绑定后的数据行序号、循环实例序号或 DOM 行号。
- `id` 只在同一父数组内唯一，不使用全局 id 定位嵌套节点。
- 路径不进入模板 JSON，也不用于跨版本持久保存。

### 4.2 路径原语与 store API

不依赖 DOM 的路径类型、查找、遍历和候选树写入原语放在 core，供契约与 canvas 共同使用。`DesignerStore` 新增：

- 读取：`resolvePath`，返回当前活动页的目标节点及父节点。
- 写入：`updateAt`、`insertAt`、`deleteAt`、`duplicateAt`。
- 选择：`selectPath`。

这些方法目前都不存在，不能与 canvas 已有的 DOM 焦点路径查询（`packages/canvas/src/core/focus-restore.ts` 中的私有 `resolvePath`）混为一谈。调用方不能传 DOM 节点或“第几个渲染实例”。操作先完整解析和校验，再一次性提交并记录一次历史；失败不产生中间树。顶层 `updateElement` / `deleteSelected` 保持现有外部行为，内部改走同一套路径原语，不另建第二套写入实现。

### 4.3 路径失效

路径只在当前文档版本和活动页内有效。子元素 ID 在元素生命周期内不变，改尺寸时不变；本期不提供“换格子”，复制或粘贴得到的是新 ID、新节点。

- 增删行列、移动行列、合并、拆分、重排和替换整棵子树会使相关坐标路径改指别的节点：提交时必须清除受影响的嵌套选择与编辑作用域，或者返回新路径并原子替换选择；不得让旧路径自动命中新目标。
- 切换页面、撤销、重做、装载或替换模板、删除外层元素：必须退出编辑作用域并清除路径选择，统一由 store 的选择重置入口处理，不能只依赖画布重建碰巧关闭。
- 节点移入另一个父数组不是本期操作。需要时按一次经过校验的“删除旧节点 + 按新路径插入新节点”执行，不能只改父指针留下仍被旧路径命中的对象。

### 4.4 选择状态

现有 `DesignerStore` 只有顶层 `selectedIds` 和 `tableSelection`。本设计新增与它们并列的 `nestedSelection: ElementPath | null` 和独立编辑作用域状态：

- 嵌套节点选中时清空 `selectedIds` 与 `tableSelection`；反向选择时清空 `nestedSelection`。
- `selectedIds` 永远不含子元素 ID。
- 属性台按 `nestedSelection` → `tableSelection` → `selectedElement` → 页面属性的顺序判定。

### 4.5 编辑作用域

同一时刻只允许一个编辑作用域，类型为 `cell`、`layout` 或 `loopItem`，并携带对应 `ElementPath`。Esc 或点击作用域外退出。

进入规则：

- 双击已处于容器模式的单元格，或点击属性台“编辑格内内容”，进入单元格作用域。普通叶子格的双击仍打开原有内容编辑。
- 双击 `layoutContainer` 进入布局容器作用域。
- 双击 `loopContainer` 进入项模板作用域。
- 进入必须有独立状态，不能把“选中了子元素”当作“可以接收拖入”。

作用域内行为：

- 只编辑规范模板的一份实例；父容器暂时不能整体拖动、缩放、改列宽行高或合并。
- 单击只能选中一个子元素；拖动、缩放和属性修改写回该路径对应的模板节点。
- 拖入白名单元素时，先按 §6.1 转换当前叶子格，再插入新节点；两步属于同一次历史。
- 删除只删选中节点；删空后保留 `children: []` / `itemTemplate: []`，并留在作用域内。
- 指针拖动和缩放手柄把结果限制在宿主内容区内；数值属性或外部模板可以写出界几何，渲染按裁切规则处理并给诊断。
- 双击文本、码类等内容子元素仍打开其原有内容编辑；不退出作用域，也不改变路径。
- 素材台按作用域过滤：页面编辑显示页面叶子与 `layoutContainer` / `loopContainer`；单元格或布局容器编辑显示可放叶子与 `loopContainer`；循环项编辑只显示叶子。不可放置的素材卡应禁用并说明原因，不能拖入后静默丢弃。

传入拖拽的候选必须经过 core 的父子放置规则校验；现有按页面区域和元素能力判断落点的逻辑不理解父格，不能直接充当嵌套白名单。

### 4.6 DOM 标记与事件

- 设计态使用 `data-element-path` 标识可交互节点；运行时 HTML 可省略。
- 嵌套节点不输出 `data-element-id`、`data-measure-id`、`data-fit`。
- 动态数据可能让同一模板节点在预览中出现多份；只有当前设计器、当前编辑作用域指定的规范实例带交互标记，其余实例只出图。
- 事件从目标向上找最近的 `[data-element-path]`，核对它属于本设计器和当前作用域后解码路径；不得用 `querySelector` 按 ID 或拼接后的行列字符串找元素。
- 属性值用共享编码器写入 DOM 属性，不能把 ID 拼进 CSS 选择器。
- 循环项实例可输出 `data-loop-index` 供调试与设计态提示，不参与业务绑定。

### 4.7 循环项编辑

- 循环容器编辑态显示示例数据按当前 `wrap` 配置生成的预览；开启换行时只预览固定外框容量内的内容。
- 只有第一个完整项实例可交互；其余实例是同一模板的只读预览。
- 修改第一个项实例等同修改 `itemTemplate`，不写某个数据项的私有字段。
- 数据不足 1 项时显示一个使用空数据的临时项，供作者布置模板；临时项不进入序列化。

## 5. 绑定与渲染

### 5.1 数据上下文

绑定输入仍是规范模板。每个实际输出的表格行拥有自己的运行时子元素树；绑定必须递归复制节点和嵌套值，不能用浅拷贝把子元素数组或选项对象借给多个行。

- 单元格子元素与所在行使用同一数据上下文：当前行字段覆盖数据根，根字段仍可访问；动态页码等最终趟字段与所在单元格采用同一重算时点。
- 循环项上下文沿用表格与流式列表的既有口径：

```ts
{
  ...数据根,
  ...当前项,
  [dataSource]: 当前项,
}
```

- 单元格内循环容器的数据根包含当前表格行上下文；页面或普通容器内循环容器的数据根为页面数据根。
- `itemTemplate` 内所有 `formatter`、`checked`、`src`、图片与码类选项逐项求值。
- 实现复用现有表达式和选项解析入口，按节点类型解析文本、勾选值、图片源和码类内容，不写只服务嵌套结构的简化求值器。

### 5.2 运行时字段

```ts
interface BoundLoopItem {
  key: string
  data: Record<string, unknown>
  elements: PrintElementData[]
}

options._loopItems?: BoundLoopItem[]
```

`_loopItems` 必须由绑定阶段重新生成；读取模板时忽略或删除任何外部输入的同名字段，序列化前也必须删除。各数据项的绑定结果独立保存，修改某个运行时项不能改变共享模板或其他项。

### 5.3 渲染入口拆分

现有 HTML 生成器只有一个按类型分支的 `renderElement`，表格单元格又在矩阵行、小计、表脚和汇总等出口各自生成内容，没有可供嵌套复用的“元素本体”入口。

先完成一次不改变存量输出的拆分：

- 顶层包装负责页面测量、字号回写和选择所需的标识。
- 元素本体负责按类型出图。
- 嵌套入口只调用同一个本体渲染器，放入内容区定位容器。

不能把子元素接成第二套 `text`、图片、条码等渲染分支。

### 5.4 单元格容器渲染

- `RenderCell` 显式携带绑定后的子元素树；`makeRenderRow` 及小计、汇总、表脚等所有行构造路径必须复制这段数据，不能继续把未知字段丢掉。
- 单元格内容区建立独立定位上下文，子元素按自身 `left`、`top`、`width`、`height` 绝对定位，超出内容区即裁切。
- 旋转遵循该元素既有的几何与变换语义，裁切边界仍是单元格内容区。
- 父格的光栅、矢量或 HTML 输出都使用这一份结构。
- 设计态预览也走同一条绑定入口，避免画布自己求值、出纸再求一次。

### 5.5 布局容器渲染

- 外层按现有元素定位、边框、背景、内边距和旋转规则输出。
- 内容区建立独立定位上下文，子元素绝对定位于内容区。
- 固定宽高，内容区 `overflow: hidden`。
- 顶层 `layoutContainer` 作为原子页元素参与现有分页，内部不切片。

### 5.6 循环容器布局与容量

- 外层按普通元素输出边框、背景与内边距。
- 内层使用确定性的行式布局，从左到右排列完整项；`wrap=false` 只排一行，`wrap=true` 排满一行后进入下一行，行间距使用 `itemGapY`。
- 换行只决定内部排列，不改变容器宽高，不自动缩放 `itemWidth` 或项高。
- 每个项盒内建立独立定位上下文，递归输出 `itemTemplate`；项模板内由作者布置多个叶子元素，它本身不是又一个容器。
- 每个 `loopContainer` 独立配置 `dataSource`、`itemWidth`、`itemGapX`、`wrap`、`itemHeight`、`itemGapY`；动物类别的四行互不影响，不要求各行项宽相同。

容量公式：

```text
内容宽 = 循环容器宽 - 左右内边距 - 边框占用
内容高 = 循环容器高 - 上下内边距 - 边框占用
每项横向占位 = itemWidth + itemGapX
每行可容纳数 = floor((内容宽 + itemGapX + ε) / 每项横向占位)
可容纳行数 = wrap ? floor((内容高 + itemGapY + ε) / (itemHeight + itemGapY)) : 1
总容量 = 每行可容纳数 × 可容纳行数
```

参数约束：

- `dataSource` 必须是非空字符串，并解析为数组。显式 `dataSource` 优先；缺失或类型不符时渲染 0 项并产生诊断，不扫描其他顶层数组兜底。它不支持切片语法；需要不同分组时使用不同数组字段。
- `itemWidth` 必须为有限正数。
- `itemGapX` 必须为有限非负数，缺省 1 mm。
- `wrap` 缺省 `false`。
- `wrap=true` 时 `itemHeight` 必须显式配置为有限正数，不设通用默认值；`itemGapY` 必须为有限非负数，缺省 0。
- `wrap=false` 时沿用项高等于容器内容高的单行口径，不读取 `itemHeight` / `itemGapY` 决定布局。
- 外框宽高始终来自元素自身，绑定后的项数、行数和内容高度不能反写它们。
- 容量为 0 时输出空容器并提示；只渲染前 `容量` 项；末项后不追加间距。
- 设计器基于当前示例数据提示“可容纳 N 项，共有 M 项”。
- 出纸端不抛业务异常，保持确定性输出；契约体检只能在已知样例行数时提示潜在截断。

项盒规则：

- 每个项盒宽 `itemWidth`；不换行时项盒高等于循环容器内容高；开启换行时所有项盒高均为 `itemHeight`。
- 项盒默认透明、无边框、无内边距，视觉由项模板子元素绘制。
- 项盒 `overflow: hidden`，子元素超出即裁切。
- 多个项共享同一份 `itemTemplate` 结构；绑定阶段逐项深拷贝，禁止共享可变对象。

### 5.7 嵌套标识、测量隔离与文本溢出

- 嵌套节点不输出 `data-element-id`、`data-measure-id`、`data-fit`。
- 现有 `readMeasurements`、`readElementRects`、`applyTextFitSizes` 只处理顶层元素，不得被嵌套节点污染。
- 嵌套叶子 v1 只允许 `textFit: clip`。`autoHeight` 与 `shrink` 被忽略，按 `clip` 处理并产生 warning：嵌套节点不输出 `data-fit`，现有字号回写（`packages/core/src/print/apply-text-fit.ts`）无法作用到它们；要支持 `shrink` 必须先设计嵌套测量与复合键回写。属性台不提供这两个选择。
- 单元格行高、普通容器高度和循环项高度都不因子元素文本改变。

### 5.8 分页

- 单元格子元素不进入 `RenderCell` 的行高计算，不产生新的分页片段，不影响跨行跨列和按值合并。
- 顶层 `layoutContainer` 与顶层 `loopContainer` 作为原子页元素参与现有分页；内部内容不切片，不能跨页续排。
- 容器内部超出固定外框的部分只裁切，不触发自动增高或分页。
- 行高、分页输入和字号回写仍只涉及顶层表格及单元格。

## 6. 结构操作、转换与迁移

### 6.1 叶子格转容器

从叶子格进入容器模式只由明确的设计动作触发：转换当前格，或向可转换的格子拖入合法子元素。出纸端不根据数据或内容猜测是否为容器。

转换由 core 的纯投影函数执行：把叶子格内容变成一个子元素的选项，几何为内容区满幅。

- `text` / `longText`：搬文本及字体对齐。
- 码类：搬内容、码制、尺寸和打印参数。
- 图片：搬源、适配和裁切参数。

只搬模板字段，不求值业务数据。空叶子格直接得到空容器。写入结果清除已经搬走的父格内容字段；原内容迁移和新增子元素在同一事务里，可一次撤销。投影函数不调用渲染器或 DOM。

### 6.2 复制、粘贴与整页复制

复制、粘贴、原位复制、跨页复制和整页复制必须递归复制整棵子树，为每个节点生成新 ID；整页复制不能只替换顶层元素 ID。

组策略以原文档中该组的全部成员为判断对象，不以剪贴板里出现了几个成员为准：

- 只有被复制集合包含原组全部成员时，成员才共享一个新 `groupId`。
- 否则清除组归属，防止与留在原树中的成员意外成组。

现有剪贴板按副本数量判断、整页复制保留 `groupId` 的行为都不满足这条；原位复制又复用剪贴板。三处必须调用同一份递归复制与组重映射策略，不能各补一个特例。

### 6.3 插行、插列、网格同步与展开

- 插行、插列和复制普通单元格只创建新的叶子格；需要内容副本时走同一份节点复制函数。结构操作不得把带子元素的模板格直接克隆到新位置。
- `type === 'grid'` 的格禁止 `children`。设计器从拖入、转换、粘贴、插行到网格同步的每个写入口都检查目标；契约对导入文件报 error。
- 现有 `syncGridRows` 用 JSON 深拷贝整格后原地写回，只替换物理格自己的 ID；直接加上 `children` 会把同一子 ID 复制给多个格。该函数必须改为只从合法叶子模板生成叶子格，不得携带或克隆子树；所有候选先在独立副本上校验，失败时不触碰原模板和历史。
- 记录网格等后续展开能力在启用时声明“会展开单元格模板”。任何展开型行都不能携带 `children`，直到另行设计模板唯一真源、逐实例 ID 重映射和编辑映射。

### 6.4 合并与拆分

合并或拆分涉及容器格时直接拒绝并说明原因。现有合并会拼接并清空被覆盖格内容，拆分不能恢复；本期不把这种有损合并扩展到整个子树。作者须先退出容器模式并明确移除内容。

### 6.5 撤销与重做

- 撤销与重做继续保存规范页面的独立快照。
- 历史项不得与当前文档共用子数组、选项对象或 `groupId` 映射。
- 历史恢复后旧路径一并失效，即使恢复出的 JSON 看起来相似，也不能重新解释为原选中节点。
- 删除、转换、插入和网格同步都先用候选文档完成校验，再提交历史；不能先产生重复 ID、越界关系或共享数组，再由渲染器兜底。

### 6.6 迁移与兼容

- 没有 `children` / `itemTemplate` 的存量模板不迁移、不补字段、不重排、不改渲染 HTML。
- `tableCellSchema` 的 `.catchall` 可能已经放行手写 `children`；本设计落地后从“未知放行”改为“结构化校验”，同时保留已符合白名单的数据可用。
- 现有单位迁移和屏蔽类型转换只走顶层元素；本设计让它们改用新增的递归访问器。含子元素且仍使用 `pt` 的输入，几何统一转成 `mm`；字号、线宽和旋转角度不被误换算。单元格原有叶子内容不改走元素几何迁移。迁移发生在载入规范模板前，渲染器不修模板。
- 旧 `flowList` 完全不动；新能力不复用其 `flowColumns`、`flowLayoutMode`、`flowAutoSpan` 或分页语义。
- 旧 `cellType` 内容继续走原路径；只有设计器主动迁移为 `children` 后才忽略叶子格字段。

## 7. 契约、诊断与 MCP

### 7.1 contract

- `elementTypeSchema` 增加 `layoutContainer`、`loopContainer`，保持与 `BuiltinElementType` 双向漂移闸门。
- `tableCellSchema` 显式声明 `children` 递归 schema，不能继续让 `.catchall(z.unknown())` 把任意对象当成合法子元素。
- `STRUCTURED_OVERRIDES` 增加 `children` 与 `itemTemplate` 的递归“仅出现即校验”schema。
- 子元素和项模板 schema 使用白名单类型 enum，不允许递归 `table` / `flowList` / `layoutContainer` / `loopContainer` 越界。
- 元素形状由现有选项 schema 校验；嵌套关系用 core 导出的放置规则和遍历结果检查。contract 不另写一份类型白名单，core 也不依赖 contract。

契约至少检查：

- 子类型存在、属于对应宿主允许集合，结构深度不超过注册关系允许值。
- 每个子元素 ID 非空且在同父数组唯一；同一 ID 出现在不同父数组合法。
- 位置、尺寸和必要数值有限，宽高满足元素契约；出界是 warning，不是自动裁剪改写模板。
- 容器模式没有同时生效的叶子内容字段；空容器合法；展开型行不合法。
- 子元素带有 `fixed`、`repeatOnEveryPage`、`groupId` 等不属于嵌套语义的字段时拒绝，不能静默忽略后继续渲染。
- 非对应类型携带 `children` / `itemTemplate` / `itemWidth` / `itemGapX` / `wrap` / `itemHeight` / `itemGapY`：error。
- `itemWidth <= 0`：error；`itemGapX < 0`：error。
- `wrap=true` 缺少 `itemHeight`，或 `itemHeight <= 0`：error；`itemGapY < 0`：error，缺省按 0。
- `wrap=false` 时不使用 `itemHeight` / `itemGapY` 决定布局，不能据此放宽或收紧单行容量。
- 超出允许父子位置：error；未知父子关系、未知类型和结构冲突：error，不能降级成提示后继续写回。
- 嵌套 `autoHeight` / `shrink`：warning；子元素几何越界：warning。

### 7.2 诊断与体检

- 诊断使用模板位置加 JSON 字段路径，例如 `pages[0].elements[2].options.tableRows[4].cells[1].children[0].formatter`。行列索引和数组索引是稳定的诊断地址，不能代替编辑路径。
- 递归遍历三区顶层元素、表格所有行与所有单元格，再递归扫描 `children` 与 `itemTemplate`；`_loopItems` 是运行时字段，体检与序列化都必须忽略。
- 重复 id 只在同一父数组内判定。
- 输出稳定的路径字符串，至少能定位 `elements[0].children[1].itemTemplate[0]`。
- 体检不依赖设计器 DOM，可在 Node、MCP 与 CI 中运行。
- 现有代码只有分区扫描，没有可递归到单元格的共享遍历；本设计在 core 新增这一入口，契约体检与运行时诊断共用它。

### 7.3 MCP 边界

- 不增加子元素的逐元素 MCP 操作。逐元素工具只接收顶层元素 ID，仍保持原来的顶层定位规则；全文读取和布局体检可以看到合法子元素，但通用摘要、移动和更新不能把子元素当成另一个顶层元素。
- 现有 `updateElement` 的禁写集合只保护原型污染键，`tableRows` 可以整块覆盖。本设计要把结构字段限制真正接入执行路径：只禁止 `children` 不够，替换 `tableRows` 同样会在一次浅合并里改掉全部子元素。因此通用 `updateElement` 不能写入契约标记为“结构集合”的字段，至少包括 `tableRows`、`children` 和 `itemTemplate`。判断来自共享结构字段元数据；新增可承载节点树的可选字段必须同时登记，不能靠渲染器记得补特例。普通标量和非结构选项继续按契约校验。
- 这是对现有能力的收窄：`updateElement` 不能整块更新 `tableRows`，也不能修改已有子元素。需要改表格内容、转换单元格或携带子元素时，使用接受完整模板的工具；替换前验证候选全文，再以现有 revision 机制提交。批量补丁里任一操作不允许，整批失败，不留下已写入的顶层部分。
- 现有屏蔽元素审计和通用元素收集都只扫描顶层。前者要递归到子元素，后者保持只收集顶层元素。`print_apply_open_template`、完整模板草稿和直接校验入口接受符合契约的容器树，契约是唯一结构门禁。`print_patch_open_template` 走上述受限操作，不因工具名称带 patch 就获得任意对象覆盖能力。
- `moveElement` 只移动顶层元素；传入只在嵌套树中出现的 ID 时返回“不可由逐元素工具寻址”，不能向上找到同 ID 顶层元素代写。
- `print_element_kinds` 增加两种容器及 required option 说明。MCP schema 快照包含 `children`、`itemTemplate`、`itemWidth`、`itemGapX`、`wrap`、`itemHeight`、`itemGapY`、白名单与最大层级。

## 8. 注册与分层

### 8.1 core

- 定义并注册 `layoutContainer` / `loopContainer` 两个 kind，声明 `label`、`icon`、`requiredOptionKeys`、`optionMeta`、`capabilities`、`defaultOptions`、`binding` 与 `render`。
- 新增元素必须同时提供 i18n 文案、样式和默认选项，并走 core 注册表，不在 canvas 壳层写死。
- 放置能力声明至少覆盖：

```ts
placement: readonly ('page' | 'cell' | 'layoutChild' | 'itemTemplate')[]
containerMode?: 'layout' | 'repeat'
acceptsChildTypes?: readonly ContainerChildType[]
```

- 绑定与渲染使用通用嵌套机制，不新增 canvas 私有分支。
- `ElementRenderSpec` 增加内部嵌套渲染入口，由 core 渲染管线注入递归函数；容器 kind 通过该入口出图。

### 8.2 plugin-kit

- 使用 `defineElementUI` / `registerElementUI` 注册两类容器的设计态 UI。
- 扩展通用 `nested` 画布上下文，由宿主提供：

```ts
interface ElementUINestedContext {
  scope: 'cell' | 'layout' | 'loopItem'
  renderChildren(): ElementUIRenderResult
  renderItemTemplate(): ElementUIRenderResult
}
```

- 上下文只暴露渲染与当前作用域，不把 `DesignerStore`、DOM 查询或 canvas 路径实现泄漏到插件 UI。

### 8.3 canvas

- 通过 `registerElementUI` 的既有桥接路径渲染容器内容。
- 交互壳层只处理通用的 `[data-element-path]`、编辑作用域和路径事件，不出现 `type === 'layoutContainer'` 或 `type === 'loopContainer'` 的业务分支。
- 属性台通用“位置与尺寸”只作用于当前选中节点；容器专属内容分组由 core `optionMeta` 与通用嵌套上下文驱动。

### 8.4 依赖边界

- core 不依赖 plugin-kit、canvas 或宿主。
- plugin-kit 只依赖 core。
- canvas 依赖 core + plugin-kit。
- render / client 只依赖 core，不依赖 canvas 或 plugin-kit。

## 9. 实施顺序

同一份设计分阶段交付，每阶段都可独立验收：

1. **core 基础**：不依赖 DOM 的路径、显式父子规则、递归遍历、十类叶子常量；拆分定位包装与元素本体，接入运行时子元素、单元格绑定和渲染。先证明无 `children` 的输出逐字不变。
2. **contract 与 MCP 门禁**：契约接入同一遍历和嵌套选项约束，增加结构字段元数据；迁移和屏蔽审计改为消费该遍历；收紧 `updateElement` 结构写入。
3. **canvas 编辑基础**：路径读写、单一选择与作用域及其失效规则，改造剪贴板、原位和整页复制，守卫插行、合并、拆分和网格同步，最后接素材拖入、转换与指针编辑。
4. **P3 交付**：单元格直接容纳叶子元素，四段（core、contract、canvas、MCP）合起来是一个完整可用能力。
5. **layoutContainer**：注册类型与设计态 UI，完成页面顶层静态容器、三端渲染和原子分页。
6. **loopContainer**：注册类型与设计态 UI，完成固定项宽、换行开关、二维容量、溢出裁切、项模板编辑和页面/单元格/布局容器三种宿主。
7. **动物类别验收**：用 3/5/5/3 跑通浏览器、PDF、client 与分页全量回归。

P3 阶段完成后，后续容器阶段只增加宿主关系和类型注册，不重写路径、克隆或渲染入口。

## 10. 测试与验收

### 10.1 模型与契约

- 合法：单元格直接叶子、单元格直接循环容器、布局容器直接叶子、布局容器直接循环容器、页面顶层循环容器、空 `children`、空 `itemTemplate`、`itemGapX=0`。
- 非法：任意第三层容器、单元格内布局容器、循环项内容器、未知叶子类型、插件叶子类型、非法 `itemWidth`、负 `itemGapX`、`wrap=true` 缺 `itemHeight`、负 `itemGapY`。
- 非法：`grid` 行单元格或记录网格数据格携带 `children`。
- 漂移闸门：core 的叶子白名单与三个组合常量，与 contract 各宿主 enum 逐字一致。
- 深度边界正确；无 `children` 的 DOM 与改造前逐字一致。

### 10.2 绑定与渲染

- `dataSource` 为 0、1、3、5 项；数组项为对象与标量。
- 当前项字段、数据根字段、`[dataSource]` 三项同时可访问；单元格数据行上下文优先于数据根同名字段。
- `checked`、`formatter`、图片 `src`、条码内容逐项求值；缺失 `dataSource`、类型不是数组、对象项为空时确定性输出。
- 同一模板输出多行后，修改一行运行时对象不影响另一行。
- 子元素没有顶层测量、元素矩形和字号回写标识；文字只裁切；越界裁切；嵌套 `shrink` / `autoHeight` 按 `clip` 输出并产生诊断。
- 拆分前后对存量叶子类型和所有表格行出口做输出对照。
- 分页增量仍只由行高、合并和跨行跨列决定。

### 10.3 循环布局

- 动物类别 3/5/5/3 项在固定 `itemWidth` 下完整输出。
- `wrap=false` 只排一行；`wrap=true` 从左到右、从上到下排列，达到固定宽度或高度边界时整项换行或停止。
- 开、关换行都不改变容器宽度和高度；项数或行数变化不能触发布局外框扩高。
- 超出容量时只输出完整项，不输出半个项；容量为 0 时输出空容器并提示。
- `itemGapX=0` 与大于 0 的边界；`itemGapY` 只出现在行间，末行后不追加。
- 页面、单元格、布局容器三种宿主的容量与裁切行为一致。

### 10.4 设计器与结构操作

- 页面、单元格、布局容器、循环项四种作用域的素材过滤正确；拖入合法/非法元素有明确禁用或报错。
- 嵌套节点选择、拖动、缩放、删除、撤销、重做写回正确路径。
- 复制粘贴、原位复制、跨页复制与整页复制后所有子树 ID 独立且兄弟唯一；复制大组的一部分不继承新组身份。
- 合并、拆分、网格同步和展开能力写入口不会克隆出第二份子树。
- 每一次失败操作不进入历史，失败后原引用和选择状态不损坏。
- 转换与删除各只占一次撤销；空容器保持容器模式。
- 插入行列、切页、撤销重做和装载模板后旧路径不会命中新节点。
- 循环项只编辑模板，不写数据项私有字段；切出作用域后选择态清空，父容器几何可继续编辑。

### 10.5 MCP

- 完整写入接受合法容器树并拒绝坏树。
- `updateElement` 无法用 `tableRows`、`children`、`itemTemplate` 或未来结构字段绕过逐元素只读边界。
- 一批中混入非法结构字段时整批不改。
- 屏蔽类型藏在子元素中也会被审计拒绝；顶层普通字段更新不回归。
- 逐元素工具命中嵌套 ID 时返回明确错误，不修改顶层同 ID 元素。

### 10.6 三端出纸与分页

- 至少用含文本、图片、条码、二维码和裁切边界的同一模板，对浏览器画布与预览、render PDF、共享打印 HTML 做自动对照。
- 涉及 PDF/OFD 导出时再跑仓库规定的导出全量对照，不能只验证 core 的 HTML 字符串。
- 顶层布局容器与顶层循环容器原子落页；内部内容不切片。
- 强制回归命令：

```text
npm run test:pagination
npm test -w @worm-print-platform/core
npm test -w @worm-print-platform/canvas
npm test -w @worm-print-platform/contract
npm run test -w @worm-print-platform/render
client 对应测试与构建
浏览器预览、render PDF、client 静默打印三端样张对照
```

### 10.7 动物类别验收形态

右侧内容单元格使用 `children` 容器模式，纵向放置 4 个 `loopContainer`：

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

验收风险：以现有采样登记表模板为例，该单元格宽 76.93 mm、行高 26.7 mm。第 2 行 5 项在默认 10 pt 字号、默认 `labelGap` 1.5 mm 下，checkbox、间距与三字标签的总宽估算已接近或超过均分后的 `itemWidth`。实现前必须先实测；若放不下，应调整 `checkboxSize`、`labelGap`、字号或 `itemGapX`，不能依赖自动压缩或自动变宽。4 个容器的总高也必须落在单元格内容区内。

### 10.8 发布验收缺口

以下证据不因单元测试通过而视为完成，须在对应能力落地时补：

- A4 PDF 抽查、三端同构、OFD 实际出纸。
- 真实 MCP 会话、画布交互、canvas PARITY、三端出纸、PDF 字节校验。
- 真机静默打印；需要打开设计器会话的真实 MCP 操作。
- 动物类别真实出纸与 PDF 目视对照。

不用模拟结果冒充实测。

## 11. 开放项

| 事项 | 状态 |
| --- | --- |
| 容器编辑态下，表格列宽/行高手柄是否仍可用 | 待 owner 拍板；建议禁用（最小实现，避免改一处动全场） |
| 动物类别第 2 行 5 项的宽度预算 | 待实现前实测；必要时调小 `checkboxSize` / `labelGap` / 字号或 `itemGapX` |
| `checkboxLabel` 自适应宽度能否作用于循环项 | 不能改变固定 `itemWidth`；见独立设计文档 |
| 顶层循环容器在 `fixed` / `repeatOnEveryPage` 下的重复口径 | 沿用现有顶层元素语义；若需不同口径另立设计 |

