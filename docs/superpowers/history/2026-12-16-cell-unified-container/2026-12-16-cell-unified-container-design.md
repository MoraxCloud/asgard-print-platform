# 区块（cell）统一容器设计

日期：2026-12-16
状态：owner 已确认 O1–O4 并追加 HTML div 元素；进入正式实现
确认记录（2026-12-16）：O1 保留「固定列数 + 固定行数」；O2 嵌套深度上限临时取 2（后续优化）；O3 旧 `layoutContainer`/`loopContainer` 先标记 deprecated；O4 循环动态宽度按单向（宽度）结算；追加 `htmlDiv` 元素，行为特性与 HTML 一致。
作者：WP主持人
关联需求：owner 2026-12-16 群聊指令「推翻现有代码布局；cell 是一个支持多个元素的基础容器，支持循环、嵌套、流式列表操作、与文本元素一样的动态宽度」

## 0. 命名

- 中文名：**区块**（全称「区块容器」）。
- 类型名：`cell`。
- 命名理由：
  - 「区块」短、可组合（「嵌套区块」「循环区块」读得通），排版语境下用户有直觉。
  - **不用「单元格」**：那是表格内 `TableCell` 的既有中文名，会和本概念混淆。
  - 不用「容器」单独命名：仓内已有 `layoutContainer`/`loopContainer`，统一后它们都收敛成 `cell`，不再保留。

## 1. 意图与背景

owner 明确要求推翻当前容器布局。现状盘点（master `b961dcf` 之后）：

- 三套分裂模型：`layoutContainer`（静态基础容器）、`loopContainer`（循环容器）、`TableCell.children`（单元格容器），各自有独立的类型、白名单、绑定与渲染分支。
- `flowList` 已有：方向 `row/column`、列数、间距、跨列 `autoSpan`、占位换行、`fixed/dynamic` 两种高度模式、按行分页，但循环项是纯文本；其「复合项模板」设计（`2026-12-09-loop-container-design.md`）未实现。
- 文本类元素的动态宽度已生产化：`auto-width.ts` 的 `resolveElementAutoWidthMm` / `resolveTextAutoWidthMm` / `resolveCheckboxAutoWidthMm`，口径为「固定构件 + 内容估算宽 → `settleAutoWidthMm`，受 `maxWidth` 封顶」。

本设计把以上能力收敛为**唯一一种元素 `cell`**：它既是一个能装多个基础元素的容器，又能在数据上循环、能嵌套同类、复用流式列表的排布操作，并且自身宽度可像文本一样按内容结算。

## 2. 目标 / 非目标 / 反目标

**目标**

1. 一个 `cell` 同时具备五项正交能力：多元素承载、循环、嵌套、流式排布操作、动态宽度。
2. 以 `cell` 一种类型取代 `layoutContainer` / `loopContainer` / `TableCell.children` 三套模型；新模板只写 `cell`。
3. 循环支持横向与纵向；嵌套有固定深度上限；排布复用现有 `flowList` 的列数、跨列、间距、占位换行、`fixed/dynamic` 与分页口径。
4. 动态宽度复用 `auto-width.ts` 的结算公式与 `estimateTextWidthMm` 估算口径，三端（浏览器/render/client）同构。
5. 无数据时仍按固定数量渲染区块（保留上一轮「固定列出」要求，见开放项 O1）。
6. 旧模板可迁移；迁移前后出纸结果一致。

**非目标**

- 不保留 `layoutContainer` / `loopContainer` 作为独立类型（它们收敛为 `cell` 的能力配置）。
- 不在一期做单元格 `TableCell` 与 `cell` 的彻底合并（表格格子仍是 `TableCell`，但允许其 `children` 中出现 `cell`）。
- 不做任意深度递归；不做区块内脚本/样式。
- 不新增第三方依赖；不破坏 `core → plugin-kit → canvas → 宿主` 分层。

**反目标**

- 不靠渲染时猜测决定结构；能力全部由 `cell.options` 显式声明。
- 不为一次性代码提前抽象；算法只服务本需求。

## 3. 数据模型

