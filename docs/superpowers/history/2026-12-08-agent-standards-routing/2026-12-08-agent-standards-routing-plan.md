# 规范技能路由与 AGENTS.md 重构 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把五份代码规范技能转正为 mandatory、迁入 `skills/` 作唯一真源并纳入镜像同步，AGENTS.md 改为「薄索引 + 强制清单 + 路由表」，第五节瘦身并把发布清单下沉到 `.agents/skills/index.md`。

**Architecture:** 技能内容只改声明层（status、引用路径、开场声明段），不动规则正文；迁移靠 `git mv` 保留历史；同步脚本从单一白名单拆为「宿主技能 + 规范技能」两组常量，pre-commit 的 `git add` 列表同步扩展；AGENTS.md 新增第四节路由表，其余节做外科手术式改写。

**Tech Stack:** Node.js ≥18 + `node:test`（同步脚本）、POSIX `sh`（钩子）、Markdown。

**Spec:** `docs/superpowers/history/2026-12-08-agent-standards-routing/2026-12-08-agent-standards-routing-design.md`

## Global Constraints

- 全部中文书写；UTF-8 无 BOM；单次写入不超过 500 行。
- 不引入任何新依赖；不落地 ESLint/Prettier；不改任何产品代码（`packages/*/src`、`services`、`clients` 的非文档文件）。
- `SYNC_SKILL_NAMES` 保持原值不变（`install` 等既有引用依赖它）；新集合另起常量名。
- 路由表与技能名必须逐字一致：`worm-print-architecture-standards`、`worm-print-typescript-standards`、`worm-print-units-standards`、`worm-print-vue3-standards`、`worm-print-web-component-standards`。
- 不改 `.agents/skills/` 下非白名单目录的任何文件；提交时显式列路径，不做 `git add -A .agents`（`.agents/plugins/superpowers` 已整体入库，凭据陷阱见 `scripts/security-canary`）。

## Review Focus

- 用 npx 装到的规范技能里仍出现 `../../../AGENTS.md` 这类指向仓库外的相对链接 → 安装者看到坏链。
- pre-commit 同步后只 stage 了四个宿主技能，五个规范技能改动留在工作区 → 下次提交混入无关 diff。
- `skills:sync` 把 `.agents/skills/frontend-design` 等上游技能当成“多余”删除 → 误删。
- AGENTS.md 路由表里出现 `skills/` 下不存在的技能名 → 代理按名加载失败。
- 四份技能正文仍残留「草案」「评审通过前不落地」字样 → 回到“读到即认为不生效”。

---

### Task 1: 五份规范技能迁入 `skills/` 并改口径

**Files:**
- Move: `.agents/skills/worm-print-{architecture,typescript,vue3,web-component}-standards/` → `skills/`（整目录）
- Modify: `skills/worm-print-{architecture,typescript,vue3,web-component,units}-standards/SKILL.md`（头部引用块与「先读」行）
- Create: `skills/worm-print-{architecture,typescript,vue3,web-component,units}-standards/` 各一，`references/` 下已有文件原样随迁

**Interfaces:**
- Produces: 仓库内这五个路径存在且可读：`skills/<skill>/SKILL.md`；每份 `metadata` 不含 `status` 键；每份头部引用块含字面量 `> **状态**：mandatory`.

- [ ] **Step 1: 迁移目录**

```bash
cd /Users/worm/worm/worm-print-platform
for s in worm-print-architecture-standards worm-print-typescript-standards worm-print-vue3-standards worm-print-web-component-standards worm-print-units-standards; do
  git mv .agents/skills/$s skills/$s
done
git status --short | head -20
```

- [ ] **Step 2: 改五份技能头部（先写测试再改）**

在 `scripts/sync-agent-skills.test.mjs` 末尾追加（此时会失败）：

