# 采样登记表打印能力统一设计（记录网格 / 复选框 / 单元格容器 / 流式复合项）

> 状态：**设计草案，待用户批准；仅方案，不含实现**
> 合并日期：2026-12-10
> 平台：worm-print-platform

## 0. 文档来源、裁决与验收依据

本文由三份设计文档合并而成：

| 顺序 | 来源 | 角色 |
| --- | --- | --- |
| 1 | `docs/superpowers/history/2026-12-10-sample-record-grid/2026-12-10-sample-record-grid-design.md` | **权威来源**：冲突时以其为准 |
| 2 | `docs/superpowers/history/2026-12-10-checkbox-element-and-cell-container/2026-12-10-checkbox-element-and-cell-container-design.md` | 复选框与表格单元格容器 |
| 3 | `docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md` | `flowList` 复合项模板 |

- 原始参考与验收文档：`docs/print-template-requirements/sample-registration-form.pdf`。
- 裁决规则：三份来源对同一行为给出不同结论时，采用权威来源；权威来源未覆盖的部分，保留其余文档的最近决策。逐项裁决见 §9。
- 本文合并的是能力设计，不是最终模板。整张采样登记表的字段、字号、位置仍以 PDF 为验收基准。

## 1. 意图与背景

采样登记表样例是 A4 纵向表单：抬头与委托信息、20 多项分类勾选、3 组「耳标号/栏舍号 + 样品编号」的样品明细（样例 40 个样品、14 个物理数据行，末行 2 组为空）、免疫情况与临床症状等表尾字段。

现有平台有四处能力缺口：

1. **没有勾选类元素**。最接近的替代是 `text` 里手输 `☑/□` 字形，或拿 `rect` 画方框；字形依赖字体，缺字即出空白，`rect` 也没有勾选状态。
2. **表格按「一条数组项 = 一行」绑定**。`bindTableData` 把每个数组项复制成一条 data 行（`packages/core/src/render/data-binder.ts:301-313`），无法把一个样品的两个字段成组、每行横向放三组。
3. **单元格是叶子格**。`TableCell` 只有 `formatter/cellType/对齐/字体/边框`，`cellType` 仅 `text|barcode|qrcode|image`（`packages/core/src/designer/types.ts:211,214-270`），一格只能放一样东西。
4. **`flowList` 循环项只能输出纯文本**。已有固定/动态高度、按行分页和数组循环，但项内不能放图片、码类或形状。

本设计用四项通用能力补齐，而不是为单张模板临时拼版。

## 2. 范围与能力地图

| 能力 | 载体 | 解决的问题 |
| --- | --- | --- |
| A 表格记录网格 | `table` 级 options | 扁平样品数组 → 两字段一组、每行多组 → 固定页组 |
| B 复选框元素 | 新增内置元素 `checkbox` / `checkboxLabel` | 可绑定状态的矢量勾选，或空白框供纸上手填 |
| C 表格单元格容器 | `TableCell.children` | 一个单元格容纳多个已有元素 |
| D 流式列表复合项 | `flowList.flowItemTemplate` | 非表格的重复项内放复合子元素 |

组合原则：

- 采样登记表的样品明细主链路是 **A**；勾选区用 **B**；需要「耳标号 + 单位 + 条码」同格时用 **C**；**D** 是通用流式列表能力，不承载本表样品明细。
- 不新增通用 `repeat-grid`、`cellBox` 或第二套分页系统。
- `table` 与 `flowList` 不互相嵌套：记录网格不放进流式项模板，流式列表不放进表格单元格。

## 3. 统一约束

以下约束对四项能力都成立。

- **单位**：几何、位置、间距、圆角用 `mm`；字号、边框与勾选线宽用 `pt`。模板 JSON 禁止 `px`；画布 DOM 量测值必须经 `packages/core/src/unit-system.ts` 换算回 `mm` 才可写回模型。
- **分层**：`core`（纯逻辑 + 同构 HTML）→ `plugin-kit` → `canvas`（Web Components）→ 宿主。`canvas` 内部不得新增 `core/*` → `shell/*` 的反向依赖；`canvas/shell/table.ts` 不得 import `shell/elements.ts`。
- **插件同权**：新元素经 `defineElementPlugin`（`packages/core/src/designer/element-plugin-registry.ts`）与画布 `registerElementDefinition` / `registerElementRenderers` 登记，不在渲染主链写 `if (type === 'checkbox')` 之类的特例。
- **同构**：内容渲染规则在 `core` 单点维护，`canvas` 只做设计态包装；浏览器预览、`services/render`、`clients/client` 不得各自实现私有补丁。
- **单一真源**：白名单、默认值、option 元数据、勾选路径等各自只有一个导出点，其余包引用同一常量。
- **契约漂移闸门**：`OPTION_META: Record<keyof ElementOptions, Meta>`（`packages/contract/src/option-meta.ts:34`）与 `elementTypeSchema` 双向对齐闸门（`packages/contract/src/schema/element.ts:12-26`）要求 core 新增 option 键或元素类型时同步改契约，否则 `tsc` 直接红。
- **i18n**：素材卡、属性台、诊断文案一律走 `packages/core/src/i18n`，键由 `packages/core/scripts/gen-locale-keys.mjs` 生成三语（zh-CN / en-US / th-TH），不硬编码中英文。
- **最小实现与外科手术式修改**：只写需求必需代码，每行改动可追溯到本设计；不混入无关重构。

## 4. 统一容器与子元素模型

表格单元格容器（C）和流式复合项（D）都是「父框内绝对定位子元素」，共享同一套语义；复选框（B）既可以进三区，也可以作为容器子元素。

### 4.1 共享规则

- 子元素复用 `PrintElementData` 的结构（`id/type/options/printElementType`，`packages/core/src/designer/types.ts:515-520`），继承各元素既有 options 语义（表达式、边框、对齐、码制、图片 fit）。
- 子元素 `left/top` 相对**父框内容区**（已扣 `padding`）；`width/height` 为自身盒尺寸；单位 `mm`，边框 `pt`。
- 父框尺寸固定，子元素绝对定位，不进入父级文本流，不参与父级撑高。子元素文本只允许换行/裁切；`autoHeight` 在容器内被拒绝或按 `clip` 兜底并诊断。
- 子元素 id 只在**容器作用域内**唯一：单元格内唯一；流式项模板内唯一但跨项实例重复。禁止用子元素 id 做全局 `querySelector` 定位。
- 子元素不输出 `data-measure-id` / `data-element-id`，避免污染顶层测量、包围盒和字号回写；需要字号回写时使用容器复合键。
- 白名单由 `core` 单一导出，`contract`、`canvas`、MCP 文档引用同一清单；容器内一律禁止 `table`、`flowList`、`html`、`pageNumber` 与插件类型（无递归容器）。
- 设计器写入侧的迁移（把原格内容转成子元素、把旧文本转成项模板）实现为 `core` 纯函数，出纸侧只认最终结构，不猜迁移。

### 4.2 容器白名单

| 容器 | 白名单常量 | 允许类型 |
| --- | --- | --- |
| 表格单元格 | `TABLE_CELL_CHILD_TYPES` | `text, longText, checkbox, checkboxLabel, barcode, qrcode, image, rect, oval, hline, vline` |
| 流式列表项 | `FLOW_ITEM_CHILD_TYPES` | `text, image, barcode, qrcode, hline, vline, rect, oval` |

差异是刻意的：表格单元格需要承载勾选和长文本；流式项 v1 不纳入 `longText`（默认 `autoHeight` 会撑高项框）和 `checkbox`（勾选交互与项实例重复问题未设计）。任何扩容都必须同时更新白名单常量、契约枚举、画布素材过滤和 MCP 文档。

## 5. 表格记录网格（A，权威）

### 5.1 目标

1. 输入保持扁平数组，每项一个样品；字段名由模板单元格表达式决定，core 不写死「耳标号/样品编号」业务字段。
2. 一个样品的多个数据单元格始终绑定同一数组项，是不可拆的记录组。
3. 记录组按行优先填充；本表每物理数据行容纳 3 组，共 6 个样品数据格。
4. 每页固定 14 个样品数据行（42 个组槽）；不足的组和空行只画空白格线，不进入真实样品列表、总数或汇总上下文。
5. 40 条数据为 14 行：前 13 行各 3 组，末行 1 组数据、2 组空白。
6. 表头、表格边框、纵向「样品信息」列合并、表格切片与重复规则沿用 core 现有渲染管线。
7. 浏览器、render 服务、client 客户端共用 core 的绑定与分页规则。

### 5.2 非目标与反目标

非目标：

- 不支持每项字段数量或组宽不同、任意跨列、列优先填充、嵌套 `table` / `flowList`。
- 不引入独立 `repeat-grid` 元素或新的分页系统。
- 空白占位记录不参与业务计数、聚合或 summary 表达式。
- 不实现整张采样登记表的最终排版（字段位置、字号仍以 PDF 为准）。

反目标：

- 不要求宿主传 `sampleRows` 等已按物理行打包的数据。
- 不把空白槽伪装成 `{}` 样品记录。
- 不在 `render`、`client` 或单个宿主中各自实现分组或分页补丁。
- 不因长文本自动撑高数据行而静默改变每页 14 行版式。

### 5.3 约束与证据

- PDF 显示 3 组「耳标号/栏舍号 + 样品编号」，40 个实际样品，14 个物理数据行，末行两组为空。
- 既有详细规格已明确单页容量 42 项，并保留「宿主预整形」作为现状方案：`docs/superpowers/history/2026-12-08-sampling-form-print/2026-12-08-sampling-form-print-design.md:13-16,39-40,58-69,73-84,137-144`。
- 当前绑定是一数组项一行：`packages/core/src/render/data-binder.ts:301-313`；表格分页按行组切片并支持重复表头：`packages/core/src/render/pagination-engine.ts:1131-1165,1241-1263`。
- `flowList` 当前以文本项排布，且没有表格的重复表头与合并单元格语义：`packages/core/src/render/flow-list.ts:189-210`、`packages/core/src/render/pagination-engine.ts:1409-1422`。
- 行高与列宽用 `mm`，边框用 `pt`；不引入纸面 `px`。

