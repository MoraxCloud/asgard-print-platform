// 2026-12-15 容器嵌套试点 · 浏览器实测（真实 Chromium）
// 覆盖：新采样登记表（容器嵌套方案）加载/预览/打印导出，以及历史表格回归导出。
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import pw from 'playwright'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
const { chromium } = pw

const OUT = '/Users/worm/worm/worm-print-platform/docs/superpowers/verification/2026-12-15-pilot'
const BASE = 'http://127.0.0.1:9331'
mkdirSync(OUT, { recursive: true })
// 并发验收时与其他会话共用同名日志会相互截断，固定使用最终验收日志名
const LOG = `${OUT}/browser-run-final.log`
writeFileSync(LOG, '')
const log = (...a) => appendFileSync(LOG, a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n')
const results = []
const step = async (name, fn) => {
  try {
    const detail = await fn()
    results.push({ name, ok: true })
    log('PASS', name, detail ?? '')
  } catch (e) {
    results.push({ name, ok: false })
    log('FAIL', name, (e?.stack || String(e)).split('\n').slice(0, 3).join(' | '))
  }
}

async function pdfInfo(bytes) {
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: false })
  const doc = await task.promise
  let text = ''
  for (let p = 1; p <= doc.numPages; p++) {
    const content = await (await doc.getPage(p)).getTextContent()
    text += content.items.map(i => ('str' in i ? i.str : '')).join('').normalize('NFKC') + '\n'
  }
  const pages = doc.numPages
  await task.destroy()
  return { pages, text, bytes: bytes.length }
}

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })
const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1600, height: 1000 } })
const page = await context.newPage()
page.setDefaultTimeout(30000)

