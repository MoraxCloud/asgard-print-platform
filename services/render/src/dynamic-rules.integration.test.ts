import { describe, expect, it } from 'vitest'
import { createDomHostRuntime, renderPdf } from '@worm-print-platform/core'
import { loadExecutorBundle } from '@worm-print-platform/core/node'
import { BrowserPool } from './browser-pool.js'
import { createPlaywrightDriverFactory } from './driver-playwright.js'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const runtime = createDomHostRuntime(
  createPlaywrightDriverFactory(BrowserPool.getInstance()),
  loadExecutorBundle(),
)

function fixture(script: boolean) {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [
      { id: 'badge', type: 'text', options: {
        left: 10, top: 10, width: 60, height: 12, formatter: 'DYNBADGE',
        ...(script
          ? { script: "return { visible: data.urgent, props: { color: '#d0021b', fontSize: 18 } }" }
          : { dynamic: { visible: 'urgent', color: "'#d0021b'", fontSize: '18' } }),
      } },
      { id: 'probe', type: 'text', options: {
        left: 10, top: 30, width: 60, height: 4, formatter: '占位探针', dynamic: {},
      } },
      { id: 'tbl', type: 'table', options: {
        left: 10, top: 40, width: 190, height: 488,
        dataSource: 'items', tableColWidths: [90, 50, 50], dynamic: {},
        ...(script ? { script: "return { rows: [{ index: 6, visible: false }] }" } : {}),
        tableRows: [
          { type: 'header', height: 8, cells: [{ formatter: '品名' }, { formatter: '金额' }, { formatter: '数量' }] },
          { type: 'data', height: 8, cells: [{ formatter: '{items.name}' }, { formatter: '{items.amount}' }, { formatter: '{items.qty}' }] },
        ],
      } },
    ],
  }
}

const printData = {
  urgent: false,
  items: Array.from({ length: 60 }, (_, index) => ({
    name: index === 6 ? '隐藏行条目07' : `明细 ${index + 1}`,
    amount: index % 2 === 0 ? 10 : -5,
    qty: index + 1,
  })),
}

async function pdfText(pdf: Uint8Array): Promise<{ pages: number; text: string }> {
  const task = getDocument({ data: new Uint8Array(pdf), useSystemFonts: false })
  const doc = await task.promise
  let text = ''
  for (let page = 1; page <= doc.numPages; page++) {
    const content = await (await doc.getPage(page)).getTextContent()
    text += content.items.map((item: any) => 'str' in item ? item.str : '').join('').normalize('NFKC')
  }
  const pages = doc.numPages
  await task.destroy()
  return { pages, text }
}

describe('动态规则真实 Chromium PDF', () => {
  it('A 隐藏徽章后探针上移且两页 PDF 不含徽章', async () => {
    const { pdf, prepared } = await renderPdf({ templateJson: fixture(false) as never, printData }, runtime)
    expect(prepared.pageCount).toBe(2)
    expect(prepared.html).not.toContain('DYNBADGE')
    expect(prepared.html).toContain('top:18mm')
    const result = await pdfText(pdf)
    expect(result.pages).toBe(2)
    expect(result.text).not.toContain('DYNBADGE')
    expect(result.text).toContain('占位探针')
  }, 60_000)

  it('D 沙箱脚本隐藏徽章与第 7 行', async () => {
    const { pdf, prepared } = await renderPdf({
      templateJson: fixture(true) as never, printData, allowElementScript: true,
    }, runtime)
    expect(prepared.pageCount).toBe(2)
    expect(prepared.html).not.toContain('DYNBADGE')
    expect(prepared.html).not.toContain('隐藏行条目07')
    expect(prepared.diagnostics ?? []).toHaveLength(0)
    const result = await pdfText(pdf)
    expect(result.pages).toBe(2)
    expect(result.text).not.toContain('DYNBADGE')
    expect(result.text).not.toContain('隐藏行条目07')
  }, 60_000)
})
