# multi-agent-requirements 技能改造实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `.agents/skills/orca-subagent-development` 原地改写为只覆盖需求阶段的 `multi-agent-requirements`，席位采用「视角 × 角色」两层，角色注册表并入技能。

**Architecture:** SKILL.md 承载 P1–P4 主流程与硬门禁；`references/` 拆分为注册表、任务单、回执、ledger、传输、自进化六份契约；`scripts/ma-report.py` 承担注册表校验、ledger 汇总与 P4 指标统计。Orca worker 为主传输，CLI 为回退。

**Tech Stack:** Markdown 技能文档 + Python 3 只读脚本 + Orca worker。

**Spec:** `docs/superpowers/specs/2026-12-08-multi-agent-requirements-skill-design.md`

## Global Constraints

- 全部文件 UTF-8 无 BOM；单次写入 ≤500 行。
- 技能目录最终名：`.agents/skills/multi-agent-requirements/`。
- 产物路径：design → `docs/superpowers/specs/`，plan → `docs/superpowers/plans/`，ledger/seats → `docs/superpowers/<YYYY-MM-DD>-<feature>/`，pending → `docs/superpowers/evolution/pending.md`。
- 只读约束以「brief 声明 + 派发前后 `git status` / diff 哈希核验」为准，不以 agent 自述为准。
- 不新增 `providers.json`；`agent-roles.json` 是唯一注册表事实源。
- 不改 `AGENTS.md`、不改 superpowers 插件、不迁移 `docs/collab/`。
- 不自动提交；完成改动后报告 `git diff --stat` 等用户裁决。

## Review Focus

- 旧技能名残留（`orca-subagent-development`）会让后来者加载到已删除的目录。
- 旧产物路径（`docs/collab/`）残留会让 ledger 与 design/plan 分散。
- 评审链路残留（PASS/BLOCK、合入门、评审前冻结）会与新门禁冲突。
- `agent-roles.json` 增加 `perspectives` 后脚本未同步校验，注册表可漂移。
- ledger 列变化后脚本按旧表头解析，旧 `docs/collab` ledger 会统计失败。

---

### Task 1: 目录改名与注册表升级

**Files:**
- Move: `.agents/skills/orca-subagent-development/` → `.agents/skills/multi-agent-requirements/`
- Modify: `.agents/skills/multi-agent-requirements/references/agent-roles.json`

**Interfaces:**
- Produces: `schema_version: 2`、`version: 4`、每个角色带 `perspectives: string[]`（取值 `values|architecture|adversarial`），供 SKILL.md 与 `ma-report.py --check-config` 使用。

- [ ] **Step 1: 改名目录**

```bash
git mv .agents/skills/orca-subagent-development .agents/skills/multi-agent-requirements
```

- [ ] **Step 2: 升级 `agent-roles.json`**

`schema_version` 改 2，`version` 改 4，`updated` 改 `2026-12-08`，`changelog` 头部追加一条：视角×角色、删除评审链路、注册表并轨。为每个角色加 `perspectives`：

```text
deliberation-host        []
monorepo-architect       ["architecture","values"]
code-reviewer            ["adversarial","values"]
designer-ui-expert       ["architecture","values","adversarial"]
render-core-expert       ["architecture","values","adversarial"]
template-contract-expert ["architecture","values","adversarial"]
i18n-expert              ["architecture","values","adversarial"]
desktop-services-expert  ["architecture","values","adversarial"]
red-team                 ["adversarial"]
```

- [ ] **Step 3: 校验 JSON 可解析**

Run: `python3 -m json.tool .agents/skills/multi-agent-requirements/references/agent-roles.json > /dev/null`
Expected: 退出码 0，无输出。

---

### Task 2: 重写 SKILL.md（v3.0.0）

**Files:**
- Modify: `.agents/skills/multi-agent-requirements/SKILL.md`（整体重写）

**Interfaces:**
- Consumes: Task 1 的 `perspectives` 字段。
- Produces: 后续 reference 文件与脚本引用的路径、命令、门禁编号。

- [ ] **Step 1: 写 frontmatter 与定位**

`name: multi-agent-requirements`；`disable-model-invocation: true`；`metadata.version: 3.0.0`；`updated: 2026-12-08`。description 写明：需求阶段、多只读席位发散收敛、仅显式调用、不实施不评审。

- [ ] **Step 2: 写「何时使用 / 不使用 / 硬门禁」**

门禁 8 条：未显式调用不派发；席位只读且禁止嵌套派发；主 Agent 唯一写文档者；design 未批不写 plan、plan 未批不实施；席位自述非证据（四类标注）；全部后端不可用降级并标「独立性不足」；P4 只产 pending，人工审批 + diff 绑定 + bump；注册表是事实源。

- [ ] **Step 3: 写流程与席位表**

