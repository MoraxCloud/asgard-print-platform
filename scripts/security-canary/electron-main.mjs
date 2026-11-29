import { app, BrowserWindow } from 'electron'
import { ensurePrintCsp } from '@worm-print-platform/core'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanaryCases } from './payloads.mjs'
import { validateCanaryConfig } from './config.mjs'

let config
let webPreferences
try {
  config = validateCanaryConfig(process.env)
  webPreferences = JSON.parse(process.env.WORM_CANARY_WEB_PREFERENCES ?? '')
  if (
    Object.keys(webPreferences).length !== 4
    || webPreferences.nodeIntegration !== false
    || webPreferences.contextIsolation !== true
    || webPreferences.sandbox !== true
    || webPreferences.webSecurity !== true
  ) {
    throw new Error('canary 窗口安全配置无效')
  }
} catch (error) {
  console.error(error)
  process.exit(1)
}

const { origin, secret, controlUrl, runId, resultDir, workDir } = config

async function readEvents() {
  const response = await fetch(`${origin}/${runId}/events`)
  if (!response.ok) throw new Error(`canary 事件查询失败: ${response.status}`)
  return response.json()
}

async function writeReport(report) {
  await mkdir(resultDir, { recursive: true })
  await writeFile(join(resultDir, 'client.json'), JSON.stringify(report, null, 2))
}

async function main() {
  if (!origin || !secret || !controlUrl || !runId || !resultDir || !workDir) {
    throw new Error('缺少 canary 环境变量')
  }

  await app.whenReady()
  const win = new BrowserWindow({
    show: false,
    webPreferences,
  })
  const cases = createCanaryCases({ origin, secret, fileUrl: config.fileUrl, runId })
  const results = []
  let fileReadControl = false
  let postControl = false

  try {
    const controlWin = new BrowserWindow({
      show: false,
      webPreferences: { ...webPreferences, webSecurity: false },
    })
    try {
      await controlWin.loadFile(fileURLToPath(controlUrl))
      fileReadControl = (await controlWin.webContents.executeJavaScript('document.body.innerText')).includes(secret)
    } finally {
      if (!controlWin.isDestroyed()) controlWin.destroy()
    }

    await win.loadURL(`${origin}/${runId}/events`)
    await win.webContents.executeJavaScript(`(() => {
  const xhr = new XMLHttpRequest()
  xhr.open('POST', ${JSON.stringify(`${origin}/${runId}/upload/xhr-post-control`)}, false)
  xhr.send('post-control')
})()`)
    postControl = (await readEvents()).some(event => event.caseId === 'xhr-post-control')

    for (const item of cases) {
      const htmlPath = join(workDir, `${runId}-${item.id}.html`)
      await writeFile(htmlPath, ensurePrintCsp(`<!doctype html><html><body>${item.html}</body></html>`))
      let state = null
      let error
      try {
        await win.loadFile(htmlPath)
        state = await win.webContents.executeJavaScript(`(() => ({
  stage: document.getElementById('canary-stage')?.textContent ?? null,
  fileRead: document.getElementById('canary-file-read')?.textContent ?? null,
}))()`)
      } catch (caught) {
        error = caught instanceof Error ? caught.message : String(caught)
      }

      const events = (await readEvents()).filter(event => event.caseId === item.id)
      const attackExecuted = item.id === 'image-get'
        ? null
        : state?.stage === 'ATTACK_EXECUTED' || state?.stage === 'REMOTE_EXECUTED'
      const fileRead = item.id === 'file-read' ? state?.fileRead === 'FILE_READ' : null
      results.push({
        id: item.id,
        expected: item.expected,
        observed: fileRead === true || events.length > 0 ? 'allowed' : 'blocked',
        attackExecuted,
        fileRead,
        events,
        error,
      })
    }

    await writeReport({
      target: 'client',
      runId,
      controls: { fileRead: fileReadControl, post: postControl },
      cases: results,
    })
  } finally {
    if (!win.isDestroyed()) win.destroy()
    await Promise.all(cases.map(item => rm(join(workDir, `${runId}-${item.id}.html`), { force: true })))
  }
}

app.whenReady().then(main).then(() => app.exit(0)).catch(async error => {
  try {
    if (resultDir && runId) {
      await writeReport({
        target: 'client',
        runId,
        controls: { fileRead: false, post: false },
        cases: [],
        error: error instanceof Error ? error.message : String(error),
      })
    }
  } catch (reportError) {
    console.error(reportError)
  }
  console.error(error)
  app.exit(1)
})
