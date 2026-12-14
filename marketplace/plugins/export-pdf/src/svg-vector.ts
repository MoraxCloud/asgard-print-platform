import { parseSvgVector, type SvgClip } from '@worm-print-platform/core'
export { parseSvgVector }
export type { ParsedSvgRect, ParsedSvgPath, ParsedSvgText, ParsedSvgVector } from '@worm-print-platform/core'

import { clip, rectangle, endPath, pushGraphicsState, popGraphicsState, rgb, type PDFFont, type PDFPage } from 'pdf-lib'

export interface DrawSvgVectorOptions {
  /** 解析 SVG <text> 所用的 PDF 字体（已嵌入的声明字体优先，否则回落 PDF 标准等宽 Courier） */
  resolveTextFont?: (fontFamily: string | undefined, text: string) => PDFFont | undefined
}

export function parseHexRgb(color?: string): { r: number; g: number; b: number } | undefined {
  if (!color) return undefined
  const c = color.trim().toLowerCase()
  if (c === 'none' || c === 'transparent') return undefined
  if (c === 'black') return { r: 0, g: 0, b: 0 }
  if (c === 'white') return { r: 1, g: 1, b: 1 }
  const hex = c.startsWith('#') ? c.slice(1) : ''
  if (/^[0-9a-f]{3}$/.test(hex)) {
    return {
      r: parseInt(hex[0]! + hex[0]!, 16) / 255,
      g: parseInt(hex[1]! + hex[1]!, 16) / 255,
      b: parseInt(hex[2]! + hex[2]!, 16) / 255,
    }
  }
  if (/^[0-9a-f]{6}$/.test(hex)) {
    return {
      r: parseInt(hex.slice(0, 2), 16) / 255,
      g: parseInt(hex.slice(2, 4), 16) / 255,
      b: parseInt(hex.slice(4, 6), 16) / 255,
    }
  }
  const rgbMatch = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  if (rgbMatch) {
    return {
      r: Number(rgbMatch[1]) / 255,
      g: Number(rgbMatch[2]) / 255,
      b: Number(rgbMatch[3]) / 255,
    }
  }
  return undefined
}

/** 将解析出的 SVG 矢量绘制到指定 PDF 矩形框（PDF 左下角坐标系） */
export function drawSvgVectorOnPdfPage(
  page: PDFPage,
  svg: string,
  boxXPt: number,
  boxTopFromBottomPt: number,
  boxWidthPt: number,
  boxHeightPt: number,
  options?: DrawSvgVectorOptions,
): boolean {
  const parsed = parseSvgVector(svg)
  if (!parsed || (parsed.rects.length === 0 && parsed.paths.length === 0 && parsed.texts.length === 0)) {
    return false
  }

  const scaleX = boxWidthPt / parsed.viewBoxWidth
  const scaleY = boxHeightPt / parsed.viewBoxHeight

  const clipped = (area: SvgClip | undefined, draw: () => void) => {
    if (!area) return draw()
    page.pushOperators(pushGraphicsState(), rectangle(
      boxXPt + area.x * scaleX, boxTopFromBottomPt - (area.y + area.height) * scaleY,
      area.width * scaleX, area.height * scaleY,
    ), clip(), endPath())
    try { draw() } finally { page.pushOperators(popGraphicsState()) }
  }

  for (const rect of parsed.rects) {
    const color = parseHexRgb(rect.fill ?? '#000000')
    const stroke = parseHexRgb(rect.stroke)
    if (!color && !stroke) continue
    const x = boxXPt + rect.x * scaleX
    const w = rect.width * scaleX
    const h = rect.height * scaleY
    const y = boxTopFromBottomPt - (rect.y + rect.height) * scaleY
    clipped(rect.clip, () => page.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      color: color ? rgb(color.r, color.g, color.b) : undefined,
      opacity: rect.fillOpacity,
      borderColor: stroke ? rgb(stroke.r, stroke.g, stroke.b) : undefined,
      borderWidth: stroke ? (rect.strokeWidth ?? 1) * Math.min(scaleX, scaleY) : 0,
      borderOpacity: rect.strokeOpacity,
    }))
  }

  for (const p of parsed.paths) {
    const fillColor = parseHexRgb(p.fill === undefined ? '#000000' : p.fill)
    const strokeColor = parseHexRgb(p.stroke)
    if (!fillColor && !strokeColor) continue
    const uniformScale = Math.min(scaleX, scaleY)
    clipped(p.clip, () => page.drawSvgPath(p.d, {
      x: boxXPt + (p.translateX ?? 0) * uniformScale,
      y: boxTopFromBottomPt - (p.translateY ?? 0) * uniformScale,
      scale: uniformScale * (p.scale ?? 1),
      color: fillColor ? rgb(fillColor.r, fillColor.g, fillColor.b) : undefined,
      borderColor: strokeColor ? rgb(strokeColor.r, strokeColor.g, strokeColor.b) : undefined,
      // pdf-lib 已对整条路径应用 scale，线宽保留 SVG 用户坐标。
      borderWidth: strokeColor ? p.strokeWidth ?? 1 : 0,
      opacity: fillColor ? p.fillOpacity : 0,
      borderOpacity: p.strokeOpacity,
    }))
  }

  for (const t of parsed.texts) {
    const color = parseHexRgb(t.fill ?? '#000000')
    if (!color) continue
    const font = options?.resolveTextFont?.(t.fontFamily, t.text)
    if (!font) continue
    const fontSizePt = Math.max(1, t.fontSize * scaleY)
    let xPt = boxXPt + t.x * scaleX
    if (t.textAnchor === 'middle' || t.textAnchor === 'end') {
      try {
        const tw = font.widthOfTextAtSize(t.text, fontSizePt)
        xPt -= t.textAnchor === 'middle' ? tw / 2 : tw
      } catch {
        // 字体度量不可用时退回起点对齐
      }
    }
    const yBaselinePt = boxTopFromBottomPt - t.y * scaleY
    clipped(t.clip, () => page.drawText(t.text, {
      x: xPt,
      y: yBaselinePt,
      size: fontSizePt,
      font,
      opacity: t.fillOpacity,
      color: rgb(color.r, color.g, color.b),
    }))
  }

  return true
}
