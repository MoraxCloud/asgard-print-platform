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
  /** 父级 <g transform> 累积的平移（SVG 用户坐标） */
  translateX?: number
  translateY?: number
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

/** 读取 <g> 上的 translate 平移量；只支持平移，scale/rotate/matrix 与元素自身的 transform 仍忽略 */
function parseTranslate(attrs: string): { x: number; y: number } {
  const transform = getAttr(attrs, 'transform')
  if (!transform) return { x: 0, y: 0 }
  let x = 0
  let y = 0
  for (const match of transform.matchAll(/translate\s*\(\s*(-?[\d.eE+]+)(?:[\s,]+(-?[\d.eE+]+))?\s*\)/gi)) {
    x += Number(match[1] ?? 0)
    y += Number(match[2] ?? 0)
  }
  return { x, y }
}

/**
 * 轻量解析条码/二维码产出的 SVG（<rect> / <path>），避免引入 DOM 依赖，支持 Worker 运行。
 * 逐标签扫描以继承 <g transform="translate"> 的偏移：jsbarcode 把左右静区写在外层 <g> 上，
 * 不继承会把条区整体画到 SVG 左边缘（实测比浏览器打印左移一个静区）。仅 <g> 层级生效，
 * rect/path 自身的 transform 维持既有忽略行为，避免影响图表等其它 SVG 产物的既有导出结果。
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
  const paths: ParsedSvgPath[] = []
  const stack: Array<{ x: number; y: number }> = []
  let offset = { x: 0, y: 0 }

  for (const match of svg.matchAll(/<\/(g)\s*>|<(g|rect|path)\b([^>]*)>/gi)) {
    if (match[1]) {
      offset = stack.pop() ?? { x: 0, y: 0 }
      continue
    }
    const name = match[2]!.toLowerCase()
    const attrs = match[3] ?? ''
    if (name === 'g') {
      if (/\/\s*$/.test(attrs)) continue
      const shift = parseTranslate(attrs)
      stack.push(offset)
      offset = { x: offset.x + shift.x, y: offset.y + shift.y }
      continue
    }
    if (name === 'rect') {
      const x = Number(getAttr(attrs, 'x') ?? 0) + offset.x
      const y = Number(getAttr(attrs, 'y') ?? 0) + offset.y
      const width = Number(getAttr(attrs, 'width') ?? 0)
      const height = Number(getAttr(attrs, 'height') ?? 0)
      const fill = getAttr(attrs, 'fill')
      if (width > 0 && height > 0) {
        rects.push({ x, y, width, height, fill })
      }
      continue
    }
    const d = getAttr(attrs, 'd')
    if (!d) continue
    const fill = getAttr(attrs, 'fill')
    const stroke = getAttr(attrs, 'stroke')
    const sw = Number(getAttr(attrs, 'stroke-width') ?? 0)
    paths.push({
      d,
      fill,
      stroke,
      strokeWidth: sw > 0 ? sw : undefined,
      translateX: offset.x,
      translateY: offset.y,
    })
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
      x: boxXPt + (p.translateX ?? 0) * uniformScale,
      y: boxTopFromBottomPt - (p.translateY ?? 0) * uniformScale,
      scale: uniformScale,
      color: fillColor ? rgb(fillColor.r, fillColor.g, fillColor.b) : undefined,
      borderColor: strokeColor ? rgb(strokeColor.r, strokeColor.g, strokeColor.b) : undefined,
      borderWidth: p.strokeWidth ? p.strokeWidth * uniformScale : undefined,
    })
  }

  return true
}
