# skills/ → .agents/skills 同步设计（2026-12-08）

## 意图

`skills/` 是本仓技能的唯一源码真源（随 `@worm-print-platform/skills` CLI 分发）。
本机 AI Agent 实际读取的是 `.agents/skills/<技能名>/`。现状是两份副本各自演化：

- `worm-print-platform-i18n`：`.agents` 落后（旧版 404 排查文案）。
- `worm-print-platform-mcp`：`.agents` 缺少源端字体新口径，却多出两篇专题文档
  （`barcode-printing.md`、`dot-matrix-printing.md`），且 `SKILL.md` / `layout-recipes.md` /
  `template-schema.md` 残留已从代码移除的「跟随区」描述。
- `worm-print-platform-integration`：`.agents` 完全没有。

目标：`skills/` 变更后自动同步到 `.agents/skills/`，两者不再漂移，且不误伤 `.agents` 中
其他来源的技能（`frontend-design`、`grilling`、`making-douyin-videos` 等）。

## 目标 / 非目标

- 目标：单向同步三个白名单技能；一次性消除现有漂移；提交前兜底触发。
- 非目标：不做常驻实时监听；不改 npm 发布流程；不管理白名单之外的技能；不改技能内容口径
  （除回迁两份专题文档及引用段落）。

## 方案对比

1. **fs.watch 实时监听**：保存即同步，但需常驻进程，Linux 递归监听有版本差异，且用户明确不要。
2. **npm 生命周期（prebuild/pretest）**：实现简单，但只在跑构建/测试时生效，编辑与提交之间仍会漂移。
3. **pre-commit 钩子 + 同步脚本（采纳）**：提交时必定发生，无需常驻进程，可幂等重跑；
   配合 `--check` 模式可在需要时校验一致性。

## 设计

### 1. 同步脚本 `scripts/sync-agent-skills.mjs`

- 常量白名单：`['worm-print-platform-integration', 'worm-print-platform-mcp', 'worm-print-platform-i18n']`。
- 源：`<repo>/skills/<name>/`；目标：`<repo>/.agents/skills/<name>/`。
- 行为：对每个白名单技能，先删除目标技能目录再整目录复制（含空目录、文件权限），
  保证目标端是源的**精确镜像**（多余文件会被删除）。
- 白名单外目录一律不读不写。
- 参数：`--check` 只比较（递归比对文件集合与内容），不一致时列出差异并以退出码 1 结束；
  `--quiet` 成功时不输出。默认输出每个技能同步的文件数。
- 失败（源缺失、复制异常）以非零退出，输出明确错误。

### 2. 钩子 `.githooks/pre-commit`

- 仅当暂存区包含 `skills/` 下变更时执行（`git diff --cached --name-only -- skills/`），否则直接放行。
- 先跑 `node scripts/sync-agent-skills.mjs`，成功后再 `git add` 三个白名单目标目录。
- 同步失败则退出非零，阻断提交并提示原因。
- 使用 `sh`，不依赖额外运行时。

### 3. 启用钩子 `scripts/install-git-hooks.mjs`

- 读取 `git config core.hooksPath`：
  - 未设置 → 设置为 `.githooks`；
  - 已是 `.githooks` → 静默通过；
  - 是其他值 → 不覆盖，打印警告并给出手动启用命令。
- 根 `package.json` 增加 `prepare` 调用该脚本；无 `.git` 目录时直接跳过（打包/安装产物环境）。

### 4. npm scripts

- `skills:sync` → `node scripts/sync-agent-skills.mjs`
- `skills:sync:check` → `node scripts/sync-agent-skills.mjs --check`
- `hooks:install` → `node scripts/install-git-hooks.mjs`

### 5. 一次性对齐（先于脚本落地）

- 把 `.agents/skills/worm-print-platform-mcp/references/barcode-printing.md` 与
  `dot-matrix-printing.md` 原样迁入 `skills/worm-print-platform-mcp/references/`。
- 将 `.agents` 版 `SKILL.md` 中引用这两篇的 2 段「必读」与 §4 的 2 条硬约束，合并进
  `skills/worm-print-platform-mcp/SKILL.md`（其余段落以源端为准，丢弃过期的跟随区描述）。
- 执行一次同步，使 `.agents` 成为精确镜像。

### 6. 文档

- 在 `skills/README.md` 增加「本地 Agent 镜像同步」小节：说明 `.agents/skills` 为生成镜像、
  禁止手改、同步命令与钩子启用方式。

## 验收

1. `npm run skills:sync:check` 退出码 0；`diff -r` 三个技能目录无差异。
2. 暂存一个 `skills/` 内改动后执行 `bash .githooks/pre-commit`，`.agents` 对应文件被更新并进入暂存区。
3. 暂存 `skills/` 之外的文件时钩子不做任何改动。
4. `.agents/skills` 下白名单之外的目录内容保持不变（`git status` 不出现其变更）。
5. 手动在 `.agents/skills/worm-print-platform-mcp/` 写入多余文件后跑 `--check`，应报不一致。

## 风险

- `.agents/skills` 有 68 个文件受 git 跟踪，同步会产生提交差异；这是预期结果，pre-commit 会自动 stage。
- 脚本按工作区内容同步（非暂存区快照）；部分暂存时会把工作区未暂存的 `skills/` 改动一并带入镜像。
  该行为在文档中注明。
- `prepare` 修改 `core.hooksPath` 属轻量副作用；已有自定义 `hooksPath` 时不覆盖。
