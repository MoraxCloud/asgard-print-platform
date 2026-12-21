import { parseSvgVector, type SvgClip } from '@worm-print-platform/core'
export { parseSvgVector }
export type { ParsedSvgRect, ParsedSvgPath, ParsedSvgText, ParsedSvgVector } from '@worm-print-platform/core'

import { fmtMm, parseCssColorToRgb, estimateCharAdvancesMm, type OfdPageObject } from './ofd-xml.js'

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

  // OFD 的 Boundary 既是裁剪框也是局部坐标原点。
  const bounds = (area?: SvgClip): [number, number, number, number] => area
    ? [box.xMm + area.x * scaleX, box.yMm + area.y * scaleY, area.width * scaleX, area.height * scaleY]
    : [box.xMm, box.yMm, box.widthMm, box.heightMm]
  const alpha = (value?: number) => value === undefined ? undefined : Math.round(value * 255)
  const rects = parsed.rects.map(r => ({
    ...r, scale: 1, translateX: r.x, translateY: r.y,
    d: `M0 0 L${r.width} 0 L${r.width} ${r.height} L0 ${r.height} Z`,
  }))

  const pathByStyle = new Map<string, {
    fill?: [number, number, number]
    stroke?: [number, number, number]
    lineWidthMm?: number
    alpha?: number
    clip?: SvgClip
    segs: string[]
  }>()
  const shapes = [...rects, ...parsed.paths]
  // OFD 对象只有一个 Alpha，透明度不同的填充与描边分别输出。
  for (const p of shapes.flatMap(shape => {
    if (shape.stroke && shape.fill !== 'none' && shape.fillOpacity !== shape.strokeOpacity) {
      return [{ ...shape, stroke: undefined }, { ...shape, fill: 'none' }]
    }
    return [shape]
  })) {
    const fillRgb = resolveSvgPaint(p.fill)
    const strokeRgb = resolveSvgPaint(p.stroke === undefined ? 'none' : p.stroke)
    if (!fillRgb && !strokeRgb) continue
    const segments = flattenSvgPath(p.d)
    if (segments.length === 0) continue
    const scale = p.scale ?? 1
    const lineWidthMm = strokeRgb && p.strokeWidth !== undefined
      ? p.strokeWidth * scale * Math.min(scaleX, scaleY)
      : undefined
    const opacity = alpha(fillRgb ? p.fillOpacity : p.strokeOpacity)
    const key = `${opacity}|${JSON.stringify(p.clip)}|${fillRgb?.join(',') ?? 'none'}|${strokeRgb?.join(',') ?? 'none'}|${lineWidthMm ?? ''}`
    let bucket = pathByStyle.get(key)
    if (!bucket) {
      bucket = { alpha: opacity, clip: p.clip, fill: fillRgb, stroke: strokeRgb, lineWidthMm, segs: [] }
      pathByStyle.set(key, bucket)
    }
    const translateX = (p.translateX ?? 0) - (p.clip?.x ?? 0)
    const translateY = (p.translateY ?? 0) - (p.clip?.y ?? 0)
    const mapX = (value: number): number => (value * scale + translateX) * scaleX
    const mapY = (value: number): number => (value * scale + translateY) * scaleY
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
      boundary: bounds(bucket.clip),
      alpha: bucket.alpha,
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
      boundary: bounds(t.clip),
      alpha: alpha(t.fillOpacity),
      fontId,
      sizeMm,
      fillColorRgb: rgb,
      textX: textX - (t.clip?.x ?? 0) * scaleX,
      textY: textY - (t.clip?.y ?? 0) * scaleY,
      text: t.text,
      deltaX: estimateCharAdvancesMm(t.text, sizeMm),
    })
  }

  return out
}
