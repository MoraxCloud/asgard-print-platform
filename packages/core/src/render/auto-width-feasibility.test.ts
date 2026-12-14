// 自动宽度设计（2026-12-12-checkbox-label-auto-width-design.md）的 TDD 可行性验证尖刺。
//
// 目的：在投入正式实现前，用可执行断言验证设计文档 §4.1–§4.6 的核心口径是否自洽、
// 是否能直接复用现有 helper（pointsToMm / estimateTextWidthMm / resolveCheckboxBoxSizeFromOptions /
// resolveContentPadding）。本文件里的 *Spike 函数是设计算法的临时投影，不是生产实现；
// 正式实现落地在 text-width.ts / auto-width.ts 后，本文件应改为直接 import 生产函数。
//
// 命令：cd packages/core && npx vitest run src/render/auto-width-feasibility.test.ts

import { describe, it, expect } from 'vitest'
import { pointsToMm } from '../unit-system.js'
import { estimateTextWidthMm as estimateFromFlowList } from './flow-list.js'
import { resolveCheckboxBoxSizeFromOptions } from './checkbox.js'
import { resolveContentPadding } from './element-padding.js'
import { resolveElementBorder } from './element-border.js'

// ── 设计 §4.1 的临时实现（待生产模块替换） ──────────────────────────────

interface EstimateOpts {
  readonly bold?: boolean
  readonly letterSpacingPt?: number
}

function estimateSpike(text: string, fontSizePt = 12, opts: EstimateOpts = {}): number {
  if (!text) return 0
  const em = Number.isFinite(fontSizePt) && fontSizePt > 0 ? pointsToMm(fontSizePt) : pointsToMm(12)
  let units = 0
  for (const ch of text) {
    if (ch === ' ') { units += 0.28; continue }
    const c = ch.codePointAt(0) ?? 0
    let u: number
    if (c >= 0x3000 && c <= 0x303f || c >= 0x3400 && c <= 0x4dbf ||
        c >= 0x4e00 && c <= 0x9fff || c >= 0xf900 && c <= 0xfaff ||
        c >= 0xff00 && c <= 0xff60 || c >= 0xffe0 && c <= 0xffe6 || c >= 0x20000) u = 1
    else if (/^[0-9A-Z]$/.test(ch)) u = 0.6
    else if (/^[a-z]$/.test(ch)) u = 0.5
    else if (/^[\u0020-\u007f]$/.test(ch)) u = 0.4
    else u = 0.75
    // 设计 §4.4：bold 只加宽 ASCII 字母/数字；CJK 不放大
    if (opts.bold && /^[0-9A-Za-z]$/.test(ch)) u *= 1.04
    units += u
  }
  let mm = units * em
  if (Number.isFinite(opts.letterSpacingPt)) mm += Array.from(text).length * pointsToMm(opts.letterSpacingPt!)
  return mm
}

function normalizeSpike(label: unknown): string {
  return String(label ?? '').replace(/\s+/g, ' ').trim()
}

/** 设计 §4.5：最长前缀 + …，二分，保证 estimate(prefix+'…') <= maxWidth */
function truncateSpike(text: string, maxWidthMm: number, fontSizePt = 12, opts: EstimateOpts = {}) {
  if (estimateSpike(text, fontSizePt, opts) <= maxWidthMm) return { text, truncated: false }
  if (!(maxWidthMm > 0)) return { text: '', truncated: true }
  const chars = Array.from(text)
  let lo = 0
  let hi = chars.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (estimateSpike(chars.slice(0, mid).join('') + '…', fontSizePt, opts) <= maxWidthMm) lo = mid
    else hi = mid - 1
  }
  if (lo === 0) return { text: '', truncated: true }
  return { text: chars.slice(0, lo).join('') + '…', truncated: true }
}

interface SpikeOpts {
  readonly width?: number
  readonly height?: number
  readonly fontSize?: number
  readonly checkboxSizeMode?: 'fontSize'
  readonly labelGap?: number
  readonly maxWidth?: number
  readonly fontWeight?: string
  readonly letterSpacing?: number
  readonly borderWidth?: number
  readonly contentPaddingLeft?: number
  readonly contentPaddingRight?: number
  readonly contentPaddingTop?: number
  readonly contentPaddingBottom?: number
}