```js
const STANDARDS = [
  'worm-print-architecture-standards',
  'worm-print-typescript-standards',
  'worm-print-units-standards',
  'worm-print-vue3-standards',
  'worm-print-web-component-standards',
]

test('五份规范技能已迁入 skills/ 且转正为 mandatory', () => {
  const repoRoot = fileURLToPath(new URL('../', import.meta.url))
  for (const name of STANDARDS) {
    const text = readFileSync(join(repoRoot, 'skills', name, 'SKILL.md'), 'utf8')
    assert.ok(text.includes('> **状态**：mandatory'), `${name} 缺少 mandatory 状态声明`)
    assert.ok(!text.includes('status: draft-for-review'), `${name} 仍标记 draft-for-review`)
    assert.ok(!text.includes('评审通过前'), `${name} 仍残留评审前不生效措辞`)
    assert.ok(!/\]\(\.\.\/\.\.\/\.\.\//.test(text), `${name} 仍含指向仓库外的相对链接`)
  }
})
```

Run: `node --test scripts/sync-agent-skills.test.mjs`
Expected: 最后一个 test FAIL（mandatory/残留字样/相对链接）。

- [ ] **Step 3: 修改四份 draft 技能头部**

对每份 `SKILL.md`：删除 `metadata` 中的 `  status: draft-for-review` 行（其余 `version`/`updated` 保留）；
把 `> **状态**：草案，等待人工评审。评审通过前不改动代码结构。`（architecture）或
`> **状态**：草案，等待人工评审。评审通过前不落地 ESLint/Prettier，也不改动存量代码。`（其余三份）
替换为：

```markdown
> **状态**：mandatory（自 2026-12-08 起强制，记录于根 `AGENTS.md`「四、代码规范清单与路由」）。
```

四份技能头部「**先读**」行中的 `[README.md](../../../README.md)`、`[CONTRIBUTING.md](../../../CONTRIBUTING.md)`、
`[AGENTS.md](../../../AGENTS.md)` 一律改成反引号仓库路径，例如
``根 `README.md` 的「架构与分层」``、``根 `CONTRIBUTING.md` 的「分层与包边界」``、``根 `AGENTS.md` ``。

- [ ] **Step 4: tools 映射标题与 units 口径**

- `skills/worm-print-typescript-standards/SKILL.md`：`## 7. 工具映射（评审通过后落地）` → `## 7. 工具映射（尚未落地为 ESLint/Prettier）`；
  该节末句「评审通过后先只对新增/修改文件执行格式检查」→「工具落地后先只对新增/修改文件执行格式检查」。
- `skills/worm-print-units-standards/SKILL.md`：末行 `unit-system.usage.test.ts` 复核存在；
  在「开始改动前先读根 `AGENTS.md`」句中保持不变（已无反相对链接）。

- [ ] **Step 5: 每份技能追加「开场声明」段**

在五份 `SKILL.md` 末尾统一追加（编号前缀按技能替换）：

```markdown
## 开场声明

开始改动前，在对话中声明本任务遵循的规范编号（例如「遵循 worm-print-typescript-standards：TS-01、TS-10」），
只列本次实际相关的编号；未声明的 MUST 条目视为未执行。规则与 `AGENTS.md` 冲突时，跨切面规则以 AGENTS.md 为准。
```

- [ ] **Step 6: 验证**

Run: `node --test scripts/sync-agent-skills.test.mjs 2>&1 | tail -20`
Expected: 全部通过（Task 2 之前，`skills:sync:check` 仍会报五个规范技能不一致，属预期）。

- [ ] **Step 7: 提交**

```bash
git add -A skills scripts/sync-agent-skills.test.mjs
git add .agents/skills/worm-print-architecture-standards .agents/skills/worm-print-typescript-standards \
        .agents/skills/worm-print-units-standards .agents/skills/worm-print-vue3-standards \
        .agents/skills/worm-print-web-component-standards
git commit -m "docs(skills): 五份代码规范技能迁入 skills/ 并转正为 mandatory"
```

---

### Task 2: 同步脚本与钩子纳入规范技能

**Files:**
- Modify: `scripts/sync-agent-skills.mjs:17-24,66-70`
- Modify: `.githooks/pre-commit:9-13`
- Test: `scripts/sync-agent-skills.test.mjs`

**Interfaces:**
- Consumes: Task 1 的 `skills/<skill>/SKILL.md`。
- Produces: `export const STANDARDS_SKILL_NAMES: string[]`（五份规范技能名）；
  `SYNC_SKILL_NAMES` 保持不变；`runSync({ names, ... })` 不传 `names` 时同步两组并集。

