# .orca · 项目 bots 团队

本目录是 worm-print-platform 的 Orca bots 团队配置，由 `scripts/orca-team.mjs` 读取与校验。

## 目录结构

```
.orca/
├── team.json                     # 团队清单与 assembly 规则
├── README.md                     # 本文件
└── members/<id>/
    ├── member.json               # 成员角色、可用 agent、模型、技能
    └── SOUL.md                   # 成员的角色设定（权威来源）
```

## 字段

`team.json`：

- `schemaVersion`：配置版本，当前为 `1`。
- `main`：主 bot 的成员 id，必须在 `members` 中。
- `members`：团队成员 id 列表，对应 `members/<id>/` 目录。
- `assembly.maxMembersPerTask`：单次任务最多拉入的成员数（正整数）。
- `assembly.allowNewMembers`：新成员策略，`never` 或 `propose-with-approval`。
- `moderation`：群聊主持规则，`host` 为兼任主持人的成员 id，`rules` 为 R1–R7 硬约束原文，`escalation.triggers` / `escalation.action` 为升级阈值与动作。规则正文只存于 `team.json`，其他文档只做指向，不复制。

`member.json`：

- `id`：成员 id，必须与目录名一致。
- `name`：成员显示名（不区分大小写不得重名）。
- `purpose`：一句话职责。
- `role`：`main` 或 `member`，团队必须恰好一个 `main`。
- `agents.allowed`：该成员可使用的 agent 列表。
- `agents.default`：默认 agent，必须在 `allowed` 中。
- `model`：可选模型覆盖，`null` 表示用 agent 默认。
- `skills`：预留的技能列表。
- `soul`：SOUL 文件相对路径，默认 `SOUL.md`。

## 命令

```bash
npm run orca:team -- validate            # 校验团队配置（含本机已安装 agent）
npm run orca:team -- status              # 对比团队成员与 Orca 中已有 bots
npm run orca:team -- sync --dry-run      # 只打印将执行的创建命令
npm run orca:team -- sync               # 为缺失成员创建 Orca bot
npm run orca:team -- sync --only <id>    # 只同步指定成员
npm run orca:team -- sync --worktree <selector>
npm run test:orca-team                  # 运行配置工具测试
```

## 运行时读取机制

Orca bot 里只放一份薄引导 SOUL；权威角色设定始终在本目录。主 bot 每次任务先读取
`team.json` 与相关 `member.json`，再按任务组建群聊。

`sync` 使用 `orca bot create --offer` 向 owner 发起创建请求，不会绕过确认，并同时传入
`--does` / `--watches` / `--reports` 作为引导 SOUL（读取 `.orca`、关注配置变化、按约定汇报）。
已存在的 bot 只报告漂移，不自动修改。

通过 Orca UI 创建 bot 时，请在创建表单中填入同样的引导内容，或把
`.orca/members/<id>/SOUL.md` 作为 bot 的角色说明。Orca 没有从 CLI 回写 bot SOUL 的命令，
这一步需要在 UI 或 bot 聊天中完成。

## 群聊主持规则

不新设主持人 bot，由 `moderation.host`（当前为 `product-architect`）兼任，规则以
`team.json` 的 `moderation` 为唯一真源：R1 提案人不自裁、R2 一议题一轮与显式 @ 清单、
R3 结构化决议、R4 术语口径归国际化专家、R5 反例逐条回应、R6 automation 超时兜底、
R7 技术仲裁归领域专家。主持行为写进 `members/product-architect/SOUL.md`；达到
`moderation.escalation` 阈值时，由主持 bot 向 owner 提议新建专职主持人 bot 并移交 R1–R7。

## 新增成员

1. 新建 `members/<id>/member.json` 与 `SOUL.md`。
2. 把 `<id>` 加入 `team.json` 的 `members`。
3. 运行 `npm run orca:team -- validate` 校验。
4. 运行 `npm run orca:team -- sync --only <id>`（或 `sync`）创建 Orca bot。
