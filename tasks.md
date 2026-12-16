# 待办任务



打印设计器本质上就是 HTML,它的产出物就是网页，只是在打印的时候将网页转为了 PDF，或者说是直接由打印机进行打印



循环容器：默认是单行 需要允许换行，允许嵌入到单元格当中 也允许嵌入到合并单元格当中

需要可以定义循环项，循环项可以是多个元素组合，



行和列；行的循环如何解决？



grid



&nbsp;

&nbsp;

&nbsp;

&nbsp;

> 只记录**未完成**的工作，完成的直接删除，不留历史。
> 设计依据、验证证据与历史快照在 `docs/superpowers/` 里，本文件只放"还要做什么"。
> 最后更新：2026-12-16

## 未完成任务

### 实现（按依赖顺序）

| 编号 | 任务 | 依据 | 下一步 |
| --- | --- | --- | --- |
| 3 | P3 单元格容器（阶段一）：`TableCell.children` + `ElementPath` 寻址 + 原格内容迁移 + MCP 逐元素只读边界 | [容器与嵌套统一设计](docs/superpowers/specs/2026-12-14-container-nesting-unified-design.md) §3–§7 | 合并稿待复审；通过后按 core、contract、canvas、MCP 四段实现 |
| 4 | 采样登记表的**最终模板**本身：字段位置、字号、格线按 PDF 对齐 | 定稿 §1、§13.3；`docs/print-template-requirements/sample-registration-form.pdf` | 设计定稿明确"不是最终模板"；A/B 已可用、C 未落地，是否等 C 再打磨由 owner 决定 |
| 11 | 布局/循环容器（阶段二）：`layoutContainer` + `loopContainer`，固定项宽、可配换行、固定外框宽高 | [容器与嵌套统一设计](docs/superpowers/specs/2026-12-14-container-nesting-unified-design.md) §5.5–§5.6、§10.7 | 等 P3 的 `TableCell.children` 与 `ElementPath` 落地；再做 core 绑定/渲染、canvas 编辑态和动物类别验收 |
| 12 | 可变长度文本：`checkboxLabel` 标签按内容自适应宽度（可设 `maxWidth`），`text` 元素宽度同样支持可变 | `docs/superpowers/specs/2026-12-12-checkbox-label-auto-width-design.md`（需把 `text` 宽度可变并入同一能力） | 先在 core 定测量/截断单一真源，再接 `checkboxLabel` 与 `text` 的三端渲染、属性台与契约 |

### cell / htmlDiv 收尾（2026-12-16 实现检查）

> 主体已实现并接入三端，core / contract / canvas 测试全绿（2050 / 167 / 685）；全部改动尚未提交。以下为未落地项。

| 编号 | 任务 | 依据 | 下一步 |
| --- | --- | --- | --- |
| 13 | cell 动态分页：`layoutMode='dynamic'` 按行切片分页 | [单元统一容器设计](docs/superpowers/specs/2026-12-16-cell-unified-container-design.md) §5.5；`pagination-engine.ts` 无 `cell`/`layoutMode` 处理，现作为原子元素整体裁切 | 复用 `paginateFlowList`；完成后跑 `npm run test:pagination` + core 全量 |
| 14 | 旧容器 → cell 迁移：`layoutContainer`/`loopContainer` 映射为等价 `cell` | 同上 §6；`designer/utils/migrate.ts` 无映射逻辑 | 先确认 owner O3「择期物理删除」是否意味着本期暂缓 |
| 15 | cell 运行时深度校验接入 | 同上 §5.4；`container-rules.ts:22,42` 的 `cellDepthExceeded`/`getCellChildTypes` 仅有定义、无调用点 | 接设计器拖放与渲染路径；contract schema 层已有深度 2 兜底 |
| 16 | cell 数据模型口径对齐 | 同上 §3 为嵌套 `repeat?: {...}`；`cell.ts:176-228` 用平铺 `dataSource`/`direction`/`wrap` 等字段 | 与 owner 确认以哪套为准，统一文档或实现 |
| 17 | spike 常量同步 | 同上 §10 O2；`cell-feasibility.test.ts:65` 写 `MAX_CELL_DEPTH = 3`，与确认值 2 不符 | 改常量或标注为非生产投影 |

### 验收缺口

| 编号 | 任务 | 说明 |
| --- | --- | --- |
| 5 | 补齐 8 条隔离环境未验证面：A4 PDF 抽查、三端同构、OFD 实际出纸、真实 MCP、画布交互、canvas PARITY、三端出纸、PDF 字节校验 | 现有 188 例只证明逻辑契约；每条随对应能力落地时补证据，不能只用单测结案 |
| 6 | 出纸回归样例：40 条 → 14 行（末行 1 组 + 2 空）、43 条 → 两页、0 条 → 一页空网格 | 依据 `docs/superpowers/verification/2026-12-10-sample-registration/fixture.md` §4；需真实出纸 |

### 需要 owner 拍板（阻塞实现细节）

| 编号 | 待决问题 | 建议 |
| --- | --- | --- |
| 7 | 容器编辑态下，表格列宽/行高手柄是否仍可用 | 建议禁用（最小实现，避免"改一处动全场"） |

### 已挂起（不占本期排期）

| 编号 | 任务 | 恢复条件 |
| --- | --- | --- |
| 10 | D 流式列表复合项 | 仅 owner 明确批准；重启前先回答"是否存在同时要求并排多张 + 宽度不等 + 圆角 + 末页不留空框的真实单据"，举不出按 P4-lite 或继续搁置 |

## 维护规则

- 任务完成后从本文件删除，不写"已完成"。
- 新增任务必须能指向依据（spec 章节或 issue），没有依据的先不写。
- 超过两周没动的任务移出本期，放进"已挂起"并写明恢复条件。


---

# 容器元素统一设计：layoutContainer / loopContainer / recordList

日期：2026-12-15
状态：设计稿，待批准，不含实现
涉及包：`packages/core`、`packages/plugin-kit`、`packages/canvas`、`packages/contract`、`packages/mcp`

