/**
 * 轻量 SVG 子集解析器（与 export-pdf 方案 A+ 同源契约）：
 * 支持 <g transform="translate" fill> 继承、<rect>、<path>、<text>（含 style 简写与 XML 实体），
 * 输出标准 OFD PathObject 与 TextObject 矢量对象。
 */
import { fmtMm, parseCssColorToRgb, estimateCharAdvancesMm, type OfdPageObject } from './ofd-xml.js'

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

interface SvgPathSegment {
  cmd: 'M' | 'L' | 'C' | 'Q' | 'Z'
  values: number[]
}

const PATH_PARAM_COUNT: Readonly<Record<string, number>> = {
  M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0,
}

function tokenizeSvgPath(d: string): Array<{ command: string; params: number[] }> {
  const tokens: Array<{ command: string; params: number[] }> = []
  const re = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g
  let command = ''
  let params: number[] = []
  for (const match of d.matchAll(re)) {
    const letter = match[1]
    if (letter) {
      if (command) tokens.push({ command, params })
      command = letter
      params = []
      continue
    }
    if (!command) continue
    params.push(Number(match[2]))
  }
  if (command) tokens.push({ command, params })
  return tokens
}

/** SVG 圆弧转三次贝塞尔（按 ≤90° 分段），坐标系与输入一致；OFD 路径指令为 M/L/Q、B(三次贝塞尔)、C(闭合) */
function arcToCubics(
  x1: number, y1: number, rx: number, ry: number, rotationDeg: number,
  largeArc: boolean, sweep: boolean, x2: number, y2: number,
): number[][] {
  if (!(rx > 0) || !(ry > 0)) return [[x1, y1, x2, y2, x2, y2]]
  const phi = (rotationDeg * Math.PI) / 180
  const cosPhi = Math.cos(phi)
  const sinPhi = Math.sin(phi)
  const dx2 = (x1 - x2) / 2
  const dy2 = (y1 - y2) / 2
  const x1p = cosPhi * dx2 + sinPhi * dy2
  const y1p = -sinPhi * dx2 + cosPhi * dy2
  let radiusX = Math.abs(rx)
  let radiusY = Math.abs(ry)
  const lambda = (x1p * x1p) / (radiusX * radiusX) + (y1p * y1p) / (radiusY * radiusY)
  if (lambda > 1) {
    const scale = Math.sqrt(lambda)
    radiusX *= scale
    radiusY *= scale
  }
  const numerator = radiusX * radiusX * radiusY * radiusY
    - radiusX * radiusX * y1p * y1p
    - radiusY * radiusY * x1p * x1p
  const denominator = radiusX * radiusX * y1p * y1p + radiusY * radiusY * x1p * x1p
  const coefficient = (largeArc === sweep ? -1 : 1) * Math.sqrt(Math.max(0, numerator / denominator))
  const cxp = (coefficient * radiusX * y1p) / radiusY
  const cyp = (-coefficient * radiusY * x1p) / radiusX
  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2
  const angle = (ux: number, uy: number, vx: number, vy: number): number => {
    const dot = ux * vx + uy * vy
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy)
    const value = Math.acos(Math.min(1, Math.max(-1, dot / len)))
    return ux * vy - uy * vx < 0 ? -value : value
  }
  const startUx = (x1p - cxp) / radiusX
  const startUy = (y1p - cyp) / radiusY
  const endUx = (-x1p - cxp) / radiusX
  const endUy = (-y1p - cyp) / radiusY
  const theta1 = angle(1, 0, startUx, startUy)
  let delta = angle(startUx, startUy, endUx, endUy)
  if (!sweep && delta > 0) delta -= 2 * Math.PI
  if (sweep && delta < 0) delta += 2 * Math.PI
  const segments = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2)))
  const step = delta / segments
  const point = (ang: number): [number, number] => [
    cx + radiusX * Math.cos(ang) * cosPhi - radiusY * Math.sin(ang) * sinPhi,
    cy + radiusX * Math.cos(ang) * sinPhi + radiusY * Math.sin(ang) * cosPhi,
  ]
  const derivative = (ang: number): [number, number] => [
    -radiusX * Math.sin(ang) * cosPhi - radiusY * Math.cos(ang) * sinPhi,
    -radiusX * Math.sin(ang) * sinPhi + radiusY * Math.cos(ang) * cosPhi,
  ]
  const out: number[][] = []
  let currentAngle = theta1
  let [px, py] = point(currentAngle)
  let [dx, dy] = derivative(currentAngle)
  for (let index = 0; index < segments; index += 1) {
    const nextAngle = currentAngle + step
    const [qx, qy] = point(nextAngle)
    const [ex, ey] = derivative(nextAngle)
    const alpha = (4 / 3) * Math.tan(step / 4)
    out.push([px + alpha * dx, py + alpha * dy, qx - alpha * ex, qy - alpha * ey, qx, qy])
    currentAngle = nextAngle
    px = qx
    py = qy
    dx = ex
    dy = ey
  }
  return out
}

