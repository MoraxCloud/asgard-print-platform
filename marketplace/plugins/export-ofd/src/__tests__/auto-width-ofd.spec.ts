// OFD 自动宽度单测：§6.3 可见文本截断、cw/ch 扣元素边框、fontWeight 归一化。
import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { exportToOfd } from '../exporter.js'

const FONT_DECL = {
  family: 'SimSun', label: '宋体', aliases: ['宋体', '微软雅黑'],
  files: [{ url: 'https://cdn.example.com/fonts/SimSun-Regular.ttf', weight: 400, style: 'normal' }],
}
const mockFontLoader = async () => new Uint8Array([0, 1, 0, 0, 1, 2, 3, 4])

function makeTemplate(el: Record<string, unknown>) {
  return {
    paperSize: 'A4', orientation: 'portrait', unit: 'mm', fonts: [FONT_DECL],
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{ ...el, options: { fontFamily: 'SimSun', ...(el.options as object) } }],
  } as any
}
const cb = (options: Record<string, unknown>) => makeTemplate({
  id: 'cb-1', type: 'checkboxLabel', printElementType: { type: 'checkboxLabel' },
  options: {
    left: 10, top: 10, width: 12, height: 6, fontSize: 10,
    checkboxSizeMode: 'fontSize', labelGap: 1.5, ...options,
  },
})
const textEl = (options: Record<string, unknown>) => makeTemplate({
  id: 't-1', type: 'text', printElementType: { type: 'text' },
  options: { left: 10, top: 10, width: 9, height: 6, fontSize: 10, ...options },
})

async function contentXml(tpl: unknown): Promise<string> {
  const res = await exportToOfd(
    { pages: [{ html: '' }], template: tpl, printData: {} },
    { fontLoader: mockFontLoader },
  )
  const buf = new Uint8Array(await res.blob.arrayBuffer())
  const files = unzipSync(buf)
  return strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
}

describe('OFD 自动宽度', () => {
  it('checkboxLabel autoWidth 超限 → 可见文本 育…', async () => {
    const xml = await contentXml(cb({ autoWidth: true, formatter: '育肥猪', maxWidth: 12 }))
    expect(xml).toContain('育…')
    expect(xml).not.toContain('育肥猪')
  })

  it('text autoWidth + 内边距 + maxWidth=9 → 可见文本 育…', async () => {
    const xml = await contentXml(textEl({
      autoWidth: true, formatter: '育肥猪', maxWidth: 9,
      contentPaddingLeft: 1, contentPaddingRight: 1,
    }))
    expect(xml).toContain('育…')
    expect(xml).not.toContain('育肥猪')
  })

  it('非自动模式逐字保留原文', async () => {
    const xml = await contentXml(cb({ autoWidth: false, formatter: '育肥猪' }))
    expect(xml).toContain('育肥猪')
  })
})
