import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import {
  estimateTextWidthMm,
  getExportPluginByFormat,
  getExportPluginById,
  type CodeRenderer,
  type PrintFontDeclaration,
  type PrintTemplateData,
} from '@worm-print-platform/core'
import {
  OfdFontValidationError,
  exportOfdPlugin,
  exportToOfd,
  parseSvgVector,
  svgToOfdObjects,
} from '../index.js'
import {
  buildCenterRotationCtm,
  buildRoundedRectAbbreviatedData,
  estimateCharAdvancesMm,
  fmtMm,
} from '../ofd-xml.js'
import { ptToMm } from '../units.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')

// 1x1 PNG 字节
const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
])

const FAKE_TTF_BYTES = new Uint8Array([0, 1, 0, 0, 1, 2, 3, 4])

const TEST_FONT_DECL: PrintFontDeclaration = {
  family: 'SimSun',
  label: '宋体',
  aliases: ['宋体', '微软雅黑'],
  files: [
    { url: 'https://cdn.example.com/fonts/SimSun-Regular.ttf', weight: 400, style: 'normal' },
  ],
}

const mockFontLoader = async () => FAKE_TTF_BYTES

function makeSampleTemplate(withFonts = true): PrintTemplateData {
  return {
    name: '电子凭证',
    paperSize: 'A5',
    orientation: 'landscape',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    fonts: withFonts ? [TEST_FONT_DECL] : [],
    header: {
      height: 10,
      elements: [
        {
          id: 'h-1',
          type: 'text',
          options: { left: 0, top: 0, width: 190, height: 8, formatter: '电子报销凭证', fontSize: 14, fontFamily: 'SimSun' },
        },
      ],
    },
    footer: { height: 0, elements: [] },
    elements: [
      {
        id: 't-1',
        type: 'text',
        options: { left: 0, top: 2, width: 100, height: 8, formatter: '单号：{orderNo}', fontSize: 10, fontFamily: 'SimSun' },
      },
      {
        id: 'l-1',
        type: 'hline',
        options: { left: 0, top: 12, width: 180, height: 1, borderColor: '#333333' },
      },
      {
        id: 'qr-1',
        type: 'qrcode',
        options: { left: 150, top: 15, width: 25, height: 25, formatter: '{orderNo}', fontFamily: 'SimSun' },
      },
    ],
  }
}

function makeBlankTemplate(
  overrides: Partial<PrintTemplateData> = {},
): PrintTemplateData {
  return {
    name: '测试模板',
    paperSize: 'CUSTOM',
    customWidth: 100,
    customHeight: 100,
    orientation: 'portrait',
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [],
    ...overrides,
  }
}

async function unzipOfd(blob: Blob): Promise<Record<string, Uint8Array>> {
  const buf = new Uint8Array(await blob.arrayBuffer())
  return unzipSync(buf)
}

