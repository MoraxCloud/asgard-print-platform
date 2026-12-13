import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'

import { BUILD_CHAIN, buildChain, checkStale, clearStaleViteCache } from './build-workspace-chain.mjs'

const roots = []

function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'wp-build-chain-'))
  roots.push(root)
  return root
}

/** 建一个最小包：dist + 指定时间的源码 */
function makePackage(root, name, { distMtime, srcMtime }) {
  const dir = join(root, 'node_modules', name)
  mkdirSync(join(dir, 'dist'), { recursive: true })
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'package.json'), '{"name":"' + name + '"}')
  writeFileSync(join(dir, 'tsconfig.json'), '{}')
  writeFileSync(join(dir, 'dist', 'index.js'), '')
  writeFileSync(join(dir, 'src', 'index.ts'), '')
  // 目录 mtime 会随后续写入漂移：先写完全部文件，再统一回写时间戳。
  // 故意把 dist 目录时间设得比 dist 内文件还新，验证目录 mtime 不参与判定。
  const files = [
    ['package.json', distMtime],
    ['tsconfig.json', distMtime],
    ['dist', distMtime],
    ['dist/index.js', distMtime],
    ['src', srcMtime],
    ['src/index.ts', srcMtime],
  ]
  for (const [rel, time] of files) utimesSync(join(dir, rel), time, time)
  return dir
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

test('依赖链按 core → canvas → 插件的顺序排列', () => {
  const order = BUILD_CHAIN
  assert.ok(order.indexOf('@worm-print-platform/core') < order.indexOf('@worm-print-platform/canvas'))
  assert.ok(order.indexOf('@worm-print-platform/plugin-kit') < order.indexOf('@worm-print-platform/canvas'))
  assert.ok(order.indexOf('@worm-print-platform/canvas') < order.indexOf('@worm-print-platform/plugin-export-pdf'))
})

test('源码比 dist 新判定为过期', () => {
  const root = makeRoot()
  const dir = makePackage(root, '@worm-print-platform/core', {
    distMtime: new Date('2026-01-01T00:00:00Z'),
    srcMtime: new Date('2026-01-02T00:00:00Z'),
  })
  assert.equal(checkStale(dir).stale, true)
})

test('dist 比源码新判定为最新', () => {
  const root = makeRoot()
  const dir = makePackage(root, '@worm-print-platform/core', {
    distMtime: new Date('2026-01-03T00:00:00Z'),
    srcMtime: new Date('2026-01-02T00:00:00Z'),
  })
  assert.equal(checkStale(dir).stale, false)
})

test('dist 目录 mtime 比 dist 内文件新，不误判为过期', () => {
  const root = makeRoot()
  const dir = makePackage(root, '@worm-print-platform/core', {
    distMtime: new Date('2026-01-01T00:00:00Z'),
    srcMtime: new Date('2026-01-01T00:00:00Z'),
  })
  utimesSync(join(dir, 'dist'), new Date('2026-01-05T00:00:00Z'), new Date('2026-01-05T00:00:00Z'))
  assert.equal(checkStale(dir).stale, false)
})

test('构建脚本派生的源码文件（晚不到 1 秒）不触发重建', () => {
  const root = makeRoot()
  const dir = makePackage(root, '@worm-print-platform/core', {
    distMtime: new Date('2026-01-02T00:00:00Z'),
    srcMtime: new Date('2026-01-01T00:00:00Z'),
  })
  const derived = join(dir, 'src', 'locale-keys.json')
  writeFileSync(derived, '{}')
  const derivedAt = new Date('2026-01-02T00:00:00.400Z')
  utimesSync(derived, derivedAt, derivedAt)
  assert.equal(checkStale(dir).stale, false)
})

test('缺少 dist 判定为过期', () => {
  const root = makeRoot()
  const dir = join(root, 'node_modules', '@worm-print-platform/core')
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'package.json'), '{}')
  assert.equal(checkStale(dir).stale, true)
})

test('changed-only 只构建过期包，并向下游传递', () => {
  const root = makeRoot()
  for (const name of BUILD_CHAIN) {
    const isCore = name === '@worm-print-platform/core'
    makePackage(root, name, {
      distMtime: new Date(isCore ? '2026-01-01T00:00:00Z' : '2026-01-03T00:00:00Z'),
      srcMtime: new Date('2026-01-02T00:00:00Z'),
    })
  }
  const built = []
  const result = buildChain({ root, changedOnly: true, log: () => {}, run: pkg => (built.push(pkg), 0) })
  assert.equal(result.failed, null)
  assert.deepEqual(built, BUILD_CHAIN)
})