### 5.4 方案比较

| 方案 | 做法 | 优点 | 代价 | 结论 |
| --- | --- | --- | --- | --- |
| A 宿主预打包 `sampleRows` | 宿主每 3 项整成一行并补空行，模板继续用现有 table | 最快，不改 core | 每个宿主重复维护分组、补空与续页；模板无法直接消费原始数组 | 仅适合单一模板 |
| B core 记录网格绑定 | 模板声明数据源、每组字段数、每页行数；core 组装物理行后交给现有 table 管线 | 宿主传原始数组；组原子、行优先、空槽与页容量在一处定义；复用表格视觉与三端分页 | 需扩展 core 绑定、契约、设计器与分页，增加强制分页回归 | **选定** |
| C flowList 复合项或独立 repeat-grid | 每项复合模板按三项一行，或另建网格元素 | 适合无表格语义的重复卡片 | `flowList` 当前没有单元格边框、重复表头与合并标签；新元素还要接入分页、契约与设计器 | 本表暂不选（D 能力另用于非表格场景） |

### 5.5 模板语义

在 `table` 元素 options 上增加记录网格配置；每页行数归分页配置：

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

- `tableRecordGrid` 是 table 级 options，不放在会被复制的行模板上；列表源必须显式声明 `dataSource`。
- 仅接受恰好一条 `type: 'data'` 模板行；其单元格总数减去 `leadingCells` 后必须能被 `cellsPerRecord` 整除。记录组数由此推导：本表为 `(7 - 1) / 2 = 3`。
- `leadingCells` 是非样品前置列（如「样品信息」标签）；该列用 `mergeSameValue` 合并，不向动态行注入 `rowspan`。
- 后续单元格按每 `cellsPerRecord` 个为一组；组内 formatter 共用同一条样品记录上下文。数据组禁止 `rowspan`、`colspan` 和 `merged`，避免跨组/列错位。`rowspan` / `colspan` 只有大于 1 才构成跨列/跨行而被拒绝，显式写 1 视为无跨列；`merged: true` 一律拒绝。
- `tablePagination.rowsPerPage` 声明每页物理 data 行数；记录网格必须启用 table 分页。已废弃的 `tableMode`（`packages/core/src/designer/types.ts:448-450`）不作为开关。
- 契约需登记 `tableRecordGrid` 与 `tablePagination.rowsPerPage` 的结构，并跨字段验证：显式数据源、单 data 行、格数整除、合法行数、固定纸张分页及不兼容行类型。未知或拼错字段不得静默回退。

### 5.6 数据整形与占位

- core binder 从扁平数组按原始顺序连续分组，形成每行 3 个记录组；分页器不解析业务字段。
- 实际记录数仍是原数组长度。组槽和物理行的空白占位只用于绘制固定网格；聚合上下文只含真实记录。
- 有效空数组输出 1 页、14 行空网格供手写；真实记录数仍为 0，空占位不进入数据上下文。
- 空字段保留其记录组并渲染为空串，不跳过记录、不把后续样品左移；这是延续当前 formatter 缺字段回落空串的行为。
- 数据源缺失/非数组、数组项不是记录对象时，必须给出明确错误诊断，不得静默转为空表或压缩数组。
- 首期不支持 table `subtotal`、`summary`、动态 footer 行或多个 data 行模板，避免物理行与真实记录计数/聚合上下文混淆。表格外的汇总字段仍由模板主数据提供。

### 5.7 分页、行高与页组

- 固定 `rowsPerPage: 14`：每 42 个记录组构成一个页组；不足一页时补空物理行至 14 行。
- 一个页组独占一页表格切片：即使当前页剩余高度还能容纳下一组，也必须另起一页，保证每页恰好 14 个样品数据行。
- 40 条 → 14 行（末行 1 条 + 2 空组）；42 条 → 14 行满；43 条 → 两页，第二页 1 条 + 41 个空组槽。
- binder 生成物理行时保留「每物理行对应的真实记录组」上下文及页组边界；分页使用独立页组元数据，不用 `rowspan` 表达页组（data 行绑定会重置 rowspan，`data-binder.ts:303-306,358-369`）。
- 每页 14 行是不可拆页组；表头按 `repeatOnPage` 重复，页组内标签以 `mergeSameValue` 按页合并；上部信息、底部签名/备注仍由现有 `repeatOnEveryPage` 配置控制。
- 小计/汇总行首期拒绝；未来若支持，必须以每页真实记录组重新定义 `rows` 语义，不能按补空后的物理行计算（现有小计上下文按物理 data 行切片，`html-generator.ts:1036-1041`）。
- 固定行高沿用模板 `tableRows[].height`（当前基准约 8.76mm）；样品数据格必须显式使用 `textFit: 'shrink'` 或 `'clip'`，禁止 `autoHeight`。含子元素的样品格只能用 `clip`，因为单元格容器内 `shrink` 会被忽略并诊断（见 §7）。
- 页面容量计算与 `tableDesignBottom` 必须计入 binder 展开的物理行数和页组高度，不能只看单条模板行高度（`pagination-engine.ts:163-177`）。
- 14 行页组加重复表头/重复区超过页面可用高度时，整页组产生明确 overflow 诊断；不得切成 13+1 行、静默溢出或挪动单行破坏每页契约。

### 5.8 影响范围

- `packages/core`：记录网格配置类型、绑定展开、真实记录上下文、空占位行、页组分页、有效设计底部、诊断和测试。
- `packages/contract`：登记结构 schema 并校验配置、显式数据源、单 data 行、格数关系及非法组合。
- `packages/canvas`：首期必须提供可视化属性 UI，供配置 `leadingCells`、`cellsPerRecord`、`rowsPerPage`，并在画布预览中保留组列结构；文案走 core i18n。
- `demos/templates` 与文档：增加扁平样品数组模板夹具与示例。
- `services/render` / `clients/client` 不各自实现布局；通过共享 core 验证输出一致性。
- 新模板只应在 browser/render/client 均支持该特性的版本中启用；旧运行时不得静默按一项一行渲染。

### 5.9 已确认决策

- 每页固定 14 个样品数据行；末页不足时补空组和空行。
- 首期提供 canvas 属性面板与画布预览配置。
- 有效空数组输出一页 14 行空网格；真实样品记录数为 0。

## 6. 复选框元素（B）

### 6.1 目标、非目标与反目标

目标：

1. 新增内置元素 `checkbox`：矢量勾选，`checked` 支持布尔与表达式；不绑数据时印出空白方框供读者**在纸上手填**。
2. 新增内置元素 `checkboxLabel`：框 + 可选标签的复合元素，标签位左/右可切，间距可调，标签为空时间距归零。
3. 两者可进页眉/页脚/内容三区，也可进表格单元格容器；流式项模板 v1 不纳入（§4.2）。
4. 三端同构：浏览器预览打印、`services/render` PDF、`clients/client` 静默打印产出同一结果。

非目标：

- 三态复选框（是/否/未知）、自定义勾选字符、图片勾选、勾选组联动、批量创建 20+ 项。
- 画布上点击方框切换 `checked`（命中测试、拖拽/双击互斥、撤销粒度都要单独设计）：设计态只经属性台设置，纸面手勾由人完成。
- 单元格内嵌 `table`、`flowList`、`pageNumber`、`html`（白名单外一律拒绝）。
- 子元素 `autoHeight` 与 `shrink`、跨格拖动、多选子元素、子元素编组、图层面板树形展开。
- 阶段二让 MCP 写子元素（本期只读暴露）。
- 顺手修 `rect/oval` 出纸不读 `backgroundColor` 的存量不一致（另立任务，见 §12）。

反目标：

- 用未知字段承载语义、绕过契约校验。
- 只改画布不改出纸（或反之），让设计态与纸面分叉。
- 给子元素补 `data-element-id` 后污染顶层测量/包围盒，用「看起来对」的设计掩盖测量口径破坏。
- 在 `canvas` 核心硬编码 `if (type === 'checkbox')` 绕过注册表。

### 6.2 类型登记清单

| 位置 | 改动 |
| --- | --- |
| `packages/core/src/designer/types.ts:128-132` | `BuiltinElementType` 增 `'checkbox' \| 'checkboxLabel'` |
| `packages/core/src/designer/element-capabilities.ts:100-212` | `BUILTIN_ELEMENT_CAPABILITIES` 增两项：`acceptsElementBorder: false`（框由自身分支单点绘制，与 `rect`/`oval` 同档，`resolveElementBorder` 返回 null，不叠加第二圈）、`zoneAllowed: true`、`defaultOptions` |
| `packages/contract/src/schema/element.ts:11-14` | `elementTypeSchema` 增同两名（闸门强校验） |
| `packages/canvas/src/core/element-definitions.ts:66-82` | 素材卡：图标 `SquareCheck` / `SquareCheckBig`（lucide 名，复用既有图标派生链），`propertyGroup: 'general'`，`material: true` |
| `packages/canvas/src/shell/elements.ts:189-257` | `BUILTIN_CONTENT_RENDERERS` 增两项渲染器 |
| `packages/core/src/render/html-generator.ts:522-624` | `switch` 增两 case（只做盒与勾选图形，不走 `default` 文本回落） |
| `packages/core/src/i18n` | 素材卡标题、属性台标签、诊断文案三语键 |

### 6.3 数据模型

新增 option 键（都进 `ElementOptions`，即 `packages/core/src/designer/types.ts:328-503`）：

```text
// 共用（checkbox / checkboxLabel）
checked?: boolean | string      // 布尔或表达式；缺省 false
checkedStyle?: 'check' | 'cross' | 'fill'   // 缺省 'check'
checkedColor?: string           // 缺省 '#333333'
checkedLineWidth?: number       // pt，缺省 0.6
checkedPadding?: number         // mm，勾选图形到框内沿的留白，缺省 0.6
checkboxRadius?: number         // mm，框圆角，缺省 0

// 仅 checkboxLabel
labelPosition?: 'left' | 'right' // 缺省 'left'
labelGap?: number                // mm，框与标签间距，缺省 1.5；标签为空时按 0 处理
```

