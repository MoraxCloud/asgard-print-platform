import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PDFArray, PDFContentStream, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import { fitImageRect } from '@worm-print-platform/core'
import { drawProbedPages } from '../draw-pdf.js'
import { PdfFontRegistry } from '../fonts.js'
import type { ProbedPage } from '../dom-probe.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')
const PNG = new Uint8Array(
  readFileSync(resolve(REPO_ROOT, '.agents/plugins/superpowers/assets/app-icon.png')),
)
const PNG_DATA_URL = `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`

const MM_TO_PT = 72 / 25.4

interface ImageOverrides {
  fit?: string
  objectPosition?: string
  scale?: number
}

/** 绘制一条图片指令，返回内容流文本与图片内在尺寸（pt）。 */
async function drawImageCommand(overrides: ImageOverrides = {}) {
  const pdfDoc = await PDFDocument.create()
  const probeDoc = await PDFDocument.create()
  const intrinsic = await probeDoc.embedPng(PNG)
  const registry = await PdfFontRegistry.load(pdfDoc, [], [], {}, () => {})
  const page: ProbedPage = {
    pageIndex: 0,
    widthMm: 50,
    heightMm: 50,
    commands: [{
      kind: 'image',
      src: PNG_DATA_URL,
      xMm: 5,
      yMm: 5,
      widthMm: 22,
      heightMm: 10,
      objectFit: overrides.fit ?? 'contain',
      objectPosition: overrides.objectPosition,
      fitScale: overrides.scale,
      opacity: 1,
    }],
  }
  await drawProbedPages(pdfDoc, [page], registry, {
    layoutMode: 'crop',
    tileGapMm: 0,
    showCropMarks: false,
    chunkBudgetMs: 1000,
    emitWarning: () => {},
  })
  const contents = pdfDoc.getPage(0).node.lookup(PDFName.of('Contents'))
  const refs = contents instanceof PDFArray ? contents.asArray() : [contents]
  const text = refs
    .map(ref => {
      const stream = pdfDoc.context.lookup(ref)
      if (stream instanceof PDFContentStream) {
        return Buffer.from(stream.getUnencodedContents()).toString('latin1')
      }
      return stream instanceof PDFRawStream
        ? Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1')
        : ''
    })
    .join('\n')
  return { text, intrinsic: { width: intrinsic.width * 0.75, height: intrinsic.height * 0.75 } }
}

/** 累积内容流中的 CTM，返回图片 Do 时的最终矩阵（pt）。 */
function lastImageMatrix(text: string): [number, number, number, number, number, number] {
  const mul = (a: number[], b: number[]): number[] => [
    a[0]! * b[0]! + a[2]! * b[1]!, a[1]! * b[0]! + a[3]! * b[1]!,
    a[0]! * b[2]! + a[2]! * b[3]!, a[1]! * b[2]! + a[3]! * b[3]!,
    a[0]! * b[4]! + a[2]! * b[5]! + a[4]!, a[1]! * b[4]! + a[3]! * b[5]! + a[5]!,
  ]
  let ctm = [1, 0, 0, 1, 0, 0]
  const stack: number[][] = []
  let last: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0]
  for (const line of text.split('\n')) {
    const tokens = line.trim().split(/\s+/)
    const op = tokens[tokens.length - 1]
    if (op === 'q') stack.push(ctm)
    else if (op === 'Q') ctm = stack.pop() ?? ctm
    else if (op === 'cm') ctm = mul(ctm, tokens.slice(0, 6).map(Number))
    else if (op === 'Do') last = ctm as typeof last
  }
  return last
}

describe('draw-pdf 图片 object-fit', () => {
  it('contain 等比绘制且不产生裁剪操作', async () => {
    const { text, intrinsic } = await drawImageCommand({ fit: 'contain' })
    const expected = fitImageRect({ boxWidth: 22, boxHeight: 10, imageWidth: intrinsic.width, imageHeight: intrinsic.height, fit: 'contain' })
    const m = lastImageMatrix(text)
    expect(m[0]).toBeCloseTo(expected.width * MM_TO_PT, 3)
    expect(m[3]).toBeCloseTo(expected.height * MM_TO_PT, 3)
    expect(text).not.toMatch(/\bW\b/)
  })

  it('cover 铺满并对元素盒做裁剪，object-position 影响取位', async () => {
    const { text, intrinsic } = await drawImageCommand({ fit: 'cover', objectPosition: '50% 0%' })
    const expected = fitImageRect({ boxWidth: 22, boxHeight: 10, imageWidth: intrinsic.width, imageHeight: intrinsic.height, fit: 'cover', objectPosition: '50% 0%' })
    const m = lastImageMatrix(text)
    expect(m[0]).toBeCloseTo(22 * MM_TO_PT, 3)
    expect(m[3]).toBeCloseTo(expected.height * MM_TO_PT, 3)
    expect(m[5]).toBeCloseTo((45 - expected.height) * MM_TO_PT, 3)
    expect(text).toMatch(/\bW\b/)
    expect(text).toMatch(/\bn\b/)
  })

  it('剪裁放大按 fitScale 再次放大', async () => {
    const { text, intrinsic } = await drawImageCommand({ fit: 'cover', scale: 2 })
    const expected = fitImageRect({ boxWidth: 22, boxHeight: 10, imageWidth: intrinsic.width, imageHeight: intrinsic.height, fit: 'cover', scale: 2 })
    const m = lastImageMatrix(text)
    expect(m[0]).toBeCloseTo(expected.width * MM_TO_PT, 3)
    expect(m[3]).toBeCloseTo(expected.height * MM_TO_PT, 3)
  })
})
