# 元素等宽／等高循环（list 集合驱动）设计

日期：2026-11-27
状态：待评审（仅方案，不含实现）

## 意图与背景

用户希望「一个元素按 list 集合循环」：传入一个数组，每个数据项渲染成一个单元，横向排布时**等宽**、纵向排布时**等高**；`list` 的长度决定单元数量，宽／高由元素框和项数严格均分。

现状盘点（与斜线表头一样，四层都没有原生通道）：

- 已有 `flowList`（流式列表）元素：`core/src/render/flow-list.ts` 用 `grid-template-columns:repeat(N,minmax(0,1fr))` 做**用户指定列数**下的列均分；`data-binder.ts:139-171` 已实现「formatter 对数组逐项求值 → `_flowItems`/`_flowRows`」，列表源由 `detectFlowListKey`／`resolveListSource` 三级解析。但单元只输出 `<div class="print-flow-cell">${esc(text)}</div>`，**只支持文本**，且「等高」只是 `grid-auto-rows:minmax(Hmm,auto)` 的最小高语义，不是按项数等分元素高度。
- 表格的 data 行按 list 展开（`data-binder.ts:190-250`），是表格内部的渲染行为，不是独立元素循环。
- 表达式层（`lexer.ts`/`parser.ts`/`evaluator.ts`）没有 `foreach`：`for/while` 是保留字、禁止方法调用，数组逐项消费**必须在绑定层做**。
- 没有「任意元素 × list 项」的展开器，也没有块内嵌子元素机制。
- `pagination-engine.ts:41,44` 的动态列表判据写死 `type === 'flowList'`；新增独立 type 会自动失去现成分页能力。

本次做**原生能力**：扩展现有 `flowList`，让它同时支持「横向等宽循环」与「纵向等高循环」，设计器可配置、画布可预览、出纸可打印，三端一致。

## 目标 / 非目标 / 反目标

**目标**

1. 新增轴向与严格等分开关：`flowAxis: 'row' | 'column'`、`flowEqualSize: boolean`、`flowGapY: number(mm)`，缺省值保持存量行为不变。
2. `row + flowEqualSize=true`：**列数 = list 长度**，每格宽 = `(框宽 - (N-1)×gapX) / N`，严格等宽。
3. `column + flowEqualSize=true`：**行数 = list 长度**，每格高 = `(框高 - (N-1)×gapY) / N`，严格等高。
4. list 集合沿用现有数据契约：`printData` 中的数组，经 `dataSource → fields[0].dataSource → 顶层第一个数组` 解析；`formatter` 是每项一求值的单元模板（如 `{drugs.name} {drugs.spec}`），不新增入参形态。
5. 长文本不得撑破等分格：单元必须 `min-width/min-height:0`、`box-sizing:border-box`、`overflow:hidden`（测试报告已证明缺一不可）。
6. 契约校验、i18n（zh/en/th）、PARITY、测试补齐。

**非目标**

- 循环任意子元素（条码／二维码／图片／表格／插件元素）——本期单元内容仍为文本，理由见「Approaches」。
- 表达式层新增 `foreach`／`for` 语法；双轴同时循环（N×M 网格）。
- 改变现有 `flowList`、`table` 的任何缺省行为（存量模板零迁移）。
- 「用多张图片／多个独立元素手工拼版」作为替代交付。

**反目标**

- 不绕过契约校验用未知字段承载语义。
- 不引入第三方依赖；不破坏 `core → contract → plugin-kit → canvas → 宿主` 分层。
- 不让新增字段在出纸静默丢失（`data-binder.ts` 的字段白名单口径）。

##  Approaches（已决策）

### 模型层：为什么不新增元素 type

| 方案 | 做法 | 代价 | 取舍 |
|---|---|---|---|
| A 数据管道预展开 | 绑定阶段把一个元素复制成 N 个虚拟元素，各自算 `left/top/width/height` | 虚拟 ID、选中/撤销重做、编组、测量趟、JSON 往返全部要重做；「一个元素」变成 N 个元素 | 否 |
| B 新增 type（如 `loopList`） | 13 类枚举 + contract enum + capabilities + element-definitions + 工具箱/图层/属性台 + PARITY + MCP `kinds` + 技能文档全部同步；且失去 `pagination-engine` 里写死的 flowList 分页判据 | 高 | 否 |
| **C 扩展 `flowList` 增加轴向/等分字段** | 复用已验证的 `detectFlowListKey`/`resolveListSource`/`_flowItems`/`_flowRows`/`flow-list-slice`；只新增三个 option 与两处 CSS 网格生成 | 低 | **选它** |

### 绘制层：为什么选 CSS Grid