复用现有键：`borderWidth`（pt，缺省 0.75）、`borderStyle`、`borderColor`（缺省 `#333`）、`backgroundColor`（缺省透明）、`fontSize/color/fontFamily/fontWeight/textAlign`（标签文本）。

标签内容走 `formatter`，不新增键：表达式求值、绑定注册表 `bindings[].targetPath: 'options.formatter'`、属性台内容分组、双击编辑（`dblEditableField: 'formatter'`）全部零改动复用。

契约侧：`checked` 是 `boolean | string`，`OPTION_META` 只有 `bool` / `text` 两档，单档放不下。登记为 `text`，并在 `STRUCTURED_OVERRIDES`（`packages/contract/src/schema/element.ts:80-95`）覆盖为 `z.union([z.boolean(), z.string()])`；该覆盖表按 option 键生效，与 kind 无关。`checkboxRadius/labelGap/checkedPadding` 登记 `mm`，`checkedLineWidth` 登记 `pt`，`checkedStyle/labelPosition` 登记 `enum`。

### 6.4 求值语义

- `checked === true` → 勾选；`false`/缺省/空串 → 空框。
- 字符串走既有表达式求值：`'{isVaccinated}'` 在绑定阶段按当前行字段求值；结果按 `true / 'true' / 1 / '1' / 'Y' / '是'` 判真，其余判假，求值失败（缺字段）判假。
- `checked` 与 `formatter` 同档登记进 `DYNAMIC_OPTION_KEYS`（`types.ts:306-323`），使 `dynamic` 规则能逐行驱动勾选（例如「只勾当前行」）。
- 设计态显示**原始表达式**（`{isVaccinated}` 时保持空框），与 `text` 元素「设计态显示原始表达式」的口径一致（`packages/canvas/src/shell/elements.ts:190-198`），避免作者看到假的勾选结果。

### 6.5 落纸渲染

盒：外层 `.print-element` 只用 `elementPositionStyle` 的定位，**元素级边框不参与**——`acceptsElementBorder` 为 false 时 `resolveElementBorder` 直接返回 null（`packages/core/src/render/element-border.ts:60`），不会与自绘框叠两圈。

框与背景由本分支自己追加（与 `rect`/`oval` 同一写法，`html-generator.ts:552-555`），两种类型落点不同：

- `checkbox`：元素盒就是方框 → 整圈 `border`、`border-radius:{checkboxRadius}mm`、`background-color`、SVG 勾全部落在外层 `.print-element` 上。
- `checkboxLabel`：外层只铺 `background-color`；方框是内层 `<div>`（`width/height = height`、垂直居中、自带 `border` + `border-radius` + SVG 勾），标签占剩余宽度——边框不能圈住标签。
- `borderStyle === 'none'` 或 `borderWidth <= 0` → 不输出 border（与 `parseBorder` 判据同语义，`element-border.ts:41-45`），此时只剩勾选图形与背景色。
- `background-color` 必须本分支自己追加：`elementPositionStyle` 不含背景色，`backgroundColor` 只在 `textStyle`（`html-generator.ts:415`）里输出，这就是 `rect/oval` 存量不一致的根因。
- 分边 `borders` 在本类型不生效，且**不需要额外改代码**：属性台逐边勾选与边框预设已被 `acceptsElementBorder` 闸门隐藏（`packages/canvas/src/shell/property-panel.ts:431`），格式刷同样不写边框（`packages/canvas/src/core/format.ts:486,517`）；`borderStyle/borderWidth/borderColor` 三个字段无条件显示，仍可编辑。

勾选图形用内联 SVG，不用字体、不用字符：

- 取方框内容区短边 `S = min(width, height) - 2 × checkedPadding`（mm；`checkboxLabel` 的方框恒为 `height × height`，故 `S = height - 2 × checkedPadding`），勾选图形占 `S × S` 的居中正方区域。
- `viewBox="0 0 100 100"`，`preserveAspectRatio="none"` 不产生变形（容器本身是正方），`fill="none"`；`stroke` 与 `stroke-width` 必须写成**标签属性**（`stroke-width = checkedLineWidth(mm) / S × 100`），不能只写 CSS——`export-ofd` 的 SVG 解析只读属性（`marketplace/plugins/export-ofd/src/svg-vector.ts:392-400`）。
- 只用 `<path d="M … L …">` 与 `<rect>`，**不用 `<polyline>`/`<line>`/`<circle>`**：`parseSvgVector` 的 token 正则只认 `g/rect/path/text`（`svg-vector.ts:327`），其它标签会被整条忽略——OFD 出纸只剩方框、丢勾且不报错。
- `stroke-linecap="round"` 可以写：浏览器与 `services/render` 尊重它，`export-ofd` 不解析端点样式，OFD 端降级为平头。这是已知端差，判据只看勾存在、位置、线宽，不看端点形状。
- `check`：`d="M 20 55 L 42 76 L 80 26"`；`cross`：`d="M 25 25 L 75 75 M 75 25 L 25 75"`；`fill`：`<rect x="0" y="0" width="100" height="100" fill="{checkedColor}">`（无描边）。
- 线宽换算只依赖 `mm` 与 `pt`，绝不读字体度量；`S <= 0`（内边距吃掉整格）时不画勾，只画框并记诊断。

`checkboxLabel` 的排版：

- 方框恒为 `height × height`，垂直居中于元素盒；标签占剩余宽度，`labelPosition` 决定先后顺序。
- 间距 = 标签内容为空 ? 0 : `labelGap`。
- 背景色铺满整个元素盒（含标签区域），与 `text` 的背景口径一致；方框另有自己的边框与圆角，因此「拖宽盒子」不会把方框拉成矩形。
- 标签文本沿用 `text` 的 `textStyle` 与 `ellipsis/换行` 判据（`html-generator.ts:466-471`），不引入第二套文本口径。

`canvas` 侧渲染器与出纸同源：盒样式、`S` 的算法、勾选折线点集抽成 `core` 的纯函数（如 `resolveCheckboxBox(opts)` / `CHECKBOX_PATHS`），画布只把结果转成虚拟节点样式，禁止在画布再写一份坐标。

### 6.6 设计器

- 素材台：位于形状组之后，标签走 i18n；拖入三区与形状同路径。
- 属性台：`propertyGroup: 'general'` 之外单列「勾选」分组（勾选样式 / 勾选色 / 线宽 / 内边距 / 圆角 / 是否勾选），`checkboxLabel` 额外「标签位置 / 间距 / 标签内容」。
- 双击：`checkbox` 无文本可编辑，`dblEditableField` 不设；`checkboxLabel` 设 `formatter`。
- 画布显示设计态勾选：遵循 §6.4，`checked` 为字面布尔时直接显示，为表达式时显示空框。
- 画布**不提供点击切换**：`checked` 只经属性台布尔开关写回字面值（写表达式则走表达式输入）；单击仍是选中元素，`checkboxLabel` 双击进标签编辑。纸面「手勾」是打印后由人手填写，不产生任何模型写入。

### 6.7 默认值

| 键 | `checkbox` | `checkboxLabel` |
| --- | --- | --- |
| `width` / `height` | 3.5 / 3.5 mm | 20 / 3.5 mm |
| `borderWidth` | 0.75 pt | 0.75 pt |
| `borderColor` | `#333` | `#333` |
| `checkedStyle` | `check` | `check` |
| `checkedLineWidth` | 0.6 pt | 0.6 pt |
| `checkedPadding` | 0.6 mm | 0.6 mm |
| `checkboxRadius` | 0 | 0 |
| `labelPosition` / `labelGap` | — | `left` / 1.5 mm |
| `formatter` | — | 空（纯框，作者自行填标签） |

默认值变更需同步 `createDefaultOptions` 相关快照测试（`packages/core/src/designer/__tests__/element-capabilities.spec.ts`）与 canvas `__tests__/element-definitions.spec.ts`。

## 7. 表格单元格容器（C）

### 7.1 数据模型与白名单

```ts
// packages/core/src/designer/types.ts:214-270 内新增
children?: PrintElementData[]   // 单元格子元素；不存在 = 旧叶子格
```

- 子元素复用 `PrintElementData`（`types.ts:515-520`），所有选项语义（表达式、边框、对齐、码制、图片 fit）零改动继承。
- `children` 存在即容器模式：忽略本格 `formatter/cellType`；`children: []` 合法（空容器）。
- 白名单为 `TABLE_CELL_CHILD_TYPES`（§4.2）：`text, longText, checkbox, checkboxLabel, barcode, qrcode, image, rect, oval, hline, vline`。禁止 `table`、`flowList`、`pageNumber`、`html` 及任何插件类型（插件渲染拿不到设计器上下文，且引入不可控外部依赖）。
- 子元素 `left/top` 相对**单元格内容区**（已扣 `padding`）；`width/height` 为自身盒尺寸；单位 `mm`，边框 `pt`。内容区宽高按 `max(0, 格宽 - 2 × paddingX)` / `max(0, 格高 - 2 × paddingY)` 计算，padding 吃掉整格时退化为 0，不出现负尺寸。
- 子元素文本只换行/裁切：`textFit` 强制按 `clip` 处理，`autoHeight`/`shrink` 在本容器内被忽略并记诊断（行高固定，任何撑高都会破坏分页预算）。
- 一个单元格的子元素 `id` 在**本格内**唯一；跨格、跨表允许重复，因此禁止用 id 做全局定位（§7.2）。

### 7.2 寻址模型

```ts
interface ElementPath {
  elementId: string            // 顶层元素（表格）
  cell?: { r: number; c: number }
  childId?: string
}
```

规则：

