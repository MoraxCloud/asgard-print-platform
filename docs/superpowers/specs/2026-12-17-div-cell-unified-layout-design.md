# 布局容器（div）与区块（cell）统一布局设计

> 状态：**owner 已逐项确认，并已完成 2026-12-17 技术评审修订；本次只交付设计文档，不做实施计划。**
> 日期：2026-12-17
> 作者：AI 代理（grilling 会话整理）
> 关联需求：owner 指令「将容器和 cell 升级为内置元素；梳理替代流式列表、采样登记动物类别渲染、采样登记表格网格能力，允许横向和纵向渲染」
> 关联文档：`2026-12-16-cell-unified-container-design.md`（cell 初版）、`2026-12-12-table-grid-cell-design.md`（表格网格行）、`2026-12-14-container-nesting-unified-design.md`（旧容器嵌套）

## 0. 一句话

`div` 是布局容器，`cell` 是最小布局块（组合）；两者升级为完全内置元素，`div` 补齐与 `flowList` 对等的能力，`cell` 收敛为「块内多元素排布 + 组合绑定」，采样登记表的动物类别区改用 `div → cell → checkboxLabel`，样品明细继续使用表格网格行。

## 1. 命名

| 类型 | 中文名 | 说明 |
| --- | --- | --- |
| `div` | **布局容器**（前身 `htmlDiv`，曾用名「HTML 盒子」） | 布局容器，块级、标准盒模型，可含 `cell` 与子 `div`；中文名承接自已移除的 `layoutContainer` |
| `cell` | **区块**（不变） | 最小布局块 / 组合，接收一个对象数据，内含多个叶子元素 |

## 2. 背景与现状盘点

代码事实（master `fee278e`）：

- `cell` / `htmlDiv`（本次更名为 `div`）由 `packages/core/src/designer/plugins/builtin-containers.ts` 以 element plugin 注册；类型不在 `BuiltinElementType` 联合里，contract 单独列为容器类型，canvas 素材台按插件卡展示。
- `cell` 已有：横/纵排布、占位换行、跨列、固定列×行占位、嵌套（深度上限 2）、单向 `autoWidth`、`dataSource` 循环与绑定。
- `htmlDiv` 目前只是 `formatter` 承载 HTML 片段、内容自然撑开的「HTML 盒子」，没有布局能力。
- `flowList` 是内置元素：有列数、跨列、间距、`fixed/dynamic`、动态分页（按行切片、每页重复边框与内边距）、四边内边距；分页引擎只把它当可切片锚点。
- 采样登记表是表格骨架：动物类别区是表格单元格内套 `loopContainer` + `checkboxLabel`（4 行动物类别 + 1 行样品类型，各自独立数据源）；样品明细是 table 的 `grid` 行（前缀列 1、每组 2 格、每页 14 行）。
- `layoutContainer` / `loopContainer` 从未正式上线，`cell` / `htmlDiv` 也是最近两次提交新增、尚未发布。

## 3. 目标 / 非目标 / 反目标

**目标**

1. `cell` 与 `div` 成为完全内置元素：类型联合、能力基线、canvas 内置定义、contract 内置枚举、素材台、属性台、渲染与绑定全部由主轴承担。
2. `div` 成为唯一布局容器：流式自动换行，或按固定列位排布；支持数据循环、固定占位、动态分页与组级边框。
3. `cell` 成为最小布局块：一个组合接收一个对象数据，内部多元素绝对布局或流式排布。
4. 与 `flowList` 能力对等（flowList 保留、不弃用、不改行为）。
5. 采样登记表：动物类别区用新容器渲染；样品明细继续表格网格行。
6. 浏览器、`render` 服务端、`client` 客户端三端同构。

**非目标**

