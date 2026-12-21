// 端到端：采样登记表（容器嵌套）→ 真实 Chromium 出 PDF → 需求 PDF 的每个字段都必须出现在文本层。
// PDF 字体子集会把部分汉字映射成康熙部首码位（如「人→⼈、日→⽇」），断言统一 NFKC 归一化后比对。
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { renderPdf } from './pdf-render.js'
import { bindData, generateHtml } from '@worm-print-platform/core'
import { BrowserPool } from './browser-pool.js'

const here = dirname(fileURLToPath(import.meta.url))
const template = JSON.parse(readFileSync(resolve(here, '../../../demos/templates/template-sampling-form-nested.json'), 'utf8'))
const data = JSON.parse(readFileSync(resolve(here, '../../../testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json'), 'utf8'))
const requirements = JSON.parse(readFileSync(resolve(here, '../../../docs/print-template-requirements/sample-registration-form.requirements.json'), 'utf8'))

/** 归一化：康熙/CJK 部首补充→统一汉字、去空白与标点（数字日期在 PDF 里会丢点号） */
const RADICAL_SUPPLEMENT: Record<string, string> = { '⻦': '鸟' } // 按实测补全，只增不改
const norm = (s: string): string =>
  [...s.normalize('NFKC')].map((c) => RADICAL_SUPPLEMENT[c] ?? c).join('').replace(/[\s.,:：，。、]/g, '')

async function readPdf(bytes: Uint8Array): Promise<{ pages: number; widthPt: number; heightPt: number; text: string; outside: number }> {
  const doc = await getDocument({ data: bytes, useSystemFonts: true }).promise
  let text = ''
  let widthPt = 0
  let heightPt = 0
  let outside = 0
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const vp = page.getViewport({ scale: 1 })
    widthPt = vp.width
    heightPt = vp.height
    const tc = await page.getTextContent()
    for (const item of tc.items as Array<{ str?: string; transform: number[]; width?: number; height?: number }>) {
      text += item.str ?? ''
      const x = item.transform[4]
      const y = item.transform[5]
      if (x < -0.5 || x + (item.width ?? 0) > vp.width + 0.5 || y < -0.5 || y + (item.height ?? 0) > vp.height + 0.5) outside++
    }
  }
  return { pages: doc.numPages, widthPt, heightPt, text, outside }
}

describe('需求清单 fixture', () => {
  it('无重复且覆盖全部分区', () => {
    const labels = requirements.sections.map((s: { label: string }) => s.label)
    expect(new Set(labels).size).toBe(labels.length)
    expect(labels).toEqual(expect.arrayContaining(['动物类别', '样品类型', '场点类别', '采自动物', '免疫情况']))
    expect(requirements.table).toEqual({ pairs: 3, rows: 40 })
  })
})

describe('采样登记表嵌套模板出 PDF（真实 Chromium）', () => {
  it('需求字段全部进入文本层，单页 A4，无内容被裁', async () => {
    const pdf = await renderPdf({
      templateJson: template,
      printData: data,
      baseUrl: 'http://localhost:9331/',
      fontBaseUrl: '',
    } as never)
    const { pages, widthPt, heightPt, text, outside } = await readPdf(new Uint8Array(pdf))

    expect(pages).toBe(1)
    // A4：210×297mm（Chromium 出纸有亚毫米取整）
    expect(Math.abs(widthPt / 72 * 25.4 - 210)).toBeLessThan(0.5)
    expect(Math.abs(heightPt / 72 * 25.4 - 297)).toBeLessThan(0.5)
    expect(outside, '文本项越出页面').toBe(0)

    const n = norm(text)
    const required: string[] = [
      requirements.title, requirements.numberLabel, requirements.formNo,
      ...requirements.sections.flatMap((s: { items: string[] }) => s.items),
    ]
    for (const token of required) {
      expect(n, token).toContain(norm(token))
    }
    // 40 条样品明细一条不能少
    for (let i = 1; i <= 40; i++) {
      expect(text).toContain(`E${1000 + i}`)
      expect(text).toContain(`S${String(i).padStart(3, '0')}`)
    }
  }, 120_000)
})

describe('采样登记表「动物类别」容器内容居中（真实 Chromium 几何）', () => {
  it('animal-groups 内容块中心与单元格内容区中心对齐', async () => {
    const pool = BrowserPool.getInstance()
    const page = await pool.acquire()
    try {
      // 出纸 HTML（测量趟即完整 DOM）：animal-groups 首层容器 height=0 由单元格内容区继承
      const bound = bindData(JSON.parse(JSON.stringify(template)), data)
      const html = generateHtml(bound, [], data, { isMeasurementPass: true })
      await page.setViewportSize({ width: 1000, height: 1400 })
      await page.setContent(html, { waitUntil: 'domcontentloaded' })
      await page.emulateMedia({ media: 'print' })
      const measured = await page.evaluate((animalLabel: string) => {
        const px = (v: string): number => parseFloat(v) || 0
        const mmPerPx = 25.4 / 96
        const td = [...document.querySelectorAll('td')]
          .find(t => (t.textContent ?? '').includes(animalLabel))
        if (!td) return { error: '未找到动物类别单元格' }
        const cs = getComputedStyle(td)
        const r = td.getBoundingClientRect()
        // td 内容区：外框去掉四边内边距与边框
        const contentTop = r.top + px(cs.borderTopWidth) + px(cs.paddingTop)
        const contentHeight = r.height
          - px(cs.borderTopWidth) - px(cs.borderBottomWidth)
          - px(cs.paddingTop) - px(cs.paddingBottom)
        const group = [...td.querySelectorAll('.print-nested-element')]
          .find(g => g.querySelector(':scope > .print-div-row'))
        if (!group) return { error: '未找到 animal-groups 容器' }
        const rowRects = [...group.querySelectorAll(':scope > .print-div-row')]
          .map(row => row.getBoundingClientRect())
        if (!rowRects.length) return { error: '容器没有排布行' }
        // 内容块包围盒：所有视觉行的并集（行间 gap 由 margin 形成，首行顶到末行底已包含）
        const blockTop = Math.min(...rowRects.map(b => b.top))
        const blockBottom = Math.max(...rowRects.map(b => b.bottom))
        return {
          cellCenterMm: (contentTop + contentHeight / 2) * mmPerPx,
          blockCenterMm: ((blockTop + blockBottom) / 2) * mmPerPx,
          cellHeightMm: contentHeight * mmPerPx,
          blockHeightMm: (blockBottom - blockTop) * mmPerPx,
        }
      }, '奶牛')
      expect(measured.error).toBeUndefined()
      const m = measured as { cellCenterMm: number; blockCenterMm: number; cellHeightMm: number; blockHeightMm: number }
      // 容差 0.5mm：Chromium 亚像素取整 + 行高实测的 mm→px 往返误差
      expect(Math.abs(m.blockCenterMm - m.cellCenterMm)).toBeLessThan(0.5)
      // 内容块确实小于单元格：证明发生了居中而不是内容撑满
      expect(m.blockHeightMm).toBeLessThan(m.cellHeightMm)
    } finally {
      await pool.release(page)
    }
  }, 120_000)
})