- [ ] **Step 1: 写失败测试**

```js
test('默认同步集合 = 宿主技能 + 规范技能', () => {
  assert.deepEqual([...SYNC_SKILL_NAMES, ...STANDARDS_SKILL_NAMES].sort(), DEFAULT_SYNC_SKILL_NAMES().sort())
  for (const name of STANDARDS) assert.ok(STANDARDS_SKILL_NAMES.includes(name))
})

test('同步后 .agents/skills 五个规范技能与源一致', () => {
  const code = runSync({ quiet: true })
  assert.equal(code, 0)
  assert.equal(runSync({ check: true, quiet: true }), 0)
})
```

`DEFAULT_SYNC_SKILL_NAMES()` 即 Step 2 新增的默认集合取值函数；测试文件顶部需把导入改为 `import { runSync, SYNC_SKILL_NAMES, STANDARDS_SKILL_NAMES, DEFAULT_SYNC_SKILL_NAMES } from './sync-agent-skills.mjs'`。

Run: `node --test scripts/sync-agent-skills.test.mjs`
Expected: FAIL（`STANDARDS_SKILL_NAMES` / `DEFAULT_SYNC_SKILL_NAMES` 导入报 `SyntaxError: does not provide an export named`）。

- [ ] **Step 2: 改脚本常量**

在 `SYNC_SKILL_NAMES` 下方新增：

```js
/** 代码规范技能：仓库内部强制规范，与宿主集成技能同为 skills/ 单一真源。 */
export const STANDARDS_SKILL_NAMES = [
  'worm-print-architecture-standards',
  'worm-print-typescript-standards',
  'worm-print-units-standards',
  'worm-print-vue3-standards',
  'worm-print-web-component-standards',
]

/** 默认同步集合：宿主技能 + 规范技能。 */
export function DEFAULT_SYNC_SKILL_NAMES() {
  return [...SYNC_SKILL_NAMES, ...STANDARDS_SKILL_NAMES]
}
```

`runSync` 内 `const names = options.names ?? SYNC_SKILL_NAMES` → `options.names ?? DEFAULT_SYNC_SKILL_NAMES()`。

- [ ] **Step 3: 改 pre-commit**

`git add` 列表追加五个目录：

```sh
git add .agents/skills/worm-print-platform-integration \
        .agents/skills/worm-print-platform-mcp \
        .agents/skills/worm-print-platform-i18n \
        .agents/skills/worm-print-platform-security \
        .agents/skills/worm-print-architecture-standards \
        .agents/skills/worm-print-typescript-standards \
        .agents/skills/worm-print-units-standards \
        .agents/skills/worm-print-vue3-standards \
        .agents/skills/worm-print-web-component-standards
```

- [ ] **Step 4: 验证**

Run: `npm run skills:sync && npm run skills:sync:check && npm run test:skills-sync`
Expected: 同步 9 个技能；`--check` 退出码 0；`test:skills-sync` 全绿。

- [ ] **Step 5: 确认非白名单目录未被触碰**

Run: `git status --short .agents/skills | grep -v -E 'worm-print-(platform|architecture|typescript|units|vue3|web-component)-'`
Expected: 无输出。

- [ ] **Step 6: 提交**

```bash
git add scripts/sync-agent-skills.mjs scripts/sync-agent-skills.test.mjs .githooks/pre-commit
git add .agents/skills/worm-print-architecture-standards .agents/skills/worm-print-typescript-standards \
        .agents/skills/worm-print-units-standards .agents/skills/worm-print-vue3-standards \
        .agents/skills/worm-print-web-component-standards
git commit -m "chore(skills): 同步白名单纳入五份规范技能，镜像随提交自动更新"
```

---

### Task 3: 新建 `.agents/skills/index.md` 并迁入发布清单

**Files:**
- Create: `skills/README.md`（在现有文件末尾追加「代码规范技能」一节）
- Create: `.agents/skills/index.md`（仓库级索引，与 `skills/README.md` 分工不同：前者给 npx 用户，后者给本仓代理）
- Test: `scripts/sync-agent-skills.test.mjs`

