#!/usr/bin/env node
/**
 * 非破坏性启用仓库自带 git 钩子（core.hooksPath=.githooks）。
 * 用法：node scripts/install-git-hooks.mjs
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HOOKS_PATH = '.githooks'

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

/**
 * @param {{cwd?: string}} options
 * @returns {{status: 'skipped'|'installed'|'already'|'conflict', code: number, message: string}}
 */
export function installGitHooks(options = {}) {
  const cwd = options.cwd ?? process.cwd()
  if (!existsSync(join(cwd, '.git'))) {
    return { status: 'skipped', code: 0, message: '跳过：非 git 仓库' }
  }
  let current = ''
  try {
    current = git(cwd, ['config', '--get', 'core.hooksPath'])
  } catch {
    current = ''
  }
  if (current === HOOKS_PATH) {
    return { status: 'already', code: 0, message: `钩子已启用：core.hooksPath=${HOOKS_PATH}` }
  }
  if (current) {
    return {
      status: 'conflict',
      code: 0,
      message: `警告: 已存在 core.hooksPath=${current}，未覆盖；请手动合并钩子或执行 git config core.hooksPath ${HOOKS_PATH}`,
    }
  }
  git(cwd, ['config', 'core.hooksPath', HOOKS_PATH])
  return { status: 'installed', code: 0, message: `已启用钩子：core.hooksPath=${HOOKS_PATH}` }
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isCli) {
  const result = installGitHooks()
  console.log(result.message)
  process.exitCode = result.code
}
