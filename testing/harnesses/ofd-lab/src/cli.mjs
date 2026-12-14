import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { extname, resolve, join } from 'node:path'
import { chromium } from 'playwright'
import { build as esbuildBuild } from 'esbuild'
import { FONTS_DIR, REPO_ROOT, loadFullCorpus } from './corpus.mjs'
import { readAndAuditOfd } from './ofd-reader.mjs'
import { renderOfdPagesToPng } from './ofd-canvas-renderer.mjs'
import { readAndRenderPdf } from './pdf-reader.mjs'
import { diffGeometry, diffPixels, diffText } from './diff.mjs'

const LAB_ROOT = resolve(import.meta.dirname, '..')
const OUT_DIR = resolve(LAB_ROOT, 'out')
const REPORTS_DIR = resolve(LAB_ROOT, 'reports')

const MIME_MAP = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
}

function parseCliArgs(argv) {
  const opts = {
    approach: 'A_PRIME',
    readerOnly: false,
    corpusFilter: '',
    reportName: 'report-latest',
    dpi: 144,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--reader-only') opts.readerOnly = true
    else if (a === '--approach' && argv[i + 1]) opts.approach = argv[++i]
    else if (a === '--corpus' && argv[i + 1]) opts.corpusFilter = argv[++i]
    else if (a === '--report' && argv[i + 1]) opts.reportName = argv[++i]
    else if (a === '--dpi' && argv[i + 1]) opts.dpi = Number(argv[++i]) || 144
  }
  return opts
}

async function buildHarnessBundle() {
  const res = await esbuildBuild({
    stdin: {
      contents: `
        import { renderHtmlPages, browserCodeRenderer } from '@worm-print-platform/core/browser'
        import { exportToOfd, OfdFontValidationError } from '@worm-print-platform/plugin-export-ofd'
        import { exportToPdf } from '@worm-print-platform/plugin-export-pdf'
        window.__OFD_LAB__ = { renderHtmlPages, browserCodeRenderer, exportToOfd, OfdFontValidationError, exportToPdf }
      `,
      resolveDir: REPO_ROOT,
      loader: 'js',
    },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  return res.outputFiles[0].text
}

function startStaticServer(harnessBundleJs) {
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      const urlPath = (req.url ?? '/').split('?')[0]
      if (urlPath === '/lab-harness.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end('<!DOCTYPE html><html><head><meta charset="UTF-8"><script src="/lab-bundle.js"></script></head><body><div id="app"></div></body></html>')
        return
      }
      if (urlPath === '/lab-bundle.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' })
        res.end(harnessBundleJs)
        return
      }

      let filePath = ''
      if (urlPath.startsWith('/fonts/')) {
        filePath = resolve(FONTS_DIR, urlPath.slice('/fonts/'.length))
      } else {
        filePath = resolve(REPO_ROOT, urlPath.replace(/^\/+/, ''))
      }

      if (!filePath.startsWith(REPO_ROOT) || !existsSync(filePath)) {
        res.writeHead(404)
        res.end(`Not Found: ${urlPath}`)
        return
      }
      const ext = extname(filePath).toLowerCase()
      res.writeHead(200, {
        'Content-Type': MIME_MAP[ext] ?? 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
      })
      res.end(readFileSync(filePath))
    })

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      resolveServer({ server, baseUrl: `http://127.0.0.1:${addr.port}` })
    })
  })
}