**Interfaces:**
- Consumes: AGENTS.md 第五节现有发布清单文本（迁移前先复制原文）。
- Produces: `.agents/skills/index.md` 含三节：强制规范技能表、按需技能表、npm 发布清单。

- [ ] **Step 1: 写失败测试**

```js
test('.agents/skills/index.md 列出五份规范技能与发布清单', () => {
  const repoRoot = fileURLToPath(new URL('../', import.meta.url))
  const text = readFileSync(join(repoRoot, '.agents/skills/index.md'), 'utf8')
  for (const name of STANDARDS) assert.ok(text.includes(name), `index.md 缺 ${name}`)
  assert.ok(text.includes('publish:npm'))
  assert.ok(text.includes('contract` / `mcp` / `render` / `client` 不发布'))
})
```

Run: `node --test scripts/sync-agent-skills.test.mjs`
Expected: FAIL（文件不存在）。

- [ ] **Step 2: 写 `skills/README.md` 新增节**

在现有「仓库分发以下四个技能」表后加：

```markdown
## 代码规范技能（仓库内部强制）

以下五份技能记录本仓编码规范，在本仓库工作的 AI 代理**必须**遵守，入口与路由见根 `AGENTS.md`
「四、代码规范清单与路由」。它们同时可被 npx 安装到宿主项目作参考：
`worm-print-architecture-standards`、`worm-print-typescript-standards`、`worm-print-units-standards`、
`worm-print-vue3-standards`、`worm-print-web-component-standards`。
```

- [ ] **Step 3: 写 `.agents/skills/index.md`**

内容三段：① 强制规范技能表（技能名 / 适用路径 / 入口 `SKILL.md`）；② 按需技能表（宿主集成、MCP、i18n、安全体检、superpowers 与本机上游技能不列）；③ 「npm 发布清单」——把 AGENTS.md 第五节第 62 行原文整体搬入，末尾补一句「本表为唯一维护位置，AGENTS.md 概述只保留开发命令」。

- [ ] **Step 4: 验证**

Run: `node --test scripts/sync-agent-skills.test.mjs 2>&1 | tail -5`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add skills/README.md .agents/skills/index.md scripts/sync-agent-skills.test.mjs
git commit -m "docs(skills): 新增仓库技能索引，发布清单自 AGENTS.md 迁入"
```

---

### Task 4: AGENTS.md 新增第四节并瘦身第五节

**Files:**
- Modify: `AGENTS.md:26,28,44-62`
- Test: `scripts/sync-agent-skills.test.mjs`

**Interfaces:**
- Consumes: `skills/worm-print-*-standards` 五个路径（Task 1）；`.agents/skills/index.md`（Task 3）。
- Produces: AGENTS.md 最终节序 — `## 四、代码规范清单与路由`（新）、`## 五、专家态度`、`## 六、项目结构`、`## 七、协作约定`、`## 验收清单`。

- [ ] **Step 1: 写失败测试**

```js
test('AGENTS.md 含强制路由表且引用的技能都存在', () => {
  const repoRoot = fileURLToPath(new URL('../', import.meta.url))
  const text = readFileSync(join(repoRoot, 'AGENTS.md'), 'utf8')
  assert.ok(text.includes('## 四、代码规范清单与路由'))
  for (const name of STANDARDS) {
    assert.ok(text.includes(name), `AGENTS.md 缺 ${name}`)
    assert.ok(existsSync(join(repoRoot, 'skills', name, 'SKILL.md')), `skills/${name} 不存在`)
  }
  assert.ok(!/\.agents\/skills\/worm-print-.*-standards/.test(text), 'AGENTS.md 仍指向镜像路径')
  for (const section of ['## 四、代码规范清单与路由', '## 五、专家态度', '## 六、项目结构', '## 七、协作约定', '## 验收清单']) {
    assert.ok(text.includes(section), `AGENTS.md 缺节：${section}`)
  }
})
```

Run: `node --test scripts/sync-agent-skills.test.mjs`
Expected: FAIL。

- [ ] **Step 2: 第三节「编码前准备」改写**

`AGENTS.md:26` 改为：

