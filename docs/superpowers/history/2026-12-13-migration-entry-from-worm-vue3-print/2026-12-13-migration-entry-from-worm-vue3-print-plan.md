# worm-vue3-print 老用户迁移入口 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `worm-vue3-print` 老用户能一眼找到迁移入口，并拿到一份显式、可复制的 AI 迁移提示词。

**Architecture:** 迁移正文与提示词已存在于 `docs/migration-worm-vue3-print.md`（§8），本次只做两件事：在 `README.md` 增加显著入口（带锚点），并校准迁移文档的版本口径与提示词覆盖范围。不改任何代码，只动文档。

**Tech Stack:** Markdown；GitHub/Gitee 相对链接与标题锚点。

**Spec:** 用户任务 13（`tasks.md`）；既有迁移文档 `docs/migration-worm-vue3-print.md`、`docs/guide/09-migration-faq.md`。

## Global Constraints

- 全程简体中文；界面/文档文案不硬编码与仓库现状不符的版本号。
- 只改文档：`README.md`、`docs/migration-worm-vue3-print.md`；不碰业务代码与包导出。
- 包名与子路径以当前 workspace `package.json` 的 `exports` 为准，不臆测 API。
- 迁移是**可选升级**：旧仓 `worm-vue3-print` 仍在维护，文档不得暗示"必须迁移"。
- 业务代码零改动是迁移承诺，提示词中必须保留这句话。
- 相对链接必须能解析到真实文件与真实标题锚点。

## Review Focus

- README 链接的锚点写错（中文标题 + 空格 + 括号，GitHub 锚点规则容易出错）→ 每个任务都用脚本校验锚点。
- 版本号再次写死（如"编写本文时为 1.6.7"）→ 改为"以仓库当前版本为准"的动态口径。
- 提示词漏掉旧包（`skills` / `render` / `print-client`）→ 老用户按提示词迁移后仍有残留。
- 迁移被写成像强制升级 → 明确"旧仓仍在维护，迁移可选"。
- 文档承诺与真实导出不一致 → 包名映射只引用已存在的包与子路径。

---

### Task 1: README 显著迁移入口

**Files:**
- Modify: `README.md:42-46`（快速开始段后插入提示块）
- Modify: `README.md:192`（导航区迁移条目）
- Test: 临时 Node 脚本（不落库）

**Interfaces:**
- Consumes: `docs/migration-worm-vue3-print.md` 中 `## 8. AI 迁移提示词（复制给 AI 编程工具即可）` 标题。
- Produces: README 中一个指向 `./docs/migration-worm-vue3-print.md#8-ai-迁移提示词复制给-ai-编程工具即可` 的相对链接；后续任务沿用同一锚点。

- [ ] **Step 1: 写验证脚本（预期失败）**

在 `/private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/pr11/check-migration-links.mjs` 写：

```js
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

const ROOT = '/Users/worm/worm-print-platform'
const slug = h => h.trim().toLowerCase()
  .replace(/[^\p{L}\p{N}\s-]/gu, '')
  .replace(/\s+/g, '-')

function anchorsOf(md) {
  return [...md.matchAll(/^#{1,6}\s+(.*)$/gm)].map(m => slug(m[1]))
}

function check(file, mustContainAnchor) {
  const md = readFileSync(join(ROOT, file), 'utf8')
  const links = [...md.matchAll(/\]\((\.\/[^)\s]+|[^):\s][^)\s]*\.md)(#[^)\s]+)?\)/g)]
  for (const [, target, anchor] of links) {
    const clean = target.replace(/^\.\//, '').split('/')
    const path = join(ROOT, dirname(file), clean.join('/'))
    if (!existsSync(path)) { console.error(`坏链：${file} -> ${target}`); process.exitCode = 1; continue }
    if (anchor) {
      const want = anchor.slice(1)
      const have = anchorsOf(readFileSync(path, 'utf8'))
      if (!have.includes(want)) { console.error(`坏锚点：${file} -> ${target}${anchor}`); process.exitCode = 1 }
      else if (mustContainAnchor && !target.includes('migration-worm-vue3-print.md')) { console.error('迁移入口链接缺失'); process.exitCode = 1 }
    }
  }
}

check('README.md', true)
check('docs/guide/09-migration-faq.md', false)
check('docs/guide/README.md', false)
```

