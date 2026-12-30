# 布局容器嵌套表格与共享分页能力设计

日期：2026-12-24
状态：需求与方案已确认（含 Codex 独立评审收敛意见），待实施
范围：`packages/core`（容器规则、绑定、测量、分页、渲染）、`packages/contract`、`packages/canvas`、`marketplace/plugins/export-xlsx`（递归文本提取）、`clients/client` 回归
关联：`docs/superpowers/history/2026-12-17-div-cell-unified-layout/2026-12-17-div-cell-unified-layout-design.md`、`docs/superpowers/history/2026-12-07-table-tail-first-page-split/2026-12-07-table-tail-first-page-split-solution.md`、`docs/superpowers/history/2026-12-12-table-grid-cell/2026-12-12-table-grid-cell-design.md`、`docs/print-template-requirements/处方/chuf.md`
本轮产物：仅本设计文档，未改动任何业务代码。

决策记录（均已由需求方确认，并经 Codex 只读评审逐条收敛，不再作为待定项）：

| 决策项 | 结论 |
| --- | --- |
| 嵌套位置 | `table` 仅允许作为布局容器（`div`）的直接子级；祖先链含 `table` 或位于页眉/页脚区域时拒绝；`cell` 与表格单元格继续禁止放 `table`。 |
| 循环方式 | 沿用布局容器现有 `dataSource` 数组循环（每项一个逻辑项），不为表格新增表级循环。 |
| 嵌套表格分页 | 只有**页面顶层且 `paginationMode='dynamic'`** 的 `div` 的直接子级 `table` 参与跨页切片并保留完整表格分页特性；容器高度由内容撑开。网格表格按既有网格规范分页，`tablePagination.enabled` 对网格块不生效。 |
| 原子例外 | 固定模式容器、非页面顶层动态容器（含 `div → div → table`）中的表格，以及普通非网格表格 `tablePagination.enabled === false` 时，整表单页渲染；跨页配置给 warning。 |
| 能力抽象 | 采用「共享可切页块内核 + 类型适配器」；表格存储结构与顶层既有 HTML/分页结果不变，`div` / 动态 `flowList` 接入同一内核；内核支持容器行流内嵌套可切片子块与行片段渲染计划。 |
| 容器尾随 | 布局容器与表格使用同一套尾随规则：首页整段下推、续页贴合末片实底、放不下回退移动末尾行组；延续现有表格的跨锚点扫描与最近锚点归属分层语义。 |
| 表格宽度与溢出 | 唯一宽度函数 `resolveTableWidthMm`（有列宽取列宽和，否则回退 `options.width`），不在容器内缩放；对齐沿用容器 `textAlign` / `verticalAlign`；固定容器按自身 `overflow` 裁剪，动态容器保持现有 `overflow:visible`，诊断文案区分两种结果。 |
| 超高/超高表 | 分页场景单行/行组超页按超高行兜底（强制落位、`overflow`、warning、裁剪）；固定容器内原子表格高于容器内容区按固定框裁剪并给 warning；动态容器内原子表格超页按超高视觉行兜底。 |
| 运行期实例与行片段 | 绑定阶段生成运行期块注册表与稳定 `blockKey`（模板路径 + 原始循环项索引）；容器切片以 `rowFragments` 为一等描述，首片保留整行项、续片仅含继续跨页的表格项并沿用原行号/列位/冻结对齐偏移。 |
| 诊断模型 | 运行时新增结构化 `PageLayout.diagnostics`（字符串 `warnings` 兼容派生）；契约 `OptionIssue` 增加可选 `code` 并保留消息 `[code]` 前缀；致命分页错误沿用顶层抛错口径。 |
| 设计器 | 完整编辑：可拖入容器、真实表格渲染、选中、属性台全量编辑、单元格交互与选区、嵌套作用域操作、循环与分页预览；循环预览只有活动实例展示选区，编辑写回模板路径。 |

## 1. 背景、目标与非目标

### 1.1 现状事实（master 只读核对）

