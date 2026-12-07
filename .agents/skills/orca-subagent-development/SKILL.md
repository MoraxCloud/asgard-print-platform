---
name: orca-subagent-development
description: 用 Orca worker 执行实施计划的子代理驱动开发流程（worm-print-platform 适配版）。实施阶段由单一实施 agent 按计划顺序执行，禁止并行派发；上下文压缩时必须完整保留实施计划。主 Agent 负责 foundation、合并与最终验收。适用于计划批准后的多任务实施、需要跨模型独立评审、或需要隔离 worktree 顺序开发的场景。关键词：多 Agent、worker、分派、顺序实施、盲审、worktree。
user-invocable: true
disable-model-invocation: false
metadata:
  version: 1.1.0
  updated: 2026-12-07
---

# Orca 子代理驱动开发（worm-print-platform 适配）

superpowers `subagent-driven-development` 的本仓库适配层：把「子代理」换成「Orca worker」。计划批准后由**同一个实施 agent** 按计划顺序逐个执行 task，不并行派发；主 Agent 保留 foundation、合并与最终签字。

**本仓库以本技能为准**；与 superpowers 原版冲突时，以本技能与 AGENTS.md（分层边界、验收清单）为准。

## 何时使用

- 实施计划已通过用户的「计划门」，且计划里存在至少一个可独立验证的 task。
- 需要跨模型独立评审，或需要隔离 worktree 顺序开发。
- 需要把讨论、实施、验收三类角色在物理与上下文上隔开。

**不使用**：单文件小改、foundation（见下节）、计划尚未批准、Orca 不可用（改为主 Agent 内联执行并标注「独立性不足」）。

## 角色与权限

| 角色 | 由谁承担 | 权限 | 产出 |
|------|----------|------|------|
| 协调者 / 执行器 | 主 Agent | 读写、跑测试、合并、最终签字 | 计划、ledger、证据、合并结果 |
| 讨论席位 | Orca worker | 只读 | 观点、证据、反例 |
| 实施席位 | Orca worker | 仅自己 worktree 的 `owns` 文件 | 代码 + 报告 |
| 评审席位 | Orca worker（全新会话） | 只读 diff 与证据 | PASS / BLOCK / ENV-FAIL / UNKNOWN |

主 Agent 不给自己签字验收；评审席位不参与起草，也不参与同一 task 的实施。实施阶段同一时刻只允许一个实施席位运行，禁止并发派发。

## 角色与 Agent 映射

映射文件：`.agents/skills/orca-subagent-development/references/agent-roles.json`（`schema_version=1`）。派发前按 `roles[].agents[]` 的 `priority` 选第一个可用组合。

- `deliberation-host` 只能由主 Agent 担任，禁止派遣。
- 只读席位（`read_only: true`）的 brief 必须写明「只读任务：禁止修改/创建/删除文件」。
- 白名单外的 agent 一律不派；白名单内的免费/付费组合直接使用，不再逐次询问（用户已授权）。
- agent 不可用或启动失败 → 回退到下一个 `priority`，并在 ledger 备注写降级原因。
- CLI 通道（`transport: cli`）没有 Orca 邮箱与决策门；用于实施时必须在该 task 的独立 worktree 内执行。
- 全部不可用 → 主 Agent 内联或顺序扮演，产物标「独立性不足」。
- 修改映射必须经用户批准：`version +1` 并追加 `changelog`（date / change / reason / evidence）。

## 执行顺序：单一 agent 严格串行

实施阶段不按依赖图并行，也不因 `owns` 互斥而拆成多个 worker；由**同一个实施 agent** 按 `plan.md` 的 task 顺序逐个执行。

1. **foundation 先行**：以下内容由主 Agent 单线程完成，记录 `foundation_sha`，不派 worker——
   - 模板 JSON 契约与诊断规则（`packages/contract`）；
   - 设计器宿主契约单一真源（`packages/canvas/src/host-contract.ts`）；
   - core 公共导出与子路径 exports（`packages/core`、各包 `package.json` exports）；
   - 样式/图标/主题令牌单一来源（`core/src/styles` 及其派生脚本产物约定）；
   - 包边界与 workspace 结构（根 `package.json`、分层 core → plugin-kit → canvas → 宿主不得破坏）。