本文是布局容器、循环容器、行列表容器及共用嵌套机制的单一规范来源。历史设计文档保留为背景资料，与本文冲突时以本文为准；本版同时修正了与 2026-12-14 容器设计及当前实现不一致的 `loopContainer` 语义，并补上 `recordList` 的流式列宽与合并单元格支持。

## 1. 目标与核心验收场景

核心需求是 `docs/print-template-requirements/sample-registration-form.pdf` 的「动物类别」：

- 16 个选项分 4 行，每行格数为 3 / 5 / 5 / 4；第 4 行第 4 格是空占位，不渲染模板但仍占列位（`fill` / `fixed` 模式）。
- 每个选项是「复选框 + 标签文本」，标签宽度随内容变化；PDF 中同一行的选项按紧凑顺序从左到右排列，行与行左对齐，而不是强行等分成固定宽度的列。
- 选项全部来自数据，一份模板复用所有单元格，通过 `{item.label}` 等表达式求值，不手工摆放 16 个复选框。
- 该容器必须能放在普通表格单元格，也能放在**横向或纵向合并后的表格单元格**中；合并格的内容区尺寸变化时容器随之适配，不能因为合并而被禁用或错位。

三类容器并存，各司其职：

| 元素 | 数据模型 | 布局能力 | 典型场景 |
| --- | --- | --- | --- |
| `layoutContainer` 布局容器 | 无数据循环，子元素各自绑定表达式 | 静态流式排布：行/列方向、换行、间距、内边距、溢出策略；可放异构子元素与一个 `loopContainer` / `recordList` | 页面区域分组、表单骨架、异构元素流式排版 |
| `loopContainer` 循环容器 | 一份显式 `dataSource` 扁平数组 + 一份 `itemTemplate` | 固定项宽/项高的等尺寸项；`wrap=false` 单行水平排布，`wrap=true` 自动换行；容量裁切 | 商品标签、票根、等尺寸网格、动物类别单行选项 |
| `recordList` 行列表容器 | 行记录数组，每行格数可不同；所有格共用一份 `cellTemplate` | 固定行高、行内不换行；每行可按内容宽度流式排列（`flow`）、按格数等分（`fill`）或固定格宽（`fixed`） | 动物类别、样品类型、场点类别等按行组织的选项块 |

选型规则：

- 静态异构元素排版用 `layoutContainer`。
- 扁平数组重复成等尺寸项、需要换行或容量裁切用 `loopContainer`。
- 行内格数不同、格内模板按数据变化且需要内容自适应宽度用 `recordList`。
- 不新增通用 `row` / `col` 元素，不做单个多态 `container` 类型，不合并 `loopContainer` 与 `recordList`。

不在本期：

- 整张采样登记表模板的最终落地与像素级微调。
- 每行/每格单独模板、逐格手摆不同元素、容器内部跨页续排。
- 单元格或容器内部自动增高行高/容器高、自动缩放字号、按数据自动改变固定项宽（`recordList` 的 `flow` 列宽除外）。
- 容器内嵌 `table`、`flowList`、`html`、`pageNumber` 或第三方插件元素。
- 子元素多选、编组、图层面板树形展示、跨格拖动。

## 2. 公共数据模型

### 2.1 类型与选项

```ts
type BuiltinElementType =
  | 'text' | 'image' | 'longText' | 'table' | 'flowList'
  | 'hline' | 'vline' | 'rect' | 'oval'
  | 'checkboxLabel'
  | 'barcode' | 'qrcode' | 'html'
  | 'pageNumber'
  | 'layoutContainer' | 'loopContainer' | 'recordList'

interface TableCell {
  // 其他原有字段不变
  children?: PrintElementData[] // 存在即容器模式；[] 合法
}

interface LayoutContainerOptions {
  direction: 'row' | 'column'  // 默认 row
  wrap: boolean               // 默认 true
  gap: number                 // mm，默认 2
  padding: number             // mm，默认 2
  overflow: 'visible' | 'hidden' // 默认 hidden
  children: PrintElementData[]
}

interface LoopContainerOptions {
  dataSource: string          // 必填非空顶层数组字段
  itemTemplate: PrintElementData[]
  itemWidth: number           // mm，默认 20，必须为有限正数
  itemGapX: number            // mm，默认 1，非负
  wrap: boolean               // 默认 false；false 单行，true 自动换行
  itemHeight?: number         // mm，仅 wrap=true 必填正数
  itemGapY?: number           // mm，仅 wrap=true 使用，默认 0，非负
  padding: number             // mm，默认 0
  fitCell?: boolean           // 仅表格单元格宿主有效；铺满单元格内容区
}

interface RecordListRow {
  cells: Array<Record<string, unknown> | string | number | boolean | null>
}

interface RecordListOptions {
  rows: RecordListRow[]       // 静态样例/默认数据
  dataSource?: string         // 非空时只读取该顶层数组字段，覆盖 rows
  cellTemplate: PrintElementData[] // 所有单元格共用；仅允许基础叶子元素
  rowHeight: number           // mm，必填正数
  rowGap: number              // mm，默认 0，非负
  padding: number             // mm，默认 0，非负
  columnGap: number           // mm，默认 0，非负
  columnMode: 'flow' | 'fill' | 'fixed' // 默认 flow
  cellWidth?: number          // mm，仅 fixed 模式必填正数
  fitCell?: boolean           // 仅表格单元格宿主有效；铺满单元格内容区
}
```

- 三个容器通过 `defineElementPlugin` 与 `defineElementUI` 双层注册，默认选项随 kind 声明。
- `left/top/width/height` 单位 mm；字号、线宽单位 pt；CSS px 只允许出现在设计器 DOM 量测与面板 UI，且量测值必须经 `unit-system.ts` 换算回 mm。
- `fitCell` 仅允许出现在 `TableCell.children` 的直接容器子元素（`loopContainer` / `recordList`）上，其他宿主或叶子元素携带即契约错误。
- 非对应类型携带专属字段（`children` / `itemTemplate` / `rows` / `cellTemplate` / `columnMode` 等）属于契约错误，不能静默忽略。