| 位置 | 事实 |
| --- | --- |
| `packages/core/src/designer/container-rules.ts` | `DIV_CHILD_TYPES = ['cell','div']`（L8）；`CELL_CHILD_TYPES` 仅叶子；`TABLE_CELL_CHILD_TYPES = 叶子 + div + cell`；`MAX_DIV_DEPTH = 2`、`MAX_TABLE_CELL_DIV_DEPTH = 2`、`MAX_CELL_DEPTH = 1`、`MAX_SCHEMA_DEPTH = 4`。 |
| `packages/core/src/render/html-container.ts` | `bindDivElement`（L433）按 `options.dataSource` 解析数组，每个元素经 `buildLoopItemContext` 绑成 1 个逻辑项，`children` 整体为项模板；`renderDivItemElement`（L594）只特判 `div` / `cell`，其余走 `renderNestedElement`；动态容器按视觉行切片（`layoutDivItems`），每片重复边框/内边距/背景。 |
| `packages/core/src/render/html-generator.ts` | `renderNestedElement`（L990）对 `table` 直接返回空串（L992）；`renderTableSlice`（L1496）只服务顶层表格切片，含重复表头、小计、表脚、汇总；动态容器完整渲染与切片均固定输出 `overflow:visible`（L902、L1159）；表格宽度只按 `tableColWidths` 之和输出（L1472–1474），缺列宽时未回退 `options.width`。 |
| `packages/core/src/render/pagination-engine.ts` | 可切片锚点为 `table` 与动态 `flowList` / `div`（L52–67）；切片实现分两套：`paginateTable`（L1139–1497）与 `paginateFlowList`（L1501–1648）。公共尾随辅助中 `anchorTailIds`/`tailTopFor`/`dropTailBelow` 在下一可切片锚点处截断，`planSuffixShift` 则扫描锚点后全部同列元素；动态容器只做 `anchorLanding` 与末片移最后一行的回退，没有首页下推、也不登记末片实底。grid 分支位于 `tablePagination.enabled === false` 判断之前（L1227–1291 vs L1312）。 |
| `docs/superpowers/history/2026-12-12-table-grid-cell/2026-12-12-table-grid-cell-design.md` | L213 明确 `tablePagination.enabled` 对网格块不生效（网格始终按网格规范分页）；本设计沿用该官方口径。 |
| `packages/core/src/print/measure.ts` | 表格行高写入 `measuredRowHeights`，动态 `flowList` / 顶层动态 `div` 行高写入 `measuredFlowRowHeights`，两条通道分离；`repeatHeaderHeight` 单独字段；仅按顶层元素 ID 建索引。 |
| `packages/core/src/browser/dom-executor.ts` | `readMeasurements`（L75）对 `[data-measure-id]` 下第一个 `table.print-table` 采集行高；否则采集归属当前锚点的 `.print-flow-row[data-flow-row-index]`。容器内出现嵌套表格后会被误判为表格通道。 |
| `packages/core/src/render/text-fit.ts` / `packages/core/src/print/apply-text-fit.ts` | `cellFitKey` 仅由元素 ID、行类别、行列索引组成（L97）；回写只按顶层 `template.elements`/页眉页脚索引查找（L29），无法区分同一模板下多个循环实例。 |
| `packages/contract/src/schema/element.ts` / `validate.ts` | `MAX_NESTED_DEPTH = 4`（L148），按 `tableCell → div(1) → div(2) → cell(3) → leaf(4)` 精确覆盖；`validateContainerSemantics`（L295）按宿主白名单报 `div.invalid-child`；`nestedHost`/`getAncestorContainerTypes` 当前不看祖先 `table` 与区域继承。 |
| `packages/core/src/render/data-source.ts` | `buildLoopItemContext`（L154）仅对非对象项或表达式数据源写入 `$item`；普通对象循环不提供 `$item`。 |

### 1.2 目标

1. 布局容器可直接嵌套表格，并沿用现有 `dataSource` 数组循环形成「外层对象 → 容器项 → 容器项内表格 → 表格明细行」两层数据循环。
2. 页面顶层动态容器内嵌套表格完整保留表格现有分页特性（行组不可拆、重复表头、表脚、小计、汇总、网格分页、普通表格关闭分页），容器高度随内容增长。
3. 布局容器具备与表格一致的动态高度与尾随行为；后续同列元素随容器实际底边移动与贴靠。
4. 在 `core/render` 抽出一套元素类型无关的可切页块能力，表格与动态容器共用一个分页/尾随内核，各自只保留适配器；顶层表格既有 HTML 与分页结果逐字不变，渲染助手泛化为接收运行期块上下文并新增嵌套原子/切片渲染分支。
5. 设计器提供与顶层表格一致的嵌套表格编辑体验；契约、测量、渲染、设计器四层同步。

### 1.3 非目标

- 不引入表级循环（表格自身按数组重复为多个表实例）；不改变表格 `_renderRows` / `_subtotalTemplates` / `_footerRows` / `_summaryRows` / `_gridBlank` 的存储形态。
- 不放开 `cell` 与表格单元格嵌套 `table`；不放宽 `div` 深度 2、`cell` 不嵌 `cell` 等既有规则；不允许 `table → 表格单元格 children → div → table` 或页眉/页脚内经 `div` 间接放表。
- 不对深层 `div → div → table` 或固定容器内表格递归分页；不实现嵌套表格在容器内的透明缩放；不实现容器循环项内多子元素的自动纵向堆叠。
- 不改变顶层表格/容器既有输出语义：包括动态容器 `overflow:visible`、网格表格分页规则、`planSuffixShift` 跨锚点扫描、普通对象循环的表达式上下文（不新增 `$item`）。
- 本轮只落盘设计，不提交代码。

## 2. 术语

| 术语 | 含义 |
| --- | --- |
| 可切页块 | 可跨页的行流容器：表格、页面顶层动态 `div`、动态 `flowList`；向共享内核提供行、行组、外框与修饰描述。 |
| 行组 | 不可拆的连续行区间：表格 rowspan 覆盖组、容器视觉行、超高单行。 |
| 行片段 | 容器切片渲染的一等对象：原视觉行索引、本片段包含的项子集、每项原几何（left/placedWidth/span）与冻结的水平对齐偏移。 |
| 外框开销 | 每片必须重复的纵向开销：容器边框/内边距/外边距；表格自身外边距等。 |
| 表格修饰 | 重复表头段高度、重复表脚高度、每页小计高度、末页汇总高度、非重复末片表脚，以及网格每页行数与空位补齐。 |
| 锚点实底 | 可切页块最后一片在页内的实际底边（`anchorRenderedBottom`），供续页尾元素贴靠。 |
| 尾随元素 | 设计上位于锚点下方、横向与锚点相交、可完整落入内容区的后续普通元素/编组；续页归属/回退归属上方最近锚点，首页下推沿用现有跨锚点扫描口径。 |
| 运行期块注册表 / `blockKey` | 绑定阶段生成的运行期实例索引：`blockKey` = 模板元素路径 + **原始数据项索引**（非过滤后序号）及必要的模板实例下标，不写回模板；贯穿 DOM 标识、测量、`textFit`、分页与渲染。 |
| 原子模式 | 嵌套表格整表一次渲染、不跨页；用于固定容器、非页面顶层动态容器内表格、普通非网格表格 `tablePagination.enabled === false`。 |
| 活动预览实例键 | 画布循环预览运行态中标识当前活动实例的键，只用于选择/命中/选区显示，不写回模板。 |

