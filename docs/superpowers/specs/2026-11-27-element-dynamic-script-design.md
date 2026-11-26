# 元素级用户动态脚本：五方案对比与实测

日期：2026-11-27
状态：仅技术方案（含实测结果），未改动任何产品代码

## 1. 意图与背景

用户希望新增一种**由用户编写、只作用于当前元素渲染行为**的动态脚本，可控制该元素的显隐、颜色、字号等全部属性，并且必须兼容现有分页引擎。

参照 `2026-11-26-table-diagonal-header-design.md` + `2026-11-26-diagonal-header-print-test-report.md` 的工作方式：先把可选方案列全，再用同一份真实模板与真实管线做 spike 实测，最后以量化表格给出对比与推荐，并回写结论。本次照此执行，共列入 5 种方案、完成 10 组端到端渲染与 1 组两趟一致性专项。

## 2. 目标 / 非目标 / 反目标

**目标**

1. 用户脚本能控制单个元素（及表格单元格/行）的 `display`、`color`、`fontSize` 等属性，且语义可扩展到 `ElementOptions` 的全部键。
2. 脚本与元素一一绑定，不引入跨模板共享状态。
3. 隐藏或改尺寸后，测量趟与分页结果同步重算，续页不出现空白占位、不错位。
4. 三端（浏览器预览 / 服务端 PDF / 客户端静默打印）对同一模板与数据产出一致。
5. 默认关闭、宿主显式放行；脚本失败/超时降级渲染，不拖垮任务。

**非目标**

- 不做完整 JS 运行时 / IDE（不引入 Monaco、CodeMirror、`isolated-vm`）。
- 不做模板按路径动态 `import` 脚本（服务端红线不变）。
- 不在本期实现表格动态列（另立独立项）。
- 不改变 `text` / `table` / 插件元素的既有默认行为。

**反目标（出现即失败）**

- 测量趟与最终趟因脚本产生不同尺寸，导致分页错位。
- 脚本未经放行即可执行，或获得 Node API / 任意网络能力。
- 脚本抛错导致整张纸静默缺内容且无诊断。

## 3. 现状约束（决定方案边界的事实）

| 事实 | 影响 |
|---|---|
| 管线是两趟：`bindData → 测量趟 → paginate → 最终趟 → PDF`（`packages/core/src/print/pipeline.ts:222-295`） | 分页预算来自测量趟 DOM；属性改动必须在两趟都可见，或只在一处确定性固化 |
| `bindData` 是表达式主求值时机，三趟共用同一份 `bound` | 绑定期过滤/改值后，分页重算免费获得；但 `pageIndex/totalPages` 此时无值 |
| `options.visible`、`styler`、`rowStyler` 是空壳：契约放行、画布只挂 class、出纸端 0 处消费 | 接线成本低，但语义需重新定义 |
| 表达式引擎是白名单 AST（`lexer → parser → evaluator`），非 `eval`；设计端与出纸端函数集不一致 | 纯表达式方案零沙箱风险；原生 JS 方案必须显式放行 |
| 表格单元格走 `RenderCell` 白名单（`makeRenderRow`），漏登记即“设计器生效、出纸静默缺省” | 任何新单元格属性必须同时改白名单与 `OPTION_META` |
| 行标识两趟不对称：测量趟 `<tr data-row-index>`，最终趟没有（本次实测确认） | in-page 脚本若按行定位，最终趟缺少锚点，必须补输出 |
| 服务端 Playwright 与客户端 Electron 驱动不同，但共用 core 管线 | DOM 层方案两端语义一致，PDF 字节级 parity 需实现后另验 |

## 4. 被测五方案

| 编号 | 方案 | 注入阶段 | 脚本形态 | 两趟一致性策略 | 是否需改 core |
|---|---|---|---|---|---|
| A | 声明式属性表达式（绑定期求值并覆盖） | `bindData` | `visibleWhen / colorWhen / fontSizeWhen` 纯表达式 | 一次求值写入 `bound`，两趟共享 | 需（模型 + 契约 + 绑定） |
| B | 接线 `styler` + 出纸端 CSS 注入 | `html-generator` 输出期 | 对象字面量表达式 | 两趟都注入同一段 style | 需（样式求值 + 注入） |
| C | 元素级 in-page JS 脚本（两趟 controller） | 页面 DOM | 用户原生 JS，`ctx.element` 真实 DOM | 两趟都执行；禁页码依赖 | 需（脚本通道 + 放行） |
| D | 沙箱脚本预计算属性补丁表 | 绑定前 preflight | 受限 JS，返回纯 JSON 补丁 | 补丁固化后两趟确定性应用 | 需（preflight + 应用） |
| E | 宿主侧预处理模板 JSON | `prepareDocument` 之前 | 宿主自定义脚本 | 直接改模板，两趟天然一致 | 否 |