### 2.2 容器模式与内容归属

- 单元格 `children === undefined` 保持叶子格；`children !== undefined` 进入容器模式，显式空数组合法。
- 单元格保留外框、背景、内边距、行高、跨行跨列和合并占位；子元素拥有自己的内容、位置、尺寸、边框、背景和字体。
- 叶子格转容器时，原有文本/码类/图片字段一次性搬入子元素并从父格清除；外部模板同时携带非空叶子内容与 `children` 时契约报错。
- 嵌套子元素必须有非空 `id`，只在同一父数组内唯一；不同父数组可复用相同 `id`。
- 运行时字段：`_loopItems`、`_loopDiagnostics`、`_recordRows`、`_recordDiagnostics`；读取模板时忽略外部同名输入，任何序列化/复制/契约体检前统一删除。

### 2.3 坐标原点与尺寸约束

- `TableCell.children[*]`：坐标原点为该单元格（含合并跨度）的**内容区左上角**，内容区 = 外框扣除内边距与边框占位后区域。
- 合并单元格的内容区按合并跨度计算，公式与 `cellFitWidthMm` / `cellFitCapMm` 同口径；设计器与出纸端必须共用同一 `resolveTableCellContentBox` 纯函数，画布 DOM 包裹层也必须定位到内容区原点（修正当前画布包裹层从 padding 盒起算的偏差）。
- `layoutContainer.children[*]`：流式布局，`left/top` 由算法决定，不是定位输入；原点为布局容器内容区左上角。
- `loopContainer.itemTemplate[*]`：原点为循环项盒左上角。
- `recordList.cellTemplate[*]`：原点为单元格盒左上角。
- 所有嵌套子元素都是固定宽高盒，内容不撑大宿主；嵌套 `textFit` 只支持 `clip`，`shrink` / `autoHeight` 按 `clip` 渲染并产生 warning。

## 3. 父子白名单、深度与合并单元格

### 3.1 白名单与宿主

core 只维护一份白名单与宿主关系：

```ts
const CONTAINER_LEAF_TYPES = [
  'text', 'longText', 'checkboxLabel', 'barcode', 'qrcode',
  'image', 'hline', 'vline', 'rect', 'oval',
]

const TABLE_CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer', 'recordList']
const LAYOUT_CONTAINER_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer', 'recordList']
const LOOP_ITEM_CHILD_TYPES = [...CONTAINER_LEAF_TYPES]
const RECORD_CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES]
type ContainerHost = 'cell' | 'layout' | 'loopItem' | 'recordCell'
```

| 元素 | 页面三区 | 表格单元格 | `layoutContainer` 子项 | `loopContainer` 项模板 | `recordList` 单元格模板 |
| --- | --- | --- | --- | --- | --- |
| `layoutContainer` | 允许 | 禁止 | 禁止 | 禁止 | 禁止 |
| `loopContainer` | 允许 | 允许 | 允许 | 禁止 | 禁止 |
| `recordList` | 允许 | 允许 | 允许 | 禁止 | 禁止 |
| 叶子元素 | 允许 | 允许 | 允许 | 允许 | 允许 |

- 所有容器子树禁止 `table`、`flowList`、`html`、`pageNumber` 与任何插件类型。
- 允许结构最长三层：`页面三区 > layoutContainer > loopContainer/recordList > 叶子`、`页面三区 > loopContainer/recordList > 叶子`、`表格 > 单元格 children > loopContainer/recordList > 叶子`。
- 以下拒绝并报错：`layoutContainer > layoutContainer`、`loopContainer > loopContainer`、`recordList > recordList`、`loopContainer <-> recordList` 互嵌、任何第三层容器、`TableCell.children > layoutContainer`、`loopItem`/`recordCell` 内容器、叶子下再挂容器。
- `grid` 行单元格与记录网格数据格禁止 `children`；数据行内只允许现有规则允许的横向合并，纵向合并仍走「按值合并」语义。
- 父子规则集中在 core 的 `container-rules.ts`，contract、canvas、MCP 共享同一判定，不复制枚举。

### 3.2 合并单元格的寻址与尺寸

- 合并单元格由主格（左上角，`colspan`/`rowspan`）与占位格（`merged: true`）表达；主格可携带 `children`，占位格不得携带内容或 `children`，契约与运行入口都拒绝。
- `cell` 路径步只指向主格的行列，占位格不可寻址、不可选、不可编辑。
- 有效内容盒由 `resolveTableCellContentBox(tableOptions, renderRows, rowIndex, colIndex, cell)` 计算：
  - 宽 = 所跨列宽之和扣除左右内边距与左右边框半宽（复用 `cellFitWidthMm`）。
  - 高 = 所跨行高之和扣除上下内边距与上下边框半宽（复用 `cellFitCapMm`）。
  - `tableColWidths` 缺失时无法无 DOM 确定宽度：`fitCell` 容器回退到模板自身 `width/height` 并产生 warning `cellFit.missingColumnWidths`；不得改走浏览器量测。
- `fitCell=true` 的容器：绑定阶段先用内容盒投影运行时几何（`left=0`、`top=0`、`width=内容盒宽`、`height=内容盒高`，不改写规范模板字段），再进入插件绑定与布局。它自动跟随合并/拆分、列宽调整、行高变化与分页切片。
- `fitCell=false` 的容器与叶子子元素仍用自身 mm 几何，坐标相对合并后的内容区左上角；超界按单元格裁切并产生 warning。
- 层级顺序：单元格内容先渲染（合并格可能为空），再渲染嵌套层；嵌套层裁剪边界为内容盒。

### 3.3 合并与拆分对容器格的规则

当前「涉及容器格一律禁止合并/拆分」的规则取消，改为无损规则：