/** 将 SVG path 的 d 展开为绝对坐标段（支持 M/L/H/V/C/S/Q/T/A/Z，隐式重复命令按 M→L 处理） */
function flattenSvgPath(d: string): SvgPathSegment[] {
  const out: SvgPathSegment[] = []
  let cx = 0
  let cy = 0
  let startX = 0
  let startY = 0
  let cubicCtrl: [number, number] | undefined
  let quadCtrl: [number, number] | undefined

  for (const { command, params } of tokenizeSvgPath(d)) {
    const upper = command.toUpperCase()
    const relative = command !== upper
    const count = PATH_PARAM_COUNT[upper]
    if (count === undefined) continue
    if (count === 0) {
      out.push({ cmd: 'Z', values: [] })
      cx = startX
      cy = startY
      cubicCtrl = undefined
      quadCtrl = undefined
      continue
    }
    let cursor = 0
    let first = true
    while (cursor + count <= params.length) {
      const chunk = params.slice(cursor, cursor + count)
      cursor += count
      const requested = upper === 'M' && !first ? 'L' : upper
      first = false
      const absPoint = (x: number, y: number): [number, number] => (relative ? [cx + x, cy + y] : [x, y])
      switch (requested) {
        case 'M': {
          const [x, y] = absPoint(chunk[0]!, chunk[1]!)
          cx = x; cy = y; startX = x; startY = y
          out.push({ cmd: 'M', values: [x, y] })
          break
        }
        case 'L': {
          const [x, y] = absPoint(chunk[0]!, chunk[1]!)
          cx = x; cy = y
          out.push({ cmd: 'L', values: [x, y] })
          break
        }
        case 'H': {
          const x = relative ? cx + chunk[0]! : chunk[0]!
          cx = x
          out.push({ cmd: 'L', values: [x, cy] })
          break
        }
        case 'V': {
          const y = relative ? cy + chunk[0]! : chunk[0]!
          cy = y
          out.push({ cmd: 'L', values: [cx, y] })
          break
        }
        case 'C': {
          const [x1, y1] = absPoint(chunk[0]!, chunk[1]!)
          const [x2, y2] = absPoint(chunk[2]!, chunk[3]!)
          const [x, y] = absPoint(chunk[4]!, chunk[5]!)
          out.push({ cmd: 'C', values: [x1, y1, x2, y2, x, y] })
          cx = x; cy = y
          cubicCtrl = [x2, y2]
          break
        }
        case 'S': {
          const [x2, y2] = absPoint(chunk[0]!, chunk[1]!)
          const [x, y] = absPoint(chunk[2]!, chunk[3]!)
          const x1 = cubicCtrl ? 2 * cx - cubicCtrl[0] : cx
          const y1 = cubicCtrl ? 2 * cy - cubicCtrl[1] : cy
          out.push({ cmd: 'C', values: [x1, y1, x2, y2, x, y] })
          cx = x; cy = y
          cubicCtrl = [x2, y2]
          break
        }
        case 'Q': {
          const [x1, y1] = absPoint(chunk[0]!, chunk[1]!)
          const [x, y] = absPoint(chunk[2]!, chunk[3]!)
          out.push({ cmd: 'Q', values: [x1, y1, x, y] })
          cx = x; cy = y
          quadCtrl = [x1, y1]
          break
        }
        case 'T': {
          const [x, y] = absPoint(chunk[0]!, chunk[1]!)
          const x1 = quadCtrl ? 2 * cx - quadCtrl[0] : cx
          const y1 = quadCtrl ? 2 * cy - quadCtrl[1] : cy
          out.push({ cmd: 'Q', values: [x1, y1, x, y] })
          cx = x; cy = y
          quadCtrl = [x1, y1]
          break
        }
        case 'A': {
          const [x, y] = absPoint(chunk[5]!, chunk[6]!)
          for (const cubic of arcToCubics(cx, cy, chunk[0]!, chunk[1]!, chunk[2]!, chunk[3] !== 0, chunk[4] !== 0, x, y)) {
            out.push({ cmd: 'C', values: cubic })
          }
          cx = x; cy = y
          break
        }
        default:
          break
      }
      if (requested !== 'C' && requested !== 'S') cubicCtrl = undefined
      if (requested !== 'Q' && requested !== 'T') quadCtrl = undefined
    }
  }
  return out
}

