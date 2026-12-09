/**
 * 轻量 SVG 子集解析器（与 export-pdf 方案 A+ 同源契约）：
 * 支持 <g transform="translate" fill> 继承、<rect>、<path>、<text>（含 style 简写与 XML 实体），
 * 输出标准 OFD PathObject 与 TextObject 矢量对象。
 */
import { fmtMm, parseCssColorToRgb, type OfdPageObject } from './ofd-xml.js'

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
  const m = fontDecl.match(/([\d.]+)\s*(?:px|pt)?(?:\s*\/\s*[\d.]+(?:px|pt)?)?\s+(.+)$/i)
  if (!m) return {}
  const size = Number(m[1])
  const rawFamily = m[2]!.split(',')[0]?.replace(/^["']|["']$/g, '').trim()
  return {
    fontSize: Number.isFinite(size) && size > 0 ? size : undefined,
    fontFamily: rawFamily || undefined,
  }
}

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
  let state: { x: number; y: number; fill?: string } = { x: 0, y: 0, fill: undefined }

  const tokenRe = /<\/(g)\s*>|<(text)\b([^>]*)>([\s\S]*?)<\/text\s*>|<(g|rect|path)\b([^>]*)>/gi
  for (const match of svg.matchAll(tokenRe)) {
    if (match[1]) {
      state = stack.pop() ?? { x: 0, y: 0, fill: undefined }
      continue
    }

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
      const fill = getAttr(attrs, 'fill') ?? parseStyleProp(styleAttr, 'fill') ?? state.fill
      const x = Number(getAttr(attrs, 'x') ?? 0) + state.x
      const y = Number(getAttr(attrs, 'y') ?? 0) + state.y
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
      stack.push(state)
      state = {
        x: state.x + shift.x,
        y: state.y + shift.y,
        fill: gFill ?? state.fill,
      }
      continue
    }

    if (name === 'rect') {
      const x = Number(getAttr(attrs, 'x') ?? 0) + state.x
      const y = Number(getAttr(attrs, 'y') ?? 0) + state.y
      const width = Number(getAttr(attrs, 'width') ?? 0)
      const height = Number(getAttr(attrs, 'height') ?? 0)
      const fill = getAttr(attrs, 'fill') ?? parseStyleProp(styleAttr, 'fill') ?? state.fill
      if (width > 0 && height > 0) {
        rects.push({ x, y, width, height, fill })
      }
      continue
    }

    const d = getAttr(attrs, 'd')
    if (!d) continue
    const fill = getAttr(attrs, 'fill') ?? parseStyleProp(styleAttr, 'fill') ?? state.fill
    const stroke = getAttr(attrs, 'stroke') ?? parseStyleProp(styleAttr, 'stroke')
    const sw = Number(getAttr(attrs, 'stroke-width') ?? 0)
    paths.push({
      d,
      fill,
      stroke,
      strokeWidth: sw > 0 ? sw : undefined,
      translateX: state.x,
      translateY: state.y,
    })
  }

  return { viewBoxWidth, viewBoxHeight, rects, paths, texts }
}

/** 将 SVG 子集转为 OFD PathObject 与 TextObject（全部以 mm 坐标落纸） */
export function svgToOfdObjects(
  svg: string,
  box: { xMm: number; yMm: number; widthMm: number; heightMm: number },
  allocId: () => number,
  resolveTextFontId?: (fontFamily: string | undefined, text: string) => number,
): OfdPageObject[] {
  const parsed = parseSvgVector(svg)
  if (!parsed) return []

  const scaleX = box.widthMm / parsed.viewBoxWidth
  const scaleY = box.heightMm / parsed.viewBoxHeight
  const out: OfdPageObject[] = []

  // 按颜色分组合批 rect 路径，显著减少 OFD XML 节点数
  const rectByColor = new Map<string, { rgb: [number, number, number]; segs: string[] }>()
  for (const r of parsed.rects) {
    const rgb = parseCssColorToRgb(r.fill ?? '#000000')
    if (!rgb) continue
    const key = rgb.join(',')
    let bucket = rectByColor.get(key)
    if (!bucket) {
      bucket = { rgb, segs: [] }
      rectByColor.set(key, bucket)
    }
    const rx = r.x * scaleX
    const ry = r.y * scaleY
    const rw = r.width * scaleX
    const rh = r.height * scaleY
    bucket.segs.push(
      `M ${fmtMm(rx)} ${fmtMm(ry)} L ${fmtMm(rx + rw)} ${fmtMm(ry)} L ${fmtMm(rx + rw)} ${fmtMm(ry + rh)} L ${fmtMm(rx)} ${fmtMm(ry + rh)} C`,
    )
  }

  for (const bucket of rectByColor.values()) {
    out.push({
      kind: 'path',
      id: allocId(),
      boundary: [box.xMm, box.yMm, box.widthMm, box.heightMm],
      abbreviatedData: bucket.segs.join(' '),
      fill: true,
      stroke: false,
      fillColorRgb: bucket.rgb,
    })
  }

  for (const t of parsed.texts) {
    if (!resolveTextFontId) continue
    const rgb = parseCssColorToRgb(t.fill ?? '#000000') ?? [0, 0, 0]
    const sizeMm = Math.max(0.5, t.fontSize * scaleY)
    const fontId = resolveTextFontId(t.fontFamily, t.text)
    const approxTextW = t.text.length * sizeMm * 0.55
    let textX = t.x * scaleX
    if (t.textAnchor === 'middle') textX = Math.max(0, textX - approxTextW / 2)
    else if (t.textAnchor === 'end') textX = Math.max(0, textX - approxTextW)
    const textY = t.y * scaleY
    out.push({
      kind: 'text',
      id: allocId(),
      boundary: [box.xMm, box.yMm, box.widthMm, box.heightMm],
      fontId,
      sizeMm,
      fillColorRgb: rgb,
      textX,
      textY,
      text: t.text,
    })
  }

  return out
}