function borderSideMm(o: SpikeOpts, side: 'left' | 'right'): number {
  const border = resolveElementBorder('checkboxLabel', o as never)
  const edge = border?.edges[side] ?? border?.all
  if (!edge || edge.borderStyle === 'none') return 0
  return pointsToMm(parseFloat(edge.borderWidth) || 0)
}

function fixedCheckboxMm(o: SpikeOpts): number {
  const pad = resolveContentPadding(o as never)
  const bl = borderSideMm(o, 'left')
  const br = borderSideMm(o, 'right')
  const tempWidth = Math.max(o.width ?? 0, (o.height ?? 0) + pad.left + pad.right)
  const box = resolveCheckboxBoxSizeFromOptions('label', { ...o, width: tempWidth } as never).edgeMm
  const gap = Number.isFinite(o.labelGap) ? o.labelGap! : 1.5
  return bl + br + pad.left + pad.right + box + gap
}

function fixedTextMm(o: SpikeOpts): number {
  const pad = resolveContentPadding(o as never)
  return borderSideMm(o, 'left') + borderSideMm(o, 'right') + pad.left + pad.right
}

function settleSpike(o: SpikeOpts, labelRaw: unknown, fixed: number): number | null {
  const label = normalizeSpike(labelRaw)
  if (!label) return null
  const weight = o.fontWeight === 'bold' || o.fontWeight === 'bolder' || Number(o.fontWeight) >= 600 ? 700 : 400
  const textWidth = estimateSpike(label, o.fontSize ?? 12, {
    bold: weight >= 600,
    letterSpacingPt: Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0,
  })
  const measured = fixed + textWidth
  const cap = Number.isFinite(o.maxWidth) && o.maxWidth! > 0 ? o.maxWidth! : undefined
  const width = cap !== undefined ? Math.max(fixed, Math.min(measured, cap)) : Math.max(fixed, measured)
  const rounded = Math.ceil(width * 100 - 1e-9) / 100
  return cap !== undefined && cap >= fixed ? Math.min(rounded, cap) : rounded
}

const base: SpikeOpts = {
  width: 30, height: 6, fontSize: 10, checkboxSizeMode: 'fontSize', labelGap: 1.5,
}

// ── 验证 ────────────────────────────────────────────────────────────────

describe('可行性：设计 §4.1 文本宽度估算与现有 flow-list 同源', () => {
  it('pointsToMm(10) ≈ 3.5278mm', () => {
    expect(pointsToMm(10)).toBeCloseTo(3.5278, 4)
  })

  it('CJK/数字/小写/标点/空格系数与 flow-list 现有实现逐字一致', () => {
    for (const s of ['种', '育肥猪', 'ABC123', 'abc', 'Hi, 猪', 'a b']) {
      expect(estimateSpike(s, 10)).toBeCloseTo(estimateFromFlowList(s, 10), 10)
    }
  })

  it('bold 只加宽 ASCII，CJK 不放大；letterSpacing 按码点数', () => {
    expect(estimateSpike('播', 10, { bold: true })).toBeCloseTo(estimateSpike('播', 10), 10)
    expect(estimateSpike('A', 10, { bold: true })).toBeCloseTo(estimateSpike('A', 10) * 1.04, 10)
    expect(estimateSpike('猪', 10, { letterSpacingPt: 1 })).toBeCloseTo(3.5278 + pointsToMm(1), 4)
  })
})