流程：`grill-me` → 分支（需求明确进 P2；用户要方案进 P1）→ 并行派席 → 收敛 2–3 个选项 → `superpowers:brainstorming` 写 design → P3 缺口扫描 → `superpowers:writing-plans` → 结束 → P4 累计触发。

视角表三行（values/architecture/adversarial）；领域角色选择表六行（core/渲染/分页→render-core-expert；模板与契约→template-contract-expert；语言包→i18n-expert；设计器与样式→designer-ui-expert；客户端/服务/MCP→desktop-services-expert；跨包边界→code-reviewer）；每轮 ≤4 席、≤3 轮、同介入点不重复派同一角色。

- [ ] **Step 4: 写派发、收敛、P4、产物、降级、反模式、验收清单**

派发：`worker-start` 命令、brief ≤20 行、dispatchId 唯一地址、不轮询、派发前快照（`git status` + `git diff | shasum -a 256`）、派发后核验无改动。收敛：按「共识/分歧/已验证/假设/未决」重写，每选项写做法、代价、失败模式、适用条件、推荐理由，至少保留 1 条反例。产物表用 Spec 中路径。

- [ ] **Step 5: 自检**

Run: `grep -n "orca-subagent-development\|docs/collab\|PASS\|BLOCK\|合入门\|评审前冻结" .agents/skills/multi-agent-requirements/SKILL.md`
Expected: 无输出。

---

### Task 3: 三份契约文件（brief / report / ledger）

**Files:**
- Create: `.agents/skills/multi-agent-requirements/references/seat-brief.md`
- Create: `.agents/skills/multi-agent-requirements/references/seat-report.md`
- Create: `.agents/skills/multi-agent-requirements/references/ledger.md`

**Interfaces:**
- Produces: brief 首行只读声明与三视角问题清单；回执四段（结论/证据/风险/未决）+ 元数据 7 行（seat/role/agent/dispatch_id/phase/time/skills_loaded）；ledger 9 列表头，供 Task 6 脚本解析。

- [ ] **Step 1: `seat-brief.md`**

复制到 `docs/superpowers/<日期>-<feature>/seats/<phase>-<seat>.md`。固定块：只读声明（首行）、席位与阶段、议题、已知上下文（用户原话逐字、相关文件、已排除方案）、按视角给出 3 条要回答的问题、输出契约（≤80 行、四类标注）、禁止事项（不改文件/不跑写操作/不嵌套派发/不代替写文档）。

- [ ] **Step 2: `seat-report.md`**

四段顺序固定；证据段强制标注 `verified` / `inferred` / `assumption` / `preference`；元数据缺失即不合规。注明「采纳不进回执」，唯一事实源是 ledger。

- [ ] **Step 3: `ledger.md`**

表头：

```text
| phase | seat | role | agent | dispatch | verdict | 采纳 | 证据 | 备注 |
```

填写规则：phase ∈ P1/P2/P3；seat ∈ values/architecture/adversarial；agent 写 `orca:opencode/nemotron-3.5-lightning-free` 或 `cli:codex/config`；dispatch 写 dispatchId 或 `inline`；verdict ∈ ok/timeout/auth-fail/malformed/degraded；采纳 ∈ adopted/partial/rejected + 一句理由；重派保留旧行追加新行。

- [ ] **Step 4: 自检**

Run: `grep -c "verified" .agents/skills/multi-agent-requirements/references/seat-report.md`
Expected: ≥1。

---

### Task 4: 传输契约 `transport.md`

**Files:**
- Create: `.agents/skills/multi-agent-requirements/references/transport.md`

**Interfaces:**
- Consumes: Task 1 注册表 whitelist（orca/cli 两类 transport）。
- Produces: SKILL.md「派发」章节引用的命令模板。

- [ ] **Step 1: 写 Orca 主路径**

```bash
ORCA=${ORCA_CLI_COMMAND:-/Applications/Orca.app/Contents/Resources/bin/orca}
$ORCA orchestration worker-start --task-title "<议题>" --spec-file <brief> \
  --worktree current --agent opencode --model opencode/nemotron-3.5-lightning-free --json
$ORCA orchestration worker-read --dispatch <dispatchId> --source auto
$ORCA orchestration worker-list
$ORCA orchestration inbox --limit 20
```

写明：只读席位复用当前工作区、不写 `owns`、不装依赖、不跑全量测试；`worker-start` 后结束回合，不轮询。

- [ ] **Step 2: 写 CLI 回退**

按 `agent-roles.json` whitelist：`qoder -p --permission-mode plan --disallowed-tools "Write,Edit,Bash"`、`qodercn -p --tools Read`、`codebuddy -p --tools Read --no-session-persistence --permission-mode plan`、`pi -p --no-tools`、`codex exec -s read-only -c 'approval_policy="never"'`、`claude -p --allowedTools Read --permission-mode plan`。注明只读是尽力而为、`--tools ""` 禁用。

