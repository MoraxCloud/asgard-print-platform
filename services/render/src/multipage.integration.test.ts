// 端到端：多页面模板 → 真实 Chromium 出 PDF → pdfjs 断言页数、页尺寸与文本归属
import { describe, it, expect } from 'vitest'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { renderPdf as coreRenderPdf, createDomHostRuntime, PT_PER_MM } from '@worm-print-platform/core'
import type { PrintTemplateData, PrintTemplateElement } from '@worm-print-platform/core'
import { loadExecutorBundle } from '@worm-print-platform/core/node'
import { BrowserPool } from './browser-pool.js'
import { createPlaywrightDriverFactory } from './driver-playwright.js'

const runtime = createDomHostRuntime(
  createPlaywrightDriverFactory(BrowserPool.getInstance()),
  loadExecutorBundle(),
)

/** 文本元素，formatter 指向 printData 字段；按 top 顺序堆叠（边相切不重叠） */
function textEl(id: string, top: number, height: number, formatter: string): PrintTemplateElement {
  return { id, type: 'text', options: { left: 10, top, width: 50, height, formatter } }
}

function page(name: string, elements: PrintTemplateElement[]): PrintTemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    name,
    elements,
  }
}

describe('多页面模板渲染（真实 Chromium）', () => {
  it('封面 1 页 + 内容 2 页 → 3 页 PDF，页码与纸张正确', async () => {
    const { pdf } = await coreRenderPdf({
      templateJson: {
        version: 1,
        pages: [
          page('封面', [textEl('cover-e', 10, 30, '{cover}')]),
          // 内容页 4×100mm 顺序堆叠（超出 A4 内容区）→ 分页引擎产出 2 页
          page('内容', [
            textEl('row-1', 10, 100, '{body}'),
            textEl('row-2', 110, 100, '{body}'),
            textEl('row-3', 210, 100, '{body}'),
            textEl('row-4', 310, 100, '{body}'),
          ]),
        ],
      },
      printData: { cover: '封面标题', body: '内容正文' },
    }, runtime)
    const doc = await getDocument({ data: pdf.slice() }).promise
    expect(doc.numPages).toBe(3)
    // 每页 A4（210 × 297mm，容差 ±0.5mm：存在 mm↔pt 舍入，210mm 会读成约 210.2mm）
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i)
      const viewport = p.getViewport({ scale: 1 })
      expect(Math.abs(viewport.width / PT_PER_MM - 210)).toBeLessThan(0.5)
      expect(Math.abs(viewport.height / PT_PER_MM - 297)).toBeLessThan(0.5)
    }
    // 第 1 页封面、第 2/3 页内容（第 2 页起始 = 下一模板新开一页的边界）。
    // NFKC：Chromium PDF 的 ToUnicode 会把部分 CJK 字映射到兼容表意字符（如 面→⾯ U+2FAF）
    const texts: string[] = []
    for (let i = 1; i <= 3; i++) {
      const content = await (await doc.getPage(i)).getTextContent()
      texts.push(content.items.map((it: any) => ('str' in it ? it.str : '')).join('').normalize('NFKC'))
    }
    expect(texts[0]).toContain('封面标题')
    expect(texts[1]).toContain('内容正文')
  }, 60000)

  it('容器嵌套 cell > cell > text 正常出纸：页尺寸不变、子元素文本出现', async () => {
    const nested: PrintTemplateElement = {
      id: 'layout-1', type: 'div',
      options: {
        left: 10, top: 10, width: 180, height: 60, direction: 'row', wrap: true, gapX: 2, gapY: 2, padding: 2,
        children: [{
          id: 'loop-1', type: 'div',
          options: {
            left: 0, top: 0, width: 120, height: 40, dataSource: 'list',
            direction: 'row', columns: 0, gapX: 2, gapY: 2, padding: 0, wrap: false,
            children: [{
              id: 'item-cell', type: 'cell',
              options: {
                left: 0, top: 0, width: 50, height: 10, childLayout: 'absolute',
                children: [{
                  id: 'loop-text', type: 'text',
                  options: { left: 0, top: 0, width: 50, height: 10, formatter: '{name}' },
                }],
              },
            }],
          },
        }],
      },
    }
    const { pdf } = await coreRenderPdf({
      templateJson: { version: 1, pages: [page('嵌套容器', [nested])] },
      printData: { list: [{ name: '嵌套甲' }, { name: '嵌套乙' }] },
    }, runtime)
    const doc = await getDocument({ data: pdf.slice() }).promise
    expect(doc.numPages).toBe(1)
    const viewport = (await doc.getPage(1)).getViewport({ scale: 1 })
    expect(Math.abs(viewport.width / PT_PER_MM - 210)).toBeLessThan(0.5)
    expect(Math.abs(viewport.height / PT_PER_MM - 297)).toBeLessThan(0.5)
    const content = await (await doc.getPage(1)).getTextContent()
    const text = content.items.map((it: any) => ('str' in it ? it.str : '')).join('').normalize('NFKC')
    expect(text).toContain('嵌套甲')
    expect(text).toContain('嵌套乙')
  }, 60000)

  it('封面 1 页 + 内容 2 页 × 2 份 → 6 页 PDF，份间分页、份内页码重置', async () => {
    const { pdf } = await coreRenderPdf({
      templateJson: {
        version: 1,
        pages: [
          page('封面', [textEl('cover-e', 10, 30, '{cover}')]),
          page('内容', [
            textEl('row-1', 10, 100, '{body}'),
            textEl('row-2', 110, 100, '{body}'),
            textEl('row-3', 210, 100, '{body}'),
            textEl('row-4', 310, 100, '{body}'),
          ]),
        ],
      },
      printData: [
        { cover: '封面标题', body: '内容正文一' },
        { cover: '封面标题', body: '内容正文二' },
      ],
    }, runtime)
    const doc = await getDocument({ data: pdf.slice() }).promise
    expect(doc.numPages).toBe(6)
    // 每页 A4（容差 ±0.5mm）
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i)
      const viewport = p.getViewport({ scale: 1 })
      expect(Math.abs(viewport.width / PT_PER_MM - 210)).toBeLessThan(0.5)
      expect(Math.abs(viewport.height / PT_PER_MM - 297)).toBeLessThan(0.5)
    }
    // 第 1/4 页为各份封面；第 2/3/5/6 页为各份内容（份内页码重置，各份正文独立绑定）
    const texts: string[] = []
    for (let i = 1; i <= 6; i++) {
      const content = await (await doc.getPage(i)).getTextContent()
      texts.push(content.items.map((it: any) => ('str' in it ? it.str : '')).join('').normalize('NFKC'))
    }
    expect(texts[0]).toContain('封面标题')
    expect(texts[1]).toContain('内容正文一')
    expect(texts[3]).toContain('封面标题')
    expect(texts[4]).toContain('内容正文二')
  }, 60000)

  it('纵封面 + 横内容 + 纵条款批量输出：各页按设计方向出纸，pagePaperMm 顺序正确', async () => {
    const cover = page('封面', [textEl('cover', 10, 30, '{title}')])
    const landscape = {
      ...page('内容', [
        textEl('line1', 10, 30, '{body}'),
        textEl('line2', 50, 30, '{body}'),
        { ...textEl('wide', 90, 30, '{body}'), options: { left: 240, top: 0, width: 40, height: 10, formatter: '{body}' } },
      ]),
      orientation: 'landscape' as const,
    }
    const terms = page('条款', [textEl('terms', 10, 30, '{title}')])
    const { pdf, prepared } = await coreRenderPdf({
      templateJson: {
        version: 1,
        pages: [cover, landscape, terms],
      },
      printData: [
        { title: '封面甲', body: '正文甲' },
        { title: '封面乙', body: '正文乙' },
      ],
    }, runtime)
    expect(prepared.pageCount).toBe(6)
    expect(prepared.pagePaperMm).toHaveLength(6)
    const doc = await getDocument({ data: pdf.slice() }).promise
    expect(doc.numPages).toBe(6)
    // 每份 3 页：纵(210×297) → 横(297×210) → 纵(210×297)，两份重复
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i)
      const viewport = p.getViewport({ scale: 1 })
      const inCopy = (i - 1) % 3
      const isLandscape = inCopy === 1
      expect(Math.abs(viewport.width / PT_PER_MM - (isLandscape ? 297 : 210))).toBeLessThan(0.5)
      expect(Math.abs(viewport.height / PT_PER_MM - (isLandscape ? 210 : 297))).toBeLessThan(0.5)
    }
    // pagePaperMm 按物理页顺序与 pdf 实际尺寸一致
    expect(prepared.pagePaperMm).toEqual([
      { width: 210, height: 297 }, { width: 297, height: 210 }, { width: 210, height: 297 },
      { width: 210, height: 297 }, { width: 297, height: 210 }, { width: 210, height: 297 },
    ])
  })
})