- **合并**：选区中至多一个格拥有非空 `children`。
  - 若主格已有子元素：保留主格子树，合并后内容区扩展，`fitCell` 容器自动适配，固定几何子元素原位不动。
  - 若只有某个非主格有子元素：把该子树无损迁移到主格，按「原子格内容盒原点 → 合并后主格内容盒原点」的位移平移子元素 `left/top`，保持视觉相对位置。
  - 若两个及以上格有非空 `children`：拒绝并说明原因，不隐式拼接、不丢弃子树。
  - 叶子文本仍按现有规则以空格拼接进主格；被覆盖格清空为 `merged` 占位且不得保留 `children`。
  - `grid` 行、数据行纵向合并沿用现有禁令；普通静态/表头/表脚行允许跨行合并。
- **拆分**：主格子树保留在主格（新左上角格），不被复制到其他格；其余格恢复为空叶子格并继承主格样式；`fitCell` 容器按缩小后的内容盒重新布局，固定几何子元素超出时裁切并报 warning。
- 合并/拆分与容器操作都必须是单次历史事务；失败时不修改原树、不写历史、不残留选择路径；成功后旧 `ElementPath` 失效。
- 含子元素的跨行合并格在分页中视为不可切分块：分页器把覆盖它的行组整体移到下一页，不把一个容器内容拆到两页续排；其行高/内容不反向影响其他行。

## 4. layoutContainer（布局容器）

- `layoutContainerChildren(children, cfg)` 为无 DOM 纯函数，浏览器、render 服务与 client 共用。
- 内容宽高：`innerWidth = max(0, width - padding * 2)`，`innerHeight = max(0, height - padding * 2)`。
- 主轴上限：`direction === 'row'` 取 `innerWidth`，否则取 `innerHeight`。
- 子项宽高缺失时：主轴尺寸取主轴上限，交叉轴高取 5 mm；子项仍为固定盒，不参与页面测量。
- 顺序累加：`main` 为主轴游标，`cross` 为当前行/列交叉偏移，`lineCross` 为本行/列最大交叉尺寸；当 `wrap && main > 0 && main + mainSize > mainLimit` 时换行并 `cross += lineCross + gap`。
- 位置：行方向 `left=main, top=cross`；列方向 `left=cross, top=main`；更新 `main += mainSize + gap`，`lineCross = max(lineCross, crossSize)`；`gap` 只出现在项之间。
- 超出内容区按 `overflow` 裁切或可见，外框不随子项变化。
- 绑定：`bindNestedChildren(children, data)` 递归克隆并求值，子元素与布局容器共享数据上下文。
- 渲染：外层按元素定位/边框/背景/内边距/旋转输出；内容区独立定位，按流式结果通过统一嵌套渲染入口出图。
- 设计态：按同一流式算法显示子元素，支持逐个选中、拖拽、调整大小与属性编辑，写回 `layoutContainer.children`；顺序即数组顺序。
- 顶层 `layoutContainer` 作为原子页元素参与现有分页，内部不切片、不跨页续排。
- 契约 warning：静态子元素几何超出内容区且 `overflow=hidden` 时提示可能被裁切。

## 5. loopContainer（循环容器）

### 5.1 数据绑定与上下文

- `dataSource` 必填非空字符串，只读取 `data[dataSource]` 顶层数组；缺失或类型不符输出 0 项并报诊断，不扫描其他顶层数组兜底，不支持切片语法。
- 项上下文：对象项 `{ ...data, ...item, [key]: item }`；标量项 `{ ...data, [key]: item, $item: item }`；当前项字段覆盖数据根同名字段。
- 每个项独立深拷贝并绑定 `itemTemplate`，禁止多项共享同一可变子树。
- 运行时字段：`_loopItems`（`{ index, elements }[]`）、`_loopDiagnostics`；读取时忽略外部输入，序列化前删除。

### 5.2 容量、布局与尺寸

```text
innerWidth  = max(0, width  - padding * 2)
innerHeight = max(0, height - padding * 2)
fit(limit, size, gap) = size <= 0 ? 0 : max(0, floor((limit + gap) / (size + gap)))
columns = fit(innerWidth, itemWidth, itemGapX)
rows    = wrap ? fit(innerHeight, itemHeight, itemGapY) : 1
capacity = columns * rows
```

- `wrap=false`（默认）：只排一行，从左到右；每个项盒高 = 容器内容高；布局不读取 `itemHeight` / `itemGapY`。
- `wrap=true`：从左到右、排满换行；`itemHeight` 必须显式配置为正数，行间距 `itemGapY` 缺省 0。
- 第 `i` 项位置：`left = (i % columns) * (itemWidth + itemGapX)`，`top = floor(i / columns) * (itemHeight + itemGapY)`；末项后不追加间距。
- 每个项盒宽 `itemWidth`，`overflow: hidden`，默认无边框/内边距/背景，由 `itemTemplate` 内容绘制。
- 只渲染前 `capacity` 项；项数多出时裁切并报 `loop.truncated`；`capacity=0` 且存在数据时报 `loop.capacityZero`。
- 外框宽高永远来自元素自身；绑定、数据项数、行数变化不反写元素几何。**移除 `autoHeight` 能力**：打印几何必须确定、测量趟与最终趟一致，不允许数据驱动改元素高度；存量模板的 `autoHeight:false` 忽略，`autoHeight:true` 产生 warning 并按固定外框渲染，保存时不再写出该字段。
- 参数诊断：`loop.missingDataSource`、`loop.invalidDataSource`、`loop.missingItemTemplate`、`loop.invalidItemWidth`、`loop.invalidItemGapX`、`loop.invalidItemHeight`、`loop.invalidItemGapY`、`loop.capacityZero`、`loop.truncated`。
- 顶层 `loopContainer` 作为原子页元素参与分页，内部不切片。

### 5.3 渲染与设计态

- 绑定按项生成 `_loopItems`；每个项盒 `overflow: hidden`，通过统一嵌套渲染入口输出 `itemTemplate`。
- 设计态用样例数据预览全部可见项（容量内），只有第一个项实例可交互，其余为只读预览；编辑第一个实例等同编辑唯一 `itemTemplate`。
- 数据不足 1 项时显示一个使用空数据的临时项供布置模板；临时项不进入序列化。
- 属性台提供 `dataSource`、`itemWidth`、`wrap`、`itemHeight`（仅 wrap=true 启用）、`itemGapX`、`itemGapY`（仅 wrap=true 启用）、`padding`、`fitCell`（仅单元格宿主显示），并提示容量与项数。
- 单元格宿主中 `fitCell=true` 时，投影后的内容盒宽高参与容量计算；设计态与出纸一致。

