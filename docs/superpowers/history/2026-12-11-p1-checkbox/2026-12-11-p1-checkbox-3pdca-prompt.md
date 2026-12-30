# P1 复选框（单类型 `checkboxLabel` · 兼容 `checkbox`）· 三轮 PDCA 实施提示词

> 用途：① 供主持人组织各角色讨论「无风险部分」的范围与切分；② 讨论收敛后，Part B 可直接作为实施提示词交给执行 agent。
> 依据：`docs/superpowers/history/2026-12-10-sample-registration-unified/2026-12-10-sample-registration-unified-design.md`（定稿 v1.1）§3、§6、§10.2、§11.1、§11.3、§11.6、§12；`tasks.md`；仓库 `AGENTS.md`。
> 语言与单位约定沿用仓库规则：一律简体中文；几何/间距/圆角用 `mm`，字号/边框/线宽用 `pt`，模板与测试夹具禁止 `px`。

---

## 0. 开工前必读：现状与目标路径

- 当前 `master` 上 **P1 已存在实现并提交**：`da43408`（双类型初版）、`65827a7`（收敛为单类型）；`tasks.md` 已无第 1 项，验证笔记见 `docs/superpowers/history/2026-12-11-p1-checkbox/`。
- 因此本提示词的目标不是「盲目重写」，而是**用三轮完整 PDCA 把实现重做或加固到可交付强度**，降低单次实施考虑不周带来的缺陷。
- **已裁决：路径 B（复核加固）**。实施 agent 开工第一步先做现状盘点（读 `git log`、跑现有 `checkboxLabel` 相关测试、对照 §B.3 决策清单），之后每轮按「探针 → 复核现有实现 → 补测 → 修复缺口」执行；已通过的测试不重写，只补盲区。
- 不得借「加固」之名顺手重构无关代码；发现范围外问题时记录在报告中，不在本轮修复。

---

## Part A · 范围与风险讨论材料（供主持人组织各 agent 讨论）

### A.1 已对齐的共识（无需再议，直接作为前提）

| # | 共识 | 来源 |
| --- | --- | --- |
| 1 | 只实现 `checkboxLabel` 一个内置类型，不新增 `checkbox` 类型、不做别名、不做旧模板迁移 | owner 裁决（功能未发布，无旧数据） |
| 2 | 兼容口径 = 空标签时渲染与旧 `checkbox` 完全一致：方框铺满元素盒，边框/圆角/背景/勾都在外层 | owner 裁决（推荐方案） |
| 3 | 空判定：`formatter` 求值后 `trim() === ''` 视为空，纯空白按空处理 | owner 裁决 |
| 4 | 不做：P2/P3/P4、画布点击切换 `checked`、三态、自定义字符、图片勾选、勾选组、MCP 写子元素 | spec §6.1 非目标/反目标 |
| 5 | 不碰存量：`rect/oval` 不读 `backgroundColor` 的问题另立任务 | spec §6.1、§12 |

### A.2 已裁决的 3 个问题

1. **「无风险」的边界**：指范围收窄——只做 `checkboxLabel`，不碰 P2/P3/P4、分页、容器、MCP、存量问题；不代表实现零风险。三轮 PDCA 的探针与端到端验收**不可裁剪**（owner 要求至少 3 次完整 PDCA）。
2. **三轮切分**：**按阶段切分**（第 1 轮方案探针 → 第 2 轮核心链路 TDD 闭环 → 第 3 轮端到端验收与回归防御），不按包切分；风险点横跨平台，按包切容易漏掉三端同构。
3. **现状路径**：**路径 B 复核加固**（owner 已裁决）；以现有实现与已通过测试为基线，只补盲区与证据。

### A.3 风险清单（按视角）