- 顶层元素 → `{ elementId }`。
- 单元格 → `{ elementId, cell: { r, c } }`（与 `TableSelection` 的 0 基行列一致）。
- 子元素 → `{ elementId, cell: { r, c }, childId }`。
- DOM 上 `dataset.cellChild = `${r}:${c}:${childId}``，只作事件来源标记，**不参与 `querySelector` 按 id 定位**。`patchElementDom`（`packages/canvas/src/print-designer.ts:1081-1114`）、框选（`:1353-1359`）、拖拽 ghost（`:1414-1423`）继续只遍历 `store.elements`。
- `DesignerStore` 新增：`resolvePath(path)` 返回 `{ element, cell?, child? }`；`updateAt(path, patch)`、`deleteAt(path)`、`selectPath(path)`。既有 `updateElement/deleteSelected/...` 保持顶层行为不变，内部改走 `resolvePath`，避免两条写路径。
- 选中态新增第四个正交字段 `cellChildSelection: { elementId, r, c, childId } | null`（与 `selectedIds`、`tableSelection` 并列），子元素选中时清空 `selectedIds` 与 `tableSelection`，反之亦然；属性台判定顺序：`cellChildSelection` → `tableSelection` → `selectedElement` → 页面属性。
- 单一事实：`selectedIds` 里**永不**混入子元素 id（今天外部 `select(id)` 能塞进去但 `selectedElement` 返回 null，属既有陷阱，本次一并堵死）。

### 7.3 渲染

**core（`html-generator.ts`）**

1. 把 `renderElement` 的 `switch` 分支体抽成 `renderElementBody(type, el, opts, ctx)` 纯函数（`:522-624` 逐字搬运，不改行为），顶层包装仍由 `renderElement` 负责定位样式、旋转、`data-measure-id` / `data-element-id`。
2. `renderMatrixRows`（`:859-934`）单元格内容分支改为：`cell.children?.length` → 输出

```html
<div style="position:relative;width:100%;height:100%;overflow:hidden;box-sizing:border-box;">
  <div style="position:absolute;left:{mm}mm;top:{mm}mm;width:{mm}mm;height:{mm}mm;">
    ...renderElementBody(...)  <!-- 不带 measure/element 标识 -->
  </div>
  ...
</div>
```

3. 子元素**不输出** `data-measure-id` / `data-element-id` / `data-fit`：`readMeasurements`（`packages/core/src/browser/dom-executor.ts:75-101`）、`readElementRects`（`:144-170`，其中 `:153-155` 会主动跳过带后代的节点）、`applyTextFit`（`text-fit-dom.ts:78-86`）全部按顶层口径工作，不能被嵌套节点污染。
4. 子元素表达式的求值作用域与单元格 `formatter` 同口径（`packages/core/src/render/data-binder.ts:281-350` / `:373-379`）：当前行字段优先 + 数据根可访问；`{pageIndex}` / `{totalPages}` 沿用 `rawFormatter` 的最终趟重算机制。

**canvas（`packages/canvas/src/shell/table.ts`）**

- `TableCtx` 增 `renderChild?: (child: RuntimeElement, cell: { elementId, r, c }) => unknown`，由 `renderDesignElement` 通过 `ElementContentHost.renderChild`（`packages/canvas/src/core/element-definitions.ts:23-37`）注入闭包 `child => renderDesignElement(ctx, child)`。
  - 这样 `table.ts` 不需要 import `elements.ts`，不打破现有单向边；`ShellCtx` 通过闭包间接可用。
  - 不开模块级全局钩子（多设计器实例会互相覆盖）。
- 单元格内容容器与出纸同构：`position:relative`、`overflow:hidden`、子元素绝对定位；子元素外层打 `data-cell-child="r:c:childId"`，不写 `data-el-id` 到可被 `querySelector('[data-el-id]')` 命中的位置。
- 动态数据行的同一格会渲染多份：**只有设计态单实例可交互**（编辑态下按 `designData` 首行渲染），交互命中一律从事件目标向上找最近的 `[data-cell-child]` 并校验当前编辑上下文，不做「按 id 找第一个节点」。
- 选中态：子元素选中时在其盒上叠选框与八个手柄，手柄事件走 `beginResize` 的子元素分支（写回 `updateAt(path, { left, top, width, height })`）。

### 7.4 测量、分页与字号

- 行高仍是 `TableRow.height` 的 min-height 语义，容器内容不参与撑高：子元素绝对定位不进入文本流，`measureTableDom`（`table.ts:805-831`）与 core 表格行高测量结果与今天一致。
- 分页不动算法：`paginateTable` / `buildRowGroups`（`packages/core/src/render/pagination-engine.ts:1133` / `:1552`）只吃行高与 rowspan，子元素不存在于分页输入。
- 字号回写不覆盖子元素：`applyTextFitSizes`（`packages/core/src/print/apply-text-fit.ts:27-50`）只按三区顶层建索引，子元素不产生 `data-fit` 键，因此不会被误写。
- 已知后果（接受并声明）：单元格内文字过多时只裁切，不涨行高；作者要更高内容需自行调行高。

### 7.5 设计器交互

| 动作 | 行为 |
| --- | --- |
| 进入编辑态 | 双击表格中某格（或在属性台点「编辑单元格」）；进入后表格整体不可拖动，单元格显示内边框，Esc / 点击格外面板退出 |
| 拖入 | 从素材台把白名单元素拖到格内 → 直接成为该格子元素，`left/top` 按落点换算为相对内容区 mm；若该格原本有内容（`formatter`/`cellType`），先把原内容**按 `cellType` 迁移成同类型子元素**（见下），再追加新元素 |
| 选中 / 多选 | 单击选中单个子元素（`cellChildSelection`）；框选与多选子元素 v1 不做 |
| 拖动 / 缩放 | 仅格内，超出内容区时几何钳到边界并裁切显示；不提供跨格拖出（跨格用复制粘贴） |
| 删除 | 选中子元素后 Delete 只删该子元素；`children` 变空时保留 `children: []`（容器模式保持，不回退成叶子格） |
| 拖动父表格 | 子元素跟随（相对坐标不变），无需重算 |
| 合并单元格 | 沿用「保留左上角」规则：被覆盖格的 `children` 丢弃前弹确认对话框，确认后一并删除 |

**原格内容迁移映射**（`cellType` → 同类型子元素，不降级、不改语义）：

| `cellType` | 子元素 `type` | 一并搬走的键 |
| --- | --- | --- |
| `text` | `text` | `formatter`、`fontSize/fontFamily/fontWeight/color/textAlign/verticalAlign` |
| `barcode` | `barcode` | `formatter`、`barcodeType/barWidth/barHeight/barQuietZone/showBarcodeText/printerDpi/fit/maxWidth/maxHeight` |
| `qrcode` | `qrcode` | `formatter`、`qrCodeLevel/qrQuietZone/fit/maxWidth/maxHeight` |
| `image` | `image` | `src`（为空时退回 `formatter`）、`fit/fitScale/objectPosition/maxWidth/maxHeight` |

- 子元素几何 = 内容区满幅：`left: 0, top: 0, width: 内容区宽(mm), height: 内容区高(mm)`，新 `id`（`newId()`）。
- 迁移后 `children` 生效即忽略父格 `formatter/cellType`（§7.1），所以在同一次改动里把父格被搬走的键清空，不留两处真源；撤销依赖整份 `pages` 快照（§7.6），不需要反向迁移函数。
- 原格完全为空（无 `formatter`/`src`）→ 不生成子元素，直接 `children: []` 后追加新元素。
- 迁移只发生在设计器写入侧，实现为 `core` 纯函数（如 `cellToChildren(cell, contentBox)`）；出纸侧只认 `children`，不猜迁移，避免两端分叉。

### 7.6 复制、撤销、合并、迁移

- **撤销/重做**：`recordHistory` 深拷贝整份 `pages`（`packages/canvas/src/core/store.ts:539-566`），嵌套 `children` 天然随快照回滚，无需额外逻辑；但必须补测试证明「子元素增删改」可撤销。
- **复制/粘贴**：`paste`（`:472-497`）与 `duplicateSelected`（`:500-506`）过去只重映射顶层 id，现在必须深拷贝并递归重映射子元素 `id` 与 `options.groupId`；`duplicatePage`（`:188-197`）同理，否则跨页复制会出现同 id 子元素（当前顶层也漏，本次一并修）。
- **迁移**：`packages/core/src/designer/utils/migrate.ts` 的 pt→mm 迁移不碰 `children`（子元素本身已是 mm）；旧模板没有 `children`，无需补字段。
- **契约兼容**：`tableCellSchema` 末尾是 `.catchall(z.unknown())`（`packages/contract/src/schema/element.ts:43-51`），今天 `children` 会静默通过但完全不受校验——所以本阶段必须显式加 `children` schema，否则就是「能保存、能过校验、但渲染/体检/MCP 全不认」的脏数据。

### 7.7 契约、体检、MCP

- `tableCellSchema` 增 `children: z.array(cellChildSchema).optional()`；`cellChildSchema` 复用 `createPrintElementDataSchema` 的选项 schema，但 `type` 用 `z.enum(TABLE_CELL_CHILD_TYPES)`，且**不允许**再嵌 `children`（无递归，避免 Zod 循环与分页不一致）。
- 白名单漂移闸门：契约测试断言 `z.enum` 取值与 core `TABLE_CELL_CHILD_TYPES` 逐字相等。
- `inspect.ts`（`packages/contract/src/inspect.ts:66-118`）递归遍历子元素：越界（`left + width > 内容区宽`、`top + height > 内容区高`）报 warning，白名单外类型报 error，重复 `childId` 报 error。
- MCP 边界（本期只读，写入口只剩「整份模板」一条）：
  - 逐元素工具：`collectElements`（`packages/mcp/src/template-operations.ts:31-58`）只读收集子元素，路径写成 `elementId#r:c/childId` 进 summary；`updateElement/moveElement` 命中子元素路径时返回明确错误「单元格子元素本期只读」，不静默忽略。
  - 整份写入工具：`print_apply_open_template` / `print_patch_open_template` / `print_draft_template` 允许携带 `children`，不额外加拒绝逻辑——它们已经过 `validateTemplateJson`（`packages/mcp/src/template-session-tools.ts:208,284`），契约递归校验就是唯一闸门；补一条测试证明「含合法 `children` 的整份写入通过、白名单外类型被拒」即可。
  - 也就是说：只读约束只覆盖「逐元素编辑」，不是「子元素永不入模板」。