- 不改造 `flowList` 本身，不迁移存量 flowList 模板。
- 不在本期实现「cell 独立替代整张表格」；类似场景优先用表格网格。
- 不做任意深度递归：`div` 链最多 2 个，`cell` 内不允许容器。
- 不为旧容器提供兼容加载或迁移器。
- 不新增第三方依赖；不破坏 `core → plugin-kit → canvas → 宿主` 分层。

**反目标**

- 不让 `cell` 与 `div` 各自实现一套分页。
- 不让表格单元格内的动态内容参与页面级分页。
- 不在渲染时猜测结构；所有循环、方向、占位都由 options 显式声明。
- 不为一次性代码提前抽象。

## 4. 概念模型

```text
页面 / 表格单元格
  ├─ 叶子元素（text / longText / image / barcode / qrcode / checkboxLabel / hline / vline / rect / oval …）
  ├─ cell（可独立存在）—— 组合：接收一个对象数据，内部多个叶子
  └─ div（布局容器）
        ├─ cell
        └─ div（最多再 1 层）
              └─ cell / 叶子？→ 只允许 cell 与 div
```

规则（owner 已确认）：

- `div` 是布局容器，`cell` 的行为由 `div` 管理；有 `div` 时由它决定排布。
- `cell` 可独立存在（页面顶层、表格单元格），相当于「组合」，接收的是一份对象数据。
- `cell` 内不允许再嵌任何容器（不能放 `div` / `cell` / 旧容器 / 表格）。
- `div` 最多 2 层嵌套；`div` 的子级只有 `cell` 与子 `div`。
- 表格单元格内允许嵌套 `div`；`layoutContainer` / `loopContainer` 直接移除。

## 5. 数据模型

### 5.1 div options

| 字段 | 类型 | 缺省 | 说明 |
| --- | --- | --- | --- |
| `left/top/width/height` | mm | 基础盒 | 宽为 0 时填满父内容宽；高为 0 时按内容自适应 |
| `children` | `TemplateElement[]` | `[]` | 子级只允许 `cell` / `div` |
| `direction` | `'row' \| 'column'` | `'row'` | 主轴方向；`column` 时一项一行 |
| `columns` | count | `0` | `0` = 流式自动换行；`>0` = 固定列位模式 |
| `gapX/gapY` | mm | `1 / 0` | 项间距 |
| `wrap` | bool | `true` | 流式模式下是否换行；列位模式恒换行 |
| `autoSpan/maxSpan` | bool/count | `false / 2` | 仅列位模式，单 cell 内容超宽时跨列 |
| `dataSource` | text | — | 声明后 `children` 整体作为循环项模板 |
| `fixedColumns/fixedRows` | count | `0` | 固定占位容量；配置后始终补满 |
| `paginationMode` | `'fixed' \| 'dynamic'` | `'fixed'` | 分页/高度模式；动态模式仅页面顶层生效（与 `cell.childLayout` 分名，避免扁平 `ElementOptions` / `OPTION_META` 撞车） |
| `padding` | mm | `0` | 单值简写；统一走 `resolveContentPadding`，四边可用 `contentPadding*` 覆盖 |
| `borderWidth/borders` | pt | — | 统一走 `resolveElementBorder`（严格 `pt`，禁止旧 `htmlDiv` 的 `mm` 边框） |
| `overflow` | `'hidden' \| 'visible'` | `'hidden'` | 固定外框内的溢出策略 |

### 5.2 cell options

| 字段 | 类型 | 缺省 | 说明 |
| --- | --- | --- | --- |
| `left/top/width/height` | mm | 基础盒 | 最小布局块几何 |
| `children` | `TemplateElement[]` | `[]` | 只允许叶子元素 |
| `childLayout` | `'absolute' \| 'flow'` | `'absolute'` | 块内排布模式：绝对坐标 / 单轴流式排布 |
| `direction` | `'row' \| 'column'` | `'row'` | 仅 `childLayout='flow'` 时生效 |
| `gapX/gapY` | mm | `1 / 0` | 仅 `childLayout='flow'` 时生效（多列/跨列/循环/占位统一收口在 `div`，不在 `cell` 重复提供） |
| `autoWidth` | bool | `false` | 仅流式宿主或独立摆放时按内容结算宽 |
| `maxWidth` | mm | — | `autoWidth` 的封顶 |
| `padding` | mm | `0` | 单值简写；统一走 `resolveContentPadding`，四边可用 `contentPadding*` 覆盖 |
| `borderWidth/borders` | pt | — | 统一走 `resolveElementBorder`（严格 `pt`） |