describe('可行性：设计 §4.6 checkboxLabel 样例宽度', () => {
  it('固定构件 = 方框 3.5278 + 间距 1.5 = 5.0278mm', () => {
    expect(fixedCheckboxMm(base)).toBeCloseTo(5.0278, 4)
  })

  it('1/2/3 字宽度 8.56 / 12.09 / 15.62mm', () => {
    expect(settleSpike(base, '种', fixedCheckboxMm(base))).toBeCloseTo(8.56, 2)
    expect(settleSpike(base, '种猪', fixedCheckboxMm(base))).toBeCloseTo(12.09, 2)
    expect(settleSpike(base, '育肥猪', fixedCheckboxMm(base))).toBeCloseTo(15.62, 2)
  })

  it('0.75pt 左右元素边框各 +0.2646mm → 9.09 / 12.62 / 16.15mm', () => {
    const o = { ...base, borderWidth: 0.75 }
    expect(fixedCheckboxMm(o)).toBeCloseTo(5.0278 + 2 * pointsToMm(0.75), 4)
    expect(settleSpike(o, '种', fixedCheckboxMm(o))).toBeCloseTo(9.09, 2)
    expect(settleSpike(o, '种猪', fixedCheckboxMm(o))).toBeCloseTo(12.62, 2)
    expect(settleSpike(o, '育肥猪', fixedCheckboxMm(o))).toBeCloseTo(16.15, 2)
  })

  it('maxWidth=12 封顶 12mm，可用宽 6.9722mm，可见文本 育…', () => {
    const o = { ...base, maxWidth: 12 }
    const w = settleSpike(o, '育肥猪', fixedCheckboxMm(o))!
    expect(w).toBe(12)
    const labelWidth = Math.max(0, w - fixedCheckboxMm(o))
    expect(labelWidth).toBeCloseTo(6.9722, 4)
    expect(truncateSpike('育肥猪', labelWidth, 10).text).toBe('育…')
  })

  it('maxWidth=4 (< fixed) 固定构件优先，宽 5.03mm，可见文本为空', () => {
    const o = { ...base, maxWidth: 4 }
    const w = settleSpike(o, '育肥猪', fixedCheckboxMm(o))!
    expect(w).toBeCloseTo(5.03, 2)
    expect(truncateSpike('育肥猪', Math.max(0, w - fixedCheckboxMm(o)), 10).text).toBe('')
  })

  it('maxWidth=12.001 不被向上取整突破上限', () => {
    const o = { ...base, maxWidth: 12.001 }
    expect(settleSpike(o, '育肥猪', fixedCheckboxMm(o))).toBe(12.001)
  })

  it('空标签 / 纯空白不参与自动宽度（返回 null）', () => {
    expect(settleSpike(base, '', fixedCheckboxMm(base))).toBeNull()
    expect(settleSpike(base, '   \n\t ', fixedCheckboxMm(base))).toBeNull()
  })

  it('bolder / 字符串 700 视为粗体；CJK 宽度不受影响', () => {
    const a = settleSpike({ ...base, fontWeight: 'bolder' }, '育肥猪', fixedCheckboxMm(base))
    const b = settleSpike({ ...base, fontWeight: '700' }, '育肥猪', fixedCheckboxMm(base))
    expect(a).toBe(b)
  })
})

describe('可行性：设计 §4.6 text 样例与归一化/截断', () => {
  const textBase: SpikeOpts = { width: 30, height: 6, fontSize: 10 }

  it('无内边距 3 字 = 10.59mm；左右各 1mm 内边距 = 12.59mm', () => {
    expect(settleSpike(textBase, '育肥猪', fixedTextMm(textBase))).toBeCloseTo(10.59, 2)
    const padded = { ...textBase, contentPaddingLeft: 1, contentPaddingRight: 1 }
    expect(fixedTextMm(padded)).toBeCloseTo(2, 4)
    expect(settleSpike(padded, '育肥猪', fixedTextMm(padded))).toBeCloseTo(12.59, 2)
  })

  it('padded + maxWidth=9 → 宽 9mm，可见文本 育…', () => {
    const o = { ...textBase, contentPaddingLeft: 1, contentPaddingRight: 1, maxWidth: 9 }
    const w = settleSpike(o, '育肥猪', fixedTextMm(o))!
    expect(w).toBe(9)
    expect(truncateSpike('育肥猪', Math.max(0, w - fixedTextMm(o)), 10).text).toBe('育…')
  })

  it('归一化折叠空白；截断不拆代理对（emoji）', () => {
    expect(normalizeSpike(' 育  肥\n猪 ')).toBe('育 肥 猪')
    expect(truncateSpike('🙂🙂🙂', pointsToMm(10) + pointsToMm(10) * 0.75, 10).text).toBe('🙂…')
  })
})