| 视角 | 风险 | 后果 | 兜底手段 |
| --- | --- | --- | --- |
| 渲染/OFD | SVG 只写 CSS 描边、用了 `polyline/line/circle` | OFD 静默丢勾且不报错 | 第 1 轮探针 + 第 3 轮 OFD 对象断言 |
| 契约 | 漏登记 `elementTypeSchema` / `OPTION_META` | 漂移闸门失效，坏模板静默通过 | 第 1 轮漂移探针 + 每轮 `tsc` |
| 同构 | canvas 自己写一份勾选坐标 | 三端分叉 | 几何抽 core 纯函数，断言渲染器只消费 |
| 单位 | `px` 混入模板/默认值/夹具 | 出纸尺寸错误 | 单测扫 `px` + 守卫测试 |
| 边框 | `acceptsElementBorder` 未设 false | 外框叠两圈 | `element-border` 分支单测 |
| i18n | 三语缺键或裸 key | 界面硬编码中英文 | `gen-locale-keys.mjs` + 三语断言 |
| 边界 | `S <= 0`、`borderStyle: none`、空标签/非空标签切换 | 画不出勾或样式分叉 | 快照 + 几何单测 |

### A.4 收敛口径

1. 三轮完整 PDCA，每轮 P/D/C/A 齐全并留证据，不得跳轮、不得合并轮次。
2. 范围只含 `checkboxLabel`；不碰存量问题与后续阶段。
3. 路径 B：以现有实现与测试为基线，只补盲区与证据；范围外发现记录不修复。

---

## Part B · 实施提示词（讨论收敛后交给执行 agent）

你是实施者，不是设计者：范围与决策已锁定，不要在实施中扩大范围。严格按三轮完整 PDCA 执行，**每轮都必须有 P/D/C/A 四步与落盘证据**，不得跳轮、不得合并轮次。

### B.1 任务目标

在 worm-print-platform 中新增**唯一**内置元素 `checkboxLabel`，一个类型覆盖两种用法：

- **纯方框模式**（空标签）：元素盒就是方框，整圈 `border`、`border-radius`、`background-color`、SVG 勾全部落在外层 `.print-element`，渲染与 spec §6.5 的 `checkbox` 分支一致。
- **复合模式**（非空标签）：外层只铺 `background-color`；方框是内层元素（`width/height = height`、垂直居中、自带 `border` + 圆角 + SVG 勾）；标签占剩余宽度，`labelPosition` 决定左右顺序，间距 `labelGap`（空标签时为 0）。

不新增 `checkbox` 类型，不保留别名或迁移逻辑。`BuiltinElementType`、契约 `elementTypeSchema`、素材卡、渲染器、属性台都只有 `checkboxLabel` 一项。

交付标准：复选框测试矩阵全部有测试与证据；公共闸门全绿；证据目录完整；`tasks.md` 第 1 项保持已删状态（路径 B 不恢复）。

### B.2 必读材料（按顺序）

1. 本提示词 Part B
2. spec（重点 §3、§6、§10.2、§11.1/§11.3/§11.6、§12）
3. `AGENTS.md`（最高约束）
4. 技能（开工前加载）：`worm-print-units-standards`、`worm-print-architecture-standards`、`worm-print-typescript-standards`；第 3 轮加载 `worm-print-acceptance`
5. 参考实现（同名模式照抄，不另造）：形状元素 `rect`/`oval`（`html-generator.ts`、`canvas/src/shell/elements.ts`、`canvas/src/core/element-definitions.ts`）、文本元素 `text`（`formatter` 求值、`DYNAMIC_OPTION_KEYS`、双击编辑）、契约（`contract/src/schema/element.ts`、`contract/src/option-meta.ts`）

> spec 行号可能漂移，一律以符号名定位。

### B.3 已锁定决策（不得再问、不得改）

