# 打印记录网格通用能力设计

> 状态：**设计定稿（待实现与验证）**；本规范可作为后续实施基线，不代表能力已经交付。
> 文档版本：v2
> 创建日期：2026-12-12
> 能力标识：`record-grid-v1`
> 本轮范围：只批准记录网格（A）。复选框（B）与单元格容器（C）不在本规范范围内。
> 历史边界：`2026-12-10-sample-registration-unified-design.md` 及其来源、验证快照、`baseline.sha256` 一律保持逐字不变。

## 0. 文档定位

| 角色 | 文档 | 效力 |
| --- | --- | --- |
| 唯一规范性来源 | 本文 | 记录网格语义与冲突裁决以本文为准 |
| 实例夹具 | `docs/superpowers/history/2026-12-10-sample-registration-unified/fixture.md` | 非规范性，只描述采样登记表参数实例 |
| 历史来源 | `2026-12-10-sample-registration-unified-design.md`、`2026-12-10-sample-record-grid-design.md`、`2026-12-10-checkbox-element-and-cell-container-design.md`、`2026-12-09-loop-container-design.md` | 只用于追溯决策，不反向裁决本文，也不要求同步回写 |
| 验证证据 | 10 轮 harness、iteration 快照与总账 | 证明旧 v1.1 主张；不能证明本规范已经实现 |

复选框与单元格容器仍可由各自后续规范独立推进。本规范不定义其数据模型、白名单、寻址、渲染或设计器交互，也不把二者作为记录网格的前置条件。

## 1. 目标与边界

### 1.1 目标

1. 将“扁平记录数组 → 固定物理列槽 → 固定物理数据行 → 不可拆页组”做成与业务字段无关的表格能力。
2. 在设计期冻结列结构、记录组宽、前置列数与每页数据行数。
3. 在模板层固定分页参数，浏览器预览、服务端 PDF 与客户端打印共享同一套几何和分页语义。
4. 对非法模板、非法记录数据和整页 overflow 明确失败，不静默降级为普通表格或其他版式。

### 1.2 非目标

- 不新增独立 `recordGrid` 元素，不把记录网格实现成插件元素；能力挂在现有 `table` 元素上。
- 不支持组内列数不同、组间物理宽度不同、列优先填充或按记录内容改变填充方向。
- 不支持小计、汇总、表脚或其他非表头/数据行。
- 不支持记录网格数据格内的 `children`，也不授权单元格容器能力。
- 不支持动态修改列结构、记录组结构、页组容量或元素几何。
- 一个单页模板最多一个记录网格。
- 不支持多页模板包装、连续纸、模板级拼版或记录网格元素自身旋转。

## 2. 承载与激活

### 2.1 承载

记录网格通过扩展现有 `table` 元素的 options 实现：

```json
{
  "tableRecordGrid": {
    "leadingCells": 1,
    "cellsPerRecord": 2
  },
  "tablePagination": {
    "enabled": true,
    "rowsPerPage": 14
  }
}
```

`tableRecordGrid` 只允许出现在内容区的 `table.options` 中。页眉区、页脚区及非 `table` 元素出现该字段均为非法。

### 2.2 激活条件

- `tableRecordGrid` 存在即激活记录网格；不存在时保持普通表格语义。
- 不新增 `enabled` 开关。配置存在但相当于关闭的第三状态不成立。
- 一个 `TemplateData` 中最多存在一个 `tableRecordGrid`。
- 记录网格表格自身不得设置 `fixed: true` 或 `repeatOnEveryPage: true`。
- 模板必须使用固定纸张、单页 `TemplateData`，且不得启用 `tiling`。
- 记录网格元素自身的 `rotate` 必须为 `0` 或缺失；整页 `outputRotation` 仍可按现有页面输出能力配置。
- 与记录网格共存的元素只能是 `fixed: true` 或 `repeatOnEveryPage: true` 的元素；普通流式元素和其他可分页元素均非法。

### 2.3 运行时要约

记录网格使用稳定能力标识 `record-grid-v1`。宿主必须在以下入口检查能力：

