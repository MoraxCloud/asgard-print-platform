import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import {
  getExportPluginByFormat,
  getExportPluginById,
  type CodeRenderer,
  type PrintTemplateData,
} from '@worm-print-platform/core'
import {
  MM_TO_PT,
  detectUnsupportedCssReason,
  exportPdfPlugin,
  exportToPdf,
  parseSvgVector,
} from '../index.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')

function makeLabelTemplate(): PrintTemplateData {
  return {
    name: '物流标签',
    paperSize: 'LABEL_80X60',
    orientation: 'portrait',
    margins: { top: 4, right: 4, bottom: 4, left: 4 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [
      {
        id: 'txt-code',
        type: 'text',
        options: { left: 2, top: 2, width: 60, height: 8, formatter: 'ORDER-{orderNo}', fontSize: 12, fontWeight: 'bold' },
      },
      {
        id: 'hline-1',
        type: 'hline',
        options: { left: 2, top: 12, width: 68, height: 1, borderColor: '#000000', lineWidth: 0.4 },
      },
      {
        id: 'bc-1',
        type: 'barcode',
        options: { left: 4, top: 16, width: 64, height: 20, formatter: '{orderNo}' },
      },
    ],
  }
}

function decodePageContent(page: ReturnType<PDFDocument['getPage']>): string {
  const contents = page.node.Contents()
  if (!(contents instanceof PDFArray)) return ''
  return contents.asArray()
    .map((_, index) => contents.lookup(index, PDFRawStream))
    .map(stream => new TextDecoder().decode(decodePDFRawStream(stream).decode()))
    .join('\n')
}

function decodePdfTextHex(content: string): string {
  return [...content.matchAll(/<([0-9a-f]+)>\s*Tj/gi)]
    .map(match => Buffer.from(match[1]!, 'hex').toString('utf8'))
    .join('')
}

describe('plugin-export-pdf', () => {
  it('import 后自动注册到 core 全局导出注册表', () => {
    expect(getExportPluginById('export-pdf')).toBe(exportPdfPlugin)
    expect(getExportPluginByFormat('pdf')).toBe(exportPdfPlugin)
    expect(exportPdfPlugin.formats).toEqual(['pdf'])
  })

  it('按模板纸张精确写入 PDF MediaBox（误差 <= 0.05mm）', async () => {
    const tpl = makeLabelTemplate()
    const codeRenderer: CodeRenderer = {
      render: () => '<svg viewBox="0 0 100 40"><rect x="2" y="0" width="4" height="40" fill="#000"/><rect x="10" y="0" width="6" height="40" fill="#000"/></svg>',
    }

    const res = await exportToPdf(
      { pages: [{ html: '', widthMm: 80, heightMm: 60 }], template: tpl, printData: { orderNo: 'SF123456' } },
      { filename: 'label', layoutMode: 'crop', codeRenderer },
    )

    expect(res.filename).toBe('label.pdf')
    expect(res.pageCount).toBe(1)

    const loaded = await PDFDocument.load(await res.blob.arrayBuffer())
    expect(loaded.getPageCount()).toBe(1)
    const { width, height } = loaded.getPage(0)!.getSize()
    expect(Math.abs(width / MM_TO_PT - 80)).toBeLessThanOrEqual(0.05)
    expect(Math.abs(height / MM_TO_PT - 60)).toBeLessThanOrEqual(0.05)
  })

  it('支持 A4 拼版模式（a4-tile），把多张小标签拼排到 A4 纸面', async () => {
    const tpl = makeLabelTemplate()
    const multiTpl = { version: 1 as const, pages: [tpl, tpl, tpl, tpl] }

    const res = await exportToPdf(
      { pages: [], template: multiTpl as unknown as PrintTemplateData, printData: { orderNo: 'TILE-01' } },
      { layoutMode: 'a4-tile', tileGapMm: 4, showCropMarks: true },
    )

    // 4 张 80x60 标签在 A4(210x297) 上应拼进 1 页 A4
    expect(res.pageCount).toBe(1)
    expect(res.pageSizesMm[0]).toEqual({ widthMm: 210, heightMm: 297 })
    const loaded = await PDFDocument.load(await res.blob.arrayBuffer())
    const { width, height } = loaded.getPage(0)!.getSize()
    expect(Math.abs(width / MM_TO_PT - 210)).toBeLessThanOrEqual(0.1)
    expect(Math.abs(height / MM_TO_PT - 297)).toBeLessThanOrEqual(0.1)
  })

  it('A4 混尺寸拼版按所有页面最大宽高建网格且后续页面不越界', async () => {
    const small = makeLabelTemplate()
    const large: PrintTemplateData = {
      ...makeLabelTemplate(),
      name: 'A4 页面',
      paperSize: 'A4',
      orientation: 'portrait',
      elements: [
        {
          id: 'large-page',
          type: 'text',
          options: { left: 10, top: 10, width: 100, height: 10, formatter: 'LARGE' },
        },
      ],
    }
    const res = await exportToPdf(
      {
        pages: [
          { html: '', widthMm: 80, heightMm: 60 },
          { html: '', widthMm: 210, heightMm: 297 },
        ],
        template: { version: 1, pages: [small, large] },
        printData: { orderNo: 'MIX-1' },
      },
      { layoutMode: 'a4-tile', tileGapMm: 4, showCropMarks: false },
    )

    expect(res.pageCount).toBe(2)
    const loaded = await PDFDocument.load(await res.blob.arrayBuffer())
    const secondPageContent = decodePageContent(loaded.getPage(1))
    const translation = secondPageContent.match(/q\n1 0 0 1 ([\d.-]+) ([\d.-]+) cm/)
    expect(translation).not.toBeNull()
    expect(Number(translation![1]) / MM_TO_PT).toBeCloseTo(0, 5)
    expect(Number(translation![2]) / MM_TO_PT).toBeCloseTo(0, 5)
  })

  it('元素表达式求值失败时产出 TEMPLATE_EVAL_FAILED 且不输出表达式占位', async () => {
    const template = makeLabelTemplate()
    template.elements = [
      {
        id: 'warn-text',
        type: 'text',
        options: {
          left: 2,
          top: 2,
          width: 70,
          height: 8,
          formatter: 'page {pageIndex}: {missing}',
          fontSize: 10,
        },
      },
    ]
    const res = await exportToPdf(
      { pages: [], template, printData: {} },
      {},
    )
    const warning = res.warnings.find(item => item.code === 'TEMPLATE_EVAL_FAILED')

    expect(warning).toMatchObject({
      elementId: 'warn-text',
      pageIndex: 1,
      rawFormatter: 'page {pageIndex}: {missing}',
    })
    expect(warning!.error).toBeTruthy()
    const loaded = await PDFDocument.load(await res.blob.arrayBuffer())
    expect(decodePdfTextHex(decodePageContent(loaded.getPage(0)))).not.toContain('{missing}')
  })

  it('表格 rawFormatter 求值失败时携带元素与表达式信息告警', async () => {
    const template: PrintTemplateData = {
      name: '表格告警',
      paperSize: 'A4',
      orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [
        {
          id: 'warn-table',
          type: 'table',
          options: {
            left: 0,
            top: 0,
            width: 160,
            height: 24,
            tableMode: 'dynamic',
            dataSource: 'items',
            tableColWidths: [80, 80],
            tableRows: [
              {
                type: 'header',
                height: 8,
                cells: [
                  { content: '', formatter: 'Name' },
                  { content: '', formatter: 'Value' },
                ],
              },
              {
                type: 'data',
                height: 8,
                cells: [
                  { content: '', formatter: '{name}' },
                  { content: '', formatter: '{qty}' },
                ],
              },
              {
                type: 'subtotal',
                height: 8,
                cells: [
                  { content: '', formatter: 'Subtotal' },
                  { content: '', formatter: '{missing}' },
                ],
              },
            ],
          },
          tablePagination: { enabled: true },
        },
      ],
    }
    const res = await exportToPdf(
      { pages: [], template, printData: { items: [{ name: 'A', qty: 1 }] } },
      {},
    )

    expect(res.warnings).toContainEqual(expect.objectContaining({
      code: 'TEMPLATE_EVAL_FAILED',
      elementId: 'warn-table',
      pageIndex: 1,
      rawFormatter: '{missing}',
    }))
  })

  it('缺少中文字库时明确发出 MISSING_FONT_GLYPHS 告警且不崩溃', async () => {
    const tpl = makeLabelTemplate()
    tpl.elements[0]!.options.formatter = '中文运单标题'
    const res = await exportToPdf(
      { pages: [{ html: '' }], template: tpl, printData: {} },
    )
    expect(res.pageCount).toBe(1)
    expect(res.warnings.some(w => w.code === 'MISSING_FONT_GLYPHS')).toBe(true)
  })

  it('检测不支持的 CSS 特性并触发局部栅格化回调与告警', async () => {
    const tpl = makeLabelTemplate()
    tpl.elements.push({
      id: 'fx-box',
      type: 'rect',
      options: { left: 2, top: 40, width: 30, height: 10, backgroundColor: 'linear-gradient(90deg, red, blue)' },
    })
    expect(detectUnsupportedCssReason(tpl.elements[tpl.elements.length - 1]!)).toBe('CSS gradient')

    const rasterizeElement = vi.fn().mockResolvedValue(null)
    const res = await exportToPdf(
      { pages: [{ html: '' }], template: tpl, printData: { orderNo: 'FX-1' } },
      { rasterizeElement },
    )
    expect(rasterizeElement).toHaveBeenCalledTimes(1)
    expect(res.warnings.some(w => w.code === 'RASTERIZED_ELEMENT' && w.elementId === 'fx-box')).toBe(true)
  })

  it('parseSvgVector 正确解析条码/二维码 SVG 矢量图元', () => {
    const parsed = parseSvgVector('<svg viewBox="0 0 50 50"><rect x="0" y="0" width="10" height="10" fill="#000"/><path d="M0 0 L10 10" stroke="#000"/></svg>')
    expect(parsed).not.toBeNull()
    expect(parsed!.rects).toHaveLength(1)
    expect(parsed!.paths).toHaveLength(1)
  })

  it('大表格（200 行）导出正常分页且通过时间片让出避免长阻塞', async () => {
    const raw = readFileSync(resolve(REPO_ROOT, 'demos/templates/template-purchase-receipt.json'), 'utf8')
    const template = JSON.parse(raw) as PrintTemplateData
    const items = Array.from({ length: 200 }, (_, i) => ({
      name: `Item-${i + 1}`,
      spec: 'STD',
      qty: 1,
      price: 10,
      amount: 10,
    }))
    const res = await exportToPdf(
      { pages: [], template, printData: { supplier: { name: 'ACME', address: 'Shanghai' }, items } },
      { chunkBudgetMs: 8 },
    )
    expect(res.pageCount).toBeGreaterThan(1)
    expect(res.blob.size).toBeGreaterThan(1000)
  })
})
