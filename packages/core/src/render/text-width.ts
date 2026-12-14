// 文本宽度估算与单行截断：三端出纸、画布与设计器共用同一份纯逻辑估算，不引 DOM 测量。
// 从 flow-list.ts 迁入估算实现（旧签名/行为不变），新增 truncateTextToWidthMm。
import { pointsToMm } from '../unit-system.js'

export interface TextWidthOptions {
  readonly bold?: boolean
  readonly letterSpacingPt?: number
}

export interface TextFitResult {
  readonly text: string
  readonly truncated: boolean
}

/**
 * 自动宽度结算（§4.5，checkboxLabel/text 共用）：固定构件优先、maxWidth 封顶不放大、
 * 未封顶向上取整 0.01mm、取整后不突破 cap。空内容由调用方跳过（不调用本函数）。
 */
export function settleAutoWidthMm(fixedMm: number, textWidthMm: number, maxWidthMm?: number): number {
  const measured = fixedMm + textWidthMm
  const cap = typeof maxWidthMm === 'number' && Number.isFinite(maxWidthMm) && maxWidthMm > 0 ? maxWidthMm : undefined
  const width = cap !== undefined ? Math.max(fixedMm, Math.min(measured, cap)) : Math.max(fixedMm, measured)
  const rounded = Math.ceil(width * 100 - 1e-9) / 100
  return cap !== undefined && cap >= fixedMm ? Math.min(rounded, cap) : rounded
}

/**
 * 文本宽度估算（mm）。按字符类别累加 em advance：
 * 汉字/全角标点 1em、大写与数字 0.6em、小写 0.5em、半角标点 0.4em、空格 0.28em、
 * 其余（含变音字母、西里尔、emoji）0.75em。等宽感强的中文场景偏差最小。
 * options.bold 仅对 ASCII 字母/数字 ×1.04（CJK 不加宽）；letterSpacingPt 按码点数累加。
 */
export function estimateTextWidthMm(text: string, fontSizePt?: number, options?: TextWidthOptions): number {
  if (!text) return 0
  const em = typeof fontSizePt === 'number' && Number.isFinite(fontSizePt) && fontSizePt > 0
    ? pointsToMm(fontSizePt)
    : pointsToMm(12)
  const bold = options?.bold === true
  const letterSpacingPt = options?.letterSpacingPt
  let units = 0
  for (const ch of text) {
    if (ch === ' ') { units += 0.28; continue }
    const c = ch.codePointAt(0) ?? 0
    let unit: number
    if (
      (c >= 0x3000 && c <= 0x303f)   // CJK 标点
      || (c >= 0x3400 && c <= 0x4dbf) // 扩展 A
      || (c >= 0x4e00 && c <= 0x9fff) // 基本汉字
      || (c >= 0xf900 && c <= 0xfaff) // 兼容汉字
      || (c >= 0xff00 && c <= 0xff60) // 全角字符
      || (c >= 0xffe0 && c <= 0xffe6)
      || c >= 0x20000                  // 扩展 B 及以上
    ) unit = 1
    else if (/^[0-9A-Z]$/.test(ch)) unit = 0.6
    else if (/^[a-z]$/.test(ch)) unit = 0.5
    else if (/^[\u0020-\u007f]$/.test(ch)) unit = 0.4
    else unit = 0.75
    if (bold && /^[0-9A-Za-z]$/.test(ch)) unit *= 1.04
    units += unit
  }
  let mm = units * em
  if (typeof letterSpacingPt === 'number' && Number.isFinite(letterSpacingPt)) {
    mm += Array.from(text).length * pointsToMm(letterSpacingPt)
  }
  return mm
}

/**
 * 单行截断（mm）。整串不超限原样返回；超限按码点切分，二分查找最长前缀 + `…`，
 * 保证 estimate(prefix + '…') <= maxWidthMm。`maxWidthMm <= 0` 或 `…` 放不下返回空串。
 * 与 estimateTextWidthMm 共用粗体/字距参数，保证「测多宽、裁多宽」一致。
 */
export function truncateTextToWidthMm(
  text: string,
  maxWidthMm: number,
  fontSizePt?: number,
  options?: TextWidthOptions,
): TextFitResult {
  if (estimateTextWidthMm(text, fontSizePt, options) <= maxWidthMm) {
    return { text, truncated: false }
  }
  if (!(maxWidthMm > 0)) return { text: '', truncated: true }

  const chars = Array.from(text)
  let lo = 0
  let hi = chars.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    const candidate = chars.slice(0, mid).join('') + '…'
    if (estimateTextWidthMm(candidate, fontSizePt, options) <= maxWidthMm) lo = mid
    else hi = mid - 1
  }
  if (lo === 0) return { text: '', truncated: true }
  return { text: chars.slice(0, lo).join('') + '…', truncated: true }
}