## 6. recordList（行列表容器）

### 6.1 数据模型、绑定与上下文

- `rows` 是行记录数组；每行必须有 `cells` 数组，`cells.length` 即该行列数。单元格数据可为对象、标量或 `null`；行记录可有 `cells` 外字段。
- `dataSource` 非空时只读取 `data[dataSource]` 顶层数组并覆盖 `rows`；缺失或类型不符输出 0 行并报 `recordList.invalidDataSource`，不回落静态样例、不扫描其他数组。为空时使用静态 `rows`（同样支持表达式绑定）。
- 绑定入口在 `recordList` 插件自身 `binding.bind`：先按行/格解析数据，再对每个非空单元格以 `{ ...data, item, row, rowIndex, cellIndex }` 为上下文调用 `bindNestedChildren(cellTemplate, ctx, baseUrl)`，每个单元格得到独立深拷贝子树（禁止共享数组或对象）。
- 模板表达式沿用现有求值入口；`formatter`、`checked`、`src`、码类参数逐项求值；`checkboxLabel` / `text` 的 `autoWidth:true` 在嵌套绑定时由现有自动宽度投影写入绑定后 `width`，布局必须消费该绑定后宽度，而不是重新用 DOM 量测或简化求值器。
- 运行时字段 `_recordRows`（每行 `{ rowIndex, top, height, cells: [{ cellIndex, item, left, width, elements }] }`）与 `_recordDiagnostics`；序列化前删除，读取时忽略外部输入。

### 6.2 布局模式与容量

设 `W = max(0, width - padding * 2)`，`H = max(0, height - padding * 2)`，行位置 `top = padding + i * (rowHeight + rowGap)`，行高固定 `rowHeight`。行内不换行，只渲染容量内行数。

- **`flow`（默认，动物类别所需）**：
  - 单元格内容宽度由绑定后的 `cellTemplate` 子树决定：`cellW = max(0, max(child.left + child.width))`（仅计非空单元格；无子元素或全零宽时报 `recordList.zeroCellWidth`）。自动宽度叶子（如 `checkboxLabel`）在绑定后已有真实毫米宽度，因此 `cellW` 随标签文本长度变化。
  - 自左向右排布：`left = padding + cursor`，`cursor += cellW + columnGap`；行内所有格左对齐，行末不追加间距。
  - `null` 与空模板单元格在 `flow` 模式不占宽度、不产生格子盒、不加间距；非空格若 `padding + cursor - columnGap > padding + W` 则仍定位并按容器裁切，报 `recordList.rowOverflow`。
  - 该模式能以一份模板还原 PDF 动物类别：1 字标签步距约 10mm、2 字约 13.5mm、3 字约 16.9mm（随字号/间距参数校准），不会把每行强制拉满容器宽度。
- **`fill`（等分）**：
  - 每行 `n = row.cells.length`（`null` 占位参与等分），`cellW = (W - (n - 1) * columnGap) / n`；第 `j` 格 `left = padding + j * (cellW + columnGap)`。
  - 不同行可得到不同列宽；`n = 0` 跳过该行；`cellW <= 0` 时该行不输出并报 `recordList.invalidCellWidth`。
  - `null` 单元格保留列宽和位置，不渲染模板。
- **`fixed`（固定格宽）**：
  - 使用 `cellWidth`（缺省或非正数报 `recordList.invalidCellWidth`，不输出该行）；各格等步距排布，超出行宽仍定位并按容器裁切，报 `recordList.rowOverflow`；`null` 占位保留列宽。
- 垂直容量：`rowHeight > 0` 时 `capacity = floor((H + rowGap) / (rowHeight + rowGap))`，否则为 0 并报 `recordList.invalidRowHeight`。只布局前 `min(rows.length, capacity)` 行；行数超出裁切并报 `recordList.rowsOverflow`。
- 每个单元格是独立绝对定位裁剪盒（`overflow: hidden`），模板元素坐标原点为单元格左上角；模板子树右边界或下边界超出 `cellW` / `rowHeight` 时按单元格裁切，报 `recordList.cellOverflow`（按行/格记录，不重复刷屏），不自动缩放、不折行。
- 结构参数诊断：`recordList.missingCellTemplate`（缺失或非数组）、`recordList.emptyCellTemplate`（空数组）、`recordList.invalidRows`、`recordList.invalidDataSource`、`recordList.invalidRowHeight`、`recordList.invalidRowGap`、`recordList.invalidColumnGap`、`recordList.invalidPadding`、`recordList.invalidCellWidth`、`recordList.rowsOverflow`、`recordList.rowOverflow`、`recordList.cellOverflow`、`recordList.zeroCellWidth`。

### 6.3 渲染

- 出纸与 `loopContainer` 同构：插件 `render.html` 输出容器内绝对定位的单元格盒，每格 `overflow: hidden`，通过统一嵌套渲染入口 `spec.renderNested` 输出绑定后的模板元素；不新增文本/条码/复选框渲染分支。
- 元素作为固定尺寸块参与现有分页，不产生内部行级分页片段，不影响外层表格行高。
- 宿主单元格合并、列宽/行高改变时，若 `fitCell=true`，由内容盒投影重新计算 `width/height` 后再布局；否则使用固定几何并裁切。

### 6.4 设计态与属性台

