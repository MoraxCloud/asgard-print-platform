import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { PDFArray, PDFContentStream, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import {
  estimateTextWidthMm,
  getExportPluginByFormat,
  getExportPluginById,
  type CodeRenderer,
  type PrintFontDeclaration,
  type PrintTemplateData,
} from '@worm-print-platform/core'
import {
  MM_TO_PT,
  PdfFontValidationError,
  drawSvgVectorOnPdfPage,
  exportPdfPlugin,
  exportToPdf,
  parseSvgVector,
} from '../index.js'
import { resolveFontUrl } from '../fonts.js'
import { ptToMm } from '../units.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')
const DEMO_TTF_BYTES = new Uint8Array(
  readFileSync(resolve(REPO_ROOT, 'demos/assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf')),
)

const TEST_FONT_URL = 'https://cdn.example.com/fonts/TestFont-Regular.ttf'
const TEST_FONT_DECL: PrintFontDeclaration = {
  family: 'TestFont',
  label: '测试字体',
  aliases: ['微软雅黑', 'Microsoft YaHei'],
  files: [
    { url: TEST_FONT_URL, weight: 400, style: 'normal' },
    { url: 'https://cdn.example.com/fonts/TestFont-Bold.ttf', weight: 700, style: 'normal' },
  ],
}

const mockFontLoader = async () => DEMO_TTF_BYTES

/** 读取页面内容流文本，用于断言矢量绘制位置 */
function readPageContentText(doc: PDFDocument, pageIndex = 0): string {
  const contents = doc.getPage(pageIndex).node.lookup(PDFName.of('Contents'))
  const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : []
  return refs
    .map((ref) => {
      const stream = doc.context.lookup(ref)
      if (stream instanceof PDFContentStream) {
        return Buffer.from(stream.getUnencodedContents()).toString('latin1')
      }
      return stream instanceof PDFRawStream
        ? Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1')
        : ''
    })
    .join('\n')
}

function makeLabelTemplate(): PrintTemplateData {
  return {
    name: '物流标签',
    paperSize: 'LABEL_80X60',
    orientation: 'portrait',
    margins: { top: 4, right: 4, bottom: 4, left: 4 },
    fonts: [TEST_FONT_DECL],
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [
      {
        id: 'txt-code',
        type: 'text',
        options: {
          left: 2,
          top: 2,
          width: 60,
          height: 8,
          formatter: 'ORDER-{orderNo}',
          fontFamily: 'TestFont',
          fontSize: 12,
          fontWeight: 'bold',
        },
      },
      {
        id: 'hline-1',
        type: 'hline',
        options: { left: 2, top: 12, width: 68, height: 1, borderColor: '#000000', borderWidth: 0.75 },
      },
      {
        id: 'bc-1',
        type: 'barcode',
        options: { left: 4, top: 16, width: 64, height: 20, formatter: '{orderNo}', fontFamily: 'TestFont' },
      },
    ],
  }
}