## 5. 测试环境、用例与口径

- **模板**：A4 竖版，顶部徽章 `badge`（`状态徽章-DYNBADGE`）+ 跟随探针 + 60 行动态明细表，稳定产出 2 页；表头 10mm、数据行 8mm。
- **脚本语义（5 方案实现同一组效果）**：① `urgent===true` 才显示徽章；② 金额 `<0` 徽章标红 `#d0021b`，否则绿 `#008000`；③ 徽章字号 `urgent?18:10pt`；④ 金额列负数标红；⑤ `amount===-7` 的行隐藏。
- **数据**：`urgent=true` / `urgent=false` 两组，各 60 行。
- **链路**：真实 core 管线 + 真实系统 Chrome（与 render 服务同一 driver 路径），最终 HTML 经 `page.pdf()` 出 PDF，`pdfjs-dist` 抽取文本，`getComputedStyle` 读取计算样式。
- **指标**：显隐 = PDF 文本是否含 `DYNBADGE`；颜色/字号 = 计算样式；分页 = `pageLayouts.length` 与 PDF 页数；行效果 = 数据行数 / 隐藏数 / 标红数；一致性 = 依赖页数的脚本在测量趟与最终趟取到的字号。

> 说明：这是对 5 种**落点机制的等价原型**验证，未改产品代码；结论用于选型，不替代实现后的三端验收。

## 6. 量化结果

### 6.1 `urgent=true`（页数 2/2，徽章应显示）

| 方案 | PDF 含徽章 | display | color | fontSize | 数据行数 | 隐藏行 | 标红行 | HTML 字节 |
|---|---|---|---|---|---|---|---|---|
| **A** | ✅ | block | `rgb(208,2,27)` | 24px（18pt） | 59 | 0（已剔除） | 30 | 31,697 |
| B | ✅ | block | `rgb(208,2,27)` | 24px | 60 | 1（`display:none`） | 30 | 31,379 |
| C | ✅ | block | `rgb(208,2,27)` | 24px | 59 | 0 | 30 | 34,319 |
| **D** | ✅ | block | `rgb(208,2,27)` | 24px | 60 | 1 | 30 | 31,379 |
| E | ✅ | block | `rgb(208,2,27)` | 24px | 59 | 0 | 30 | 30,495 |

### 6.2 `urgent=false`（页数 2/2，徽章应隐藏）

| 方案 | PDF 含徽章 | display | 数据行数 | 隐藏行 | 标红行 | 说明 |
|---|---|---|---|---|---|---|
| **A** | ❌ | 元素不存在 | 59 | 0 | 30 | 绑定期剔除，不进测量/分页 |
| B | ❌ | `none` | 60 | 1 | 30 | 元素仍留在 DOM，`display:none` |
| C | ❌ | `none` | 59 | 0 | 30 | controller 改 DOM |
| D | ❌ | `none` | 60 | 1 | 30 | 补丁表统一应用 |
| E | ❌ | 元素不存在 | 59 | 0 | 30 | 宿主过滤 |

`隐藏行条目07` 在 10 组结果的 PDF 文本抽取中均为 `False`，即 5 方案都正确把该行从出纸结果中去掉；A/C/E 是物理剔除，B/D 是 `display:none`。

### 6.3 两趟一致性专项（C 类脚本依赖“页数”）

| 趟次 | `.print-page` 数 | 徽章字号 |
|---|---|---|
| 测量趟 | 1 | 13.3333px（10pt） |
| 最终趟 | 2 | 29.3333px（22pt） |

页数 2。结论：依赖 `pageIndex/totalPages` 的脚本在两趟取值不同，会直接造成测量与出图字号不一致 —— 这类逻辑只允许放在仅最终趟执行的钩子里。

