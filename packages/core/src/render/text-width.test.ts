// 文本宽度估算与单行截断：设计 §4.1/§4.4/§4.6 的正式单测。
import { describe, it, expect } from 'vitest'
import { estimateTextWidthMm, truncateTextToWidthMm } from './text-width.js'
import { pointsToMm } from '../unit-system.js'

describe('estimateTextWidthMm', () => {
  it('汉字按 1em：1/2/3 字线性累加', () => {
    const one = estimateTextWidthMm('种', 10)
    expect(one).toBeCloseTo(3.5278, 4)
    expect(estimateTextWidthMm('种猪', 10)).toBeCloseTo(one * 2, 6)
    expect(estimateTextWidthMm('育肥猪', 10)).toBeCloseTo(one * 3, 6)
  })

  it('字符类别系数：大写/数字 0.6em、小写 0.5em、标点 0.4em、空格 0.28em', () => {
    const em = pointsToMm(10)
    expect(estimateTextWidthMm('A', 10)).toBeCloseTo(0.6 * em, 6)
    expect(estimateTextWidthMm('7', 10)).toBeCloseTo(0.6 * em, 6)
    expect(estimateTextWidthMm('a', 10)).toBeCloseTo(0.5 * em, 6)
    expect(estimateTextWidthMm(',', 10)).toBeCloseTo(0.4 * em, 6)
    expect(estimateTextWidthMm(' ', 10)).toBeCloseTo(0.28 * em, 6)
  })

  it('粗体只加宽 ASCII 字母/数字 ×1.04，CJK 不放大', () => {
    expect(estimateTextWidthMm('播', 10, { bold: true })).toBeCloseTo(estimateTextWidthMm('播', 10), 6)
    expect(estimateTextWidthMm('A7', 10, { bold: true })).toBeCloseTo(estimateTextWidthMm('A7', 10) * 1.04, 6)
    expect(estimateTextWidthMm('a', 10, { bold: true })).toBeCloseTo(estimateTextWidthMm('a', 10) * 1.04, 6)
  })

  it('letterSpacingPt 按码点数计（含末尾）', () => {
    expect(estimateTextWidthMm('育肥猪', 10, { letterSpacingPt: 1 }))
      .toBeCloseTo(estimateTextWidthMm('育肥猪', 10) + 3 * pointsToMm(1), 6)
    expect(estimateTextWidthMm('🙂🙂', 10, { letterSpacingPt: 1 }))
      .toBeCloseTo(estimateTextWidthMm('🙂🙂', 10) + 2 * pointsToMm(1), 6)
  })

  it('默认 12pt；非法字号（0/负/NaN）回退 12pt；空串 0', () => {
    expect(estimateTextWidthMm('一')).toBeCloseTo(estimateTextWidthMm('一', 12), 6)
    expect(estimateTextWidthMm('一', 0)).toBeCloseTo(estimateTextWidthMm('一', 12), 6)
    expect(estimateTextWidthMm('一', -5)).toBeCloseTo(estimateTextWidthMm('一', 12), 6)
    expect(estimateTextWidthMm('一', NaN)).toBeCloseTo(estimateTextWidthMm('一', 12), 6)
    expect(estimateTextWidthMm('', 10)).toBe(0)
  })
})

describe('truncateTextToWidthMm', () => {
  it('不超限原样返回，truncated=false', () => {
    expect(truncateTextToWidthMm('种', 5, 10)).toEqual({ text: '种', truncated: false })
  })

  it('恰好等宽原样返回', () => {
    const w = estimateTextWidthMm('育肥猪', 10)
    expect(truncateTextToWidthMm('育肥猪', w, 10)).toEqual({ text: '育肥猪', truncated: false })
  })

  it('超限截断并带省略号：育肥猪 @6.9722mm → 育…', () => {
    expect(truncateTextToWidthMm('育肥猪', 6.9722, 10)).toEqual({ text: '育…', truncated: true })
  })

  it('maxWidth<=0 返回空串', () => {
    expect(truncateTextToWidthMm('育肥猪', 0, 10)).toEqual({ text: '', truncated: true })
    expect(truncateTextToWidthMm('育肥猪', -1, 10)).toEqual({ text: '', truncated: true })
  })

  it('省略号本身放不下时返回空串', () => {
    expect(truncateTextToWidthMm('育肥猪', 1, 10)).toEqual({ text: '', truncated: true })
  })

  it('12.001 边界不越界：可放下的保留原样', () => {
    const w = estimateTextWidthMm('种猪', 10)
    expect(truncateTextToWidthMm('种猪', w + 0.001, 10)).toEqual({ text: '种猪', truncated: false })
  })

  it('按码点切分，不拆 emoji 代理对', () => {
    const twoEmoji = estimateTextWidthMm('🙂🙂', 10) // 0.75em × 2
    const oneEmojiPlusEllipsis = 0.75 * pointsToMm(10) + 0.75 * pointsToMm(10)
    expect(truncateTextToWidthMm('🙂🙂🙂', oneEmojiPlusEllipsis, 10).text).toBe('🙂…')
    expect(twoEmoji).toBeGreaterThan(0)
  })

  it('截断使用与估算相同的粗体/字距参数', () => {
    // 常规 4 字母 2.4em 放得下；粗体 2.496em 放不下，截断为 AA…（1.998em）
    const maxWidth = estimateTextWidthMm('AAAA', 10) + pointsToMm(10) * 0.05
    expect(truncateTextToWidthMm('AAAA', maxWidth, 10)).toEqual({ text: 'AAAA', truncated: false })
    expect(truncateTextToWidthMm('AAAA', maxWidth, 10, { bold: true }))
      .toEqual({ text: 'AA…', truncated: true })
  })
})
