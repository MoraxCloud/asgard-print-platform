// PDF 导出旋转回归（AGENTS.md 验收清单第 5 条 / worm-print-acceptance references/export.md）
// 固定两样例 × 方向×旋转矩阵 × 双路径（直接导出 vs 浏览器打印引擎），逐页比对产物。
// 用法：node docs/superpowers/verification/2026-12-13-export-rotation-regression/run.mjs
// 前置：Vue3 demo 在 http://localhost:9331 运行；仓库根已安装 Playwright/Chromium、pdf-lib、pdfjs-dist。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from '/Users/worm/worm-print-platform/node_modules/playwright/index.mjs'
import { PDFDocument, PDFName } from '/Users/worm/worm-print-platform/node_modules/pdf-lib/cjs/index.js'
import * as pdfjs from '/Users/worm/worm-print-platform/node_modules/pdfjs-dist/legacy/build/pdf.mjs'

const ROOT = '/Users/worm/worm-print-platform'
const OUT = path.join(ROOT, 'docs/superpowers/verification/2026-12-13-export-rotation-regression')
const ARTIFACTS = process.env.EXPORT_ACCEPT_ARTIFACTS || path.join(os.tmpdir(), 'worm-print-export-rotation')
const BASE_URL = process.env.DEMO_BASE_URL || 'http://localhost:9331'
const WORKER = path.join(ROOT, 'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs')
if (fs.existsSync(WORKER)) pdfjs.GlobalWorkerOptions.workerSrc = WORKER

fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(ARTIFACTS, { recursive: true })

const log = (...args) => console.log('[export-rot]', ...args)

/** 文字矩阵方向分类：横排 / 顺时针 90 / 180 / 逆时针 90 */
function transformClass([a, b, c, d]) {
  if (Math.abs(b) < 0.01 && Math.abs(c) < 0.01) return a >= 0 ? 'h' : 'r180'
  if (b < 0 && c > 0) return 'r90'
  if (b > 0 && c < 0) return 'r270'
  return 'other'
}

const dominant = counts => Object.entries(counts).sort((x, y) => y[1] - x[1])[0]?.[0] ?? 'none'

async function analyzePdf(file) {
  const bytes = fs.readFileSync(file)
  const doc = await PDFDocument.load(bytes)
  const pages = doc.getPages().map((pg, i) => {
    const s = pg.getSize()
    const rot = pg.node.get(PDFName.of('Rotate'))
    return {
      index: i + 1,
      widthMm: +((s.width * 25.4) / 72).toFixed(1),
      heightMm: +((s.height * 25.4) / 72).toFixed(1),
      rotateNode: rot ? String(rot) : '(none)',
    }
  })
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, isEvalSupported: false })
  const pdf = await task.promise
  const texts = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const pg = await pdf.getPage(i)
    const tc = await pg.getTextContent()
    const items = tc.items.filter(x => typeof x.str === 'string' && x.str.trim())
    const classes = {}
    for (const item of items) {
      const cls = transformClass(item.transform ?? [0, 0, 0, 0])
      classes[cls] = (classes[cls] ?? 0) + 1
    }
    const fullText = items.map(x => x.str).join('')
    texts.push({
      page: i,
      chars: items.reduce((sum, x) => sum + x.str.length, 0),
      items: items.length,
      dominantTransform: dominant(classes),
      transformClasses: classes,
      sample: fullText.slice(0, 120),
      fullText,
    })
  }
  await task.destroy()
  return { file: path.basename(file), byteSize: bytes.length, header: bytes.slice(0, 8).toString('latin1'), pages, texts }
}

