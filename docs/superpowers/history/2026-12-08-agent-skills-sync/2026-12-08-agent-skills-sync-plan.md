# skills → .agents/skills 同步 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `skills/` 成为唯一真源，`.agents/skills/` 三个白名单技能由脚本镜像同步，并在提交前自动触发。

**Architecture:** 一个零依赖 Node 脚本负责镜像同步（含 `--check`），`.githooks/pre-commit` 在暂存区含 `skills/` 变更时调用它并 `git add` 目标目录；`scripts/install-git-hooks.mjs` 通过根 `package.json` 的 `prepare` 非破坏性启用钩子。

**Tech Stack:** Node.js ≥18 内置模块（`node:fs`、`node:path`、`node:child_process`）、POSIX `sh`。

**Spec:** `docs/superpowers/history/2026-12-08-agent-skills-sync/2026-12-08-agent-skills-sync-design.md`

## Global Constraints

- 白名单固定为 `worm-print-platform-integration`、`worm-print-platform-mcp`、`worm-print-platform-i18n`。
- 源目录 `skills/<name>/`，目标目录 `.agents/skills/<name>/`。
- 不读取、不修改、不删除白名单之外的 `.agents/skills/*`。
- 文件编码 UTF-8 无 BOM；中文注释与输出。
- 不引入任何新依赖。

## Review Focus

- 白名单外技能被误删：同步后 `git status .agents/skills` 只能出现三个白名单目录的变化。
- 目标目录残留文件：源端删除文件后，镜像必须同步删除，`--check` 必须能发现。
- 钩子在无 `skills/` 变更时误改暂存区：应零输出放行。
- 已有自定义 `core.hooksPath`：安装脚本不得覆盖。
- 目标目录不存在：首次同步应自动创建。

---

### Task 1: 回迁两份专题文档并合并 SKILL.md

**Files:**
- Create: `skills/worm-print-platform-mcp/references/barcode-printing.md`（从 `.agents` 原样复制）
- Create: `skills/worm-print-platform-mcp/references/dot-matrix-printing.md`（从 `.agents` 原样复制）
- Modify: `skills/worm-print-platform-mcp/SKILL.md`

**Interfaces:**
- Consumes: 无。
- Produces: `skills/worm-print-platform-mcp/` 成为内容完整的源目录，Task 3 的同步以它为输入。

- [ ] **Step 1: 复制两份专题文档到源目录**

```bash
cp .agents/skills/worm-print-platform-mcp/references/barcode-printing.md \
   skills/worm-print-platform-mcp/references/barcode-printing.md
cp .agents/skills/worm-print-platform-mcp/references/dot-matrix-printing.md \
   skills/worm-print-platform-mcp/references/dot-matrix-printing.md
```

- [ ] **Step 2: 验证内容一致**

Run: `diff -q .agents/skills/worm-print-platform-mcp/references/barcode-printing.md skills/worm-print-platform-mcp/references/barcode-printing.md && diff -q .agents/skills/worm-print-platform-mcp/references/dot-matrix-printing.md skills/worm-print-platform-mcp/references/dot-matrix-printing.md`
Expected: 无输出，退出码 0。

- [ ] **Step 3: 在源 `SKILL.md` 合并 2 段「必读」与 2 条硬约束**

以 `.agents/skills/worm-print-platform-mcp/SKILL.md` 为素材，把以下内容插入源 `skills/worm-print-platform-mcp/SKILL.md`（其余段落保持源端现状，不引入「跟随区」旧描述）：

1. 第 2 节开头的「**针式打印机（点阵）必读**」段落。
2. 同位置的「**条形码必读**」段落。
3. §4 硬约束中「**针式纸（`DOT_*`）不受 §4 其余默认值保护**」条目。
4. §4 硬约束中「**条形码的 `printerDpi` 填错不会报错**」条目。

- [ ] **Step 4: 验证引用路径均存在**

Run: `grep -o "references/[a-z-]*\.md" skills/worm-print-platform-mcp/SKILL.md | sort -u | while read f; do test -f "skills/worm-print-platform-mcp/$f" || echo "缺失: $f"; done`
Expected: 无「缺失」输出。

- [ ] **Step 5: 提交**

```bash
git add skills/worm-print-platform-mcp
git commit -m "docs(mcp-skill): 回迁针式与条码打印专题到技能源目录"
```

---

### Task 2: 同步脚本 `scripts/sync-agent-skills.mjs`

**Files:**
- Create: `scripts/sync-agent-skills.mjs`

**Interfaces:**
- Consumes: 仓库根下 `skills/<name>/`。
- Produces: 命令行接口 `node scripts/sync-agent-skills.mjs [--check] [--quiet]`；退出码 0=一致/成功，1=不一致/失败，2=源缺失。

- [ ] **Step 1: 编写脚本**

实现要点：
- `const NAMES = ['worm-print-platform-integration','worm-print-platform-mcp','worm-print-platform-i18n']`。
- 仓库根用 `new URL('..', import.meta.url)` 解析，避免依赖 cwd。
- `--check`：递归收集两边文件相对路径集合与内容 Buffer，比较；不一致时打印 `不一致: <技能名> (<多出/缺失/内容不同 的文件数>)` 并记录退出码 1。
- 默认模式：`rmSync(target, { recursive: true, force: true })` 后 `cpSync(source, target, { recursive: true })`，打印 `同步 <技能名>: N 个文件`；`--quiet` 时不打印成功信息。
- 源目录不存在：打印 `错误: 缺少源目录 skills/<name>`，退出码 2，且不触碰目标。
- 只处理 `NAMES`，不做目录扫描。

