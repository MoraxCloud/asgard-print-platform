---
name: orca-subagent-development
description: 用 Orca worker 承担只读讨论与合入前盲审；实施一律主 Agent 内联，不派实施 worker。适用于需要跨模型独立评审、需要物理隔离只读席位、计划批准后需要独立盲审的场景。关键词：盲审、只读评审、评审冻结、合入门、Orca worker、跨模型评审、独立性。
user-invocable: true
disable-model-invocation: false
metadata:
  version: 2.0.0
  updated: 2026-12-07
---

# Orca 只读评审链路（worm-print-platform 适配）

本仓库只把 Orca worker 用于**只读讨论**与**合入前盲审**。探索、实施、验收全部由主 Agent 内联完成；串行派发实施没有并行收益，只剩 brief、派发、返工、复评的固定开销（决策依据：与 worm-base-ai v2 对齐，用户批准）。

与 superpowers 原版 `subagent-driven-development` 冲突时，以本技能与 AGENTS.md（语言、编码原则、分层边界、验收清单）为准。

## 何时使用

- 需要跨模型独立视角：设计讨论、风险反例、方案对比。
- 合入前需要独立盲审，且评审者不能带起草上下文。
- 需要物理隔离的只读席位，防止评审顺手改文件。

**不使用**：实施（任何规模，包括「独立小文件」）、单文件小改、计划尚未批准、Orca 不可用（改为主 Agent 自检并标注「独立性不足」）。

## 角色

| 角色 | 由谁承担 | 权限 | 产出 |
|------|----------|------|------|
| 协调 / 实施 / 合并 | 主 Agent | 读写、跑测试、合并、最终签字 | 计划、代码、证据、ledger |
| 讨论席位 | Orca worker | 只读 | 观点、证据、反例 |
| 评审席位 | Orca worker（全新会话） | 只读 diff 与证据 | PASS / BLOCK / ENV-FAIL / UNKNOWN |

主 Agent 不给自己签字验收；评审席位不参与起草，也不参与同任务的实施。实施阶段零派发、零 brief。

## 角色与 Agent 映射

映射文件：`.agents/skills/orca-subagent-development/references/agent-roles.json`（`schema_version=1`）。派发前按 `roles[].agents[]` 的 `priority` 选第一个可用组合。

- `deliberation-host` 只能由主 Agent 担任，禁止派遣。
- 只读席位（`read_only: true`）的 brief 必须写明「只读任务：禁止修改/创建/删除文件」。
- 白名单外的 agent 一律不派；白名单内的免费/付费组合直接使用，不再逐次询问（用户已授权）。
- agent 不可用或启动失败 → 回退到下一个 `priority`，并在 ledger 备注写降级原因。
- 全部不可用 → 主 Agent 自检，产物标「独立性不足」。
- 修改映射必须经用户批准：`version +1` 并追加 `changelog`（date / change / reason / evidence）。
- 校验映射：`python3 .agents/skills/orca-subagent-development/scripts/orca-role-report.py --check-config`。

## 派发只读席位

```bash
ORCA=${ORCA_CLI_COMMAND:-/Applications/Orca.app/Contents/Resources/bin/orca}

$ORCA orchestration worker-start \
  --task-title "<议题>" --spec-file <brief> \
  --worktree current \
  --agent opencode --model opencode/nemotron-3.5-lightning-free --json
```

- 只读席位复用当前工作区，不写 `owns`。
- brief 不超过 20 行，只含四块：议题、diff 范围（`base..HEAD`）、验收清单、证据路径；需加载的技能写在验收清单首行。
- brief 首行必须写：「只读任务：禁止修改/创建/删除任何文件；只输出结论与证据。」
- brief 必须写明需加载的技能（如 `print-template-json`、`worm-print-platform-integration`）；报告 `skills_loaded:` 必须覆盖全部必需技能，缺项按不合规处理。
- 需要更强模型时用 `--agent codex` / `--agent claude`；`--agent opencode2` 不支持 `--model`。
- 回执里的 `dispatchId` 是唯一地址。不要轮询，`worker-start` 后结束回合，Orca 会唤醒协调者。
- 本仓库是 npm workspaces monorepo：只读席位复用当前工作区，不重装依赖、不跑全量测试。

读输出与收信：

```bash
$ORCA orchestration worker-read --dispatch <dispatchId> --source auto
$ORCA orchestration worker-list
$ORCA orchestration inbox --limit 20
```

## 评审前冻结

盲审必须在冻结快照上进行，否则会出现「证据早于代码」的假 BLOCK：

