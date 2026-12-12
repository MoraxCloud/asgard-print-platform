import { rgb, type PDFFont, type PDFPage } from 'pdf-lib'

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

export interface ParsedSvgText {
  x: number
  y: number
  text: string
  fontSize: number
  fontFamily?: string
  textAnchor?: 'start' | 'middle' | 'end'
  fill?: string
}

export interface ParsedSvgVector {
  viewBoxWidth: number
  viewBoxHeight: number
  rects: ParsedSvgRect[]
  paths: ParsedSvgPath[]
  texts: ParsedSvgText[]
}

export interface DrawSvgVectorOptions {
  /** 解析 SVG <text> 所用的 PDF 字体（已嵌入的声明字体优先，否则回落 PDF 标准等宽 Courier） */
  resolveTextFont?: (fontFamily: string | undefined, text: string) => PDFFont | undefined
}

function getAttr(tag: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i')
  const raw = tag.match(re)?.[1]
  return raw === undefined ? undefined : decodeXmlEntities(raw)
}

function parseStyleProp(style: string | undefined, prop: string): string | undefined {
  if (!style) return undefined
  const re = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i')
  return style.match(re)?.[1]?.trim()
}

function parseCssFontShorthand(fontDecl: string | undefined): { fontSize?: number; fontFamily?: string } {
  if (!fontDecl) return {}
  // 例如 jsbarcode 输出的 `font: 20px monospace` 或 `font: bold 10px "Noto Sans SC"`
  const m = fontDecl.match(/([\d.]+)\s*(?:px|pt)?(?:\s*\/\s*[\d.]+(?:px|pt)?)?\s+(.+)$/i)
  if (!m) return {}
  const size = Number(m[1])
  const rawFamily = m[2]!.split(',')[0]?.replace(/^["']|["']$/g, '').trim()
  return {
    fontSize: Number.isFinite(size) && size > 0 ? size : undefined,
    fontFamily: rawFamily || undefined,
  }
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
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

/** 读取标签上的 translate 平移量（<g> 与图元自身均适用）；只支持平移，scale/rotate/matrix 仍忽略 */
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

/** polygon/polyline 的 points 属性转为路径数据：polygon 闭合，polyline 不闭合 */
function polygonPointsToPath(name: string, attrs: string): string | undefined {
  if (name !== 'polygon' && name !== 'polyline') return undefined
  const points = getAttr(attrs, 'points')
  if (!points) return undefined
  const nums = points.trim().split(/[\s,]+/).map(Number).filter(n => Number.isFinite(n))
  if (nums.length < 4) return undefined
  const pairs: string[] = []
  for (let i = 0; i + 1 < nums.length; i += 2) pairs.push(`${nums[i]} ${nums[i + 1]}`)
  return `M ${pairs[0]} ${pairs.slice(1).map(p => `L ${p}`).join(' ')}${name === 'polygon' ? ' Z' : ''}`
}

/**
 * 轻量解析条码/二维码产出的 SVG 子集（<g> / <rect> / <path> / <polygon> / <polyline> / <text>），避免引入 DOM 依赖，支持 Worker 运行。
 * 逐标签扫描并维护 <g> 栈，继承 <g transform="translate"> 偏移与 <g fill> 颜色（方案 A+，由 core 契约测试锁定）。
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
  const texts: ParsedSvgText[] = []
  const stack: Array<{ x: number; y: number; fill?: string }> = []
  let ctxState: { x: number; y: number; fill?: string } = { x: 0, y: 0, fill: undefined }

  const tokenRe = /<\/(g)\s*>|<(text)\b([^>]*)>([\s\S]*?)<\/text\s*>|<(g|rect|path|polygon|polyline)\b([^>]*)>/gi
  for (const match of svg.matchAll(tokenRe)) {
    if (match[1]) {
      ctxState = stack.pop() ?? { x: 0, y: 0, fill: undefined }
      continue
    }

    // <text ...>content</text>
    if (match[2]) {
      const attrs = match[3] ?? ''
      const content = decodeXmlEntities((match[4] ?? '').replace(/<[^>]+>/g, '')).trim()
      if (!content) continue
      const styleAttr = getAttr(attrs, 'style')
      const shorthand = parseCssFontShorthand(parseStyleProp(styleAttr, 'font'))
      const rawSize = getAttr(attrs, 'font-size') ?? parseStyleProp(styleAttr, 'font-size')
      const parsedSize = rawSize ? Number(rawSize.replace(/[^\d.]/g, '')) : NaN
      const fontSize = Number.isFinite(parsedSize) && parsedSize > 0
        ? parsedSize
        : (shorthand.fontSize ?? 10)
      const rawFamily = getAttr(attrs, 'font-family') ?? parseStyleProp(styleAttr, 'font-family') ?? shorthand.fontFamily
      const fontFamily = rawFamily?.split(',')[0]?.replace(/^["']|["']$/g, '').trim() || undefined
      const anchorRaw = (getAttr(attrs, 'text-anchor') ?? parseStyleProp(styleAttr, 'text-anchor') ?? '').toLowerCase()
      const textAnchor: 'start' | 'middle' | 'end' | undefined =
        anchorRaw === 'middle' || anchorRaw === 'end' || anchorRaw === 'start' ? anchorRaw : undefined
      const fill = getAttr(attrs, 'fill') ?? parseStyleProp(styleAttr, 'fill') ?? ctxState.fill
      const own = parseTranslate(attrs)
      const x = Number(getAttr(attrs, 'x') ?? 0) + ctxState.x + own.x
      const y = Number(getAttr(attrs, 'y') ?? 0) + ctxState.y + own.y
      texts.push({ x, y, text: content, fontSize, fontFamily, textAnchor, fill })
      continue
    }

    const name = match[5]!.toLowerCase()
    const attrs = match[6] ?? ''
    const styleAttr = getAttr(attrs, 'style')

    if (name === 'g') {
      if (/\/\s*$/.test(attrs)) continue
      const shift = parseTranslate(attrs)
      const gFill = getAttr(attrs, 'fill') ?? parseStyleProp(styleAttr, 'fill')
      stack.push(ctxState)
      ctxState = {
        x: ctxState.x + shift.x,
        y: ctxState.y + shift.y,
        fill: gFill ?? ctxState.fill,
      }
      continue
    }

    if (name === 'rect') {
      const own = parseTranslate(attrs)
      const x = Number(getAttr(attrs, 'x') ?? 0) + ctxState.x + own.x
      const y = Number(getAttr(attrs, 'y') ?? 0) + ctxState.y + own.y
      const width = Number(getAttr(attrs, 'width') ?? 0)
      const height = Number(getAttr(attrs, 'height') ?? 0)
      const fill = getAttr(attrs, 'fill') ?? parseStyleProp(styleAttr, 'fill') ?? ctxState.fill
      if (width > 0 && height > 0) {
        rects.push({ x, y, width, height, fill })
      }
      continue
    }

    const d = getAttr(attrs, 'd') ?? polygonPointsToPath(name, attrs)
    if (!d) continue
    const fill = getAttr(attrs, 'fill') ?? parseStyleProp(styleAttr, 'fill') ?? ctxState.fill
    const stroke = getAttr(attrs, 'stroke') ?? parseStyleProp(styleAttr, 'stroke')
    const sw = Number(getAttr(attrs, 'stroke-width') ?? 0)
    const own = parseTranslate(attrs)
    paths.push({
      d,
      fill,
      stroke,
      strokeWidth: sw > 0 ? sw : undefined,
      translateX: ctxState.x + own.x,
      translateY: ctxState.y + own.y,
    })
  }

  return { viewBoxWidth, viewBoxHeight, rects, paths, texts }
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
    page.drawText(t.text, {
      x: xPt,
      y: yBaselinePt,
      size: fontSizePt,
      font,
      color: rgb(color.r, color.g, color.b),
    })
  }

  return true
}
