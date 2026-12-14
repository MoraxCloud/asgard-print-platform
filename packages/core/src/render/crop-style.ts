/**
 * 剪裁取位与放大的声明单点（画布 / 预览 / 出纸三端共用）。
 *
 * 「剪裁」（`fit: 'cover'`）把图等比铺满框，图与框同比例时画面刚好等于框——没有任何东西可裁，
 * 所以放大比例 `fitScale` 把画面按百分比再推大，两轴同时溢出，锚点才真的裁得动。
 *
 * 放大用 `transform: scale()` 而不是撑大 img 盒：object-position 把画面的 x% 点钉在框的 x% 处，
 * transform 以同一比例的 transform-origin 为不动点放大，于是「取位点＝放大中心」两件事共用一个值，
 * 三端不必各推一遍落点公式。放大后的画面由元素框 / 单元格盒的 overflow:hidden 裁掉。
 */

/** 锚点是自由 CSS 值，escapeInlineStyleValue 挡不住用 `;` 追加声明，故按角色白名单整条丢弃 */
const OBJECT_POSITION_UNSAFE = /[;"'<>\\(){}\[\]@!#]/
const OBJECT_POSITION_MAX_LEN = 64

/** 放大比例区间（%）：100＝不放大（存量形态），上限防止画面被推到无意义尺度 */
export const CROP_SCALE_MIN = 100
export const CROP_SCALE_MAX = 400

/** 净化锚点：非法字符、超长、空值一律给空串（宿主 CSSOM 同样会丢弃非法值，两端行为一致） */
export function sanitizeObjectPosition(value?: string): string {
  const v = (value ?? '').trim()
  if (!v || v.length > OBJECT_POSITION_MAX_LEN || OBJECT_POSITION_UNSAFE.test(v)) return ''
  return v
}

/** 只有剪裁档有可裁的边，故只有它消费放大比例；100 与非法值都归成 undefined＝不落声明 */
export function cropScalePct(fit: string | undefined, scale: number | undefined): number | undefined {
  if ((fit || 'contain') !== 'cover') return undefined
  if (typeof scale !== 'number' || !Number.isFinite(scale)) return undefined
  const pct = Math.round(scale)
  if (pct <= CROP_SCALE_MIN) return undefined
  return Math.min(pct, CROP_SCALE_MAX)
}

/**
 * 剪裁相关的样式声明（camelCase 键，宿主直接展开进 style 对象；出纸端按键名转 kebab 内联）。
 * 放大时 transform-origin 复用同一条锚点值：取位点即放大不动点，缺一半都会跑偏。
 */
export function cropStyleDeclarations(
  fit: string | undefined,
  scale: number | undefined,
  objectPosition?: string,
): Record<string, string> {
  const pos = sanitizeObjectPosition(objectPosition)
  const out: Record<string, string> = {}
  if (pos) out.objectPosition = pos
  const pct = cropScalePct(fit, scale)
  if (pct !== undefined) {
    out.transform = `scale(${Number((pct / 100).toFixed(2))})`
    out.transformOrigin = pos || '50% 50%'
  }
  return out
}

/** object-position 解析后的锚点比例（0~1，左上为原点）。 */
export interface CropAnchor {
  x: number
  y: number
}

const OBJECT_POSITION_KEYWORDS: Record<string, number> = {
  left: 0,
  top: 0,
  center: 0.5,
  right: 1,
  bottom: 1,
}

/**
 * 解析 object-position 为锚点比例：支持百分比与 left/top/center/right/bottom 关键字。
 * 长度值（px 等）依赖盒子尺寸，此处不参与；无法解析的轴按 50%。
 */
export function parseObjectPosition(value?: string): CropAnchor {
  const tokens = sanitizeObjectPosition(value).split(/\s+/).filter(Boolean)
  const resolve = (token: string | undefined, axis: 'x' | 'y'): number | undefined => {
    if (!token) return undefined
    const lower = token.toLowerCase()
    if (lower.endsWith('%')) {
      const n = Number.parseFloat(lower)
      return Number.isFinite(n) ? n / 100 : undefined
    }
    const keyword = OBJECT_POSITION_KEYWORDS[lower]
    if (keyword === undefined) return undefined
    // 关键字有轴向：top/bottom 只作用于 y，left/right 只作用于 x，center 两轴皆可
    if (axis === 'x' && (lower === 'top' || lower === 'bottom')) return undefined
    if (axis === 'y' && (lower === 'left' || lower === 'right')) return undefined
    return keyword
  }
  const first = resolve(tokens[0], 'x')
  const second = resolve(tokens[1], 'y')
  if (tokens.length <= 1) {
    const only = tokens[0]?.toLowerCase()
    if (only === 'top' || only === 'bottom') return { x: 0.5, y: OBJECT_POSITION_KEYWORDS[only]! }
    return { x: first ?? 0.5, y: 0.5 }
  }
  return { x: first ?? 0.5, y: second ?? 0.5 }
}

/** 从 CSS transform 矩阵读取等比缩放系数（非 matrix 或非法值返回 1）。 */
export function parseTransformScale(transform?: string): number {
  const match = /matrix\(([^)]+)\)/i.exec(transform ?? '')
  if (!match) return 1
  const [a, b] = match[1]!.split(',').map(v => Number.parseFloat(v.trim()))
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 1
  const scale = Math.hypot(a!, b!)
  return scale > 0 ? scale : 1
}