/** 逐页比对直接导出产物与浏览器打印产物，返回问题列表 */
function compare(direct, browserPrint) {
  const problems = []
  if (!direct) return ['直接导出无产物']
  if (!browserPrint) return ['浏览器打印对照无产物']
  if (direct.pages.length !== browserPrint.pages.length) {
    problems.push(`页数不一致：导出 ${direct.pages.length} / 浏览器打印 ${browserPrint.pages.length}`)
  }
  for (let i = 0; i < Math.min(direct.pages.length, browserPrint.pages.length); i++) {
    const d = direct.pages[i]
    const b = browserPrint.pages[i]
    if (Math.abs(d.widthMm - b.widthMm) > 0.5 || Math.abs(d.heightMm - b.heightMm) > 0.5) {
      problems.push(`第 ${i + 1} 页尺寸不一致：导出 ${d.widthMm}×${d.heightMm} / 打印 ${b.widthMm}×${b.heightMm}`)
    }
    const dt = direct.texts[i]
    const bt = browserPrint.texts[i]
    if (!dt || !bt) continue
    if (bt.items > 0 && dt.items === 0) problems.push(`第 ${i + 1} 页导出无文字，打印有 ${bt.items} 条`)
    // 不退化到逐字：旋转页整句成行时条数远小于字符数
    if (dt.chars > 20 && dt.items > dt.chars * 0.5) {
      problems.push(`第 ${i + 1} 页文字退化为逐字级：${dt.items} 条 / ${dt.chars} 字`)
    }
    if (bt.items > 0 && dt.items > bt.items * 2) {
      // 只罚"比浏览器打印更碎"：探测端按整行成句，条数少于打印对照是正常且更好的结果
      problems.push(`第 ${i + 1} 页文字条数异常膨胀：导出 ${dt.items} vs 打印 ${bt.items}`)
    }
    if (dt.dominantTransform !== bt.dominantTransform) {
      problems.push(`第 ${i + 1} 页文字方向不一致：导出 ${dt.dominantTransform} / 打印 ${bt.dominantTransform}`)
    }
    const pageNo = s => s.match(/第\s*\d+\s*页\s*\/\s*共\s*\d+\s*页/g) ?? []
    const dm = pageNo(dt.fullText).join(',')
    const bm = pageNo(bt.fullText).join(',')
    if (bm && dm !== bm) problems.push(`第 ${i + 1} 页页脚不一致：导出「${dm}」/ 打印「${bm}」`)
  }
  return problems
}

const browser = await chromium.launch({ headless: true })