## 3. 嵌套结构与数据模型

### 3.1 允许位置、祖先与区域边界

- `DIV_CHILD_TYPES` 调整为 `['cell', 'div', 'table']`；`CELL_CHILD_TYPES`、`TABLE_CELL_CHILD_TYPES` 不变。
- 嵌套合法性由**单一谓词**判定（扩展 `containerChildRejection`/`canPlaceContainerChild`，contract 校验与 canvas 拖入、作用域素材过滤共用同一实现）：
  - `table` 的直接父级必须是 `div`；
  - 祖先链（含经由表格单元格 children 的链）不得包含 `table`，即禁止 `table → 表格单元格 children → div → table` 以及表格祖先下任意层嵌套 `table`；
  - 页眉/页脚区域（含静态 `div` 间接包装）不得出现 `table`，沿用 `zoneAllowed` 的继承语义；
  - `cell` 与表格单元格子级继续禁止 `table`。
- 只有**页面顶层且 `paginationMode='dynamic'`** 的 `div` 的直接子级 `table` 参与跨页切片（见 §4）。非页面顶层的 `div` 即使配置了 `paginationMode='dynamic'`，其中的表格也按原子处理并给诊断；`div → div → table` 同样按原子处理。
- 深度证明：在以上规则下枚举所有合法路径（含 `table → 单元格 children → div → div → cell → leaf`、`div → table → 单元格 children → div → cell → leaf`、`div → div → table → 单元格 children → cell → leaf` 等）证明最大元素递归深度仍为 4，`MAX_NESTED_DEPTH = 4` 不变；契约补完整路径矩阵用例，不靠单个样例路径。
- 容器祖先计数沿用现有规则（链上 `div` 总数 ≤ 2、`cell` 总数 ≤ 1）；嵌套表格不改变 `div` 深度上限。

### 3.2 数据绑定、表达式上下文与运行期实例

- 容器 `options.dataSource` 沿用既有语义：数组每项生成一个逻辑项，`children` 整体作为项模板绑定；元素字段直接展开、原路径别名保留。表达式上下文严格沿用 `buildLoopItemContext` 现有语义（`$item` 仅对非对象项或表达式数据源写入，普通对象循环不提供；本次不扩展表达式上下文）。
- 项模板中的 `table` 在**该项上下文**中绑定：`table.options.dataSource` 按相对路径解析为该项的明细数组；`bindTableData` 继续在原位置执行，产出该实例独立的运行期字段（`_renderRows`、`_repeatHeaderStart/Count`、`_subtotalTemplates`、`_footerRows`、`_repeatFooter`、`_summaryRows`、`_gridBlank`、`_dataRowCtx`、`_dataStartIdx`）。
- 表达式取值：外层对象字段可用于表格的表头/静态行/表脚/小计/汇总表达式；data 行上下文合并外层对象与明细行（明细行字段与明细路径别名都可用）。
- 绑定阶段生成**运行期块注册表**，作为绑定产物的一部分：
  - 每个循环项中的表格实例写入独立稳定 `blockKey`：模板元素路径 + 原始数据项索引（`bindDivElement` 遍历原始数组的 `index`，不使用过滤后逻辑序号）+ 必要的模板子项下标；不写回模板 JSON；
  - `blockKey` 的序列化必须与 `cellFitKey`/`parseCellFitKey` 的 `#` 分隔规则无歧义（实现时选择不可冲突的编码或明确转义，不允许解析歧义）；
  - 同一绑定产物内块键唯一且测量趟/最终趟稳定，供测量、`textFit`、分页、渲染与诊断共用。
- 空数组：容器项不产生；容器未声明数据源时按静态 children 处理；数据源未命中/非数组沿用既有诊断。
- 循环项多子项沿用现有容器「同一逻辑项整体」语义：不自动纵向堆叠；含表格的项模板推荐单个 `table`。

### 3.3 嵌套表格的分页归属、宽度与溢出

- 复用表格现有全部业务配置字段，不新增模板字段；是否跨页由「表格所在 `div` 是否为页面顶层动态容器 + 表格自身分页规则」决定。
- **参与跨页**：`table` 直接位于页面顶层 `paginationMode='dynamic'` 的 `div` 下，且：
  - 普通（非网格）表格：`tablePagination.enabled !== false`；
  - 网格表格：沿用既有网格规范（`docs/superpowers/history/2026-12-12-table-grid-cell/2026-12-12-table-grid-cell-design.md:213`）：`tablePagination.enabled` 对网格块不生效，网格始终按自身配置分页（固定/动态网格按 `tableGridMode`、模板网格行数或 `tableGridRowsPerPage` 决定每页行数）。