```ts
interface CellOptions {
  // 基础几何（mm）
  left: number; top: number; width: number; height: number

  // ① 多元素承载：基础容器，可放多个叶子或 cell
  children: CellChild[]

  // ② 循环：声明后 children 按 dataSource 逐项重复
  repeat?: {
    dataSource: string                 // 顶层数组键；只认显式键
    direction?: 'row' | 'column'       // 缺省 row
    itemWidth?: number                 // mm；缺省 = 单列宽
    itemHeight?: number                // mm；column 或 wrap 时必填
    gapX?: number; gapY?: number       // mm
    wrap?: boolean                     // 是否换行，缺省 false
  }

  // ③ 流式排布（复用 flowList 口径，作用于 children / 循环项）
  direction?: 'row' | 'column'         // 缺省 row
  columns?: number                     // 缺省 4（row 生效）
  gapX?: number; gapY?: number
  autoSpan?: boolean; maxSpan?: number // 跨列
  layoutMode?: 'fixed' | 'dynamic'     // 缺省 fixed

  // ④ 动态宽度（复用 text 口径）；true 时 width 由内容结算
  autoWidth?: boolean
  maxWidth?: number                    // mm，封顶

  // 通用
  padding?: number                     // mm
}

type CellChild = LeafElement | CellElement   // CellElement 即 type:'cell'
```

约束：
- `repeat` 不存在：`cell` 是静态基础容器，`children` 只渲染一份。
- `repeat` 存在：`children` 作为项模板，按数组逐项深拷贝绑定；`direction/wrap` 决定横/纵循环。
- `autoWidth=true`：`width` 由「固定构件 + 内容自然宽」结算，受 `maxWidth` 封顶；不回写作者填写的 `width`。
- 嵌套：`children` 可含 `cell`，深度上限 `MAX_CELL_DEPTH=2`（owner 确认「临时，需要优化」）。

### 3.1 HTML div 元素（`htmlDiv`）

owner 追加：「增加一个 HTML 的 div 元素，行为特性与 HTML 一致」。

- 中文名：**HTML 盒子**（类型 `htmlDiv`），与 `cell` 平级的页面顶层元素。
- 语义：`options.html`（原始 HTML 片段）原样注入一个真实 `<div>`，遵循标准 HTML/CSS 盒模型行为——块级流、正常文档流、宽高/内外边距由 CSS 决定、内容自然撑开、可嵌任意标签。
- 与现有 `html` 元素的区别：现有 `html`（`case 'html'`）是「数据绑定后的一段裸 HTML 字符串」；`htmlDiv` 明确是「一个 div 容器元素」，行为与浏览器 `<div>` 一致（块级、盒模型、正常流），不是任意标记注入面。
- 数据绑定：`html` 支持 `{字段}` 表达式按数据求值（`bindElement` 现有语义）；三端（浏览器/render/client）同源输出。
- 安全：延续现有 `html` 的信任边界（owner 显式放置，非 AI 生成面）；不做脚本执行。

## 4. 能力正交与优先级

五项能力彼此正交，按固定顺序结算，避免互相踩踏：

```text
1) 内容绑定：repeat 存在 → 逐项克隆 children 并绑定；否则绑定一份 children
2) 自然宽结算：autoWidth=true → 由内容自然宽算出 width；否则用作者 width
3) 排布：direction/columns/gapX/gapY/autoSpan → 得到每个区块/子元素的 (left, top, span)
4) 高度与分页：layoutMode=fixed → 固定高裁切；dynamic → 按行分页
5) 渲染：递归输出 children（含嵌套 cell）
```

## 5. 核心算法（纯函数，无 DOM）

### 5.1 区块自然宽（动态宽度）

复用 `settleAutoWidthMm` 与 `estimateTextWidthMm`，与文本同源：

```text
fixed   = 左右边框(mm) + 左右内边距(mm) + (循环时单个项盒固定构件)
content = 单行内容自然宽：
          静态：max(children 绝对定位右边界) 或 子元素文本估算宽之和
          循环 row：Σ(itemWidth) + (n-1)*gapX   （n = 一项一行时的可见项数）
          循环 column：max(itemWidth)
natural = fixed + content
width   = maxWidth>0 ? min(natural, maxWidth) : natural
```

边界：`maxWidth < fixed` 时取 `fixed`（与文本一致，固定构件优先）；空内容返回 `null`（保持作者固定宽）。

### 5.2 多元素承载

`children[*]` 以内容区左上角为原点绝对定位（mm）；外层 `overflow:hidden`；`zIndex` 决定同宿主叠放次序。

