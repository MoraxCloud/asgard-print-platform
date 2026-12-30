---
name: multi-agent-requirements
description: 需求讨论阶段用多个独立只读席位发散方案、互相攻击并收敛，产出符合 superpowers 的需求设计与实施计划文档；席位=视角×角色（需求与价值/架构与领域/对抗与反例 × 本仓领域角色），Orca worker 为主传输；含 P4 会后复盘式自进化。仅显式调用，不实施、不评审代码。关键词：多智能体、需求讨论、方案对比、设计缺口、席位、Orca worker、ledger。
user-invocable: true
disable-model-invocation: true
metadata:
  version: 3.0.0
  updated: 2026-12-08
---

# 需求阶段多智能体协作（worm-print-platform）

把「多个独立视角共同想清楚要做什么」限定在需求讨论阶段。实施、代码评审、合入前盲审都不在本技能范围内；实施一律由主 Agent 内联完成。

与 superpowers 冲突时，以本技能与 `AGENTS.md`（语言、编码原则、包边界）及 `.agents/skills/worm-print-acceptance/SKILL.md`（发布前验收）为准；design/plan 的位置与结构仍以 `superpowers:brainstorming` / `superpowers:writing-plans` 为准。

## 何时使用

- 用户显式调用 `$multi-agent-requirements`，或明确要求「多智能体讨论 / 多个模型一起想方案」。
- 需求主观、取舍多，单 Agent 容易只给一个方案。
- design 成形前需要跨模型的反例与失败模式。
- 累计 ≥3 场需求讨论或 ≥3 次异常事件后，显式触发 P4 复盘。

## 不使用

- 需求已明确且只有一种合理做法：直接走 `superpowers:brainstorming`。
- 实施、改代码、跑构建、装依赖。
- 代码评审、合入前盲审：本仓没有对应技能兜底，走人工评审。
- 纯事实查询。
- 单场讨论的即时复盘：P4 有累计阈值，未达阈值只记 ledger。

## 硬门禁

1. **未显式触发，不派发任何 worker 或 CLI。** 本技能不自动加载、不自动派席。
2. **席位只读。** 禁止修改/创建/删除文件、跑写命令、嵌套派发其他 CLI；以 brief 声明 + 派发前后 `git status` / diff 哈希核验。
3. **主 Agent 是唯一写文档者。** 席位只输出结论与证据。
4. **design 获批前不写 plan；plan 获批前不实施。**
5. **席位自述不是证据。** 引用前核验；标注 `verified` / `inferred` / `assumption` / `preference`。
6. **全部后端不可用时降级主 Agent 多角色自检**，文档与 ledger 标注「独立性不足」。
7. **P4 只产出 pending 条目。** 未获人工审批不得改技能文件；审批必须绑定最终 diff 或 commit。
8. **注册表是事实源。** `references/agent-roles.json` 是角色、白名单、视角与组席规则的唯一来源；`transport.md` 只是可读镜像。

## 流程

1. 先走 `grill-me`：逐个提问，确认主观需求（一次一问，使用结构化提问工具）。
2. 分支判定：
   - 需求已明确 → 直接进入 P2 方案对比。
   - 用户给不出方向 / 明确说「你出方案」→ 进入 P1 候选方案。
3. 按 `references/transport.md` 并行派席，brief 用 `references/seat-brief.md`。
4. 主 Agent 按「收敛规则」收敛为 2–3 个选项，交用户选择。
5. 走 `superpowers:brainstorming` 写 design；位置与结构以该技能为准，本技能不复制模板。
6. design 成形后、批准前跑 P3 设计缺口扫描；结论回填 design 后交用户批准。
7. 走 `superpowers:writing-plans` 写 plan；用户审阅并决定执行方式。技能在此结束，不进入实施。
8. **P4 会后复盘（累计触发，不在单场结束时执行）**：主 Agent 汇总 ledger 与回执坐标，生成 pending 条目；用户逐条审批后才改技能并 bump 版本。详见 `references/evolution.md`。

## 视角与席位

三个固定视角提供问题清单，具体由哪个角色回答从注册表选；席位 = 视角 × 角色。

