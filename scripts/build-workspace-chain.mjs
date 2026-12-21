#!/usr/bin/env node
/**
 * 按依赖顺序预构建演示宿主需要的 workspace 包，避免"源码已更新、dist 还是旧产物"
 * 导致浏览器端报 `does not provide an export named ...`。
 *
 * 用法：
 *   node scripts/build-workspace-chain.mjs                 # 按依赖顺序全量重建
 *   node scripts/build-workspace-chain.mjs --changed-only  # 只重建产物落后于源码/配置的包
 *
 * --changed-only 下，某个包若需要刷新，其下游会继续传递重建；
 * 有包真正重建时，一并清掉宿主工程里失效的 Vite 预构建缓存。
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const defaultRoot = resolve(here, '..')

/** 依赖顺序：先 core → i18n → plugin-kit → canvas / echarts，再 demo 直接引入的插件包 */
export const BUILD_CHAIN = [
  '@worm-print-platform/core',
  '@worm-print-platform/i18n',
  '@worm-print-platform/plugin-kit',
  '@worm-print-platform/canvas',
  // 兼容镜像：源码真源是 marketplace/plugins/echarts — 插件的构建依赖
  '@worm-print-platform/echarts',
  '@worm-print-platform/plugin-export-pdf',
  '@worm-print-platform/plugin-export-ofd',
  '@worm-print-platform/plugin-export-xlsx',
]

/** 源码扫描时跳过的目录：构建产物、依赖、缓存都不参与新鲜度判断 */
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'coverage', '.vite', '.vite-temp', '.worm-print'])

/** 参与新鲜度判断的源码文件后缀 */
const SOURCE_EXTENSIONS = /\.(ts|tsx|mts|cts|js|mjs|cjs|json|css|vue)$/

/**
 * 构建成功后写入包根目录的源码指纹清单（不放进 dist：dist 会被发布到 npm）。
 * mtime 会被 Git 检出、拷贝工具甚至时钟漂移改写，不能作为"产物是否最新"的唯一依据；
 * 指纹只看文件内容，内容没变就一定是最新，内容变了（即使 mtime 被还原）一定重建。
 */
const STAMP_FILE = '.build-stamp.json'

/** 递归枚举参与新鲜度判断的源码文件 */
function* sourceFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name) || entry.name === STAMP_FILE) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* sourceFiles(path)
    else if (SOURCE_EXTENSIONS.test(entry.name)) yield path
  }
}

/** 源码与配置的内容指纹（路径 + 内容，排序后计算，保证跨平台稳定） */
function sourceFingerprint(packageDir) {
  const hash = createHash('sha256')
  for (const path of [...sourceFiles(packageDir)].sort()) {
    hash.update(path.slice(packageDir.length)).update('\0')
    hash.update(readFileSync(path)).update('\0')
  }
  return hash.digest('hex')
}

function readStamp(packageDir) {
  try {
    const stamp = JSON.parse(readFileSync(join(packageDir, STAMP_FILE), 'utf8'))
    return typeof stamp?.fingerprint === 'string' ? stamp : null
  } catch {
    return null
  }
}

function writeStamp(packageDir, fingerprint) {
  writeFileSync(join(packageDir, STAMP_FILE), JSON.stringify({ version: 1, fingerprint }, null, 2) + '\n')
}

/**
 * 构建产物中挑一个"最晚改动"的文件代表构建完成时刻。
 * 不用 dist 目录本身：构建工具写临时文件、清理旧 chunk 会刷新目录 mtime。
 */
function latestOutputMtime(distDir) {
  let latest = 0
  for (const entry of readdirSync(distDir, { withFileTypes: true })) {
    const path = join(distDir, entry.name)
    if (entry.isDirectory()) latest = Math.max(latest, latestOutputMtime(path))
    else if (SOURCE_EXTENSIONS.test(entry.name)) latest = Math.max(latest, statSync(path).mtimeMs)
  }
  return latest
}

/**
 * 找出包内修改时间大于给定时间的最新源码文件。
 * 构建脚本会顺带生成源码文件（如 core 的 locale-keys.json、canvas 的 gen-styles 产物），
 * 不能让它们反过来把包判成过期，因此要求比产出时间晚出 GRACE_MS。
 */
export function findNewerSource(dir, since, current = { mtime: 0, path: '' }) {
  for (const path of sourceFiles(dir)) {
    const mtime = statSync(path).mtimeMs
    if (mtime > since && mtime > current.mtime) current = { mtime, path }
  }
  return current
}

/** 构建产物与派生源码同一秒内先后写完属于正常情况，留 1 秒余量 */
const STALE_GRACE_MS = 1000

/**
 * 判断某个包是否需要重建。
 * @param {string} packageDir 包目录绝对路径
 * @returns {{stale: boolean, reason: string}}
 */
export function checkStale(packageDir) {
  const distDir = join(packageDir, 'dist')
  if (!existsSync(distDir)) return { stale: true, reason: 'dist 不存在' }
  const fingerprint = sourceFingerprint(packageDir)
  const stamp = readStamp(packageDir)
  if (stamp) {
    return stamp.fingerprint === fingerprint
      ? { stale: false, reason: '源码指纹一致' }
      : { stale: true, reason: '源码指纹与上次构建不一致' }
  }
  // 兼容旧产物（无指纹）：只以 dist 产物时间为基准。
  // package.json / tsconfig 也是源码文件，比 dist 新时会被 findNewerSource 判为过期，
  // 不能把它们的时间并进基准，否则会掩盖落后的产物。
  const builtAt = latestOutputMtime(distDir)
  const newer = findNewerSource(packageDir, builtAt + STALE_GRACE_MS)
  if (newer.mtime) return { stale: true, reason: `${newer.path} 比 dist 新` }
  return { stale: false, reason: '已是最新' }
}