1. 单一类型：只保留 `checkboxLabel`。
2. 空标签兼容：渲染与 spec 中 `checkbox` 分支完全一致（边框/圆角/背景/勾在外层）。
3. 空判定：`trim() === ''`。
4. 标签对齐：`labelPosition: 'left'` 时方框贴左、标签在后；`'right'` 时方框贴右 + `labelGap`；用测试断言标签区起点坐标。
5. `checked` 真值字符集维持 `true/'true'/1/'1'/'Y'/'是'`，其余与缺字段判假；**不扩字符集**。
6. 容器编辑态表格列宽/行高手柄属 P3，本期不做。

### B.4 硬约束（违反即返工）

- 单位：`mm` 几何、`pt` 字号/边框/线宽；禁 `px`（含模板 JSON、默认值、测试夹具）。
- 分层：`core` → `plugin-kit` → `canvas`；不得新增 `core/*` → `shell/*` 反向依赖。
- 插件同权：走 `defineElementPlugin` / `registerElementDefinition` / `registerElementRenderers`；禁止在 canvas 核心或渲染主链写 `if (type === 'checkboxLabel')` 特例。
- 同构：勾选几何抽 `core` 纯函数（如 `resolveCheckboxBox*` / `CHECKBOX_PATHS`），canvas 只消费结果。
- 单一真源：默认值、option 元数据、勾选路径各只有一个导出点。
- i18n：全部文案走 `packages/core/src/i18n`，三语键由 `gen-locale-keys.mjs` 生成，不硬编码。
- 禁改派生产物：`canvas/src/core/icons.ts`、`canvas/src/styles/designer.css`、各包 `dist/`。
- 编码 UTF-8 无 BOM；回复、提交信息、报告一律简体中文；小步提交，默认 master。

### B.5 默认值（单类型合并口径）

| 键 | `checkboxLabel` |
| --- | --- |
| `width` / `height` | 20 / 3.5 mm（纯方框用法建议 3.5×3.5） |
| `borderWidth` / `borderColor` | 0.75 pt / `#333` |
| `checkedStyle` | `check` |
| `checkedLineWidth` / `checkedPadding` / `checkboxRadius` | 0.6 pt / 0.6 mm / 0 |
| `labelPosition` / `labelGap` | `left` / 1.5 mm |
| `formatter` | 空（纯方框模式） |

默认值变更需同步 `element-capabilities.spec.ts` 与 canvas `element-definitions.spec.ts` 快照。

### B.6 三轮 PDCA 总览

| 轮次 | 主题 | P 产出 | D 产出 | C 产出 | A 产出 | 进入下一轮门槛 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 方案探针与范围加固 | 假设清单 + 探针方案 | 最小探针/临时脚本（不改产品实现） | 逐条实测结论 | 「方案验证结论」清单 + 风险清单 + 优化后计划 | 8 条假设逐条有结论，且与 spec 冲突项已记录 |
| 2 | 核心链路 TDD 闭环 | 测试矩阵 + 实施顺序 | 红→绿代码 + 逐包测试 | 公共闸门输出 | 偏差记录 + 清理后代码 | 相关闸门全绿，且无未解释偏差 |
| 3 | 端到端验收与回归防御 | 验收矩阵 + 手工清单 | 集成/e2e 测试 + 证据脚本 | 全套闸门 + 浏览器实测 | 最终报告 + `tasks.md` 收尾 | 三端同构、OFD、旧模板回归均有证据 |

证据统一落盘 `docs/superpowers/history/2026-12-11-p1-checkbox/`，每轮一个子目录 `round-1/`、`round-2/`、`round-3/`，含 `notes.md` 与 `evidence/`。

### B.7 第 1 轮 PDCA · 方案探针与范围加固

**P（Plan）**：先写下列 8 条假设的探针方案，明确每条的验证方式与判据。不要写产品实现。