```markdown
- **编码前准备（强制）**：按下方「四、代码规范清单与路由」判定命中的规范技能并加载，读到「开场声明」要求时先声明所遵循的规范编号；再搜索项目中相似功能代码，参考实现模式与错误处理。
```

`AGENTS.md:28` 单位铁律中 `细则见 `.agents/skills/worm-print-units-standards/SKILL.md`` 改为
`细化规则与验证命令见 skills/worm-print-units-standards/SKILL.md`。

- [ ] **Step 3: 插入第四节（在原「四、专家态度」之前）**

原文（照抄，仅允许调整表格对齐）：

```markdown
## 四、代码规范清单与路由（强制 · 渐进式加载）

以下五份规范技能对本仓任何代理**具有与本文同等的强制力**：只读清单与路由，命中后加载该技能全文再动手。
规则编号沿用各技能既有编号（ARC/TS/VUE/WC/UNITS）；技能正文是单一真源，本文不再复述。

| 技能 | 覆盖 | 入口 |
| --- | --- | --- |
| `worm-print-typescript-standards` | TypeScript strict 基线、类型建模、导入导出、错误处理、测试 | `skills/worm-print-typescript-standards/SKILL.md` |
| `worm-print-web-component-standards` | Custom Elements / Shadow DOM 设计器外壳 | `skills/worm-print-web-component-standards/SKILL.md` |
| `worm-print-vue3-standards` | Vue 3 宿主示例与 canvas/vue3 门面 | `skills/worm-print-vue3-standards/SKILL.md` |
| `worm-print-units-standards` | mm/pt/px/μm/英寸/DPI、纸张、条码模块、PDF/OFD/XLSX 输出 | `skills/worm-print-units-standards/SKILL.md` |
| `worm-print-architecture-standards` | 分层、包边界、子路径、插件契约、变更影响矩阵 | `skills/worm-print-architecture-standards/SKILL.md` |

**路径路由（宽 → 具体，命中全部加载）**

| 命中条件 | 加载 |
| --- | --- |
| 改动或评审 `packages/**`、`services/**`、`clients/**`、`marketplace/**` 下的 `.ts`/`.vue` | `worm-print-typescript-standards` |
| 再加 `packages/canvas/**`（`src/vue3/**` 除外） | ＋`worm-print-web-component-standards` |
| 再加 `packages/canvas/src/vue3/**`、`demos/apps/vue3/**` | ＋`worm-print-vue3-standards` |
| 涉及单位换算、纸张、条码模块、输出格式（任一任务级命中即加载） | ＋`worm-print-units-standards` |
| 涉及新增包/子路径、跨包依赖、`exports`、插件契约（任一任务级命中即加载） | ＋`worm-print-architecture-standards` |

**任务类型兜底（评审、设计方案、无单一改动路径时）**

| 任务类型 | 加载 |
| --- | --- |
| 代码评审 | `worm-print-typescript-standards` ＋ 改动路径命中项 |
| 新增包/子路径、调整依赖 | `worm-print-architecture-standards` |
| 改类型、跨包导出、类型检查失败 | `worm-print-typescript-standards` |
| 样式/图标/主题令牌/i18n 单一真源 | `worm-print-architecture-standards` |
| 宿主接口、Vue 3 示例 | `worm-print-vue3-standards` ＋ 路径命中项 |

**冲突与优先级**：本文跨切面规则（语言、单位铁律核心、分页强制回归、验收清单）始终优先；
技能之间更具体者优先；偏离 SHOULD 级规则须在提交说明写明理由，偏离 MUST 级规则即评审不通过。
```

- [ ] **Step 4: 第五节瘦身**

把 `AGENTS.md:46-62` 替换为：

```markdown
## 五、项目结构

- **worm-print-platform**：跨框架可视化打印模板设计器（Web Components）+ 同构渲染管线 + 渲染微服务 + 静默打印客户端的开源 monorepo（npm workspaces：`packages/*`、`services/*`、`clients/*`、`marketplace/plugins/*`）。
- 一包一行（职责、子路径、公共导出的细节见 `worm-print-architecture-standards`）：
  - `packages/core`：表达式引擎、同构渲染管线、框架无关设计器内核（纯 TS）。
  - `packages/plugin-kit`：框架无关插件设计器 UI 契约与注册表。
  - `packages/canvas`：设计器权威实现（Custom Elements + Shadow DOM），含 `/vue3` 门面。
  - `packages/contract`：模板 JSON 契约校验与诊断（不发布）。
  - `packages/echarts`：ECharts 图表元素兼容镜像包（源码真源在 `marketplace/plugins/echarts`）。
  - `packages/marketplace` / `packages/i18n` / `packages/skills`：插件市场、语言包、技能安装器三个 CLI。
  - `packages/mcp`：桌面客户端 MCP 协议实现（不发布）。
  - `services/render`：Playwright PDF/截图渲染微服务。
  - `clients/client`：Electron 静默打印客户端。
- 其他目录：`marketplace/`（插件市场索引与插件源码）、`demos/`（Vue3 / Vue2 / React / jQuery / print-demo 独立工程）、`docs/`、`skills/`（技能唯一真源，镜像到 `.agents/skills/`）。
- 边界约定：`core` → `plugin-kit` → `canvas` → 宿主；`echarts` 依赖 `core` 与 `plugin-kit`；`render` / `client` 只依赖 `core`（+ `echarts` / `contract` / `mcp`）。
- 开发命令：`npm install` / `npm run build` / `npm test`。
- npm 发布清单（七个正式包、`publish:*` 命令、不发布清单、插件市场分发口径）：见 `.agents/skills/index.md`「npm 发布清单」。
```

- [ ] **Step 5: 节号顺延**

固定顺序：一 语言与回复 → 二 文件写入规范 → 三 编码原则 → 四 代码规范清单与路由（新）→
五 专家态度（原四）→ 六 项目结构（原五，Step 3/4 按 `## 五、项目结构` 写作的，此处改为 `## 六、项目结构`）→
七 协作约定（原六）→ 验收清单（不变）。Step 4 的小节标题相应改为 `## 六、项目结构`。
测试断言改为 `assert.ok(text.includes('## 六、项目结构'))` 与 `assert.ok(!/\.agents\/skills\/worm-print-.*-standards/.test(text))`。

- [ ] **Step 6: 验证**

Run: `node --test scripts/sync-agent-skills.test.mjs 2>&1 | tail -8`
Expected: PASS。

Run: `grep -n '^## ' AGENTS.md`
Expected: 一…七 连续无重复，验收清单在末尾。

- [ ] **Step 7: 提交**

```bash
git add AGENTS.md scripts/sync-agent-skills.test.mjs
git commit -m "docs(agents): 新增代码规范强制路由表，项目结构节瘦身为索引"
```

---

### Task 5: 受影响文档与变更日志同步

**Files:**
- Modify: `packages/skills/README.md`
- Modify: `CHANGELOG.md`（顶部插入 `## 未发布` 段）

**Interfaces:**
- Consumes: Task 3 的 `skills/README.md` 口径。

- [ ] **Step 1: `packages/skills/README.md` 补一句**

在「官方技能安装器…让 AI Agent 在开始动手前先读规范」段落后追加：

```markdown
仓库还分发五份代码规范技能（`worm-print-architecture-standards`、`worm-print-typescript-standards`、
`worm-print-units-standards`、`worm-print-vue3-standards`、`worm-print-web-component-standards`），
在本仓库内工作时为强制规范，宿主项目可按需安装参考。
```

- [ ] **Step 2: CHANGELOG 记录**

在 `# 更新日志` 后插入：

```markdown
## 未发布

- **代理规范路由**：`AGENTS.md` 新增「代码规范清单与路由」，五份代码规范技能转正为 mandatory；
  规范技能单一真源迁入 `skills/` 并纳入镜像同步，项目结构节瘦身为索引，npm 发布清单迁入 `.agents/skills/index.md`。
```

- [ ] **Step 3: 全量验证**

```bash
npm run skills:sync:check && npm run test:skills-sync && git status --short
```

Expected: 检查通过、测试全绿；`git status` 只剩本次两个文件。

- [ ] **Step 4: 提交**

```bash
git add packages/skills/README.md CHANGELOG.md
git commit -m "docs: 同步规范路由改动的说明与变更日志"
```