- **原子模式**：固定容器、非页面顶层动态容器（含 `div → div → table`）中的表格；以及普通（非网格）表格 `tablePagination.enabled === false`。原子场景下若显式配置了表头/表脚 `repeatOnPage`、`tableGridRowsPerPage` 等跨页专属项，contract 给 warning（`nested-table.pagination-ignored`），不阻断；非页面顶层动态容器中的表格除上述条件外另给对应诊断。
- **宽度**：唯一宽度函数 `resolveTableWidthMm(el)`：有有效 `tableColWidths` 取列宽之和，缺失（空数组或无有效值）时回退 `options.width`；绑定、渲染、分页与契约共用，不得各处各自回退。嵌套表格保持自身宽度，不在容器内拉伸或按比例缩放；容器整体对齐（`textAlign` / `verticalAlign`）沿用现有内容对齐语义。
- **溢出**：固定容器按自身 `overflow`（缺省 `hidden`）裁剪；动态容器保持现有 `overflow:visible` 渲染行为（完整渲染与切片均可见溢出）。诊断文案区分「固定容器内将被裁剪」与「动态容器内溢出边框显示、可能被纸面裁剪」。
- 表格的 `left/top` 在容器项内不参与页面绝对定位；嵌套项坐标原点由容器项内容区决定。

## 4. 分页与尾随行为规范

### 4.1 页面顶层动态容器与嵌套表格双层分页

- 页面顶层动态容器（`paginationMode='dynamic'`）是页面级可切页块锚点；其直接子级且满足 §3.3 分页规则的嵌套表格是容器行流中的**可切页子块**。非页面顶层动态容器内的表格按原子渲染。
- 页面预算 = 内容区可用高度 − 安全余量 − 底部重复保留区；每片扣减容器外框（内边距、边框、外边距）与本片内容高度。
- 页剩余空间不足时，优先在嵌套表格内部按表格行组规则切片：本片按剩余空间放尽可能多的表格行组；续页先占用容器外框，再输出表格续片。
- 续页表格片段完整沿用表格规则：重复表头段（`_repeatHeaderStart/_repeatHeaderCount` 与测量 `repeatHeaderHeight`）、重复表脚（`_repeatFooter`）或仅末片表脚、每片小计（按本片实际 data 行重算 `_subtotalTemplates`）、末页汇总（`_summaryRows`）、网格每页行数与空位补齐（`_gridBlank`，按片重算）。
- 表格最后一片结束后，容器内当前行之后的内容与后续项继续排布（必要时再次换页）；下一张嵌套表格从当时页光标开始，不强制另起一页。
- **行片段渲染协议**：表格切片所在容器视觉行以行片段为一等对象：
  - 首片包含该原视觉行的全部项与首片表格；续片仅包含继续跨页的表格项，通过 `blockKey` 与嵌套表格片段描述一一关联；
  - 续片沿用原视觉行索引、原列位（item left / placedWidth / span）与**冻结的水平对齐偏移**；对齐偏移按完整容器布局内容包围盒一次结算并冻结，不按裁剪后的行子集重算，避免居中/右对齐漂移；
  - 同一视觉行的其他子项仅在首片渲染，不随表格续片重复；
  - 同一视觉行包含多个可切片嵌套表格时，契约给 warning（`nested-table.multi-split-row`）并按「仅首个跨页、其余原子」降级，避免并排表格交错切片语义不清；
  - 不含任何可切片子块的容器继续走既有 `startRow/endRow` 路径，输出不变。
- 行组/列宽/单元格样式/合并、行级动态规则、页码表达式沿用表格现有绑定与渲染口径；嵌套表格片段渲染时同样按当前页页码重算引用页码的单元格。

### 4.2 原子模式

- 固定模式容器（一页一框）、非页面顶层动态容器（含 `div → div → table`）中的嵌套表格、以及普通非网格表格 `tablePagination.enabled === false` 的嵌套表格，整表渲染一次，不拆分；表格内所有行（表头、数据、小计、表脚、汇总、网格）按单页语义渲染一次（小计/汇总按全部明细计算一次）。
- 动态容器内原子表格所在视觉行按整行高度参与容器分页；该行放不进当前页时整行移到下一页。
- 原子模式下跨页专属配置不生效；按 §3.3 仅对显式配置给 warning（网格块仍按网格规范分页，不因 `tablePagination.enabled=false` 被原子化）。

### 4.3 容器动态高度与尾随一致性

- 布局容器高度由内容撑开：`paginationMode='dynamic'` 时 `options.height` 仅作设计画布初始高度，不写入落纸固定高度。
- 容器与表格共用同一套尾随算法，且保留现有表格的两层语义：
  1. **续页归属与回退**：`anchorTailIds` / `tailTopFor` / `dropTailBelow` 只把设计上位于锚点下方、横向相交、可完整落入内容区的元素/编组归属**上方最近的锚点**；遇到下一个可切片锚点即结束当前段。
  2. **首页生长下推**：`planSuffixShift` 保持现有表格行为——扫描锚点之后**所有**横向相交的后续元素（可跨过后续锚点），统一按增量下推并保持设计间隙；整页仍放得下才生效，否则回退「末尾行组移到新页」。共享内核直接复用同一实现，表格输出零回归。
  3. **续页贴实底**：尾随元素按 `设计 top + (锚点末片实底 − 锚点设计底边)` 落位，贴合容器最后一片真实底边；横向不相交元素仍保持设计坐标。
  4. **跨页末片变短**：容器末片变短时同样贴实底；末尾行组放不下且移动后仍压住尾元素时保留原布局并走溢出/告警口径。
  5. **多锚点同页**：仍按 `anchorLanding` 让位；容器与嵌套表格共同占用的列预算按容器整体锚点记账，不重复扣嵌套表格高度。
- 容器最后一片实底包含容器内边距/边框与嵌套表格末片（含末片表脚/汇总）高度；容器每片重绘边框、背景、内边距与内容对齐偏移（与现有动态容器切片一致）。

### 4.4 超高行/行组与固定容器超高表

