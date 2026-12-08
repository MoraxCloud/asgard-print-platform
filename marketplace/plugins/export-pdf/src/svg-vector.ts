import { rgb, type PDFPage } from 'pdf-lib'

export interface ParsedSvgRect {
  x: number
  y: number
  width: number
  height: number
  fill?: string
}

export interface ParsedSvgPath {
  d: string
  fill?: string
  stroke?: string
  strokeWidth?: number
}

export interface ParsedSvgVector {
  viewBoxWidth: number
  viewBoxHeight: number
  rects: ParsedSvgRect[]
  paths: ParsedSvgPath[]
}

function getAttr(tag: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i')
  return tag.match(re)?.[1]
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

/**
 * 轻量解析条码/二维码产出的 SVG（<rect> / <path>），避免引入 DOM 依赖，支持 Worker 运行。
 */
export function parseSvgVector(svg: string): ParsedSvgVector | null {
  if (!svg || !svg.includes('<svg')) return null
  const svgTag = svg.match(/<svg\b[^>]*>/i)?.[0] ?? ''
  const viewBox = getAttr(svgTag, 'viewBox')
  let viewBoxWidth = Number(getAttr(svgTag, 'width')?.replace(/[^\d.]/g, '') ?? 0)
  let viewBoxHeight = Number(getAttr(svgTag, 'height')?.replace(/[^\d.]/g, '') ?? 0)
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts[2]! > 0 && parts[3]! > 0) {
      viewBoxWidth = parts[2]!
      viewBoxHeight = parts[3]!
    }
  }
  if (viewBoxWidth <= 0 || viewBoxHeight <= 0) return null

  const rects: ParsedSvgRect[] = []
  for (const match of svg.matchAll(/<rect\b[^>]*>/gi)) {
    const tag = match[0]
    const x = Number(getAttr(tag, 'x') ?? 0)
    const y = Number(getAttr(tag, 'y') ?? 0)
    const width = Number(getAttr(tag, 'width') ?? 0)
    const height = Number(getAttr(tag, 'height') ?? 0)
    const fill = getAttr(tag, 'fill')
    if (width > 0 && height > 0) {
      rects.push({ x, y, width, height, fill })
    }
  }

  const paths: ParsedSvgPath[] = []
  for (const match of svg.matchAll(/<path\b[^>]*>/gi)) {
    const tag = match[0]
    const d = getAttr(tag, 'd')
    if (!d) continue
    const fill = getAttr(tag, 'fill')
    const stroke = getAttr(tag, 'stroke')
    const sw = Number(getAttr(tag, 'stroke-width') ?? 0)
    paths.push({ d, fill, stroke, strokeWidth: sw > 0 ? sw : undefined })
  }

  return { viewBoxWidth, viewBoxHeight, rects, paths }
}

/** 将解析出的 SVG 矢量绘制到指定 PDF 矩形框（PDF 左下角坐标系） */
export function drawSvgVectorOnPdfPage(
  page: PDFPage,
  svg: string,
  boxXPt: number,
  boxTopFromBottomPt: number,
  boxWidthPt: number,
  boxHeightPt: number,
): boolean {
  const parsed = parseSvgVector(svg)
  if (!parsed || (parsed.rects.length === 0 && parsed.paths.length === 0)) return false

  const scaleX = boxWidthPt / parsed.viewBoxWidth
  const scaleY = boxHeightPt / parsed.viewBoxHeight

  for (const rect of parsed.rects) {
    const color = parseHexRgb(rect.fill ?? '#000000')
    if (!color) continue
    const x = boxXPt + rect.x * scaleX
    const w = rect.width * scaleX
    const h = rect.height * scaleY
    const y = boxTopFromBottomPt - (rect.y + rect.height) * scaleY
    page.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      color: rgb(color.r, color.g, color.b),
    })
  }

  for (const p of parsed.paths) {
    const fillColor = parseHexRgb(p.fill === undefined ? '#000000' : p.fill)
    const strokeColor = parseHexRgb(p.stroke)
    if (!fillColor && !strokeColor) continue
    const uniformScale = Math.min(scaleX, scaleY)
    page.drawSvgPath(p.d, {
      x: boxXPt,
      y: boxTopFromBottomPt,
      scale: uniformScale,
      color: fillColor ? rgb(fillColor.r, fillColor.g, fillColor.b) : undefined,
      borderColor: strokeColor ? rgb(strokeColor.r, strokeColor.g, strokeColor.b) : undefined,
      borderWidth: p.strokeWidth ? p.strokeWidth * uniformScale : undefined,
    })
  }

  return true
}
