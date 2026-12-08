import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'

import { runSync, SYNC_SKILL_NAMES } from './sync-agent-skills.mjs'

const roots = []

function makeRepo() {
  const root = mkdtempSync(join(tmpdir(), 'wp-skills-sync-'))
  roots.push(root)
  return root
}

function write(root, rel, content) {
  const file = join(root, rel)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, content)
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

test('默认模式把源目录镜像到目标：复制新增文件并删除目标多余文件', () => {
  const root = makeRepo()
  write(root, 'skills/demo/SKILL.md', 'v1')
  write(root, 'skills/demo/references/a.md', 'a')
  write(root, '.agents/skills/demo/SKILL.md', 'old')
  write(root, '.agents/skills/demo/__stale.md', 'stale')

  const code = runSync({ repoRoot: root, names: ['demo'], quiet: true })

  assert.equal(code, 0)
  assert.equal(readFileSync(join(root, '.agents/skills/demo/SKILL.md'), 'utf8'), 'v1')
  assert.equal(readFileSync(join(root, '.agents/skills/demo/references/a.md'), 'utf8'), 'a')
  assert.equal(existsSync(join(root, '.agents/skills/demo/__stale.md')), false)
})

test('check 模式：一致返回 0，内容不同/多出文件返回 1 且不改动目标', () => {
  const root = makeRepo()
  write(root, 'skills/demo/SKILL.md', 'v1')
  write(root, '.agents/skills/demo/SKILL.md', 'v1')

  assert.equal(runSync({ repoRoot: root, names: ['demo'], check: true, quiet: true }), 0)

  write(root, '.agents/skills/demo/extra.md', 'x')
  assert.equal(runSync({ repoRoot: root, names: ['demo'], check: true, quiet: true }), 1)
  assert.equal(existsSync(join(root, '.agents/skills/demo/extra.md')), true)

  rmSync(join(root, '.agents/skills/demo/extra.md'))
  write(root, '.agents/skills/demo/SKILL.md', 'v2')
  assert.equal(runSync({ repoRoot: root, names: ['demo'], check: true, quiet: true }), 1)
  assert.equal(readFileSync(join(root, '.agents/skills/demo/SKILL.md'), 'utf8'), 'v2')
})

test('白名单隔离：未列出的目标目录不被读取或修改', () => {
  const root = makeRepo()
  write(root, 'skills/demo/SKILL.md', 'v1')
  write(root, '.agents/skills/other/SKILL.md', 'keep')

  assert.equal(runSync({ repoRoot: root, names: ['demo'], quiet: true }), 0)
  assert.equal(readFileSync(join(root, '.agents/skills/other/SKILL.md'), 'utf8'), 'keep')
})

test('源目录缺失返回 2，且不触碰目标', () => {
  const root = makeRepo()
  write(root, '.agents/skills/demo/SKILL.md', 'keep')

  assert.equal(runSync({ repoRoot: root, names: ['demo'], quiet: true }), 2)
  assert.equal(readFileSync(join(root, '.agents/skills/demo/SKILL.md'), 'utf8'), 'keep')
})

test('默认白名单为四个官方技能', () => {
  assert.deepEqual(SYNC_SKILL_NAMES, [
    'worm-print-platform-integration',
    'worm-print-platform-mcp',
    'worm-print-platform-i18n',
    'worm-print-platform-security',
  ])
})

test('skills/ 下所有官方技能都登记在同步白名单', () => {
  const repoRoot = fileURLToPath(new URL('../', import.meta.url))
  const dirs = readdirSync(join(repoRoot, 'skills'), { withFileTypes: true })
    .filter(e => e.isDirectory() && e.name.startsWith('worm-print-platform-'))
    .map(e => e.name)
  for (const name of dirs) {
    assert.ok(SYNC_SKILL_NAMES.includes(name), `${name} 未登记 SYNC_SKILL_NAMES`)
  }
})
