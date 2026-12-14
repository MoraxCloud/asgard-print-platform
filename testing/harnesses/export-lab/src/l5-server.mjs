#!/usr/bin/env node
/**
 * L5 服务端对照（附录）：render 微服务出纸 vs 浏览器打印基线。
 * 前提：先跑一次 export:lab --keep-artifacts 生成 out/<caseId>-pdf.print.pdf；render 服务已启动。
 * 用法：PORT=3017 npm run dev -w @worm-print-platform/render &
 *       node testing/harnesses/export-lab/src/l5-server.mjs [--render http://127.0.0.1:3017]
 * 客户端静默打印/实体出纸无法在本环境执行，见 REPORT。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { loadSample, templateWithRotation } from './corpus.mjs'
import { startLabServer } from './server.mjs'
import { analyzePdfBytes } from './analyze.mjs'

const LAB_ROOT = resolve(import.meta.dirname, '..')
const OUT_DIR = join(LAB_ROOT, 'out')
const L5_DIR = join(OUT_DIR, 'l5')
const REPORTS_DIR = join(LAB_ROOT, 'reports')
const RENDER_URL = process.argv.find(a => a.startsWith('--render='))?.slice('--render='.length)
  ?? process.env.RENDER_URL
  ?? 'http://127.0.0.1:3017'
const RENDER_KEY = process.env.RENDER_API_KEY ?? 'dev-render-key'
const TOL_MM = 0.5

const CASES = [
  { caseId: 'EXP-MIX-R0-pdf', sample: 'mix', angle: 0 },
  { caseId: 'EXP-MIX-L90-pdf', sample: 'mix', angle: 90, rotKind: 'L' },
  { caseId: 'EXP-HEALTH-R0-pdf', sample: 'health', angle: 0 },
  { caseId: 'EXP-CONT-R0-pdf', sample: 'cont', angle: 0 },
]

async function main() {
  mkdirSync(L5_DIR, { recursive: true })
  mkdirSync(REPORTS_DIR, { recursive: true })
  const { server, baseUrl } = await startLabServer({ bundleJs: '', harnessHtml: '' })
  const results = []
  try {
    for (const c of CASES) {
      const sample = loadSample(c.sample)
      const rotPageIdx = c.rotKind ? sample.meta.rotPages[c.rotKind] : null
      const template = c.angle === 0 ? sample.template : templateWithRotation(sample.template, rotPageIdx, c.angle)
      const baselinePath = join(OUT_DIR, `${c.caseId}.print.pdf`)
      let baseline
      try {
        baseline = await analyzePdfBytes(readFileSync(baselinePath), `${c.caseId}.print.pdf`)
      } catch {
        results.push({ caseId: c.caseId, status: 'skipped', reason: `缺少打印基线 ${baselinePath}（先跑 export:lab --keep-artifacts）` })
        continue
      }
      const res = await fetch(`${RENDER_URL}/render/pdf`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-render-key': RENDER_KEY },
        body: JSON.stringify({ templateJson: template, printData: sample.printData, baseUrl, fontBaseUrl: baseUrl }),
      })
      if (!res.ok) throw new Error(`render 服务返回 ${res.status}：${await res.text()}`)
      const bytes = Buffer.from(await res.arrayBuffer())
      writeFileSync(join(L5_DIR, `${c.caseId}.server.pdf`), bytes)
      const serverPdf = await analyzePdfBytes(bytes, `${c.caseId}.server.pdf`)

      const problems = []
      if (serverPdf.pages.length !== baseline.pages.length) {
        problems.push(`页数不一致：服务端 ${serverPdf.pages.length} / 打印 ${baseline.pages.length}`)
      }
      for (let i = 0; i < Math.min(serverPdf.pages.length, baseline.pages.length); i++) {
        const s = serverPdf.pages[i]
        const b = baseline.pages[i]
        if (Math.abs(s.widthMm - b.widthMm) > TOL_MM || Math.abs(s.heightMm - b.heightMm) > TOL_MM) {
          problems.push(`第 ${i + 1} 页尺寸不一致：服务端 ${s.widthMm}×${s.heightMm} / 打印 ${b.widthMm}×${b.heightMm}`)
        }
        const st = serverPdf.texts[i]
        const bt = baseline.texts[i]
        const sFooters = st.footers.join(',')
        const bFooters = bt.footers.join(',')
        if (bFooters && sFooters !== bFooters) problems.push(`第 ${i + 1} 页页脚不一致：服务端「${sFooters}」/ 打印「${bFooters}」`)
        if (bt.chars > 0 && st.chars < bt.chars) problems.push(`第 ${i + 1} 页文字数量减少：服务端 ${st.chars} 字 / 打印 ${bt.chars} 字`)
        if (st.chars > 20 && st.items > st.chars * 0.8) problems.push(`第 ${i + 1} 页文字逐字退化：${st.items} 条 / ${st.chars} 字`)
        if (bt.items > 0 && st.items === 0) problems.push(`第 ${i + 1} 页服务端无文字，打印有 ${bt.items} 条`)
        if (st.dominantTransform !== bt.dominantTransform) {
          problems.push(`第 ${i + 1} 页文字方向不一致：服务端 ${st.dominantTransform} / 打印 ${bt.dominantTransform}`)
        }
      }
      results.push({
        caseId: c.caseId,
        status: problems.length ? 'fail' : 'pass',
        problems,
        serverBytes: bytes.length,
        serverPages: serverPdf.pages,
        printPages: baseline.pages,
        serverItems: serverPdf.texts.map(t => t.items),
        printItems: baseline.texts.map(t => t.items),
      })
      console.log(`[l5] ${c.caseId}: ${problems.length ? `FAIL（${problems.join('；')}）` : 'PASS'}`)
    }
  } finally {
    server.close()
  }
  const summary = {
    tool: 'export-lab-l5-server',
    timestamp: new Date().toISOString(),
    renderUrl: RENDER_URL,
    results,
    clientSide: {
      status: 'not-run',
      reason: '客户端静默打印需要 Electron GUI 与实体打印机，本环境不可用',
      alternative: '客户端与浏览器/服务端共用 core 同构管线；已运行 npm test -w @worm-print-platform/client 作为替代验证',
    },
  }
  writeFileSync(join(REPORTS_DIR, 'l5-server.json'), JSON.stringify(summary, null, 2) + '\n')
  const failed = results.filter(r => r.status === 'fail').length
  const skipped = results.filter(r => r.status === 'skipped').length
  console.log(`[l5] 汇总：通过 ${results.filter(r => r.status === 'pass').length}/${results.length}，失败 ${failed}，跳过 ${skipped}`)
  process.exit(failed || skipped ? 1 : 0)
}

main().catch(err => {
  console.error('[l5] 执行失败：', err)
  process.exit(2)
})