- **分页场景**：嵌套表格某个行组（含 rowspan 不可拆组）在扣除容器每页外框后仍高于一页可用高度时，放到空页/新页强制落位（当前页为空时不制造空白页），所在页标 `overflow`，按纸面内容区裁剪；输出 warning（含表格 ID、块键、行索引/行组区间、实测行高、本页可用高度）。
- **动态容器内原子表格超高**：整表作为视觉行换页；仍高于一页可用高度时沿用现有动态容器超高视觉行兜底（空页强制落位、页面 `overflow`、warning、纸面裁剪）。
- **固定容器内原子表格超高**：固定容器保持自身设计高度与现有 `overflow` 行为；表格实测高度高于容器内容区时按容器裁剪，并输出运行时结构化高度溢出 warning（含表格 ID、块键、实测高、容器内容高），不把容器撑开，不按数据高度做契约静态报错。
- 以上均不抛错阻断出纸；上层拼版/导出可据 `overflow` 与结构化诊断决策。

## 5. 共享分页能力抽象（方案一）

### 5.1 分层与模块

- 新增 `packages/core/src/render/paged-block.ts`（名称实施时可微调）：只放类型契约与框架无关纯函数，不依赖 DOM。
- `pagination-engine.ts` 保留页面级编排（纸张/边距/页眉页脚/重复元素/固定元素/多锚点/占用记账/页产物），切片与尾随下沉到共享内核；现有 `paginateTable` 与 `paginateFlowList` 改造成薄适配器调用内核。
- 渲染器保持分元素类型：`html-generator.ts` / `html-container.ts` 提供表格切片与容器切片渲染适配；顶层表格既有 HTML 与分页结果逐字不变，嵌套分支为新增渲染路径。

### 5.2 可切页块契约（概念字段）

共享内核只消费以下描述，不读元素类型分支：

- 标识与几何：块键（嵌套场景为 `blockKey`）、元素 ID、横向占用区间、设计底部、底部外边距、页内落位偏好。
- 行流：行数、每行配置/最小高度与实测高度解析规则、不可拆行组区间、行距/间隙规则。
- 每片外框：每片必扣的纵向开销（容器内边距/边框/外边距；表格外边距）。
- 可切页修饰（均向后兼容为可选/0）：重复表头高度、重复表脚高度、每片小计高度、末片汇总高度、非重复末片表脚高度、网格每页行数上限与补齐策略、分页开关（普通表格关闭 = 整块原子；网格按网格规范）。
- 嵌套子块：容器行流中的可切片嵌套表格描述（块键、所在行/列位、自身行流与修饰）。
- 诊断出口：超高行、宽度溢出、固定容器裁剪、安全余量缩片、重复头/脚超页、网格容量等统一以结构化诊断项返回；文案键与参数由适配器/内核按 i18n 生成。

### 5.3 内核职责

- 页预算、安全余量、底部重复保留区与锚点落位（`anchorLanding`）统一处理。
- 行组切片、每片外框与修饰高度预留、每片/末片尾行注入、网格补齐策略。
- 首页锚点生长后的整段后缀下推（`planSuffixShift`，沿用跨锚点扫描）、续页锚点实底记录与尾元素贴实底、放不下回退（`dropTailBelow` / 末尾行组移到新页）。
- 占用记账（`occupy`）、流式前沿（`recordFlowUnit` / `flowFrontier`）、`overflow` 标记、诊断与 `PageSection` 基础结构产出。
- 嵌套子块递归：容器内核遇到可切页子块时，将当前页剩余预算交给子块适配器；子块返回本片片段与剩余部分，由容器适配器组合为容器切片描述符与行片段渲染计划；子块完成后容器继续后续行/项。

### 5.4 适配器职责

- **表格适配器**：从现有 `_renderRows` 与运行期字段读取行高、行组（rowspan 覆盖）、重复表头段、小计/表脚/汇总、网格容量与分页规则；产出 `table-slice` 兼容的切片计划或嵌套片段计划；调用现有渲染助手生成表格 HTML。顶层输出逐字不变。
- **容器适配器**（`div` 与动态 `flowList` 共用）：读取 `_divRows` / `_flowRows` 视觉行与间距、容器外框、对齐偏移；把行内可切页子块委托给嵌套表格适配器；产出 `flow-list-slice` 兼容的容器切片计划（含行片段与嵌套表格片段描述）；调用容器渲染助手。
- 适配器不得各自实现尾随或切页预算算法；类型专属规则（表格重复头脚/网格、容器列位排布）保留在适配器内。

### 5.5 切片描述符与行片段渲染计划

- 顶层表格继续产出 `table-slice`；不含可切片子块的容器继续产出原 `flow-list-slice`（`startFlowRow/endFlowRow` 语义与输出不变）。
- 含可切片嵌套表格的容器产出扩展 `flow-list-slice`：新增 `rowFragments` 一等字段。每个行片段描述：
  - 原视觉行索引与行内纵向偏移/行距归属（首片承担原行 offset 与行后 `gapY`，续片不重复）；
  - 本片段包含的项子集：首片为原整行项集合；续片仅含继续跨页的嵌套表格项，携带原 item left / placedWidth / span；
  - 冻结的水平对齐偏移（按完整容器布局内容包围盒一次结算并冻结）；
  - 嵌套表格片段引用：通过 `blockKey` 关联到表格切片描述（起始/结束行、是否重复表头、是否含小计/表脚/汇总）。
