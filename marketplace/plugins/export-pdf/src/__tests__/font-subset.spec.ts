import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PDFDocument, PDFDict, PDFName, PDFRawStream } from 'pdf-lib'
import { create as createFontkitFont } from 'fontkit'
import { createPdfLibFontkit } from '../fontkit-adapter.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')
const CJK_FONT_BYTES = new Uint8Array(
  readFileSync(resolve(REPO_ROOT, 'demos/apps/vue3/public/fonts/MaShanZheng-Regular.ttf')),
)

/** 从已保存的 PDF 中取出 FontFile2 字体程序（pdf-lib 解析后 contents 已解压） */
async function extractEmbeddedFontProgram(pdfBytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes)
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFDict && obj.has(PDFName.of('FontFile2'))) {
      const stream = doc.context.lookup(obj.get(PDFName.of('FontFile2')))
      if (stream instanceof PDFRawStream) {
        // 字体的 FlateDecode 流在 pdf-lib 中保留原始压缩字节，测试侧直接解压
        const contents = stream.contents
        return contents[0] === 0x78 ? new Uint8Array(inflateSync(contents)) : contents
      }
    }
  }
  throw new Error('导出的 PDF 中未找到 FontFile2 字体程序')
}

describe('CJK 字体子集嵌入', () => {
  it('fontkit 2 适配后子集字形保留完整轮廓（glyf 不再错位）', async () => {
    const doc = await PDFDocument.create()
    doc.registerFontkit(createPdfLibFontkit())
    const font = await doc.embedFont(CJK_FONT_BYTES, { subset: true })
    const page = doc.addPage([400, 120])
    page.drawText('字体测试0123', { x: 10, y: 50, size: 20, font })

    const program = await extractEmbeddedFontProgram(new Uint8Array(await doc.save()))
    const parsed = createFontkitFont(program) as ReturnType<typeof createFontkitFont> & {
      numGlyphs: number
    }

    expect(parsed.numGlyphs).toBeGreaterThan(1)
    const emptyGlyphIds: number[] = []
    for (let id = 1; id < parsed.numGlyphs; id++) {
      // fontkit 2 运行时的 Path 提供 commands，pdf-lib 的类型声明未收录该字段
      // @ts-expect-error fontkit 2 Path.commands 未在 pdf-lib 类型中声明
      if (parsed.getGlyph(id).path.commands.length === 0) emptyGlyphIds.push(id)
    }
    expect(emptyGlyphIds).toEqual([])
  })
})
