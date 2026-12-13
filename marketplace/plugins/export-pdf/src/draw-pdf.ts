import {
  StandardFonts,
  clip,
  concatTransformationMatrix,
  degrees,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  type PDFDocument,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib'
import { fitImageRect } from '@worm-print-platform/core'
import { mmToPt, pxToPt } from './units.js'
import type { DrawCommand, ProbedPage, RgbaColor } from './dom-probe.js'
import type { PdfFontRegistry } from './fonts.js'
import { drawSvgVectorOnPdfPage } from './svg-vector.js'
import type { PdfExportWarning, PdfLayoutMode } from './types.js'

const A4_WIDTH_MM = 210
const A4_HEIGHT_MM = 297
const CSS_GENERIC_FAMILIES = new Set([
  'monospace', 'sans-serif', 'serif', 'cursive', 'fantasy', 'system-ui',
])
const WINANSI_ASCII_RE = /^[\x20-\x7E]*$/

export interface DrawProbedPagesOptions {
  layoutMode: PdfLayoutMode
  tileGapMm: number
  showCropMarks: boolean
  chunkBudgetMs: number
  baseUrl?: string
  emitWarning: (w: PdfExportWarning) => void
}

interface ImageCacheEntry {
  kind: 'pdf-image'
  image: PDFImage
}

interface SvgCacheEntry {
  kind: 'svg'
  svgHtml: string
}

type DecodedMedia = ImageCacheEntry | SvgCacheEntry | null

function toPdfRgb(c: RgbaColor) {
  return rgb(c.r, c.g, c.b)
}

function maybeYield(lastYield: { t: number }, budgetMs: number): Promise<void> | void {
  const now = Date.now()
  if (now - lastYield.t < budgetMs) return
  lastYield.t = now
  return new Promise(resolve => setTimeout(resolve, 0))
}

function decodeBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'))
  }
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function resolveMediaUrl(src: string, baseUrl?: string): string {
  const trimmed = src.trim()
  if (/^https?:\/\/|^data:|^blob:/i.test(trimmed)) return trimmed
  if (!baseUrl?.trim()) return trimmed
  try {
    return new URL(trimmed, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`).toString()
  } catch {
    return trimmed
  }
}

async function decodeImageOrSvg(
  pdfDoc: PDFDocument,
  rawSrc: string,
  baseUrl: string | undefined,
  cache: Map<string, DecodedMedia>,
): Promise<DecodedMedia> {
  const key = rawSrc.trim()
  if (!key) return null
  if (cache.has(key)) return cache.get(key)!

  let result: DecodedMedia = null
  try {
    if (/^data:image\/svg\+xml/i.test(key)) {
      const comma = key.indexOf(',')
      if (comma >= 0) {
        const header = key.slice(0, comma)
        const body = key.slice(comma + 1)
        const svgHtml = /;base64/i.test(header)
          ? new TextDecoder().decode(decodeBase64(body))
          : decodeURIComponent(body)
        result = { kind: 'svg', svgHtml }
      }
    } else if (/^data:image\/(png|jpe?g)/i.test(key)) {
      const comma = key.indexOf(',')
      if (comma >= 0) {
        const header = key.slice(0, comma).toLowerCase()
        const bytes = decodeBase64(key.slice(comma + 1))
        const image = header.includes('png')
          ? await pdfDoc.embedPng(bytes)
          : await pdfDoc.embedJpg(bytes)
        result = { kind: 'pdf-image', image }
      }
    } else if (typeof fetch === 'function') {
      const url = resolveMediaUrl(key, baseUrl)
      if (/^https?:\/\//i.test(url)) {
        const resp = await fetch(url)
        if (resp.ok) {
          const ct = (resp.headers.get('content-type') ?? '').toLowerCase()
          const buf = new Uint8Array(await resp.arrayBuffer())
          if (ct.includes('svg')) {
            result = { kind: 'svg', svgHtml: new TextDecoder().decode(buf) }
          } else if (ct.includes('png') || (buf[0] === 0x89 && buf[1] === 0x50)) {
            result = { kind: 'pdf-image', image: await pdfDoc.embedPng(buf) }
          } else if (ct.includes('jpeg') || ct.includes('jpg') || (buf[0] === 0xff && buf[1] === 0xd8)) {
            result = { kind: 'pdf-image', image: await pdfDoc.embedJpg(buf) }
          }
        }
      }
    }
  } catch {
    result = null
  }

  cache.set(key, result)
  return result
}

function drawCropMarks(
  pdfPage: PDFPage,
  xPt: number,
  yBottomPt: number,
  wPt: number,
  hPt: number,
): void {
  const len = mmToPt(3)
  const gap = mmToPt(1)
  const color = rgb(0.35, 0.35, 0.35)
  const thickness = 0.5
  const x2 = xPt + wPt
  const yTop = yBottomPt + hPt

  const segs: Array<[number, number, number, number]> = [
    // 左上
    [xPt - gap - len, yTop, xPt - gap, yTop],
    [xPt, yTop + gap, xPt, yTop + gap + len],
    // 右上
    [x2 + gap, yTop, x2 + gap + len, yTop],
    [x2, yTop + gap, x2, yTop + gap + len],
    // 左下
    [xPt - gap - len, yBottomPt, xPt - gap, yBottomPt],
    [xPt, yBottomPt - gap - len, xPt, yBottomPt - gap],
    // 右下
    [x2 + gap, yBottomPt, x2 + gap + len, yBottomPt],
    [x2, yBottomPt - gap - len, x2, yBottomPt - gap],
  ]
  for (const [x1, y1, tx, ty] of segs) {
    pdfPage.drawLine({
      start: { x: x1, y: y1 },
      end: { x: tx, y: ty },
      thickness,
      color,
    })
  }
}

/**
 * 出纸转子在 PDF 用户空间的仿射矩阵 `[a,b,c,d,e,f]`。
 * 与 core `buildRotorCss` 在 top-down 空间的映射共轭：
 *   90°: (x,y)→(Hd−y,x)；180°: (x,y)→(Wd−x,Hd−y)；270°: (x,y)→(y,Wd−x)
 * 其中 Wd/Hd 为设计稿宽高（mm），再经绘制端的原点与缩放换算到 PDF 坐标。
 */
export function rotorCtm(
  rotor: NonNullable<ProbedPage['rotor']>,
  originXPt: number,
  originTopPt: number,
  scale: number,
): [number, number, number, number, number, number] {
  const wPt = mmToPt(rotor.designWidthMm) * scale
  const hPt = mmToPt(rotor.designHeightMm) * scale
  if (rotor.angle === 90) {
    return [0, -1, 1, 0, originXPt + hPt - originTopPt, originTopPt + originXPt]
  }
  if (rotor.angle === 180) {
    return [-1, 0, 0, -1, 2 * originXPt + wPt, 2 * originTopPt - hPt]
  }
  return [0, 1, -1, 0, originXPt + originTopPt, originTopPt - originXPt - wPt]
}

async function drawCommandsOntoRect(
  pdfDoc: PDFDocument,
  pdfPage: PDFPage,
  commands: readonly DrawCommand[],
  pageIndex: number,
  originXPt: number,
  originTopPt: number,
  scale: number,
  rotor: ProbedPage['rotor'],
  fontRegistry: PdfFontRegistry,
  mediaCache: Map<string, DecodedMedia>,
  courierCache: { font?: PDFFont },
  opts: DrawProbedPagesOptions,
  lastYield: { t: number },
): Promise<void> {
  const toX = (xMm: number) => originXPt + mmToPt(xMm) * scale
  const toYTop = (yMm: number) => originTopPt - mmToPt(yMm) * scale

  const ensureCourier = async (): Promise<PDFFont> => {
    if (!courierCache.font) {
      courierCache.font = await pdfDoc.embedFont(StandardFonts.Courier)
    }
    return courierCache.font
  }

  const makeSvgTextFontResolver = async (
    svgHtml: string,
    elementFamily: string | undefined,
    elementId: string | undefined,
  ): Promise<((svgFontFamily: string | undefined, text: string) => PDFFont | undefined) | undefined> => {
    if (!/<text\b/i.test(svgHtml)) return undefined
    // 若 SVG 含 <text>，预备标准 Type1 Courier（零字节包体）供 monospace 兜底
    const courier = await ensureCourier()
    return (svgFontFamily: string | undefined, text: string): PDFFont | undefined => {
      const candidates = [svgFontFamily, elementFamily]
        .map(f => f?.split(',')[0]?.replace(/^["']|["']$/g, '').trim())
        .filter((f): f is string => Boolean(f) && !CSS_GENERIC_FAMILIES.has(f!.toLowerCase()))

      for (const fam of candidates) {
        try {
          const entry = fontRegistry.resolveForDraw(fam, 400, 'normal')
          fontRegistry.checkGlyphCoverage(entry, text, { elementId, pageIndex })
          return entry.pdfFont
        } catch {
          // 继续尝试下一个候选或回落
        }
      }

      if (WINANSI_ASCII_RE.test(text)) {
        return courier
      }

      const firstEntry = fontRegistry.getEntries()[0]
      if (firstEntry) {
        fontRegistry.checkGlyphCoverage(firstEntry, text, { elementId, pageIndex })
        return firstEntry.pdfFont
      }
      return courier
    }
  }

  const ctm = rotor ? rotorCtm(rotor, originXPt, originTopPt, scale) : undefined
  if (ctm) pdfPage.pushOperators(pushGraphicsState(), concatTransformationMatrix(...ctm))
  for (const cmd of commands) {
    const p = maybeYield(lastYield, opts.chunkBudgetMs)
    if (p) await p

    if (cmd.kind === 'rect') {
      const x = toX(cmd.xMm)
      const w = mmToPt(cmd.widthMm) * scale
      const h = mmToPt(cmd.heightMm) * scale
      const yBottom = toYTop(cmd.yMm) - h

      if (cmd.fillColor && w > 0 && h > 0) {
        pdfPage.drawRectangle({
          x,
          y: yBottom,
          width: w,
          height: h,
          color: toPdfRgb(cmd.fillColor),
          opacity: cmd.fillColor.a * cmd.opacity,
        })
      }

      if (cmd.borders) {
        const yTop = yBottom + h
        const drawEdge = (
          side: 'top' | 'right' | 'bottom' | 'left',
          x1: number,
          y1: number,
          x2: number,
          y2: number,
        ) => {
          const edge = cmd.borders?.[side]
          if (!edge || edge.widthPt <= 0) return
          const dashArray =
            edge.style === 'dashed'
              ? [4 * scale, 3 * scale]
              : edge.style === 'dotted'
                ? [1.5 * scale, 2 * scale]
                : undefined
          pdfPage.drawLine({
            start: { x: x1, y: y1 },
            end: { x: x2, y: y2 },
            thickness: edge.widthPt * scale,
            color: toPdfRgb(edge.color),
            opacity: edge.color.a * cmd.opacity,
            dashArray,
          })
        }
        drawEdge('top', x, yTop, x + w, yTop)
        drawEdge('bottom', x, yBottom, x + w, yBottom)
        drawEdge('left', x, yBottom, x, yTop)
        drawEdge('right', x + w, yBottom, x + w, yTop)
      }
      continue
    }

    if (cmd.kind === 'textLine') {
      if (!cmd.text) continue
      const entry = fontRegistry.resolveForDraw(cmd.fontFamily, cmd.fontWeight, cmd.fontStyle)
      fontRegistry.checkGlyphCoverage(entry, cmd.text, {
        elementId: cmd.elementId,
        pageIndex,
      })
      const fontSize = Math.max(1, cmd.fontSizePt * scale)
      const x = toX(cmd.xMm)
      const boxH = mmToPt(cmd.heightMm) * scale
      const baselineOffset = boxH > 0 ? Math.min(boxH * 0.82, fontSize * 0.88) : fontSize * 0.85
      const yBaseline = toYTop(cmd.yMm) - baselineOffset

      pdfPage.drawText(cmd.text, {
        x,
        y: yBaseline,
        size: fontSize,
        font: entry.pdfFont,
        color: toPdfRgb(cmd.color),
        opacity: cmd.color.a * cmd.opacity,
        rotate: cmd.rotationDeg ? degrees(-cmd.rotationDeg) : undefined,
      })

      if (cmd.textDecoration && /underline|line-through/i.test(cmd.textDecoration)) {
        let textW = mmToPt(cmd.widthMm) * scale
        if (textW <= 0) {
          try {
            textW = entry.pdfFont.widthOfTextAtSize(cmd.text, fontSize)
          } catch {
            textW = fontSize * cmd.text.length * 0.5
          }
        }
        if (cmd.textDecoration.includes('underline')) {
          pdfPage.drawLine({
            start: { x, y: yBaseline - fontSize * 0.12 },
            end: { x: x + textW, y: yBaseline - fontSize * 0.12 },
            thickness: Math.max(0.5, fontSize * 0.06),
            color: toPdfRgb(cmd.color),
            opacity: cmd.color.a * cmd.opacity,
          })
        }
        if (cmd.textDecoration.includes('line-through')) {
          pdfPage.drawLine({
            start: { x, y: yBaseline + fontSize * 0.3 },
            end: { x: x + textW, y: yBaseline + fontSize * 0.3 },
            thickness: Math.max(0.5, fontSize * 0.06),
            color: toPdfRgb(cmd.color),
            opacity: cmd.color.a * cmd.opacity,
          })
        }
      }
      continue
    }

    if (cmd.kind === 'svg') {
      const w = mmToPt(cmd.widthMm) * scale
      const h = mmToPt(cmd.heightMm) * scale
      const x = toX(cmd.xMm)
      const yTop = toYTop(cmd.yMm)
      const resolveTextFont = await makeSvgTextFontResolver(cmd.svgHtml, cmd.fontFamily, cmd.elementId)
      drawSvgVectorOnPdfPage(pdfPage, cmd.svgHtml, x, yTop, w, h, resolveTextFont ? { resolveTextFont } : undefined)
      continue
    }

    if (cmd.kind === 'image') {
      const media = await decodeImageOrSvg(pdfDoc, cmd.src, opts.baseUrl, mediaCache)
      if (!media) {
        opts.emitWarning({
          code: 'IMAGE_UNSUPPORTED',
          elementId: cmd.elementId,
          pageIndex,
          message: `图片元素${cmd.elementId ? `（${cmd.elementId}）` : ''}无法解析为 PNG/JPEG/SVG，已跳过`,
        })
        continue
      }
      const w = mmToPt(cmd.widthMm) * scale
      const h = mmToPt(cmd.heightMm) * scale
      const x = toX(cmd.xMm)
      const yTop = toYTop(cmd.yMm)
      if (media.kind === 'svg') {
        const resolveTextFont = await makeSvgTextFontResolver(media.svgHtml, cmd.fontFamily, cmd.elementId)
        drawSvgVectorOnPdfPage(pdfPage, media.svgHtml, x, yTop, w, h, resolveTextFont ? { resolveTextFont } : undefined)
      } else {
        // 与浏览器打印的 object-fit / object-position 一致；cover 等溢出时裁到元素盒。
        const fit = fitImageRect({
          boxWidth: w,
          boxHeight: h,
          imageWidth: pxToPt(media.image.width),
          imageHeight: pxToPt(media.image.height),
          fit: cmd.objectFit,
          objectPosition: cmd.objectPosition,
          scale: cmd.fitScale,
        })
        if (fit.clip) {
          pdfPage.pushOperators(
            pushGraphicsState(),
            rectangle(x, yTop - h, w, h),
            clip(),
            endPath(),
          )
        }
        pdfPage.drawImage(media.image, {
          x: x + fit.x,
          y: yTop - fit.y - fit.height,
          width: fit.width,
          height: fit.height,
          opacity: cmd.opacity,
        })
        if (fit.clip) pdfPage.pushOperators(popGraphicsState())
      }
    }
  }
  if (ctm) pdfPage.pushOperators(popGraphicsState())
}

/**
 * 将探测得到的 ProbedPage[] 绘制为矢量 PDF（支持 crop 与 a4-tile 两种输出模式）。
 */
export async function drawProbedPages(
  pdfDoc: PDFDocument,
  pages: readonly ProbedPage[],
  fontRegistry: PdfFontRegistry,
  opts: DrawProbedPagesOptions,
): Promise<Array<{ widthMm: number; heightMm: number }>> {
  const mediaCache = new Map<string, DecodedMedia>()
  const courierCache: { font?: PDFFont } = {}
  const lastYield = { t: Date.now() }
  const outPageSizesMm: Array<{ widthMm: number; heightMm: number }> = []

  if (pages.length === 0) return outPageSizesMm

  if (opts.layoutMode === 'crop') {
    for (const page of pages) {
      const wPt = mmToPt(page.widthMm)
      const hPt = mmToPt(page.heightMm)
      const pdfPage = pdfDoc.addPage([wPt, hPt])
      outPageSizesMm.push({ widthMm: page.widthMm, heightMm: page.heightMm })
      await drawCommandsOntoRect(
        pdfDoc,
        pdfPage,
        page.commands,
        page.pageIndex,
        0,
        hPt,
        1,
        page.rotor,
        fontRegistry,
        mediaCache,
        courierCache,
        opts,
        lastYield,
      )
    }
    return outPageSizesMm
  }

  // a4-tile 模式：按 A4 (210×297mm) 拼版，支持 4 角裁切线与超幅等比缩小
  const firstW = pages[0]!.widthMm
  const firstH = pages[0]!.heightMm
  const hasMixed = pages.some(
    p => Math.abs(p.widthMm - firstW) > 0.5 || Math.abs(p.heightMm - firstH) > 0.5,
  )
  if (hasMixed) {
    opts.emitWarning({
      code: 'MIXED_PAGE_SIZES_TILED',
      message: 'a4-tile 拼版遇到不同尺寸页面，将按各页最大尺寸统一排布',
    })
  }

  const maxCellW = Math.max(...pages.map(p => p.widthMm))
  const maxCellH = Math.max(...pages.map(p => p.heightMm))
  const marginMm = 10
  const usableW = A4_WIDTH_MM - marginMm * 2
  const usableH = A4_HEIGHT_MM - marginMm * 2
  const gapMm = Math.max(0, opts.tileGapMm)

  let scale = 1
  if (maxCellW > usableW || maxCellH > usableH) {
    scale = Math.min(usableW / maxCellW, usableH / maxCellH)
    opts.emitWarning({
      code: 'PAGE_EXCEEDS_A4',
      message: `单页尺寸（${maxCellW.toFixed(1)}×${maxCellH.toFixed(1)}mm）超出 A4 可用区，已按 ${(scale * 100).toFixed(1)}% 等比缩放`,
    })
  }

  const cellW = maxCellW * scale
  const cellH = maxCellH * scale
  const cols = Math.max(1, Math.floor((usableW + gapMm) / (cellW + gapMm)))
  const rows = Math.max(1, Math.floor((usableH + gapMm) / (cellH + gapMm)))
  const perSheet = cols * rows

  const a4WPt = mmToPt(A4_WIDTH_MM)
  const a4HPt = mmToPt(A4_HEIGHT_MM)

  for (let start = 0; start < pages.length; start += perSheet) {
    const slice = pages.slice(start, start + perSheet)
    const pdfPage = pdfDoc.addPage([a4WPt, a4HPt])
    outPageSizesMm.push({ widthMm: A4_WIDTH_MM, heightMm: A4_HEIGHT_MM })

    for (let idx = 0; idx < slice.length; idx++) {
      const page = slice[idx]!
      const col = idx % cols
      const row = Math.floor(idx / cols)
      const tileXMm = marginMm + col * (cellW + gapMm)
      const tileYMm = marginMm + row * (cellH + gapMm)
      const originXPt = mmToPt(tileXMm)
      const originTopPt = a4HPt - mmToPt(tileYMm)
      const tileWPt = mmToPt(page.widthMm * scale)
      const tileHPt = mmToPt(page.heightMm * scale)

      await drawCommandsOntoRect(
        pdfDoc,
        pdfPage,
        page.commands,
        page.pageIndex,
        originXPt,
        originTopPt,
        scale,
        page.rotor,
        fontRegistry,
        mediaCache,
        courierCache,
        opts,
        lastYield,
      )

      if (opts.showCropMarks) {
        drawCropMarks(pdfPage, originXPt, originTopPt - tileHPt, tileWPt, tileHPt)
      }
    }
  }

  return outPageSizesMm
}
