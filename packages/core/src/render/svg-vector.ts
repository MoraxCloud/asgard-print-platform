export interface ParsedSvgRect extends Paint {
  x: number
  y: number
  width: number
  height: number
}

export interface ParsedSvgPath extends Paint {
  d: string
  /** 父级 <g transform> 累积的平移（SVG 用户坐标） */
  translateX?: number
  translateY?: number
  scale?: number
}

export interface ParsedSvgText extends Paint {
  x: number
  y: number
  text: string
  fontSize: number
  fontFamily?: string
  textAnchor?: 'start' | 'middle' | 'end'
}

export interface ParsedSvgVector {
  viewBoxWidth: number
  viewBoxHeight: number
  rects: ParsedSvgRect[]
  paths: ParsedSvgPath[]
  texts: ParsedSvgText[]
}

function getAttr(tag: string, name: string): string | undefined {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(["'])(.*?)\\1`, 'i')
  const raw = tag.match(re)?.[2]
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

export interface SvgClip { x: number; y: number; width: number; height: number }
interface Paint {
  fill?: string
  stroke?: string
  strokeWidth?: number
  fillOpacity?: number
  strokeOpacity?: number
  clip?: SvgClip
}

function alpha(value: string | undefined): number {
  if (value === undefined) return 1
  const n = value.endsWith('%') ? Number(value.slice(0, -1)) / 100 : Number(value)
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0
}

function colorAlpha(value?: string): number {
  if (!value) return 1
  if (/^(none|transparent)$/i.test(value)) return 0
  return alpha(value.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([.\d%]+)\s*\)$/i)?.[1])
}

// 只接受一个轴对齐的矩形，无法还原的裁剪区域不输出内容。
function clipRect(body: string): SvgClip | undefined {
  const tag = body.trim()
  if (/transform\s*=/.test(tag)) return
  if (/^<rect\b[^>]*\/?>(?:\s*<\/rect>)?$/i.test(tag)) {
    const x = Number(getAttr(tag, 'x') ?? 0)
    const y = Number(getAttr(tag, 'y') ?? 0)
    const width = Number(getAttr(tag, 'width'))
    const height = Number(getAttr(tag, 'height'))
    if ([x, y, width, height].every(Number.isFinite) && width > 0 && height > 0) return { x, y, width, height }
  }
  const d = getAttr(tag, 'd')
  if (!d || !/^<path\b[^>]*\/?>(?:\s*<\/path>)?$/i.test(tag)) return
  const m = d.match(/^M\s*([-\d.]+)[ ,]+([-\d.]+)\s*([Ll])\s*([-\d.]+)[ ,]+([-\d.]+)\s*\3\s*([-\d.]+)[ ,]+([-\d.]+)\s*\3\s*([-\d.]+)[ ,]+([-\d.]+)\s*[zZ]$/)
  if (!m) return
  const [x,y,a,b,c,d2,e,f] = [1,2,4,5,6,7,8,9].map(i => Number(m[i])) as [number,number,number,number,number,number,number,number]
  const relative = m[3] === 'l'
  const width = relative ? a : a - x
  const height = relative ? d2 : d2 - y
  if (width > 0 && height > 0 && (relative
    ? b === 0 && c === 0 && e === -width && f === 0
    : b === y && c === a && e === x && f === d2)) return { x, y, width, height }
}

function svgStyles(svg: string) {
  const rules: { name: string; style: string }[] = []
  const uncertain = new Set<string>()
  const clips = new Map<string, SvgClip>()
  for (const m of svg.matchAll(/<clipPath\b([^>]*)>([\s\S]*?)<\/clipPath>/gi)) {
    const id = getAttr(m[1]!, 'id')
    const clip = clipRect(m[2]!)
    if (id && clip && !/objectBoundingBox|transform\s*=/.test(m[1]!)) clips.set(id, clip)
  }
  for (const sheet of svg.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = sheet[1]!.replace(/\/\*[\s\S]*?\*\/|<!\[CDATA\[|\]\]>/g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      for (const sel of m[1]!.split(',')) {
        const name = sel.trim().match(/^\.([\w-]+)$/)?.[1]
        if (name) rules.push({ name, style: m[2]! })
        else if (!sel.includes(':') && /(?:fill|opacity|clip-path)\s*:/.test(m[2]!)) {
          // 复杂静态选择器无法可靠求值，避免回退为实黑填充。
          for (const token of sel.matchAll(/\.([\w-]+)/g)) uncertain.add(token[1]!)
        }
      }
    }
  }
  return (attrs: string, parent: State): State => {
    const classes = getAttr(attrs, 'class')?.split(/\s+/)
    const styles = [getAttr(attrs, 'style'), ...rules.filter(r => classes?.includes(r.name)).reverse().map(r => r.style)]
    const prop = (key: string) => {
      for (const style of styles) {
        const value = parseStyleProp(style, key)
        if (value) return value.replace(/\s*!important$/i, '')
      }
      return getAttr(attrs, key)?.trim()
    }
    const shift = parseTranslate(attrs)
    // ECharts 折线标记使用等比矩阵，路径坐标和描边随之缩放。
    const matrix = getAttr(attrs, 'transform')?.match(/^matrix\(([^)]+)\)$/)?.[1]?.trim().split(/[\s,]+/).map(Number)
    let scale = parent.scale
    if (matrix?.length === 6 && matrix.every(Number.isFinite) && matrix[1] === 0 && matrix[2] === 0 &&
        matrix[0] === matrix[3] && matrix[0]! > 0) {
      scale *= matrix[0]!
      shift.x = matrix[4]!
      shift.y = matrix[5]!
    }
    const x = parent.x + shift.x * parent.scale
    const y = parent.y + shift.y * parent.scale
    const ref = prop('clip-path')
    let clip = parent.clip
    let hidden = parent.hidden || classes?.some(name => uncertain.has(name)) || prop('display') === 'none'
    if (ref && ref !== 'none') {
      const box = clips.get(ref.match(/^url\(\s*['"]?#([^'")\s]+)['"]?\s*\)$/)?.[1] ?? '')
      if (!box) hidden = true
      else {
        const left = Math.max(x + scale * box.x, clip?.x ?? -Infinity)
        const top = Math.max(y + scale * box.y, clip?.y ?? -Infinity)
        const width = Math.min(x + scale * box.x + scale * box.width, clip ? clip.x + clip.width : Infinity) - left
        const height = Math.min(y + scale * box.y + scale * box.height, clip ? clip.y + clip.height : Infinity) - top
        clip = { x: left, y: top, width, height }
        if (width <= 0 || height <= 0) hidden = true
      }
    }
    const width = prop('stroke-width')
    return { x, y, scale, clip, hidden, opacity: parent.opacity * alpha(prop('opacity')),
      fill: prop('fill') ?? parent.fill, stroke: prop('stroke') ?? parent.stroke,
      strokeWidth: width === undefined ? parent.strokeWidth : Number.parseFloat(width),
      fillOpacity: alpha(prop('fill-opacity') ?? String(parent.fillOpacity ?? 1)),
      strokeOpacity: alpha(prop('stroke-opacity') ?? String(parent.strokeOpacity ?? 1)) }
  }
}