async function runNegativeCases(page, baseUrl) {
  return page.evaluate(async (urlBase) => {
    const { exportToOfd, OfdFontValidationError } = window.__OFD_LAB__
    const results = []

    // 1. 未声明字体
    try {
      await exportToOfd({
        pages: [],
        template: {
          name: 'neg-undeclared',
          paperSize: 'A5',
          orientation: 'portrait',
          margins: { top: 5, right: 5, bottom: 5, left: 5 },
          fonts: [],
          header: { height: 0, elements: [] },
          footer: { height: 0, elements: [] },
          elements: [{ id: 'e1', type: 'text', options: { left: 0, top: 0, width: 50, height: 8, formatter: 'hello', fontFamily: 'UnknownFont' } }],
        },
        printData: {},
      }, { baseUrl: urlBase })
      results.push({ id: 'neg-undeclared-font', pass: false, detail: '未抛出错误' })
    } catch (err) {
      const ok = err instanceof OfdFontValidationError && err.issues.some(i => i.code === 'FONT_UNDECLARED')
      results.push({ id: 'neg-undeclared-font', pass: ok, detail: ok ? '正确阻断 FONT_UNDECLARED' : String(err) })
    }

    // 2. 在线字体加载失败
    try {
      await exportToOfd({
        pages: [],
        template: {
          name: 'neg-load-fail',
          paperSize: 'A5',
          orientation: 'portrait',
          margins: { top: 5, right: 5, bottom: 5, left: 5 },
          fonts: [{ family: 'BrokenFont', files: [{ url: '/fonts/not-exists.ttf', weight: 400 }] }],
          header: { height: 0, elements: [] },
          footer: { height: 0, elements: [] },
          elements: [{ id: 'e1', type: 'text', options: { left: 0, top: 0, width: 50, height: 8, formatter: 'hello', fontFamily: 'BrokenFont' } }],
        },
        printData: {},
      }, { baseUrl: urlBase })
      results.push({ id: 'neg-font-load-failed', pass: false, detail: '未抛出错误' })
    } catch (err) {
      const ok = err instanceof OfdFontValidationError && err.issues.some(i => i.code === 'FONT_LOAD_FAILED')
      results.push({ id: 'neg-font-load-failed', pass: ok, detail: ok ? '正确阻断 FONT_LOAD_FAILED' : String(err) })
    }

    // 3. 缺字告警 + strictGlyphs 阻断
    try {
      const tpl = {
        name: 'neg-glyph',
        paperSize: 'A5',
        orientation: 'portrait',
        margins: { top: 5, right: 5, bottom: 5, left: 5 },
        fonts: [{ family: 'ZCOOL KuaiLe', files: [{ url: '/fonts/ZCOOLKuaiLe-Regular.ttf', weight: 400 }] }],
        header: { height: 0, elements: [] },
        footer: { height: 0, elements: [] },
        elements: [{ id: 'e1', type: 'text', options: { left: 0, top: 0, width: 80, height: 8, formatter: '测试𠀀缺字', fontFamily: 'ZCOOL KuaiLe' } }],
      }
      const resWarn = await exportToOfd({ pages: [], template: tpl, printData: {} }, { baseUrl: urlBase })
      const hasWarn = resWarn.warnings.some(w => w.code === 'MISSING_GLYPH')
      let strictBlocked = false
      try {
        await exportToOfd({ pages: [], template: tpl, printData: {} }, { baseUrl: urlBase, strictGlyphs: true })
      } catch (err) {
        strictBlocked = err instanceof OfdFontValidationError && err.issues.some(i => i.code === 'FONT_GLYPH_MISSING')
      }
      results.push({
        id: 'neg-missing-glyph',
        pass: hasWarn && strictBlocked,
        detail: `MISSING_GLYPH告警=${hasWarn}, strictGlyphs阻断=${strictBlocked}`,
      })
    } catch (err) {
      results.push({ id: 'neg-missing-glyph', pass: false, detail: String(err) })
    }

    return results
  }, baseUrl)
}

