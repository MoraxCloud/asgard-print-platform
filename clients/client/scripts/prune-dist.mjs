#!/usr/bin/env node
// 客户端打包产物版本保留：dist 下只留最近 N 个版本（默认 3，含本次构建）。
// 用法：node clients/client/scripts/prune-dist.mjs [--keep N] [--dry-run] [--dir <path>]
import { existsSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** artifactName：WormPrintClient-<version>-<os>-<arch>.<ext>[.blockmap]；预发布段不能吞掉平台段 */
const ARTIFACT_RE = /^WormPrintClient-(\d+\.\d+\.\d+(?:-(?!mac-|win-|linux-)[0-9A-Za-z.]+)?)-/

export function parseVersion(fileName) {
  const m = ARTIFACT_RE.exec(fileName)
  return m ? m[1] : null
}

/** semver 数字分段比较；同号时预发布版本小于正式版本。 */
function compareVersion(a, b) {
  const [coreA, preA] = a.split('-')
  const [coreB, preB] = b.split('-')
  const na = coreA.split('.').map(Number)
  const nb = coreB.split('.').map(Number)
  for (let i = 0; i < Math.max(na.length, nb.length); i++) {
    const diff = (na[i] ?? 0) - (nb[i] ?? 0)
    if (diff) return diff
  }
  if (preA && !preB) return -1
  if (!preA && preB) return 1
  if (preA && preB) return preA < preB ? -1 : preA > preB ? 1 : 0
  return 0
}

/** 纯函数：给定目录文件名，返回保留/删除/跳过三组。 */
export function planPrune(fileNames, keep = 3) {
  const byVersion = new Map()
  const skipped = []
  for (const name of fileNames) {
    const version = parseVersion(name)
    if (!version) {
      skipped.push(name)
      continue
    }
    if (!byVersion.has(version)) byVersion.set(version, [])
    byVersion.get(version).push(name)
  }
  const versions = [...byVersion.keys()].sort(compareVersion).reverse()
  const limit = Math.max(0, keep)
  const kept = versions.slice(0, limit)
  const dropped = versions.slice(limit)
  return {
    keep: kept,
    remove: dropped.flatMap((v) => byVersion.get(v)),
    skipped,
  }
}

/** 对目录执行清理；目录不存在直接返回空计划。 */
export function pruneDir(dir, keep = 3, { dryRun = false, log = console.log } = {}) {
  if (!existsSync(dir)) return { keep: [], remove: [], skipped: [] }
  const files = readdirSync(dir).filter((name) => statSync(join(dir, name)).isFile())
  const plan = planPrune(files, keep)
  for (const name of plan.remove) {
    if (!dryRun) unlinkSync(join(dir, name))
    log(`[prune-dist] ${dryRun ? '将删除' : '删除'} ${name}`)
  }
  log(`[prune-dist] 保留版本：${plan.keep.join(', ') || '无'}；${dryRun ? '待删除' : '已删除'} ${plan.remove.length} 个文件`)
  return plan
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isCli) {
  const args = process.argv.slice(2)
  const keepIdx = args.indexOf('--keep')
  const keep = keepIdx >= 0 ? Number(args[keepIdx + 1]) : 3
  const dirIdx = args.indexOf('--dir')
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
  const dir = dirIdx >= 0 ? resolve(args[dirIdx + 1]) : join(repoRoot, 'clients', 'client', 'dist')
  pruneDir(dir, Number.isFinite(keep) ? keep : 3, { dryRun: args.includes('--dry-run') })
}