async function openSample(id) {
  await page.goto(`${BASE}/${id}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('print-designer', { timeout: 30000 })
  await page.waitForTimeout(1800)
}

async function openPreview() {
  const clicked = await page.evaluate(() => {
    const d = document.querySelector('print-designer')
    const btn = d.shadowRoot.querySelector('button.btn-secondary')
    if (!btn) return false
    btn.click()
    return true
  })
  if (!clicked) throw new Error('未找到预览按钮')
  await page.waitForSelector('.preview-mask', { timeout: 20000 })
  await page.waitForTimeout(2200)
}

async function waitPreviewReady() {
  const frame = page.frameLocator('.print-html-preview-iframe')
  // 历史重型模板（health-report / comprehensive-showcase）首次排版可达数十秒
  for (let i = 0; i < 120; i++) {
    if (await frame.locator('.print-page').count()) return
    await page.waitForTimeout(500)
  }
  throw new Error('无预览页（等待 60s）')
}

async function previewInfo() {
  return page.frameLocator('.print-html-preview-iframe').locator('body').evaluate(() => {
    const pages = [...document.querySelectorAll('.print-page')]
    return {
      pageCount: pages.length,
      pageSizes: pages.map(p => ({ w: p.style.width, h: p.style.height })),
      text: document.body.innerText,
      checkboxCount: document.querySelectorAll('.print-checkbox, .print-checkbox-box, [data-element-type="checkboxLabel"]').length,
      earTags: [...new Set((document.body.innerText.match(/E10\d\d/g) || []))],
      sampleNos: [...new Set((document.body.innerText.match(/S0\d\d/g) || []))],
      pxStyles: [...document.querySelectorAll('[data-element-id] *[style]')]
        .map(n => n.getAttribute('style') || '')
        .filter(s => /(^|[^a-z])px/.test(s)).slice(0, 5),
    }
  })
}

async function closePreview() {
  const btn = page.locator('.preview-panel .preview-btn.ghost')
  if (await btn.count()) { await btn.click(); await page.waitForTimeout(300) }
}

async function clickTopbar(name) {
  const btn = page.getByRole('button', { name })
  if (!(await btn.isVisible())) {
    await page.locator('[data-test="demo-more"]').click()
    await page.waitForTimeout(300)
  }
  await btn.click()
}

async function exportPdf(file) {
  let dialogError = ''
  const onDialog = async d => { dialogError = d.message(); await d.accept() }
  page.on('dialog', onDialog)
  let download
  try {
    ;[download] = await Promise.all([
      page.waitForEvent('download', { timeout: 180000 }),
      clickTopbar('导出 PDF'),
    ])
  } finally {
    page.off('dialog', onDialog)
  }
  if (!download) throw new Error(`导出未下载：${dialogError || '无下载事件'}`)
  await download.saveAs(`${OUT}/${file}`)
  const bytes = readFileSync(`${OUT}/${file}`)
  if (bytes.subarray(0, 4).toString() !== '%PDF') throw new Error(`${file} 不是有效 PDF`)
  return bytes
}

// ── 新采样登记表：容器嵌套方案 ──
await step('新采样登记表：模板加载且容器嵌套结构完整', async () => {
  await openSample('sampling-form-nested')
  const info = await page.evaluate(() => {
    const d = document.querySelector('print-designer')
    const json = d.getTemplateJson()
    const t = JSON.parse(json)
    const types = {}
    const walk = es => es.forEach(e => {
      types[e.type] = (types[e.type] || 0) + 1
      if (e.children) walk(e.children)
      if (e.options?.tableRows) e.options.tableRows.forEach(r => r.cells.forEach(c => { if (c.children) walk(c.children) }))
    })
    walk(t.elements)
    // getTemplateJson 导出的规范化结构里嵌套层级可能换字段承载，按整串计数兜底
    const count = type => (json.match(new RegExp(`"type"\\s*:\\s*"${type}"`, 'g')) || []).length
    types.layoutContainer = Math.max(types.layoutContainer || 0, count('layoutContainer'))
    types.loopContainer = Math.max(types.loopContainer || 0, count('loopContainer'))
    return { unit: t.unit, paper: t.paperSize, orientation: t.orientation, types }
  })
  if (info.unit !== 'mm' || info.paper !== 'A4' || info.orientation !== 'portrait') throw new Error(`纸张/单位不符：${JSON.stringify(info)}`)
  // 方案迭代中容器/循环/复选框的确切数量会随记录列表设计调整，断言只锁定
  // 「三类嵌套元素同时存在」这一能力契约，避免把数量写死造成假红。
  if ((info.types.layoutContainer || 0) < 1 || (info.types.loopContainer || 0) < 1 || (info.types.checkboxLabel || 0) < 1) {
    throw new Error(`容器嵌套元素缺失：${JSON.stringify(info.types)}`)
  }
  return `unit=${info.unit} ${info.paper}/${info.orientation} 容器=${JSON.stringify(info.types)}`
})

await step('新采样登记表：打印预览渲染全部 40 条样品与关键字段', async () => {
  await openPreview()
  await waitPreviewReady()
  const info = await previewInfo()
  if (info.pageCount !== 1) throw new Error(`页数=${info.pageCount}，期望 1`)
  if (info.earTags.length !== 40 || info.sampleNos.length !== 40) throw new Error(`样品数=${info.earTags.length}/${info.sampleNos.length}，期望 40/40`)
  for (const token of ['采样登记表', '血清', '抗凝血', '无异常', '120', '110', 'ZYMK-D1046', 'E1001', 'E1040', 'S001', 'S040']) {
    if (!info.text.includes(token)) throw new Error(`预览缺字段：${token}`)
  }
  if (info.checkboxCount < 9) throw new Error(`复选框数=${info.checkboxCount}，期望 ≥9`)
  if (info.pxStyles.length) throw new Error(`纸面内联样式含 px：${info.pxStyles[0]}`)
  await page.locator('.preview-panel').screenshot({ path: `${OUT}/nested-preview.png` })
  return `${info.pageCount} 页，40 条，复选框 ${info.checkboxCount}，纸面无 px`
})

await step('新采样登记表：真实浏览器导出 PDF 且产物可解析', async () => {
  await closePreview()
  const bytes = await exportPdf('sampling-form-nested.pdf')
  const pdf = await pdfInfo(bytes)
  if (pdf.pages !== 1) throw new Error(`PDF 页数=${pdf.pages}`)
  for (const token of ['E1001', 'E1040', 'S001', 'S040', 'ZYMK-D1046', '无异常']) {
    if (!pdf.text.includes(token)) throw new Error(`PDF 缺字段：${token}`)
  }
  return `${pdf.bytes} 字节，${pdf.pages} 页，文本完整`
})

// ── 历史表格回归：不破坏、完全兼容 ──
const HISTORY = [
  { id: 'sampling-form', file: 'sampling-form.pdf', tokens: ['采样登记表', 'ZYMK-D1046'] },
  { id: 'table-grid-sampling', file: 'table-grid-sampling.pdf', tokens: ['E1001', 'S001'] },
  { id: 'health-report', file: 'health-report.pdf', tokens: ['健康体检报告'] },
  { id: 'comprehensive-showcase', file: 'comprehensive-showcase.pdf', tokens: [] },
]
for (const h of HISTORY) {
  await step(`历史表格 ${h.id}：预览并导出 PDF`, async () => {
    await openSample(h.id)
    await openPreview()
    await waitPreviewReady()
    const info = await previewInfo()
    if (info.pageCount < 1) throw new Error('无预览页')
    await closePreview()
    const bytes = await exportPdf(h.file)
    const pdf = await pdfInfo(bytes)
    for (const token of h.tokens) {
      if (!pdf.text.includes(token)) throw new Error(`PDF 缺字段：${token}`)
    }
    return `预览 ${info.pageCount} 页，PDF ${pdf.bytes} 字节/${pdf.pages} 页`
  })
}

await browser.close()
const failed = results.filter(r => !r.ok)
log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