- 设计态由 core 导出同一套绑定/布局预览函数（读取设计数据或静态 `rows`），先按统一规则给所有行/格画出样例内容与参考框线：只有第一个可编辑模板格渲染可选中、可拖拽、可调整大小的模板元素，其余格渲染只读预览（不带 `data-element-path`、不可交互），避免重复交互实例和重复 ID。
- 若样例无任何非空单元格（空 `rows` 或全 `null`），在容器内容区左上角生成一个临时模板编辑格（尺寸取模板最小正宽/固定格宽与 `rowHeight`，仅设计态），供布置模板，不进入序列化。
- 模板元素互动通过 `recordList.cellTemplate` 路径写回唯一模板；`flow` 模式下拖动/调整模板元素宽度会改变模板测量宽度，进而改变样例每格宽度（实时预览）；`fill` 模式下格宽随行格数派生，模板元素不可超出格宽而不影响其他格。
- 画布画出行/格参考边框与单元格层；样式只改 `packages/core/src/styles/designer.css` 再运行 canvas 派生脚本。
- 属性台提供 `dataSource` 表达式行、`rows` JSON 编辑器（失焦校验，非法 JSON 不写回并在字段下提示）、`columnMode`、`cellWidth`（仅 fixed）、`rowHeight`、`rowGap`、`padding`、`columnGap`、`fitCell`（仅单元格宿主）以及容量/溢出诊断提示；文案全部走现有 `LOCALES` / `core/i18n`。

## 7. 动物类别样例（PDF 对齐）

推荐模板结构：在 `category-top-table` 第 0 行「动物类别」内容单元格的 `children` 中放一个 `recordList`（若该格被合并，则给容器加 `fitCell:true` 自动铺满合并后的内容区）：

```json
{
  "id": "animal-record-list",
  "type": "recordList",
  "options": {
    "left": 0, "top": 0, "width": 0, "height": 0,
    "fitCell": true,
    "columnMode": "flow",
    "padding": 0,
    "rowHeight": 5,
    "rowGap": 1.5,
    "columnGap": 2,
    "rows": [
      { "cells": [{ "label": "种" }, { "label": "蛋" }, { "label": "肉" }] },
      { "cells": [{ "label": "猪" }, { "label": "种猪" }, { "label": "仔猪" }, { "label": "育肥猪" }, { "label": "商品猪" }] },
      { "cells": [{ "label": "鸡" }, { "label": "鸭" }, { "label": "鹅" }, { "label": "鸽子" }, { "label": "野鸟" }] },
      { "cells": [{ "label": "奶牛" }, { "label": "其他牛" }, { "label": "羊" }, null] }
    ],
    "cellTemplate": [
      {
        "id": "animal-item",
        "type": "checkboxLabel",
        "options": {
          "left": 0, "top": 0, "width": 8, "height": 5,
          "formatter": "{item.label}", "fontSize": 10, "labelGap": 1,
          "checkboxSizeMode": "fontSize", "checked": false, "autoWidth": true
        }
      }
    ]
  }
}
```

- 四行格数为 3 / 5 / 5 / 4；第 4 行 `null` 在 `flow` 模式下不占宽，在 `fill`/`fixed` 下保留占位列。
- 数据可改为 `dataSource: "animalOptions"` 从业务数据取行数组；模板保持一份，每格独立求值 `{item.label}`。
- 参数按 PDF 实测校准：字号 10pt、`labelGap=1mm`、`autoWidth:true` 时，单字标签的步距约为 `3.53 + 1 + 3.53 + 2 ≈ 10.1mm`，双字约 13.6mm，三字约 17.1mm，与 PDF 的 10.05 / 13.5 / 16.9mm 吻合；`rowHeight=5mm`、`rowGap=1.5mm` 的行距约 6.5mm，与 PDF 约 6.6mm 接近。最终模板落地时按真实单元格内边距与字体微调，而不是改回逐格手摆。
- 兼容方案（不推荐为主方案）：在单元格内纵向放 4 个 `loopContainer`，每行固定项宽；无法摆脱等宽项与逐行模板配置，仅作为存量模板迁移或人工微调备选。

## 8. 统一绑定、渲染与分页

- 绑定输入始终是规范模板；每个实际输出的表格行、循环项、行列表单元格都拥有独立运行时子树，递归复制节点和嵌套值，禁止浅拷贝共享。
- 上下文规则：单元格子元素与所在行一致；`layoutContainer` 子元素与父上下文一致；`loopContainer` 见 §5.1；`recordList` 见 §6.1；`recordList` 每格上下文优先于数据根同名字段。
- 表达式逐项求值复用现有入口，不新增第二套求值器；嵌套 `autoWidth` 由既有绑定阶段投影完成。
- HTML 渲染先拆为「顶层包装（页面测量/字号回写/选择标识）」与「元素本体（按类型出图）」；嵌套入口只调用同一本体渲染器；嵌套节点不输出 `data-element-id`、`data-measure-id`、`data-fit`。
- 单元格行高、容器高度、循环项高度、行列表行高都不因子元素内容改变；顶层三类容器作为原子页元素参与分页，内部不切片；含子元素的跨行合并格按 §3.3 整块分页。
- 浏览器预览、`render` 服务端 PDF、`client` 静默打印消费同一份绑定结果与纯布局函数，保证三端一致；容器布局禁止依赖 DOM 测量。

## 9. 路径、选择与编辑

### 9.1 ElementPath

```ts
type ElementPathStep =
  | { relation: 'cell'; row: number; column: number }
  | { relation: 'children'; id: string }
  | { relation: 'itemTemplate'; id: string }
  | { relation: 'cellTemplate'; id: string }
```

- `cellTemplate` 与 `children` / `itemTemplate` 同一套解析、查找、地址、遍历、结构字段识别与祖先容器统计；`STRUCTURE_OPTION_FIELDS` 增加 `cellTemplate`。
- 路径显示：`recordList.cellTemplate[id]`；表格内为 `root.tableRows[r].cells[c].children[recordId].cellTemplate[id]`；`cell` 步指向主格下标，不指向绑定后的数据行号或 DOM 行号。
- `id` 只在同一父数组内唯一；路径不写入模板 JSON，不跨版本持久保存。
- `DesignerStore` 提供路径读取/写入/插入/删除/复制/选择 API；操作先完整解析和校验，再一次性提交并记录一次历史，失败不产生中间树。
- `walkElementSubtree`、复制/粘贴/原位复制/整页复制、迁移、屏蔽审计、ID 重生成全部走共享嵌套遍历，覆盖 `cellTemplate` 子树，避免复制时丢失或共享数组。

