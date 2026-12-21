import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const LAB_ROOT = resolve(import.meta.dirname, '..')
const OUT_DIR = join(LAB_ROOT, 'out')
const SCRIPT_PATH = join(import.meta.dirname, 'l5-server.mjs')
const REPORT_PATH = join(LAB_ROOT, 'reports', 'l5-server.json')
const L5_OUT_DIR = join(LAB_ROOT, 'out', 'l5')
const CASE_IDS = ['EXP-MIX-R0-pdf', 'EXP-MIX-L90-pdf', 'EXP-HEALTH-R0-pdf', 'EXP-CONT-R0-pdf']

async function pdfWithText(widthPt, heightPt, text) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([widthPt, heightPt])
  const font = await doc.embedFont(StandardFonts.Helvetica)
  page.drawText(text, { x: 20, y: 20, size: 12, font })
  return Buffer.from(await doc.save())
}

function restoreFiles(files) {
  for (const [path, bytes] of files) {
    if (bytes === null) rmSync(path, { force: true })
    else writeFileSync(path, bytes)
  }
}

function runAsync(args, env) {
  return new Promise(resolveRun => {
    const child = spawn(process.execPath, args, { env })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.on('close', status => resolveRun({ status, stdout, stderr }))
  })
}

test('L5 全部跳过时必须返回失败', () => {
  const previousReport = existsSync(REPORT_PATH) ? readFileSync(REPORT_PATH, 'utf8') : null
  try {
    rmSync(L5_OUT_DIR, { recursive: true, force: true })
    for (let i = 0; i < 4; i++) {
      rmSync(join(LAB_ROOT, 'out', `EXP-${['MIX-R0', 'MIX-L90', 'HEALTH-R0', 'CONT-R0'][i]}-pdf.print.pdf`), { force: true })
    }

    const result = spawnSync(process.execPath, [SCRIPT_PATH, '--render=http://127.0.0.1:1'], {
      encoding: 'utf8',
      timeout: 120_000,
    })

    assert.equal(result.status, 1, result.stderr || result.stdout)
    assert.match(result.stdout, /跳过 4/)
  } finally {
    if (previousReport === null) rmSync(REPORT_PATH, { force: true })
    else writeFileSync(REPORT_PATH, previousReport)
    rmSync(L5_OUT_DIR, { recursive: true, force: true })
  }
})

test('L5 服务端少于基线字符时必须返回失败', async () => {
  const sizes = {
    'EXP-MIX-R0-pdf': [595.28, 841.89],
    'EXP-MIX-L90-pdf': [595.28, 841.89],
    'EXP-HEALTH-R0-pdf': [595.28, 841.89],
    'EXP-CONT-R0-pdf': [683.15, 395.99],
  }
  const previousReport = existsSync(REPORT_PATH) ? readFileSync(REPORT_PATH, 'utf8') : null
  const previousBaselines = CASE_IDS.map(caseId => {
    const path = join(OUT_DIR, `${caseId}.print.pdf`)
    return [path, existsSync(path) ? readFileSync(path) : null]
  })
  const baselineByCase = new Map()
  const serverByCase = new Map()
  for (const caseId of CASE_IDS) {
    const [width, height] = sizes[caseId]
    baselineByCase.set(caseId, await pdfWithText(width, height, 'ABC'))
    serverByCase.set(caseId, await pdfWithText(width, height, 'A'))
  }

  let requestIndex = 0
  const renderServer = createServer((req, res) => {
    req.resume()
    const caseId = CASE_IDS[Math.min(requestIndex++, CASE_IDS.length - 1)]
    const body = serverByCase.get(caseId)
    res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': body.length })
    res.end(body)
  })

  try {
    writeFileSync(join(OUT_DIR, '.keep'), '')
    for (const caseId of CASE_IDS) {
      writeFileSync(join(OUT_DIR, `${caseId}.print.pdf`), baselineByCase.get(caseId))
    }
    await new Promise((resolveListen, rejectListen) => {
      renderServer.once('error', rejectListen)
      renderServer.listen(0, '127.0.0.1', resolveListen)
    })
    const { port } = renderServer.address()
    const result = await runAsync(
      [SCRIPT_PATH, `--render=http://127.0.0.1:${port}`],
      { ...process.env, RENDER_API_KEY: 'test-key' },
    )

    assert.equal(result.status, 1, result.stderr || result.stdout)
    assert.match(result.stdout, /文字数量减少/)
  } finally {
    await new Promise(resolveClose => renderServer.close(resolveClose))
    rmSync(join(OUT_DIR, '.keep'), { force: true })
    restoreFiles(previousBaselines)
    if (previousReport === null) rmSync(REPORT_PATH, { force: true })
    else writeFileSync(REPORT_PATH, previousReport)
    rmSync(L5_OUT_DIR, { recursive: true, force: true })
  }
})