### 5.3 类型与契约

- `BuiltinElementType` 增加 `'cell' | 'div'`；`ElementType` 随之覆盖。
- `BUILTIN_ELEMENT_CAPABILITIES` 增加两者基线（`title`、`defaultOptions`、`acceptsElementBorder`、`zoneAllowed` 等）。
- contract 的 `elementTypeSchema` 把两者纳入内置枚举，并删除「容器类型是插件类型」的旁路。
- `OPTION_META` 分别登记 `paginationMode`（`'fixed' | 'dynamic'`）与 `childLayout`（`'absolute' | 'flow'`），避免同名异义枚举合并。
- 嵌套深度拆为**两层防线**（见第 9 节）：
  1. **Schema 静态递归上限**（防深层 JSON 栈溢出）：放宽至 `MAX_SCHEMA_DEPTH = 4`，精确覆盖最深合法路径 `tableCell → 外层 div(1) → 分组 div(2) → cell(3) → 叶子(4)`；
  2. **语义规则校验**（`container-rules.ts` + `validateContainerSemantics`）：按宿主类型与祖先链精确校验（`div` 祖先 ≤ 2、`cell` 祖先 = 0、`div` 子级仅 `cell | div`、`cell` 子级仅叶子）。

## 6. 布局算法

### 6.1 div 排布

结算顺序：

1. 绑定：有 `dataSource` → 每条记录克隆 `children` 模板作为 1 个逻辑循环项；无 → 绑定一份静态 children。
2. 占位：固定列/行已配置且 `paginationMode = 'fixed'` → 补空槽至 `fixedColumns × fixedRows`；`paginationMode = 'dynamic'` 不补。空槽按同槽宽 × 项高的空壳占位（若配置组级边框则绘制空边框，不渲染子元素文字与勾选态），空数组与不足容量两种场景口径一致。
3. 排布：
   - 流式（`columns = 0`）：按子项宽高顺序摆放，主轴放不下换行；行高取本行最高项；间距只出现在项之间。
   - 列位（`columns > 0`）：单列宽 = `(innerWidth − gapX×(columns−1)) / columns`；子项占 1 槽，`autoSpan` 打开且内容超宽时可跨槽，最多 `min(maxSpan, columns)`；行满换行。
   - `direction = 'column'`：一项一行，忽略 `columns/autoSpan`。
4. 高度：`paginationMode = 'fixed'` 为作者高度（0 则内容高）；`paginationMode = 'dynamic'` 由分页器按页切片（见第 8 节）。

### 6.2 cell 内部排布与自底向上宽结算

- `childLayout = 'absolute'`（默认）：子元素按自身 `left/top/width/height` 相对 cell 内容盒落位；cell 提供坐标原点、裁剪与边框。
- `childLayout = 'flow'`：单轴紧凑流式排布，仅消费 `direction` + `gapX/gapY`（行内从左到右、列内从上到下，复用 `div` 布局纯函数的单轴子集）。
- **`autoWidth` 自底向上三阶段结算**（彻底废弃旧 `cell.ts` 中漏算方框/边框的简化 `estimateTextWidthMm` 路径）：
  1. **叶子阶段**：先对子元素执行数据绑定与 `resolveElementAutoWidthMm`（统一复用 `render/auto-width.ts`，完整计入 `checkboxLabel` 方框边长、框文间距、边框与内边距）；需要自适应宽度的叶子（如 `checkboxLabel`、`text`）应显式开启 `autoWidth: true`；
  2. **区块阶段**：`cell` 消费子元素结算后的最终 `width` 计算内容宽：
     - `flow + row`：内容宽 = Σ 子元素宽 + `gapX×(n−1)`；
     - `flow + column`：内容宽 = max 子元素宽；
     - `absolute`：子元素右边界最大值（`max(child.left + child.width)`）；
     统一加左右内边距（`resolveContentPadding`）与左右边框（`elementBorderSideMm`），受 `maxWidth` 封顶；空内容返回 `null`，保留作者宽；
  3. **容器阶段**：外层 `div` 消费每个子 `cell` 结算后的宽/高执行流式换行与行高统计。