| 视角 | seat | 关注点 |
|------|------|--------|
| 需求与价值 | `values` | 谁用、为什么、成功标准、非目标与反目标 |
| 架构与领域 | `architecture` | 包边界与依赖、现有代码承接、约束与风险 |
| 对抗与反例 | `adversarial` | 反例与失败模式、隐藏前提、更简方案 |

领域角色按改动范围选，完整映射见注册表 `seat_selection.domain_by_scope`：

| 改动范围 | 领域角色 |
|----------|----------|
| `packages/core`、渲染管线、分页 | `render-core-expert` |
| 模板 JSON、`packages/contract` | `template-contract-expert` |
| 语言包、`packages/i18n` | `i18n-expert` |
| `packages/canvas`、样式、设计器 UI | `designer-ui-expert` |
| `clients/client`、`services/render`、MCP | `desktop-services-expert` |
| 跨包边界、契约变更 | `code-reviewer` |
| 无法归类 | `monorepo-architect` |

组席规则：

- 每轮固定 `monorepo-architect`（架构与领域）与 `red-team`（对抗与反例）。
- 按改动范围选 1 个领域角色；需求与价值视角由该领域角色兼任。
- 每轮最多 4 席；同一介入点不重复派同一角色，除非用户要求。
- 全局最多 3 轮。
- 每轮派发前说明：视角组合、预计 agent/model、成本档位。

## 介入点

| 介入点 | 时机 | 席位产出 |
|--------|------|----------|
| P1 候选方案 | 用户无法明确需求 | 每席 1 个主推方案 + 1 个反例 |
| P2 方案对比 | 已收敛成候选 | 每个候选的取舍、失败模式、证据 |
| P3 设计缺口扫描 | design 成形后、批准前 | 缺失输入、失败模式、未决项 |
| P4 会后复盘 | 累计 ≥3 场或 ≥3 次异常 | **不派席**；主 Agent 用 ledger 证据生成 pending 条目 |

- 计划阶段不派席，只走 `superpowers:writing-plans` 自审。
- P4 不派席：席位只读，无法写报告；复盘证据来自既有 ledger 与 `seats/*.md`。

## 派发

Orca worker 为主路径，CLI 为回退（命令见 `references/transport.md`）：

```bash
ORCA=${ORCA_CLI_COMMAND:-/Applications/Orca.app/Contents/Resources/bin/orca}

$ORCA orchestration worker-start \
  --task-title "<议题>" --spec-file <brief> \
  --worktree current \
  --agent opencode --model opencode/nemotron-3.5-lightning-free --json
```

- **brief 首行固定**：「只读任务：禁止修改/创建/删除任何文件；只输出结论与证据。」
- brief ≤30 行，只含四块：只读声明、议题与视角、已知上下文、要回答的问题；输出契约指向 `references/seat-report.md`。
- agent 与 model 从注册表 `roles[].agents[]` 按 `priority` 选第一个可用组合；实际组合写入 ledger。
- `dispatchId` 是唯一地址：`worker-start` 后结束回合，不轮询；用 `worker-read` 读取、`inbox` 收信。
- 本仓是 npm workspaces monorepo：只读席位复用当前工作区，不写 `owns`、不装依赖、不跑全量测试。
- 需要更强模型时用 `--agent codex` / `--agent claude`（付费档，需用户指定）。
- **禁止嵌套派发**：席位不得调用其他 CLI；发现即判 `malformed`，不重派该家，直接换家。

## 收敛规则

- 不拼接原文；按「共识 / 分歧 / 已验证 / 假设 / 未决」重写。
- 每个选项必须写：做法、代价、失败模式、适用条件、推荐理由。
- 席位冲突时回到证据层（文件、命令、表名），不投票、不按模型强弱裁决。
- 席位一致不等于充分对抗：至少保留 1 条反例。
- 用户只看到收敛结果与证据摘要，不看到席位全文。

## 自进化（P4 复盘）