- `renderDivBodyHtml` 新增行片段渲染入口（接收片段计划），既有 `startRow/endRow` 入口保留给旧路径；布局几何由冻结快照提供，不得在续片按裁剪后项子集重算内容宽或对齐偏移。
- `renderTableSlice` 的切片渲染逻辑抽为可复用助手（输入表格元素、行区间、重复头标志、小计/表脚/汇总标志、运行期块上下文与页码上下文），顶层切片与容器内嵌套表格片段共用同一份 HTML 生成逻辑。
- 嵌套表格原子模式走嵌套元素渲染新增的 `table` 分支：渲染完整表格（含所有行与修饰），不输出顶层测量/元素标识。
- `PageSection` 类型扩展保持向后兼容，现有顶层切片字段语义不变。

### 5.6 不变量

- 顶层普通表格、动态 `div`、`flowList` 的既有分页结果与出纸输出不得出现非预期变化；新增行为仅来自嵌套场景及容器补齐尾随的边界。
- 任意同构端（浏览器 / `services/render` / `client`）使用同一份 `core` 分页与测量口径，不出现单端私有补丁。
- 模板数据仍只用 `mm` 几何、`pt` 字号/边框；设计器量测值经 `unit-system.ts` 换算后才写回。

## 6. 测量、`textFit` 与运行期块键协议

- 绑定阶段产出运行期块注册表（`blockKey` 见 §3.2），作为测量、`textFit` 回写、分页和最终渲染的共同索引；`blockKey` 使用原始循环项索引，保证同一模板多实例稳定唯一。
- DOM 标识作用域明确区分：
  - `data-measure-id`：仅用于顶层锚点（表格或动态容器）的测量归属，嵌套元素不得输出与顶层冲突的该属性；
  - `data-element-id`：仅用于顶层元素预览矩形回读（现有最小层节点规则），嵌套表格内部不输出顶层标识；
  - `data-block-key` / 块内行索引：嵌套表格块与行的唯一归属标识，供设计器/测量脚本定位；嵌套表格单元格仍需输出 `data-fit` / `data-fit-key`（仅抑制顶层 measure/element 标识，不抑制 `textFit`）。
- DOM 执行器按锚点归属与块键采集，不再以「存在 `table.print-table` 后代」判断锚点类型：
  - 顶层表格：采集其自身 `tbody > tr[data-row-index]` 行高与重复表头高度，通道保持现有 `measuredRowHeights` / `repeatHeaderHeight`；
  - 顶层动态容器：采集归属当前 `[data-measure-id]` 的直属 `.print-flow-row[data-flow-row-index]` 高度，排除嵌套表格内部行；容器行高度自然包含其内表格（原子或整体）渲染高度；
  - 页面顶层动态容器内可切片嵌套表格：按 `blockKey` × 行索引采集每行高度与重复表头高度，写入该块的嵌套测量项（`MeasuredElement` 增加按 `blockKey` 索引的嵌套块测量映射）；缺行回退规则与表格/容器现状一致（表格设计行高/缺省 8mm；容器布局行高/估高）。
- `cellFitKey`/`parseCellFitKey` 扩展为支持带块前缀的键且保持顶层键格式兼容（顶层仍为 `元素id#行类别#行:列`；嵌套为可无歧义解析的块键前缀）；`applyTextFitSizes` 通过运行期块注册表定位对应绑定实例，而非只查顶层 `template.elements`；`renderCellContent`/切片渲染读取该实例回写的 `fittedFontSize`，确保两个循环项中的同一表格实例各自 shrink 不串值。
- 测量趟与最终趟输出相同的块键与行索引，保证键稳定；文本自适应（`textFit` shrink/autoHeight）在嵌套表格单元格内继续生效，回写只作用于对应运行期实例，不污染模板与其他实例。

## 7. 契约、诊断与校验

- `DIV_CHILD_TYPES` 更新同步影响 `getAllowedChildTypes` / `canPlaceContainerChild` / 画布拖入白名单 / 契约 `validateContainerSemantics`；合法性由 §3.1 单一谓词承担（含祖先 `table` 与页眉/页脚区域继承检查）。
- 契约静态宽度诊断使用 `resolveTableWidthMm` 与容器内容宽（扣除内边距/边框/列位等）同口径计算。
- 诊断模型统一：
  - **契约侧**：`OptionIssue` 增加可选 `code` 字段（结构化错误码），消息正文保留现有 `[code]` 前缀，兼容既有按消息匹配的消费方。
  - **运行时侧**：`PageLayout` 增加可选 `diagnostics` 结构化数组（判别联合，至少含 `code`、`level`、`elementId`、可选 `blockKey`/`rowRange`/`params`），现有 `warnings: string[]` 由同一批诊断生成保持兼容；`PreparedDocument` / `BrowserRenderResult` 聚合暴露结构化诊断；`DynamicDiagnostic` 与分页诊断的分工写入类型注释（动态规则求值错误 vs 分页诊断）。
  - **致命错误**：重复表头/重复表脚本身高于整页、grid 容量为 0 等沿用顶层表格现有抛错口径，错误信息带元素 ID（嵌套场景附块键/路径），不降级为 warning。
  - **非致命 warning**：超高行/行组、固定容器原子表格超高裁剪、宽度溢出、安全余量缩片、grid 容量受限、原子场景忽略跨页配置、同一视觉行多个可切片表格降级。