### 6.4 跨端函数集实测

| 表达式 | 出纸 `safeEval` | 设计端 `safeEval` |
|---|---|---|
| `FORMAT(1.2345)` | ERR | `1.23` |
| `NOW()` | ERR | `2026-11-26` |
| `IF(1>0,1,2)` | `1` | `1` |
| `ROUND(1.234,2)` | `1.23` | `1.23` |

结论：A/B/C/D 四类“脚本进表达式”的方案都必须先做函数集对齐，否则会出现“设计器能写、出纸报错”。

## 7. 逐方案发现

1. **A（声明式绑定期求值）**：显隐最彻底 —— 元素在 `bindData` 阶段被剔除，测量 DOM、分页预算、最终 HTML 三处都不再出现，无需改分页引擎。注意实现时必须改 `options._renderRows`（`bindData` 产物），只改 `tableRows` 不出纸（本次原型踩过这个坑，正是“白名单事故”的复现）。
2. **B（`styler` + CSS 注入）**：复用已登记字段，改动面最小；两趟注入后计算样式正确，隐藏行 `display:none` 不撑高，分页页数与 A 一致。代价是用户要写对象字面量，且“条件样式”与“布局显隐”语义混在一个键里，隐藏元素仍留在 DOM 与图层面板。
3. **C（in-page JS controller）**：JS 表达力最强，可直接改真实 DOM。但实测发现**最终趟 `<tr>` 没有 `data-row-index`**，脚本无法按行定位；本次原型为保证公平，额外把行标识补进最终 HTML —— 这应作为实现该方案的硬前置。两趟一致性完全靠“禁用页码依赖”的约定维持，风险最高。
4. **D（沙箱预计算补丁表）**：脚本只在 preflight 跑一次、返回纯 JSON 补丁，core 只接收数据不执行脚本，安全边界最干净；两趟对同一份补丁天然一致。代价是补丁协议要自己设计（目标定位、行定位、属性白名单），表达力受限于补丁结构。
5. **E（宿主侧预处理）**：零核心改动、当天可用，结果与 A 等价。但设计器不可配、不可预览，每个宿主各写一份脚本且口径会漂移，只适合过渡或 demo。

## 8. 对比总表

| 维度 | A 声明式 | B styler/CSS | C in-page JS | D 沙箱补丁 | E 宿主预处理 |
|---|---|---|---|---|---|
| 属性覆盖完整性 | 强（通用 Options） | 中（CSS 可表达） | 强（任意 DOM） | 中（补丁白名单） | 强 |
| 分页自动重算 | 强 | 强（display:none 不占位） | 中（需两趟一致） | 强 | 强 |
| 两趟一致风险 | 低 | 低 | **高** | 低 | 低 |
| 沙箱安全 | 强（表达式白名单） | 强 | 弱（需显式放行） | 强（脚本不进 core） | 取决于宿主 |
| 设计器可配/可预览 | 需接线 | 需接线 | 需接线 | 需接线 | **无** |
| 三端口径一致性 | 强 | 强 | 中 | 强 | 弱 |
| 实现成本 | 中 | 低 | 高 | 中 | 低 |
| 页码相关逻辑 | 禁用 | 禁用 | 仅最终趟 | 禁用 | 宿主自管 |

## 9. 结论与推荐

**首选 A：声明式属性表达式 + 绑定期求值**。理由：分页重算免费获得、批量按份天然生效、复用现有表达式心智、沙箱风险为零，且与 `2026-11-25-expression-element-visibility-design.md` 推荐的落点一致。字段名建议沿用 `visibleWhen / colorWhen / fontSizeWhen`，并扩展为通用的 `dynamic?: Record<string,string>`（键为 `ElementOptions` 属性名，值为纯表达式），以覆盖“所有属性”。

**次选 D：沙箱预计算补丁表**。适合 A 表达不了的行级/跨属性联动（如“前 N 行标红、其余隐藏”）；脚本只在 preflight 执行，安全边界与两趟一致性都最好。建议作为同一特性的“高级模式”，与 A 共用补丁落点。

**有条件保留 C**：仅当宿主显式放行 `allowElementScript` 时启用，必须遵守：两趟都执行、禁用 `pageIndex/totalPages`、最终趟补 `data-row-index`、超时降级。