- **触发**：累计 ≥3 场需求讨论（feature 目录存在 `ledger.md` 且至少一行 `verdict=ok`），或累计 ≥3 次 `timeout` / `auth-fail` / `malformed` / `degraded`。未达阈值只记 ledger。
- **防过拟合**：单场样本禁止改技能；一次 worker 抖动不改池顺序，一次输出不合意不改契约。
- **证据坐标**：每条 pending 必须引用 `docs/superpowers/<feature>/ledger.md:<行号>` 或 `seats/<file>.md:<行号>`；无坐标一律 `rejected`。
- **三个可算指标**（只认这三个，未恶化不得改流程）：
  1. 席位回执一次合格率（首轮即合规的回执 / 总派发，目标 ≥80%）。
  2. `采纳` 列回填完整率（目标 100%）。
  3. design 批准后重大缺口次数（目标 0）。
- **审批**：用户逐条 `approved` / `rejected`；approved 必须记录最终 diff 或 commit，否则无效。
- **版本**：门禁或契约变更走 minor，措辞与锚点走 patch；同步 `metadata.updated`。
- 完整字段、指标口径与回滚规则见 `references/evolution.md`，统计用 `scripts/ma-report.py --evolution`。

## 产物路径

| 文件 | 路径 |
|------|------|
| design | `docs/superpowers/YYYY-MM-DD-<feature>/YYYY-MM-DD-<topic>-design.md`（遵循 brainstorming） |
| plan | `docs/superpowers/YYYY-MM-DD-<feature>/YYYY-MM-DD-<feature>-plan.md`（遵循 writing-plans） |
| ledger | `docs/superpowers/<YYYY-MM-DD>-<feature>/ledger.md` |
| 席位任务单与回执 | `docs/superpowers/<YYYY-MM-DD>-<feature>/seats/<phase>-<seat>.md` |
| P4 待审清单 | `docs/superpowers/evolution/pending.md` |

## 降级与失败

| 情况 | 处理 |
|------|------|
| 单家 worker / CLI 超时或认证失败 | 换下一家，ledger 记 `verdict` 与原因；不重试同一家超过一次 |
| 全部后端不可用 | 主 Agent 多角色自检，ledger 记 `agent=inline`、`verdict=degraded`，文档标「独立性不足」 |
| 回执缺段或不合规 | 重派 1 次；再不合规则降级该视角 |
| 席位嵌套派发其他 CLI | 判 `malformed`，不重派该家，直接换家 |
| 席位改动了文件 | 用 `git status` 还原该席位改动，重派更严格的 brief |
| 注册表与实机不符 | 按事实修正快速通道更新注册表与 `transport.md`，备注写核验命令 |
| 预算将超（3 轮） | 停止发散，用现有证据收敛并报告缺口 |
| 用户中途叫停 | 保留已产生证据，报告当前共识与未决 |

## 反模式

- 未显式触发就拉起 worker。
- 把席位自述当证据，未核验就写进 design。
- 把多席回答拼接成「共识」。
- 需求已明确仍派席凑「多智能体」。
- 让席位改文件、跑命令、写文档。
- 自造 design/plan 模板，偏离 superpowers。
- design 未批就写 plan，或 plan 未批就开始实施。
- 把 `采纳` 字段当人工审批；批准记录不绑定最终 diff。
- 单场讨论后就改技能（过拟合）。
- 席位嵌套派发其他 CLI；用 `--tools Read` 就断言「绝对无副作用」。

## 验收清单

- [ ] frontmatter `disable-model-invocation: true`，description 写明仅显式调用。
- [ ] 三个视角各跑通一次，`git status` 无文件改动。
- [ ] ledger 能追溯每个介入点的 seat/role/agent/dispatch/采纳。
- [ ] design/plan 位置与结构符合 superpowers。
- [ ] 全部后端不可用场景可降级并标注「独立性不足」。
- [ ] `ma-report.py --check-config` 通过，注册表引用的技能已安装。
- [ ] P4 pending 条目均有证据坐标，审批条目均绑定 diff/commit。
- [ ] 单场不触发技能修改；累计阈值生效。

## References

- 角色注册表（事实源）：`references/agent-roles.json`
- 席位任务单：`references/seat-brief.md`
- 席位回执：`references/seat-report.md`
- ledger（采纳唯一事实源）：`references/ledger.md`
- 派发命令与只读核验：`references/transport.md`
- 自进化机制：`references/evolution.md`
- 校验与统计：`scripts/ma-report.py`
- 流程上游：`superpowers:brainstorming`、`superpowers:writing-plans`、`grill-me`