2. **计划顺序即执行顺序**：严格按 `plan.md` 中的 task 编号与顺序执行；`depends` 非空的 task 必须等前置 task 复核并入账后再开始。
3. **单实例**：同一时刻只允许一个实施 dispatch（worker）运行；上一个 task 的报告复核、定向测试与 ledger 入账完成前，不得启动下一个 task。
   - 优先复用同一个实施 worktree；若每个 task 新建 worktree，`base_sha` 必须取上一 task 的 HEAD（堆叠），不得回退到 `foundation_sha`。
4. **同 agent 贯穿**：全部实施 task 使用同一个实施 agent 与模型，避免跨 task 上下文漂移；仅在 agent 不可用或连续失败时按 `agent-roles.json` 降级，并在 ledger 备注原因。
5. **禁止并行**：不得为提高吞吐同时派发多个实施 worker；任务之间即使 `owns` 完全互斥、没有依赖，也必须顺序执行。讨论席位与评审席位不受此限，但不得与实施席位同时修改文件。
6. **失败降级**：同一 task 连续两次失败，收回主 Agent 内联，不再派发。

执行顺序、`base_sha` 与 dispatch 结果写进 ledger，不靠记忆。

## 上下文压缩保护（强制）

`docs/collab/<日期>-<feature>/plan.md` 是执行阶段的唯一权威计划。**实施计划属于不可压缩内容**，任何上下文压缩、总结或交接都必须完整保留其 task 清单、执行顺序、依赖、`owns` 与完成标准，禁止用摘要替代原文。

- **落盘优先**：计划必须先写入 `plan.md` 再开始实施；不得只存在于对话上下文中。
- **计划锚点**：每个 brief 与每次 `send` 指令都必须写明 `plan: <plan.md 路径>`、当前 `task_id` 与剩余 task 顺序，便于压缩后重新定位。
- **压缩后重读**：检测到上下文被压缩或接手新会话时，先完整重读 `plan.md` 与 `ledger.md`，确认当前 task 与未完成 task 后再继续；不得凭记忆重建计划。
- **一致性校验**：若记忆中的计划与磁盘不一致，以 `plan.md` 为准；磁盘缺失或内容不完整时停止执行，先恢复计划。
- **计划变更**：调整 task、顺序或范围必须写回 `plan.md` 并在 ledger 备注，禁止只在对话里口头变更。
- **压缩自检**：继续执行前确认以下信息仍在上下文中：完整 task 列表与顺序、当前 task、已完成 task、下一 task、各 task 的完成标准。缺任一项即先重读，不得继续。

## Task 规格模板

每个派发必须有独立的 brief 文件（`docs/collab/<日期>-<feature>/briefs/T<n>.md`），字段固定：

| 字段 | 取值要求 |
|------|----------|
| `task_id` | `T<n>`，与计划一致 |
| `plan` | `plan.md` 路径；brief 与 `send` 指令必带，压缩后据此重读 |
| `owns` | 允许修改的文件 glob 列表，必须是 feature 文件名集合，不用目录级 glob |
| `depends` | 前置 task id 列表；空写 `[]` |
| `done` | 可机检标准：文件、行为、定向测试命令与期望结果 |
| `forbidden` | 禁止改动的文件、禁止跑全量测试、禁止 git push |
| `evidence` | 报告必须附的命令、退出码、diff 摘要、dispatch id |
| `base_sha` | 首个 task 为 foundation 之后的提交号，后续 task 为上一 task 的 HEAD；worker 与补丁都以它为基线 |

spec 末尾必须附回报要求：

```text
完成后必须用 Orca 协议回报：orchestration send --outcome succeeded \
  --task-id <preamble 的 taskId> --dispatch-id <preamble 的 dispatchId> \
  --subject "<标题>" --body "<结论+证据>"；不发 worker_done 视为未完成。
```

## 必用技能清单

brief 必填 `required_skills`，来源两处合并去重：

1. `references/agent-roles.json` 的 `extra_required_skills`；
2. 实施席位按 `owns` 匹配 `skills_by_extension`：先按扩展名，再按路径关键词。

参考映射（本仓库技能）：