- [ ] **Step 2: 运行同步**

Run: `node scripts/sync-agent-skills.mjs`
Expected: 三行 `同步 <技能名>: N 个文件`，退出码 0。

- [ ] **Step 3: 验证镜像一致**

Run: `node scripts/sync-agent-skills.mjs --check; echo exit=$?`
Expected: `exit=0`。

- [ ] **Step 4: 验证删除传播与白名单隔离**

```bash
touch .agents/skills/worm-print-platform-mcp/__probe.md
node scripts/sync-agent-skills.mjs --check; echo "check=$?"
ls .agents/skills/worm-print-platform-mcp/__probe.md 2>/dev/null || echo "已删除"
```
Expected: `check=1` 且输出不一致；再跑一次默认同步后 `__probe.md` 不存在。

- [ ] **Step 5: 提交**

```bash
git add scripts/sync-agent-skills.mjs .agents/skills
git commit -m "chore(skills): 新增 skills 到 .agents/skills 的镜像同步脚本"
```

---

### Task 3: pre-commit 钩子、安装器与 npm scripts

**Files:**
- Create: `.githooks/pre-commit`
- Create: `scripts/install-git-hooks.mjs`
- Modify: `package.json`（`scripts` 增加 `prepare`、`skills:sync`、`skills:sync:check`、`hooks:install`）
- Modify: `skills/README.md`（新增「本地 Agent 镜像同步」小节）

**Interfaces:**
- Consumes: Task 2 的 `scripts/sync-agent-skills.mjs`。
- Produces: `npm run skills:sync` / `npm run skills:sync:check` / `npm run hooks:install`。

- [ ] **Step 1: 编写 `.githooks/pre-commit`**

```sh
#!/bin/sh
set -e
changed=$(git diff --cached --name-only -- skills/)
[ -z "$changed" ] && exit 0
node scripts/sync-agent-skills.mjs || {
  echo "skills 镜像同步失败，提交已中止" >&2
  exit 1
}
git add .agents/skills/worm-print-platform-integration \
        .agents/skills/worm-print-platform-mcp \
        .agents/skills/worm-print-platform-i18n
```

并执行 `chmod +x .githooks/pre-commit`。

- [ ] **Step 2: 编写 `scripts/install-git-hooks.mjs`**

实现要点：
- 无 `.git` 目录时打印 `跳过：非 git 仓库` 并以 0 退出。
- `git config --get core.hooksPath`：
  - 命令失败（未设置）→ `git config core.hooksPath .githooks`，打印已启用；
  - 输出为 `.githooks` → 打印已启用；
  - 其他值 → 打印 `警告: 已存在 core.hooksPath=<值>，未覆盖；请手动合并钩子或执行 git config core.hooksPath .githooks`，退出码 0。

- [ ] **Step 3: 更新根 `package.json` scripts**

```json
"prepare": "node scripts/install-git-hooks.mjs",
"hooks:install": "node scripts/install-git-hooks.mjs",
"skills:sync": "node scripts/sync-agent-skills.mjs",
"skills:sync:check": "node scripts/sync-agent-skills.mjs --check"
```

- [ ] **Step 4: 更新 `skills/README.md`**

新增小节「本地 Agent 镜像同步」，说明：`.agents/skills/worm-print-platform-*` 是生成镜像，禁止手改；`npm run skills:sync` 全量同步；`npm run skills:sync:check` 校验；提交时 pre-commit 自动同步并 stage；`npm run hooks:install` 手动启用。

- [ ] **Step 5: 验证钩子行为**

```bash
bash .githooks/pre-commit; echo "empty=$?"          # 无暂存 skills 变更
echo "probe" >> skills/worm-print-platform-i18n/SKILL.md
git add skills/worm-print-platform-i18n/SKILL.md
bash .githooks/pre-commit; echo "synced=$?"
git diff --cached --name-only | grep .agents/skills/worm-print-platform-i18n
git restore --staged skills/worm-print-platform-i18n/SKILL.md
git restore skills/worm-print-platform-i18n/SKILL.md
git restore .agents/skills/worm-print-platform-i18n
```
Expected: `empty=0`；`synced=0`；暂存区出现 `.agents/skills/worm-print-platform-i18n/SKILL.md`；恢复后 `git status` 干净。

- [ ] **Step 6: 提交**

```bash
git add .githooks scripts/install-git-hooks.mjs package.json skills/README.md
git commit -m "chore(skills): pre-commit 自动同步 skills 镜像并安装钩子"
```

---

### Task 4: 全量验收

- [ ] **Step 1: 一致性与构建回归**

Run: `npm run skills:sync:check && npm run build -w @worm-print-platform/skills && npm test -w @worm-print-platform/skills`
Expected: 全部退出码 0。

- [ ] **Step 2: 白名单隔离检查**

Run: `git status --short .agents/skills`
Expected: 仅三个白名单目录可能出现在变更中；`frontend-design` 等其他技能不出现。

- [ ] **Step 3: 提交验收记录（可选）**

若 Task 1–3 已分别提交，则无需额外提交；否则合并为一条 `chore(skills): 补齐镜像同步验收`。
