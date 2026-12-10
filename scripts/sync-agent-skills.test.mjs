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

test('默认白名单包含统一主技能 worm-print 与四个薄兼容入口', () => {
  assert.deepEqual(SYNC_SKILL_NAMES, [
    'worm-print',
    'worm-print-platform-integration',
    'worm-print-platform-mcp',
    'worm-print-platform-i18n',
    'worm-print-platform-security',
  ])
})

test('skills/ 下所有官方技能都登记在同步白名单', () => {
  const repoRoot = fileURLToPath(new URL('../', import.meta.url))
  const dirs = readdirSync(join(repoRoot, 'skills'), { withFileTypes: true })
    .filter(e => e.isDirectory() && e.name.startsWith('worm-print'))
    .map(e => e.name)
  for (const name of dirs) {
    assert.ok(SYNC_SKILL_NAMES.includes(name), `${name} 未登记 SYNC_SKILL_NAMES`)
  }
})

test('渐进披露守卫：主技能 worm-print/SKILL.md 行数 <= 250 且旧技能为薄兼容入口', () => {
  const repoRoot = fileURLToPath(new URL('../', import.meta.url))
  const mainSkill = readFileSync(join(repoRoot, 'skills/worm-print/SKILL.md'), 'utf8')
  const lineCount = mainSkill.split(/\r?\n/).length
  assert.ok(lineCount <= 250, `skills/worm-print/SKILL.md 超过 250 行上限（当前 ${lineCount} 行）`)

  const legacyNames = [
    'worm-print-platform-integration',
    'worm-print-platform-mcp',
    'worm-print-platform-i18n',
    'worm-print-platform-security',
  ]
  for (const legacy of legacyNames) {
    const legacyDir = join(repoRoot, 'skills', legacy)
    assert.equal(existsSync(join(legacyDir, 'references')), false, `${legacy} 不应再保留重复的 references/ 目录`)
    const body = readFileSync(join(legacyDir, 'SKILL.md'), 'utf8')
    assert.ok(body.includes('worm-print'), `${legacy}/SKILL.md 必须显式指向 worm-print`)
    assert.ok(body.split(/\r?\n/).length <= 35, `${legacy}/SKILL.md 应保持为薄兼容入口（<= 35 行）`)
  }
})

test('插件文档 1:1 守卫：marketplace.json 每个官方插件均存在独立文档', () => {
  const repoRoot = fileURLToPath(new URL('../', import.meta.url))
  const market = JSON.parse(readFileSync(join(repoRoot, 'marketplace/marketplace.json'), 'utf8'))
  const mainSkill = readFileSync(join(repoRoot, 'skills/worm-print/SKILL.md'), 'utf8')
  for (const plugin of market.plugins ?? []) {
    const docPath = join(repoRoot, 'skills/worm-print/references/plugins', `${plugin.id}.md`)
    assert.equal(existsSync(docPath), true, `缺少插件独立文档：skills/worm-print/references/plugins/${plugin.id}.md`)
    assert.ok(mainSkill.includes(`references/plugins/${plugin.id}.md`), `worm-print/SKILL.md 缺少插件 ${plugin.id} 的 L2 路由索引`)
  }
})