- 模板导入与契约校验；
- 设计器打开、编辑与保存；
- 浏览器预览与浏览器打印；
- 服务端 PDF/截图渲染；
- 客户端静默打印。

任一入口不具备该能力时必须 fail closed，拒绝解析、写回或出纸。新版新增字段和严格校验不能追溯改变旧运行时的宽松解析行为，因此不得承诺旧运行时自动安全降级。

## 3. 模板字段与契约

### 3.1 必填参数

记录网格激活后，以下参数必须显式声明：

- `tableRecordGrid.leadingCells`
- `tableRecordGrid.cellsPerRecord`
- `tablePagination.enabled`
- `tablePagination.rowsPerPage`
- `table.options.dataSource`

不得由平台补隐式默认值；`14` 只是采样夹具值，不是平台默认页行数。

`tablePagination.enabled` 必须恰为 `true`。缺失、`false` 或其他值均非法。

`rowsPerPage` 只由模板声明，运行期不可覆盖。持久化模板以 `table.options.tablePagination` 为唯一入口；运行时内部的扁平读取镜像不属于模板契约。

### 3.2 数据源

- 强制使用现有 `table.options.dataSource`，其值必须是非空字符串，并指向 `printData` 的顶层数组。
- 不得回落到 `fields[0].dataSource` 或“顶层第一个数组”。
- `fields[0].dataSource` 可以缺失；若存在，必须与显式 `dataSource` 相同，否则产生契约错误。
- 数据源存在时必须指向扁平记录数组。数组中出现 `null`、数组、标量或其他非普通对象时，整份渲染失败。
- 记录对象缺字段仍渲染为空串；这与数组项非法是不同语义。

### 3.3 严格校验范围

记录网格激活时，仅对以下子树启用严格白名单：

- `tableRecordGrid`
- `tablePagination`

未知或拼错字段必须诊断。普通表格未激活记录网格时保持现有兼容行为。

### 3.4 行拓扑

- 只允许表头行和恰好一条 `type: 'data'` 行。
- 必须至少有一条数据行；表头行数量可以为零或多条。
- 禁止 `subtotal`、`summary`、`footer` 及其他行类型。
- 表头按既有多级表头与 `repeatOnPage` 规则重复。

### 3.5 矩阵不变量

设：

```text
columns = tableColWidths.length
C       = columns - leadingCells
```

必须同时满足：

```text
leadingCells 是大于等于 0 的安全整数
cellsPerRecord 是大于 0 的安全整数
rowsPerPage 是大于 0 的安全整数
columns > leadingCells
(columns - leadingCells) % cellsPerRecord = 0
groupsPerRow = C / cellsPerRecord
groupsPerRow >= 1
```

- 每一行 `cells.length` 必须等于 `columns`。
- `tableColWidths` 的每个值必须是有限正数，单位为 mm。
- 列宽合计与 `table.options.width` 的差值不得超过 `0.01mm`，否则为契约错误。
- 从前置列之后开始，每个记录组的列宽合计必须一致，差值不得超过 `0.01mm`。
- 每一行 `height` 必须是有限正数，单位为 mm。
- 数据行所有单元格必须显式设置 `textFit: 'shrink'` 或 `'clip'`，禁止 `autoHeight`。
- 数据行单元格禁止 `children`。

### 3.6 合并与跨度

- 表头内部允许现有跨行、跨列合并，但任何表头合并都不得延伸进数据行。
- 前置列允许不越过分界线的横向合并。
- 前置列允许使用 `mergeSameValue` 在相邻物理行间纵向合并，但页组边界必须强制重置，不得跨页延续。
- 数据记录组禁止 `rowspan > 1`、`colspan > 1` 与 `merged: true`；显式写 `1` 视为无跨行/跨列，但 `merged: true` 仍非法。

## 4. 记录分组与表达式语义

### 4.1 术语