**不推荐作为主方案**：B（语义混杂、隐藏元素残留在 DOM）、E（设计器不可配、三端口径漂移）。

## 10. 推荐方案的实施落点

**阶段 0 · 前置**
- 统一设计端与出纸端函数集（实测 `FORMAT/NOW` 仅设计端可用），增加三端一致性测试。
- 补 `registerRenderFunction` / 未知函数硬失败（见 `2026-11-20-custom-function-validation-design.md`）。

**阶段 1 · 模型与契约**
- `packages/core/src/designer/types.ts`：`ElementOptions` 加 `dynamic?: Record<string,string>`（显式声明 `visibleWhen/colorWhen/fontSizeWhen` 也可）。
- `packages/contract/src/option-meta.ts`：登记新键（漏登记会触发 `Record<OptionKey, Meta>` 漂移闸门）。
- `packages/contract/src/schema/element.ts`：schema 显式化，避免 `unknownKeys` 误报。

**阶段 2 · 绑定期求值（核心）**
- `packages/core/src/render/data-binder.ts`：`bindElement` 先求 `visibleWhen`（falsy 剔除），再逐键求 `dynamic` 覆盖 `options`；表格在 `bindTableData` 后对 `_renderRows` / `_dataRowCtx` 应用行级补丁。
- 校验禁止 `pageIndex/totalPages`；求值异常按“显示 + 原值”处理，避免误隐藏。

**阶段 3 · 设计态**
- `packages/canvas/src/shell/property-panel.ts`：「动态」分组加表达式输入框，复用表达式编辑器。
- `packages/canvas/src/shell/elements.ts` 与表格画布按 `designData` 求值，提供显式预览开关。
- `packages/core/src/designer/utils/binding-registry.ts` 登记新字段。

**阶段 4 · MCP / 文档 / 测试**
- `packages/mcp/src/tools.ts` 的 `print_check_expression` 支持新键。
- 测试：三端同模板同数据一致；隐藏元素不进测量/最终 DOM 与分页布局；下方元素上移；批量每份独立；存量模板零变化；跨函数集不误报。

## 11. 风险与待验证

| 风险 | 应对 |
|---|---|
| `pageIndex/totalPages` 绑定期无值（实测两趟字号 10pt vs 22pt） | 绑定期方案禁用；页码逻辑只走“最终趟”通道 |
| `_renderRows` 白名单事故 | 新字段同时进 `makeRenderRow` 白名单与 `OPTION_META`，测试锁住 |
| 设计/出纸函数集不一致（实测 `FORMAT/NOW`） | 阶段 0 对齐，作为硬门槛 |
| CSS 隐藏元素残留在 DOM / 图层面板 | 定义产品口径：设计态置灰标记，出纸态仅 A/D 物理剔除 |
| 插件元素与 `repeatOnEveryPage` / `fixed` / 跟随区交互 | 过滤后 `paginate` / `collectFollowMemberIds` 自动重算，需测试覆盖 |
| 本次只跑 Chromium 链路 | 实现后按表格斜线头报告做法补 Electron `printToPDF` 与服务端 `/render/pdf`，做 PDF 操作符级 parity |
| 沙箱脚本超时/抛错 | preflight 超时即跳过补丁，使用原模板渲染并产出诊断 |

## 12. 复现与产物

实验脚本与原始数据位于 `/private/var/folders/39/6rt7hq197qgf52v6_xv8p1gc0000gn/T/opencode/dyn-script-test/`：

- `run.ts`：5 方案原型 + 两趟一致性专项（真实 core 管线 + 系统 Chrome）；
- `results.json`：10 组渲染 + 一致性专项的完整原始数据；
- `run.log`：运行日志（含每组 `[RUN]` 进度）。

复现命令（仓库根目录）：

```bash
NODE_PATH=$PWD/node_modules npx tsx /private/var/folders/39/6rt7hq197qgf52v6_xv8p1gc0000gn/T/opencode/dyn-script-test/run.ts
```

函数集实测命令：

```bash
NODE_PATH=$PWD/node_modules npx tsx -e "import {safeEval as r} from '@worm-print-platform/core'; import {safeEval as d} from '@worm-print-platform/core/designer'; console.log(String(r('NOW()',{})), String(d('NOW()',{})))"
```