interface State extends Paint { scale: number; x: number; y: number; opacity: number; hidden?: boolean }

function visiblePaint(s: State): Paint | undefined {
  if (s.hidden || !s.opacity) return
  const fa = s.opacity * s.fillOpacity! * colorAlpha(s.fill)
  const sa = s.stroke && (s.strokeWidth ?? 1) > 0 ? s.opacity * s.strokeOpacity! * colorAlpha(s.stroke) : 0
  if (!fa && !sa) return
  return { fill: fa ? s.fill : 'none', ...(sa ? { stroke: s.stroke, strokeWidth: s.strokeWidth ?? 1 } : {}),
    ...(fa < 1 ? { fillOpacity: fa } : {}), ...(sa && sa < 1 ? { strokeOpacity: sa } : {}),
    ...(s.clip ? { clip: s.clip } : {}) }
}

/** 读取标签上的 translate 平移量（<g> 与图元自身均适用） */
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

/** 圆/椭圆用四段三次贝塞尔逼近，控制点系数 4/3·(√2−1)。 */
const ELLIPSE_KAPPA = 0.5522847498307936

function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  const kx = rx * ELLIPSE_KAPPA
  const ky = ry * ELLIPSE_KAPPA
  return [
    `M ${cx - rx} ${cy}`,
    `C ${cx - rx} ${cy - ky} ${cx - kx} ${cy - ry} ${cx} ${cy - ry}`,
    `C ${cx + kx} ${cy - ry} ${cx + rx} ${cy - ky} ${cx + rx} ${cy}`,
    `C ${cx + rx} ${cy + ky} ${cx + kx} ${cy + ry} ${cx} ${cy + ry}`,
    `C ${cx - kx} ${cy + ry} ${cx - rx} ${cy + ky} ${cx - rx} ${cy}`,
    'Z',
  ].join(' ')
}