| 术语 | 定义 |
| --- | --- |
| 记录 | 扁平数组中的一个非空普通对象 |
| 记录组 | 从数据区开始的连续 `cellsPerRecord` 个物理列，绑定同一条记录 |
| 前置列 | 数据区之前、不参与记录循环的列 |
| 每行记录组数 | `groupsPerRow`，由列结构推导，不持久化 |
| 页容量 | `rowsPerPage × groupsPerRow`，单位为记录/页 |
| 页组 | `rowsPerPage` 个物理数据行组成的不可拆单元 |

### 4.2 填充

- 记录按数组原顺序、行优先填充。
- 第 `n` 个物理数据行承接从 `n × groupsPerRow` 开始的连续 `groupsPerRow` 条记录。
- 最后一行不足时补空记录组，后续物理行继续补空行至恰好 `rowsPerPage` 行。
- 空字段保留其记录组并渲染为空串，不压缩数组、不把后续记录左移。
- 空数组输出 1 页、恰好 `rowsPerPage` 个空物理行；真实记录数仍为 `0`。

### 4.3 上下文

- 记录组沿用现有表格表达式上下文：主模板数据、系统变量、行字段和 `dataSource` 前缀均可用。
- 同名时行字段覆盖主模板数据；`dataSource` 前缀指向当前记录对象。
- 前置列只使用主模板数据、系统变量和现有页码变量，不暴露任何记录对象。
- 空记录槽不进入真实记录上下文，只保留静态网格外观；不执行 formatter、styler 或子元素求值。
- 记录数据输入不得被 binder 原地修改。

### 4.4 错误

- 记录对象缺字段按空串处理。
- 表达式语法错误、函数不存在或求值抛错时，整份渲染失败。
- 数据源缺失、值非数组或任一数组项非法时，整份渲染失败。

### 4.5 动态能力

- 整张记录网格允许通过 `dynamic.visible` 隐藏。
- 可见性为假时，先完成模板结构契约校验，再跳过该网格的数据读取、运行期数据校验、分页和 overflow 判定。
- 记录网格及数据行单元格只允许动态修改内容和样式；不得动态修改 `left`、`top`、`width`、`height`、`fixed`、`repeatOnEveryPage`、列结构、行结构、记录组或分页配置。
- 单元格可见性不得用于隐藏记录组中的结构单元格。

## 5. 分页与几何

### 5.1 公式

```text
slotsPerPage = rowsPerPage × groupsPerRow
cellSlots    = rowsPerPage × (columns - leadingCells)
pageCount    = max(1, ceil(记录数 / slotsPerPage))
页组主体高度 = rowsPerPage × data 行高
页组总高度   = 表头行高之和 + 页组主体高度
```

### 5.2 页组规则

- 每个页组独占一个物理页的表格切片。
- 即使当前页剩余空间还能容纳下一组，也必须从下一页开始下一组。
- 页组不得拆分；禁止输出 `rowsPerPage - 1 + 1` 或其他半页切片。
- 每页恰好输出 `rowsPerPage` 个物理数据行，不足部分补空行。
- 一个记录组不得跨页拆分。
- 表头跨页重复继续使用现有 `repeatOnPage` 语义。
- 页内页码表达式继续使用现有最终分页求值规则。

### 5.3 页面区域与 overflow

- 继续复用分页引擎现有 `contentHeight`：扣除纸张上下边距、页眉页脚，并保留页底重复区。
- 记录网格页组、重复表头和允许共存的固定/重复元素必须落在同一页面内容区域内。
- 页组总高度即使只超过整页可用区域一次，也整份渲染失败，不生成半页、不裁切、不静默溢出。
- `options.height` 只是派生布局框。运行时必须按表头行高与 `rowsPerPage × data 行高` 重算，不得用旧 `height` 反向改变容量或行数。
- 记录网格不支持连续纸，也不使用动态剩余高度把第二页组塞入同一物理页。

## 6. 设计器交互

属性台提供四个设计期控件：

1. 前置列数：`leadingCells`
2. 每行记录组数：`groupsPerRow`
3. 每组列数：`cellsPerRecord`
4. 每页数据行数：`rowsPerPage`

