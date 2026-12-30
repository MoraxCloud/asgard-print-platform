# 2026-12-08 multi-agent-requirements 技能改造设计

## 意图

本仓 `.agents/skills/orca-subagent-development` 目前只承担只读讨论与合入前盲审，需求讨论阶段的跨模型发散在本仓没有承载。worm-base-ai 已把同类技能整体替换为 `multi-agent-requirements`（`SKILLS-INDEX.md` 记「替代原 Orca 只读评审链路技能」），用户决定本仓严格对齐该口径：技能只覆盖需求阶段，评审链路删除，本仓既有角色定义并入新技能。

## 目标

1. 技能改名为 `multi-agent-requirements`，仅覆盖需求阶段：`grill-me` → P1 候选方案 / P2 方案对比 → design（`superpowers:brainstorming`）→ P3 设计缺口扫描 → plan（`superpowers:writing-plans`）→ 结束；P4 累计复盘。
2. 席位采用「视角 × 角色」两层：三个固定视角提供问题清单，具体由哪个角色回答从注册表选。
3. 注册表 `references/agent-roles.json` 是唯一事实源；Orca worker 为主传输，CLI 为回退。
4. 产物落到本仓 superpowers 的实际路径，不复制模板。

## 非目标

- 不实施、不改产品代码、不跑构建；不做代码评审或合入前盲审。
- 不迁移、也不重写 `docs/collab/` 历史产物。
- 不新增 `providers.json`（避免与 `agent-roles.json` 双份事实源）。
- 不改 superpowers 插件、不改 `AGENTS.md`。

> 后续变更（2026-12-08，设计定稿后）：用户确认删除 `docs/collab/2026-12-07-offline-font-strategy/`，`docs/collab/` 目录已随之移除。

## 反目标

出现以下任一即视为本次改造失败：

- 未显式调用就拉起 worker；
- 席位改文件或跑写命令；
- 把席位自述当证据；
- 单场讨论就修改技能文件。

## 约束

- **只读是尽力而为**：Orca brief 声明 + 派发前后 `git status` 核验，不以 agent 自述为准。
- `dispatchId` 是唯一地址；`worker-start` 后结束回合，不轮询。
- 本仓是 npm workspaces monorepo：席位复用当前工作区，不装依赖、不跑全量测试。
- 费用：默认免费模型；付费模型需用户指定。
- 写入规范：UTF-8 无 BOM，单次写入 ≤500 行。

## 方案（用户已选：视角 + 角色两层）

### 视角（固定问题清单）

| 视角 | seat slug | 关注点 |
|------|-----------|--------|
| 需求与价值 | `values` | 谁用、为什么、成功标准、非目标、反目标 |
| 架构与领域 | `architecture` | 边界、依赖、现有代码承接、约束与风险 |
| 对抗与反例 | `adversarial` | 反例、失败模式、隐藏前提、更简方案 |

### 角色（来自 `agent-roles.json`）

`deliberation-host` 只由主 Agent 担任，不派发。其余 8 个只读角色声明各自可承担的视角（新增 `perspectives` 字段）。

### 每轮组席规则

1. 先按改动范围选 1 个领域角色：core / 渲染 / 分页 → `render-core-expert`；模板与契约 → `template-contract-expert`；语言包 → `i18n-expert`；设计器与样式 → `designer-ui-expert`；客户端 / 服务 / MCP → `desktop-services-expert`；跨包边界 → `code-reviewer`。
2. 固定加入 `monorepo-architect`（架构与领域）与 `red-team`（对抗与反例）。
3. 需求与价值视角由该领域角色兼任；无明确领域时由 `monorepo-architect` 兼任。
4. 每轮最多 4 席；同一介入点不重复派同一角色；全局最多 3 轮。

### 介入点

| 介入点 | 时机 | 产出 |
|--------|------|------|
| P1 候选方案 | 用户给不出方向 | 每席 1 个主推方案 + 1 个反例 |
| P2 方案对比 | 已有候选 | 每个候选的取舍、失败模式、证据 |
| P3 设计缺口扫描 | design 成形后、批准前 | 缺失输入、失败模式、未决项 |
| P4 复盘 | 累计 ≥3 场或 ≥3 次异常 | 不派席；主 Agent 生成 pending 条目 |

## 结构（文件级）

```text
.agents/skills/multi-agent-requirements/
  SKILL.md                      # v3.0.0，P1–P4 主流程 + 门禁 + 反模式
  references/agent-roles.json   # schema_version 2 / version 4：+perspectives，changelog 追加
  references/seat-brief.md      # 任务单模板（含三视角问题清单）
  references/seat-report.md     # 四段回执 + 元数据（seat/role/agent/dispatch_id/phase/time/skills_loaded）
  references/ledger.md          # 9 列：phase/seat/role/agent/dispatch/verdict/采纳/证据/备注
  references/transport.md       # Orca worker 命令、CLI 回退、只读核验
  references/evolution.md       # P4 契约：坐标、三指标、审批、回滚
  scripts/ma-report.py          # --check-config / --ledger / --evolution
```

删除：`references/templates/`（brief/report/review/ledger 四份副本）、`scripts/orca-role-report.py`（由 `ma-report.py` 取代）。

## 门禁（硬约束）

1. 未显式调用不派发任何 worker 或 CLI。
2. 席位只读：禁止修改 / 创建 / 删除文件，禁止嵌套派发。
3. 主 Agent 是唯一写文档者。
4. 设计未获批不写计划；计划未获批不进入实施。
5. 席位自述不是证据：引用前核验，标注 `verified` / `inferred` / `assumption` / `preference`。
6. 全部后端不可用时降级主 Agent 自检，文档与 ledger 标「独立性不足」。
7. P4 只产出 pending 条目；未获人工审批不得改技能；审批必须绑定最终 diff 或 commit。
8. 注册表是事实源；`transport.md` 只是可读镜像。

## 产物路径

| 文件 | 路径 |
|------|------|
| design | `docs/superpowers/YYYY-MM-DD-<feature>/YYYY-MM-DD-<topic>-design.md`（遵循 brainstorming） |
| plan | `docs/superpowers/YYYY-MM-DD-<feature>/YYYY-MM-DD-<feature>-plan.md`（遵循 writing-plans） |
| ledger | `docs/superpowers/<YYYY-MM-DD>-<feature>/ledger.md` |
| 席位任务单与回执 | `docs/superpowers/<YYYY-MM-DD>-<feature>/seats/<phase>-<seat>.md` |
| P4 待审清单 | `docs/superpowers/evolution/pending.md` |

## 我的判断（builder 可直接执行）

- **版本 3.0.0**：门禁、契约、目录全部改动，属破坏性重写。
- **`code-reviewer` 角色保留**，`perspectives` 为 `["adversarial","values"]`，只用于读码核验设计假设，不承担代码评审。
- **不引入 `providers.json`**：`agent-roles.json` 的 whitelist + roles 已是完整注册表。
- **删除 `scripts/superpowers_doc_output.py archive` 步骤**：本仓无该脚本，归档交给 git。
- **「评审前冻结」改为「派发前快照」**：派发前记录 `git status` 与 `git diff | shasum -a 256`，派发后核验无改动；席位产生改动即用 `git status` 还原并重派更严格的 brief。
- **`disable-model-invocation: true`**：与 base-ai 一致，仅显式调用。

## 留给实施者

- 三个视角问题清单的最终措辞（要能直接贴进 brief）。
- `ma-report.py --evolution` 的三指标计算细节。
- 技能内对 `AGENTS.md` 与 superpowers 技能的交叉引用措辞。
