import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'

import { installGitHooks } from './install-git-hooks.mjs'

const roots = []

function makeDir() {
  const root = mkdtempSync(join(tmpdir(), 'wp-git-hooks-'))
  roots.push(root)
  return root
}

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

test('非 git 目录跳过且退出码为 0', () => {
  const root = makeDir()
  const result = installGitHooks({ cwd: root })
  assert.equal(result.code, 0)
  assert.equal(result.status, 'skipped')
})

test('未设置 hooksPath 的仓库设为 .githooks', () => {
  const root = makeDir()
  git(root, ['init', '-q'])
  const result = installGitHooks({ cwd: root })
  assert.equal(result.code, 0)
  assert.equal(result.status, 'installed')
  assert.equal(git(root, ['config', '--get', 'core.hooksPath']), '.githooks')
})

test('已是 .githooks 时幂等通过', () => {
  const root = makeDir()
  git(root, ['init', '-q'])
  git(root, ['config', 'core.hooksPath', '.githooks'])
  const result = installGitHooks({ cwd: root })
  assert.equal(result.code, 0)
  assert.equal(result.status, 'already')
})

test('自定义 hooksPath 不被覆盖', () => {
  const root = makeDir()
  git(root, ['init', '-q'])
  git(root, ['config', 'core.hooksPath', '.husky'])
  const result = installGitHooks({ cwd: root })
  assert.equal(result.code, 0)
  assert.equal(result.status, 'conflict')
  assert.equal(git(root, ['config', '--get', 'core.hooksPath']), '.husky')
})

test('pre-commit 钩子文件存在且可执行', () => {
  const hook = new URL('../.githooks/pre-commit', import.meta.url)
  assert.ok(statSync(hook).mode & 0o100, 'pre-commit 必须带可执行位')
})