test('changed-only 下全部最新时不执行任何构建', () => {
  const root = makeRoot()
  for (const name of BUILD_CHAIN) {
    makePackage(root, name, {
      distMtime: new Date('2026-01-03T00:00:00Z'),
      srcMtime: new Date('2026-01-02T00:00:00Z'),
    })
  }
  const built = []
  const result = buildChain({ root, changedOnly: true, log: () => {}, run: pkg => (built.push(pkg), 0) })
  assert.deepEqual(built, [])
  assert.equal(result.skipped.length, BUILD_CHAIN.length)
})

test('重建发生后清理宿主 Vite 缓存，无重建时不动缓存', () => {
  const root = realpathSync(makeRoot())
  const host = join(root, 'demos/apps/vue3')
  mkdirSync(join(host, 'node_modules/.vite/deps'), { recursive: true })
  writeFileSync(join(host, 'node_modules/.vite/deps/core.js'), '')
  // 与真实仓库一致：宿主 node_modules 里是 file: 软链，实际包在仓库根 node_modules 下。
  // 先建好宿主的真实目录，再追加软链，否则 mkdir -p 会穿过软链建出嵌套目录。
  mkdirSync(join(host, 'node_modules/@worm-print-platform'), { recursive: true })
  const coreDir = makePackage(root, '@worm-print-platform/core', {
    distMtime: new Date('2026-01-01T00:00:00Z'),
    srcMtime: new Date('2026-01-02T00:00:00Z'),
  })
  symlinkSync(coreDir, join(host, 'node_modules/@worm-print-platform/core'))

  // 无包重建时不碰缓存；有包重建且宿主能解析到它时清空
  assert.deepEqual(clearStaleViteCache([host], new Set(), { root }), [])
  assert.ok(existsSync(join(host, 'node_modules/.vite')))

  assert.deepEqual(clearStaleViteCache([host], new Set(['@worm-print-platform/core']), { root }), [host])
  assert.equal(existsSync(join(host, 'node_modules/.vite')), false)
})

test('构建失败后中断下游', () => {
  const root = makeRoot()
  for (const name of BUILD_CHAIN) {
    makePackage(root, name, {
      distMtime: new Date('2026-01-01T00:00:00Z'),
      srcMtime: new Date('2026-01-02T00:00:00Z'),
    })
  }
  const built = []
  const result = buildChain({
    root,
    log: () => {},
    run: pkg => {
      built.push(pkg)
      return pkg === '@worm-print-platform/plugin-kit' ? 2 : 0
    },
  })
  assert.deepEqual(built, ['@worm-print-platform/core', '@worm-print-platform/i18n', '@worm-print-platform/plugin-kit'])
  assert.equal(result.failed.pkg, '@worm-print-platform/plugin-kit')
  assert.equal(result.failed.code, 2)
})

test('package.json 比 dist 新判定为过期（配置时间不能抬高 mtime 基准）', () => {
  const root = makeRoot()
  const dir = makePackage(root, '@worm-print-platform/core', {
    distMtime: new Date('2026-01-01T00:00:00Z'),
    srcMtime: new Date('2026-01-01T00:00:00Z'),
  })
  // 模拟 git 检出后 package.json 被刷新、dist 仍是旧产物的情况
  utimesSync(join(dir, 'package.json'), new Date('2026-01-05T00:00:00Z'), new Date('2026-01-05T00:00:00Z'))
  assert.equal(checkStale(dir).stale, true)
})

test('构建指纹：内容变化即使 mtime 不变也判定为过期', () => {
  const root = makeRoot()
  for (const name of BUILD_CHAIN) {
    makePackage(root, name, {
      distMtime: new Date('2026-01-01T00:00:00Z'),
      srcMtime: new Date('2026-01-02T00:00:00Z'),
    })
  }
  // 首次全部过期 → 全量构建并写入指纹
  buildChain({ root, changedOnly: true, log: () => {}, run: () => 0 })
  const dir = join(root, 'node_modules', '@worm-print-platform/core')
  assert.ok(existsSync(join(dir, '.build-stamp.json')))
  assert.equal(checkStale(dir).stale, false)

  // 改内容但还原 mtime，模拟 Git/拷贝工具改写时间戳
  const src = join(dir, 'src', 'index.ts')
  const mtime = new Date('2026-01-02T00:00:00Z')
  writeFileSync(src, 'export const changed = 1')
  utimesSync(src, mtime, mtime)
  assert.equal(checkStale(dir).stale, true)
})