### 6.3 宽度来源

| 场景 | cell 宽度 |
| --- | --- |
| div 列位模式 | 槽宽（等分），`autoWidth` 不生效 |
| div 流式模式 | cell 自身宽（作者宽或 `autoWidth` 结算值），放不下换行 |
| cell 独立摆放 / 表格单元格内 | 作者宽或 `autoWidth` 结算值 |

## 7. 数据绑定与循环

- **div**：声明 `dataSource` 后 `children` 整体为循环项模板；每条记录用与旧 cell 相同的项上下文（对象展开 + 键名注入 + `$item` 兜底）绑定并产出 **1 个逻辑循环项（占 1 个槽位）**——推荐带 `dataSource` 的 `div` 下放单个模板 `cell` 或子 `div`，若存在多个子项则作为同一逻辑项整体包裹占位，不拍平打散槽位。需要静态与循环混排时拆成多个 `div`。
- **cell**：不再承担数组循环；以当前对象上下文绑定 `children`（`bindNestedChildren(children, data)`）。组合语义就是「一份对象数据 → 一组叶子」。
- 空数组：固定占位已配置 → 渲染空槽；未配置 → 不产出内容。
- 数据源未命中（`undefined`）产出 `warning`（`div.data-source-missing`），解析结果存在但非数组产出 `error`（`div.data-source-invalid`），不静默吞错。

## 8. 分页

- 可切片锚点只有页面顶层的动态 `div`（`paginationMode = 'dynamic'`）。
- `direction = 'row'`：按视觉行切片，行高 = 本行最高子项高；`direction = 'column'`：按项切片，一项即一「行」。
- **行距预算**：`pagination-engine.ts` 累加页内高度时必须计入 `gapY`——本页第 1 行消耗 `rowH`，后续每追加 1 行消耗 `gapY + rowH`，避免页尾行溢出纸面。
- **测量通道与嵌套隔离**：
  - 复用 `flowList` 的测量通道（`measuredFlowRowHeights`），`print/measure.ts` 将 `isDynamicFlowList` 泛化为 `isDynamicFlowAnchor`（覆盖 `flowList` 与顶层动态 `div`）；
  - **仅对顶层动态 `div` 的直接视觉行**输出 `data-flow-row-index`，嵌套子 `div` 严禁输出该属性；`browser/dom-executor.ts` 仅采集归属当前 `[data-measure-id]` 顶层锚点的直属行高，防止扫入子 `div` 造成行高数组污染。
- **子 `div` 原子性与超高兜底**：顶层动态 `div` 内的直接子 `div` 视为不可拆分的原子项随所在行整体换页；若单行或原子子 `div` 超出整页可用高度，沿用 `flowList` 策略在空页强制落位以防死循环并输出诊断。
- 每页重复 `div` 的边框、背景与内边距。
- `cell` 永不被切片；表格单元格内的 `div` 不分页：作为原子内容，超出单元格即裁剪并给诊断。
- `paginationMode = 'fixed'` 一页一框；`paginationMode = 'dynamic'` 不补固定占位（与 `fixedColumns/fixedRows` 互斥并给诊断）。
- 页眉/页脚区只允许 `fixed` 模式；`dynamic` 只允许正文。

