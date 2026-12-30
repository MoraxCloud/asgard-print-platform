# P1 复选框元素（单类型 `checkboxLabel`）· 实施提示词（PDCA）

> 用途：交给实施 agent 的完整提示词，可直接作为任务说明。
> 依据：`docs/superpowers/history/2026-12-10-sample-registration-unified/2026-12-10-sample-registration-unified-design.md`（定稿 v1.1）§3、§6、§10.2、§11.1、§11.3、§11.6、§12；`tasks.md` 第 1 项。
> **重要**：owner 已裁决把 spec §6 的双类型设计（`checkbox` + `checkboxLabel`）合并为单一类型 `checkboxLabel`。本提示词与 owner 决策优先于 spec §6 的类型清单；spec 其余内容（盒模型、勾选图形、真值语义、测试口径）仍然有效。
> 你是实施者，不是设计者：本提示词与 spec 已锁定范围与决策，不要在实施中扩大范围。

## 1. 任务目标

在 worm-print-platform 中新增**唯一**内置元素 `checkboxLabel`，一个类型覆盖两种用法：

- **纯方框模式**（标签为空）：元素盒就是方框 → 整圈 `border`、`border-radius`、`background-color`、SVG 勾全部落在最外层元素上，渲染与 spec §6.5 中 `checkbox` 分支完全一致。
- **复合模式**（标签非空）：外层只铺 `background-color`；方框是内层元素（`width/height = height`、垂直居中、自带 `border` + 圆角 + SVG 勾）；标签占剩余宽度，`labelPosition` 决定左右顺序，间距为 `labelGap`（标签为空时按 0）。

不新增 `checkbox` 类型，也不保留 `checkbox` 的契约别名或迁移逻辑（该功能尚未发布，不存在旧模板）。`BuiltinElementType`、契约 `elementTypeSchema`、素材卡、渲染器、属性台都只有 `checkboxLabel` 一项。

交付完成的标准：§11.3 复选框测试矩阵（按单类型合并）全部有测试与证据；§11.1 相关闸门全绿；`tasks.md` 第 1 项可删除。

## 2. 必读材料（按顺序）

1. 本提示词
2. spec（重点 §3 统一约束、§6 复选框、§10.2 交付顺序、§11.1/§11.3/§11.6、§12.1 风险）
3. `AGENTS.md`（仓库最高约束）
4. 技能（开工前加载）：`worm-print-units-standards`、`worm-print-architecture-standards`、`worm-print-typescript-standards`；验收阶段加载 `worm-print-acceptance`
5. 参考实现（同名模式照抄，不另造）：
   - 形状类元素 `rect` / `oval`：`packages/core/src/render/html-generator.ts`、`packages/canvas/src/shell/elements.ts`、`packages/canvas/src/core/element-definitions.ts`
   - 文本/表达式类元素 `text`：`formatter` 求值、`DYNAMIC_OPTION_KEYS`、双击编辑
   - 契约：`packages/contract/src/schema/element.ts`、`packages/contract/src/option-meta.ts`

> spec 中的行号可能已漂移，一律以符号名（类型名、常量名、函数名）定位，不以行号为准。

## 3. 已拍板决策（owner 已确认，不得再问、不得改）

1. **单一类型**：只保留 `checkboxLabel`；不新增 `checkbox` 类型、不做别名映射。
2. **空标签行为兼容**：`formatter` 求值结果为空时，方框铺满整个元素盒，渲染与 spec 中 `checkbox` 分支完全一致（边框、圆角、背景、勾都在外层）。
3. **空标签判定**：`formatter` 求值后的字符串 `trim() === ''` 视为空（缺省 `formatter` 为空串）；只打空格不算标签。
4. **默认文本对齐**：`labelPosition: 'left'` 时对齐标签起点（贴元素左缘）；`'right'` 时对齐方框（贴方框右缘 + `labelGap`）。用测试断言标签区起点坐标。
5. **`checked` 真值字符集**：维持现状 `true / 'true' / 1 / '1' / 'Y' / '是'` 判真，其余与缺字段判假；写进实现说明与测试，**不扩字符集**（扩字符集是单独需求）。
6. **容器编辑态表格列宽/行高手柄**：属 P3 范围，本期不实现；记录为「P3 时禁用」。

## 4. 硬约束（违反即返工）

- 单位：几何、位置、间距、圆角 `mm`；字号、边框、勾选线宽 `pt`；禁止 `px`（含模板 JSON、默认值、测试夹具）。
- 分层：`core` → `plugin-kit` → `canvas`；不得新增 `core/*` → `shell/*` 反向依赖。
- 插件同权：元素登记走 `defineElementPlugin` / `registerElementDefinition` / `registerElementRenderers`；禁止在 canvas 核心或渲染主链写 `if (type === 'checkboxLabel')` 特例。
- 同构：勾选图形几何抽成 `core` 纯函数（如 `resolveCheckboxBox` / `CHECKBOX_PATHS`），canvas 渲染器只消费结果，禁止画布再写一份坐标。
- 单一真源：默认值、option 元数据、勾选路径各只有一个导出点。
- i18n：素材卡、属性台、诊断文案全部走 `packages/core/src/i18n`，三语键由 `gen-locale-keys.mjs` 生成，不硬编码中英文。
- 禁改派生产物：`packages/canvas/src/core/icons.ts`、`packages/canvas/src/styles/designer.css`、各包 `dist/`；图标改动走 `packages/core/src/styles` + 派生脚本。
- 文件编码 UTF-8 无 BOM；回复、提交信息、报告一律简体中文。
- Git：默认在 master 开发；小步提交，提交信息中文，不夹带无关改动。

