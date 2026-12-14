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