- 新增/调整诊断码（统一走 `packages/core/src/i18n`）：
  - `nested-table.pagination-ignored`（warning，contract + runtime）：原子场景（固定容器、非页面顶层动态容器内表格、普通非网格表格 `tablePagination.enabled=false`）显式配置了表头/表脚 `repeatOnPage`、`tableGridRowsPerPage` 等跨页专属项；网格块按网格规范分页，不触发该条。
  - `nested-table.indirect-split`（warning，contract + runtime）：表格位于非页面顶层 `div`（含 `div → div → table` 或非顶层 dynamic 配置）中，按原子渲染。
  - `nested-table.width-overflow`（warning，contract + runtime）：嵌套表格宽度大于容器内容宽；文案区分固定容器裁剪与动态容器可见溢出。
  - `nested-table.row-overflow`（warning，runtime）：超高行/行组，附表格 ID、块键、行区间、实测高度、可用页高。
  - `nested-table.container-overflow`（warning，runtime）：固定容器内原子表格实测高度大于容器内容高并被裁剪，附表格 ID、块键、表格实测高、容器内容高。
  - `nested-table.multi-split-row`（warning，contract）：同一容器视觉行含多个可切片嵌套表格，降级仅首个跨页、其余原子。
- 既有 `div.invalid-child`、`div.data-source-missing`、`div.data-source-invalid`、`div.dynamic-in-table-cell`、`div.dynamic-in-zone` 等诊断保持；嵌套表格路径使用现有 `formatElementPath` 可读路径。
- 诊断文案全部走 `packages/core/src/i18n`（三语），不得硬编码中英文。

## 8. 渲染协议

- 嵌套表格原子渲染：`renderNestedElement` 增加 `table` 分支，使用表格矩阵渲染助手输出完整表格；不写死高度、不输出顶层标识、不参与页面切片；宽度使用 `resolveTableWidthMm`。
- 嵌套表格切片渲染：复用抽出的表格切片渲染助手；容器切片 HTML（`.print-div-slice` 等）内部按 `rowFragments` 渲染对应行片段与嵌套表格片段；续片容器外框完整闭合（边框、背景、内边距、冻结的内容对齐偏移每片沿用）。
- 动态容器保持现有 `overflow:visible` 完整渲染与切片输出；固定容器沿用 `overflow` 配置（缺省 hidden）决定裁剪。`resolveTableWidthMm` 为唯一宽度来源。
- 页码/总页数表达式：嵌套表格片段按当前物理页传入 `pageVars`，含页码的单元格/小计/汇总按当前页重算（与顶层表格同口径）。
- 容器循环项渲染：沿用 `renderDivBodyHtml` 的行/项结构（有可切片子块时走行片段入口）；表格项在其项内容区按自身宽度渲染，不做列宽缩放；动态容器每片的 `data-flow-row-index` 仅标在直属视觉行上，嵌套表格行使用块键专用标识，避免测量串扰。
- 导出插件（`export-xlsx` 等）递归提取文本时需识别嵌套表格的表格行/单元格与循环项，避免丢数据；`contract` / `mcp` 遍历同源复用 `forEachNestedElement` 路径模型。

## 9. 设计器（canvas）行为

- 素材台与拖放：表格可从素材台拖入布局容器；落点按 §3.1 单一谓词校验并写为容器的 `children` 直接子项；`cell`、表格单元格、页眉/页脚区域、表格祖先链内拖入表格保持禁用并解释原因（复用 `containerChildRejection` 原因码与 i18n 文案）。
- 画布嵌套渲染：容器内表格按真实表格渲染（表头/数据/合并/边框/循环项按样例数据或循环预览展示）；支持循环预览切换数据项并展示多个容器项内的表格。
- 选择与路径：沿用 `ElementPath` 与嵌套选择；表格选中态、单元格选区（`tableSelection`）与嵌套路径绑定，图层树展示表格与其单元格层级；父容器选中不得错误高亮整表。
- 循环预览多实例：引入**活动预览实例键**（只存在于画布运行态，不写回模板）；选择、命中、单元格选区按该键区分显示态，只有活动实例展示选区高亮；点击其他预览实例切为活动实例；属性台/行内编辑始终写回模板路径。补双循环项下选区与写回的真实浏览器用例。
- 属性台：选中的嵌套表格显示与顶层表格一致的属性分组（表格设置、行列、单元格、绑定/数据源、动态规则）；单元格编辑与行列增删改写回对应嵌套路径并记录历史；容器属性台的循环数据源仍作用于外层数组。
- 单元格交互：双击单元格进入表达式/单元格编辑、拖选单元格、合并/拆分、行高列宽调整等与顶层表格一致；嵌套表格内不得因点击触发容器拖拽/缩放。
- 作用域：进入 `div` 作用域时表格作为直接子节点可选择/进入；容器循环项预览与分页预览（多页切片）可查看嵌套表格跨页重复表头/小计/汇总效果。
- 历史、复制/粘贴、删除、锁定态、键盘可访问与响应式约束沿用容器/表格既有规范；所有新增文案与提示走 i18n，包括更新容器允许子级文案（原「只接受区块或子布局容器」）、属性提示、页眉/页脚与表格单元格拒绝原因、`nested-table.*` 诊断及循环预览提示，并同步三语与 `locale-keys`。

## 10. 验收与回归矩阵

功能与契约测试（新增/补充）：