### 5.3 循环（横/纵）

- `direction='row'`：按 `columns` 排布，`autoSpan` 决定是否跨列，占位式换行（不拆项）。
- `direction='column'`：一项一行，忽略 `columns/autoSpan`；项高取 `itemHeight`。
- `wrap`：是否在固定外框内继续排下一行；外框宽高不变。
- 容量：`columns = floor((innerW+gapX)/(itemWidth+gapX))`；`rows = wrap ? floor((innerH+gapY)/(itemHeight+gapY)) : 1`；`capacity = columns*rows`。
- 无数据：按 owner 确认的「固定列数 + 固定行数」渲染固定数量空项（O1）——循环方向下用 `fixedColumns × fixedRows` 作为占位数量；静态 cell 用 `children` 原样渲染，不额外补空项。

### 5.4 嵌套

`children` 含 `cell` 时递归同一套算法；深度 > `MAX_CELL_DEPTH` 拒绝并诊断；`ElementPath` 沿用 `relation:'children'` 逐段寻址。

### 5.5 分页

`layoutMode='dynamic'` 时复用 `paginateFlowList`：按排布行切片、逐行测量、切片重复容器边框/背景/内边距；`fixed` 时作为原子页元素裁切。

## 6. 推翻与迁移

- 新增 `cell` 类型 + 插件；`layoutContainer` / `loopContainer` 标记为 deprecated，仍可加载但渲染时映射为等价 `cell`：
  - `layoutContainer` → `cell{ children, repeat:undefined }`
  - `loopContainer` → `cell{ children:itemTemplate, repeat:{dataSource,wrap,itemWidth,itemHeight,gapX,gapY}, direction:wrap?'row':'column' }`
  - `TableCell.children` → 保留，但元素可为 `cell`。
- 迁移发生在载入规范模板前（`migrate`），渲染器不改模板。
- 存量模板零迁移路径：无新字段的模板渲染 HTML 逐字不变。

## 7. 契约 / 设计器 / 三端

- contract：`elementTypeSchema` 加 `cell`；`STRUCTURED_OVERRIDES` 增加 `children`/`repeat` 递归 schema；漂移闸门复用单一叶子白名单。
- 设计器：素材台只显示 `cell` 与叶子；双击 `cell` 进入编辑态；属性台分组承载五项能力；动态宽度开关与 `maxWidth`。
- 三端：`cell` 绑定/渲染/分页全部为 core 纯函数，浏览器/render/client 共用；不引 DOM 测量决定宽度。

## 8. 测试矩阵

- 模型/契约：合法嵌套、深度上限、非法字段归属、无新字段模板兼容。
- 动态宽度：与 `resolveTextAutoWidthMm` 同口径；`maxWidth` 封顶；`maxWidth<fixed` 固定构件优先；空内容返回 null。
- 循环：row/column、wrap 开关、容量、无数据固定项、逐项上下文。
- 嵌套：多层递归、深度拒绝、路径寻址。
- 排布：columns/gapX/gapY/autoSpan/占位换行/fixed/dynamic。
- 三端：同一模板 HTML/PDF/client 一致。
- 强制回归：`npm run build`、`npm test -w core`、`npm run test:pagination`、`npm test -w contract|canvas`、`npm run test -w render`、`client` 测试。

## 9. TDD 可行性 spike

见 `packages/core/src/render/cell-feasibility.test.ts`。在正式实现前用可执行断言验证 §5 的核心口径自洽、且能直接复用现有 helper。spike 中的 `*Spike` 是设计算法的临时投影，不是生产实现。

## 10. 决策记录（owner 已确认 2026-12-16）

- **O1**：保留「固定列出、无数据也渲染」；口径为**固定列数 + 固定行数**。循环无数据时渲染 `fixedColumns × fixedRows` 个占位空项。
- **O2**：嵌套深度上限**临时取 2**，后续需要优化（放开前需补深度自适应/路径稳定性设计）。
- **O3**：旧 `layoutContainer`/`loopContainer` **先标记 deprecated**（保留可加载与渲染，不再新建，择期物理删除）。
- **O4**：循环时的动态宽度按**单向宽度**（只结算宽，不结算高）结算。
- **追加**：新增 `htmlDiv` 元素，行为特性与 HTML 一致（见 §3.1）。
