# Orca 项目 bots 团队实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 worm-print-platform 建立项目专属的 Orca bots 团队配置（`.orca/`）与配套的校验/状态/同步工具，并创建主 bot「产品规划架构师」。

**Architecture:** `.orca/` 是团队配置的单一真源（团队清单 + 成员角色 + SOUL 提示词）；`scripts/orca-team.mjs` 读取配置并提供 `validate` / `status` / `sync` 三个子命令。Orca bot 只装薄引导 SOUL，权威角色设定在运行时从 `.orca` 读取，因此改配置立即生效。`sync` 通过 `orca bot create --offer` 提议创建缺失成员，必须由用户在 Orca 中确认。

**Tech Stack:** Node.js 22（ESM、`node:fs`、`node:child_process`、`node:test`），Orca CLI，JSON + Markdown 配置。

**Spec:** 2026-12-11 对话中已获用户批准的设计（要点：Orca 原生 bots；成员池 + 可提议新建；初始只建主 bot；运行时读取 + 同步命令；配置用 JSON；工具放 `scripts/`）。本计划开头的 Goal/Architecture 即该设计的落地表述。

## Global Constraints

- 所有注释、文档、提交信息、CLI 输出使用简体中文；标识符、命令、字段名保留英文。
- 文件编码 UTF-8 无 BOM；单次写入不超过 500 行。
- 不引入第三方依赖，只用 Node 22 内置模块。
- 遵循 `scripts/*.mjs` 既有风格：ESM、JSDoc 类型注释、导出纯函数、`node:test` 测试、临时目录 fixture。
- `.orca/` 只放配置与提示词，不放运行态产物、密钥或机器相关路径。
- 本改动不触碰 `packages/`，不涉及单位、分层、插件注册等铁律。
- Orca CLI 通过 `process.env.ORCA_CLI_COMMAND || 'orca'` 解析。

## Review Focus

- `orca bot list --json` 的字段形状未固定：`parseBotList` 必须容忍缺字段与未知字段，不因单个 bot 的异常形状崩溃。
- Orca 的 bot 名判重是大小写不敏感的：本地校验与漂移匹配都必须用 `toLowerCase()` 比较。
- `orca bot create --offer` 在非 bot 聊天中可能被拒绝：`sync` 捕获失败后只打印可手动执行的命令，绝不自动重试。
- 用户手写 JSON 容易出错（尾逗号、缺 SOUL、default agent 不在 allowed）：`loadTeamConfig` / `validateTeamConfig` 必须给出带文件路径的中文错误。
- `--only` 指向不存在的成员时必须明确报错并返回 1，不能静默成功。

---

### Task 1: 配置加载与校验

**Files:**
- Create: `scripts/orca-team.mjs`
- Test: `scripts/orca-team.test.mjs`

**Interfaces:**
- Produces:
  - `TEAM_SCHEMA_VERSION: 1`
  - `ALLOW_NEW_MEMBERS_MODES: string[]`
  - `loadTeamConfig(repoRoot: string): { team: Team, members: Member[], souls: Map<string, string> }`
  - `validateTeamConfig({ team, members, souls, installedAgents? }: { team: Team, members: Member[], souls: Map<string, string>, installedAgents?: string[] }): string[]`

**Types (写入 `scripts/orca-team.mjs` 的 JSDoc):**

```js
/**
 * @typedef {Object} Team
 * @property {number} schemaVersion
 * @property {string} main
 * @property {string[]} members
 * @property {{maxMembersPerTask: number, allowNewMembers: string}} assembly
 */

/**
 * @typedef {Object} Member
 * @property {string} id
 * @property {string} name
 * @property {string} purpose
 * @property {'main'|'member'} role
 * @property {{allowed: string[], default: string}} agents
 * @property {string|null} model
 * @property {string[]} skills
 * @property {string} soul
 */
```

- [ ] **Step 1: 写失败测试**

在 `scripts/orca-team.test.mjs` 写入：