function resolveSvgPaint(raw: string | undefined): [number, number, number] | undefined {
  if (raw === undefined) return [0, 0, 0]
  const normalized = raw.trim().toLowerCase()
  if (!normalized || normalized === 'none' || normalized === 'transparent') return undefined
  return parseCssColorToRgb(raw) ?? undefined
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

  const tokenRe = /<\/(g)\s*>|<(text)\b([^>]*)>([\s\S]*?)<\/text\s*>|<(g|rect|path|polygon|polyline)\b([^>]*)>/gi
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
      const own = parseTranslate(attrs)
      const x = Number(getAttr(attrs, 'x') ?? 0) + state.x + own.x
      const y = Number(getAttr(attrs, 'y') ?? 0) + state.y + own.y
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
      const own = parseTranslate(attrs)
      const x = Number(getAttr(attrs, 'x') ?? 0) + state.x + own.x
      const y = Number(getAttr(attrs, 'y') ?? 0) + state.y + own.y
      const width = Number(getAttr(attrs, 'width') ?? 0)
      const height = Number(getAttr(attrs, 'height') ?? 0)
      const fill = getAttr(attrs, 'fill') ?? parseStyleProp(styleAttr, 'fill') ?? state.fill
      if (width > 0 && height > 0) {
        rects.push({ x, y, width, height, fill })
      }
      continue
    }

    const d = getAttr(attrs, 'd') ?? polygonPointsToPath(name, attrs)
    if (!d) continue
    const fill = getAttr(attrs, 'fill') ?? parseStyleProp(styleAttr, 'fill') ?? state.fill
    const stroke = getAttr(attrs, 'stroke') ?? parseStyleProp(styleAttr, 'stroke')
    const sw = Number(getAttr(attrs, 'stroke-width') ?? 0)
    const own = parseTranslate(attrs)
    paths.push({
      d,
      fill,
      stroke,
      strokeWidth: sw > 0 ? sw : undefined,
      translateX: state.x + own.x,
      translateY: state.y + own.y,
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

  // path 与 rect 共用「按填充/描边分组合批」策略：OFD 命令集为 M/L/Q、B(三次贝塞尔)、C(闭合)，圆弧在解析阶段已转三次贝塞尔
  const pathByStyle = new Map<string, {
    fill?: [number, number, number]
    stroke?: [number, number, number]
    lineWidthMm?: number
    segs: string[]
  }>()
  for (const p of parsed.paths) {
    const fillRgb = resolveSvgPaint(p.fill)
    const strokeRgb = resolveSvgPaint(p.stroke === undefined ? 'none' : p.stroke)
    if (!fillRgb && !strokeRgb) continue
    const segments = flattenSvgPath(p.d)
    if (segments.length === 0) continue
    const lineWidthMm = strokeRgb && p.strokeWidth !== undefined
      ? p.strokeWidth * Math.min(scaleX, scaleY)
      : undefined
    const key = `${fillRgb?.join(',') ?? 'none'}|${strokeRgb?.join(',') ?? 'none'}|${lineWidthMm ?? ''}`
    let bucket = pathByStyle.get(key)
    if (!bucket) {
      bucket = { fill: fillRgb, stroke: strokeRgb, lineWidthMm, segs: [] }
      pathByStyle.set(key, bucket)
    }
    const translateX = p.translateX ?? 0
    const translateY = p.translateY ?? 0
    const mapX = (value: number): number => (value + translateX) * scaleX
    const mapY = (value: number): number => (value + translateY) * scaleY
    for (const segment of segments) {
      if (segment.cmd === 'Z') {
        bucket.segs.push('C')
        continue
      }
      if (segment.cmd === 'M' || segment.cmd === 'L') {
        bucket.segs.push(`${segment.cmd} ${fmtMm(mapX(segment.values[0]!))} ${fmtMm(mapY(segment.values[1]!))}`)
        continue
      }
      if (segment.cmd === 'Q') {
        bucket.segs.push(
          `Q ${fmtMm(mapX(segment.values[0]!))} ${fmtMm(mapY(segment.values[1]!))} ${fmtMm(mapX(segment.values[2]!))} ${fmtMm(mapY(segment.values[3]!))}`,
        )
        continue
      }
      bucket.segs.push(
        `B ${fmtMm(mapX(segment.values[0]!))} ${fmtMm(mapY(segment.values[1]!))} ${fmtMm(mapX(segment.values[2]!))} ${fmtMm(mapY(segment.values[3]!))} ${fmtMm(mapX(segment.values[4]!))} ${fmtMm(mapY(segment.values[5]!))}`,
      )
    }
  }

  for (const bucket of pathByStyle.values()) {
    out.push({
      kind: 'path',
      id: allocId(),
      boundary: [box.xMm, box.yMm, box.widthMm, box.heightMm],
      abbreviatedData: bucket.segs.join(' '),
      fill: bucket.fill !== undefined,
      stroke: bucket.stroke !== undefined,
      lineWidthMm: bucket.lineWidthMm,
      fillColorRgb: bucket.fill,
      strokeColorRgb: bucket.stroke,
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
      deltaX: estimateCharAdvancesMm(t.text, sizeMm),
    })
  }

  return out
}