describe('plugin-export-pdf', () => {
  it('import 后自动注册到 core 全局导出注册表', () => {
    expect(getExportPluginById('export-pdf')).toBe(exportPdfPlugin)
    expect(getExportPluginByFormat('pdf')).toBe(exportPdfPlugin)
    expect(exportPdfPlugin.formats).toEqual(['pdf'])
  })

  it('图表元素产出 CHART_UNSUPPORTED 告警且不阻断其余元素导出', async () => {
    const tpl = makeLabelTemplate()
    tpl.elements.push({
      id: 'chart-1',
      type: 'barChart',
      options: {
        left: 2,
        top: 30,
        width: 60,
        height: 20,
        title: 'CHART-TITLE',
        fontFamily: 'TestFont',
        chartOption: { series: [{ type: 'bar', data: [1, 2] }] },
        chartValueFields: ['amount'],
      },
    })

    const res = await exportToPdf(
      { pages: [], template: tpl, printData: { orderNo: 'CHART-1' } },
      { fontLoader: mockFontLoader },
    )

    expect(res.warnings.some(w => w.code === 'CHART_UNSUPPORTED' && w.elementId === 'chart-1')).toBe(true)
    expect(res.warnings.filter(w => w.code === 'CHART_UNSUPPORTED')).toHaveLength(1)
    const loaded = await PDFDocument.load(await res.blob.arrayBuffer())
    expect(loaded.getPageCount()).toBe(1)
  })

  it('未声明字体（即便纯英文）抛出 PdfFontValidationError(FONT_UNDECLARED) 且不产出 PDF', async () => {
    const tpl = makeLabelTemplate()
    tpl.fonts = []
    tpl.elements = [
      {
        id: 'ascii-only',
        type: 'text',
        options: { left: 2, top: 2, width: 50, height: 8, formatter: 'HELLO ASCII', fontFamily: 'Arial' },
      },
    ]

    await expect(
      exportToPdf({ pages: [], template: tpl, printData: {} }, { fontLoader: mockFontLoader }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(PdfFontValidationError)
      const fe = err as PdfFontValidationError
      return fe.issues.some(i => i.code === 'FONT_UNDECLARED' && i.elementId === 'ascii-only')
    })
  })

  it('声明字体仅为相对路径且无 fontBaseUrl 时抛出 FONT_NO_ONLINE_URL', async () => {
    const tpl = makeLabelTemplate()
    tpl.fonts = [{ family: 'TestFont', files: [{ url: '/fonts/test.ttf', weight: 400 }] }]

    await expect(
      exportToPdf({ pages: [], template: tpl, printData: {} }, { fontLoader: mockFontLoader }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(PdfFontValidationError)
      return (err as PdfFontValidationError).issues.some(i => i.code === 'FONT_NO_ONLINE_URL')
    })

    // 传入 fontBaseUrl 后放行
    const res = await exportToPdf(
      { pages: [], template: tpl, printData: { orderNo: 'REL-1' } },
      { fontBaseUrl: 'https://cdn.example.com', fontLoader: mockFontLoader },
    )
    expect(res.pageCount).toBe(1)
  })

  it('相对字体仅传 baseUrl 时按 baseUrl 拼接后加载', async () => {
    const tpl = makeLabelTemplate()
    tpl.fonts = [{ family: 'TestFont', files: [{ url: 'fonts/test.ttf', weight: 400 }] }]
    const loadedUrls: string[] = []
    const fontLoader = async (url: string) => {
      loadedUrls.push(url)
      return DEMO_TTF_BYTES
    }

    const res = await exportToPdf(
      { pages: [], template: tpl, printData: { orderNo: 'REL-2' } },
      { baseUrl: 'https://cdn.example.com/app', fontLoader },
    )

    expect(loadedUrls).toContain('https://cdn.example.com/app/fonts/test.ttf')
    expect(res.pageCount).toBe(1)
  })

  it('逗号分隔的字体栈抛出 FONT_STACK_NOT_SUPPORTED', async () => {
    const tpl = makeLabelTemplate()
    tpl.elements[0]!.options.fontFamily = 'TestFont, Arial, sans-serif'

    await expect(
      exportToPdf(
        { pages: [], template: tpl, printData: {} },
        { fontLoader: mockFontLoader, fontPolicy: 'online-only' },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(PdfFontValidationError)
      return (err as PdfFontValidationError).issues.some(i => i.code === 'FONT_STACK_NOT_SUPPORTED')
    })
  })

  it('在线字体下载失败（404/损坏）抛出 FONT_LOAD_FAILED，绝不静默兜底', async () => {
    const tpl = makeLabelTemplate()
    await expect(
      exportToPdf(
        { pages: [], template: tpl, printData: { orderNo: 'ERR-404' } },
        { fontLoader: async () => { throw new Error('HTTP 404 Not Found') } },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(PdfFontValidationError)
      return (err as PdfFontValidationError).issues.some(i => i.code === 'FONT_LOAD_FAILED')
    })

    await expect(
      exportToPdf(
        { pages: [], template: tpl, printData: { orderNo: 'ERR-BAD' } },
        { fontLoader: async () => new Uint8Array([1, 2, 3, 4]) },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(PdfFontValidationError)
      return (err as PdfFontValidationError).issues.some(i => i.code === 'FONT_LOAD_FAILED')
    })
  })

  it('支持 aliases 解析、字重缺失告警与 strictWeights 阻断', async () => {
    const tpl = makeLabelTemplate()
    tpl.fonts = [{
      family: 'TestFont',
      aliases: ['微软雅黑'],
      files: [{ url: TEST_FONT_URL, weight: 400 }],
    }]
    tpl.elements[0]!.options.fontFamily = '微软雅黑'
    tpl.elements[0]!.options.fontWeight = 'bold'

    const res = await exportToPdf(
      { pages: [], template: tpl, printData: { orderNo: 'ALIAS-1' } },
      { fontLoader: mockFontLoader },
    )
    expect(res.pageCount).toBe(1)
    expect(res.warnings.some(w => w.code === 'FONT_WEIGHT_MISSING')).toBe(true)

    await expect(
      exportToPdf(
        { pages: [], template: tpl, printData: { orderNo: 'ALIAS-1' } },
        { fontLoader: mockFontLoader, strictWeights: true },
      ),
    ).rejects.toBeInstanceOf(PdfFontValidationError)
  })

  it('缺字时默认发出 FONT_GLYPH_MISSING 告警，strictGlyphs=true 时阻断', async () => {
    const tpl = makeLabelTemplate()
    // 使用 ZCOOLQingKeHuangYou 中不存在的私用区字符测试缺字检测
    tpl.elements[0]!.options.formatter = '订单\uE001测试'

    const res = await exportToPdf(
      { pages: [], template: tpl, printData: {} },
      { fontLoader: mockFontLoader },
    )
    expect(res.warnings.some(w => w.code === 'FONT_GLYPH_MISSING')).toBe(true)

    await expect(
      exportToPdf(
        { pages: [], template: tpl, printData: {} },
        { fontLoader: mockFontLoader, strictGlyphs: true },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(PdfFontValidationError)
      return (err as PdfFontValidationError).issues.some(i => i.code === 'FONT_GLYPH_MISSING')
    })
  })

  it('options.htmlToPdf 在字体校验通过后直接接管并复用宿主 pages[].html', async () => {
    const tpl = makeLabelTemplate()
    const hostHtml = '<html><body><section class="print-page">HOST-RENDERED</section></body></html>'
    const htmlToPdf = vi.fn().mockResolvedValue(new Uint8Array([0x25, 0x50, 0x44, 0x46]))

    const res = await exportToPdf(
      {
        pages: [{ html: hostHtml, widthMm: 80, heightMm: 60 }],
        template: tpl,
        printData: {},
      },
      { htmlToPdf },
    )
    expect(htmlToPdf).toHaveBeenCalledTimes(1)
    expect(htmlToPdf.mock.calls[0]![0].html).toContain('HOST-RENDERED')
    expect(res.pageCount).toBe(1)
    expect(res.pageSizesMm).toEqual([{ widthMm: 80, heightMm: 60 }])
  })

  it('按模板纸张精确写入 PDF MediaBox（误差 <= 0.05mm）', async () => {
    const tpl = makeLabelTemplate()
    const codeRenderer: CodeRenderer = {
      render: () => '<svg viewBox="0 0 100 40"><rect x="2" y="0" width="4" height="40" fill="#000"/><rect x="10" y="0" width="6" height="40" fill="#000"/></svg>',
    }

    const res = await exportToPdf(
      { pages: [{ html: '', widthMm: 80, heightMm: 60 }], template: tpl, printData: { orderNo: 'SF123456' } },
      { filename: 'label', layoutMode: 'crop', codeRenderer, fontLoader: mockFontLoader },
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
      { layoutMode: 'a4-tile', tileGapMm: 4, showCropMarks: true, fontLoader: mockFontLoader },
    )

    // 4 张 80x60 标签在 A4(210x297) 上应拼进 1 页 A4
    expect(res.pageCount).toBe(1)
    expect(res.pageSizesMm[0]).toEqual({ widthMm: 210, heightMm: 297 })
    const loaded = await PDFDocument.load(await res.blob.arrayBuffer())
    const { width, height } = loaded.getPage(0)!.getSize()
    expect(Math.abs(width / MM_TO_PT - 210)).toBeLessThanOrEqual(0.1)
    expect(Math.abs(height / MM_TO_PT - 297)).toBeLessThanOrEqual(0.1)
  })

  it('A4 混尺寸拼版发出 MIXED_PAGE_SIZES_TILED 与 PAGE_EXCEEDS_A4 告警并安全缩放', async () => {
    const portraitA4: PrintTemplateData = {
      ...makeLabelTemplate(),
      name: 'A4 纵向页',
      paperSize: 'A4',
      orientation: 'portrait',
      elements: [
        {
          id: 'p-page',
          type: 'text',
          options: { left: 10, top: 10, width: 100, height: 10, formatter: 'PORTRAIT', fontFamily: 'TestFont' },
        },
      ],
    }
    const landscapeA4: PrintTemplateData = {
      ...portraitA4,
      name: 'A4 横向页',
      orientation: 'landscape',
      elements: [
        {
          id: 'l-page',
          type: 'text',
          options: { left: 10, top: 10, width: 100, height: 10, formatter: 'LANDSCAPE', fontFamily: 'TestFont' },
        },
      ],
    }
    const res = await exportToPdf(
      {
        pages: [],
        template: { version: 1, pages: [portraitA4, landscapeA4] } as unknown as PrintTemplateData,
        printData: { orderNo: 'MIX-1' },
      },
      { layoutMode: 'a4-tile', tileGapMm: 4, showCropMarks: false, fontLoader: mockFontLoader },
    )

    expect(res.pageCount).toBe(2)
    expect(res.warnings.some(w => w.code === 'MIXED_PAGE_SIZES_TILED')).toBe(true)
    expect(res.warnings.some(w => w.code === 'PAGE_EXCEEDS_A4')).toBe(true)
  })

  it('parseSvgVector 正确解析条码/二维码 SVG 矢量图元', () => {
    const parsed = parseSvgVector('<svg viewBox="0 0 50 50"><rect x="0" y="0" width="10" height="10" fill="#000"/><path d="M0 0 L10 10" stroke="#000"/></svg>')
    expect(parsed).not.toBeNull()
    expect(parsed!.rects).toHaveLength(1)
    expect(parsed!.paths).toHaveLength(1)
  })

  it('parseSvgVector 应用 <g transform="translate"> 的静区偏移（jsbarcode 输出形态）', () => {
    const svg =
      '<svg viewBox="0 0 143 32"><rect x="0" y="0" width="143" height="32" fill="#ffffff"/>' +
      '<g transform="translate(10, 0)" fill="#000000"><rect x="0" y="0" width="2" height="30"/><rect x="3" y="0" width="1" height="30"/></g></svg>'
    const parsed = parseSvgVector(svg)!
    expect(parsed.rects.map((r) => r.x)).toEqual([0, 10, 13])
    expect(parsed.rects.map((r) => r.fill)).toEqual(['#ffffff', '#000000', '#000000'])
  })

  it('parseSvgVector 累加嵌套 <g translate> 且在 </g> 之后复原', () => {
    const svg =
      '<svg viewBox="0 0 100 100"><g transform="translate(5, 2)">' +
      '<g transform="translate(3, 4)"><rect x="1" y="1" width="2" height="2"/></g>' +
      '<rect x="1" y="1" width="2" height="2"/></g>' +
      '<rect x="1" y="1" width="2" height="2"/></svg>'
    const rects = parseSvgVector(svg)!.rects
    expect(rects.map((r) => [r.x, r.y])).toEqual([
      [9, 7],
      [6, 3],
      [1, 1],
    ])
  })

  it('parseSvgVector 同时继承 <g> 与元素自身的 translate 平移（ECharts 文字定位形态）', () => {
    const svg =
      '<svg viewBox="0 0 100 100">' +
      '<rect x="5" y="6" width="2" height="2" transform="translate(50, 50)"/>' +
      '<g transform="translate(10, 0)"><path d="M0 0 L1 1" transform="translate(7, 7)"/></g></svg>'
    const parsed = parseSvgVector(svg)!
    expect([parsed.rects[0]!.x, parsed.rects[0]!.y]).toEqual([55, 56])
    expect([parsed.paths[0]!.translateX, parsed.paths[0]!.translateY]).toEqual([17, 7])
  })

  it('drawSvgVectorOnPdfPage 按 translate 偏移绘制条区，不压在左静区上', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([200, 60])
    const svg =
      '<svg viewBox="0 0 100 40"><rect x="0" y="0" width="100" height="40" fill="#ffffff"/>' +
      '<g transform="translate(10, 0)"><rect x="0" y="0" width="4" height="30"/></g></svg>'
    drawSvgVectorOnPdfPage(page, svg, 20, 50, 100, 40)
    const text = readPageContentText(doc)
    // 白底：x=20, y=50-40=10；条区：x=20+10=30, y=50-30=20
    expect(text).toMatch(/1 0 0 1 20 10 cm/)
    expect(text).toMatch(/1 0 0 1 30 20 cm/)
  })

  it('大表格（200 行）导出正常分页且通过时间片让出避免长阻塞', async () => {
    const raw = readFileSync(resolve(REPO_ROOT, 'demos/templates/template-purchase-receipt.json'), 'utf8')
    const template = JSON.parse(raw) as PrintTemplateData
    // 为历史示例模板补充在线字体声明与元素字体
    template.fonts = [TEST_FONT_DECL]
    const attachFont = (els?: PrintTemplateData['elements']) => {
      for (const el of els ?? []) {
        const o = el.options as Record<string, any>
        if (el.type === 'table') o.tableDefaultFontFamily = 'TestFont'
        else if (['text', 'longText', 'pageNumber', 'barcode', 'qrcode'].includes(el.type)) {
          o.fontFamily = 'TestFont'
        }
      }
    }
    attachFont(template.header?.elements)
    attachFont(template.elements)
    attachFont(template.footer?.elements)

    const items = Array.from({ length: 200 }, (_, i) => ({
      name: `Item-${i + 1}`,
      spec: 'STD',
      qty: 1,
      price: 10,
      amount: 10,
    }))
    const res = await exportToPdf(
      { pages: [], template, printData: { supplier: { name: 'ACME', address: 'Shanghai' }, items } },
      { chunkBudgetMs: 8, fontLoader: mockFontLoader },
    )
    expect(res.pageCount).toBeGreaterThan(1)
    expect(res.blob.size).toBeGreaterThan(1000)
  })

  it('表头按起始行部分续页重复：纯 Node 回退按起始行扣高，续页只输出第 4 行表头', async () => {
    const template: PrintTemplateData = {
      name: '表头部分续页重复',
      paperSize: 'A4',
      orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      fonts: [TEST_FONT_DECL],
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [{
        id: 'table-1',
        type: 'table',
        options: {
          left: 0, top: 0, width: 100, height: 145,
          tableColWidths: [100],
          tableDefaultFontFamily: 'TestFont',
          tableDefaultFontSize: 10,
          dataSource: 'items',
          tablePagination: { enabled: true },
          tableRows: [
            ...['H1', 'H2', 'H3'].map(text => ({
              id: text, type: 'header', height: 30, repeatOnPage: false,
              cells: [{ id: `c-${text}`, formatter: text }],
            })),
            { id: 'H4', type: 'header', height: 5, repeatOnPage: true, cells: [{ id: 'c-H4', formatter: 'H4' }] },
            { id: 'row', type: 'data', height: 50, cells: [{ id: 'c-data', formatter: '{items.name}' }] },
          ],
        },
      }],
    }
    const printData = { items: Array.from({ length: 8 }, (_, i) => ({ name: `Item-${i + 1}` })) }
    let capturedHtml = ''
    const res = await exportToPdf(
      { pages: [], template, printData },
      {
        htmlToPdf: async ({ html, pageSizesMm }) => {
          capturedHtml = html
          expect(pageSizesMm).toHaveLength(2)
          return new TextEncoder().encode(html)
        },
      },
    )
    expect(res.pageCount).toBe(2)
    const pages = capturedHtml.split('<section class="print-page"').slice(1)
    expect(pages).toHaveLength(2)
    for (const text of ['H1', 'H2', 'H3', 'H4', 'Item-1', 'Item-3']) expect(pages[0]).toContain(text)
    expect(pages[0]).not.toContain('Item-4')
    expect(pages[1]).toContain('H4')
    expect(pages[1]).not.toContain('H1')
    expect(pages[1]).not.toContain('H2')
    expect(pages[1]).not.toContain('H3')
    expect(pages[1]).toContain('Item-4')
    expect(pages[1]).toContain('Item-8')
  })
})