## 9. 容器树与嵌套深度

| 宿主 | 允许子级 |
| --- | --- |
| 页面 | 全部内置叶子、`cell`、`div`、`table` 等 |
| 表格单元格 | 叶子元素、`div`、`cell` |
| `div` | `cell`、子 `div` |
| `cell` | 叶子元素（禁止任何容器） |

- `div` 深度按 div 祖先计数：链上最多 2 个。
- `cell` 不参与 div 深度；但 cell 祖先里不能再有 cell。
- `layoutContainer` / `loopContainer` 从 `container-rules`、contract、canvas、demos、文档与测试中整体删除。

## 10. 内置化改造

### 10.1 core

- `designer/types.ts`：`BuiltinElementType` 纳入 `cell` / `div`。
- `designer/element-capabilities.ts`：补两者能力基线。
- `render/data-binder.ts`：cell / div 绑定改为原生分支，按「叶子 `autoWidth` → `cell.autoWidth` → `div` 布局」自底向上结算。
- `render/html-generator.ts`：cell / div 渲染改为原生分派（可抽 `render/html-container.ts` 纯函数）；边框与内边距统一接入 `resolveElementBorder` / `resolveContentPadding`。
- `render/pagination-engine.ts`：新增 div 动态锚点（计入 `gapY` 与子 `div` 原子兜底）；cell 原子。
- `print/measure.ts` 与 `browser/dom-executor.ts`：将动态流式行高通道泛化为 `isDynamicFlowAnchor`，并保证仅采集顶层动态 `div` 的直属视觉行。
- `designer/container-rules.ts`：重写第 9 节规则。
- 删除 `designer/plugins/{layout-container,loop-container,cell,html-div,builtin-containers}.ts` 及其导出、测试。

### 10.2 canvas

- `core/element-definitions.ts`：登记 `cell` / `div` 为内置素材。
- `shell/property-panel.ts`：新增两者属性组：
  - div：几何、方向、列数、间距、换行、跨列、数据源、固定列/行、分页模式（`paginationMode`）、内边距、边框、子元素列表、模板 JSON；
  - cell：几何、排布模式（`childLayout`）、单轴方向/间距、自动宽度/上限、内边距、边框、子元素逐项编辑。
- 画布容器下钻交互（升级现有 `shell/cell-canvas.ts` 为通用容器下钻浮层）：
  - 同时支持 `div` 与 `cell`，顶部提供路径面包屑（如 `单元格 > 布局容器 > 分组容器 > 区块`）支持逐层下钻与返回上级；
  - 区分编辑态：`cell(childLayout='absolute')` 允许子元素自由拖拽与缩放；`div` 与 `cell(childLayout='flow')` 禁用坐标拖拽，改为布局预览 + 顺序调整；
  - 当 `div.width === 0` 或 `height === 0` 时，浮层视口按父容器（表格单元格实际宽/高或父 `div` 内容宽）动态继承基准尺寸，不再硬编码 `60×30`；
  - 支持嵌套深度提示、循环项预览切换。
- 移除旧容器的画布/素材/属性分支。

### 10.3 contract

- `elementTypeSchema` 内置枚举纳入两者，删除容器旁路注释。
- `OPTION_META` 新增 `div` / `cell` 专属字段（`paginationMode` 与 `childLayout` 分立）与 `children` 结构化覆盖。
- 深度校验拆分为 `MAX_SCHEMA_DEPTH = 4`（静态防爆栈）+ 按类型语义规则（`div` 链 ≤ 2、`cell` 子级只允许叶子、`div` 子级只允许 `cell | div`）。
- `kinds.ts` 的 `ContainerElementType` 临时联合删除。

### 10.4 i18n

- 新增/更新 `div`（布局容器）、`cell`（区块）标签、属性组、诊断文案；全部走 `core/i18n`。

### 10.5 生态插件、MCP、demos 与文档

