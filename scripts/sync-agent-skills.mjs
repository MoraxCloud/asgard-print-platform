#!/usr/bin/env node
/**
 * 把仓库 skills/ 下的官方技能镜像同步到 .agents/skills/。
 * 用法：node scripts/sync-agent-skills.mjs [--check] [--quiet]
 * 退出码：0=成功/一致，1=不一致，2=参数或源目录错误。
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 官方技能白名单：只有这些目录参与同步，其余 .agents/skills 内容不受影响。 */
export const SYNC_SKILL_NAMES = [
  'worm-print',
  'worm-print-platform-integration',
  'worm-print-platform-mcp',
  'worm-print-platform-i18n',
  'worm-print-platform-security',
]

/** 递归收集目录下所有文件的相对路径与内容。 */
function collectFiles(root) {
  const files = new Map()
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (entry.isFile()) {
        files.set(relative(root, full), readFileSync(full))
      }
    }
  }
  walk(root)
  return files
}

function compareDirs(source, target) {
  const sourceFiles = collectFiles(source)
  const targetFiles = existsSync(target) ? collectFiles(target) : new Map()
  let missing = 0
  let extra = 0
  let changed = 0
  for (const [rel, content] of sourceFiles) {
    if (!targetFiles.has(rel)) missing += 1
    else if (!content.equals(targetFiles.get(rel))) changed += 1
  }
  for (const rel of targetFiles.keys()) {
    if (!sourceFiles.has(rel)) extra += 1
  }
  return { missing, extra, changed, total: sourceFiles.size }
}

/**
 * 执行同步或一致性检查。
 * @param {{repoRoot?: string, names?: string[], check?: boolean, quiet?: boolean}} options
 * @returns {number} 退出码
 */
export function runSync(options = {}) {
  const repoRoot = options.repoRoot ?? fileURLToPath(new URL('..', import.meta.url))
  const names = options.names ?? SYNC_SKILL_NAMES
  const check = options.check === true
  const quiet = options.quiet === true
  const sourceBase = join(repoRoot, 'skills')
  const targetBase = join(repoRoot, '.agents', 'skills')
  let failed = false

  for (const name of names) {
    if (!name || name === '.' || name === '..' || name.includes('/') || name.includes('\\')) {
      console.error(`错误: 非法技能名 ${JSON.stringify(name)}`)
      return 2
    }
  }

  for (const name of names) {
    const source = join(sourceBase, name)
    const target = join(targetBase, name)
    if (!existsSync(source)) {
      console.error(`错误: 缺少源目录 skills/${name}`)
      return 2
    }
    if (check) {
      const diff = compareDirs(source, target)
      if (diff.missing || diff.extra || diff.changed) {
        console.error(
          `不一致: ${name}（缺失 ${diff.missing} / 多出 ${diff.extra} / 内容不同 ${diff.changed}）`,
        )
        failed = true
        continue
      }
      if (!quiet) console.log(`一致 ${name}: ${diff.total} 个文件`)
      continue
    }
    rmSync(target, { recursive: true, force: true })
    mkdirSync(resolve(target, '..'), { recursive: true })
    cpSync(source, target, { recursive: true })
    if (!quiet) console.log(`同步 ${name}: ${compareDirs(source, target).total} 个文件`)
  }

  return failed ? 1 : 0
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isCli) {
  const args = new Set(process.argv.slice(2))
  const unknown = [...args].filter((arg) => arg !== '--check' && arg !== '--quiet')
  if (unknown.length > 0) {
    console.error(`错误: 未知参数 ${unknown.join(' ')}`)
    process.exitCode = 2
  } else {
    process.exitCode = runSync({ check: args.has('--check'), quiet: args.has('--quiet') })
  }
}