- `print_inspect_layout` 走 contract 递归后的结果，自动覆盖子元素。

## 8. 流式列表复合项（D）

### 8.1 已确认决策

| 编号 | 决策 |
| --- | --- |
| D1 | 载体：扩展现有 `flowList`，不新增元素类型；新增可选 `flowItemTemplate`，没有该字段时保持旧文本模式。 |
| D2 | 一个容器绑定一个数组；每次循环生成一个项容器；多个列表用多个 `flowList` 纵向拼。 |
| D3 | 方向由负责排布直接子级的容器持有：`row` 从左到右满列换行；`column` 一项一行。项内部子元素绝对定位，不继承方向。 |
| D4 | 项是固定宽高的小画布；子元素按相对项框的 mm 坐标绝对定位，不随跨列缩放。 |
| D5 | 复合项按 `flowItemWidth` 设计宽度判断跨列，不按文本测量；跨列后项框变宽，子元素不缩放，超出项框裁切。 |
| D6 | 高度模式复用 `flowLayoutMode: 'fixed' \| 'dynamic'`；固定模式截断，动态模式按行分页。 |
| D7 | 项模板 v1 子元素白名单：`text / image / barcode / qrcode / hline / vline / rect / oval`；`longText / html / table / 嵌套 flowList` 不纳入。白名单常量 `FLOW_ITEM_CHILD_TYPES` 由 core 单一导出，contract / canvas / MCP 文档引用同一清单。 |
| D8 | 项模板使用独立编辑态；子元素不进入顶层图层，选中/拖拽/撤销重做在项模板上下文内完成；进出编辑态本身不修改模板 JSON。 |
| D9 | 项本身支持独立背景、边框、圆角，铺满分配到的实际项框。 |
| D10 | 横向列间距复用 `flowGapX`，新增纵向行间距 `flowGapY`；`column` 方向只用 `flowGapY`。 |

### 8.2 目标、非目标与反目标

目标：

1. 在现有 `flowList` 上支持「数组循环 + 复合项模板 + 固定/动态高度」。
2. 项模板内支持文本、图片（含 `.svg` 资源）、条码、二维码、横线、竖线、矩形、椭圆。
3. `row` 方向按 `flowColumns` 排布，按 `flowItemWidth` 自动跨列；`column` 方向一项一行。
4. 固定模式按容器高度裁切；动态模式按行分页，整行移页，不拆项、不拆行。
5. 项级背景、边框、圆角自动铺满实际项框；子元素坐标始终相对项框内容区。
6. 复用现有列表源解析、表达式求值、`textFit`、分页切片、画布属性台和契约校验。
7. 存量模板零迁移：没有 `flowItemTemplate` 时，`flowList` 文本模式行为逐字不变。

非目标：

- `longText`（默认 `textFit=autoHeight`，会撑高项框）、`html`（脚本/样式清洗与三端一致性）、`table`、嵌套 `flowList`。
- 内联可编辑 SVG：v1 只支持形状和 `.svg` 图片资源。
- 项高自动增长：项始终固定高，内容超出由 `textFit` 或 `overflow:hidden` 处理。
- 外层静态容器 + 内层循环子容器：v1 容器本身就是循环容器；静态内容放在容器外。
- 多列表统一分页：v1 每个容器独立分页。
- 项模板内再嵌项模板。

反目标：不绕过契约校验用未知字段承载语义；不引入第三方依赖；不破坏 `core → plugin-kit → canvas → 宿主` 分层；不让新增字段在出纸静默丢失；不为一次性代码提前抽象。

### 8.3 数据模型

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

单位约定：项宽、项高、间距、圆角、子元素 `left/top/width/height` 一律 `mm`；边框宽度 `pt`；不向模板写 `px`；画布 DOM 量测值必须经 `packages/core/src/unit-system.ts` 换算回 `mm` 才能写回模型。

`FlowItemElement` 复用现有元素结构，只限制类型白名单：

```ts
type FlowItemChildType =
  | 'text' | 'image' | 'barcode' | 'qrcode'
  | 'hline' | 'vline' | 'rect' | 'oval'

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

项级样式：`flowItemBackgroundColor` 缺省透明；`flowItemBorderWidth` 缺省 `0` pt，四边同宽；`flowItemBorderColor` 缺省沿用元素边框色或 `#333`；`flowItemBorderRadius` 缺省 `0` mm，四角同值。项框使用 `box-sizing: border-box`；背景铺满边框盒，子元素相对内容盒定位，`overflow:hidden` + 圆角裁切。

### 8.4 排布算法

基础量：

```text
contentWidth = flowContentWidthMm(element.width, flowPadding)
columns      = flowDirection === 'row' ? resolveFlowColumns(flowColumns) : 1
gapX         = flowDirection === 'row' ? resolveFlowGapX(flowGapX) : 0
gapY         = resolveFlowGapY(flowGapY)        // 缺省 0
colW         = (contentWidth - (columns - 1) * gapX) / columns
itemHeight   = flowItemHeight ?? flowRowHeight ?? 8
```

`colW <= 0` 时按 1 列、`gapX = 0` 兜底并记诊断，不输出负宽度。

跨列（仅 `row`）：

```text
if flowAutoSpan !== true:
    span = 1
else if flowItemWidth <= colW:
    span = 1
else:
    span = ceil((flowItemWidth + gapX) / (colW + gapX))
    span = min(span, flowMaxSpan, columns)
```

对应不等式：`span * colW + (span - 1) * gapX >= flowItemWidth`。

边界：

- `flowItemWidth` 缺省取 `colW`，即默认单列。
- `flowMaxSpan` 缺省沿用现有 `resolveFlowMaxSpan` 口径，受 `columns` 上限约束。
- 计算出的 `span > columns` 时钳到 `columns`，并记「项宽超过可分配宽度」诊断。
- `flowAutoSpan !== true` 且 `flowItemWidth > colW`：固定 1 列，记「项将裁切」诊断，不偷偷改用户值。

行排布（`row`，占位式）：

1. 维护当前行剩余列数 `remaining = columns`。
2. 对每个项计算 `span`。
3. 若 `span > remaining`，结束当前行，新开一行，`remaining = columns`。
4. 将项放入当前行，`remaining -= span`。
5. 行内项之间用 `flowGapX`；行与行之间用 `flowGapY`。
6. 末行不补足：最后一行按实际项数排布，剩余列位自然留空；不生成空项框、不拉伸已有项宽。

`column` 方向：每项单独一行；`span = 1`，实际项框宽 = `contentWidth`；忽略 `flowColumns`、`flowAutoSpan`、`flowMaxSpan`；项间用 `flowGapY`。

实际项框：

- `row`：`span * colW + (span - 1) * gapX`；`column`：`contentWidth`；高均为 `itemHeight`。
- `flowItemHeight` 在项模板模式是固定高度，不是旧文本模式的 `min-height` 语义；旧模式仍按 `flowRowHeight` 的最小高撑开。
- `flowItemWidth` 只是跨列需求宽度，不是最终渲染宽度；项框可以更宽，多出区域由项背景/边框铺满，子元素保持左上角坐标，不缩放。
- 子元素超出项框内容区时按自身 `textFit` 或 `overflow:hidden` 裁切。

默认值：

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

### 8.5 数据绑定

入口仍是 `packages/core/src/render/data-binder.ts` 的 `bindFlowListData`，以 `Array.isArray(el.options.flowItemTemplate)` 分流。

**旧文本模式**：`flowItemTemplate` 不存在时完全走现有逻辑，`formatter` 逐项求值，固定模式写 `_flowItems`，动态模式写 `_flowRows`；不为旧模板补任何新字段。

**复合项模式**：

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
   - `_flowItemRows`：动态模式下的排布行，元素为 `{ items: [{ index, span }] }`；固定模式不写。
   - 不再写 `_flowItems` / `_flowRows`，防止旧渲染分支误读；无 `flowItemTemplate` 时也不写任何 `_flowItem*` 字段。
4. 诊断：
   - `flowItemTemplate` 与 `formatter` 同时存在：模板优先，提示「项模板已接管，旧单元模板被忽略」。
   - 候选列表源不唯一：提示显式 `dataSource`。
   - 列表为空：照常输出空实例数组，由渲染阶段决定空容器表现。
   - 诊断写入 `_flowItemDiagnostics`（仅非空时），由属性台展示；不写回设计态 JSON。

内部类型（命名以实施计划为准）：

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

### 8.6 渲染

`packages/core/src/render/html-generator.ts` 的 `case 'flowList'` 继续保留旧分支；仅当 `_flowItemInstances` 存在时走新的项模板渲染。动态切片 `renderFlowListSlice` 与 `paginateFlowList` 同样按 `_flowItemRows` 是否存在分流。

项框：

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

固定模式：

- 容器沿用现有定位、宽、高、`overflow:hidden`。
- 网格：`display:grid`、`grid-template-columns:repeat(N,minmax(0,1fr))`、`column-gap:flowGapX`、`row-gap:flowGapY`、`grid-auto-rows:flowItemHeight`。
- 每个项框按 `span` 写 `grid-column:span k`。
- 超出容器高度的行由 `overflow:hidden` 裁掉，允许出现半行；不因裁切换页。
- 空列表仍渲染空容器框，保留背景、边框和内边距。

动态模式：

- 容器不写死高度，`height:auto`、`overflow:visible`，使用现有 `flowSliceChromeStyle` 的边框、背景、内边距和 `box-sizing:border-box`。
- 每一排项输出一个 `.print-flow-row`，行内用网格排布；行高固定为 `flowItemHeight`，便于测量和分页。
- `flowGapY` 加在行与行之间：同一片内第一行前不加，最后一行后不加；分页切片跨页时，新片第一行前不加。
- 每个分页切片重复容器边框、背景和内边距；切片的 `startFlowRow` / `endFlowRow` 仍是全局行索引。
- 单行高于整页可用高度时，按现有分页口径留在空页并标 `overflow`，不拆项、不拆行。
- 空列表不输出空切片，也不产出只有边框的空白页。