- `packages/core/src/designer/container-rules.test.ts`：`div` 允许 `table`；`table` 祖先链内拒绝；页眉/页脚区域拒绝；`cell` / 表格单元格拒绝；非顶层动态 `div` 原子判定；深度规则不回归。
- `packages/contract`：合法路径矩阵覆盖深度 4 证明；`table` 祖先/区域非法 error；原子模式 warning 触发与 grid 不触发；非顶层 dynamic div 诊断；宽度溢出 warning（固定/动态文案区分）；多可切片表格同行 warning；`OptionIssue.code` 与消息前缀一致。
- `packages/core/src/render` 单测：
  - 容器循环 + 嵌套表格绑定（外层对象字段与内层明细字段、空数组、缺失数据源、`blockKey` 使用原始项索引且稳定）；
  - 动态容器尾随与表格一致（首页后缀下推（跨锚点扫描）、续页贴末片实底、放不下回退、多列互不影响、安全余量告警）；
  - 行片段渲染计划（首片整行项/续片仅表格项、原行号/列位/冻结对齐偏移、同行兄弟不重复、无切片子块容器旧路径输出不变）；
  - 嵌套表格跨页切片（行组不可拆、重复表头、重复/仅末片表脚、每页小计、末页汇总、网格每页行数、普通表格 `tablePagination.enabled=false` 原子、嵌套 grid 仍按网格规范分页、单行超高 warning/overflow）；
  - 容器外框预算（内边距/边框每片扣除与重绘）、容器内多个循环项表格的接续排布、固定容器原子且超高裁剪 warning、动态容器内原子表格超高兜底；
  - `resolveTableWidthMm` 统一回落与宽度溢出诊断；
  - 渲染 HTML 快照/golden：顶层表格、既有动态 `div`/`flowList` 输出不出现非预期变化；嵌套切片 HTML 闭合、行片段几何正确、页码表达式按页重算。
- `packages/core/src/browser` / `print/measure` / `text-fit`：嵌套表格行/容器直属行测量隔离、重复表头高度、原子表格实际高度进入容器行高、既有表格/flowList 测量通道不回归；`blockKey` 贯通测量→`textFit` 回写→最终渲染，多循环实例同表各自 shrink 不串值；`cellFitKey` 新旧键解析兼容。
- `packages/canvas` 单测与真实浏览器验收：拖入/拒绝规则、嵌套表格渲染、选择/活动预览实例/单元格选区/属性台编辑/作用域与循环预览/分页预览；双循环项选择与写回。
- `services/render` 真实 Chromium 集成：嵌套表格多页出纸 DOM/像素校验（重复表头、容器外框每页重复、尾随元素位置、页数、行片段对齐），以及三端同构对比。
- `export-xlsx` 递归提取嵌套表格与循环项文本不丢数据。

强制回归命令（按改动面执行，全绿方可结案）：

```bash
npm run build
npm test -w @worm-print-platform/core
npm test -w @worm-print-platform/contract
npm test -w @worm-print-platform/canvas
npm test -w @worm-print-platform/render
npm test -w @worm-print-platform/client
npm test -w @worm-print-platform/plugin-export-xlsx
npm run test:pagination
npm run test:table-compat
npm run export:lab
npm run verify:i18n
```

- `npm run test:pagination`：共享分页内核与表格/容器切片改动后必须全绿，不得只跑单个局部用例。
- `npm run test:table-compat`：发布前全量门禁执行；判据以 `testing/plans/table-compat.md` 真源全部判据为准（含 A7）。
- `npm run export:lab`：发布前全量门禁执行（`worm-print-acceptance`）；固定样例「健康体检报告 + 纵横混排」不得回归（`npm run test:export-lab` 只是 harness 自测，不作为产物验收替代）。
- 设计器真实 Chromium 验收：1280×800 与 700×600 无横向溢出；嵌套表格在画布与预览位置一致。

## 11. 实施风险与缓解

| 风险 | 缓解 |
| --- | --- |
| 共享内核改造引起既有表格/容器分页回归 | 先落内核接口与表格适配器，保持现有输出逐字不变并以 `test:pagination`、core 全量、render Chromium 回归锁住；再切容器适配器与尾随补齐。 |
| 嵌套表格测量、`textFit` 与容器测量串扰 | 引入运行期块注册表与 `blockKey`，DOM 执行器按归属与块键显式采集，不再以「后代存在表格」判断；`data-measure-id`/`data-element-id`/`data-fit-key` 作用域区分；新增隔离与多实例 shrink 用例。 |
| 行片段渲染与对齐漂移 | 行片段为 PageSection 一等字段，冻结原行几何与水平对齐；旧容器路径不动；补首片/续片/居右对齐用例。 |
| 嵌套表格跨页与容器外框/对齐组合复杂 | 固定容器切片描述符与行片段/嵌套片段字段；容器外框开销每片统一扣除；对首片/续片/末片、单表/多循环项、尾随元素分别建用例。 |
| 循环项多实例运行期标识冲突、多实例选区 | `blockKey` 纳入原始项索引，不写回模板；渲染/测量/分页/选区共用键生成函数；画布引入活动预览实例键；补双循环项交互验收。 |
| 设计器嵌套表格交互触及现有表格选区/快捷键 | 复用顶层表格交互层，按嵌套路径与活动预览实例隔离选中态与事件冒泡；补真实浏览器交互验收。 |
| 文档/导出/MCP 等递归消费漏掉嵌套表格 | 统一走 `forEachNestedElement` / 路径解析；补 export-xlsx 与契约遍历测试。 |

## 12. 实施时再定的低层细节（不改变上述行为）

- 共享内核模块与类型命名、适配器接口字段命名、`rowFragments` 与嵌套片段描述符的最终字段名。
- `blockKey` 与 `cellFitKey` 的具体无歧义编码格式（须满足顶层旧键格式兼容）。
- 诊断码最终命名与 i18n key 登记（以 `packages/core/src/i18n` 单一真源为准）。
- 容器适配器与表格适配器内部函数拆分、测试固件组织方式。
