// 端到端：真实 Chromium 中动态容器内嵌套表格跨页切片、外框每页重绘、
// 重复表头/小计/末页汇总、尾随元素位置与行片段对齐。
import { describe, it, expect } from 'vitest'
import { createDomHostRuntime, prepareDocument } from '@worm-print-platform/core'
import type { PrintTemplateData } from '@worm-print-platform/core'
import { loadExecutorBundle } from '@worm-print-platform/core/node'
import type { Page } from 'playwright'
import { BrowserPool } from './browser-pool.js'
import { createPlaywrightDriverFactory } from './driver-playwright.js'

const SIGN_TOP = 170

function nestedContainerTemplate(): PrintTemplateData {
  return {
    paperSize: 'A5',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [
      {
        id: 'box', type: 'div',
        options: {
          left: 0, top: 0, width: 128, height: 160,
          padding: 2, borderWidth: 1, borderStyle: 'solid', borderColor: '#333',
          backgroundColor: '#f7f7f7',
          direction: 'column', paginationMode: 'dynamic', gapY: 2,
          children: [{
            id: 'items', type: 'table',
            options: {
              width: 120,
              tableColWidths: [60, 60],
              dataSource: 'rows',
              tableRows: [
                { id: 'h', type: 'header', height: 8, repeatOnPage: true, cells: [
                  { id: 'hc0', formatter: '名称', align: 'center' },
                  { id: 'hc1', formatter: '规格', align: 'center' },
                ] },
                { id: 'd', type: 'data', height: 12, cells: [
                  { id: 'dc0', formatter: '{name}' },
                  { id: 'dc1', formatter: '{spec}' },
                ] },
                { id: 'st', type: 'subtotal', height: 8, cells: [
                  { id: 'stc0', formatter: '小计' },
                  { id: 'stc1', formatter: '{SUM(qty)}' },
                ] },
                { id: 'f', type: 'footer', height: 8, repeatOnPage: true, cells: [
                  { id: 'fc0', formatter: '页脚' },
                  { id: 'fc1', formatter: '附表' },
                ] },
                { id: 'sm', type: 'summary', height: 8, cells: [
                  { id: 'smc0', formatter: '汇总' },
                  { id: 'smc1', formatter: '{SUM(qty)}' },
                ] },
              ],
              tablePagination: { enabled: true },
            },
          }],
        },
      } as any,
      {
        id: 'sign', type: 'text',
        options: { left: 0, top: SIGN_TOP, width: 120, height: 6, formatter: '客户签字：', fontSize: 10 },
      } as any,
    ],
  } as unknown as PrintTemplateData
}

const DATA = {
  rows: Array.from({ length: 18 }, (_, i) => ({ name: `药品${i + 1}`, spec: `${i + 1}g`, qty: i + 1 })),
}

const pool = BrowserPool.getInstance()
const runtime = createDomHostRuntime(
  createPlaywrightDriverFactory(pool),
  loadExecutorBundle(),
)

async function openPrintPage(page: Page, html: string): Promise<void> {
  await page.setViewportSize({ width: 900, height: 1300 })
  await page.setContent(html, { waitUntil: 'domcontentloaded' })
  await page.emulateMedia({ media: 'print' })
  await page.evaluate(async () => {
    if (document.fonts) await document.fonts.ready
  })
}

describe('动态容器内嵌套表格真实 Chromium 集成', () => {
  it('多页切片：外框每页闭合、重复表头/小计/末页汇总、尾随位置与冻结对齐一致且无未预期 overflow', async () => {
    const prepared = await prepareDocument({ templateJson: nestedContainerTemplate(), printData: DATA }, runtime)
    expect(prepared.pageCount).toBeGreaterThan(1)
    expect(prepared.pageLayouts.every(p => !p.overflow)).toBe(true)
    expect(prepared.paginationDiagnostics ?? []).toEqual([])

    const page = await pool.acquire()
    try {
      await openPrintPage(page, prepared.html)
      const dom = await page.evaluate(() => {
        const pages = [...document.querySelectorAll<HTMLElement>('.print-page')]
        return pages.map((pageEl, idx) => {
          const slice = pageEl.querySelector<HTMLElement>('.print-div-slice')
          const table = slice?.querySelector<HTMLElement>('table.print-table[data-block-key]')
          const sign = pageEl.querySelector<HTMLElement>('[data-element-id="sign"]')
          const pageRect = pageEl.getBoundingClientRect()
          const sliceRect = slice?.getBoundingClientRect()
          const signRect = sign?.getBoundingClientRect()
          const cs = slice ? getComputedStyle(slice) : undefined
          const rows = table ? [...table.querySelectorAll<HTMLElement>('tbody > tr[data-nested-row-index]')] : []
          const texts = table ? [...table.querySelectorAll<HTMLElement>('td')].map(td => td.textContent ?? '') : []
          const flowRow = slice?.querySelector<HTMLElement>('.print-flow-row')
          return {
            idx,
            sliceCount: pageEl.querySelectorAll('.print-div-slice').length,
            sliceBorder: slice?.style.borderTopWidth ?? '',
            sliceBg: cs?.backgroundColor ?? '',
            slicePadding: Number.parseFloat(cs?.paddingTop ?? '0'),
            sliceLeft: sliceRect ? sliceRect.left - pageRect.left : null,
            sliceBottom: sliceRect ? sliceRect.bottom - pageRect.top : null,
            tableLeft: table ? table.getBoundingClientRect().left - pageRect.left : null,
            flowRowLeft: flowRow?.style.left ?? '',
            flowRowIndex: flowRow?.getAttribute('data-flow-row-index') ?? '',
            dataRows: rows.length,
            hasHeader: texts.includes('名称'),
            hasSubtotal: texts.includes('小计'),
            hasFooter: texts.includes('页脚'),
            hasSummary: texts.includes('汇总'),
            signTop: signRect ? signRect.top - pageRect.top : null,
            signStyleTop: sign?.style.top ?? '',
          }
        })
      })

      expect(dom).toHaveLength(prepared.pageCount)
      for (let i = 0; i < dom.length; i++) {
        const entry = dom[i]!
        expect(entry.sliceCount).toBe(1)
        expect(entry.sliceBorder).toBe('1pt')
        expect(entry.sliceBg).toBe('rgb(247, 247, 247)')
        expect(entry.slicePadding).toBeCloseTo(7.559, 2) // 2mm
        expect(entry.dataRows).toBeGreaterThan(0)
        expect(entry.hasHeader).toBe(true)
        expect(entry.hasSubtotal).toBe(true)
        expect(entry.hasFooter).toBe(true)
        expect(entry.flowRowIndex).toBe('0')
        expect(entry.hasSummary).toBe(i === dom.length - 1)
        // 每片冻结对齐偏移一致，表格落位不漂移
        expect(entry.flowRowLeft).toBe(dom[0]!.flowRowLeft)
        expect(entry.tableLeft).toBeCloseTo(dom[0]!.tableLeft!, 0)
      }
      // 尾随签名落在最后一片容器实底之下，且不越过纸面内容区
      const signEntry = dom.find(d => d.signTop !== null)
      expect(signEntry).toBeDefined()
      expect(signEntry!.signTop!).toBeGreaterThan(signEntry!.sliceBottom!)
      expect(signEntry!.signTop! / (96 / 25.4)).toBeLessThan(190)
      // 续页贴合末片实底（从设计 170mm 上移到约 98mm），而非停留在设计坐标
      expect(Number.parseFloat(signEntry!.signStyleTop)).toBeLessThan(120)
    } finally {
      await pool.release(page)
    }
  }, 120000)
})