export interface ImageFitInput {
  boxWidth: number
  boxHeight: number
  /** 图片内在尺寸，必须与盒子同单位 */
  imageWidth: number
  imageHeight: number
  fit?: string
  objectPosition?: string
  /** transform 放大系数（剪裁剪裁档的 fitScale），缺省 1 */
  scale?: number
}

export interface ImageFitResult {
  /** 相对盒子左上角的绘制矩形 */
  x: number
  y: number
  width: number
  height: number
  /** 绘制矩形是否超出盒子（需要裁剪） */
  clip: boolean
}

/**
 * 按 CSS object-fit / object-position（含剪裁放大）计算图片在盒子内的绘制矩形，
 * 供 PDF / OFD 等出纸端与浏览器打印对齐。内在尺寸未知时退化为铺满。
 */
export function fitImageRect(input: ImageFitInput): ImageFitResult {
  const { boxWidth: bw, boxHeight: bh, imageWidth: iw, imageHeight: ih } = input
  const fit = input.fit || 'fill'
  const anchor = parseObjectPosition(input.objectPosition)
  const valid = iw > 0 && ih > 0 && bw > 0 && bh > 0
  let width = bw
  let height = bh
  if (valid) {
    const containScale = Math.min(bw / iw, bh / ih)
    if (fit === 'contain') {
      width = iw * containScale
      height = ih * containScale
    } else if (fit === 'cover') {
      const coverScale = Math.max(bw / iw, bh / ih)
      width = iw * coverScale
      height = ih * coverScale
    } else if (fit === 'none') {
      width = iw
      height = ih
    } else if (fit === 'scale-down') {
      const s = Math.min(1, containScale)
      width = iw * s
      height = ih * s
    }
  }
  let x = (bw - width) * anchor.x
  let y = (bh - height) * anchor.y
  const scale = input.scale !== undefined && Number.isFinite(input.scale) && input.scale > 0 ? input.scale : 1
  if (scale !== 1) {
    // transform-origin 与 object-position 同点：以锚点为不动点放大
    const ax = bw * anchor.x
    const ay = bh * anchor.y
    x = ax + (x - ax) * scale
    y = ay + (y - ay) * scale
    width *= scale
    height *= scale
  }
  const eps = 0.01
  const clip = x < -eps || y < -eps || x + width > bw + eps || y + height > bh + eps
  return { x, y, width, height, clip }
}

/**
 * 从含 transform 的包围盒反推布局盒：transform-origin 为 object-position 锚点，
 * 即 `rect = origin + (layout - origin) * scale`。
 */
export function unscaleTransformedRect(
  rect: { x: number; y: number; width: number; height: number },
  scale: number,
  objectPosition?: string,
): { x: number; y: number; width: number; height: number } {
  if (!(scale > 0) || scale === 1) return rect
  const anchor = parseObjectPosition(objectPosition)
  const width = rect.width / scale
  const height = rect.height / scale
  return {
    x: rect.x + width * anchor.x * (scale - 1),
    y: rect.y + height * anchor.y * (scale - 1),
    width,
    height,
  }
}