async function generatePairInBrowser(page, item, baseUrl, approach) {
  return page.evaluate(async ({ corpusItem, urlBase, mode }) => {
    const { renderHtmlPages, browserCodeRenderer, exportToOfd, exportToPdf } = window.__OFD_LAB__

    let pages
    if (corpusItem.hostPages) {
      pages = corpusItem.hostPages
    } else {
      const rendered = await renderHtmlPages(
        corpusItem.template,
        corpusItem.printData,
        urlBase,
        browserCodeRenderer,
        { fontBaseUrl: urlBase },
      )
      pages = Array.from({ length: rendered.pageCount }, (_, idx) => {
        const paper = rendered.pagePaperMm?.[idx] ?? rendered.paperMm
        return { html: idx === 0 ? rendered.html : '', widthMm: paper.width, heightMm: paper.height }
      })
    }

    const t0 = performance.now()
    const ofdOpts = { baseUrl: urlBase, fontBaseUrl: urlBase, filename: corpusItem.id }
    if (mode === 'C') {
      ofdOpts.renderMode = 'bitmap'
      ofdOpts.renderPageToBitmap = async (p) => {
        // 使用简单高分白底占位位图（方案 C 在纯无第三方截屏库环境下由宿主提供逐页位图）
        const c = document.createElement('canvas')
        c.width = Math.max(1, Math.round(p.widthMm * (144 / 25.4)))
        c.height = Math.max(1, Math.round(p.heightMm * (144 / 25.4)))
        const ctx = c.getContext('2d')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, c.width, c.height)
        const b64 = c.toDataURL('image/png').replace(/^data:image\/png;base64,/, '')
        const bin = atob(b64)
        const u8 = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
        return { bytes: u8, format: 'png' }
      }
    }

    const ofdRes = await exportToOfd({ pages, template: corpusItem.template, printData: corpusItem.printData }, ofdOpts)
    const ofdMs = Math.round(performance.now() - t0)
    const ofdBuf = new Uint8Array(await ofdRes.blob.arrayBuffer())

    let pdfBuf = null
    let pdfMs = 0
    if (!corpusItem.hostPages) {
      const t1 = performance.now()
      const pdfRes = await exportToPdf(
        { pages, template: corpusItem.template, printData: corpusItem.printData },
        { baseUrl: urlBase, fontBaseUrl: urlBase, filename: corpusItem.id },
      )
      pdfMs = Math.round(performance.now() - t1)
      pdfBuf = new Uint8Array(await pdfRes.blob.arrayBuffer())
    }

    const toBase64 = (u8) => {
      let s = ''
      const chunk = 0x8000
      for (let i = 0; i < u8.length; i += chunk) {
        s += String.fromCharCode(...u8.subarray(i, i + chunk))
      }
      return btoa(s)
    }

    return {
      ofdBase64: toBase64(ofdBuf),
      ofdMs,
      ofdPageSizesMm: ofdRes.pageSizesMm,
      ofdWarnings: ofdRes.warnings,
      pdfBase64: pdfBuf ? toBase64(pdfBuf) : null,
      pdfMs,
    }
  }, { corpusItem: item, urlBase: baseUrl, mode: approach })
}