```js
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'

import { loadTeamConfig, validateTeamConfig } from './orca-team.mjs'

const roots = []

function makeRoot(files) {
  const root = mkdtempSync(join(tmpdir(), 'wp-orca-team-'))
  roots.push(root)
  for (const [rel, content] of Object.entries(files)) {
    const file = join(root, rel)
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2))
  }
  return root
}

function makeTeamRoot({ team = {}, members = [{ id: 'product-architect' }] } = {}) {
  const files = {}
  const teamJson = {
    schemaVersion: 1,
    main: members[0].id,
    members: members.map((entry) => entry.id),
    assembly: { maxMembersPerTask: 5, allowNewMembers: 'propose-with-approval' },
    ...team,
  }
  files['.orca/team.json'] = teamJson
  for (const entry of members) {
    const member = {
      id: entry.id,
      name: entry.id,
      purpose: '测试成员',
      role: 'member',
      agents: { allowed: ['claude'], default: 'claude' },
      model: null,
      skills: [],
      soul: 'SOUL.md',
      ...entry.member,
    }
    files[`.orca/members/${entry.id}/member.json`] = member
    if (entry.soul !== null) files[`.orca/members/${entry.id}/SOUL.md`] = entry.soul ?? `# ${entry.id}\n`
  }
  return makeRoot(files)
}