- `marketplace/plugins/export-xlsx`：更新 `src/extract.ts`，移除 `htmlDiv` 分支，补充对 `div` / `cell` 绑定后 `children` 与循环项的递归文本提取，保证采样登记表等模板导出 Excel 不丢失容器内数据。
- `packages/mcp`：同步 `getElementKinds()` / Schema 工具说明，更新 `div` / `cell` 构图约束并清除旧容器说明。
- 重写 `demos/templates/template-sampling-form-nested.json` 等使用旧容器的模板。
- 更新引用旧容器的设计文档、README 与技能资料（保留历史文档原文者加「已废弃」标注）。

### 10.6 与「插件同权」规则的关系

`AGENTS.md` 要求新元素走插件双注册表。本次 owner 明确选择「完全内置」，属于对该规则的显式豁免：`cell` 与 `div` 是渲染管线与契约的核心原语，内置在 `core` / `canvas` 主线维护；第三方扩展仍走 `plugin-kit` 双层注册表，不受影响。设计文档记录豁免理由，实施时在 PR 描述中同步说明。

## 11. 采样登记落地

### 11.1 动物类别区（`div` + `cell`）

结构：

```text
表格单元格
└─ div（外层，direction=column，纵向堆叠各分组行）
   ├─ div（第 1 组：种/蛋/肉，direction=row，dataSource=animalTypesRow1）
   │  └─ cell（flow 模式，autoWidth=true）
   │     └─ checkboxLabel
   ├─ div（第 2 组：猪/种猪/仔猪/育肥猪/商品猪，dataSource=animalTypesRow2）
   ├─ div（第 3 组：鸡/鸭/鹅/鸽子/野鸟，dataSource=animalTypesRow3）
   ├─ div（第 4 组：奶牛/其他牛/羊，dataSource=animalTypesRow4）
   └─ div（样品类型，dataSource=sampleTypes）
```

- 外层 `direction=column` 控制分组纵向；内层 `direction=row | column` 控制组内标签横/纵，即 owner 确认的「组内标签方向」。
- 内层 `dataSource` 绑定该组数组，`children` 为项模板 `cell`（`childLayout='flow'`, `autoWidth=true`）；`cell` 内放 `checkboxLabel`（显式配置 `autoWidth=true`），按「叶子 → 区块 → 容器」自底向上结算真实宽（含方框与间距）。
- 两层 div 恰好用满嵌套上限；cell 内不再有容器；整条路径深度为 4，满足 `MAX_SCHEMA_DEPTH = 4` 与语义规则。
- 固定标签与数据驱动同时支持：无 `dataSource` 时静态摆放，有 `dataSource` 时按数组循环。

### 11.2 样品明细

- 继续使用表格网格行：前缀列、每组 K 格、固定/动态每页行数、表头每页重复、表格边框全部不动。
- `div + cell` 组合的「记录网格」最小集（`div` 负责循环、横/纵填充、固定占位与组级边框，`cell` 负责单条记录的组模板）作为独立能力落地并有单测，不在本模板中替换表格网格。

### 11.3 验收锚点

- 动物类别区出纸可见分组与组内方向切换；标签宽随文字自适应。
- 样品明细 40 条样例的分页、空槽与表头重复不变。
- 浏览器 / render / client 三端文本、行数与分页一致。

## 12. 单位、同构与安全

- 模板与纸面几何一律 `mm`，字号/边框一律 `pt`（`div` 与 `cell` 统一走 `resolveElementBorder` 与 `resolveContentPadding`，彻底移除旧 `htmlDiv` 的 `mm` 边框）；CSS px 只出现在设计器交互层的 DOM 量测与外壳装饰，写回模型前经 `unit-system.ts` 换算。
- 排布、占位、分页全部是 `core` 纯函数，三端共用；不做 DOM 实测决定列宽（分页行高除外，沿用 `flowList` 的测量通道并隔离嵌套子 `div`）。
- `div` 不再注入原始 HTML；原始 HTML 仍走 `html` 元素（AI 生成面封禁）。cell/div 的结构化 children 不构成注入面。

