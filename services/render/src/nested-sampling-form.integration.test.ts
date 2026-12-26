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
      expect(text).toContain(`E${String(i).padStart(3, '0')}`)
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

// ─── 选项数组 + 固定列位（样品类型 3、场点类别 2、采自动物 1）───
interface OptionGroupMeasurement {
  rows?: string[][]
  boxCounts?: number[]
  truncated?: string[]
  boxesOutsideTd?: number
  checkedWithSvg?: boolean[]
  oldTextPresent?: boolean
  error?: string
}

/** 以测量趟 HTML 在真实 Chromium 中测量若干选项容器：视觉行文本/项数、截断、方框越界与勾选状态。 */
async function measureOptionGroups(
  printData: Record<string, unknown>,
  markers: Record<string, string>,
  staleTexts: string[] = [],
): Promise<Record<string, OptionGroupMeasurement>> {
  const pool = BrowserPool.getInstance()
  const page = await pool.acquire()
  try {
    const bound = bindData(JSON.parse(JSON.stringify(template)), printData)
    const html = generateHtml(bound, [], printData, { isMeasurementPass: true })
    await page.setViewportSize({ width: 1000, height: 1400 })
    await page.setContent(html, { waitUntil: 'domcontentloaded' })
    await page.emulateMedia({ media: 'print' })
    return await page.evaluate(({ markerMap, stale }: { markerMap: Record<string, string>; stale: string[] }) => {
      const px = (v: string): number => parseFloat(v) || 0
      const bodyText = document.body.textContent ?? ''
      const out: Record<string, OptionGroupMeasurement> = {}
      const tdByText = (marker: string): HTMLTableCellElement | undefined =>
        [...document.querySelectorAll('td')].find(td => (td.textContent ?? '').includes(marker))
      const groupOf = (td: HTMLTableCellElement): HTMLElement | undefined =>
        [...td.querySelectorAll<HTMLElement>('.print-nested-element')]
          .find(g => g.querySelector(':scope > .print-div-row'))
      for (const [key, marker] of Object.entries(markerMap)) {
        const td = tdByText(marker)
        if (!td) { out[key] = { error: `未找到包含「${marker}」的单元格` }; continue }
        const group = groupOf(td)
        if (!group) { out[key] = { error: `「${marker}」单元格内未找到布局容器` }; continue }
        const rowEls = [...group.querySelectorAll<HTMLElement>(':scope > .print-div-row')]
        const rows = rowEls.map(row =>
          [...row.querySelectorAll<HTMLElement>(':scope > .print-div-item')]
            .map(item => (item.textContent ?? '').replace(/\s+/g, '')))
        const boxCounts = rowEls.map(row => row.querySelectorAll('.print-checkbox-box').length)
        const truncated: string[] = []
        for (const label of group.querySelectorAll<HTMLElement>('.print-checkbox-label-text')) {
          if (label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1) {
            truncated.push((label.textContent ?? '').trim())
          }
        }
        const cs = getComputedStyle(td)
        const r = td.getBoundingClientRect()
        const content = {
          left: r.left + px(cs.borderLeftWidth) + px(cs.paddingLeft),
          top: r.top + px(cs.borderTopWidth) + px(cs.paddingTop),
          right: r.right - px(cs.borderRightWidth) - px(cs.paddingRight),
          bottom: r.bottom - px(cs.borderBottomWidth) - px(cs.paddingBottom),
        }
        const tol = 1 // px：亚像素取整容差
        let boxesOutsideTd = 0
        for (const box of group.querySelectorAll<HTMLElement>('.print-checkbox-box')) {
          const b = box.getBoundingClientRect()
          if (b.left < content.left - tol || b.right > content.right + tol
            || b.top < content.top - tol || b.bottom > content.bottom + tol) boxesOutsideTd++
        }
        const checkedWithSvg = [...group.querySelectorAll<HTMLElement>('.print-checkbox-box')]
          .map(box => box.querySelector('svg') !== null)
        out[key] = { rows, boxCounts, truncated, boxesOutsideTd, checkedWithSvg, oldTextPresent: stale.some(t => bodyText.includes(t)) }
      }
      return out
    }, { markerMap: markers, stale: staleTexts })
  } finally {
    await pool.release(page)
  }
}

describe('采样登记表选项数组：固定列位（真实 Chromium DOM）', () => {
  it('样品类型 3/3/3、场点类别 2/2/2、采自动物 1/1，动物类别保持 3/5/5/3，标签不截断', async () => {
    const measured = await measureOptionGroups(data, {
      sampleTypes: '血清',
      siteTypes: '种畜/禽场',
      animalSources: '健康动物',
      animalTypes: '奶牛',
    })
    for (const [key, m] of Object.entries(measured)) {
      expect(m.error, key).toBeUndefined()
      expect(m.truncated, `${key} 标签截断`).toEqual([])
      expect(m.boxesOutsideTd, `${key} 复选框越出单元格`).toBe(0)
    }
    expect(measured.sampleTypes!.rows).toEqual([
      ['血清', '抗凝血', '拭子'],
      ['新鲜粪便', '精液', '淋巴结'],
      ['环境样', '组织样', '其他'],
    ])
    expect(measured.siteTypes!.rows).toEqual([
      ['种畜/禽场', '商品代饲养场户'],
      ['散养户', '屠宰场'],
      ['市场', '其他'],
    ])
    expect(measured.animalSources!.rows).toEqual([['健康动物'], ['发病动物']])
    // 动物类别仍是每行一个数组，行内项数 3/5/5/3，共 16 项
    expect(measured.animalTypes!.boxCounts).toEqual([3, 5, 5, 3])
    expect(measured.animalTypes!.boxCounts!.reduce((a, b) => a + b, 0)).toBe(16)
    // checked 绑定：fixture 中血清、抗凝血为 true，其余 false
    expect(measured.sampleTypes!.checkedWithSvg).toEqual([true, true, false, false, false, false, false, false, false])
    expect(measured.siteTypes!.checkedWithSvg).toEqual([false, false, false, false, false, false])
  }, 120_000)

  it('数据驱动：数组项数与文案变化后仍严格按 columns 分行', async () => {
    const custom = JSON.parse(JSON.stringify(data)) as Record<string, any>
    custom.siteTypes = [
      { name: '甲场', checked: true },
      { name: '乙场', checked: false },
      { name: '丙场', checked: false },
      { name: '丁场', checked: false },
      { name: '戊场', checked: false },
    ]
    custom.animalSources = [
      { name: '甲源', checked: false },
      { name: '乙源', checked: false },
      { name: '丙源', checked: false },
    ]
    const measured = await measureOptionGroups(
      custom,
      { siteTypes: '甲场', animalSources: '甲源' },
      ['种畜/禽场', '商品代饲养场户', '健康动物', '发病动物'],
    )
    expect(measured.siteTypes!.error).toBeUndefined()
    expect(measured.siteTypes!.rows).toEqual([['甲场', '乙场'], ['丙场', '丁场'], ['戊场']])
    expect(measured.siteTypes!.boxCounts).toEqual([2, 2, 1])
    expect(measured.siteTypes!.checkedWithSvg).toEqual([true, false, false, false, false])
    expect(measured.siteTypes!.oldTextPresent).toBe(false)
    expect(measured.animalSources!.error).toBeUndefined()
    expect(measured.animalSources!.rows).toEqual([['甲源'], ['乙源'], ['丙源']])
    expect(measured.animalSources!.boxCounts).toEqual([1, 1, 1])
    expect(measured.animalSources!.oldTextPresent).toBe(false)
  }, 120_000)
})