function buildMarkdownReport(summary) {
  const lines = [
    `# OFD 导出实验室评测报告（方案 ${summary.approach}）`,
    '',
    `- 生成时间：${summary.timestamp}`,
    `- 模式：${summary.readerOnly ? '仅结构体检（--reader-only）' : `完整三重比对（${summary.dpi} DPI）`}`,
    `- 语料总数：${summary.items.length}（真实模板 ${summary.items.filter(i => i.category === 'real').length} + 合成边界 ${summary.items.filter(i => i.category === 'synthetic').length}）`,
    `- 结构体检全通（A1~A9 错误 = 0）：**${summary.totals.structurePassCount} / ${summary.items.length}**（总错误数：${summary.totals.totalErrors}，其中 A6 路径语法错误：${summary.totals.a6Errors}，A2 DeltaX 错误：${summary.totals.a2Errors}）`,
    `- 负面用例通过：**${summary.negativeCases.filter(n => n.pass).length} / ${summary.negativeCases.length}**`,
    '',
    '## 1. 全量语料矩阵结果',
    '',
    '| 语料 | 页数 | A1~A9 错误 | 文本/描边/填充/图 | 缺失字 | 几何中位(mm) | 像素差异(%) | OFD体积(KB) | 耗时(ms) | 状态 |',
    '| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |',
  ]

  for (const r of summary.items) {
    const objStr = `${r.audit.stats.textCount}/${r.audit.stats.pathStrokeCount}/${r.audit.stats.pathFillCount}/${r.audit.stats.imageCount}`
    const miss = r.textDiff ? r.textDiff.missingInOfd : '-'
    const geom = r.geometryDiff ? r.geometryDiff.medianCenterDistMm : '-'
    const pix = r.pixelDiff ? `${r.pixelDiff.avgDiffPercent}%` : '-'
    const kb = (r.audit.fileSizeBytes / 1024).toFixed(1)
    const status = r.pass ? 'PASS' : 'FAIL'
    lines.push(`| ${r.title} (\`${r.id}\`) | ${r.audit.stats.pageCount} | ${r.audit.stats.errorCount} | ${objStr} | ${miss} | ${geom} | ${pix} | ${kb} | ${r.ofdMs} | ${status} |`)
  }

  lines.push('', '## 2. 负面验收用例', '')
  lines.push('| 用例 | 结果 | 详情 |', '| --- | --- | --- |')
  for (const n of summary.negativeCases) {
    lines.push(`| \`${n.id}\` | ${n.pass ? 'PASS' : 'FAIL'} | ${n.detail} |`)
  }

  const failedIssues = summary.items.flatMap(r => r.audit.issues.filter(i => i.severity === 'error').map(i => ({ corpus: r.id, ...i })))
  if (failedIssues.length > 0) {
    lines.push('', '## 3. 检出的严重异常明细（前 30 条）', '')
    for (const iss of failedIssues.slice(0, 30)) {
      lines.push(`- \`[${iss.corpus}][${iss.code}]\` ${iss.message}`)
    }
  }
  return lines.join('\n') + '\n'
}