- [ ] **Step 2: 运行确认失败**

Run: `node /private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/pr11/check-migration-links.mjs`
Expected: FAIL，输出 `迁移入口链接缺失`（README 尚无带锚点的迁移入口）。

- [ ] **Step 3: 在 README 增加入口**

`README.md` 第 46 行段落之后插入：

```markdown
> **从 `worm-vue3-print` 迁移？** 旧仓仍在维护，迁移是可选升级；需要升级时看
> [迁移指南（含可直接复制的 AI 迁移提示词）](./docs/migration-worm-vue3-print.md#8-ai-迁移提示词复制给-ai-编程工具即可)。
```

第 192 行改为：

```markdown
- 老用户迁移（含 AI 迁移提示词）：[docs/migration-worm-vue3-print.md](./docs/migration-worm-vue3-print.md)
```

- [ ] **Step 4: 运行确认通过**

Run: `node /private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/pr11/check-migration-links.mjs`
Expected: PASS，无输出、退出码 0。

- [ ] **Step 5: 提交**

```bash
git add README.md
git commit -m "docs: README 增加 worm-vue3-print 迁移显著入口"
```

---

### Task 2: 迁移文档校准与提示词显式化

**Files:**
- Modify: `docs/migration-worm-vue3-print.md:18`（版本口径）
- Modify: `docs/migration-worm-vue3-print.md:152-191`（§8 提示词）
- Test: 临时 Node 脚本（不落库）

**Interfaces:**
- Consumes: Task 1 使用的 §8 标题锚点（标题文字不得改）。
- Produces: 提示词中包含 §2 全部旧包映射（`skills` / `render` / `print-client`）与"迁移可选"说明。

- [ ] **Step 1: 写验证脚本（预期失败）**

在 `/private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/pr11/check-migration-content.mjs` 写：

```js
import { readFileSync } from 'node:fs'
const md = readFileSync('/Users/worm/worm-print-platform/docs/migration-worm-vue3-print.md', 'utf8')
const checks = [
  [/编写本文时为 1\.6\.7/, false, '不应写死旧版本号'],
  [/以仓库当前版本为准/, true, '应有动态版本口径'],
  [/旧仓仍在维护/, true, '应说明迁移可选'],
  [/@worm-vue3-print\/skills/, true, '提示词应覆盖 skills 旧包'],
  [/@worm-vue3-print\/render/, true, '提示词应覆盖 render 旧包'],
  [/@worm-vue3-print\/print-client/, true, '提示词应覆盖 print-client 旧包'],
]
let bad = 0
for (const [re, want, label] of checks) {
  if (re.test(md) !== want) { console.error('失败：' + label); bad++ }
}
if (bad) process.exitCode = 1
```

- [ ] **Step 2: 运行确认失败**

Run: `node /private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/pr11/check-migration-content.mjs`
Expected: FAIL，至少报「不应写死旧版本号」「提示词应覆盖 skills/render/print-client」。

- [ ] **Step 3: 修改文档**

第 18 行版本口径改为：

```markdown
口径：本仓 `@worm-print-platform/canvas` 已正式发布，**版本以仓库根 `package.json` 与 README 徽标为准**（旧文中的 1.5.x / 1.6.x 描述均已过时）；
`core` / `canvas` / `plugin-kit` 同号同批发版，安装时三者版本需齐平。`@worm-vue3-print/canvas` 进入维护状态、继续可用；迁移是**可选升级**（旧仓仍在维护），迁移完成后业务代码零改动。
```

§8 提示词「依赖替换」段补一行：

```text
  另若用到 @worm-vue3-print/skills / @worm-vue3-print/render / @worm-vue3-print/print-client，
  按 §2 包名映射总表替换为 @worm-print-platform/skills / render / client。
```

- [ ] **Step 4: 运行确认通过**

Run: `node /private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/pr11/check-migration-content.mjs`
Expected: PASS，无输出、退出码 0。

- [ ] **Step 5: 回归链接校验**

Run: `node /private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/pr11/check-migration-links.mjs`
Expected: PASS（标题未改，锚点仍有效）。

- [ ] **Step 6: 提交**

```bash
git add docs/migration-worm-vue3-print.md
git commit -m "docs: 校准 worm-vue3-print 迁移指南并补全提示词"
```