function load(root) {
  return loadTeamConfig(root)
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

test('loadTeamConfig 读取团队、成员与 SOUL 内容', () => {
  const root = makeTeamRoot({ members: [{ id: 'product-architect', member: { name: '产品规划架构师' } }] })
  const { team, members, souls } = load(root)
  assert.equal(team.main, 'product-architect')
  assert.equal(members.length, 1)
  assert.equal(members[0].agents.default, 'claude')
  assert.match(souls.get('product-architect'), /产品规划架构师/)
})

test('loadTeamConfig 在 team.json 缺失或 JSON 非法时抛出带路径的中文错误', () => {
  const missing = makeRoot({})
  assert.throws(() => load(missing), /\.orca\/team\.json/)

  const broken = makeRoot({ '.orca/team.json': '{ 非法 JSON' })
  assert.throws(() => load(broken), /无法解析/)
})

test('validateTeamConfig 对合法配置返回空数组', () => {
  const { team, members, souls } = load(makeTeamRoot())
  assert.deepEqual(validateTeamConfig({ team, members, souls }), [])
})

test('validateTeamConfig 要求 main 在 members 中', () => {
  const { team, members, souls } = load(makeTeamRoot({ team: { main: 'ghost' } }))
  const errors = validateTeamConfig({ team, members, souls })
  assert.ok(errors.some((error) => error.includes('main') && error.includes('ghost')))
})

test('validateTeamConfig 拒绝重复成员 id 与大小写不敏感的重名', () => {
  const duplicateIds = load(makeTeamRoot({ team: { members: ['a', 'a'] }, members: [{ id: 'a' }] }))
  assert.ok(
    validateTeamConfig(duplicateIds).some((error) => error.includes('重复')),
  )

  const duplicateNames = load(
    makeTeamRoot({
      members: [
        { id: 'a', member: { name: 'Architect' } },
        { id: 'b', member: { name: 'architect' } },
      ],
    }),
  )
  assert.ok(
    validateTeamConfig(duplicateNames).some((error) => error.includes('重名')),
  )
})

test('validateTeamConfig 要求 default agent 在 allowed 中', () => {
  const { team, members, souls } = load(
    makeTeamRoot({ members: [{ id: 'a', member: { agents: { allowed: ['claude'], default: 'codex' } } }] }),
  )
  const errors = validateTeamConfig({ team, members, souls })
  assert.ok(errors.some((error) => error.includes('default') && error.includes('codex')))
})

test('validateTeamConfig 报告缺失的 SOUL', () => {
  const { team, members, souls } = load(makeTeamRoot({ members: [{ id: 'a', soul: null }] }))
  const errors = validateTeamConfig({ team, members, souls })
  assert.ok(errors.some((error) => error.includes('SOUL')))
})

test('validateTeamConfig 在提供 installedAgents 时报告未安装的 agent', () => {
  const { team, members, souls } = load(
    makeTeamRoot({ members: [{ id: 'a', member: { agents: { allowed: ['claude', 'codex'], default: 'claude' } } }] }),
  )
  const errors = validateTeamConfig({ team, members, souls, installedAgents: ['claude'] })
  assert.ok(errors.some((error) => error.includes('codex') && error.includes('未安装')))
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test scripts/orca-team.test.mjs`
Expected: FAIL，报错类似 `Cannot find module './orca-team.mjs'` 或导出不存在。

- [ ] **Step 3: 实现最小代码**

在 `scripts/orca-team.mjs` 实现：

- `loadTeamConfig(repoRoot)`：
  - 用 `readFileSync(join(repoRoot, '.orca/team.json'), 'utf8')` 读取；缺失时抛出 `团队配置不存在：<路径>`。
  - `JSON.parse` 失败时抛出 `无法解析团队配置：<路径>`。
  - 遍历 `team.members`，读取 `.orca/members/<id>/member.json` 与 `member.soul` 指向的文件（缺失时 SOUL 记为 `''`，不抛错）。
  - 返回 `{ team, members, souls }`。
- `validateTeamConfig({ team, members, souls, installedAgents })`，逐条追加中文错误：
  - `team.schemaVersion === TEAM_SCHEMA_VERSION`
  - `team.main` 非空且包含于 `team.members`
  - `team.members` 非空、无重复 id
  - `assembly.maxMembersPerTask` 为正整数；`assembly.allowNewMembers` 属于 `ALLOW_NEW_MEMBERS_MODES`
  - 每个成员：`id` 与目录一致、`name`/`purpose` 非空、`role` 为 `main|member`、`agents.allowed` 非空且无重复、`agents.default` 在 `allowed` 中、`souls.get(id)?.trim()` 非空
  - 成员名 `toLowerCase()` 后不得重名
  - 恰好一个 `role === 'main'` 且其 id 等于 `team.main`
  - 提供 `installedAgents` 时，每个 allowed agent 必须已安装（错误含 `未安装`）
- 文件顶部加 `#!/usr/bin/env node` 与中文用法注释。

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test scripts/orca-team.test.mjs`
Expected: PASS（本任务 8 个测试）。

- [ ] **Step 5: 提交**

```bash
git add scripts/orca-team.mjs scripts/orca-team.test.mjs
git commit -m "feat(orca): 添加 bots 团队配置加载与校验"
```

---

### Task 2: bot 列表解析与漂移对比

**Files:**
- Modify: `scripts/orca-team.mjs`
- Test: `scripts/orca-team.test.mjs`

**Interfaces:**
- Produces:
  - `parseBotList(raw: unknown): Array<{ name: string, agent: string|null, purpose: string }>`
  - `describeDrift(members: Member[], bots: Array<{ name: string, agent: string|null }>): Array<{ id: string, name: string, state: 'present'|'missing'|'agent-mismatch', defaultAgent: string, botAgent: string|null }>`

- [ ] **Step 1: 写失败测试**

追加到 `scripts/orca-team.test.mjs`：

```js
import { parseBotList, describeDrift } from './orca-team.mjs'

test('parseBotList 读取 result.bots 并容忍缺失字段', () => {
  const bots = parseBotList({ ok: true, result: { bots: [{ name: 'Architect', agent: 'codex' }, { name: 'dev' }] } })
  assert.deepEqual(bots, [
    { name: 'Architect', agent: 'codex', purpose: '' },
    { name: 'dev', agent: null, purpose: '' },
  ])
})

test('parseBotList 对空值或异常形状返回空数组', () => {
  assert.deepEqual(parseBotList(null), [])
  assert.deepEqual(parseBotList({ result: { bots: [null, {}, { name: 42 }] } }), [])
})

test('describeDrift 大小写不敏感匹配，并标记缺失与 agent 不在 allowed 的成员', () => {
  const members = [
    { id: 'a', name: 'Architect', agents: { allowed: ['claude', 'codex'], default: 'codex' } },
    { id: 'b', name: 'Dev', agents: { allowed: ['claude'], default: 'claude' } },
    { id: 'c', name: 'QA', agents: { allowed: ['claude'], default: 'claude' } },
  ]
  const bots = [
    { name: 'architect', agent: 'codex' },
    { name: 'dev', agent: 'codex' },
  ]
  assert.deepEqual(describeDrift(members, bots), [
    { id: 'a', name: 'Architect', state: 'present', defaultAgent: 'codex', botAgent: 'codex' },
    { id: 'b', name: 'Dev', state: 'agent-mismatch', defaultAgent: 'claude', botAgent: 'codex' },
    { id: 'c', name: 'QA', state: 'missing', defaultAgent: 'claude', botAgent: null },
  ])
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test scripts/orca-team.test.mjs`
Expected: FAIL，`parseBotList is not a function`。

- [ ] **Step 3: 实现**

- `parseBotList(raw)`：取 `raw?.result?.bots`，非数组返回 `[]`；过滤掉非对象或 `name` 非字符串的项；返回 `{ name, agent: typeof agent === 'string' ? agent : null, purpose: typeof purpose === 'string' ? purpose : '' }`。
- `describeDrift(members, bots)`：对每个成员用 `name.toLowerCase()` 找 bot；命中且 `bot.agent && !member.agents.allowed.includes(bot.agent)` → `agent-mismatch`，否则 `present`；未命中 → `missing`。

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test scripts/orca-team.test.mjs`
Expected: PASS（11 个测试）。

- [ ] **Step 5: 提交**

```bash
git add scripts/orca-team.mjs scripts/orca-team.test.mjs
git commit -m "feat(orca): 解析 bot 列表并对比团队配置漂移"
```

---

### Task 3: 创建参数与 sync 执行

**Files:**
- Modify: `scripts/orca-team.mjs`
- Test: `scripts/orca-team.test.mjs`

**Interfaces:**
- Produces:
  - `buildBotCreateArgs(member: Member, options?: { worktree?: string|null }): string[]`
  - `runSync(options: { members: Member[], bots: Array<{ name: string, agent: string|null }>, only?: string|null, dryRun?: boolean, worktree?: string|null, runner?: (args: string[]) => void, log?: (line: string) => void }): number`

- [ ] **Step 1: 写失败测试**

追加到 `scripts/orca-team.test.mjs`：

```js
import { buildBotCreateArgs, runSync } from './orca-team.mjs'

const syncMembers = [
  { id: 'a', name: 'Architect', purpose: '规划架构', agents: { allowed: ['codex'], default: 'codex' } },
  { id: 'b', name: 'Dev', purpose: '实现功能', agents: { allowed: ['claude'], default: 'claude' } },
]

test('buildBotCreateArgs 生成 --offer 参数并带上 worktree', () => {
  assert.deepEqual(buildBotCreateArgs(syncMembers[0], { worktree: 'path:/repo' }), [
    'bot', 'create', '--offer',
    '--name', 'Architect',
    '--purpose', '规划架构',
    '--agent', 'codex',
    '--worktree', 'path:/repo',
  ])
})

test('runSync 只对缺失成员调用 runner', () => {
  const calls = []
  const code = runSync({
    members: syncMembers,
    bots: [{ name: 'architect', agent: 'codex' }],
    runner: (args) => calls.push(args),
    log: () => {},
  })
  assert.equal(code, 0)
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].slice(0, 4), ['bot', 'create', '--offer', '--name'])
  assert.equal(calls[0][4], 'Dev')
})

test('runSync 在 --dry-run 时不调用 runner', () => {
  const calls = []
  const lines = []
  const code = runSync({
    members: syncMembers,
    bots: [],
    dryRun: true,
    runner: (args) => calls.push(args),
    log: (line) => lines.push(line),
  })
  assert.equal(code, 0)
  assert.deepEqual(calls, [])
  assert.equal(lines.length, 2)
})

test('runSync --only 只处理指定成员，未知成员返回 1', () => {
  const calls = []
  assert.equal(
    runSync({ members: syncMembers, bots: [], only: 'b', runner: (args) => calls.push(args), log: () => {} }),
    0,
  )
  assert.equal(calls.length, 1)
  assert.equal(calls[0][4], 'Dev')

  assert.equal(runSync({ members: syncMembers, bots: [], only: 'ghost', runner: () => {}, log: () => {} }), 1)
})

test('runSync 在 runner 抛错时返回 1 并继续处理其他成员', () => {
  const calls = []
  const code = runSync({
    members: syncMembers,
    bots: [],
    runner: (args) => {
      calls.push(args)
      if (calls.length === 1) throw new Error('not in a bot chat')
    },
    log: () => {},
  })
  assert.equal(code, 1)
  assert.equal(calls.length, 2)
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test scripts/orca-team.test.mjs`
Expected: FAIL，`buildBotCreateArgs is not a function`。

- [ ] **Step 3: 实现**

- `buildBotCreateArgs(member, { worktree } = {})`：
  ```js
  return [
    'bot', 'create', '--offer',
    '--name', member.name,
    '--purpose', member.purpose,
    '--agent', member.agents.default,
    ...(worktree ? ['--worktree', worktree] : []),
  ]
  ```
- `runSync(options)`：
  - `only` 非空且找不到成员：`log('错误：没有 id 为 ... 的成员')`，返回 `1`。
  - `describeDrift(members, bots)` 后逐个处理：
    - `agent-mismatch`：打印警告（含成员名、配置 allowed、实际 bot agent），不改动。
    - `present`：跳过。
    - `missing`：`dryRun` 时打印 `orca ${args.join(' ')}`；否则调用 `runner(args)`，抛错时打印错误与手动命令并把结果记为失败，继续下一个。
  - 全部成功返回 `0`，否则 `1`。
- `defaultRunner(args)`：`spawnSync(process.env.ORCA_CLI_COMMAND || 'orca', args, { stdio: 'inherit' })`，非零退出抛错。

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test scripts/orca-team.test.mjs`
Expected: PASS（16 个测试）。

- [ ] **Step 5: 提交**

```bash
git add scripts/orca-team.mjs scripts/orca-team.test.mjs
git commit -m "feat(orca): 添加团队成员同步与创建参数生成"
```

---

### Task 4: CLI 入口、真实配置与文档

**Files:**
- Modify: `scripts/orca-team.mjs`
- Modify: `scripts/orca-team.test.mjs`
- Create: `.orca/team.json`
- Create: `.orca/members/product-architect/member.json`
- Create: `.orca/members/product-architect/SOUL.md`
- Create: `.orca/README.md`
- Modify: `package.json:19`（在 `test:skills-sync` 后插入两条脚本）

**Interfaces:**
- Produces: `parseArgs(argv: string[]): { command: string, dryRun: boolean, only: string|null, worktree: string|null }`
- CLI: `node scripts/orca-team.mjs <validate|status|sync> [--dry-run] [--only <id>] [--worktree <selector>]`

- [ ] **Step 1: 写失败测试**

追加到 `scripts/orca-team.test.mjs`：

```js
import { parseArgs } from './orca-team.mjs'

test('parseArgs 解析子命令与选项', () => {
  assert.deepEqual(parseArgs(['sync', '--dry-run', '--only', 'a', '--worktree', 'path:/repo']), {
    command: 'sync',
    dryRun: true,
    only: 'a',
    worktree: 'path:/repo',
  })
  assert.deepEqual(parseArgs(['status']), {
    command: 'status',
    dryRun: false,
    only: null,
    worktree: null,
  })
})

test('parseArgs 拒绝未知选项', () => {
  assert.throws(() => parseArgs(['sync', '--wat']), /未知参数/)
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test scripts/orca-team.test.mjs`
Expected: FAIL，`parseArgs is not a function`。

- [ ] **Step 3: 实现 CLI 与配置**

`parseArgs` 按上面签名实现；`runCli(argv)`：

- `validate`：`loadTeamConfig` → 尝试 `orca agent installed --json` 取已安装 agent（失败则跳过）→ `validateTeamConfig`；有错误逐条打印并返回 1，否则打印 `团队配置校验通过` 并返回 0。
- `status`：先校验；读取 `orca bot list --json`；`describeDrift` 后逐行打印 `已存在 / agent 不一致 / 缺失`。
- `sync`：同 status 后调用 `runSync`，`runner` 用默认实现。
- 未知子命令或无子命令：打印用法并返回 2。
- 末尾用 `if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await runCli(process.argv.slice(2))` 保护入口。

创建真实配置：

`.orca/team.json`：

```json
{
  "schemaVersion": 1,
  "main": "product-architect",
  "members": ["product-architect"],
  "assembly": {
    "maxMembersPerTask": 5,
    "allowNewMembers": "propose-with-approval"
  }
}
```

`.orca/members/product-architect/member.json`：

```json
{
  "id": "product-architect",
  "name": "产品规划架构师",
  "purpose": "拆解任务、规划架构、按任务组建群聊并汇总产出",
  "role": "main",
  "agents": {
    "allowed": ["claude", "codex", "opencode"],
    "default": "codex"
  },
  "model": null,
  "skills": [],
  "soul": "SOUL.md"
}
```

`.orca/members/product-architect/SOUL.md` 至少包含：

- 身份：worm-print-platform 项目 bots 团队的主 bot「产品规划架构师」。
- 每次任务先读 `.orca/team.json` 与成员配置，再决定拉谁。
- 只用成员 `agents.allowed` 中的 agent，默认 `agents.default`。
- 用 `orca bot list --json` 查成员：已存在则拉入群聊/`orca orchestration send --to bot:<name>`；缺失先向用户说明并征得同意，再用 `orca bot create --offer`。
- 未经用户确认不新增成员、不改 `.orca` 配置、不扩大权限。
- 遵守仓库 `AGENTS.md`（中文回复、单位铁律、分层铁律等）。
- 汇报格式：任务拆解 → 拉入成员及理由 → 各成员产出摘要 → 最终结论与待办。

`.orca/README.md` 记录：目录结构、字段说明、三条命令、主 bot 的运行时读取机制、新增成员的方法（新建目录 + 改 `team.json` + `validate`）。

`package.json` 在 `test:skills-sync` 后插入：

```json
"orca:team": "node scripts/orca-team.mjs",
"test:orca-team": "node --test scripts/orca-team.test.mjs",
```

- [ ] **Step 4: 运行测试与命令**

Run: `npm run test:orca-team`
Expected: PASS（18 个测试）。

Run: `npm run orca:team -- validate`
Expected: `团队配置校验通过`，退出码 0。

Run: `npm run orca:team -- status`
Expected: 输出 `产品规划架构师：缺失`（Orca 中尚无该 bot），退出码 0。

Run: `npm run orca:team -- sync --dry-run`
Expected: 打印 `orca bot create --offer --name 产品规划架构师 ...`，不创建任何东西。

- [ ] **Step 5: 提交**

```bash
git add scripts/orca-team.mjs scripts/orca-team.test.mjs .orca package.json
git commit -m "feat(orca): 落地项目 bots 团队配置与 CLI"
```

---

### Task 5: 创建主 bot 并验收

**Files:** 无代码改动；可能更新 `.orca/README.md` 中的使用说明。

- [ ] **Step 1: 提议创建主 bot**

Run: `npm run orca:team -- sync --only product-architect`

- 如果命令成功：在 Orca 聊天中会出现创建卡片，等待用户点击确认。
- 如果命令因“不在 bot 聊天中”被拒绝：把打印出的 `orca bot create ...` 命令原样交给用户，请其在 Orca 的 bot 聊天或 UI 中执行/创建；不重试、不改用其它 agent。

- [ ] **Step 2: 用户确认后核对**

Run: `/Applications/Orca.app/Contents/Resources/bin/orca bot list --json`（或 `orca bot list --json`）
Expected: `result.bots` 中出现 `产品规划架构师`。

Run: `npm run orca:team -- status`
Expected: `产品规划架构师：已存在`。

- [ ] **Step 3: 提交文档修订（如有）**

```bash
git add .orca/README.md
git commit -m "docs(orca): 补充主 bot 创建说明"
```
