// 端到端：分页表格末片低于设计底边时，签名在续页贴合实底并保持设计间隙。
// 用真实 Chromium 跑完整测量→分页→HTML 链路，同时核对元素 section 与 DOM 几何。
import { describe, it, expect } from 'vitest'
import { createDomHostRuntime, prepareDocument } from '@worm-print-platform/core'
import type { PrintTemplateData } from '@worm-print-platform/core'
import { loadExecutorBundle } from '@worm-print-platform/core/node'
import type { Page } from 'playwright'
import { BrowserPool } from './browser-pool.js'
import { createPlaywrightDriverFactory } from './driver-playwright.js'

const SIGN_TOP = 100.21

function tailTemplate(): PrintTemplateData {
  return {
    paperSize: 'A5',
    orientation: 'landscape',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: {
      height: 10,
      elements: [{
        id: 'title', type: 'text',
        options: { left: 0, top: 0, width: 190, height: 8, formatter: '采购收货单', fontSize: 15, textAlign: 'center' },
      }],
    },
    footer: { height: 10, elements: [] },
    elements: [
      {
        id: 'goods', type: 'table',
        options: {
          left: 0, top: 16, width: 190, height: 40,
          tableMode: 'dynamic',
          tableRows: [
            {
              id: 'h', type: 'header', height: 8, repeatOnPage: true,
              cells: [{ id: 'h1', formatter: '商品名称', align: 'center' }],
            },
            {
              id: 'd', type: 'data', height: 10,
              cells: [{ id: 'd1', formatter: '{goods.name}' }],
            },
          ],
          tableColWidths: [190],
          tablePagination: { enabled: true },
        },
      } as any,
      {
        id: 'sign', type: 'text',
        options: {
          left: 145.7, top: SIGN_TOP, width: 42.3, height: 5.3,
          formatter: '客户签字：', fontSize: 12,
        },
      } as any,
    ],
  } as unknown as PrintTemplateData
}

const DATA = { goods: Array.from({ length: 10 }, (_, i) => ({ name: `商品${i + 1}` })) }

const pool = BrowserPool.getInstance()
const runtime = createDomHostRuntime(
  createPlaywrightDriverFactory(pool),
  loadExecutorBundle(),
)

async function openPrintPage(page: Page, html: string): Promise<void> {
  await page.setViewportSize({ width: 1200, height: 1400 })
  await page.setContent(html, { waitUntil: 'domcontentloaded' })
  await page.emulateMedia({ media: 'print' })
  await page.evaluate(async () => {
    if (document.fonts) await document.fonts.ready
  })
}

describe('分页表格下方签名位置', () => {
  it('末片低于设计底边时，签名贴合实底并保持设计间隙', async () => {
    const prepared = await prepareDocument({ templateJson: tailTemplate(), printData: DATA }, runtime)
    expect(prepared.pageCount).toBe(2)

    const signSection = prepared.pageLayouts[1]!.sections.find(s => s.elementId === 'sign')
    // 设计间隙 44.21（100.21 − 表格设计底 56），末片实底 18（重复表头 8 + 1 行 10）→ 62.21
    expect(signSection).toMatchObject({ type: 'element' })
    expect(signSection!.renderTop).toBeCloseTo(62.21, 1)
    expect(prepared.pageLayouts[1]!.sections.some(s => s.elementId === 'goods' && s.type === 'table-slice')).toBe(true)

    const page = await pool.acquire()
    try {
      await openPrintPage(page, prepared.html)
      const dom = await page.evaluate(() => {
        const pages = [...document.querySelectorAll<HTMLElement>('.print-page')]
        const sign = document.querySelector<HTMLElement>('[data-element-id="sign"]')
        const table = document.querySelector<HTMLElement>('[data-element-id="goods"]')
        if (!sign || !table) return null
        const pageEl = sign.closest<HTMLElement>('.print-page')
        if (!pageEl) return null
        const pageRect = pageEl.getBoundingClientRect()
        return {
          pageIndex: pages.indexOf(pageEl),
          styleTop: sign.style.top,
          signTop: sign.getBoundingClientRect().top - pageRect.top,
          tableBottom: table.getBoundingClientRect().bottom - pageRect.top,
        }
      })
      expect(dom).not.toBeNull()
      expect(dom!.pageIndex).toBe(1)
      expect(Number.parseFloat(dom!.styleTop)).toBeCloseTo(62.21, 1)
      expect(dom!.signTop).toBeGreaterThan(dom!.tableBottom)
    } finally {
      await pool.release(page)
    }
  }, 120000)

  it('首页表格长高但整页放得下时，尾元素下推，不拆出续页', async () => {
    const template = {
      paperSize: 'A4',
      orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 14, elements: [] },
      footer: { height: 18, elements: [] },
      elements: [
        {
          id: 'rows', type: 'table',
          options: {
            left: 0, top: 156, width: 190, height: 23,
            tableMode: 'dynamic',
            tableColWidths: [190],
            tableRows: [
              {
                id: 'h', type: 'header', height: 8, repeatOnPage: true,
                cells: [{ id: 'h1', formatter: '异常项目', align: 'center' }],
              },
              {
                id: 'd', type: 'data', height: 8,
                cells: [{ id: 'd1', formatter: '{rows.name}' }],
              },
              {
                id: 's', type: 'summary', height: 7,
                cells: [{ id: 's1', formatter: '合计：{rows.length} 项' }],
              },
            ],
            tablePagination: { enabled: true },
          },
        },
        {
          id: 'note', type: 'text',
          options: { left: 0, top: 183, width: 190, height: 6, formatter: '备注：详见各专项页', fontSize: 9 },
        },
      ],
    } as unknown as PrintTemplateData
    const prepared = await prepareDocument({
      templateJson: template,
      printData: { rows: Array.from({ length: 5 }, (_, i) => ({ name: `异常项 ${i + 1}` })) },
    }, runtime)
    expect(prepared.pageCount).toBe(1)
    expect(prepared.pageLayouts[0]!.sections.find(s => s.elementId === 'rows')).toMatchObject({
      type: 'table-slice', startRow: 0, endRow: 6, summary: true,
    })
    const note = prepared.pageLayouts[0]!.sections.find(s => s.elementId === 'note')!
    expect(note.type).toBe('element')
    expect(note.renderTop!).toBeGreaterThan(210)

    const page = await pool.acquire()
    try {
      await openPrintPage(page, prepared.html)
      const dom = await page.evaluate(() => {
        const note = document.querySelector<HTMLElement>('[data-element-id="note"]')
        const table = document.querySelector<HTMLElement>('[data-element-id="rows"]')
        const pageEl = note?.closest<HTMLElement>('.print-page')
        if (!note || !table || !pageEl) return null
        const pageRect = pageEl.getBoundingClientRect()
        return {
          pageIndex: [...document.querySelectorAll<HTMLElement>('.print-page')].indexOf(pageEl),
          noteTop: note.getBoundingClientRect().top - pageRect.top,
          tableBottom: table.getBoundingClientRect().bottom - pageRect.top,
        }
      })
      expect(dom).not.toBeNull()
      expect(dom!.pageIndex).toBe(0)
      expect(dom!.noteTop).toBeGreaterThan(dom!.tableBottom)
    } finally {
      await pool.release(page)
    }
  }, 120000)
})