子元素渲染：

- 复用现有 `renderElement` 整壳渲染子元素（不另抽内容助手），由 `RenderCtx.elementKeyPrefix` 提供项内复合键；项框负责外层定位与尺寸，子元素不写页面定位。
- `text` 的 `textFit` 只允许 `clip` / `shrink`；`autoHeight` 在契约层拒绝，渲染层兜底按 `clip` 并提示，防止撑高项框。
- `shrink` 的 `data-fit-key` 使用项模板复合键，例如 `fi|flowId|itemIndex|childId`，不能直接用子元素 `id`：同一个子元素在 N 个项实例里会重复。`flowId` / `childId` 不得含 `|`。
- 项内子元素只输出 `data-fit-key`，不输出 `data-measure-id`：测量结果按顶层元素 id 归一，子元素记录只会成为垃圾条目；前缀 `data-element-id` 还会让最终趟跳过容器自身的落位回读。
- 测量趟把复合键对应的字号写回 `_flowItemInstances[itemIndex].children` 的对应子元素；最终趟用同一键读取 `_fitFontSize`。
- 页码表达式只在渲染趟处理：`renderFlowItemInstance` 对子元素 `rawFormatter` 用 `{ ...pageVars, data: itemCtx }` 重新求值。`withPageNumbers` / `templateReferencesPageNumbers` 不递归项实例（它们只有顶层上下文，递归会用错数据），避免双重求值串值。
- 旧 `flowRowsHtml` 只服务文本模式；新增项模板行输出，避免改动旧输出。

### 8.7 测量与分页

测量：

- 项模板模式下每一行高度固定为 `flowItemHeight`，不随子元素内容撑高。
- 测量趟仍渲染完整的动态列表（所有行、所有项实例），以便子元素 `shrink` 字号能按实际 DOM 宽度/高度求解、`dom-executor` 仍按 `.print-flow-row[data-flow-row-index]` 读取行高、`normalizeMeasurements` 继续把行高写入 `measuredFlowRowHeights`。
- 行高实测值应与 `flowItemHeight` 一致；若测量链路缺行，分页回退到 `flowItemHeight`，不按短数组截断。
- `applyTextFitSizes` 增加项模板复合键解析；**先**处理 `fi|...`，再走现有元素级/单元格级逻辑（现有实现只在元素 id 命中时才 `continue`，顺序反了会把 `fi|...` 当作未知元素 id 静默丢弃）。
- 项模板子元素 `id` 在单个模板内必须唯一；跨项实例允许重复，由复合键区分。

分页（`paginateFlowList`）：

1. 行数据源从 `_flowRows` 改为 `_flowItemRows ?? _flowRows`，旧文本模式行为不变。
2. 行数仍由 `_flowItemRows.length` 决定；空行区间不产出切片。
3. 计算可用高度时，`flowGapY` 计入行间开销：`need(r) = rowHeight(r) + (r > sliceStart ? gapY : 0)`。
4. 当前页放不下 `need(r)` 时，先把已积累的行收片，再换页重试；换页后的第一行不加 `gapY`。
5. 单行高于整页时，仍按现有「留在空页 + overflow」处理；`gapY` 不参与该判断。
6. 尾部让位/最后一行移页逻辑中的 `finalRowsH` 必须把行间 `gapY` 计入，避免最后一页假溢出或假放得下。
7. `flowGapY` 只在同一片内生效；分片边界不补间距。
8. 尾行移页分支中 `sliceRows` 的增减必须按 `need(r)` 换算，不能减裸 `rowHeight`；项模式下测量缺行回落 `flowItemHeight`。

`isDynamicFlowList` 判据不需要改：`type === 'flowList' && flowLayoutMode === 'dynamic'` 对两种模式都成立。

### 8.8 设计器

编辑态：

- 双击 `flowList`：已有 `flowItemTemplate`（含空数组）时进入项模板编辑态；没有该字段时保留现有 `formatter` 弹窗。
- 进入编辑态只切换状态，不写入 `flowItemTemplate`；首个项内子元素添加时才创建数组并记录一次可撤销的历史，退出编辑态不改模板。
- 属性台提供「编辑项模板」按钮；旧模板另提供「转为项模板」入口。
- 进入编辑态后，画布只显示一个项框，隐藏其他项实例；项框尺寸：`row` 取 `flowItemWidth`（缺省单列宽）× `flowItemHeight`；`column` 取容器内容宽 × `flowItemHeight`。
- 画布显示列边界、`flowGapX`、实际跨列宽度参考线；跨列后实际宽度与设计宽度不同时，明确标出右侧/底部留白或裁切区。
- 素材面板只允许拖入白名单类型；`longText / html / table / flowList` 拒绝并提示。
- 子元素坐标用现有 mm 吸附/网格；允许拖出项框，但标「出纸将裁切」警告。
- 项模板子元素不进入顶层图层；编辑态图层树只显示当前项模板的子元素，退出后恢复顶层图层。
- 选中、拖拽、缩放、属性修改、撤销重做都在项模板上下文内完成；N 个虚拟项实例不参与选中和撤销栈。

属性台：

- 方向 `row` / `column`；列数（仅 `row`）；项宽（仅 `row`，提示「跨列需求宽度，实际项框可能更宽」）；项高；横向间距（仅 `row`）；纵向间距（两种方向）；自动跨列、最大跨列（仅 `row`）；项背景、项边框宽度（pt）、项边框色、项圆角（mm）；编辑项模板按钮；显式 `dataSource` 输入（允许留空自动识别，歧义时显示 `_flowItemDiagnostics`）。
- `column` 下隐藏 `flowColumns`、`flowItemWidth`、`flowGapX`、`flowAutoSpan`、`flowMaxSpan`；保留 `flowGapY`、项高和项样式。

预览与提示：

- 非编辑态按测试数据渲染实际项布局；无数据时渲染一个空项框，保证画布可见。
- 画布预览必须与出纸共用 `layoutFlowItems` / `flowSpanWidthMm`，不能另写一份跨列算法。
- 提示项：项宽超过最大可跨列宽度；`flowAutoSpan` 关闭且 `flowItemWidth > colW`；子元素超出项框；项内 `textFit=autoHeight`；`flowItemTemplate` 与 `formatter` 并存；列表源识别歧义。

### 8.9 兼容性与迁移

- 没有 `flowItemTemplate` 的模板：绑定、排布、渲染、分页、画布预览全部保持旧路径；新增字段不参与，旧快照应逐字通过。设计器仅进入/退出编辑态不会创建 `flowItemTemplate`，因此不会触发项模式分流。
- `flowItemTemplate` 存在：`formatter` 不再参与渲染；保留字段用于回退和「转为项模板」。
- `flowItemWidth` 缺省取单列宽；`flowItemHeight` 缺省回落 `flowRowHeight`，再缺省 8mm；不改变旧文本模式的行高语义。
- `flowColumns` 继续保留现有必填契约，`column` 模式忽略该值但仍保留字段，避免静态能力清单与存量模板分叉。
- 既有等分需求文档里的 `flowAxis`、`flowEqualSize` 尚未实现；本设计不实现等分。若两条需求都落地，`flowAxis` 与本设计的 `flowDirection` 合并为一个字段，不保留双字段。
- 「转为项模板」建议：把旧 `formatter` 转成一个 `text` 子元素，坐标 `0,0`，宽高为项框内容区，`textFit='clip'`；保留原 `formatter`，用户可回退。该操作是显式入口且一次可撤销；模板与 `formatter` 并存会触发 `FLOW_ITEM_TEMPLATE_BOTH` 提示。

### 8.10 契约、i18n、MCP、PARITY

契约：

- `packages/contract/src/schema/element.ts`：`flowItemTemplate` 登记到 `STRUCTURED_OVERRIDES['flowItemTemplate']`（该表按 option 键扁平索引，不按元素类型嵌套）；子元素 schema 只允许白名单类型；`flowDirection` 为 `row|column` 枚举。
- 子元素 options 复用 `elementOptionsSchema` 的字段定义，几何必填按子类型走 `ELEMENT_KINDS` 口径（hline 不要求 `height`、vline 不要求 `width`），不做「四键一律必填」。
- `packages/contract/src/kinds.ts`：`flowList` 说明补充项模板与方向；`flowColumns` 必填口径保持不变，`dataSource` 移除必填。
- `packages/contract/src/inspect.ts` 新增诊断并同步 `InspectCode`：
  - `FLOW_ITEM_TEMPLATE_BOTH`：模板与 `formatter` 并存（warning）。
  - `FLOW_ITEM_UNSUPPORTED_TYPE`：子元素类型不在白名单（error）。
  - `FLOW_ITEM_TEXT_FIT_AUTOHEIGHT`：项内 `text` 使用 `autoHeight`（error 或归一化 warning）。
  - `FLOW_ITEM_WIDTH_CLIPPED`：项宽超过可分配宽度或关闭自动跨列（warning）。
  - `FLOW_ITEM_CHILD_OUT_OF_BOUNDS`：子元素超出项框（warning）。
  - `FLOW_ITEM_DUPLICATE_ID`：同一项模板内子元素 id 重复（error）。
  - `FLOW_ITEM_ON_NON_FLOW_ELEMENT`：非 `flowList` 元素携带 `flowItemTemplate`（error）。
- 数值校验：`flowItemWidth/Height` 为正 mm，`flowGapY >= 0`，`flowItemBorderWidth >= 0` pt，`flowItemBorderRadius >= 0` mm；非法值按缺省/0 兜底并报错。
- 旧模板无 `flowItemTemplate` 时，不得因新增字段缺失报错。