function resolvePackageDir(root, name) {
  const pkgFile = join(root, 'node_modules', name, 'package.json')
  if (!existsSync(pkgFile)) throw new Error(`未找到 workspace 包 ${name}，请先在仓库根目录执行 npm install`)
  return dirname(pkgFile)
}

/**
 * @param {{root?: string, changedOnly?: boolean, log?: (line: string) => void, run?: (pkg: string, root: string) => number}} options
 * @returns {{built: string[], skipped: string[], failed: {pkg: string, code: number} | null, outputs: Set<string>}}
 */
export function buildChain(options = {}) {
  const root = options.root ?? defaultRoot
  const changedOnly = options.changedOnly ?? false
  const log = options.log ?? (line => console.log(line))
  const run = options.run ?? ((pkg, cwd) => spawnSync('npm', ['run', 'build', '-w', pkg], { cwd, stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1)
  const built = []
  const skipped = []
  /** 本次真正重建了 dist 的包名，用于判断宿主预构建缓存是否失效 */
  const outputs = new Set()
  let upstreamRebuilt = false

  for (const pkg of BUILD_CHAIN) {
    const packageDir = resolvePackageDir(root, pkg)
    const { stale, reason } = changedOnly ? checkStale(packageDir) : { stale: true, reason: '' }
    if (changedOnly && !stale && !upstreamRebuilt) {
      skipped.push(pkg)
      log(`[chain] 跳过 ${pkg}：已是最新`)
      continue
    }
    const why = changedOnly ? (stale ? reason : '上游已重建') : '全量重建'
    log(`[chain] 构建 ${pkg}：${why}`)
    const code = run(pkg, root)
    if (code !== 0) {
      log(`[chain] 构建失败 ${pkg}（退出码 ${code}），中断后续依赖包`)
      return { built, skipped, failed: { pkg, code } }
    }
    built.push(pkg)
    upstreamRebuilt = true
    outputs.add(pkg)
    // 构建成功后记录指纹；下次启动按内容判断，不再依赖 mtime
    writeStamp(packageDir, sourceFingerprint(packageDir))
  }
  return { built, skipped, failed: null, outputs }
}

/** 宿主能否解析到被重建的包之一（Node 自下而上逐级查找 node_modules） */
function dependsOnRebuilt(hostDir, rebuilt, root) {
  for (let dir = realpathSync(hostDir); ; dir = dirname(dir)) {
    for (const { name, dir: target } of rebuilt) {
      const candidate = join(dir, 'node_modules', name)
      if (existsSync(candidate) && realpathSync(candidate) === target) return true
    }
    if (dirname(dir) === dir) return false
  }
}

/** 递归删除 Vite 依赖预构建缓存 */
function removeViteCache(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.name.startsWith('.vite')) continue
    rmSync(join(dir, entry.name), { recursive: true, force: true })
  }
}

/**
 * 被重建的依赖包，其 Vite 预构建缓存（node_modules/.vite[/deps]）仍指向旧产物路径或旧元数据，
 * dev server 会继续返回过期模块。这里删掉受影响的缓存目录，交给下次启动重新预构建。
 * @param {string[]} hostDirs 使用该依赖链的宿主工程目录
 * @param {Set<string>} rebuiltDirs 本次重建了 dist 的包名
 * @param {{root?: string}} [options] 仓库根目录
 * @returns {string[]} 被清理出缓存的宿主目录
 */
export function clearStaleViteCache(hostDirs, rebuiltDirs, options = {}) {
  if (rebuiltDirs.size === 0) return []
  const root = options.root ?? defaultRoot
  const rebuilt = [...rebuiltDirs].map(name => ({ name, dir: realpathSync(resolvePackageDir(root, name)) }))
  const cleared = []
  for (const hostDir of hostDirs) {
    const modulesDir = join(hostDir, 'node_modules')
    const hasCache = existsSync(modulesDir) && readdirSync(modulesDir).some(name => name.startsWith('.vite'))
    if (!hasCache) continue
    // workspace 包的 dist 通过 file: 软链被宿主依赖，重建后宿主的依赖图必然变化；
    // 只要该宿主解析得到被重建的包（含向上解析到仓库根 node_modules），预构建缓存即失效。
    if (!dependsOnRebuilt(hostDir, rebuilt, root)) continue
    removeViteCache(modulesDir)
    cleared.push(hostDir)
  }
  return cleared
}

/** 直接 import 本链的演示宿主工程（各自独立 npm 工程，file: 依赖指向 packages/） */
export const DEMO_HOSTS = [
  'demos/apps/vue3',
  'demos/apps/vue2',
  'demos/apps/react',
  'demos/apps/jquery',
  'demos/apps/print-demo',
]

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isCli) {
  const changedOnly = process.argv.includes('--changed-only')
  const result = buildChain({ changedOnly })
  const cleared = clearStaleViteCache(DEMO_HOSTS.map(dir => join(defaultRoot, dir)), result.outputs)
  for (const hostDir of cleared) console.log(`[chain] 已清理 Vite 预构建缓存：${hostDir.slice(defaultRoot.length + 1)}`)
  console.log(`[chain] 完成：构建 ${result.built.length} 个，跳过 ${result.skipped.length} 个`)
  process.exitCode = result.failed ? result.failed.code : 0
}