/** 读一次示例，拿到页名与逐页方向 */
async function readSamplePages(sampleId) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(`${BASE_URL}/${sampleId}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction(() => {
    const e = document.querySelector('print-designer')
    try { return e && JSON.parse(e.getTemplateJson()).pages?.length > 0 } catch { return false }
  }, null, { timeout: 60000 })
  const pages = await page.evaluate(() => {
    const t = JSON.parse(document.querySelector('print-designer').getTemplateJson())
    return t.pages.map((p, index) => ({ index, name: p.name, orientation: p.orientation }))
  })
  await ctx.close()
  return pages
}

async function runCase(sample, cfg) {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1920, height: 900 } })
  const page = await ctx.newPage()
  const rec = {
    sample: sample.id,
    name: cfg.name,
    caption: cfg.caption,
    targetPage: cfg.page?.name ?? null,
    angle: cfg.angle ?? 0,
    consoleErrors: [],
    pageErrors: [],
    dialogs: [],
    templateAfter: null,
    download: null,
    error: null,
  }
  page.on('console', m => {
    if (m.type() === 'error' && !/WebSocket connection/.test(m.text())) rec.consoleErrors.push(m.text().slice(0, 300))
  })
  page.on('pageerror', e => rec.pageErrors.push(e.message))
  page.on('dialog', async d => {
    rec.dialogs.push({ type: d.type(), message: d.message() })
    await d.dismiss()
  })

  await page.addInitScript(() => {
    const orig = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc')
    Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', {
      configurable: true,
      get() { return orig?.get?.call(this) },
      set(v) {
        if (String(v).includes('print-page')) window.__capturedPrintHtml = String(v)
        return orig?.set?.call(this, v)
      },
    })
  })

  try {
    await page.goto(`${BASE_URL}/${sample.id}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(expected => {
      const e = document.querySelector('print-designer')
      try { return e && JSON.parse(e.getTemplateJson()).pages?.length === expected } catch { return false }
    }, sample.pageCount, { timeout: 60000 })

    const designer = page.locator('print-designer')
    if (cfg.page && cfg.angle) {
      await designer.locator('button.page-tab', { hasText: cfg.page.name }).click()
      await page.waitForTimeout(400)
      const radio = designer.locator(`input[name="rot"][value="${cfg.angle}"]`)
      try { await radio.check({ timeout: 5000 }) } catch { await radio.evaluate(el => el.click()) }
      await page.waitForTimeout(600)
    }

    rec.templateAfter = await page.evaluate(() => {
      const t = JSON.parse(document.querySelector('print-designer').getTemplateJson())
      return t.pages.map(p => ({ name: p.name, orientation: p.orientation, outputRotation: p.outputRotation ?? 0 }))
    })
    log(cfg.name, 'template:', JSON.stringify(rec.templateAfter))

    let settle
    const downloadPromise = new Promise(resolve => { settle = resolve })
    page.once('download', async d => {
      const file = path.join(ARTIFACTS, `${cfg.name}.pdf`)
      try {
        await d.saveAs(file)
        rec.download = { file, suggested: d.suggestedFilename(), size: fs.statSync(file).size, failure: await d.failure() }
        settle(true)
      } catch (e) {
        rec.error = 'saveAs: ' + String(e)
        settle(false)
      }
    })
    await page.getByRole('button', { name: '导出 PDF' }).click({ timeout: 20000 })
    await Promise.race([downloadPromise, new Promise(r => setTimeout(() => r('timeout'), 45000))])
    await page.waitForTimeout(800)

    if (rec.download && fs.existsSync(rec.download.file)) {
      rec.analysis = await analyzePdf(rec.download.file)
      log(cfg.name, 'pdf:', rec.analysis.byteSize, 'bytes', rec.analysis.pages.map(p => `${p.widthMm}x${p.heightMm}`).join('/'))
    } else {
      log(cfg.name, 'NO DOWNLOAD', rec.dialogs, rec.error)
    }

    const capturedHtml = await page.evaluate(() => window.__capturedPrintHtml || null)
    if (capturedHtml) {
      const printHtmlFile = path.join(ARTIFACTS, `${cfg.name}-print.html`)
      fs.writeFileSync(printHtmlFile, capturedHtml)
      rec.printHtml = path.basename(printHtmlFile)
      rec.rotorInHtml = /print-page-rotor-\d+/.test(capturedHtml)
      const bpPage = await ctx.newPage()
      await bpPage.setContent(capturedHtml, { waitUntil: 'load' })
      await bpPage.emulateMedia({ media: 'print' })
      const bpFile = path.join(ARTIFACTS, `${cfg.name}-browser-print.pdf`)
      await bpPage.pdf({ path: bpFile, printBackground: true, preferCSSPageSize: true })
      rec.browserPrint = await analyzePdf(bpFile)
      await bpPage.close()
      log(cfg.name, 'browser-print:', rec.browserPrint.byteSize, 'bytes', rec.browserPrint.pages.map(p => `${p.widthMm}x${p.heightMm}`).join('/'))
    }

    rec.problems = compare(rec.analysis, rec.browserPrint)
    if (rec.consoleErrors.length) rec.problems.push('console error: ' + rec.consoleErrors.join(' | '))
    if (rec.pageErrors.length) rec.problems.push('pageerror: ' + rec.pageErrors.join(' | '))
    if (rec.dialogs.length) rec.problems.push('dialog: ' + JSON.stringify(rec.dialogs))
    if (rec.download?.failure) rec.problems.push('下载 failure: ' + JSON.stringify(rec.download.failure))
  } catch (e) {
    rec.error = e?.stack || String(e)
    rec.problems = ['执行失败：' + rec.error.slice(0, 400)]
    log(cfg.name, 'ERROR', rec.error.slice(0, 400))
  } finally {
    await ctx.close()
  }
  return rec
}