i18n：新增属性标签、分组标题、提示文案、诊断文案落在 `packages/core/src/i18n/messages/`；`locale-keys.json` 同步；执行 `npm run i18n:keys -w @worm-print-platform/core`；三语 zh-CN / en-US / th-TH 不得留空或出现裸 key；新增键用语义命名（如 `flow.direction`），存量编号键 `flowList.kNN` 不批量重命名。

MCP：更新 `skills/worm-print/references/topics/mcp-template-schema.md`，补充 `flowDirection`、`flowItemWidth/Height`、`flowGapY`、`flowItemTemplate` 子元素白名单、单位、项样式字段；`print_element_kinds` 不新增类型；`print_draft_template` 的 flowList 选项说明补充项模板；明确 AI 不得生成 `longText / html / table / nested flowList` 作为项模板子元素。

PARITY：`packages/canvas` 原生实现为权威；`packages/canvas/src/vue3` 门面只负责属性透传与事件，不复制项模板编辑 UI。逐字 parity 测试覆盖：旧文本模式输出不变；项模板模式的 fixed/dynamic、row/column、跨列、间距、项样式。

## 9. 冲突裁决与组合规则

| 主题 | 来源分歧 | 裁决 | 理由 |
| --- | --- | --- | --- |
| 样品明细的载体与分页 | 记录网格用 table 固定页组；流式复合项用 flowList 按行分页 | **以记录网格为准**：样品明细主链路用 table，不用 flowList 承载 | 权威来源；表格需要重复表头、格线与纵向合并 |
| `table` 与 `flowList` 的关系 | 记录网格明确「不把 table 与 flowList 任意嵌套」 | 记录网格不进流式项模板；流式列表不进表格单元格 | 避免二级布局与分页，保持两条管线独立 |
| 是否新增通用容器元素 | 复选框文档否决 `cellBox`；流式文档扩展现有 `flowList`；记录网格不新增 `repeat-grid` | 不新增通用容器元素；容器能力分别挂在 `TableCell.children` 与 `flowList.flowItemTemplate` | 复用现有元素模型，避免第三套坐标与分页 |
| 复选框的交付批次 | 记录网格文档写「本期不实现复选框」；合并文档包含复选框设计 | 记录网格阶段**不依赖**复选框；复选框作为独立阶段交付 | 「本期」是交付批次约束，不是能力否决；两能力可独立验收 |
| 容器子元素白名单 | 单元格允许 `longText/checkbox/checkboxLabel`；流式项不允许 | 按容器分别定义（§4.2），不强行统一 | 行高假设不同：表格行固定但有标签需求；流式项 v1 保持最小 |
| 单元格内文本的 `textFit` | 记录网格要求 `shrink` 或 `clip`；单元格容器忽略 `shrink` | 含子元素的样品格只能 `clip`；普通样品格可用 `shrink` 或 `clip`；一律禁止 `autoHeight` | 记录网格的固定行高约束优先；被忽略的 `shrink` 不能作为验收依据 |
| 空数组的输出 | 记录网格输出一页 14 行空网格；流式固定模式输出空框、动态模式无空页 | 各自保留：table 记录网格按一页空网格；flowList 按 fixed/dynamic 现有语义 | 两者是不同元素，空态语义本就不同；table 行为由权威来源确认 |
| 子元素寻址 | 单元格用 `ElementPath`；流式项用 `fi\|flowId\|itemIndex\|childId` 复合键 | 两者都保留，但统一原则：子元素 id 只在容器作用域内唯一，禁止全局 id 定位 | 单元格需要可选中路径；流式项同一子元素跨 N 个实例重复，必须用复合键 |
| `tableMode` | 记录网格文档声明已废弃；流式列表用 `flowLayoutMode` | table 不再以 `tableMode` 作开关；flowList 继续用 `flowLayoutMode` | 两字段属于不同元素，不冲突 |
| 行高语义 | 记录网格每页固定 14 行；流式项固定 `flowItemHeight`；单元格行高固定 | 三者一致：父框几何固定，子元素不撑高 | 同一条测量原则，避免破坏分页预算 |

组合规则：

1. 采样登记表的样品明细 = table 记录网格（A）+ 需要时单元格容器（C）+ 复选框（B）。
2. 任何非表格的重复卡片/清单 = flowList 复合项（D）；它不能包含 table，也不进入 table 单元格。
3. 一个模板可以同时出现多种能力，但它们各自的容器与分页独立，不共享内部运行态字段。
4. 所有能力共享 §3 的单位、分层、同构、契约与 i18n 约束。

## 10. 影响范围与交付顺序

### 10.1 包级影响

| 包 | A 记录网格 | B 复选框 | C 单元格容器 | D 流式复合项 |
| --- | --- | --- | --- | --- |
| `packages/core` | 配置类型、绑定展开、页组分页、诊断 | 两个元素类型、option 键、纯函数、HTML 分支 | `children`、白名单、`ElementPath`、`renderElementBody`、递归绑定 | `flowItemTemplate`、排布、绑定、渲染、分页、复合键 |
| `packages/contract` | 结构 schema、跨字段校验 | `elementTypeSchema`、`OPTION_META`、`STRUCTURED_OVERRIDES` | `tableCellSchema.children`、白名单漂移闸门、体检递归 | `STRUCTURED_OVERRIDES['flowItemTemplate']`、子元素 schema、诊断码 |
| `packages/plugin-kit` | — | 属性台/素材契约引用 | `ElementContentHost.renderChild` 类型、`cellChild` 表达式目标 | `flowItemChild` 表达式目标类型 |
| `packages/canvas` | 属性 UI、组列预览 | 素材卡、渲染器、属性分组 | 编辑态、迁移、`cellChildSelection`、复制/撤销重映射 | 项模板编辑态、属性台、预览参考线 |
| `packages/mcp` | 只读暴露新配置 | 元素清单 | 子元素只读路径与整份写入 | 项模板 schema 文档 |
| `services/render` / `clients/client` | 不实现私有布局，只验证 core 输出 | 同左 | 同左 | 同左 |
| `demos` / 文档 | 扁平样品数组夹具 | 勾选组样例 | 复合单元格样例 | 复合项样例 |

### 10.2 交付顺序

建议四个可独立验收的阶段：

1. **P1 复选框**：为 C 提供可用子元素类型，并先打通三端勾选图形。
2. **P2 表格记录网格**：样品明细主链路；不依赖 P1。
3. **P3 单元格容器**：依赖 P1 的类型已存在；完成寻址、迁移与只读 MCP 边界。
4. **P4 流式列表复合项**：独立于表格链路，可并行，但共享 §4 的容器原则。

每个阶段都必须单独通过 §11 对应矩阵；不把四个阶段的改动塞进一次提交。新模板只应在 browser/render/client 均支持对应能力的版本中启用；旧运行时不得静默按旧语义渲染。

## 11. 测试矩阵与验收

### 11.1 公共闸门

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

改动触及表格分页时，`npm run test:pagination` 与 `npm test -w @worm-print-platform/core` 必须全绿，不得只跑单个局部用例。

### 11.2 记录网格（A）

- core 纯逻辑：0、1、3、4、40、41、42、43、80 条输入的组序、空槽、页组和真实记录数正确；0 条输出 1 页、14 个空行且真实记录数为 0。
- 契约：缺失/非数组数据源、非法记录、格数不匹配、多个 data 行、禁止行类型及禁用分页明确诊断；旧模板没有新配置时行为不变。
- 分页：每页固定 14 个数据行；40 条 14 行，43 条为 14+14 行（第二页 1 条 + 13 空行），80 条为 14+14 行（42+38 条）；组不拆页，表头重复且标签列按页合并。
- 聚合：空占位行不增加真实记录数；首期 record-grid 不允许 `subtotal/summary`。
- 高度：样品格 `autoHeight` 被拒绝；14 行页组超出可用高度时得到明确诊断，不出现 13+1 拆分或无诊断溢出。
- 渲染：A4 PDF 中抽查第一行、第 14 行、跨页首行与末页空槽；关键锚点和格线符合原样。
- 同构：浏览器、render 服务、client 对相同模板和数据产生一致的文本、行数和分页结果。
- 设计器：属性 UI 保存、重开后配置不丢失；画布预览的组列/空槽与出纸数据结构一致。

### 11.3 复选框（B）

- 默认值快照；落纸 HTML 快照（`check/cross/fill` 与空框各一）。
- `checked` 表达式真值表：`true/'true'/1/'1'/'Y'/'是'` 为真，其余及缺字段为假。
- `checkboxLabel` 标签空时 `gap=0`；标签左右位置。
- 契约 strict 校验：`checked: true` 与 `checked: '{x}'` 都合法，`checked: {}` 拒绝。
- `borderStyle: 'none'` 时不输出 border；`backgroundColor` 由本分支输出。
- `export-ofd` 抽一个勾选元素，断言 OFD 对象里**同时**有方框与勾的 path（防标签写错被静默丢弃）。

### 11.4 单元格容器（C）

- 迁移单测：`text/barcode/qrcode/image` 四种 `cellType` 各迁一次，断言子元素类型与键逐项等价、父格已清空。
- 契约：合法 `children` 通过；白名单外类型、重复 `childId`、越界坐标被体检诊断；`children` 不允许递归。
- MCP：含合法 `children` 的整份写入通过校验，白名单外类型被拒；`updateElement` 命中子元素路径返回「本期只读」。
- 交互回归：拖入、格内拖动/缩放、删除、撤销、复制粘贴、合并确认、动态数据行下的设计态单实例。
- 渲染：子元素不带 `data-measure-id`/`data-element-id`；字号回写不污染子元素；表格行高与分页结果与改动前一致。

### 11.5 流式复合项（D）

