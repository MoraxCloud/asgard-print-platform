import { describe, expect, it } from 'vitest'
import { createDomHostRuntime, MM_PER_PX, prepareDocument, renderPdf } from '@worm-print-platform/core'
import { loadExecutorBundle } from '@worm-print-platform/core/node'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { BrowserPool } from './browser-pool.js'
import { createPlaywrightDriverFactory } from './driver-playwright.js'

const runtime = createDomHostRuntime(
  createPlaywrightDriverFactory(BrowserPool.getInstance()),
  loadExecutorBundle(),
)
const pool = BrowserPool.getInstance()

function text(id: string, top: number, options: Record<string, unknown> = {}) {
  return { id, type: 'text', options: {
    left: 10, top, width: 60, height: 10, formatter: id.toUpperCase(), ...options,
  } }
}

function template(elements: any[], overrides: Record<string, unknown> = {}): any {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements, ...overrides,
  }
}

async function inspect(html: string) {
  const page = await pool.acquire()
  try {
    await page.setContent(html, { waitUntil: 'load' })
    return await page.evaluate((mmPerPx) => {
      const mm = (value: number) => value * mmPerPx
      const byId = (id: string) => document.querySelector<HTMLElement>(`[data-element-id="${id}"]`)
      const style = (id: string) => {
        const el = byId(id)
        if (!el) return null
        const cs = getComputedStyle(el)
        return {
          top: mm(Number.parseFloat(cs.top)), left: mm(Number.parseFloat(cs.left)),
          width: mm(Number.parseFloat(cs.width)), height: mm(Number.parseFloat(cs.height)),
          display: cs.display, color: cs.color, fontSize: cs.fontSize,
          objectFit: cs.objectFit, gridTemplateColumns: cs.gridTemplateColumns,
        }
      }
      const cell = document.querySelector<HTMLTableCellElement>('td')
      return {
        pages: document.querySelectorAll('.print-page').length,
        ids: [...document.querySelectorAll('[data-element-id]')].map(el => el.getAttribute('data-element-id')),
        badge: style('badge'), probe: style('probe'), target: style('target'),
        cell: cell ? { color: getComputedStyle(cell).color, fontSize: getComputedStyle(cell).fontSize } : null,
        imageFit: document.querySelector<HTMLImageElement>('img') ? getComputedStyle(document.querySelector('img')!).objectFit : null,
        svgCount: document.querySelectorAll('svg').length,
        imgCount: document.querySelectorAll('img').length,
        flowColumns: byId('target') ? getComputedStyle(byId('target')!).gridTemplateColumns : null,
      }
    }, MM_PER_PX)
  } finally {
    await pool.release(page)
  }
}

async function pdfText(pdf: Uint8Array) {
  const task = getDocument({ data: new Uint8Array(pdf), useSystemFonts: false })
  const doc = await task.promise
  let text = ''
  for (let page = 1; page <= doc.numPages; page++) {
    const content = await (await doc.getPage(page)).getTextContent()
    text += content.items.map((item: any) => 'str' in item ? item.str : '').join('').normalize('NFKC')
  }
  const result = { pages: doc.numPages, text }
  await task.destroy()
  return result
}

