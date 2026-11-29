import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { validateCanaryConfig } from './config.mjs'

const runId = '12345678-1234-1234-1234-123456789abc'
const secret = `${runId}-fake-secret`

async function fixture() {
  const workDir = await mkdtemp(join(tmpdir(), 'worm-canary-config-'))
  const secretFile = join(workDir, 'canary-secret.txt')
  const controlFile = join(workDir, 'canary-control.html')
  await writeFile(secretFile, `${secret}\n`)
  await writeFile(controlFile, '<html></html>')
  return {
    workDir,
    env: {
      WORM_CANARY_ORIGIN: 'http://127.0.0.1:43210',
      WORM_CANARY_SECRET: secret,
      WORM_CANARY_FILE_URL: pathToFileURL(secretFile).href,
      WORM_CANARY_CONTROL_URL: pathToFileURL(controlFile).href,
      WORM_CANARY_RUN_ID: `${runId}-render`,
      WORM_CANARY_RESULT_DIR: join(workDir, 'results'),
      WORM_CANARY_WORK_DIR: workDir,
    },
  }
}

test('接受总入口签发的回环、假密钥和目录内 canary 配置', async () => {
  const { env, workDir } = await fixture()
  try {
    const config = validateCanaryConfig(env)
    assert.equal(config.origin, 'http://127.0.0.1:43210')
    assert.equal(config.runId, `${runId}-render`)
    assert.equal(config.workDir, workDir)
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
})

test('拒绝外部或带凭据的 origin', async () => {
  const { env, workDir } = await fixture()
  try {
    assert.throws(() => validateCanaryConfig({ ...env, WORM_CANARY_ORIGIN: 'https://example.com' }), /回环/)
    assert.throws(() => validateCanaryConfig({ ...env, WORM_CANARY_ORIGIN: 'http://user:pass@127.0.0.1:43210' }), /凭据/)
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
})

test('拒绝工作目录外的 file URL 与结果目录', async () => {
  const { env, workDir } = await fixture()
  try {
    assert.throws(() => validateCanaryConfig({
      ...env,
      WORM_CANARY_FILE_URL: pathToFileURL(join(workDir, '..', 'other-secret.txt')).href,
    }), /canary 文件/)
    assert.throws(() => validateCanaryConfig({ ...env, WORM_CANARY_RESULT_DIR: tmpdir() }), /结果目录/)
    assert.throws(() => validateCanaryConfig({
      ...env,
      WORM_CANARY_CONTROL_URL: pathToFileURL(join(workDir, '..', 'other-control.html')).href,
    }), /对照文件/)
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
})

test('拒绝非本次格式的假密钥和运行标识', async () => {
  const { env, workDir } = await fixture()
  try {
    assert.throws(() => validateCanaryConfig({ ...env, WORM_CANARY_SECRET: 'real-secret' }), /假密钥/)
    assert.throws(() => validateCanaryConfig({ ...env, WORM_CANARY_RUN_ID: 'other-run' }), /运行标识/)
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
})
