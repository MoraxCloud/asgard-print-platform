#!/usr/bin/env node
/**
 * export-lab：PDF/OFD 导出验收 harness（worm-print-acceptance 发布前全量门禁的执行入口）。
 * 固定两样例 × 旋转矩阵 × 双路径（插件直接导出 vs 浏览器打印引擎），逐页客观断言。
 * 判据规范：testing/plans/pdf-ofd-export.md
 * 用法：npm run export:lab -- [--corpus mix|health|cont|tile] [--rot R0,L90,...] [--format pdf,ofd]
 *       [--report <name>] [--a7-dpi <n>] [--keep-artifacts]
 * 退出码：0=全过 1=断言失败 2=环境/执行错误
 */
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { resolve } from 'node:path'
import { loadSample, templateWithRotation, SAMPLES } from './corpus.mjs'
import { buildCases, expectedPageSizesMm, tileSheetPlan, ROT_TIERS } from './matrix.mjs'
import { buildHarnessBundle, launchBrowser, runDirectExport, HARNESS_HTML } from './harness.mjs'
import { startLabServer } from './server.mjs'
import { analyzePdfBytes } from './analyze.mjs'
import { assertCase } from './assert.mjs'
import { buildJsonReport, buildMarkdownReport } from './report.mjs'
import { readAndAuditOfd } from '../../ofd-lab/src/ofd-reader.mjs'
import { readAndRenderPdf } from '../../ofd-lab/src/pdf-reader.mjs'
import { renderOfdPagesToPng } from '../../ofd-lab/src/ofd-canvas-renderer.mjs'
import { A7_DEFAULTS, comparePagePng } from './a7.mjs'

const LAB_ROOT = resolve(import.meta.dirname, '..')
const OUT_DIR = join(LAB_ROOT, 'out')
const REPORTS_DIR = join(LAB_ROOT, 'reports')
const log = (...a) => console.log('[export-lab]', ...a)