## 5. 默认值（单类型合并口径）

| 键 | `checkboxLabel` |
| --- | --- |
| `width` / `height` | 20 / 3.5 mm（纯方框用法建议宽高相等，如 3.5×3.5） |
| `borderWidth` | 0.75 pt |
| `borderColor` | `#333` |
| `checkedStyle` | `check` |
| `checkedLineWidth` | 0.6 pt |
| `checkedPadding` | 0.6 mm |
| `checkboxRadius` | 0 |
| `labelPosition` / `labelGap` | `left` / 1.5 mm |
| `formatter` | 空（纯方框模式） |

默认值变更需同步 `createDefaultOptions` 快照测试（`packages/core/src/designer/__tests__/element-capabilities.spec.ts`）与 canvas `__tests__/element-definitions.spec.ts`。

## 6. PDCA 工作流（必须按阶段执行并留证据）

### P（Plan）· 先测试验证方案，再优化方案

不要先写实现。先为下列假设各写一个最小探针测试（或带断言的临时脚本），跑一遍，把结论记到实施笔记：

| # | 待验证假设 | 验证方式 |
| --- | --- | --- |
| 1 | OFD 的 `parseSvgVector` 只认 `g/rect/path/text`，`polyline/line/circle` 会被整条静默丢弃 | 读 `marketplace/plugins/export-ofd/src/svg-vector.ts`，写探针：同一段 SVG 同时含 `path` 与 `polyline`，断言只解析出 `path` |
| 2 | OFD 只读 SVG 标签属性，不读 CSS 的 `stroke-width` | 探针：`stroke-width` 写成属性 vs 写成 style，断言前者保留、后者丢失 |
| 3 | `acceptsElementBorder: false` 时 `resolveElementBorder` 返回 null，不会叠第二圈边框 | 单测 `packages/core/src/render/element-border.ts` 对应分支 |
| 4 | `html-generator.ts` 的 `switch` 对未知类型走文本回落，新 case 必须显式加 | 先写失败快照：`checkboxLabel` 当前输出为文本空壳 |
| 5 | 契约漂移闸门：新增 option 键 / 元素类型后 `tsc` 立即报错，`OPTION_META` 与 `elementTypeSchema` 必须同步 | 加一个键后跑 `npx tsc --noEmit`（或包构建）看红 |
| 6 | `DYNAMIC_OPTION_KEYS` 含 `checked` 后，`dynamic` 规则可逐行驱动勾选 | 探针：两行数据一行真一行假，断言输出不同 |
| 7 | 空/非空标签两种模式共用同一元素类型时，DOM 结构与边框落点正确切换且不叠两圈 | 快照：空标签 → border 在外层；非空标签 → border 在内层方框，外层无 border |
| 8 | `S = min(width, height) - 2 × checkedPadding`（空标签）与 `S = height - 2 × checkedPadding`（非空标签）；`S <= 0` 时不画勾并记诊断 | 纯函数单测 |

产出：一份「方案验证结论」清单（假设 → 实测 → 结论 → 对计划的影响）。若实测与 spec 冲突，先按实测修正计划并在报告中列出偏差，**不得默默偏离 spec**。

### D（Do）· 设计测试方案并实施

#### D1 测试方案（先写下来，再动手）

core（`packages/core`）：
- 默认值快照（§5 全部默认值）
- 真值表：`true / 'true' / 1 / '1' / 'Y' / '是'` → 勾选；`false / '' / 0 / '0' / 'N' / '否' / 缺字段` → 空框；表达式求值失败 → 空框
- 落纸 HTML 快照：
  - 空标签：`check / cross / fill / 空框` 各一，断言 border 在外层、方框铺满元素盒
  - 非空标签：`check / cross / fill` 各一，断言 border 只在内层方框、标签在剩余宽度内
- `borderStyle: 'none'` 时不输出 border；`backgroundColor` 由本分支输出（断言 style 里存在）
- 标签空判定：`''`、`'   '` → 纯方框模式；`'x'` → 复合模式
- 非空标签：`labelPosition` 左右两种的 x 偏移断言；标签文本沿用 `text` 的 `textStyle`
- `S <= 0`：只画框不画勾，并有诊断
- 动态行：`checked` 表达式逐行生效

contract（`packages/contract`）：
- `checked: true` 与 `checked: '{x}'` 合法；`checked: {}` 拒绝
- mm / pt / enum 登记正确（`checkboxRadius/labelGap/checkedPadding` mm，`checkedLineWidth` pt，`checkedStyle/labelPosition` enum）