- `.vue` / demos 宿主接入代码 → `worm-print-platform-integration`；
- 模板 JSON（`demos/templates/**`、面单/标签/小票版式）→ `print-template-json`；
- 语言包与 i18n 工具（`packages/i18n`、语言包 JSON）→ `worm-print-platform-i18n`；
- MCP 链路（`packages/mcp`、桌面客户端画布工具）→ `worm-print-platform-mcp`；
- 跨包契约改动（core → canvas → 宿主）→ `worm-print-platform-integration`；
- 发版相关 task → `releasing-official-version`。

派发 spec 必须包含：

```text
开始前必须加载以下技能并在报告中声明：<技能1>、<技能2>；报告缺少声明视为不合规。
```

校验：

- 报告元数据必须有 `skills_loaded:`；
- `skills_loaded ⊇ required_skills`，缺项即不合规，重派 1 次；
- 抽查 1 个技能，要求报告引用该技能的具体章节名或条目 id，防止「只声明不加载」。

## 派发与指挥命令

```bash
ORCA=${ORCA_CLI_COMMAND:-/Applications/Orca.app/Contents/Resources/bin/orca}
```

**派实施 worker**（独立 worktree，严格一次一个）：

```bash
$ORCA orchestration worker-start \
  --task-title "T<n> <标题>" \
  --spec-file docs/collab/<feature>/briefs/T<n>.md \
  --worktree new-top-level --repo id:<repoId> --name collab-<feature>-T<n> \
  --base-branch <base_sha> \
  --agent opencode --model opencode/deepseek-v4.1-flash-free \
  --json
```

首个 task 的 `base_sha` 为 foundation 提交；后续 task 取上一 task 的 HEAD（堆叠分支）。也可复用同一个实施 worktree，但不得并行。派发前确认 `worker-list` 中没有其他实施 worker 在跑。

**派只读讨论席**（复用当前工作区）：

```bash
$ORCA orchestration worker-start \
  --task-title "<议题>" --spec-file <brief> \
  --worktree current \
  --agent opencode --model opencode/nemotron-3.5-lightning-free --json
```

**追加指令**（worker 在跑、已停或已关都能发）：

```bash
$ORCA orchestration send --to dispatch:<dispatchId> \
  --subject "<主题>" --body "<指令>"
```

**读输出与收信**：

```bash
$ORCA orchestration worker-read --dispatch <dispatchId> --source auto
$ORCA orchestration worker-list
$ORCA orchestration inbox --limit 20
```

注意：

- 实施 worker **一次只派一个**；收到报告并完成复核、测试、ledger 入账后，才派下一个 task。
- 回执里的 `dispatchId` 是唯一地址；worker 自动回收后再 `send`，`delivery=reopened` 会生成**新的** dispatch/task id，后续指挥用新 id。
- 不要轮询；`worker-start` 后结束回合，Orca 会唤醒协调者。
- `--agent opencode2` 不支持 `--model`；需要指定模型时用 `--agent opencode`。
- 本仓库是 npm workspaces monorepo：worker 在自己的 worktree 内先 `npm install`，再跑定向命令；不要共享其他 worktree 的 `node_modules`。

## 报告契约

worker 报告固定六段（五个内容段 + 元数据），顺序不变：

```markdown
## 结论
## 改动
## 证据
## 风险
## 未决
## 元数据
```

「元数据」必须含四行：`dispatch_id:`、`task_id:`、`base_sha:`、`plan:`。缺任一段或元数据不全，视为不合规，重派一次。worker 若在实施中经历上下文压缩，必须先从 `plan:` 指向的文件重读计划，再继续并照实记录。

主 Agent 收到报告后必须自行复核，不直接采信：

1. `git diff --stat base_sha..HEAD` 核对文件清单与 `owns`；
2. 复跑 `done` 里的定向测试命令，记录退出码与完整输出；
3. 涉及渲染管线时核对出纸产物（PDF/截图）与断言结果，涉及模板时附契约校验（`packages/contract` 诊断）输出；
4. 结果写入 ledger 后才算该 task 完成。

常用定向复核命令：

```bash
npm run build                                # 全量构建
npm test -w @worm-print-platform/core        # core（表达式/渲染管线）
npm run test -w @worm-print-platform/render  # 渲染微服务（Playwright）
npm run build -w @worm-print-platform/canvas # canvas 及其样式派生
```

## 执行效果记录

ledger 表头固定 14 列：

```text
| task | role | agent | model | transport | dispatch | state | verdict | skills_ok | rework | branch | report | review | 备注 |
```

