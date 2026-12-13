/**
 * 产物指标抽取（node 侧）：pdf-lib 读页尺寸，pdfjs legacy 读文字 transform/条数。
 * 移植自 docs/superpowers/verification/2026-12-13-export-rotation-regression/run.mjs（已验证可用）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { PDFDocument, PDFName } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'

const WORKER = path.resolve(import.meta.dirname, '../../../../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs')
if (fs.existsSync(WORKER)) pdfjs.GlobalWorkerOptions.workerSrc = WORKER

/** 文字矩阵方向分类：h=横排 r90=顺时针90 r180=倒置 r270=逆时针90 */
export function transformClass([a, b, c, d]) {
  if (Math.abs(b) < 0.01 && Math.abs(c) < 0.01) return a >= 0 ? 'h' : 'r180'
  if (b < 0 && c > 0) return 'r90'
  if (b > 0 && c < 0) return 'r270'
  return 'other'
}

export const dominant = counts => Object.entries(counts).sort((x, y) => y[1] - x[1])[0]?.[0] ?? 'none'

/** 页脚「第 n 页 / 共 N 页」标记抽取 */
export const footerMarkers = text => text.match(/第\s*\d+\s*页\s*\/\s*共\s*\d+\s*页/g) ?? []

export async function analyzePdfFile(file) {
  const bytes = fs.readFileSync(file)
  return analyzePdfBytes(bytes, path.basename(file))
}

export async function analyzePdfBytes(bytes, name = '(memory)') {
  const doc = await PDFDocument.load(bytes)
  const pages = doc.getPages().map((pg, i) => {
    const s = pg.getSize()
    const rot = pg.node.get(PDFName.of('Rotate'))
    return {
      index: i + 1,
      widthMm: +((s.width * 25.4) / 72).toFixed(1),
      heightMm: +((s.height * 25.4) / 72).toFixed(1),
      rotateNode: rot ? String(rot) : '(none)',
    }
  })
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, isEvalSupported: false })
  const pdf = await task.promise
  const texts = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const pg = await pdf.getPage(i)
    const tc = await pg.getTextContent()
    const items = tc.items.filter(x => typeof x.str === 'string' && x.str.trim())
    const classes = {}
    for (const item of items) {
      const cls = transformClass(item.transform ?? [0, 0, 0, 0])
      classes[cls] = (classes[cls] ?? 0) + 1
    }
    const fullText = items.map(x => x.str).join('')
    texts.push({
      page: i,
      chars: items.reduce((sum, x) => sum + x.str.length, 0),
      items: items.length,
      dominantTransform: dominant(classes),
      transformClasses: classes,
      footers: footerMarkers(fullText),
      fullText,
    })
  }
  await task.destroy()
  return {
    file: name,
    byteSize: bytes.length,
    header: bytes.slice(0, 8).toString('latin1'),
    pages,
    texts,
  }
}