describe('A 方案真实 Chromium 业务场景', () => {
  it('全部内置元素支持动态隐藏', async () => {
    const types = ['text', 'longText', 'image', 'table', 'flowList', 'hline', 'vline', 'rect', 'oval', 'barcode', 'qrcode', 'html', 'pageNumber']
    for (const type of types) {
      const tpl = template([{ id: 'target', type, options: {
        left: 10, top: 10, width: 30, height: 10, formatter: 'TARGET', dynamic: { visible: 'false' },
      } }])
      const prepared = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
      expect(prepared.html, type).not.toContain('data-element-id="target"')
      expect(prepared.pageCount, type).toBe(1)
      expect(prepared.diagnostics ?? [], type).toHaveLength(0)
    }
  }, 60_000)

  it('图片动态 src 与 fit 生效', async () => {
    const svg = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>')
    const tpl = template([{ id: 'target', type: 'image', options: {
      left: 10, top: 10, width: 30, height: 20,
      dynamic: { src: JSON.stringify(`data:image/svg+xml,${svg}`), fit: "'cover'" },
    } }])
    const prepared = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
    const dom = await inspect(prepared.html)
    expect(dom.imageFit).toBe('cover')
    expect(prepared.diagnostics ?? []).toHaveLength(0)
  })

  it('条码与二维码动态参数生效', async () => {
    const tpl = template([
      { id: 'barcode', type: 'barcode', options: {
        left: 10, top: 10, width: 50, height: 20, formatter: '123456789',
        dynamic: { barcodeType: "'CODE128'", barWidth: '3', showBarcodeText: 'true' },
      } },
      { id: 'qrcode', type: 'qrcode', options: {
        left: 10, top: 40, width: 30, height: 30, formatter: 'QR',
        dynamic: { qrCodeLevel: "'M'", qrQuietZone: '4' },
      } },
    ])
    const prepared = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
    const dom = await inspect(prepared.html)
    expect(dom.svgCount).toBeGreaterThanOrEqual(1)
    expect(dom.imgCount).toBeGreaterThanOrEqual(1)
    expect(prepared.diagnostics ?? []).toHaveLength(0)
  })

  it('表格动态默认字体与颜色生效', async () => {
    const tpl = template([{ id: 'target', type: 'table', options: {
      left: 10, top: 10, width: 100, height: 16, tableColWidths: [100],
      tableRows: [
        { type: 'header', height: 8, cells: [{ formatter: '表头' }] },
        { type: 'data', height: 8, cells: [{ formatter: '单元格' }] },
      ],
      dynamic: { tableDefaultFontSize: '18', tableDefaultColor: "'#d0021b'" },
    } }])
    const prepared = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
    const dom = await inspect(prepared.html)
    expect(dom.cell?.fontSize).toBe('24px')
    expect(dom.cell?.color).toBe('rgb(208, 2, 27)')
  })

  it('flowList 动态列数与行高生效', async () => {
    const tpl = template([{ id: 'target', type: 'flowList', options: {
      left: 10, top: 10, width: 100, height: 40,
      formatter: '{items}', dataSource: 'items', flowColumns: 2, flowRowHeight: 8,
      dynamic: { flowColumns: '3', flowRowHeight: '10' },
    } }])
    const prepared = await prepareDocument({
      templateJson: tpl, printData: { items: ['甲', '乙', '丙', '丁', '戊'] },
    }, runtime)
    const dom = await inspect(prepared.html)
    expect(dom.flowColumns?.split(' ')).toHaveLength(3)
    expect(prepared.diagnostics ?? []).toHaveLength(0)
  })

  it('动态 fixed/repeat 元素每页输出且不参与收缩', async () => {
    const body = Array.from({ length: 40 }, (_, index) => text(`row${index}`, 40 + index * 10, {
      left: 10, width: 100, height: 8, formatter: `行${index}`,
    }))
    const tpl = template([
      text('repeat', 0, { height: 8, dynamic: { repeatOnEveryPage: 'true' } }),
      text('fixed', 20, { height: 8, dynamic: { fixed: 'true' } }),
      ...body,
    ])
    const prepared = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
    expect(prepared.pageCount).toBe(2)
    expect((prepared.html.match(/data-element-id="repeat"/g) ?? [])).toHaveLength(2)
    expect((prepared.html.match(/data-element-id="fixed"/g) ?? [])).toHaveLength(2)
  })

  it('编组成员隐藏后其余成员正常输出', async () => {
    const tpl = template([
      text('hidden', 10, { groupId: 'g', dynamic: { visible: 'false' } }),
      text('visible', 30, { groupId: 'g', dynamic: {} }),
    ])
    const prepared = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
    expect(prepared.html).not.toContain('data-element-id="hidden"')
    expect(prepared.html).toContain('data-element-id="visible"')
    expect(prepared.pageCount).toBe(1)
  })

  it('隐藏表格锚点后跟随元素回退普通元素并上移', async () => {
    const tpl = template([
      { id: 'table', type: 'table', options: {
        left: 10, top: 10, width: 100, height: 488, dataSource: 'items', tableColWidths: [100],
        tableRows: [
          { type: 'header', height: 8, cells: [{ formatter: '表头' }] },
          { type: 'data', height: 8, cells: [{ formatter: '{items.name}' }] },
        ], dynamic: { visible: 'false' },
      } },
      { id: 'probe', type: 'vline', options: {
        left: 12, top: 550, width: 1, height: 14, dynamic: {},
      } },
    ])
    const prepared = await prepareDocument({
      templateJson: tpl, printData: { items: Array.from({ length: 60 }, (_, i) => ({ name: `行${i}` })) },
    }, runtime)
    const dom = await inspect(prepared.html)
    expect(dom.ids).not.toContain('table')
    expect(dom.ids).toContain('probe')
    expect(dom.probe?.top).toBeCloseTo(62, 1)
  })

  it('隐藏 flowList 后后续元素上移', async () => {
    const tpl = template([
      { id: 'flow', type: 'flowList', options: {
        left: 10, top: 10, width: 100, height: 100, formatter: '{items}', dataSource: 'items',
        dynamic: { visible: 'false' },
      } },
      text('probe', 120, { height: 4, dynamic: {} }),
    ])
    const prepared = await prepareDocument({ templateJson: tpl, printData: { items: ['甲', '乙'] } }, runtime)
    const dom = await inspect(prepared.html)
    expect(dom.probe?.top).toBeCloseTo(20, 1)
  })

  it('旋转元素隐藏按 AABB 收缩', async () => {
    const tpl = template([
      { id: 'hidden', type: 'rect', options: {
        left: 10, top: 10, width: 20, height: 10, rotate: 90, dynamic: { visible: 'false' },
      } },
      text('probe', 40, { width: 20, height: 4, dynamic: {} }),
    ])
    const prepared = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
    const dom = await inspect(prepared.html)
    expect(dom.probe?.top).toBeCloseTo(20, 1)
  })

  it('外边距计入隐藏占位', async () => {
    const tpl = template([
      text('hidden', 10, { height: 10, marginTop: 5, marginBottom: 7, dynamic: { visible: 'false' } }),
      text('probe', 40, { height: 4, dynamic: {} }),
    ])
    const prepared = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
    const dom = await inspect(prepared.html)
    expect(dom.probe?.top).toBeCloseTo(18, 1)
  })

  it('动态横移后按新列判断占位', async () => {
    const tpl = template([
      text('hidden', 0, { left: 10, width: 50, height: 12, dynamic: { visible: 'false' } }),
      text('probe', 30, { left: 10, width: 50, height: 4, dynamic: { left: '70' } }),
    ])
    const prepared = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
    const dom = await inspect(prepared.html)
    expect(dom.probe?.top).toBeCloseTo(30, 1)
  })

  it('autoHeight 动态长高会下推后续元素', async () => {
    const tpl = template([
      text('target', 10, { width: 40, height: 10, formatter: '这是一段会自动撑高 height 的长文本'.repeat(8), dynamic: { textFit: "'autoHeight'" } }),
      text('probe', 30, { height: 4, dynamic: {} }),
    ])
    const prepared = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
    const dom = await inspect(prepared.html)
    expect(dom.probe?.top).toBeGreaterThan(30)
  })

  it('连续纸隐藏后探针上移且纸高重算', async () => {
    const tpl = template([
      text('hidden', 0, { left: 0, width: 60, height: 20, dynamic: { visible: 'false' } }),
      text('probe', 30, { left: 0, width: 60, height: 4, dynamic: {} }),
    ], {
      paperSize: 'CONTINUOUS', customWidth: 80,
      margins: { top: 0, right: 0, bottom: 0, left: 0 },
    })
    const prepared = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
    const dom = await inspect(prepared.html)
    expect(dom.probe?.top).toBeCloseTo(10, 1)
    expect(prepared.continuous).toBe(true)
    expect(prepared.paperMm.height).toBeLessThan(30)
  })

  it('多页面与输出旋转保持动态显隐', async () => {
    const first = template([text('badge', 0, { dynamic: { visible: 'false' } })], { name: '第一页' })
    const second = template([text('badge', 0, { dynamic: { visible: 'true' } })], { name: '第二页', outputRotation: 90 })
    const { pdf, prepared } = await renderPdf({
      templateJson: { pages: [first, second] }, printData: {},
    }, runtime)
    const result = await pdfText(pdf)
    expect(result.pages).toBe(2)
    expect((result.text.match(/BADGE/g) ?? [])).toHaveLength(1)
    expect(prepared.pagePaperMm?.map(size => [size.width, size.height])).toEqual([[210, 297], [297, 210]])
  })

  it('拼版批量每格独立动态显隐', async () => {
    const tpl = template([
      text('badge', 0, { dynamic: { visible: 'urgent' } }),
      text('probe', 20, { height: 4, dynamic: {} }),
    ], {
      paperSize: 'LABEL_80X60', margins: { top: 5, right: 5, bottom: 5, left: 5 },
      tiling: { enabled: true, columns: 2, rows: 2 },
    })
    const prepared = await prepareDocument({
      templateJson: tpl, printData: [{ urgent: false }, { urgent: true }, { urgent: false }, { urgent: true }],
    }, runtime)
    expect(prepared.copies).toBe(4)
    expect(prepared.pageCount).toBe(1)
    expect((prepared.html.match(/>BADGE</g) ?? [])).toHaveLength(2)
  })

  it('空 dynamic 与无 dynamic 的真实 HTML 逐字一致', async () => {
    const a = template([text('badge', 0, { dynamic: {} })])
    const b = template([text('badge', 0)])
    const first = await prepareDocument({ templateJson: a, printData: {} }, runtime)
    const second = await prepareDocument({ templateJson: b, printData: {} }, runtime)
    expect(first.html).toBe(second.html)
  })
})