- `packages/core/src/render/__tests__/flow-list.spec.ts`（扩展）：row 的 1 列、多列、跨 k 列、当前行剩余不足整项下移、`flowMaxSpan` 钳制、`flowColumns` 上限、`flowAutoSpan=false` 固定 1 列；column 一项一行、忽略列数与自动跨列；间距 `flowGapX` 只影响 row、`flowGapY` 行间生效且首行前/末行后不加；边界 `colW<=0`、项宽缺省、项宽超可分配宽度、空模板。
- `packages/core/src/render/__tests__/flow-item-binding.spec.ts`（新建）：显式 `dataSource` 优先且显式键不存在返回空列表；从 `text.formatter` / `image.src` / 码制 `formatter` 自动识别唯一数组键；多候选回退顶层第一个数组并记诊断；每项上下文同时暴露列表前缀与行内字段；模板与 `formatter` 并存时模板优先；旧模式绑定产物不变且无 `_flowItem*` 字段；页码表达式保留 `rawFormatter` 并写入正确项实例；相对图片地址按 `baseUrl` 拼接。
- `packages/core/src/render/__tests__/flow-item-render.spec.ts`（新建）：fixed 的容器裁切、项框样式、子元素 mm 绝对定位、半行裁切；dynamic 的逐行输出、行高、`flowGapY`、切片重复容器边框/背景/内边距；跨列项框变宽、子元素不缩放、超出裁切；空列表 fixed 空框 / dynamic 无切片；项内 `clip/shrink` 与 `autoHeight` 兜底；页码逐页重算；子元素只输出 `data-fit-key`。
- 测量与分页：`measure.spec.ts` 行高写入 `measuredFlowRowHeights`；`apply-text-fit.spec.ts` 复合键写回指定实例、未命中静默跳过；`flow-list-pagination.spec.ts` 整行移页、`flowGapY` 计入预算、跨页首行不加间距、单行超高 overflow、尾行让位、空列表无空页；`dom-executor.spec.ts` 项模板行仍按 `data-flow-row-index` 测量。
- 契约/画布/i18n/MCP：嵌套子元素 schema、白名单、诊断、旧模板兼容；方向切换与 row 专属字段显隐、项宽提示、编辑项模板、图层隔离、撤销重做；`flowItemChild` 表达式目标在 `plugin-kit` 类型层与 canvas 保存分支各有测试；双击有模板进项模板编辑、无模板保留 formatter 弹窗；新增标签/提示有译文无裸 key；MCP schema 快照含 `flowItemTemplate` 与白名单。
- PARITY：旧文本模式输出快照逐字不变；项模板的 fixed/dynamic、row/column、跨列、间距、项样式以 canvas 原生实现测试为准。

### 11.6 三端出纸与手工验收

- 浏览器打印、服务端 PDF、桌面客户端静默打印各跑一份包含 A/B/C/D 的最小样例；客户端一路至少运行 `npm test -w @worm-print-platform/client`，链路未覆盖时在验收记录中写「未验证」。
- PDF 截图/字节校验：勾选位置与线宽、记录网格 14 行与空槽、单元格子元素裁切、流式项跨列与分页切片重复容器一致。
- 手工验收清单：
  1. 旧模板（无新字段）的绑定、渲染、分页、画布预览与改动前一致。
  2. 40 条样品输出 14 行，末行 1 组 + 2 空组；43 条输出两页；0 条输出一页空网格。
  3. 勾选框在 `check/cross/fill`、空框、`borderStyle:none` 下正确；OFD 不丢勾。
  4. 单元格内可放文本 + 条码 + 方框，选中/拖动/缩放/删除/撤销/复制粘贴正常。
  5. 流式项 row/column、跨列、fixed/dynamic、`flowGapY` 分页正确；项内页码逐页正确。
  6. 三端出纸结果一致，无模板 px、无 BOM。

## 12. 风险与遗留决策

### 12.1 已识别风险

- **扁平假设的残余面**：`measure.ts:22`、`apply-text-fit.ts:29-35`、`dynamic-layout.ts:42-68`、`data-binder.ts:137-139`、`element-factory.ts:33-62`、`panels.ts:214-255`、`format.ts:104-110`、`toolbar.ts:12-14` 仍按三区顶层遍历。本次只改必须改的寻址与渲染，其余保持顶层语义并在回归里覆盖；任何需要斜穿这些函数的新功能必须先走同一寻址模型。
- **动态行重复实例**：同一子元素在设计态 `designData` 多行时会渲染多份 DOM。硬约束：交互定位从事件目标向上找 `[data-cell-child]`，不得用 `querySelector` 按 id 找节点；无法满足时宁可只在单实例行渲染子元素，也不许「取第一个命中」。
- **`textFit` 语义收窄**：容器内 `autoHeight`/`shrink` 被忽略；未来若支持，必须先解决分页预算，属独立设计。
- **`rect/oval` 出纸不读 `backgroundColor`**（`html-generator.ts:552-555` 与画布 `shapeStyle` 的 `elements.ts:142-154` 不一致）：本设计不顺手改，另立缺陷任务；`checkbox` 自己的背景色按新分支读取。
- **OFD 端差**：`stroke-linecap`/`linejoin` 不被 `export-ofd` 解析，勾的圆头在 OFD 里退化为平头；勾的存在、位置、线宽必须一致，端点形状不在判据内。若将来要求逐像素一致，再扩该插件的 SVG 子集。
- **MCP 只读边界**：只读 = 逐元素写工具拒绝子元素路径；整份写入走契约校验，允许带 `children`。不要理解成「子元素不能出现在 MCP 写入的模板里」。
- **流式项模板编辑态复杂度**：要接入选中、拖拽、属性台、撤销重做。缓解：复用表格单元格编辑的上下文模式，虚拟项实例不进入顶层命令栈。
- **编辑态高度自愈**：`measureFlowList` 会回写 `options.height`。缓解：编辑态渲染路径不挂探针，并加「进出编辑态 height 不变」断言。
- **嵌套 text shrink 回写**：同一子元素在 N 个项实例里重复，必须用复合键。缓解：`apply-text-fit` 增加专门解析与单测。
- **项内页码重算**：`withPageNumbers` 只有顶层上下文。缓解：项内页码由渲染趟用 `itemCtx` 求值，不扩展 `withPageNumbers`，并加逐页测试。
- **分页间距边界**：`flowGapY` 在切片首尾容易多算/少算。缓解：对首行、末行、跨页首行分别断言。
- **契约嵌套 schema**：`flowItemTemplate` 不是顶层元素，`OPTION_META` 无法表达嵌套结构。缓解：登记到按 option 键扁平索引的 `STRUCTURED_OVERRIDES['flowItemTemplate']` + 独立子元素 schema，避免字符串化 JSON。
- **设计宽度与实际宽度混淆**：`flowItemWidth` 不是最终宽度。缓解：属性台显示实际跨列宽度，编辑态画参考线。
- **三端圆角/边框差异**：Chromium 打印、Electron、PDF 对 `overflow:hidden + border-radius` 的裁切可能有细微差异。缓解：PDF 截图对比，优先使用简单 CSS。
- **空列表语义**：fixed 空框、dynamic 无空页是刻意选择；table 记录网格则是空数组一页空网格。需在属性台分别说明，避免用户混淆。
- **性能**：N 项 × M 子元素会放大绑定与 DOM 测量。沿用现有批量上限；若实测明显退化，再考虑虚拟化测量，不提前抽象。
- **版本门槛**：新模板在旧运行时可能按一项一行或忽略子元素渲染。缓解：模板启用前检查三端版本；旧运行时至少记诊断，不静默。

### 12.2 留给实现者的决定

- `checked` 的真值判定补充哪些字符（当前 `true/1/'是'/'Y'`）。
- `checkboxLabel` 在 `labelPosition` 下的文本对齐默认值。
- 容器编辑态下表格列宽/行高手柄是否仍可用（建议禁用，最小实现）。
- 是否把 `flowItemBackgroundColor / BorderWidth / BorderColor / BorderRadius` 收进嵌套 `flowItemStyle` 对象。当前用扁平字段，契约和属性台更简单；若后续要支持分边/分角，再迁移。
- 「转为项模板」是否进入首个实现批次。建议进入，能显著降低旧模板迁移成本，但不阻塞核心渲染。
- 项内子元素 `rotate`：v1 允许，旋转外接盒超出项框的部分由 `overflow:hidden` 裁切，与其它越界一致，不额外加诊断。
- `flowDirection` 与既有等分需求 `flowAxis` 的最终命名合并时机。二者都未发布前，建议直接统一为 `flowDirection`。
- 记录网格是否在首期支持「每组字段数不同」或「列优先」：当前明确不支持；若业务出现，另立设计。

## 13. 附录

### 13.1 新增字段索引

| 载体 | 字段 | 归属 |
| --- | --- | --- |
| `checkbox` / `checkboxLabel` options | `checked`、`checkedStyle`、`checkedColor`、`checkedLineWidth`、`checkedPadding`、`checkboxRadius`、`labelPosition`、`labelGap` | B |
| `table` options | `tableRecordGrid.leadingCells`、`tableRecordGrid.cellsPerRecord`、`tablePagination.enabled`、`tablePagination.rowsPerPage` | A |
| `TableCell` | `children?: PrintElementData[]` | C |
| `flowList` options | 新增 `flowDirection`、`flowGapY`、`flowItemTemplate`、`flowItemWidth`、`flowItemHeight`、`flowItemBackgroundColor`、`flowItemBorderWidth`、`flowItemBorderColor`、`flowItemBorderRadius`；复用 `flowColumns`、`flowGapX`、`flowAutoSpan`、`flowMaxSpan`、`flowLayoutMode` | D |

### 13.2 术语

- **记录组**：一个样品的多个数据单元格，绑定同一数组项，不可拆。
- **页组**：记录网格中固定 14 个物理数据行组成的不可拆分页单元。
- **容器子元素**：位于单元格或流式项内部的元素，不进入顶层 `elements`。
- **复合键**：流式项内 `fi|flowId|itemIndex|childId` 形式的字号回写键。
- **项模板**：`flowItemTemplate`，流式列表每个循环项的子元素布局。

### 13.3 原始参考与验收

- 原始参考与验收文档：`docs/print-template-requirements/sample-registration-form.pdf`。
- 本文所有版式事实、字段位置、字号与格线最终以该 PDF 为准；文字需求说明 `docs/print-template-requirements/sample-registration-form.md` 仅作辅助。

