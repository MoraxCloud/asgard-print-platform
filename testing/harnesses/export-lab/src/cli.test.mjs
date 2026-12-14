import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'

const LAB_ROOT = resolve(import.meta.dirname, '..')
const CLI_PATH = join(import.meta.dirname, 'cli.mjs')
const REPORTS_DIR = join(LAB_ROOT, 'reports')

test('只跑 OFD 且缺少 A7 打印基线时必须返回失败', () => {
  const report = `a7-skip-gate-${process.pid}`
  const result = spawnSync(process.execPath, [
    CLI_PATH,
    '--corpus', 'health',
    '--rot', 'R0',
    '--format', 'ofd',
    '--report', report,
  ], {
    encoding: 'utf8',
    timeout: 120_000,
  })

  rmSync(join(REPORTS_DIR, `${report}.json`), { force: true })
  rmSync(join(REPORTS_DIR, `${report}.md`), { force: true })

  assert.equal(result.status, 1, result.stderr || result.stdout)
  assert.match(result.stdout, /A7/)
})