测试报告对横向、纵向各测六种 CSS 布局手段。结论：**Grid** 与 Flex 在加防护后都能做到 0% 离散、100% 填充、跨 0.5×/1×/2× 稳定；选 Grid 而非 Flex／百分比／绝对定位／table 的理由：

- 现有 `flowGridStyle()` 已是 Grid，沿用一套布局引擎，设计器与出纸不用维护两套坐标算法；
- 绝对定位要在三端重复 `(框宽-(N-1)×gap)/N` 的物理换算，且长文本溢出时三端裁切口径易分叉；
- `table-layout:fixed` 因 `border-spacing` 的边缘间距只填充 **95.12%（横向）／89.41%（纵向）**，无法严格吃满元素框；
- 无防护的 `repeat(N,1fr)`／`flex:1 1 0`（缺 `minmax(0,1fr)`／`min-width:0`）遇到长文本会**离散 601.7%、填充 142.9%、最大格 180.74mm**（容器仅 160mm），这是必须写进实现的硬约束。

### 单元内容：为什么只循环文本

单元格渲染入口在 `renderElement` 的 switch（`html-generator.ts:464-604`），嵌套元素没有虚拟子元素契约，牵动测量、分页、选中与插件分派三端。本期只把 `formatter` 对每项求值成文本，与现有 flowList 完全一致；任意元素循环另立需求。

##  数据模型

`packages/core/src/designer/types.ts` — `ElementOptions` 新增（全部可选，缺省不改变存量）：

```ts
/** 循环轴向：row=横向等宽循环（缺省，兼容现有流式列表）；column=纵向等高循环 */
flowAxis?: 'row' | 'column'
/** 严格等分：true 时单元数 = list 长度，宽/高由元素框按项数均分；false 走现有列数/行高口径 */
flowEqualSize?: boolean
/** column 轴纵向间距（mm）；缺省 0（row 轴继续用 flowGapX） */
flowGapY?: number
```

设计决定：不改写 `flowColumns`／`flowRowHeight` 的语义。`flowEqualSize=true` 时两者在属性台隐藏、在渲染端忽略，避免存量模板「列数 4」被 list 长度 11 悄悄覆盖。`flowAutoSpan`／`flowMaxSpan` 在等分模式下同样忽略（列数=项数时跨列无意义）。

`packages/contract/src/option-meta.ts`：`flowAxis` 登记 enum `['row','column']`、`flowEqualSize` 登记 bool、`flowGapY` 登记 mm 组。三者都是扁平字段，不进 `STRUCTURED_OVERRIDES`。

##  数据绑定与渲染中间层

`packages/core/src/render/data-binder.ts` — `bindFlowListData()`（139-171）：

- 列表源解析与逐项求值完全不变：`itemCtx(item) = {...data, ...item, [key]: item}`；`formatter` 内 `{drugs.name}` 的 `drugs` 指向**当前项**。
- `flowAxis==='column'` 时 `_flowRows` 构造成「每项一行、每行一格」，`row` 轴维持现有 `layoutFlowList` 排布；两轴的 `_flowItems` 均为求值后的文本数组。
- `makeRenderRow()` 的白名单口径不变（新增的是元素 option，不是单元格字段）。
- `flowEqualSize=true` 时不需要把计算结果写回 option：CSS 用 `calc((100% - (N-1)*gap)/N)` 或 `repeat(N,minmax(0,1fr))` 由浏览器结算，三端一致。

##  出纸渲染

`packages/core/src/render/html-generator.ts` — `renderElement` 的 `case 'flowList'`（538-571）与 `flowGridStyle()`（`core/src/render/flow-list.ts:255-266`）：

- `row + 等分`：列数取 `list.length`（忽略 `flowColumns`），输出
  `display:grid;grid-template-columns:repeat(N,minmax(0,1fr));column-gap:Gmm`。
- `column + 等分`：输出
  `display:grid;grid-template-columns:1fr;grid-template-rows:repeat(N,minmax(0,1fr));row-gap:Gy mm`；容器高度取元素框高 `height`（不再由内容撑开）。
- 两轴单元统一下发 `min-width:0;min-height:0;box-sizing:border-box;overflow:hidden;white-space:nowrap`（长文本走 `textFit` 既有的截断／缩小口径；本期不做省略号以外的裁剪）。
- 两段 HTML 必须走 `esc()`，与现有文本单元格同口径。
- **互斥**：`flowEqualSize=true` 时全部项必落在一个框内（单元缩小、文字裁切），不与 `flowLayoutMode:'dynamic'` 的逐行分页叠加；属性台给出提示。要分页请关掉严格等分，用现有动态模式。