### 9.2 作用域与编辑

- 新增 `nestedSelection: ElementPath | null` 与独立编辑作用域；同一时刻仅一个作用域：`cell`、`layout`、`loopItem`、`recordCell`，各自携带路径；Esc 或点击外部退出。
- 进入：双击容器模式单元格/点「编辑格内内容」进入 `cell`；双击 `layoutContainer` 进入 `layout`；双击 `loopContainer` 进入 `loopItem`；双击 `recordList` 模板格进入 `recordCell`（只编辑唯一 `cellTemplate`）。
- 作用域内父容器暂不能整体拖动/缩放/改行列合并；拖入素材按宿主白名单校验，记录行/格模板只允许叶子；非法类型禁用或明确报错。
- 指针拖动/缩放限制在宿主内容盒；数值属性或外部模板可写出界几何，渲染裁切并诊断。删除清空后保留空数组与容器模式。
- `DesignerStore.addNestedElement` 新增 `recordCell` 宿主：写入 `recordList.cellTemplate`，本地坐标从模板单元格左上角起算并按模板格宽×`rowHeight` 钳制；子类型走 `canPlaceContainerChild('recordCell', ...)`。
- 画布用 `data-element-path` 标识可交互节点，事件从目标向上找最近标记，禁止按 ID/拼接行列字符串 `querySelector`；数据样例产生的只读副本不进入交互路径。
- 插入/删除行列、合并/拆分、切页、撤销重做后必须清除或原子重映射受影响的嵌套选择与编辑作用域，旧路径不得命中新节点。
- 素材台按作用域过滤：页面显示页面叶子与三类容器；表格单元格显示可放叶子与 `loopContainer` / `recordList`；布局容器显示可放叶子与 `loopContainer` / `recordList`；循环项与记录单元格只显示叶子；不可放置的素材卡禁用并说明原因。

### 9.3 结构操作与迁移

- 复制、粘贴、原位复制、跨页复制和整页复制递归复制整棵子树并生成新 ID；只有复制集合包含原组全部成员时才重新映射组身份。
- 插行、插列和复制普通单元格只生成叶子格；`grid` 行与记录网格数据格禁止 `children`；`syncGridRows` 不得克隆子树。
- 合并/拆分按 §3.3 处理；失败的合并不写历史。
- 没有 `children` / `itemTemplate` / `cellTemplate` 的存量模板零迁移、不补字段、不改渲染输出；含嵌套结构的 pt→mm 迁移递归处理几何单位，不误换算字号、线宽、旋转角度。

## 10. 契约、诊断与 MCP

- `kinds.ts` 与 `elementTypeSchema` 加入 `layoutContainer`、`loopContainer`、`recordList` 及各自必填选项说明；与 core 类型保持双向漂移闸门。
- `schema/element.ts`：`tableCellSchema` 显式声明 `children`；`STRUCTURED_OVERRIDES` 覆盖 `children`、`itemTemplate`、`cellTemplate` 的递归校验，子元素使用宿主白名单 enum；`recordList.rows` 校验为行对象数组且 `cells` 为数组。
- `validate.ts` 至少检查：
  - 子类型属于宿主白名单，深度不超过注册关系；`recordList` 只出现在页面/表格单元格/布局容器宿主。
  - 子元素 ID 非空且同父唯一；不同父可重复。
  - 位置/尺寸有限且满足元素契约；越界为 warning，不自动改写模板。
  - 容器模式不同时生效叶子内容字段；空容器合法；展开型行不合法。
  - 合并格规则：`merged:true` 占位格不得有内容或 `children`；主格可带 `children`；`fitCell` 只允许单元格宿主的 `loopContainer`/`recordList`。
  - 非对应类型携带专属字段报错；`recordList` 缺 `cellTemplate`/类型错、`rows` 类型错、`rowHeight<=0`、`rowGap/padding/columnGap<0`、`fixed` 缺 `cellWidth` 或 `cellWidth<=0` 报错；`flow/fill` 携带 `cellWidth` 报错；`loopContainer` 缺 `dataSource`、`itemWidth<=0`、`wrap=true` 缺 `itemHeight` 或 `itemHeight<=0`、`itemGapX/itemGapY<0` 报错；`wrap=false` 不读取 `itemHeight/itemGapY`。
  - 嵌套 `autoHeight`/`shrink` warning；`cellFit.missingColumnWidths`、`recordList.rowsOverflow` 等几何风险 warning；诊断路径支持 `recordList.cellTemplate[id]` 与 `tableRows[r].cells[c].children[id].cellTemplate[x]`。
- 诊断使用模板位置加 JSON 字段路径，不依赖设计器 DOM，可在 Node、MCP、CI 中运行；递归体检三区、表格所有行与单元格、`children`、`itemTemplate`、`cellTemplate`，忽略运行时字段。
- MCP 逐元素工具只接收顶层元素 ID；完整模板工具接受合法容器树并按契约校验候选全文。`updateElement` 等通用写入口禁止整块覆盖结构集合字段（`tableRows`、`children`、`itemTemplate`、`cellTemplate`），来自共享结构字段元数据；批量补丁任一非法则整批失败。
- `moveElement` 只移动顶层元素；传入只存在于嵌套树的 ID 时返回「不可由逐元素工具寻址」；屏蔽元素审计递归到子元素，普通元素收集只收顶层。
- `print_element_kinds` 更新三类容器说明与白名单、最大层级、`fitCell` 与合并格约束。

## 11. 注册、分层与国际化

