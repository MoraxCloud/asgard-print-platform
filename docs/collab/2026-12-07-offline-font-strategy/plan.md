# 离线字体方案实施计划

> 本文件是执行阶段的唯一权威计划，属于不可压缩内容。上下文压缩/交接后必须先重读本文件。
> 状态：已实施并合并（T1–T5、R1 BLOCK、T5 返工、R2 PASS）；合并提交 `425d6fe`。
> 日期：2026-12-07

## 目标

在不破坏三端一致性与模板向后兼容的前提下，收敛离线字体方案，消除「字体名手工输入
错误 / 端上缺字体导致静默回退」的风险，并给出可实施、可验收的最小改动。

## 阶段与门

| 阶段 | 内容 | 承担者 | 门 |
|------|------|--------|----|
| P0 | 现状调研与讨论材料 | 主 Agent | - |
| P1 | 专家讨论 D1–D3 | Orca 只读 worker | 讨论完成 |
| P2 | 方案综合与实施计划定稿 | 主 Agent | 用户批准（计划门） |
| P3 | foundation（如需要） | 主 Agent | foundation_sha 记录 |
| P4 | 实施 | pi（单一实施 agent，严格串行） | 定向测试通过 |
| P5 | 盲审 | codex（全新只读会话） | PASS |
| P6 | 合并与提交 | 用户批准 | 合入门 |

## P1 讨论任务

| task | 角色 | 焦点 | 产出 |
|------|------|------|------|
| D1 | render-core-expert | 三端渲染一致性、@font-face/本机字体、离线确定性 | `reports/D1.md` |
| D2 | designer-ui-expert | 字体下拉交互、手工输入、环境字体名发现 | `reports/D2.md` |
| D3 | template-contract-expert | 模板契约、校验诊断、授权/迁移/宿主边界 | `reports/D3.md` |

讨论任务只读，不改代码。三席可并行；实施阶段禁止并行。

## P3 foundation 判定

推荐范围不触碰以下 foundation 内容，`foundation_sha` 取实施工作树的基线提交：
`eafbf7a244111e0fe289205db648ef840b883e2f`（协作文档提交，无 foundation 代码改动）。

- `packages/contract`（模板 JSON 契约与诊断规则）——不在本轮；
- `packages/canvas/src/host-contract.ts`——不在本轮；
- `packages/core` 公共导出与子路径 exports——不在本轮；
- 样式/图标/主题令牌单一来源——不在本轮；
- 根 `package.json` / workspace 分层结构——不在本轮。

若计划门选择「行为 + 契约诊断」扩展范围，则 `packages/contract` 与 core 公共字体
诊断先由主 Agent 完成 foundation，记录 `foundation_sha`，再交 pi 实施 canvas。

## P4 实施任务

单一实施 agent：pi。严格按 T1 → T2 → T3 顺序执行；每个 task 完成复核、定向测试、
ledger 入账后才开始下一个。每个 task 的 `base_sha` 取上一 task 的 HEAD。

### T1 字体下拉 catalog-only 与空态

- brief：`briefs/T1.md`
- owns：
  - `packages/canvas/src/shell/font-select.ts`
  - `packages/canvas/src/shell/__tests__/font-select.spec.ts`
  - `packages/core/src/i18n/messages/shell-zh.ts`
  - `packages/core/src/i18n/messages/shell-en.ts`
  - `packages/core/src/i18n/messages/shell-th.ts`
  - `packages/core/src/i18n/locale-keys.json`
- depends：`[]`
- done：
  - 删除任意族名 `free` 输入行；Enter 不再提交清单外族名；
  - 空清单、无匹配、未知旧值均为不可提交提示；清除行与现有键盘/aria 行为保留；
  - 三语语义键 parity，`locale-keys.json` 已重生成；
  - `npm test -w @worm-print-platform/canvas` 通过。
- 禁止：改 `packages/contract`、`packages/core/src/print/fonts.ts`、
  `packages/canvas/src/host-contract.ts`、render/client、`FontsDialog.vue`。

### T2 模板字体作为候选回退