- `transport`：`orca` / `cli`
- `verdict`：`PASS` / `BLOCK` / `ENV-FAIL` / `UNKNOWN` / `-`
- `skills_ok`：`yes` / `no` / `-`
- `rework`：非负整数

评分按 `role + agent + model` 聚合：

```text
comp  = 报告五段齐全且 skills_ok=yes 时为 1，否则为 0
score = 0.6 * (succeeded / total) + 0.2 * mean(comp) + 0.2 * mean(1 - min(2, rework)/2)
```

汇总：`python3 .agents/skills/orca-subagent-development/scripts/orca-role-report.py --ledger <ledger 路径>`；校验映射：`--check-config`。

## 失败与熔断

| 信号 | 处理 |
|------|------|
| 未发 `worker_done`（escalation, `stopReason: finished`） | `worker-read` 看输出 → 自行验证 → `send` 要求补发 `worker_done`；结果错则重派 |
| 报告缺段/空产出/超行数 | 重派 1 次；再失败收回内联 |
| 越权改动（`owns` 之外） | 该 worktree 作废，缩小 `owns` 后重派 |
| 定向测试红 | 回滚该 task，最多返工 2 次；之后内联 |
| 契约漂移（模板 JSON / host-contract / exports / 样式令牌单一来源被 worker 改动） | 停止合并，回到 foundation |
| 上下文压缩后计划缺失/不完整 | 停止派发，完整重读 `plan.md` 与 `ledger.md`，恢复后才能继续 |
| 预算耗尽 | `BUDGET_STOP`：停止派发，保留分支与证据，报告用户 |

预算按池计：讨论 ≤6 turn、实施 ≤ task 数 + 2、评审 ≤2。默认免费模型；付费模型需用户指定。

## 淘汰与自我进化

- 样本数 < 3：只记录，不建议。
- 连续 3 次 `score < 0.7`：提议降级（priority 后移或移出默认链）。
- 连续 5 次 `score ≥ 0.9`：提议升级（priority 前移）。
- 淘汰 = 移入 `retired[]`，不删除记录；仍可手工指定。
- 主 Agent 只提议，附 dispatch id 证据；用户批准后才改 `agent-roles.json`，`version +1` 并写 `changelog`。

## 与三个硬门的衔接

1. **需求门**：grill-me/grilling 澄清 + 设计批准。本技能不参与。
2. **计划门**：实施计划批准。**通过前不得派任何实施 worker**；讨论与评审 worker 不受此限。
3. **合入门**：全部 task 完成、盲审 PASS、定向测试通过后，由用户批准合并与提交。主 Agent 不自行合并到共享分支（默认开发分支为 master）。

## 证据与产物

模板源文件在 `references/templates/`（brief / report / review / ledger），每个 feature 复制到自己的目录后填写，不要直接改模板。`plan.md` 必须包含完整 task 清单、执行顺序、依赖、`owns` 与完成标准，执行期间不得删减或省略。

```text
docs/collab/<日期>-<feature>/
  design.md
  plan.md
  ledger.md          # 14 列：task|role|agent|model|transport|dispatch|state|verdict|skills_ok|rework|branch|report|review|备注
  briefs/T<n>.md
  reports/T<n>.md
  reviews/T<n>.md
  evidence/
```

`ledger.md` 每行一个 task，`dispatch` 列写回执里的 `dispatchId`；worker 被重开时保留旧行并追加新行，不覆盖。

## 反模式

- 把 worker 自述当证据：未复跑命令、未核对 diff 就记完成。
- 并发派发实施 worker：即使 `owns` 互斥、没有依赖，也违反单实例顺序执行。
- 压缩上下文后凭记忆重建计划：必须从 `plan.md` 重读，不得省略 task 清单、顺序与完成标准。
- 把计划摘要当计划原文：交接或压缩时只留结论、丢掉 task 明细，等同于计划丢失。
- worker 兼验收：同一会话既写又审，独立性为零。
- 计划未批准就派实施 worker：绕过计划门。
- 用 `@all` 唤醒已回收的 worker：群发只覆盖 live dispatch，已回收的必须单独 `send`。
- worker 改 `packages/echarts` 兼容镜像而不改真源 `marketplace/plugins/echarts`：镜像由脚本同步生成，改错位置必然漂移。