- [ ] **Step 3: 写并行、超时与失败处置**

三家并行；单家 180s 超时换下一家；同一家不重试超过一次；嵌套派发判 `malformed`；全部失败降级 inline 并在 ledger 标「独立性不足」。

- [ ] **Step 4: 自检**

Run: `grep -n "providers.json" .agents/skills/multi-agent-requirements/references/transport.md`
Expected: 无输出。

---

### Task 5: 自进化契约 `evolution.md`

**Files:**
- Create: `.agents/skills/multi-agent-requirements/references/evolution.md`

**Interfaces:**
- Produces: pending 条目字段与三指标口径；`ma-report.py --evolution` 输出格式。

- [ ] **Step 1: 写四条不变量**

席位只读；主 Agent 唯一写文档者；design 未批不 plan、plan 未批不实施；技能修改必须人工审批 + 绑定 diff/commit + bump。

- [ ] **Step 2: 写触发阈值、证据坐标、三指标**

阈值：≥3 场（feature 目录存在 ledger 且至少一行 `ok`）或 ≥3 次异常。坐标：`docs/superpowers/<feature>/ledger.md:<行号>` 或 `seats/<file>.md:<行号>`，失效即 rejected。指标：回执一次合格率 ≥80%；采纳回填率 100%；design 批准后重大缺口 0。

- [ ] **Step 3: 写 pending 字段、审批、快速通道、回滚、反模式**

字段沿用 base-ai（类型/触发指标/证据坐标/问题/建议/不变量检查/状态/审批人/最终 diff 或 commit/目标版本）。快速通道仅限事实修正（不可用、版本、路径漂移）；能力扩张必须审批。

- [ ] **Step 4: 自检**

Run: `grep -n "docs/superpowers/evolution/pending.md" .agents/skills/multi-agent-requirements/references/evolution.md`
Expected: 命中 ≥1。

---

### Task 6: 脚本替换为 `ma-report.py`

**Files:**
- Move: `.agents/skills/multi-agent-requirements/scripts/orca-role-report.py` → `.agents/skills/multi-agent-requirements/scripts/ma-report.py`
- Modify: 同名文件

**Interfaces:**
- Consumes: Task 1 注册表；Task 3 ledger 9 列（同时兼容旧 7 列 `docs/collab` ledger）。
- Produces: `--check-config`（校验注册表 + `perspectives` 合法性）、`--ledger <path>`（按 role/agent 聚合）、`--evolution <dir>`（统计 feature 数、异常数、采纳回填率）。

- [ ] **Step 1: 改名**

```bash
git mv .agents/skills/multi-agent-requirements/scripts/orca-role-report.py \
  .agents/skills/multi-agent-requirements/scripts/ma-report.py
```

- [ ] **Step 2: 扩展 `--check-config`**

校验：角色 id 不重复；`read_only` 必须 true；`host_only` 不得配 agent；agent 与 model 在白名单；`perspectives` 非 host 角色至少 1 个且取值合法；`extra_required_skills` 已安装（缺失仅警告）。

- [ ] **Step 3: 扩展 `--evolution`**

扫描 `docs/superpowers/*/ledger.md`：统计场数、异常行数、`采纳` 回填率；输出是否达到 pending 阈值。无坐标的改动建议直接标 `rejected`（只输出提示，不写文件）。

- [ ] **Step 4: 校验**

Run: `python3 .agents/skills/multi-agent-requirements/scripts/ma-report.py --check-config`
Expected: `CONFIG OK: 9 roles, 8 whitelist entries`.
Run: `python3 .agents/skills/multi-agent-requirements/scripts/ma-report.py --ledger docs/collab/2026-12-07-offline-font-strategy/ledger.md`
Expected: 退出码 0，表头按旧 7 列解析成功。

---

### Task 7: 清理旧文件与全仓核验

**Files:**
- Delete: `.agents/skills/multi-agent-requirements/references/templates/`（4 个文件）

- [ ] **Step 1: 删除模板副本**

```bash
git rm -r .agents/skills/multi-agent-requirements/references/templates
```

- [ ] **Step 2: 全仓残留检查**

Run: `grep -rn "orca-subagent-development\|orca-role-report\|references/templates" .agents/skills .agents/plugins docs/*.md 2>/dev/null`
Expected: 无输出。

- [ ] **Step 3: 结构核对**

Run: `find .agents/skills/multi-agent-requirements -type f | sort`
Expected: 仅 `SKILL.md`、`references/agent-roles.json`、`references/seat-brief.md`、`references/seat-report.md`、`references/ledger.md`、`references/transport.md`、`references/evolution.md`、`scripts/ma-report.py`。

- [ ] **Step 4: 通读一次并报告**

从头读 `SKILL.md` 与六份 reference，确认命令、路径、门禁编号互相对得上；输出 `git diff --stat` 与遗留风险，交用户决定是否提交。