| # | 待验证假设 | 验证方式 |
| --- | --- | --- |
| 1 | OFD `parseSvgVector` 只认 `g/rect/path/text`，`polyline/line/circle` 被整条静默丢弃 | 读 `export-ofd/src/svg-vector.ts`，探针：同段 SVG 含 `path` 与 `polyline`，断言只解析出 `path` |
| 2 | OFD 只读 SVG 标签属性，不读 CSS 的 `stroke-width` | 探针：`stroke-width` 写成属性 vs 写成 style，断言前者保留、后者丢失 |
| 3 | `acceptsElementBorder:false` 时 `resolveElementBorder` 返回 null，不叠第二圈 | 单测 `core/src/render/element-border.ts` 对应分支 |
| 4 | `html-generator.ts` 的 `switch` 对未知类型走文本回落，新 case 必须显式加 | 先写失败快照：`checkboxLabel` 当前输出文本空壳 |
| 5 | 契约漂移闸门：漏登记 option 键/元素类型时 `tsc` 立即报错 | 临时加一个键后跑 `npx tsc --noEmit` 看红，再还原 |
| 6 | `DYNAMIC_OPTION_KEYS` 含 `checked` 后 `dynamic` 规则可逐行驱动勾选 | 探针：两行数据一真一假，断言输出不同 |
| 7 | 单类型内空/非空标签切换时 DOM 与边框落点正确且不叠两圈 | 快照：空标签 border 在外层；非空标签 border 在内层方框、外层无 border |
| 8 | `S = min(width,height)-2×checkedPadding`（空）/ `S = height-2×checkedPadding`（非空）；`S<=0` 不画勾并记诊断 | 纯函数单测逐项断言 |

**D（Do）**：为每个假设写最小探针测试或带断言的临时脚本，跑通；若为路径 B，同时记录现有实现在每条探针下的表现。

**C（Check）**：逐条记录「假设 → 实测 → 结论 → 对计划的影响」。若实测与 spec 冲突，先按实测修正计划并列出偏差，不得默默偏离。

**A（Act）**：把成立假设固化为硬约束写入本轮 `notes.md`；把不成立/存疑项升级为第 2 轮重点。保留探针脚本副本到 `round-1/evidence/`。

> 本轮门槛：8 条假设逐条有结论；每一条冲突都有书面偏差记录。未达门槛不得进入第 2 轮。

### B.8 第 2 轮 PDCA · 核心链路 TDD 闭环

**P（Plan）**：基于第 1 轮结论写下测试矩阵与实施顺序。

测试矩阵（先写下来，再动手）：
- core：默认值快照；真值表（`true/'true'/1/'1'/'Y'/'是'` → 勾选，`false/''/0/'0'/'N'/'否'/缺字段` → 空框，求值失败 → 空框）；落纸 HTML 快照（空标签 `check/cross/fill/空框` 各一；非空标签 `check/cross/fill` 各一）；`borderStyle:'none'` 不输出 border、`backgroundColor` 由本分支输出；空判定 `''`/`'   '`/`'x'`；`labelPosition` 左右 x 偏移；`S<=0` 只画框不画勾且有诊断；`checked` 表达式逐行生效。
- contract：`checked:true` 与 `checked:'{x}'` 合法、`checked:{}` 拒绝；mm/pt/enum 登记正确。
- canvas：素材卡快照（`material:true`、`propertyGroup:'general'`、图标名）；属性台「勾选」与「标签」分组；`dblEditableField:'formatter'`；设计态字面布尔显示勾选、表达式显示空框；渲染器调用 core 纯函数而非自带坐标。
- i18n：三语键齐全，无裸 key。
- OFD：纯方框与非空标签各抽一例，断言 OFD 对象同时含方框与勾。