## 13. 诊断

| 代码 | 级别 | 检测阶段 | 条件 |
| --- | --- | --- | --- |
| `div.placeholders-in-dynamic` | warning | contract 静态 + core 运行时 | `paginationMode='dynamic'` 同时配置固定列/行，占位被忽略 |
| `div.dynamic-in-table-cell` | warning | contract 静态 + core 运行时 | 表格单元格内的 `div` 配置动态模式，按 `fixed` 处理并裁剪 |
| `div.dynamic-in-zone` | error | contract 静态 | 页眉/页脚区使用 `paginationMode='dynamic'` |
| `div.depth-exceeded` | error | contract 静态 | `div` 祖先链超过 2 个 |
| `div.invalid-child` | error | contract 静态 | `div` 的 `children` 出现非 `cell`/`div` 元素（如直接放叶子或表格） |
| `cell.container-child` | error | contract 静态 | `cell` 的 `children` 出现任何容器类型 |
| `cell.depth-exceeded` | error | contract 静态 | `cell` 祖先中已有 `cell` |
| `div.data-source-missing` | warning | core 运行时 | `dataSource` 存在但数据中未命中（`undefined`） |
| `div.data-source-invalid` | error | core 运行时 | `dataSource` 存在且命中值，但解析结果不是数组 |
| `cell.overflow` | info | core 运行时 | 表格单元格内 `cell`/`div` 内容超出并被裁剪 |

## 14. 测试矩阵

- core 纯逻辑：流式/列位排布、方向、换行、跨列、固定占位（含空槽形态）、空数据、项上下文（含多子项逻辑单元）、自底向上 `autoWidth` 结算（含 `checkboxLabel` 方框+间距）、`absolute/flow`。
- 分页：row 按行切片、column 按项切片、`gapY` 页内高度预算、每页重复边框/内边距、顶层动态 `div` 嵌套子 `div` 时的测量隔离与原子超高兜底、表格单元格内不切片；`npm run test:pagination` 全绿。
- 契约：类型枚举、`paginationMode`/`childLayout` 独立枚举、`MAX_SCHEMA_DEPTH = 4` 与按类型深度规则、非法组合诊断、旧容器字段被拒绝。
- canvas：素材台入口、属性台读写、通用容器下钻浮层与路径面包屑、`absolute` 与 `flow` 编辑态隔离、`width/height=0` 父尺寸继承、嵌套提示、循环预览。
- 生态与导出：`export-xlsx` 递归提取 `div`/`cell` 文本项单测（覆盖采样登记动物类别区）；`mcp` 种类清单与 Schema 同步校验。
- 三端同构：同一模板与数据在浏览器 / render / client 的文本、行数、分页边界一致。
- 采样登记：动物类别方向切换；样品明细回归不变。
- 强制回归：`npm run build`、`npm test`、`npm run test:pagination`、`npm run test:table-compat`（A1–A6 全绿）、`npm test -w @worm-print-platform/core`、`npm test -w @worm-print-platform/canvas`、`npm test -w @worm-print-platform/render`、`npm test -w @worm-print-platform/client`；若改动触及 PDF/OFD 导出或服务端出纸链路，同步执行 `npm run export:lab`。

## 15. 决策记录（owner 已确认）