- brief：`briefs/T2.md`
- owns：
  - `packages/canvas/src/print-designer.ts`
  - `packages/canvas/src/__tests__/print-designer-font.spec.ts`
- depends：`[T1]`
- done：
  - `fonts` property 未注入时，从当前模板读取字体声明（单页 `fonts`、多页合并）；
  - `@font-face` 注入与字体下拉候选使用同一份 effective fonts；
  - 宿主注入 `fonts` 时仍优先，保存写回行为不回归；
  - `npm test -w @worm-print-platform/canvas` 通过。
- 禁止：改契约、core 公共导出、render/client。

### T3 文档与示例口径同步


- brief：`briefs/T3.md`
- owns：
  - `packages/canvas/PARITY.md`
  - `packages/canvas/README.md`
  - `packages/canvas/src/shell/help-content/zh-CN/changelog.ts`
  - `packages/canvas/src/shell/help-content/en-US/changelog.ts`
  - `packages/canvas/src/shell/help-content/th-TH/changelog.ts`
  - `demos/assets/fonts/README.md`
  - `demos/scripts/verify-demo.mjs`（仅当断言需要更新）
  - `CHANGELOG.md`
- depends：`[T1, T2]`
- done：
  - 文档统一为方案 B：只选模板/宿主声明字体，模板 `fonts[]` 是离线预设与真源；
  - 说明旧模板未知字体保留、空清单走兜底栈、宿主负责字体文件与授权；
  - 移除「可填写本机已装字体名」「未注入时仍可自由输入」等旧表述；
  - 相关构建/测试通过。
- 禁止：改代码逻辑与契约。

### T4 技能文档字体说明同步

- brief：`briefs/T4.md`
- owns：
  - `skills/worm-print-platform-mcp/references/template-schema.md`
  - `.agents/skills/worm-print-platform-mcp/references/template-schema.md`
- depends：`[T3]`
- done：
  - 两处「手工输入族名」条目改为 catalog-only 口径：只选已声明字体，未声明族名只读提示；
  - 模板 `fonts[]` 作为离线预设与真源，宿主 `fonts` 可覆盖，空清单走兜底栈；
  - 环境字体名查询只用于排障，不作为手工写入依据；
  - 不改其他段落与代码。
- 禁止：改代码、契约、测试。

### T5 盲审返工：页面字体同步 + 格式刷字体过滤

- brief：`briefs/T5.md`
- owns：
  - `packages/canvas/src/print-designer.ts`
  - `packages/canvas/src/core/format.ts`
  - `packages/canvas/src/__tests__/print-designer-font.spec.ts`
  - `packages/canvas/src/__tests__/store.spec.ts`
  - `packages/canvas/README.md`
  - `packages/canvas/PARITY.md`
  - `CHANGELOG.md`
- depends：`[T4, R1]`
- 返工原因：R1 BLOCK
  1. 多页模板删除唯一声明某字体的页面后，`@font-face` 未随 `pages[].fonts` 变化重注；
  2. 格式刷 `applyPainter` 通过 `Object.assign` 把源元素未声明 `fontFamily` 传播到目标。
- done：
  - store 结构变更后按 effective fonts 签名重新注入 `@font-face` 并失效已装族名缓存；
  - `FormatToolbar` 在格式刷写入时过滤未在 catalog 中的 `fontFamily`，已声明字体仍正常复制；
  - 补回归测试，`npm test -w @worm-print-platform/canvas` 与 typecheck 通过；
  - 文档补充格式刷与页面字体同步口径。
- 禁止：改契约、core 公共导出、render/client；不得并行。

## P5 盲审

- codex 全新只读会话，审查 diff 与证据，输出 PASS / BLOCK / ENV-FAIL / UNKNOWN；
- 盲审不参与起草与实施。

## 验收标准（初稿）

1. 方案结论与理由写入 `design.md`，含被否决方案的原因。
2. 定向测试覆盖新增/变更的字体选择与校验行为。
3. `npm run build` 与相关 workspace 测试通过。
4. 三端字体行为有一致性说明；旧模板兼容路径有测试或明确论证。
5. 不引入项目内置第三方字体；授权边界写入文档。