- core 注册三个 kind，声明 `label`、`icon`、`requiredOptionKeys`、`optionMeta`、`capabilities`、`defaultOptions`、`binding`、`render`；放置能力覆盖 `page` / `cell` / `layoutChild` / `itemTemplate` / `cellTemplate` 及接受子类型集合。
- `recordList` 纯函数导出：`computeRecordListLayout` / `layoutRecordListRows`（输入行尺寸与选项，输出每行每格位置/宽高、容量与诊断）与共享预览/内容盒辅助函数；不导入 DOM 或 Vue。
- plugin-kit 用 `defineElementUI` 注册设计态 UI；嵌套上下文只暴露渲染与当前作用域，不泄漏 `DesignerStore`、DOM 查询或 canvas 路径实现。
- canvas 交互壳层只处理通用路径、作用域、事件与布局结果，不写 `type === 'recordList'` 业务分支；素材台按「core kind + UI」双注册表出卡；复用 core 内容盒/布局/绑定函数，不得另写简化求值器。
- 依赖方向保持 `core → plugin-kit → canvas → 宿主`；render / client 只依赖 core；跨包引用走 `exports` 子路径。
- 文案走 `core/i18n` 与 UI 现有 `LOCALES`（三容器属性台、诊断、素材卡标签），禁止硬编码中英文；样式/图标只改 `packages/core/src/styles` 或图标真源并运行派生脚本。
- 依赖既有 `checkboxLabel`/`text` `autoWidth` 能力（见 2026-12-12 设计）；`recordList.flow` 消费绑定后宽度，两处共用 `text-width.ts` 与 `auto-width.ts`，不复制文字宽度估算。

## 12. 方案取舍

| 方案 | 放弃原因 |
| --- | --- |
| 合并为单一多态 `container` | 三种布局语义、数据上下文与契约差异大，属性台和渲染分支退化为隐式状态机 |
| 删除 `loopContainer` 只留 `recordList` | 存量模板与契约测试依赖；固定等宽项、换行、容量裁切是独立且稳定的打印布局能力 |
| 删除 `layoutContainer` | 静态异构排版只能退回绝对定位或表格模拟，编辑体验明显变差 |
| 每行/每格独立模板 | 模板数量与切换规则不可控，削弱数据循环价值 |
| `recordList` 只支持等分/固定列宽 | 动物类别 PDF 是内容自适应紧凑流式排列，等分会明显拉伸行；新增 `flow` 模式最小且直接命中核心需求 |
| 合并/拆分涉及容器格一律拒绝 | 不满足「合并单元格也可以使用」；改为至多一个容器子树可无损合并、拆分保留在主格 |
| `loopContainer` 支持 autoHeight | 数据驱动改写元素高度会破坏测量趟/最终趟与分页确定性；固定外框 + 裁切更符合打印模板 |
| 4 个独立元素手摆动物类别 | 配置重复、无法按行数据循环；由 `recordList` 一份模板完成 |

## 13. 验收

- core 单测：
  - `layout-container.test.ts`：行/列、换行、间距、缺失尺寸与服务端/画布复用。
  - `loop-container.test.ts`：`wrap=false` 单行/`wrap=true` 二维容量、`itemHeight` 必填、显式 `dataSource`、项上下文、诊断、`autoHeight` 移除兼容。
  - `record-list.test.ts`：3/5/5/4 行 `flow` 内容宽（含 `checkboxLabel.autoWidth` 绑定后宽度）、`fill` 等分、`fixed` 格宽；行高/行距/容量、空占位、`item`/`row`/索引上下文、静态 `rows` 与 `dataSource`、独立克隆、溢出诊断与 HTML 嵌套渲染。
  - 合并单元格：`resolveTableCellContentBox` 跨列/跨行/缺列宽回退；`fitCell` 投影；合并只有一个容器时迁移平移、两个容器拒绝；拆分保留主格子树；合并占位格禁止 `children`；跨页整块分页。
- 规则与路径：`container-rules.test.ts` 三容器宿主白名单与深度；`element-path.test.ts`、canvas store 的 `cellTemplate` 路径、`recordCell` 拖入、复制/迁移/屏蔽审计保留子树。
- 契约与 MCP：`recordList` 全字段与 `rows` 校验、`cellTemplate` 结构保护、`fitCell` 宿主限制、非法合并结构拒绝、多容器合并拒绝、结构字段禁止通过 `updateElement` 覆盖。
- 设计器：素材台过滤与三容器出卡、属性台字段、`flow/fill/fixed` 切换、`recordList` 样例预览与唯一模板实例可编辑、合并/拆分按钮启用与失败提示、复制重映射、撤销重做、失败不写历史。
- 动物类别专项：使用 §7 的 `recordList` 模板（含合并单元格 `fitCell:true` 变体）渲染，断言 16 个标签齐全、四行格数 3/5/5/4、行内紧凑步距与行距符合 §7 预期、无溢出诊断；与 PDF 文本及相对版式对齐；确认不存在 16 个手摆子元素。
- 命令：`npm test -w @worm-print-platform/core`、`npm test -w @worm-print-platform/contract`、`npm test -w @worm-print-platform/canvas`、`npm run test -w @worm-print-platform/render`、`npm run build`。
- 强制回归：改动容器/单元格子元素规则、路径与表格合并/拆分后运行 `npm run test:table-compat` 并全绿；涉及分页行为运行 `npm run test:pagination` 与 core 全量；涉及 PDF/OFD 导出运行 `npm run export:lab`。
- 手工验收：重启 Vue3 demo，验证三类容器在页面/表格单元格/合并单元格/布局容器中的可用性；用动物类别 4 行（3/5/5/4）核对列宽、固定行高、空占位、模板编辑、合并/拆分后 `fitCell` 适配，以及预览、render PDF 与 client 结果一致。

## 14. 明确不做与开放项

- 不开放任意递归容器结构；循环项模板与行列表单元格模板只允许叶子元素。
- 不提供按数据自动调节字号、折行或缩放容器；文本过长由模板盒裁切并诊断，作者显式调整尺寸或数据。
- 不提供逐格不同模板；`recordList` 只编辑一份 `cellTemplate`。
- `recordList` 的 `flow` 模式按单元格模板整体测量宽度（多子元素时取最右边界），不提供单格独立宽度覆盖；需要每格不同宽度布局时用 `cellTemplate` 内部元素尺寸或拆分多行。
- 暂不合并 `loopContainer` 与 `recordList` 为带模式的单一数据容器；后续如合并另行设计迁移与契约兼容。
- 容器跨越页面分页、内部自动续排仍不在本期；含子元素的跨行合并格按整块行组不拆分处理。