##  设计器

`packages/canvas/src/shell/flow-list.ts`：`renderFlowListElement()` 同步两轴网格与单元防护样式；设计态仍用 `flowListCells()` + `DEFAULT_DEMO_DATA` 求值，不预演裁切（与出纸同口径）。

`packages/canvas/src/shell/property-panel.ts`（流式列表分组，`propertyPanel.k266` 起）：新增「循环轴向」「严格等分」「单元纵向间距 (mm)」三行；等分打开时隐藏「每行列数／行高／跨列」并常驻提示「每格由数据项数均分，过长文字将被截断」。双击仍走 `formatter` 表达式编辑器，不改事件形状。

`packages/canvas/PARITY.md`：流式列表条目补一句轴向/等分字段与隐藏规则，保持与 Vue 3 轨逐字 parity。

##  契约校验

`packages/contract/src/schema/element.ts`：`elementOptionsSchema` 由 `OPTION_META` 派生，登记即生效；`inspect.ts` 的「flowList 缺 flowColumns 报错」在 `flowEqualSize=true` 时跳过（等分模式不需要列数）。

##  i18n 与同步文档

- `packages/core/src/i18n/messages/shell-zh.ts` / `shell-en.ts` / `shell-th.ts`：从 `propertyPanel.k329` 起连续分配新键（当前最大 `k328`），三语同键；新增后跑 `npm run i18n:keys -w @worm-print-platform/core` 重生成 `locale-keys.json`。
- 仅当引入新诊断文案时同步 `zh-CN.ts` / `en-US.ts` / `th-TH.ts`。
- `skills/worm-print-platform-mcp/references/template-schema.md`：flowList 字段表补三行。

##  测试

| 层 | 文件 | 覆盖点 |
|---|---|---|
| 契约 | `contract/src/__tests__/validate.test.ts`、`inspect.test.ts` | 新 enum 合法值；等分模式缺 `flowColumns` 不报错；非法 `flowGapY` 拒绝 |
| 纯算法 | `core/src/render/__tests__/flow-list.spec.ts` | 两轴网格样式串、N 取 list 长度、gap 钳制、防护声明齐全 |
| 绑定 | `core/src/render/data-binder.test.ts` | `flowAxis:'column'` 生成 N 行单格 `_flowRows`；逐项求值不丢 |
| 出纸 | `core/src/render/html-generator.test.ts`、`__tests__/flow-list-render.spec.ts` | `repeat(N,minmax(0,1fr))`、`grid-template-rows`、长文本 `esc()`、两趟一致 |
| 设计器 | `canvas/src/shell/__tests__/flow-list.spec.ts` | 轴向切换、等分开关隐藏列数、提示文案 |
| 分页 | `core/src/render/__tests__/flow-list-pagination.spec.ts` | 等分模式不进分页切片；动态模式不受影响 |

##  验收

1. `git diff` 审查：命名、包边界、类型约定，确认无无关重构。
2. `npm run build`；按改动范围跑 `core` / `contract` / `canvas` / `render` workspace 测试。
3. 设计器实测：拖入 flowList → 绑定 list → 切「等高/严格等分」→ 改间距 → 保存 → 重开 → 预览，确认往返一致；列表长度从 3 改到 11，格数随之变化且始终等宽/等高。
4. 出纸实测：同一模板走浏览器、客户端、服务端三端 PDF，单元文本坐标步长一致（本次 spike 已验证浏览器=服务端 93.0pt，客户端待补）。
5. `npm run test -w @worm-print-platform/render`（涉及出纸管线）。

##  风险与待验证

- 严格等分 + 长文本：单元被裁切是已知限制（测试报告量化：无防护会撑到容器 113% 宽；有防护则截断）。本期不做自适应字号，属性台须提示。
- N 过大时单元尺寸接近 0：建议沿用 `FLOW_MAX_COLUMNS=12` 的提示档位，纵向建议 ≤ 20 行，不硬拦。
- 三端一致性：本次 spike 覆盖浏览器 + 服务端；客户端 Electron 环境本次无可用二进制，需在实现阶段按斜线报告的三端操作符对比法补验。
- 新增 option 漏登记 `OPTION_META` 会导致 `tsc` 失败；漏进契约会 strict 校验报错——按上文清单逐处同步。

##  留给实现者的决定

- `flowGapY` 缺省取 `0`（建议，避免纵向意外留白）还是沿用 `flowGapX`。
- 等分模式下属性台「每行列数」是隐藏（建议）还是改为只读显示「由数据项数决定」。
- i18n 键号从 `propertyPanel.k329` 起；若已被占用顺延到空闲段。