| # | 决策 | 结论 |
| --- | --- | --- |
| O1 | 内置化范围 | `cell` + `div`（不含旧容器） |
| O2 | 替代 flowList 口径 | 仅能力对等；flowList 保留、不弃用、不改行为 |
| O3 | cell 落位 | 表格单元格可内嵌；后修正为 div 是布局容器，cell 在其下 |
| O4 | 动物类别「横/纵」 | 组内标签方向，保留语义分组 |
| O5 | 明细网格「横/纵」 | 记录填充方向：一行多组 / 每组一行 |
| O6 | 表格与 cell 分工 | 表格管外框与表头，cell 管网格区并自画边框 |
| O7 | 内置化实质 | 完全内置：绑定、渲染、属性台搬入主线 |
| O8 | 单元格内分页 | 不分页，原子裁剪 + 诊断 |
| O9 | cell 宿主 | 可独立存在；cell 是组合，接收一个对象数据 |
| O10 | 嵌套规则 | div 最多 2 层；cell 内不允许容器嵌套 |
| O11 | 循环单元 | 同时支持 `cell` 与子 `div` |
| O12 | cell 内部布局 | `absolute` / `flow` 双模式，默认 absolute |
| O13 | div 排布 | 默认流式换行；`columns > 0` 切固定列位 |
| O14 | 固定占位 | 配置固定列/行时始终补满；动态模式不补 |
| O15 | 旧容器 | 直接移除，不做兼容与迁移 |
| O16 | div 内容模式 | 纯布局容器，移除 formatter 注入 |
| O17 | 采样登记交付 | 动物类别用 div + cell；样品明细继续表格网格 |
| O18 | 属性台范围 | 完整档：子元素逐项编辑、嵌套提示、模板 JSON、循环预览 |
| O19 | 分页归属 | 仅 div；cell 永不被切片 |
| O20 | 动物类别结构 | 外层 div（column）→ 分组 div（row）→ cell → checkboxLabel |
| O21 | 宽度口径 | 列位模式 cell = 槽宽；流式模式 cell = 自身宽（含 autoWidth） |

### 15.1 技术评审修订记录（2026-12-17）

| # | 修订项 | 结论 |
| --- | --- | --- |
| R1 | 消除 `layoutMode` 同名异义 | `div` 改用 `paginationMode: 'fixed' \| 'dynamic'`，`cell` 改用 `childLayout: 'absolute' \| 'flow'` |
| R2 | Contract 双层嵌套防线 | 静态 Schema 递归上限放宽至 `MAX_SCHEMA_DEPTH = 4`（覆盖采样登记 4 层合法路径），语义规则继续按类型精确约束 |
| R3 | 自底向上 `autoWidth` 结算 | 明确「叶子（`auto-width.ts`）→ 区块 → 容器」三阶段顺序，采样登记 `checkboxLabel` 显式开启 `autoWidth: true` |
| R4 | 动态 `div` 分页与测量隔离 | 泛化 `measuredFlowRowHeights` 通道、仅顶层动态 `div` 直属行打标、`gapY` 纳入页高预算、子 `div` 原子超高兜底 |
| R5 | 补齐生态与强制验收面 | 补 `export-xlsx` 递归提取、`mcp` 同步，以及强制回归 `npm run test:table-compat`（及触及导出时的 `npm run export:lab`） |
| R6 | 画布容器下钻浮层 | 升级 `cell-canvas` 为通用容器下钻浮层：面包屑导航、`absolute`/`flow` 编辑态隔离、`width/height=0` 父尺寸继承 |
| R7 | 口径与铁律对齐 | 统一 `resolveElementBorder`（`pt`）/ `resolveContentPadding`（`mm`）；修正 §11.2 主语为 `div + cell`；明确多子项循环占 1 槽与空槽形态 |
| R8 | 收窄 `cell(flow)` 边界 | `cell(flow)` 仅保留单轴 `direction + gapX/gapY`，多列/跨列/循环/占位全部收口在 `div` |
| R9 | 诊断表补全 | 新增 `div.invalid-child`、`div.data-source-missing`，并标注 `contract 静态` / `core 运行时` 检测阶段 |

## 16. 后续

- 本文件只定设计，不包含任务拆分、里程碑与工时；实施计划另立文档。
- 属性台控件级细节、i18n 键名、诊断文案最终措辞属于实施细节，在计划阶段逐项落表。
