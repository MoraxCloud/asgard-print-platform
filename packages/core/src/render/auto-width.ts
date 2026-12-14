// 文本类元素自动宽度共用纯逻辑（§4.1）：内容归一化、text 固定构件/结算、元素级分派。
// checkboxLabel 与 text 共用同一套结算公式（settleAutoWidthMm，位于 text-width.ts），
// 差异只在固定构件：checkboxLabel 另有方框 + 间距（在 checkbox.ts）。
import type { ElementOptions, RuntimeElement } from '../designer/types.js'
import { resolveElementType } from '../designer/utils/element-type.js'
import { resolveContentPadding } from './element-padding.js'
import { elementBorderSideMm } from './element-border.js'
import {
  estimateTextWidthMm,
  settleAutoWidthMm,
} from './text-width.js'
import { normalizeFontWeight } from '../print/fonts.js'
import {
  resolveCheckboxAutoWidthFixedMm,
  resolveCheckboxAutoWidthMm,
} from './checkbox.js'

export interface AutoWidthInput {
  readonly fontWeight?: string
  readonly letterSpacing?: number
  readonly fontSize?: number
  readonly borderWidth?: number
  readonly borderStyle?: string
  readonly borderColor?: string
  readonly borders?: ElementOptions['borders']
  readonly contentPaddingLeft?: number
  readonly contentPaddingTop?: number
  readonly contentPaddingRight?: number
  readonly contentPaddingBottom?: number
  readonly maxWidth?: number
}

/** 内容归一化（§4.2）：换行/制表/连续空格折叠为单空格并 trim；非字符串先 String。 */
export function normalizeAutoWidthLabel(label: unknown): string {
  return String(label ?? '').replace(/\s+/g, ' ').trim()
}

/** text 固定构件（mm）：左右元素边框 + 左右内边距；无方框与间距。 */
export function resolveTextAutoWidthFixedMm(o: AutoWidthInput): number {
  const pad = resolveContentPadding(o)
  return elementBorderSideMm(o, 'left') + elementBorderSideMm(o, 'right') + pad.left + pad.right
}

/** text 自动宽度（mm）：空文本返回 null；否则固定构件 + 文本宽，按 §4.5 结算。 */
export function resolveTextAutoWidthMm(o: AutoWidthInput, label: string): number | null {
  const normalized = normalizeAutoWidthLabel(label)
  if (!normalized) return null
  const fixed = resolveTextAutoWidthFixedMm(o)
  const weight = normalizeFontWeight(o.fontWeight)
  const textWidth = estimateTextWidthMm(normalized, o.fontSize ?? 12, {
    bold: weight >= 600,
    letterSpacingPt: Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0,
  })
  return settleAutoWidthMm(fixed, textWidth, o.maxWidth)
}

/** 元素级分派所需最小结构（options 允许为运行时子集，下游函数字段均可选） */
interface AutoWidthElement {
  readonly type?: string
  readonly printElementType?: { readonly type?: string }
  readonly options: Partial<ElementOptions>
}

/** 按 resolveElementType 分派取固定构件（mm）；非 checkboxLabel/text → 0。 */
export function resolveElementAutoWidthFixedMm(el: AutoWidthElement | RuntimeElement | null | undefined, label: string): number {
  const type = resolveElementType(el ?? undefined)
  const o = el?.options
  if (!o) return 0
  if (type === 'checkboxLabel') return resolveCheckboxAutoWidthFixedMm(o, label)
  if (type === 'text') return resolveTextAutoWidthFixedMm(o)
  return 0
}

/**
 * 按 resolveElementType 分派结算自动宽度（mm）；非 checkboxLabel/text → null。
 * checkboxLabel 空标签仍按方框宽投影；text 空文本 → null（保持作者固定宽）。
 */
export function resolveElementAutoWidthMm(
  el: AutoWidthElement | RuntimeElement | null | undefined,
  label: string,
): number | null {
  const type = resolveElementType(el ?? undefined)
  const o = el?.options
  if (!o) return null
  if (type === 'checkboxLabel') return resolveCheckboxAutoWidthMm(o, label)
  if (type === 'text') return resolveTextAutoWidthMm(o, label)
  return null
}