/** line/circle/ellipse 转为路径数据（用户坐标，不含 <g> 平移）。 */
function basicShapePath(name: string, attrs: string): string | undefined {
  const num = (key: string): number => {
    const value = Number(getAttr(attrs, key))
    return Number.isFinite(value) ? value : 0
  }
  if (name === 'line') return `M ${num('x1')} ${num('y1')} L ${num('x2')} ${num('y2')}`
  if (name === 'circle') {
    const r = num('r')
    return r > 0 ? ellipsePath(num('cx'), num('cy'), r, r) : undefined
  }
  const rx = num('rx')
  const ry = num('ry')
  return rx > 0 && ry > 0 ? ellipsePath(num('cx'), num('cy'), rx, ry) : undefined
}

/**
 * 轻量解析条码/二维码/图片产出的 SVG 子集（<g> / <rect> / <path> / <polygon> / <polyline> / <line> / <circle> / <ellipse> / <text>），避免引入 DOM 依赖，支持 Worker 运行。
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
  const resolve = svgStyles(svg)
  const root = resolve(svgTag, { x: 0, y: 0, scale: 1, opacity: 1 })
  const stack: State[] = []
  let ctxState = root
  // 定义中的路径只能作为引用目标，绝不能当作正文图形。
  svg = svg.replace(/<!--[\s\S]*?-->|<(defs|style|clipPath|mask|symbol|pattern)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')

  const tokenRe = /<\/(g)\s*>|<(text)\b([^>]*)>([\s\S]*?)<\/text\s*>|<(g|rect|path|polygon|polyline|line|circle|ellipse)\b([^>]*)>/gi
  for (const match of svg.matchAll(tokenRe)) {
    if (match[1]) {
      ctxState = stack.pop() ?? root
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
      const state = resolve(attrs, ctxState)
      const paint = visiblePaint(state)
      if (!paint || paint.fill === 'none') continue
      const x = Number(getAttr(attrs, 'x') ?? 0) * state.scale + state.x
      const y = Number(getAttr(attrs, 'y') ?? 0) * state.scale + state.y
      texts.push({ x, y, text: content, fontSize: fontSize * state.scale, fontFamily, textAnchor, ...paint })
      continue
    }

    const name = match[5]!.toLowerCase()
    const attrs = match[6] ?? ''
    const state = resolve(attrs, ctxState)
    if (name === 'g') {
      if (attrs.trimEnd().endsWith('/')) continue
      stack.push(ctxState)
      ctxState = state
      continue
    }
    const paint = visiblePaint(state)
    if (!paint) continue
    if (name === 'rect') {
      const x = Number(getAttr(attrs, 'x') ?? 0) * state.scale + state.x
      const y = Number(getAttr(attrs, 'y') ?? 0) * state.scale + state.y
      const width = Number(getAttr(attrs, 'width')) * state.scale
      const height = Number(getAttr(attrs, 'height')) * state.scale
      if (paint.strokeWidth) paint.strokeWidth *= state.scale
      if (width > 0 && height > 0) rects.push({ x, y, width, height, ...paint })
      continue
    }
    const d = getAttr(attrs, 'd') ?? polygonPointsToPath(name, attrs) ?? basicShapePath(name, attrs)
    if (!d) continue
    if (name === 'line' && !paint.stroke) continue
    paths.push({
      d,
      ...paint,
      ...(name === 'line' ? { fill: 'none' } : {}),
      ...(state.scale !== 1 ? { scale: state.scale } : {}),
      translateX: state.x,
      translateY: state.y,
    })
  }
  return { viewBoxWidth, viewBoxHeight, rects, paths, texts }
}
