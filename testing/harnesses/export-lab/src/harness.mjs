/**
 * 浏览器内 harness：esbuild IIFE bundle（core/browser + 两导出插件）与导出执行入口。
 * 与 testing/harnesses/ofd-lab/src/cli.mjs 的 harness 同构，只保留 direct-export 轨所需能力。
 */
import { build as esbuildBuild } from 'esbuild'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

export const HARNESS_HTML =
  '<!DOCTYPE html><html><head><meta charset="UTF-8"><script src="/lab-bundle.js"></script></head><body></body></html>'

export async function buildHarnessBundle() {
  const res = await esbuildBuild({
    stdin: {
      contents: `
        import { renderHtmlPages, browserCodeRenderer } from '@worm-print-platform/core/browser'
        import { exportToPdf } from '@worm-print-platform/plugin-export-pdf'
        import { exportToOfd } from '@worm-print-platform/plugin-export-ofd'
        window.__EXPORT_LAB__ = { renderHtmlPages, browserCodeRenderer, exportToPdf, exportToOfd }
      `,
      resolveDir: resolve(import.meta.dirname, '../../../..'),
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

export async function launchBrowser() {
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
  throw new Error('未找到可用 Chromium/Chrome/Edge，请运行 npx playwright install chromium')
}

/**
 * 浏览器内跑「渲染 + 插件直接导出」。
 * @returns {{ html: string, pageCount: number, pagePaperMm: Array, artifactBase64: string,
 *            selfReportedSizesMm: Array, warnings: Array, exportError: string|null, elapsedMs: number }}
 */
export async function runDirectExport(page, { template, printData, baseUrl, format, caseId, exportOptions = null }) {
  return page.evaluate(async ({ template: tpl, printData: data, baseUrl: urlBase, format: fmt, caseId: id, extraOptions }) => {
    const { renderHtmlPages, browserCodeRenderer, exportToPdf, exportToOfd } = window.__EXPORT_LAB__
    const t0 = performance.now()
    const rendered = await renderHtmlPages(tpl, data, urlBase, browserCodeRenderer, { fontBaseUrl: urlBase })
    const pages = Array.from({ length: rendered.pageCount }, (_, idx) => {
      const paper = rendered.pagePaperMm?.[idx] ?? rendered.paperMm
      return { html: idx === 0 ? rendered.html : '', widthMm: paper.width, heightMm: paper.height }
    })
    const input = { pages, template: tpl, printData: data }
    const opts = { baseUrl: urlBase, fontBaseUrl: urlBase, filename: id, ...(extraOptions ?? {}) }
    let blob = null
    let selfReportedSizesMm = null
    let warnings = []
    let exportError = null
    try {
      const res = fmt === 'ofd' ? await exportToOfd(input, opts) : await exportToPdf(input, opts)
      selfReportedSizesMm = res.pageSizesMm ?? null
      warnings = res.warnings ?? []
      blob = res.blob
    } catch (err) {
      exportError = String(err && err.message ? err.message : err)
    }
    let artifactBase64 = ''
    if (blob) {
      const u8 = new Uint8Array(await blob.arrayBuffer())
      let s = ''
      const chunk = 0x8000
      for (let i = 0; i < u8.length; i += chunk) s += String.fromCharCode(...u8.subarray(i, i + chunk))
      artifactBase64 = btoa(s)
    }
    return {
      html: rendered.html,
      pageCount: rendered.pageCount,
      pagePaperMm: (rendered.pagePaperMm ?? []).map(p => ({ width: p.width, height: p.height })),
      artifactBase64,
      selfReportedSizesMm,
      warnings: warnings.map(w => ({ code: w.code, detail: String(w.detail ?? w.message ?? '') })),
      exportError,
      elapsedMs: Math.round(performance.now() - t0),
    }
  }, { template: template, printData, baseUrl, format, caseId, extraOptions: exportOptions })
}