function parseCliArgs(argv) {
  const opts = { corpus: null, rot: null, format: null, report: null, keepArtifacts: false, a7Dpi: A7_DEFAULTS.dpi }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--corpus' && argv[i + 1]) opts.corpus = argv[++i].split(',')
    else if (a === '--rot' && argv[i + 1]) opts.rot = argv[++i].split(',')
    else if (a === '--format' && argv[i + 1]) opts.format = argv[++i].split(',')
    else if (a === '--report' && argv[i + 1]) opts.report = argv[++i]
    else if (a === '--a7-dpi' && argv[i + 1]) opts.a7Dpi = Number(argv[++i])
    else if (a === '--keep-artifacts') opts.keepArtifacts = true
  }
  for (const [flag, list, allowed] of [
    ['--corpus', opts.corpus, Object.keys(SAMPLES)],
    ['--rot', opts.rot, ROT_TIERS.map(t => t.tier)],
    ['--format', opts.format, ['pdf', 'ofd']],
  ]) {
    if (list) {
      const bad = list.filter(x => !allowed.includes(x))
      if (bad.length) {
        console.error(`[export-lab] ${flag} 取值非法：${bad.join(',')}（可用：${allowed.join(',')}）`)
        process.exit(2)
      }
    }
  }
  return opts
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2))
  mkdirSync(OUT_DIR, { recursive: true })
  mkdirSync(REPORTS_DIR, { recursive: true })

  const sampleIds = opts.corpus ?? Object.keys(SAMPLES)
  const cases = buildCases(sampleIds, opts.rot ?? undefined, opts.format ?? undefined)
  log(`矩阵：${sampleIds.join('+')} × ${opts.rot?.join(',') ?? '全档'} × ${opts.format?.join(',') ?? 'pdf,ofd'} = ${cases.length} 用例`)

  const bundleJs = await buildHarnessBundle()
  const { server, baseUrl, registerPrintPage } = await startLabServer({ bundleJs, harnessHtml: HARNESS_HTML })
  const browser = await launchBrowser()
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
  const page = await context.newPage()
  await page.goto(`${baseUrl}/lab.html`, { waitUntil: 'domcontentloaded' })

  const results = []
  const problems = []
  /** A7：同场景打印基线字节（OFD 用例复用对应 PDF 用例的 print.pdf）与栅格化缓存。 */
  const printBaselineBytes = new Map()
  const baselinePngCache = new Map()
  const uncovered = [
    '服务端 PDF（render 微服务）未纳入本 harness，属 L5 三端对照',
    '客户端静默打印未纳入本 harness，属 L5 三端对照',
    'OFD 文字旋转方向未做与浏览器打印的 transform 对照（OFD @Transform 语义不同，判据 A3/A4 不硬套）',
  ]

  try {
    for (const c of cases) {
      const sample = loadSample(c.sampleId)
      const rotPageIdx = c.rotKind ? sample.meta.rotPages[c.rotKind] : null
      const template = c.angle === 0 ? sample.template : templateWithRotation(sample.template, rotPageIdx, c.angle)
      const cropSizes = expectedPageSizesMm(sample.pages, rotPageIdx, c.angle)
      const tilePlan = c.layoutMode === 'a4-tile' ? tileSheetPlan(cropSizes, { gapMm: sample.meta.exportOptions?.tileGapMm ?? 4 }) : null
      const expectedSizes = tilePlan ? tilePlan.sheetSizes : cropSizes

      const pageErrors = []
      const consoleErrors = []
      const onPageError = err => pageErrors.push(String(err.message))
      const onConsole = msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()) }
      page.on('pageerror', onPageError)
      page.on('console', onConsole)

      log(`运行 ${c.caseId}（${c.note}）`)
      const run = await runDirectExport(page, {
        template, printData: sample.printData, baseUrl, format: c.format, caseId: c.caseId,
        exportOptions: sample.meta.exportOptions ?? null,
      })

      const entry = {
        caseId: c.caseId,
        sampleId: c.sampleId,
        tier: c.tier,
        format: c.format,
        gate: c.gate,
        note: c.note,
        layoutMode: c.layoutMode,
        checks: c.checks,
        rotPage: rotPageIdx === null ? null : { index: rotPageIdx, name: sample.pages[rotPageIdx].name, angle: c.angle },
        expectedSizes,
        tilePlan,
        elapsedMs: run.elapsedMs,
        warnings: run.warnings,
      }

      let direct = null
      let print = null
      let directBytes = null
      let printBytes = null
      const a7Problems = []
      if (c.format === 'pdf') {
        if (run.artifactBase64) {
          const bytes = Buffer.from(run.artifactBase64, 'base64')
          const file = join(OUT_DIR, `${c.caseId}.pdf`)
          writeFileSync(file, bytes)
          directBytes = bytes
          direct = await analyzePdfBytes(bytes, `${c.caseId}.pdf`)
        }
        // 浏览器打印轨：同一份 HTML 经 /__print/ 同源回吐
        registerPrintPage(`${c.caseId}.html`, run.html)
        const bpPage = await context.newPage()
        const bpErrors = []
        bpPage.on('pageerror', err => bpErrors.push(String(err.message)))
        try {
          await bpPage.goto(`${baseUrl}/__print/${c.caseId}.html`, { waitUntil: 'load', timeout: 60000 })
          await bpPage.emulateMedia({ media: 'print' })
          const bpBytes = await bpPage.pdf({ printBackground: true, preferCSSPageSize: true })
          writeFileSync(join(OUT_DIR, `${c.caseId}.print.pdf`), bpBytes)
          printBytes = bpBytes
          printBaselineBytes.set(`${c.sampleId}-${c.tier}`, bpBytes)
          print = await analyzePdfBytes(bpBytes, `${c.caseId}.print.pdf`)
          if (bpErrors.length) pageErrors.push(...bpErrors.map(e => `print轨: ${e}`))
        } catch (err) {
          problems.push({ caseId: c.caseId, assert: 'A2', message: `浏览器打印轨失败：${err.message}` })
        } finally {
          await bpPage.close()
        }
        entry.direct = direct ? { byteSize: direct.byteSize, header: direct.header, pages: direct.pages, texts: direct.texts.map(t => ({ page: t.page, chars: t.chars, items: t.items, dominantTransform: t.dominantTransform, footers: t.footers })) } : null
        entry.print = print ? { pages: print.pages, texts: print.texts.map(t => ({ page: t.page, items: t.items, dominantTransform: t.dominantTransform })) } : null
      } else {
        if (run.artifactBase64) {
          const bytes = Buffer.from(run.artifactBase64, 'base64')
          writeFileSync(join(OUT_DIR, `${c.caseId}.ofd`), bytes)
          const audit = readAndAuditOfd(bytes, { pageSizesMm: run.selfReportedSizesMm ?? [] })
          entry.ofdAuditOk = audit.ok
          entry.ofdTextObjects = audit.stats.textCount
          entry.ofdPages = audit.pages.map(p => ({ widthMm: p.widthMm, heightMm: p.heightMm }))
          entry.ofdIssues = audit.issues.filter(i => i.severity === 'error').slice(0, 5)
          direct = { audit }
        }
      }

      // A7 像素对照（附录判据，分阶段接入：只记报告，不计退出码）
      if (c.a7 === 'run') {
        const baselineKey = `${c.sampleId}-${c.tier}`
        const baselineBytes = c.format === 'pdf' ? printBytes : printBaselineBytes.get(baselineKey)
        if (!baselineBytes) {
          entry.a7 = { status: 'skipped', reason: '同场景打印基线未生成（OFD 用例需同时运行对应 PDF 用例）' }
          a7Problems.push({
            caseId: c.caseId,
            assert: 'A7',
            message: 'A7 缺少同场景打印基线；OFD 用例必须与对应 PDF 用例一起运行',
          })
        } else {
          const directPngs = c.format === 'pdf' && directBytes
            ? (await readAndRenderPdf(page, directBytes, baseUrl, opts.a7Dpi)).map(p => p.pngBuffer)
            : c.format === 'ofd' && direct?.audit
              ? await renderOfdPagesToPng(page, direct.audit, opts.a7Dpi)
              : []
          let baselinePngs = baselinePngCache.get(baselineKey)
          if (!baselinePngs) {
            baselinePngs = (await readAndRenderPdf(page, baselineBytes, baseUrl, opts.a7Dpi)).map(p => p.pngBuffer)
            baselinePngCache.set(baselineKey, baselinePngs)
          }
          const a7Pages = []
          let worst = 'clean'
          for (let p = 0; p < Math.min(directPngs.length, baselinePngs.length); p++) {
            const cmp = comparePagePng(baselinePngs[p], directPngs[p], { dpi: opts.a7Dpi })
            const { sideBySidePng, ...summary } = cmp
            a7Pages.push({ page: p + 1, ...summary })
            if (cmp.verdict === 'offsets' || (worst === 'clean' && cmp.verdict === 'unmatched')) worst = cmp.verdict
            if (cmp.verdict !== 'clean') {
              mkdirSync(join(OUT_DIR, 'a7'), { recursive: true })
              writeFileSync(join(OUT_DIR, 'a7', `${c.caseId}-page-${p + 1}.png`), sideBySidePng)
            }
          }
          entry.a7 = {
            status: 'appendix',
            dpi: opts.a7Dpi,
            noiseFloorMm2: A7_DEFAULTS.noiseFloorMm2,
            offsetLimitMm: A7_DEFAULTS.offsetLimitMm,
            verdict: worst,
            pages: a7Pages,
          }
          // 样例可选择性把 A7 的「丢失域面积」纳入门禁，用于锁定已知内容丢失回归。
          const missingLimit = sample.meta.a7MaxMissingMm2
          if (missingLimit !== undefined) {
            const missing = a7Pages.reduce((sum, p) => sum + (p.missingAreaMm2 ?? 0), 0)
            if (missing > missingLimit) {
              a7Problems.push({
                caseId: c.caseId,
                assert: 'A7',
                message: `A7 丢失域面积 ${missing.toFixed(2)}mm² 超过阈值 ${missingLimit}mm²（像素对照发现内容丢失）`,
              })
            }
          }
        }
      }

      const caseProblems = assertCase({
        caseId: c.caseId,
        format: c.format,
        rotPageIdx,
        angle: c.angle,
        expectedSizes,
        direct,
        print,
        ofdAudit: c.format === 'ofd' ? direct?.audit ?? null : null,
        directError: run.exportError,
        pageErrors,
        consoleErrors,
        layoutMode: c.layoutMode,
        checks: c.checks,
      })
      problems.push(...caseProblems, ...a7Problems)
      if (run.warnings.length) entry.warningNote = run.warnings.map(w => w.code).join(',')
      results.push(entry)
      page.off('pageerror', onPageError)
      page.off('console', onConsole)
      const allProblems = [...caseProblems, ...a7Problems]
      log(`  → ${allProblems.length ? `FAIL（${allProblems.map(p => p.assert).join(',')}）` : 'PASS'}（${run.elapsedMs}ms）`)
    }
  } finally {
    await browser.close()
    server.close()
  }

  const summary = {
    tool: 'export-lab',
    timestamp: new Date().toISOString(),
    args: { corpus: opts.corpus, rot: opts.rot, format: opts.format },
    spec: 'testing/plans/pdf-ofd-export.md',
    results,
    problems,
    uncovered,
  }
  const name = opts.report ?? `report-${new Date().toISOString().slice(0, 10)}`
  writeFileSync(join(REPORTS_DIR, `${name}.json`), buildJsonReport(summary))
  writeFileSync(join(REPORTS_DIR, `${name}.md`), buildMarkdownReport(summary))
  log(`报告：${join(REPORTS_DIR, `${name}.md`)}`)
  log(`汇总：通过 ${results.length - new Set(problems.map(p => p.caseId)).size}/${results.length}，异常 ${problems.length} 条`)

  if (!opts.keepArtifacts) {
    rmSync(OUT_DIR, { recursive: true, force: true })
  }
  process.exit(problems.length ? 1 : 0)
}

main().catch(err => {
  console.error('[export-lab] 执行失败：', err)
  process.exit(2)
})