canvas（`packages/canvas`）：
- 素材卡定义快照（`material: true`、`propertyGroup: 'general'`、图标名）
- 属性台「勾选」分组与标签分组存在；`checked` 布尔开关写回字面值
- `dblEditableField: 'formatter'`（双击编辑标签）
- 设计态显示：`checked` 为字面布尔时显示勾选，为表达式时显示空框（不显示假的求值结果）
- 渲染器不复制几何：断言它调用 core 导出的纯函数结果

i18n：新增键在 zh-CN / en-US / th-TH 三语齐全，无裸 key。

OFD：分别抽一个纯方框模式与非空标签模式的勾选元素导出，断言 OFD 对象里**同时**存在方框与勾（防标签写错被静默丢弃）。

render / client：只验证 core 输出，不加私有补丁；各自测试全绿。

#### D2 实施顺序（每步先红后绿，独立可验证）

1. `packages/core/src/designer/types.ts`：`BuiltinElementType` 增 `'checkboxLabel'`；`ElementOptions` 增全部键（`checked/checkedStyle/checkedColor/checkedLineWidth/checkedPadding/checkboxRadius/labelPosition/labelGap`）；`checked` 进 `DYNAMIC_OPTION_KEYS`
2. `packages/core/src/designer/element-capabilities.ts`：`checkboxLabel` 能力（`acceptsElementBorder: false`、`zoneAllowed: true`、§5 默认值）
3. `packages/core` 纯函数：`resolveCheckboxBox(opts)` 与 `CHECKBOX_PATHS`（`check`：`M 20 55 L 42 76 L 80 26`；`cross`：`M 25 25 L 75 75 M 75 25 L 25 75`；`fill`：`<rect x="0" y="0" width="100" height="100">`）
4. `packages/core/src/render/html-generator.ts`：`checkboxLabel` 一个 case，内部按标签是否为空分两条分支；只做盒与勾选图形，不走 `default` 文本回落；SVG 只用 `path` / `rect`，`stroke` / `stroke-width` 写成标签属性
5. `packages/contract`：`elementTypeSchema` 增 `'checkboxLabel'`；`OPTION_META` 登记；`STRUCTURED_OVERRIDES['checked'] = z.union([z.boolean(), z.string()])`
6. i18n：素材卡标题、属性台标签、诊断文案三语键
7. `packages/canvas`：素材卡（`SquareCheck` 或 `SquareCheckBig`）、`BUILTIN_CONTENT_RENDERERS` 一项、属性台分组
8. OFD 断言测试

每完成一步：跑该包测试 → 提交。

### C（Check）· 验收

1. 公共闸门（按改动面至少跑相关项，全部留输出）：
   ```bash
   npm run build
   npm test -w @worm-print-platform/core
   npm test -w @worm-print-platform/contract
   npm test -w @worm-print-platform/canvas
   npm run test -w @worm-print-platform/render
   npm test -w @worm-print-platform/client
   npm run i18n:keys -w @worm-print-platform/core
   ```
   本任务不触及表格分页，`npm run test:pagination` 可不跑；若任何改动意外影响分页，必须补跑并全绿。
2. 手工验收（§11.6 中与 B 相关项）：
   - 旧模板（无新字段）绑定、渲染、分页、画布预览与改动前一致
   - 纯方框模式与带标签模式在 `check / cross / fill`、空框、`borderStyle: none` 下正确；OFD 不丢勾
   - 三端出纸结果一致，无模板 px、无 BOM
3. 证据落盘：`docs/superpowers/history/2026-12-11-p1-checkbox/`，含 `notes.md`（验证结论、偏差、决策落地）与 `evidence/`（命令输出、快照 diff）。

### A（Act）· 偏差处理

- 任何一步失败：先定位是实现在错还是 spec 假设错；修正后从失败点重跑，不跳过。
- 若需偏离 spec：在报告中写明「哪条、为什么、证据、替代方案」，并保持最小改动。
- 全绿后清理临时探针（保留正式测试），确认 `git diff` 无无关改动。

## 7. 明确不做

- `checkbox` 类型、别名映射或旧模板迁移（功能未发布，不存在旧数据）
- P2 记录网格、P3 单元格容器、P4 流式复合项
- 画布点击切换 `checked`、三态、自定义勾选字符、图片勾选、勾选组
- MCP 写子元素、单元格白名单扩容
- 顺手修 `rect/oval` 出纸不读 `backgroundColor` 的存量不一致（另立任务）
- 最终采样登记表模板打磨

## 8. 交付物与报告格式

交付物：代码 + 测试 + i18n 键 + 证据目录；完成后按 `tasks.md` 维护规则删除第 1 项，并删除第 8、9 项（已拍板并落地），第 7 项保留给 P3。

最终报告用中文，按以下结构：

```markdown
## 结论
（一句话：完成/未完成，以及是否全绿）

## 改动文件
（按包列出，新增/修改分开）

## 测试证据
（命令 → 结果摘要 → 证据文件路径）

## 与 spec 的偏差
（无则写“无”；有则逐条：spec 条目 / 实测 / 处理 / 理由）

## 未决问题与风险
（无则写“无”）
```
