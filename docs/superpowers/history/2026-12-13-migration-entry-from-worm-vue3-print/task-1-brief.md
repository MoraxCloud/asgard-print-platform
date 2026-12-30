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