async function launchBrowser() {
  for (const opts of [
    { headless: true },
    { headless: true, channel: 'chrome' },
    { headless: true, channel: 'msedge' },
  ]) {
    try {
      return await chromium.launch(opts)
    } catch {
      // 尝试下一个可用浏览器通道
    }
  }
  throw new Error('未找到可用 Chromium/Chrome/Edge 浏览器，请运行 npx playwright install chromium')
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2))
  mkdirSync(OUT_DIR, { recursive: true })
  mkdirSync(REPORTS_DIR, { recursive: true })
  const renderOutDir = join(OUT_DIR, 'render', opts.approach)
  mkdirSync(renderOutDir, { recursive: true })

  const harnessBundleJs = await buildHarnessBundle()
  const { server, baseUrl } = await startStaticServer(harnessBundleJs)
  const browser = await launchBrowser()
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  page.on('pageerror', err => console.error('[pageerror]', err.message))

  try {
    await page.goto(`${baseUrl}/lab-harness.html`, { waitUntil: 'domcontentloaded' })
    const corpusAll = loadFullCorpus()
    const corpus = opts.corpusFilter
      ? corpusAll.filter(c => c.id.includes(opts.corpusFilter))
      : corpusAll

    const results = []
    for (const item of corpus) {
      const gen = await generatePairInBrowser(page, item, baseUrl, opts.approach)
      const ofdBytes = Buffer.from(gen.ofdBase64, 'base64')
      const ofdOutPath = join(OUT_DIR, `${opts.approach}-${item.id}.ofd`)
      writeFileSync(ofdOutPath, ofdBytes)

      const audit = readAndAuditOfd(ofdBytes, { pageSizesMm: gen.ofdPageSizesMm })

      let textDiff = null
      let geometryDiff = null
      let pixelDiff = null

      if (!opts.readerOnly && gen.pdfBase64) {
        const pdfBytes = Buffer.from(gen.pdfBase64, 'base64')
        writeFileSync(join(OUT_DIR, `${opts.approach}-${item.id}.pdf`), pdfBytes)
        const ofdPngs = await renderOfdPagesToPng(page, audit, opts.dpi)
        const pdfPages = await readAndRenderPdf(page, pdfBytes, baseUrl, opts.dpi)

        const ofdAllText = audit.pages.flatMap(p => p.objects.filter(o => o.kind === 'text').map(o => o.text)).join('')
        const pdfAllText = pdfPages.map(p => p.text).join('')
        textDiff = diffText(ofdAllText, pdfAllText)

        const ofdLines = audit.pages.flatMap(p =>
          p.objects
            .filter(o => o.kind === 'text')
            .map(o => ({ text: o.text, cxMm: o.boundary[0] + o.boundary[2] / 2, cyMm: o.boundary[1] + o.boundary[3] / 2 })),
        )
        const pdfLines = pdfPages.flatMap(p => p.lines)
        geometryDiff = diffGeometry(ofdLines, pdfLines)

        const pageDiffs = []
        const nPages = Math.min(ofdPngs.length, pdfPages.length)
        for (let p = 0; p < nPages; p++) {
          const pd = diffPixels(ofdPngs[p], pdfPages[p].pngBuffer)
          pageDiffs.push(pd.diffPercent)
          writeFileSync(join(renderOutDir, `${item.id}-page-${p + 1}.png`), pd.sideBySidePng)
        }
        const avg = pageDiffs.length > 0 ? pageDiffs.reduce((a, b) => a + b, 0) / pageDiffs.length : 0
        pixelDiff = { pageDiffs, avgDiffPercent: Number(avg.toFixed(3)) }
      }

      const pass =
        audit.ok &&
        (opts.approach === 'C' || !textDiff || textDiff.missingInOfd === 0)

      results.push({
        id: item.id,
        category: item.category,
        title: item.title,
        ofdMs: gen.ofdMs,
        pdfMs: gen.pdfMs,
        warningsCount: gen.ofdWarnings.length,
        audit: {
          ok: audit.ok,
          fileSizeBytes: audit.fileSizeBytes,
          stats: audit.stats,
          issues: audit.issues,
        },
        textDiff,
        geometryDiff,
        pixelDiff,
        pass,
      })
      console.log(`[ofd-lab][${opts.approach}] ${item.id}: ok=${audit.ok} err=${audit.stats.errorCount} miss=${textDiff?.missingInOfd ?? '-'} pix=${pixelDiff?.avgDiffPercent ?? '-'}% (${gen.ofdMs}ms)`)
    }

    const negativeCases = await runNegativeCases(page, baseUrl)
    const totals = {
      structurePassCount: results.filter(r => r.audit.ok).length,
      totalErrors: results.reduce((s, r) => s + r.audit.stats.errorCount, 0),
      a6Errors: results.reduce((s, r) => s + r.audit.issues.filter(i => i.code === 'A6' && i.severity === 'error').length, 0),
      a2Errors: results.reduce((s, r) => s + r.audit.issues.filter(i => i.code === 'A2' && i.severity === 'error').length, 0),
      allPass: results.every(r => r.pass) && negativeCases.every(n => n.pass),
    }

    const summary = {
      approach: opts.approach,
      timestamp: new Date().toISOString(),
      readerOnly: opts.readerOnly,
      dpi: opts.dpi,
      totals,
      items: results,
      negativeCases,
    }

    const jsonPath = join(REPORTS_DIR, `${opts.reportName}.json`)
    const mdPath = join(REPORTS_DIR, `${opts.reportName}.md`)
    writeFileSync(jsonPath, JSON.stringify(summary, null, 2), 'utf8')
    writeFileSync(mdPath, buildMarkdownReport(summary), 'utf8')
    console.log(`\n[ofd-lab] 报告已写入：\n  - ${mdPath}\n  - ${jsonPath}`)
    console.log(`[ofd-lab] 汇总：结构通过 ${totals.structurePassCount}/${results.length}，严重错误 ${totals.totalErrors}，负面用例 ${negativeCases.filter(n => n.pass).length}/${negativeCases.length}`)
  } finally {
    await browser.close()
    server.close()
  }
}

main().catch(err => {
  console.error('[ofd-lab] 运行失败：', err)
  process.exit(1)
})