describe('resolveFontUrl 相对字体基址拼接', () => {
  it('按 baseUrl 拼接相对地址，根路径相对地址落到 origin', () => {
    expect(resolveFontUrl('fonts/a.ttf', undefined, 'https://cdn.example.com/app')).toBe(
      'https://cdn.example.com/app/fonts/a.ttf',
    )
    expect(resolveFontUrl('/fonts/a.ttf', undefined, 'https://cdn.example.com/app')).toBe(
      'https://cdn.example.com/fonts/a.ttf',
    )
  })

  it('fontBaseUrl 优先于 baseUrl，绝对地址与无基址时原样保留', () => {
    expect(resolveFontUrl('fonts/a.ttf', 'https://font.example.com/x/', 'https://cdn.example.com')).toBe(
      'https://font.example.com/x/fonts/a.ttf',
    )
    expect(resolveFontUrl('https://cdn.example.com/a.ttf', undefined, 'https://other.example.com')).toBe(
      'https://cdn.example.com/a.ttf',
    )
    expect(resolveFontUrl('/fonts/a.ttf')).toBe('/fonts/a.ttf')
  })
})

describe('SVG 子集解析与绘制（方案 A+：<g fill> 继承 + <text> 条码数字矢量化）', () => {
  it('parseSvgVector 继承 <g> 的 translate 与 fill，并正确解析 <text> 属性、style 简写与 XML 实体', () => {
    const svg = `<svg viewBox="0 0 198 44">
      <g transform="translate(10, 2)" fill="#123456">
        <rect x="0" y="0" width="4" height="30"/>
        <text style="font: 10px &quot;TestFont&quot;" text-anchor="middle" x="89" y="40">221005&amp;0012</text>
      </g>
    </svg>`
    const parsed = parseSvgVector(svg)
    expect(parsed).not.toBeNull()
    expect(parsed!.rects).toEqual([{ x: 10, y: 2, width: 4, height: 30, fill: '#123456' }])
    expect(parsed!.texts).toEqual([
      {
        x: 99,
        y: 42,
        text: '221005&0012',
        fontSize: 10,
        fontFamily: 'TestFont',
        textAnchor: 'middle',
        fill: '#123456',
      },
    ])
  })

  it('带下方数字 <text> 的条码导出 PDF 时正确写入矢量文本（不丢数字）', async () => {
    const tpl = makeLabelTemplate()
    const barcodeSvg = `<svg viewBox="0 0 198 44" width="49.5mm" height="11mm">
      <g transform="translate(10, 0)" fill="#000000">
        <rect x="0" y="0" width="4" height="30"/>
        <text style="font: 10px TestFont" text-anchor="middle" x="89" y="42">SF123456</text>
      </g>
    </svg>`
    const codeRenderer: CodeRenderer = { render: () => barcodeSvg }

    const res = await exportToPdf(
      { pages: [], template: tpl, printData: { orderNo: 'SF123456' } },
      { codeRenderer, fontLoader: mockFontLoader },
    )
    const pdfBytes = new Uint8Array(await res.blob.arrayBuffer())
    const loaded = await PDFDocument.load(pdfBytes)
    expect(loaded.getPageCount()).toBe(1)
    // 解压 PDF 内容流，验证存在 2 处文本绘制指令（1 处标题文本 + 1 处条码下方数字 <text>）
    const contents = loaded.getPage(0).node.Contents()
    let streamText = ''
    if (contents instanceof PDFRawStream) {
      streamText = new TextDecoder('latin1').decode(decodePDFRawStream(contents).decode())
    } else if (contents instanceof PDFArray) {
      streamText = contents.asArray()
        .map((_, idx) => contents.lookup(idx, PDFRawStream))
        .map(s => new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()))
        .join('\n')
    }
    const tjMatches = streamText.match(/\bTj\b/g) ?? []
    expect(tjMatches.length).toBeGreaterThanOrEqual(2)
  })

  it('qrcode 新外观回退路径：背景色/内边距/码值文本进入 PDF 内容流', async () => {
    const mkTemplate = (options: Record<string, unknown> = {}) => ({
      name: '二维码外观',
      paperSize: 'CUSTOM',
      customWidth: 60,
      customHeight: 60,
      orientation: 'portrait',
      margins: { top: 0, right: 0, bottom: 0, left: 0 },
      fonts: [TEST_FONT_DECL],
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [{
        id: 'qr-1',
        type: 'qrcode',
        options: {
          left: 10, top: 10, width: 20, height: 20, formatter: 'QR-1',
          backgroundColor: '#1677ff',
          contentPaddingTop: 2, contentPaddingRight: 2, contentPaddingBottom: 2, contentPaddingLeft: 2,
          qrShowText: true, qrForegroundColor: '#ffffff', fontFamily: 'TestFont', fontSize: 10,
          ...options,
        },
        printElementType: { type: 'qrcode' },
      }],
    }) as unknown as PrintTemplateData
    const codeRenderer: CodeRenderer = {
      render: () => '<svg viewBox="0 0 20 20"><path d="M0 0 L20 0 L20 20 L0 20 Z" fill="#000"/></svg>',
    }
    const run = async (options: Record<string, unknown> = {}) => {
      const res = await exportToPdf(
        { pages: [], template: mkTemplate(options), printData: {} },
        { codeRenderer, fontLoader: mockFontLoader },
      )
      const doc = await PDFDocument.load(new Uint8Array(await res.blob.arrayBuffer()))
      return readPageContentText(doc)
    }
    const withText = await run()
    // 码值文本行进入内容流：白色前景色 + 文本绘制一次；关闭开关后同一模板不画文本
    expect(withText.match(/\bTj\b/g)?.length ?? 0).toBe(1)
    expect(withText).toContain('1 1 1 rg')
    // 背景蓝色矩形（#1677ff）进入内容流
    expect(withText).toMatch(/0\.0862745\d* 0\.4666666\d* 1 rg/)
    const noText = await run({ qrShowText: false })
    expect(noText.match(/\bTj\b/g)?.length ?? 0).toBe(0)

    // 内边距 2mm + 文本行在顶部：文本基线 x 居中于内容盒、y 位于内容盒顶行内（基线 0.88em）
    const textH = ptToMm(10) * 1.2
    const textW = estimateTextWidthMm('QR-1', 10)
    const baselineOffset = Math.min(textH * MM_TO_PT * 0.82, 10 * 0.88)
    const topTm = /1 0 0 1 ([\d.]+) ([\d.]+) Tm/.exec(withText)
    expect(topTm, '应存在文本定位矩阵').toBeTruthy()
    expect(Number(topTm![1])).toBeCloseTo((12 + (16 - textW) / 2) * MM_TO_PT, 2)
    expect(Number(topTm![2])).toBeCloseTo((60 - 12) * MM_TO_PT - baselineOffset, 2)

    const bottom = await run({ qrTextPosition: 'bottom' })
    const bottomTm = /1 0 0 1 ([\d.]+) ([\d.]+) Tm/.exec(bottom)
    expect(bottomTm, '底部文本应有定位矩阵').toBeTruthy()
    expect(Number(bottomTm![2])).toBeCloseTo((60 - (12 + 16 - textH)) * MM_TO_PT - baselineOffset, 2)
  })
})
