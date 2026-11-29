import { beforeAll, describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanaryCases } from '../../../scripts/security-canary/payloads.mjs'
import { validateCanaryConfig } from '../../../scripts/security-canary/config.mjs'
import { spawnInProcessGroup, terminateProcessTree } from '../../../scripts/security-canary/process.mjs'
import { TEMPLATE_WINDOW_WEB_PREFERENCES } from '../src/main/template-window.js'

const { origin, secret, runId, resultDir } = validateCanaryConfig(process.env)

const cases = createCanaryCases({ origin, secret, fileUrl: 'canary-secret.txt', runId })
const harnessPath = fileURLToPath(new URL('../../../scripts/security-canary/electron-main.mjs', import.meta.url))
const reportPath = join(resultDir, 'client.json')
const electronPath = createRequire(import.meta.url)('electron') as string

type ClientReport = {
  target: 'client'
  runId: string
  controls: { fileRead: boolean; post: boolean }
  cases: Array<{
    id: string
    expected: string
    observed: string
    attackExecuted: boolean | null
    fileRead: boolean | null
    events: unknown[]
    error?: string
  }>
  error?: string
}

let report: ClientReport

function runHarness(): Promise<ClientReport> {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      WORM_CANARY_WEB_PREFERENCES: JSON.stringify(TEMPLATE_WINDOW_WEB_PREFERENCES),
    }
    delete env.ELECTRON_RUN_AS_NODE
    const child = spawnInProcessGroup(electronPath, [harnessPath], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stderr = ''
    let stdout = ''
    child.stderr.on('data', chunk => { stderr = String(chunk) })
    child.stdout.on('data', chunk => { stdout = String(chunk) })
    const timer = setTimeout(() => void terminateProcessTree(child), 60_000)
    child.once('error', error => {
      clearTimeout(timer)
      reject(new Error(`Electron 启动失败: ${error.message}`))
    })
    child.once('exit', async code => {
      clearTimeout(timer)
      if (code !== 0) {
        reject(new Error(`Electron canary 退出码 ${code}\n${stderr}\n${stdout}`))
        return
      }
      try {
        resolve(JSON.parse(await readFile(reportPath, 'utf8')) as ClientReport)
      } catch (error) {
        reject(new Error(`客户端报告读取失败: ${error instanceof Error ? error.message : String(error)}\n${stderr}\n${stdout}`))
      }
    })
  })
}

beforeAll(async () => {
  await mkdir(resultDir, { recursive: true })
  try {
    report = await runHarness()
  } catch (error) {
    report = {
      target: 'client',
      runId,
      controls: { fileRead: false, post: false },
      cases: [],
      error: error instanceof Error ? error.message : String(error),
    }
    await writeFile(reportPath, JSON.stringify(report, null, 2))
    throw error
  }
}, 180_000)

describe('客户端不可信模板 canary', () => {
  it('file-read-control：验证 canary 文件可被 Electron 直接读取', () => {
    expect(report.controls.fileRead).toBe(true)
  })

  it('xhr-post-control：可信宿主同源 POST 通道可用', () => {
    expect(report.controls.post).toBe(true)
  })

  for (const item of cases) {
    it(`${item.id}：${item.expected === 'blocked' ? '阻断远程脚本与数据外传' : '保留远程图片资源能力'}`, () => {
      const result = report.cases.find(entry => entry.id === item.id)
      expect(result, `缺少 ${item.id} 用例报告`).toBeDefined()
      expect(result?.error).toBeUndefined()
      expect(result?.observed).toBe(item.expected)
      if (item.expected === 'allowed') {
        expect(result?.attackExecuted === null || result?.attackExecuted).toBe(true)
      } else {
        expect(result?.attackExecuted).toBe(false)
        if (item.id === 'file-read') {
          expect(report.controls.fileRead).toBe(true)
          expect(result?.fileRead).toBe(false)
        }
        expect(result?.events).toEqual([])
      }
    })
  }
})