1. 完成最后一次代码/测试改动；
2. 按顺序跑完全部证据（构建、定向测试、类型检查、必要的 E2E）；
3. 记录 `git diff | shasum -a 256` 与关键文件 mtime；
4. 派出盲审后再改任何产品/测试文件，本轮评审作废；
5. 只采信「日志时间晚于文件 mtime」的证据；证据缺失按 BLOCK 处理。

## 报告契约

评审报告固定四段，顺序不变：

```markdown
## 结论
## 证据
## 风险
## 未决
```

末尾附元数据四行：`dispatch_id:`、`task_id:`、`base_sha:`、`skills_loaded:`。缺段或元数据不全视为不合规，重派一次；再不合规就改由主 Agent 自检并在 ledger 标「独立性不足」。

主 Agent 不直接采信报告：`PASS` 也要自己核对 diff 与定向测试，`BLOCK` 要逐条复核实证，区分「真实缺陷」与「误读现状」。

复核命令（按改动范围选）：

```bash
npm run build                                # 全量构建
npm test -w @worm-print-platform/core        # core（表达式/渲染管线）
npm run test -w @worm-print-platform/render  # 渲染微服务（Playwright）
npm run build -w @worm-print-platform/canvas # canvas 及其样式派生
```

- 涉及渲染管线：核对出纸产物（PDF/截图）与断言结果；
- 涉及模板：附契约校验（`packages/contract` 诊断）输出；
- 涉及 canvas 样式：确认真源在 `packages/core/src/styles`；涉及图表插件时真源在 `marketplace/plugins/echarts`，`packages/echarts` 是脚本同步生成的兼容镜像。

## 合入门

1. 盲审 PASS；
2. 定向测试通过（主 Agent 复跑，记录命令与退出码）；
3. 用户批准合并/提交。

三步缺一不合并。主 Agent 不自行合并到共享分支（默认开发分支为 master）。

## ledger

每个 feature 一份 ledger，7 列：

```text
| task | role | agent | dispatch | verdict | 证据 | 备注 |
```

- 评审/讨论席位一行一条，`dispatch` 写回执里的 `dispatchId`。
- 内联 task 也记一行：`role=inline`，`证据` 写定向测试命令与退出码，`备注` 写改动摘要。
- worker 被重开时保留旧行并追加新行，不覆盖。
- dispatch 状态（`failed` / `stopped` / `dispatched`）不作为完成证据，只认 diff、测试与报告内容。

## 证据与产物

```text
docs/collab/<日期>-<feature>/
  design.md
  plan.md
  ledger.md
  briefs/<task>.md      # 评审 brief，≤20 行
  reports/<task>.md
  reviews/<task>.md
  evidence/
```

`plan.md` 是执行阶段的唯一权威计划；上下文压缩或接手新会话时，先完整重读 `plan.md` 与 `ledger.md`，不得凭记忆重建。模板源文件在 `references/templates/`（review / report / ledger 继续使用；brief 模板 v2 起存档），每个 feature 复制到自己的目录后填写，不要直接改模板。

## 失败与降级

| 信号 | 处理 |
|------|------|
| 未发 `worker_done`（escalation, `stopReason: finished`） | `worker-read` 看输出 → 自行验证 → `send` 要求补发 `worker_done`；结果错则重派 |
| 报告缺段/空产出/超行数 | 重派 1 次；再失败改由主 Agent 自检 |
| 报告未声明必需技能 | 重派 1 次；仍缺失按不合规处理 |
| 只读席位改动了文件 | 用 `git status` 还原该席位改动，重派更严格的 brief |
| 预算耗尽 | `BUDGET_STOP`：停止派发，保留证据，报告用户 |

预算按池计：讨论 ≤6 turn、评审 ≤2。默认免费模型；付费模型需用户指定。

## 反模式

- 串行派发实施：没有并行收益，只有派发与返工开销。
- 同一文件拆成多段串行派发：每段都要重读设计、重新返工。
- 让免费模型接核心服务逻辑：返工率高于直接内联。
- 把 worker 自述当证据：未复跑命令、未核对 diff 就记完成。
- 用 dispatch 状态代替 git 与测试证据。
- worker 兼验收：同一会话既写又审，独立性为零。
- 计划未批准就派评审：绕过计划门。
- 评审期间改产品/测试文件：本轮评审作废。
- 用 `@all` 唤醒已回收的 worker：群发只覆盖 live dispatch，已回收的必须单独 `send`。
- 改 `packages/echarts` 兼容镜像而不改真源 `marketplace/plugins/echarts`：镜像由脚本同步生成，改错位置必然漂移。