文案必须走 core i18n。`groupsPerRow` 只显示推导值并作为矩阵编辑入口，不写入持久化字段。

### 6.1 修改每行记录组数

- 按 `cellsPerRecord` 整组增删物理列。
- 增加时在尾部克隆最后一个记录组的结构、表达式和样式。
- 删除时从尾部移除整组；涉及有内容单元格时先确认。
- 保持表格元素宽和前置列宽不变，将数据区按记录组数等分。
- 新组沿用被克隆组内部的列宽比例；各组总宽必须在 `0.01mm` 内一致。

### 6.2 修改每组列数

- 默认保持每行记录组数和表格元素宽不变。
- 增加时从每个组的尾部克隆最后一个单元格的结构、表达式和样式。
- 新单元格沿用末格宽度权重，再将组内列宽归一化到原组总宽。
- 减少时从每个组的尾部移除单元格；涉及内容时先确认。

### 6.3 修改前置列数

- 只移动循环边界，不自动增删物理列。
- 若新边界导致数据区无法整除、记录组少于一组或组间宽度不一致，阻止提交并给出诊断。

### 6.4 整表缩放

- 允许双向拖拽缩放。
- 横向缩放按比例调整全部 `tableColWidths`，保持列宽合计与元素宽一致。
- 纵向缩放按同一比例调整表头行高和唯一 data 模板行高，`rowsPerPage` 不变。
- 缩放后同步派生 `options.height`；不得通过框高反推或修改 `rowsPerPage`。

### 6.5 提交与预览

- 设计器只能提交满足全部不变量的矩阵。
- 非法修改必须拒绝并给出诊断，画布保留上一份合法组列结构。
- 预览必须展示完整页组高度、空槽、分页边界与 overflow 错误态。

## 7. 实现落点

实施时应由任务计划逐项展开，至少覆盖：

- `packages/core`：记录网格类型、几何推导、契约不变量、数据展开、页组元数据、能力查询与同构分页。
- `packages/contract`：`tableRecordGrid`、`tablePagination.rowsPerPage`、激活子树的严格 schema 与跨字段诊断。
- `packages/canvas`：四个属性控件、矩阵批量编辑、整表双向缩放、错误态与 i18n 文案。
- `packages/core/browser`、`services/render`、`clients/client`：统一能力门禁并消费同一份 core 几何与分页逻辑。

不要在 `contract`、`canvas` 或各渲染端复制一份 `groupsPerRow` 推导与整除规则。

## 8. 验收原则

本节是实施后的必验原则。本设计定稿本身没有实现证据，以下项目当前均为“未验证”。

### 8.1 参数矩阵

- `cellsPerRecord = 1 / 2 / 3`。
- `rowsPerPage = 1 / 大于 1 的合法整数`，并至少包含夹具值 `14`。
- 每组记录数取页容量减一、等于页容量、页容量加一。
- 空数组、缺字段、非法数组项、非整数、非法整除、未知字段。
- `leadingCells = 0` 与大于 `0` 的合法边界。

### 8.2 结构与宽度

- 单 data 行、多表头、无表头。
- 表头合并封闭在表头块内。
- 前置列按页 `mergeSameValue`，页码切换时重置。
- 每组宽度相等、列宽合计匹配元素宽、0.01mm 边界。
- `children`、`autoHeight`、非法跨度、第二记录网格、非内容区、连续纸、拼版、元素旋转均被拒绝。

### 8.3 分页与失败

- 页组不拆、空槽不进入数据上下文、空数组输出一页空网格。
- 页组超出 `contentHeight` 时整份失败。
- 数据源缺失、非法记录、表达式求值失败时整份失败。
- `dynamic.visible = false` 时跳过运行期数据校验。
- 旧运行时和缺少 `record-grid-v1` 的入口拒绝模板。

### 8.4 三端一致

实施完成后必须分别验证浏览器打印、服务端 PDF、客户端静默打印的页数、每组记录位置、空槽、表头重复、合并重置和 overflow 行为一致。未覆盖的链路必须明确写“未验证”，不能以原型通过代替交付结论。
