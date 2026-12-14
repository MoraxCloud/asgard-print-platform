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
  const root = makeTeamRoot({
    members: [{ id: 'product-architect', member: { name: '产品规划架构师' }, soul: '# 产品规划架构师\n' }],
  })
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

import { buildBotCreateArgs, runSync } from './orca-team.mjs'

const syncMembers = [
  { id: 'a', name: 'Architect', purpose: '规划架构', agents: { allowed: ['codex'], default: 'codex' } },
  { id: 'b', name: 'Dev', purpose: '实现功能', agents: { allowed: ['claude'], default: 'claude' } },
]

test('buildBotCreateArgs 生成 --offer 参数并带上 worktree', () => {
  const args = buildBotCreateArgs(syncMembers[0], { worktree: 'path:/repo' })
  assert.deepEqual(args.slice(0, 8), [
    'bot', 'create', '--offer',
    '--name', 'Architect',
    '--purpose', '规划架构',
    '--agent',
  ])
  assert.equal(args[8], 'codex')
  assert.equal(args[args.length - 2], '--worktree')
  assert.equal(args[args.length - 1], 'path:/repo')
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

import { spawnSync } from 'node:child_process'

test('loadTeamConfig 对结构性 JSON 错误抛出带路径的中文错误', () => {
  assert.throws(() => load(makeRoot({ '.orca/team.json': 'null' })), /团队配置.*team\.json/)

  assert.throws(
    () =>
      load(
        makeRoot({
          '.orca/team.json': {
            schemaVersion: 1,
            main: 'a',
            members: [null],
            assembly: { maxMembersPerTask: 5, allowNewMembers: 'propose-with-approval' },
          },
        }),
      ),
    /团队配置.*members/,
  )

  const root = makeTeamRoot()
  writeFileSync(join(root, '.orca/members/product-architect/member.json'), 'null')
  assert.throws(() => load(root), /成员配置.*product-architect/)
})

test('loadTeamConfig 拒绝成员 id 与目录不一致', () => {
  const root = makeTeamRoot({ members: [{ id: 'a', member: { id: 'b' } }] })
  assert.throws(() => load(root), /id 与目录不一致/)
})

test('buildBotCreateArgs 带上引导 SOUL 的 --does/--watches/--reports', () => {
  const args = buildBotCreateArgs(syncMembers[0])
  const valueOf = (flag) => args[args.indexOf(flag) + 1]
  assert.match(valueOf('--does'), /\.orca/)
  assert.match(valueOf('--watches'), /\.orca/)
  assert.match(valueOf('--reports'), /成员/)
})

test('status 在 Orca 不可用时返回 1 并输出中文错误', () => {
  const repoRoot = join(import.meta.dirname, '..')
  const result = spawnSync(process.execPath, [join(repoRoot, 'scripts/orca-team.mjs'), 'status'], {
    cwd: repoRoot,
    env: { ...process.env, ORCA_CLI_COMMAND: join(repoRoot, 'scripts/__no_such_orca__') },
    encoding: 'utf8',
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /无法读取 Orca bot 列表/)
})

test('runSync --dry-run 对含空格的参数加引号以便复制', () => {
  const lines = []
  runSync({ members: syncMembers, bots: [], dryRun: true, log: (line) => lines.push(line) })
  assert.match(lines[0], /--does '[^']*\.orca[^']*'/)
})
