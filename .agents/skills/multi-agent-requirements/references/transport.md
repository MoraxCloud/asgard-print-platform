# 席位派发：Orca 主路径与 CLI 回退

> **事实源**：`references/agent-roles.json`（角色、白名单、agent/model、优先级）。本文件是可读镜像，不单独定义事实。
> 注册表与实机不符时，按 `references/evolution.md` 的「事实修正快速通道」更新注册表并在此同步，备注写核验命令。

## 池顺序

Orca worker 优先；Orca 不可用时按注册表 `roles[].agents[]` 的 `priority` 依次尝试 CLI。默认免费档，付费档（`codex` / `claude`）需用户指定。

```text
orca:opencode(free) → orca:opencode(paid) → orca:codex → orca:claude
    → cli:qoder → cli:qodercn → cli:codebuddy → cli:pi
```

`qoder`（v1.1.98）与 `qodercn`（Qoder CLI CN，v1.1.107）是两个独立二进制，不要混用。

## Orca 主路径

```bash
ORCA=${ORCA_CLI_COMMAND:-/Applications/Orca.app/Contents/Resources/bin/orca}

# 派发（每个席位一条，可并行）
$ORCA orchestration worker-start \
  --task-title "<phase>-<seat> <议题>" --spec-file <brief> \
  --worktree current \
  --agent opencode --model opencode/nemotron-3.5-lightning-free --json

# 读回执
$ORCA orchestration worker-read --dispatch <dispatchId> --source auto
$ORCA orchestration worker-list
$ORCA orchestration inbox --limit 20
```

- 只读席位复用当前工作区，不写 `owns`。
- `worker-start` 后结束回合，不轮询；Orca 唤醒协调者后再读。
- `dispatchId` 是唯一地址，ledger 的 `dispatch` 列写它。
- 更强模型用 `--agent codex` / `--agent claude`；`--agent opencode2` 不支持 `--model`。
- 本仓是 npm workspaces monorepo：席位列依赖、不跑全量测试、不写 `node_modules`。

## CLI 回退

```bash
# qoder：禁用写工具 + plan 权限
qoder -p -m Qwen3.8-Flash -w <repo> \
  --permission-mode plan --disallowed-tools "Write,Edit,Bash" "<brief>"

# qodercn：只允许读工具
qodercn -p -w <repo> --tools Read -- "<brief>"

# codebuddy：只读 + plan 权限 + 关闭 session 持久化
codebuddy -p --tools Read --no-session-persistence --permission-mode plan "<brief>"

# pi：关闭全部工具
pi -p --mode text --no-session --no-tools "<brief>"

# codex：只读沙箱 + 关闭审批请求（必须，否则非交互模式遇审批会陷入重试循环）
codex exec -s read-only -c 'approval_policy="never"' -C <repo> "<brief>"

# claude：只允许 Read + plan 模式
claude -p --allowedTools Read --permission-mode plan "<brief>"
```

- `<brief>` 以文件形式传入，首行必须是只读声明。
- `qoder --tools ""` 会直接 rc42 且无输出，禁止使用。
- **只读是尽力而为，不是绝对保证**：`--tools Read` 只约束内置工具，MCP/插件、项目 `bypassPermissions`、CLI 会话落盘都可能产生副作用。以 `git status` 快照为准，不以参数自述为准。

## 只读核验（每次派发）

1. 派发前：`git status --porcelain` 与 `git diff | shasum -a 256` 记入 `seats/<phase>-<seat>.md` 末尾。
2. 派发后：再跑一次，输出必须一致；不一致判定该席位越权，用 `git status` 还原后重派更严格的 brief。
3. 回执里的 `skills_loaded` 必须覆盖 brief 要求的技能；缺项按不合规处理。

## 并行派发

- 三个视角互不依赖，同时启动；单家超时建议 180s。
- 单家失败或超时：换下一家，ledger 记 `verdict=timeout|auth-fail` 与原因；同一家不重试超过一次。
- 出现嵌套派发：判 `malformed`，不重派该家，直接换家。
- 全部失败：主 Agent 多角色自检，ledger 记 `agent=inline`、`verdict=degraded`，文档标「独立性不足」。
