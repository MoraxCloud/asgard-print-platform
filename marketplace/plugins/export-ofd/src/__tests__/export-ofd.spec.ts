import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import {
  getExportPluginByFormat,
  getExportPluginById,
  type CodeRenderer,
  type PrintTemplateData,
} from '@worm-print-platform/core'
import { exportOfdPlugin, exportToOfd } from '../index.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')

// 1x1 PNG 字节
const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
])

function makeSampleTemplate(): PrintTemplateData {
  return {
    name: '电子凭证',
    paperSize: 'A5',
    orientation: 'landscape',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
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
        options: { left: 150, top: 15, width: 25, height: 25, formatter: '{orderNo}' },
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

  it('分页结果映射为标准 GB/T 33190 OFD 容器，页面尺寸与矢量对象精确一致', async () => {
    const tpl = makeSampleTemplate()
    const codeRenderer: CodeRenderer = {
      render: () => '<svg viewBox="0 0 20 20"><rect x="0" y="0" width="5" height="5" fill="#000"/><rect x="10" y="10" width="5" height="5" fill="#000"/></svg>',
    }
    const fakeFontBytes = new Uint8Array([0, 1, 0, 0, 1, 2, 3, 4])

    const res = await exportToOfd(
      { pages: [{ html: '', widthMm: 210, heightMm: 148 }], template: tpl, printData: { orderNo: 'OFD-2026-001' } },
      {
        filename: '电子凭证',
        fonts: { SimSun: { bytes: fakeFontBytes, format: 'ttf' } },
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

  it('缺字告警分支：字体缺少字形时必须产出 MISSING_GLYPH 告警且不静默替换', async () => {
    const tpl = makeSampleTemplate()
    const supported = new Set(['电', '子', '报', '销', '单', '号', '：', 'A', '1'])

    const res = await exportToOfd(
      { pages: [{ html: '' }], template: tpl, printData: { orderNo: 'A1' } },
      {
        fonts: {
          SimSun: { bytes: new Uint8Array([1, 2, 3]), format: 'ttf', supportedChars: supported },
        },
      },
    )

    const missing = res.warnings.find(w => w.code === 'MISSING_GLYPH')
    expect(missing).toBeDefined()
    expect(missing!.fontFamily).toBe('SimSun')
    // 「凭证」不在 supportedChars 中
    expect(missing!.missingChars).toContain('凭')
    expect(missing!.missingChars).toContain('证')
  })

  it('未嵌入中文字体时产出 FONT_NOT_EMBEDDED 告警', async () => {
    const tpl = makeSampleTemplate()
    const res = await exportToOfd(
      { pages: [{ html: '' }], template: tpl, printData: { orderNo: 'X1' } },
    )
    expect(res.warnings.some(w => w.code === 'FONT_NOT_EMBEDDED' && w.fontFamily === 'SimSun')).toBe(true)
  })

  it('整页位图回退开关：启用 fallbackToBitmap 后写入整页 ImageObject', async () => {
    const tpl = makeSampleTemplate()
    const res = await exportToOfd(
      { pages: [{ html: '<div>complex css</div>', widthMm: 210, heightMm: 148 }], template: tpl, printData: { orderNo: 'BMP-1' } },
      {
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

  it('混纸型文档的 CommonData 页区按最大页面尺寸写入', async () => {
    const template = {
      version: 1 as const,
      pages: [
        makeBlankTemplate(),
        makeBlankTemplate({
          name: '第二页',
          paperSize: 'A4',
          customWidth: undefined,
          customHeight: undefined,
        }),
      ],
    }
    const res = await exportToOfd(
      {
        pages: [
          { html: '', widthMm: 100, heightMm: 100 },
          { html: '', widthMm: 210, heightMm: 297 },
        ],
        template,
        printData: {},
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
    const template = makeSampleTemplate()
    const res = await exportToOfd(
      { pages: [{ html: '', widthMm: 210, heightMm: 148 }], template, printData: { orderNo: 'ID-1' } },
    )
    const files = await unzipOfd(res.blob)
    const documentXml = strFromU8(files['Doc_0/Document.xml']!)
    const declaredMax = Number(documentXml.match(/<ofd:MaxUnitID>(\d+)<\/ofd:MaxUnitID>/)?.[1])
    const allocatedIds = Object.values(files)
      .map(bytes => strFromU8(bytes))
      .flatMap(xml => [...xml.matchAll(/\bID="(\d+)"/g)].map(match => Number(match[1])))

    expect(declaredMax).toBe(Math.max(...allocatedIds))
  })

  it('真实模板 demos/templates/template-purchase-receipt.json 导出 OFD 验证', async () => {
    const raw = readFileSync(resolve(REPO_ROOT, 'demos/templates/template-purchase-receipt.json'), 'utf8')
    const template = JSON.parse(raw) as PrintTemplateData
    const printData = {
      supplier: { name: '测试供应商', address: '北京海淀' },
      items: [
        { name: '主板', spec: 'ATX', qty: 1, price: 500, amount: 500 },
      ],
    }

    const res = await exportToOfd({ pages: [], template, printData }, { filename: '采购收货单' })
    expect(res.filename).toBe('采购收货单.ofd')
    expect(res.pageCount).toBeGreaterThanOrEqual(1)
    expect(res.pageSizesMm[0]).toEqual({ widthMm: 210, heightMm: 148 })

    const files = await unzipOfd(res.blob)
    const page0 = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    expect(page0).toContain('采购收货单')
    expect(page0).toContain('测试供应商')
  })
})