describe('plugin-export-ofd', () => {
  it('import 后自动注册到 core 全局导出注册表', () => {
    expect(getExportPluginById('export-ofd')).toBe(exportOfdPlugin)
    expect(getExportPluginByFormat('ofd')).toBe(exportOfdPlugin)
    expect(exportOfdPlugin.formats).toEqual(['ofd'])
  })

  it('图表元素在回退导出中产出 CHART_UNSUPPORTED 告警且不阻断其他元素', async () => {
    const tpl = makeSampleTemplate()
    tpl.elements.push({
      id: 'chart-1',
      type: 'barChart',
      options: {
        left: 10,
        top: 40,
        width: 80,
        height: 40,
        title: 'CHART-TITLE',
        fontFamily: 'SimSun',
        chartOption: { series: [{ type: 'bar', data: [1, 2] }] },
        chartValueFields: ['amount'],
      },
    })

    const res = await exportToOfd(
      { pages: [], template: tpl, printData: { orderNo: 'CHART-1' } },
      { fontLoader: mockFontLoader },
    )

    expect(res.warnings.some(w => w.code === 'CHART_UNSUPPORTED' && w.elementId === 'chart-1')).toBe(true)
    expect(res.warnings.filter(w => w.code === 'CHART_UNSUPPORTED')).toHaveLength(1)

    const files = await unzipOfd(res.blob)
    const page0 = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    expect(page0).toContain('电子报销凭证')
  })

  it('整页位图模式下图表元素可正常出图，不发 CHART_UNSUPPORTED 告警', async () => {
    const tpl = makeSampleTemplate()
    tpl.elements.push({
      id: 'chart-1',
      type: 'barChart',
      options: {
        left: 10,
        top: 40,
        width: 80,
        height: 40,
        fontFamily: 'SimSun',
        chartOption: { series: [{ type: 'bar', data: [1, 2] }] },
      },
    })

    const res = await exportToOfd(
      { pages: [{ html: '', widthMm: 210, heightMm: 148 }], template: tpl, printData: {} },
      {
        renderMode: 'bitmap',
        fontLoader: mockFontLoader,
        renderPageToBitmap: async () => ({ bytes: TINY_PNG, format: 'png' }),
      },
    )

    expect(res.warnings.some(w => w.code === 'CHART_UNSUPPORTED')).toBe(false)
    expect(res.warnings.some(w => w.code === 'BITMAP_FALLBACK_USED')).toBe(true)
  })

  it('分页结果映射为标准 GB/T 33190 OFD 容器，页面尺寸与矢量对象精确一致', async () => {
    const tpl = makeSampleTemplate()
    const codeRenderer: CodeRenderer = {
      render: () => '<svg viewBox="0 0 20 20"><rect x="0" y="0" width="5" height="5" fill="#000"/><rect x="10" y="10" width="5" height="5" fill="#000"/></svg>',
    }

    const res = await exportToOfd(
      { pages: [{ html: '', widthMm: 210, heightMm: 148 }], template: tpl, printData: { orderNo: 'OFD-2026-001' } },
      {
        filename: '电子凭证',
        fonts: { SimSun: { bytes: FAKE_TTF_BYTES, format: 'ttf' } },
        codeRenderer,
      },
    )

    expect(res.filename).toBe('电子凭证.ofd')
    expect(res.pageCount).toBe(1)
    expect(res.pageSizesMm[0]).toEqual({ widthMm: 210, heightMm: 148 })

    const files = await unzipOfd(res.blob)
    expect(files['OFD.xml']).toBeDefined()
    expect(files['Doc_0/Document.xml']).toBeDefined()
    expect(files['Doc_0/PublicRes.xml']).toBeDefined()
    expect(files['Doc_0/DocumentRes.xml']).toBeDefined()
    expect(files['Doc_0/Signs/Signatures.xml']).toBeDefined()
    expect(files['Doc_0/Pages/Page_0/Content.xml']).toBeDefined()

    const ofdXml = strFromU8(files['OFD.xml']!)
    expect(ofdXml).toContain('http://www.ofdspec.org/2016')
    expect(ofdXml).toContain('Doc_0/Document.xml')

    const pubRes = strFromU8(files['Doc_0/PublicRes.xml']!)
    expect(pubRes).toContain('FontName="SimSun"')
    expect(pubRes).toContain('<ofd:FontFile>')

    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    expect(pageXml).toContain('<ofd:PhysicalBox>0 0 210 148</ofd:PhysicalBox>')
    expect(pageXml).toContain('<ofd:TextObject')
    expect(pageXml).toContain('电子报销凭证')
    expect(pageXml).toContain('单号：OFD-2026-001')
    expect(pageXml).toContain('<ofd:PathObject')
  })

  it('checkboxLabel 纯方框模式：方框与勾都进入 OFD，borderStyle:none 时只剩勾', async () => {
    const checkbox = (options: Record<string, unknown>) => makeBlankTemplate({
      elements: [{
        id: 'cb-1',
        type: 'checkboxLabel',
        options: { left: 10, top: 10, width: 5, height: 5, checked: true, checkedStyle: 'check', borderWidth: 0.75, borderColor: '#333', ...options },
        printElementType: { type: 'checkboxLabel' },
      }],
    })
    const exportXml = async (options: Record<string, unknown>): Promise<string> => {
      const res = await exportToOfd({ pages: [{ html: '' }], template: checkbox(options), printData: {} })
      const files = await unzipOfd(res.blob)
      return strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    }
    const withBox = await exportXml({})
    expect((withBox.match(/<ofd:PathObject/g) ?? []).length).toBeGreaterThanOrEqual(2)
    const withoutBox = await exportXml({ borderStyle: 'none' })
    expect((withoutBox.match(/<ofd:PathObject/g) ?? []).length).toBe(1)
  })

  it('checkboxLabel 复合模式：方框、勾与标签文本都进入 OFD', async () => {
    const tpl = makeBlankTemplate({
      fonts: [TEST_FONT_DECL],
      elements: [{
        id: 'cb-2',
        type: 'checkboxLabel',
        options: { left: 10, top: 10, width: 20, height: 5, checked: true, checkedStyle: 'cross', formatter: '签名', fontFamily: 'SimSun', borderWidth: 0.75, borderColor: '#333' },
        printElementType: { type: 'checkboxLabel' },
      }],
    })
    const res = await exportToOfd(
      { pages: [{ html: '' }], template: tpl, printData: {} },
      { fonts: { SimSun: { bytes: FAKE_TTF_BYTES, format: 'ttf' } } },
    )
    const files = await unzipOfd(res.blob)
    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    expect((pageXml.match(/<ofd:PathObject/g) ?? []).length).toBeGreaterThanOrEqual(2)
    expect(pageXml).toContain('签名')
  })

  it('checkboxLabel 显式边长：方框按 checkboxSize 收窄，不再跟容器高度', async () => {
    const tpl = makeBlankTemplate({
      fonts: [TEST_FONT_DECL],
      elements: [{
        id: 'cb-3',
        type: 'checkboxLabel',
        options: {
          left: 10, top: 10, width: 20, height: 8, checked: true, formatter: '签名',
          fontFamily: 'SimSun', borderWidth: 0.75, borderColor: '#333', checkboxSize: 3,
        },
        printElementType: { type: 'checkboxLabel' },
      }],
    })
    const res = await exportToOfd(
      { pages: [{ html: '' }], template: tpl, printData: {} },
      { fonts: { SimSun: { bytes: FAKE_TTF_BYTES, format: 'ttf' } } },
    )
    const files = await unzipOfd(res.blob)
    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    // 方框矩形与勾都是 PathObject，方框边长应为 3 且垂直居中（不再是旧的 8×8）
    const boundaries = pageXml.match(/Boundary="[^"]+"/g) ?? []
    expect(boundaries).toContain('Boundary="10 12.5 3 3"')
    expect(boundaries.some(b => b.endsWith(' 8 8"'))).toBe(false)
  })

  it('checkboxLabel 新口径：boxBorderStyle:none 直写即不画方框，只剩勾', async () => {
    const tpl = makeBlankTemplate({
      elements: [{
        id: 'cb-4',
        type: 'checkboxLabel',
        options: { left: 10, top: 10, width: 5, height: 5, checked: true, boxBorderWidth: 0.75, boxBorderStyle: 'none' },
        printElementType: { type: 'checkboxLabel' },
      }],
    })
    const res = await exportToOfd({ pages: [{ html: '' }], template: tpl, printData: {} })
    const files = await unzipOfd(res.blob)
    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    expect((pageXml.match(/<ofd:PathObject/g) ?? []).length).toBe(1)
  })

  it('checkboxLabel 背景归属：backgroundColor 铺元素盒，boxBackgroundColor 只画方框', async () => {
    const tpl = makeBlankTemplate({
      elements: [{
        id: 'cb-5',
        type: 'checkboxLabel',
        options: {
          left: 10, top: 10, width: 8, height: 5, checked: false, formatter: '',
          checkboxSize: 3, backgroundColor: '#ff0000', boxBackgroundColor: '#00ff00',
        },
        printElementType: { type: 'checkboxLabel' },
      }],
    })
    const res = await exportToOfd({ pages: [{ html: '' }], template: tpl, printData: {} })
    const files = await unzipOfd(res.blob)
    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    // 元素背景矩形铺满 8×5 元素盒；方框背景矩形是 3×3 正方形且垂直居中
    expect(pageXml).toContain('Boundary="10 10 8 5"')
    expect(pageXml).toContain('FillColor Value="255 0 0"')
    expect(pageXml).toContain('Boundary="10 11 3 3"')
    expect(pageXml).toContain('FillColor Value="0 255 0"')
  })

  it('text 内容内边距：回退导出把文本盒收进内容盒', async () => {
    const tpl = makeBlankTemplate({
      fonts: [TEST_FONT_DECL],
      elements: [{
        id: 'txt-pad',
        type: 'text',
        options: {
          left: 10, top: 10, width: 20, height: 8, formatter: 'AB', fontSize: 10, fontFamily: 'SimSun',
          contentPaddingTop: 2, contentPaddingRight: 4, contentPaddingLeft: 3,
        },
        printElementType: { type: 'text' },
      }],
    })
    const res = await exportToOfd(
      { pages: [{ html: '' }], template: tpl, printData: {} },
      { fonts: { SimSun: { bytes: FAKE_TTF_BYTES, format: 'ttf' } } },
    )
    const files = await unzipOfd(res.blob)
    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    // x 10+3、y 10+2，宽 20-3-4=13
    expect(pageXml).toContain('Boundary="13 12 13 ')
    expect(pageXml).not.toContain('Boundary="10 10 20 ')
  })

  it('qrcode 新外观：背景铺元素盒、内边距收缩码区并 contain 居中', async () => {
    const tpl = makeBlankTemplate({
      fonts: [TEST_FONT_DECL],
      elements: [{
        id: 'qr-pad',
        type: 'qrcode',
        options: {
          left: 10, top: 10, width: 20, height: 20, formatter: 'QR-1', fontFamily: 'SimSun',
          backgroundColor: '#1677ff',
          contentPaddingTop: 2, contentPaddingRight: 2, contentPaddingBottom: 2, contentPaddingLeft: 2,
        },
        printElementType: { type: 'qrcode' },
      }],
    })
    const codeRenderer: CodeRenderer = {
      render: () => '<svg viewBox="0 0 20 20"><rect x="0" y="0" width="20" height="20" fill="#000"/></svg>',
    }
    const res = await exportToOfd(
      { pages: [{ html: '' }], template: tpl, printData: {} },
      { codeRenderer, fonts: { SimSun: { bytes: FAKE_TTF_BYTES, format: 'ttf' } } },
    )
    const files = await unzipOfd(res.blob)
    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    // 背景矩形铺满 20×20 元素盒；码面收进四边 2mm 内容盒（16×16 居中铺满）
    expect(pageXml).toContain('Boundary="10 10 20 20"')
    expect(pageXml).toContain('FillColor Value="22 119 255"')
    expect(pageXml).toContain('Boundary="12 12 16 16"')
  })

  it('qrcode 码值文本：默认顶部、可设底部，颜色随前景色且码区让出文本行', async () => {
    const fontSizePt = 10
    const textH = ptToMm(fontSizePt) * 1.2
    const size = 20 - textH
    const textW = estimateTextWidthMm('QR-1', fontSizePt)
    const textX = fmtMm(10 + (20 - textW) / 2)
    const mk = (options: Record<string, unknown> = {}) => makeBlankTemplate({
      fonts: [TEST_FONT_DECL],
      elements: [{
        id: 'qr-text',
        type: 'qrcode',
        options: {
          left: 10, top: 10, width: 20, height: 20, formatter: 'QR-1',
          qrShowText: true, qrForegroundColor: '#ffffff', fontFamily: 'SimSun', fontSize: fontSizePt,
          ...options,
        },
        printElementType: { type: 'qrcode' },
      }],
    })
    const codeRenderer: CodeRenderer = {
      render: () => '<svg viewBox="0 0 20 20"><rect x="0" y="0" width="20" height="20" fill="#ffffff"/></svg>',
    }
    const exportXml = async (options: Record<string, unknown> = {}) => {
      const res = await exportToOfd(
        { pages: [{ html: '' }], template: mk(options), printData: {} },
        { codeRenderer, fonts: { SimSun: { bytes: FAKE_TTF_BYTES, format: 'ttf' } } },
      )
      const files = await unzipOfd(res.blob)
      return strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    }
    const top = await exportXml()
    expect(top).toContain(`Boundary="${textX} 10 20 ${fmtMm(textH)}"`)
    expect(top).toContain('>QR-1</ofd:TextCode>')
    expect(top).toContain('FillColor Value="255 255 255"')
    expect(top).toContain(`Boundary="${fmtMm(10 + textH / 2)} ${fmtMm(10 + textH)} ${fmtMm(size)} ${fmtMm(size)}"`)

    const bottom = await exportXml({ qrTextPosition: 'bottom' })
    expect(bottom).toContain(`Boundary="${textX} ${fmtMm(10 + 20 - textH)} 20 ${fmtMm(textH)}"`)
    expect(bottom).toContain(`Boundary="${fmtMm(10 + textH / 2)} 10 ${fmtMm(size)} ${fmtMm(size)}"`)
  })

  it('checkboxLabel 复合模式 + 内边距：方框与标签整体落在内容盒内', async () => {
    const tpl = makeBlankTemplate({
      fonts: [TEST_FONT_DECL],
      elements: [{
        id: 'cb-pad-1',
        type: 'checkboxLabel',
        options: {
          left: 10, top: 10, width: 20, height: 8, checked: true, formatter: '签名',
          fontFamily: 'SimSun', checkboxSize: 3,
          contentPaddingTop: 1, contentPaddingRight: 1, contentPaddingBottom: 1, contentPaddingLeft: 2,
        },
        printElementType: { type: 'checkboxLabel' },
      }],
    })
    const res = await exportToOfd(
      { pages: [{ html: '' }], template: tpl, printData: {} },
      { fonts: { SimSun: { bytes: FAKE_TTF_BYTES, format: 'ttf' } } },
    )
    const files = await unzipOfd(res.blob)
    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    // 内容盒 x=12、y=11、高=6；方框 3×3 在内容盒内垂直居中
    expect(pageXml).toContain('Boundary="12 12.5 3 3"')
    expect(pageXml).not.toContain('Boundary="10 12.5 3 3"')
  })

  it('checkboxLabel 纯方框 + 内边距：方框下沉占满内容盒，元素背景仍铺满元素盒', async () => {
    const tpl = makeBlankTemplate({
      elements: [{
        id: 'cb-pad-2',
        type: 'checkboxLabel',
        options: {
          left: 10, top: 10, width: 8, height: 5, checked: true, formatter: '',
          boxBorderWidth: 0.75, boxBorderColor: '#333',
          backgroundColor: '#ff0000',
          contentPaddingTop: 0.5, contentPaddingLeft: 1,
        },
        printElementType: { type: 'checkboxLabel' },
      }],
    })
    const res = await exportToOfd({ pages: [{ html: '' }], template: tpl, printData: {} })
    const files = await unzipOfd(res.blob)
    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    // 内容盒 = 8-1 宽 × 5-0.5 高
    expect(pageXml).toContain('Boundary="11 10.5 7 4.5"')
    expect(pageXml).toContain('Boundary="10 10 8 5"')
    expect(pageXml).toContain('FillColor Value="255 0 0"')
  })

  it('严格字体声明校验：未声明字体抛出 OfdFontValidationError(FONT_UNDECLARED) 且不产出 OFD', async () => {
    const tpl = makeSampleTemplate(false)
    await expect(
      exportToOfd({ pages: [{ html: '' }], template: tpl, printData: { orderNo: 'X1' } }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(OfdFontValidationError)
      const fe = err as OfdFontValidationError
      return fe.issues.some(i => i.code === 'FONT_UNDECLARED' && i.elementId === 'h-1')
    })
  })

  it('严格字体声明校验：在线字体加载失败抛出 OfdFontValidationError(FONT_LOAD_FAILED)', async () => {
    const tpl = makeSampleTemplate(true)
    await expect(
      exportToOfd(
        { pages: [{ html: '' }], template: tpl, printData: { orderNo: 'ERR-1' } },
        {
          fontLoader: async () => {
            throw new Error('404 Not Found')
          },
        },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(OfdFontValidationError)
      const fe = err as OfdFontValidationError
      return fe.issues.some(i => i.code === 'FONT_LOAD_FAILED' && i.fontFamily === 'SimSun')
    })
  })

  it('字体别名 aliases 映射解析与自动在线加载嵌入', async () => {
    const tpl = makeSampleTemplate(true)
    tpl.elements[0]!.options.fontFamily = '微软雅黑'
    const res = await exportToOfd(
      { pages: [{ html: '' }], template: tpl, printData: { orderNo: 'ALIAS-1' } },
      { fontLoader: mockFontLoader },
    )
    const files = await unzipOfd(res.blob)
    const pubRes = strFromU8(files['Doc_0/PublicRes.xml']!)
    expect(pubRes).toContain('FontName="SimSun"')
    expect(strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)).toContain('单号：ALIAS-1')
  })

  it('缺字告警分支：字体缺少字形时必须产出 MISSING_GLYPH 告警且不静默替换；strictGlyphs=true 时阻断', async () => {
    const tpl = makeSampleTemplate(true)
    const supported = new Set(['电', '子', '报', '销', '单', '号', '：', 'A', '1'])

    const res = await exportToOfd(
      { pages: [{ html: '' }], template: tpl, printData: { orderNo: 'A1' } },
      {
        fonts: {
          SimSun: { bytes: FAKE_TTF_BYTES, format: 'ttf', supportedChars: supported },
        },
      },
    )

    const missing = res.warnings.find(w => w.code === 'MISSING_GLYPH')
    expect(missing).toBeDefined()
    expect(missing!.fontFamily).toBe('SimSun')
    expect(missing!.missingChars).toContain('凭')
    expect(missing!.missingChars).toContain('证')

    await expect(
      exportToOfd(
        { pages: [{ html: '' }], template: tpl, printData: { orderNo: 'A1' } },
        {
          strictGlyphs: true,
          fonts: {
            SimSun: { bytes: FAKE_TTF_BYTES, format: 'ttf', supportedChars: supported },
          },
        },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(OfdFontValidationError)
      return (err as OfdFontValidationError).issues.some(i => i.code === 'FONT_GLYPH_MISSING')
    })
  })

  it('方案 A+ SVG 子集矢量化：支持 <g transform="translate"> 继承与 <text> 条码数字写入 OFD', async () => {
    const barcodeSvg = `<svg viewBox="0 0 120 40"><g transform="translate(10, 4)" fill="#111111"><rect x="0" y="0" width="4" height="24"/><rect x="8" y="0" width="2" height="24"/><text x="50" y="34" font-size="10" text-anchor="middle">690123456</text></g></svg>`
    const parsed = parseSvgVector(barcodeSvg)
    expect(parsed).not.toBeNull()
    expect(parsed!.rects).toHaveLength(2)
    expect(parsed!.rects[0]).toMatchObject({ x: 10, y: 4, width: 4, height: 24 })
    expect(parsed!.texts).toHaveLength(1)
    expect(parsed!.texts[0]).toMatchObject({ text: '690123456', x: 60, y: 38, textAnchor: 'middle' })

    const tpl = makeSampleTemplate(true)
    const res = await exportToOfd(
      { pages: [{ html: '' }], template: tpl, printData: { orderNo: '690123456' } },
      {
        fontLoader: mockFontLoader,
        codeRenderer: { render: () => barcodeSvg },
      },
    )
    const files = await unzipOfd(res.blob)
    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    expect(pageXml).toContain('690123456')
    expect(pageXml).toContain('<ofd:PathObject')
  })

  it('SVG <path> 转为 OFD PathObject：对象局部坐标、闭合 C 命令与描边', () => {
    const svg = '<svg viewBox="0 0 100 100"><path d="M10 10 L50 10 L50 50 Z" fill="#ff0000" stroke="#000000" stroke-width="2"/></svg>'
    let id = 1
    const objects = svgToOfdObjects(svg, { xMm: 20, yMm: 30, widthMm: 50, heightMm: 50 }, () => id++)
    expect(objects).toHaveLength(1)
    const path = objects[0]!
    expect(path.kind).toBe('path')
    if (path.kind !== 'path') return
    // AbbreviatedData 为对象相对 Boundary 的局部坐标：缩放 0.5，不叠加元素页面原点
    expect(path.abbreviatedData).toContain('M 5 5')
    expect(path.abbreviatedData).toContain('L 25 5')
    expect(path.abbreviatedData).toContain('L 25 25')
    expect(path.abbreviatedData.trim().endsWith('C')).toBe(true)
    expect(path.fillColorRgb).toEqual([255, 0, 0])
    expect(path.strokeColorRgb).toEqual([0, 0, 0])
    expect(path.lineWidthMm).toBeCloseTo(1, 3)
    expect(path.fill).toBe(true)
    expect(path.stroke).toBe(true)
  })

  it('SVG 圆弧 A 指令转三次贝塞尔 B 并保留路径（不落成 A 指令）', () => {
    const svg = '<svg viewBox="0 0 100 100"><path d="M0 50 A50 50 0 1 1 100 50" fill="none" stroke="#123456" stroke-width="1"/></svg>'
    let id = 1
    const objects = svgToOfdObjects(svg, { xMm: 10, yMm: 20, widthMm: 40, heightMm: 40 }, () => id++)
    expect(objects).toHaveLength(1)
    const path = objects[0]!
    if (path.kind !== 'path') return
    expect(path.fill).toBe(false)
    expect(path.fillColorRgb).toBeUndefined()
    expect(path.abbreviatedData).not.toMatch(/[AQ]\s/)
    expect(path.abbreviatedData).toContain('B ')
    expect(path.abbreviatedData).toContain('M 0 20')
    expect(path.strokeColorRgb).toEqual([18, 52, 86])
    expect(path.lineWidthMm).toBeCloseTo(0.4, 3)
  })

  it('整页位图回退开关：启用 fallbackToBitmap 后写入整页 ImageObject', async () => {
    const tpl = makeSampleTemplate(true)
    const res = await exportToOfd(
      { pages: [{ html: '<div>complex css</div>', widthMm: 210, heightMm: 148 }], template: tpl, printData: { orderNo: 'BMP-1' } },
      {
        fontLoader: mockFontLoader,
        fallbackToBitmap: true,
        renderPageToBitmap: () => ({ bytes: TINY_PNG, format: 'png' }),
      },
    )

    expect(res.warnings.some(w => w.code === 'BITMAP_FALLBACK_USED')).toBe(true)
    const files = await unzipOfd(res.blob)
    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    expect(pageXml).toContain('<ofd:ImageObject')
    expect(pageXml).not.toContain('<ofd:TextObject')
    expect(strFromU8(files['Doc_0/DocumentRes.xml']!)).toContain('Format="PNG"')
  })

  it('元素边框与线条宽度按 pt 转换为 mm 写入 LineWidth', async () => {
    const template = makeBlankTemplate({
      elements: [
        {
          id: 'rect-1',
          type: 'rect',
          options: {
            left: 0,
            top: 0,
            width: 20,
            height: 20,
            borderWidth: 10,
            borderColor: '#000000',
          },
        },
        {
          id: 'line-1',
          type: 'hline',
          options: {
            left: 0,
            top: 30,
            width: 20,
            height: 1,
            lineWidth: 10,
            borderColor: '#000000',
          },
        },
      ],
    })

    const res = await exportToOfd(
      { pages: [{ html: '', widthMm: 100, heightMm: 100 }], template, printData: {} },
    )
    const files = await unzipOfd(res.blob)
    const pageXml = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    const lineWidths = [...pageXml.matchAll(/LineWidth="([^"]+)"/g)].map(match => match[1])

    expect(lineWidths).toEqual(['3.528', '3.528'])
  })

  it('混纸型宿主分页结果的 CommonData 页区按最大页面尺寸写入', async () => {
    const template = makeBlankTemplate()
    const res = await exportToOfd(
      {
        pages: [
          { html: '<div class="print-page"></div>', widthMm: 100, heightMm: 100 },
          { html: '<div class="print-page"></div>', widthMm: 210, heightMm: 297 },
        ],
        template,
        printData: {},
      },
      {
        fallbackToBitmap: true,
        renderPageToBitmap: () => ({ bytes: TINY_PNG, format: 'png' }),
      },
    )
    const files = await unzipOfd(res.blob)
    const documentXml = strFromU8(files['Doc_0/Document.xml']!)

    expect(documentXml).toContain('<ofd:PhysicalBox>0 0 210 297</ofd:PhysicalBox>')
    expect(strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!))
      .toContain('<ofd:PhysicalBox>0 0 100 100</ofd:PhysicalBox>')
    expect(strFromU8(files['Doc_0/Pages/Page_1/Content.xml']!))
      .toContain('<ofd:PhysicalBox>0 0 210 297</ofd:PhysicalBox>')
  })

  it('Document 的 MaxUnitID 等于容器内实际分配的最大 ID', async () => {
    const template = makeSampleTemplate(true)
    const res = await exportToOfd(
      { pages: [{ html: '', widthMm: 210, heightMm: 148 }], template, printData: { orderNo: 'ID-1' } },
      { fontLoader: mockFontLoader },
    )
    const files = await unzipOfd(res.blob)
    const documentXml = strFromU8(files['Doc_0/Document.xml']!)
    const declaredMax = Number(documentXml.match(/<ofd:MaxUnitID>(\d+)<\/ofd:MaxUnitID>/)?.[1])
    const allocatedIds = Object.values(files)
      .map(bytes => strFromU8(bytes))
      .flatMap(xml => [...xml.matchAll(/\bID="(\d+)"/g)].map(match => Number(match[1])))

    expect(declaredMax).toBe(Math.max(...allocatedIds))
  })

  it('真实模板 demos/templates/template-purchase-receipt.json 绑定在线字体后导出 OFD 验证', async () => {
    const raw = readFileSync(resolve(REPO_ROOT, 'demos/templates/template-purchase-receipt.json'), 'utf8')
    const template = JSON.parse(raw) as PrintTemplateData
    template.fonts = [TEST_FONT_DECL]
    for (const group of [template.header?.elements ?? [], template.elements ?? [], template.footer?.elements ?? []]) {
      for (const el of group) {
        if (!el.options.fontFamily) el.options.fontFamily = 'SimSun'
      }
    }
    const printData = {
      supplier: { name: '测试供应商', address: '北京海淀' },
      items: [
        { name: '主板', spec: 'ATX', qty: 1, price: 500, amount: 500 },
      ],
    }

    const res = await exportToOfd(
      { pages: [], template, printData },
      { filename: '采购收货单', fontLoader: mockFontLoader },
    )
    expect(res.filename).toBe('采购收货单.ofd')
    expect(res.pageCount).toBeGreaterThanOrEqual(1)
    expect(res.pageSizesMm[0]).toEqual({ widthMm: 210, heightMm: 148 })

    const files = await unzipOfd(res.blob)
    const page0 = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    expect(page0).toContain('采购收货单')
    expect(page0).toContain('测试供应商')
  })

  it('表头按起始行部分续页重复：纯 Node 回退按起始行扣高，分页页数正确', async () => {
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
          tableDefaultFontFamily: 'SimSun',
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
    const res = await exportToOfd({ pages: [], template, printData }, { fontLoader: mockFontLoader })
    // 若仍按前 1 行（30mm）而非第 4 行（5mm）扣减续页表头高度，8 条明细会拆成 3 页
    expect(res.pageCount).toBe(2)
    expect(res.pageSizesMm).toHaveLength(2)
    const files = await unzipOfd(res.blob)
    expect(files['Doc_0/Pages/Page_0/Content.xml']).toBeDefined()
    expect(files['Doc_0/Pages/Page_1/Content.xml']).toBeDefined()
  })

  it('回归守卫：SVG <rect> 路径闭合操作符必须为 C（严禁输出无参 B）且 PublicRes 带 Charset="unicode"', async () => {
    const objs = svgToOfdObjects(
      '<svg viewBox="0 0 20 10"><rect x="0" y="0" width="4" height="10" fill="#000"/><rect x="6" y="0" width="2" height="10" fill="#000"/></svg>',
      { xMm: 0, yMm: 0, widthMm: 20, heightMm: 10 },
      (() => { let id = 1; return () => id++ })(),
    )
    expect(objs).toHaveLength(1)
    const pathObj = objs[0]!
    expect(pathObj.kind).toBe('path')
    if (pathObj.kind === 'path') {
      expect(pathObj.abbreviatedData).toMatch(/\bC\b/)
      expect(pathObj.abbreviatedData).not.toMatch(/\bB(\s+[MLQBAC]|$)/)
    }

    const tpl = makeSampleTemplate(true)
    const res = await exportToOfd({ pages: [{ html: '' }], template: tpl, printData: { orderNo: 'CS-1' } }, { fontLoader: mockFontLoader })
    const files = await unzipOfd(res.blob)
    expect(strFromU8(files['Doc_0/PublicRes.xml']!)).toContain('Charset="unicode"')
  })

  it('码点级 DeltaX 与几何辅助：代理对不拆半、圆角使用 B+C、旋转生成 CTM', () => {
    const advances = estimateCharAdvancesMm('A𠀀中', 4)
    expect(advances).toHaveLength(2)
    expect(advances![0]).toBe(2)
    expect(advances![1]).toBe(4)

    const rr = buildRoundedRectAbbreviatedData(20, 10, 3)
    expect(rr).toContain(' B ')
    expect(rr.trim().endsWith(' C')).toBe(true)

    const ctm90 = buildCenterRotationCtm(90, 20, 10)
    expect(ctm90).toBeDefined()
    expect(Math.abs(ctm90![0])).toBeLessThan(1e-6)
    expect(ctm90![1]).toBeCloseTo(1, 5)
    expect(buildCenterRotationCtm(0, 20, 10)).toBeUndefined()
  })

  it('内置 TTF cmap 缺字自动检测：不传外部 fontGlyphChecker 也能检出 MISSING_GLYPH 并支持 strictGlyphs 阻断', async () => {
    const realTtfBytes = new Uint8Array(
      readFileSync(resolve(REPO_ROOT, 'demos/assets/fonts/ZCOOLKuaiLe-Regular.ttf')),
    )
    const tpl = makeBlankTemplate({
      fonts: [
        {
          family: 'ZCOOL KuaiLe',
          files: [{ url: 'https://cdn.example.com/ZCOOLKuaiLe-Regular.ttf', weight: 400 }],
        },
      ],
      elements: [
        {
          id: 't-cmap',
          type: 'text',
          options: { left: 2, top: 2, width: 80, height: 10, formatter: '测试𠀀缺字', fontFamily: 'ZCOOL KuaiLe', fontSize: 12 },
        },
      ],
    })

    const res = await exportToOfd(
      { pages: [], template: tpl, printData: {} },
      { fontLoader: async () => realTtfBytes },
    )
    const missing = res.warnings.find(w => w.code === 'MISSING_GLYPH')
    expect(missing).toBeDefined()
    expect(missing!.missingChars).toContain('𠀀')

    await expect(
      exportToOfd(
        { pages: [], template: tpl, printData: {} },
        { fontLoader: async () => realTtfBytes, strictGlyphs: true },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(OfdFontValidationError)
      return (err as OfdFontValidationError).issues.some(i => i.code === 'FONT_GLYPH_MISSING')
    })
  })
})