const samples = [
  {
    id: 'multipage-mixed-orientation',
    label: '纵横混排（销售订单确认单）',
    cases: pages => {
      const landscape = pages.find(p => p.orientation === 'landscape')
      const portrait = pages.find(p => p.orientation === 'portrait')
      const list = [{ name: 'mixed-baseline', caption: '基线 outputRotation=0' }]
      for (const angle of [90, 180, 270]) {
        if (landscape) list.push({ name: `mixed-L${angle}`, page: landscape, angle, caption: `横向页「${landscape.name}」${angle}°` })
      }
      for (const angle of [90, 270]) {
        if (portrait) list.push({ name: `mixed-P${angle}`, page: portrait, angle, caption: `纵向页「${portrait.name}」${angle}°` })
      }
      return list
    },
  },
  {
    id: 'health-report',
    label: '健康体检报告',
    cases: pages => {
      const landscape = pages.find(p => p.orientation === 'landscape')
      const portrait = pages.find(p => p.orientation === 'portrait')
      const list = [{ name: 'health-baseline', caption: '基线 outputRotation=0' }]
      for (const angle of [90, 180, 270]) {
        if (landscape) list.push({ name: `health-L${angle}`, page: landscape, angle, caption: `横向页「${landscape.name}」${angle}°` })
      }
      for (const angle of [90, 270]) {
        if (portrait) list.push({ name: `health-P${angle}`, page: portrait, angle, caption: `纵向页「${portrait.name}」${angle}°` })
      }
      return list
    },
  },
]

const result = { startedAt: new Date().toISOString(), baseUrl: BASE_URL, artifacts: ARTIFACTS, samples: [] }
for (const sample of samples) {
  log('sample', sample.id)
  const pages = await readSamplePages(sample.id)
  log('pages', JSON.stringify(pages))
  const entry = { ...sample, cases: sample.cases(pages) }
  delete entry.cases
  entry.pages = pages
  entry.results = []
  for (const cfg of sample.cases(pages)) {
    log('case', cfg.name)
    entry.results.push(await runCase({ ...sample, pageCount: pages.length }, cfg))
  }
  result.samples.push(entry)
}
result.finishedAt = new Date().toISOString()
result.failed = result.samples.flatMap(s => s.results.filter(r => (r.problems ?? []).length > 0).map(r => r.name))
fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(result, null, 2))

const lines = [
  '# PDF 导出旋转回归结果',
  '',
  `- 时间：${result.startedAt} → ${result.finishedAt}`,
  `- 环境：${BASE_URL}；无头 Chromium（Playwright）`,
  `- 产物目录（不入库）：${ARTIFACTS}`,
  `- 结论：${result.failed.length ? `FAIL（${result.failed.join('、')}）` : 'PASS（全部用例通过）'}`,
  '',
]
for (const sample of result.samples) {
  lines.push(`## ${sample.label}（\`${sample.id}\`）`, '')
  lines.push('| 用例 | 说明 | 页数/尺寸（导出） | 页数/尺寸（浏览器打印） | 结论 |')
  lines.push('| --- | --- | --- | --- | --- |')
  for (const r of sample.results) {
    const fmt = a => a ? a.pages.map(p => `${p.widthMm}×${p.heightMm}`).join(' / ') : '—'
    lines.push(`| ${r.name} | ${r.caption} | ${fmt(r.analysis)} | ${fmt(r.browserPrint)} | ${(r.problems ?? []).length ? 'FAIL：' + r.problems.join('；') : 'PASS'} |`)
  }
  lines.push('')
}
lines.push('未覆盖：服务端 PDF、客户端静默打印（本机链路离线）；OFD 导出（本次改动只涉及 export-pdf）。')
fs.writeFileSync(path.join(OUT, 'SUMMARY.md'), lines.join('\n') + '\n')
log('failed:', result.failed.length ? result.failed.join(',') : 'none')
await browser.close()
process.exitCode = result.failed.length ? 1 : 0