**D（Do）**：按以下顺序 TDD 实施，每步先红后绿、独立可验证、小步提交：
1. `core/src/designer/types.ts`：`BuiltinElementType` 增 `'checkboxLabel'`；`ElementOptions` 增全部键；`checked` 进 `DYNAMIC_OPTION_KEYS`
2. `core/src/designer/element-capabilities.ts`：能力登记（`acceptsElementBorder:false`、`zoneAllowed:true`、§B.5 默认值）
3. core 纯函数：`resolveCheckboxBox*` 与 `CHECKBOX_PATHS`（`check`: `M 20 55 L 42 76 L 80 26`；`cross`: `M 25 25 L 75 75 M 75 25 L 25 75`；`fill`: `<rect x="0" y="0" width="100" height="100">`）
4. `core/src/render/html-generator.ts`：一个 case，内部按标签空/非空分两支；只做盒与勾选图形，不走默认文本回落；SVG 只用 `path`/`rect`，`stroke`/`stroke-width` 写成标签属性
5. `contract`：`elementTypeSchema` 增项；`OPTION_META` 登记；`STRUCTURED_OVERRIDES['checked'] = z.union([z.boolean(), z.string()])`
6. i18n：素材卡标题、属性台标签、诊断文案三语键
7. `canvas`：素材卡、内容渲染器一项、属性台分组
8. OFD 断言测试

**C（Check）**：每完成一步跑该包测试；本轮结束跑公共闸门并留输出：
```bash
npm run build
npm test -w @worm-print-platform/core
npm test -w @worm-print-platform/contract
npm test -w @worm-print-platform/canvas
npm run test -w @worm-print-platform/render
npm test -w @worm-print-platform/client
npm run i18n:keys -w @worm-print-platform/core
```
本任务不触及分页，`npm run test:pagination` 可不跑；若任何改动意外影响分页，必须补跑并全绿。

**A（Act）**：任何一步失败先定位是实现错还是 spec 假设错，修正后从失败点重跑，不跳过；需偏离 spec 时写明「哪条/为什么/证据/替代方案」；清理临时探针（保留正式测试），确认 `git diff` 无无关改动。

> 本轮门槛：相关闸门全绿，且无未解释偏差。未达门槛不得进入第 3 轮。

### B.9 第 3 轮 PDCA · 端到端验收与回归防御

**P（Plan）**：设计验收矩阵，覆盖第 1、2 轮暴露的所有风险点：
- 三端同构：浏览器预览打印、`services/render` PDF、`clients/client` 静默打印，同一模板产出一致。
- OFD：纯方框模式与非空标签模式各导出一例，断言对象里同时存在方框与勾（防标签写错被静默丢弃）。
- 旧模板回归：无新字段的模板绑定、渲染、分页、画布预览与改动前一致。
- 边界场景：空/非空标签切换、`S<=0`、`borderStyle:none`、`checked` 动态逐行。
- 手工清单：按 spec §11.6 中与 B 相关项列出步骤与预期。

**D（Do）**：补集成/e2e 测试与手工验收脚本，证据落盘到 `round-3/evidence/`（命令输出、快照 diff、截图）。路径 B 下若已有同类证据，核对后引用并注明，不重复造。

**C（Check）**：跑第 2 轮全部公共闸门 + spec §11.6 手工验收 + 浏览器实测（勾选样式、空/非空标签、三端一致性）。按 `worm-print-acceptance` 技能自检断言强度。

**A（Act）**：失败项回到对应轮次修正后重跑；最终清理临时文件，`git diff` 复核；确认 `tasks.md` 第 1 项保持已删状态，更新验证目录 `notes.md`。

### B.10 交付物与最终报告格式

交付物：代码 + 测试 + i18n 键 + 三轮证据目录。最终报告用中文，按以下结构：

```markdown
## 结论
（一句话：完成/未完成，三轮 PDCA 是否全部闭环，闸门是否全绿）

## 三轮 PDCA 摘要
（每轮：P 产出 / D 产出 / C 结果 / A 处理 / 证据路径）

## 改动文件
（按包列出，新增/修改分开）

## 测试证据
（命令 → 结果摘要 → 证据文件路径）

## 与 spec 的偏差
（无则写“无”；有则逐条：spec 条目 / 实测 / 处理 / 理由）

## 未决问题与风险
（无则写“无”）
```
