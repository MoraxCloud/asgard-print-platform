// checkboxLabel 自动宽度纯逻辑单测：§4.1/§4.3/§4.5/§4.6。
import { describe, it, expect } from 'vitest'
import { resolveCheckboxAutoWidthFixedMm, resolveCheckboxAutoWidthMm } from './checkbox.js'
import { elementBorderSideMm } from './element-border.js'
import { normalizeFontWeight } from '../print/fonts.js'
import { pointsToMm } from '../unit-system.js'

const base = {
  width: 30, height: 6, fontSize: 10, checkboxSizeMode: 'fontSize' as const, labelGap: 1.5,
}

describe('elementBorderSideMm', () => {
  it('整圈 0.75pt → 每边 pointsToMm(0.75)', () => {
    expect(elementBorderSideMm({ borderWidth: 0.75, borderStyle: 'solid' }, 'left'))
      .toBeCloseTo(pointsToMm(0.75), 10)
  })

  it('分边覆盖整圈；style=none / 宽度 ≤0 → 0', () => {
    expect(elementBorderSideMm({
      borderWidth: 0.75,
      borders: { left: { width: 1.5, style: 'dashed', color: '#f00' } },
    }, 'left')).toBeCloseTo(pointsToMm(1.5), 10)
    expect(elementBorderSideMm({ borderWidth: 0.75, borderStyle: 'none' }, 'right')).toBe(0)
    expect(elementBorderSideMm({}, 'left')).toBe(0)
  })
})

describe('normalizeFontWeight', () => {
  it('bold/bolder 与数值 ≥600/字符串 700 视为粗体，其余 400', () => {
    expect(normalizeFontWeight('bold')).toBe(700)
    expect(normalizeFontWeight('bolder')).toBe(700)
    expect(normalizeFontWeight('700')).toBe(700)
    expect(normalizeFontWeight(600)).toBe(600)
    expect(normalizeFontWeight('normal')).toBe(400)
    expect(normalizeFontWeight('lighter')).toBe(400)
    expect(normalizeFontWeight(undefined)).toBe(400)
  })
})

describe('resolveCheckboxAutoWidthFixedMm', () => {
  it('固定构件 = 方框 3.5278 + 间距 1.5 = 5.0278mm', () => {
    expect(resolveCheckboxAutoWidthFixedMm(base, '种')).toBeCloseTo(5.0278, 4)
  })

  it('空标签间距 0 → 固定构件仅方框 3.5278mm', () => {
    expect(resolveCheckboxAutoWidthFixedMm(base, '')).toBeCloseTo(3.5278, 4)
  })

  it('0.75pt 左右边框各 +0.2646mm；左右内边距计入', () => {
    expect(resolveCheckboxAutoWidthFixedMm({ ...base, borderWidth: 0.75 }, '种'))
      .toBeCloseTo(5.0278 + 2 * pointsToMm(0.75), 4)
    expect(resolveCheckboxAutoWidthFixedMm({ ...base, contentPaddingLeft: 1, contentPaddingRight: 1 }, '种'))
      .toBeCloseTo(5.0278 + 2, 4)
  })
})

describe('resolveCheckboxAutoWidthMm', () => {
  it('空标签也按方框宽度投影（只显示方框，无文字）', () => {
    // 空标签：gap=0、无文本宽，宽即方框 3.53mm
    expect(resolveCheckboxAutoWidthMm(base, '')).toBeCloseTo(3.53, 2)
    expect(resolveCheckboxAutoWidthMm(base, '   ')).toBeCloseTo(3.53, 2)
  })

  it('1/2/3 字样例宽 8.56 / 12.09 / 15.62mm', () => {
    expect(resolveCheckboxAutoWidthMm(base, '种')).toBeCloseTo(8.56, 2)
    expect(resolveCheckboxAutoWidthMm(base, '种猪')).toBeCloseTo(12.09, 2)
    expect(resolveCheckboxAutoWidthMm(base, '育肥猪')).toBeCloseTo(15.62, 2)
  })

  it('0.75pt 边框 → 9.09 / 12.62 / 16.15mm', () => {
    const o = { ...base, borderWidth: 0.75 }
    expect(resolveCheckboxAutoWidthMm(o, '种')).toBeCloseTo(9.09, 2)
    expect(resolveCheckboxAutoWidthMm(o, '种猪')).toBeCloseTo(12.62, 2)
    expect(resolveCheckboxAutoWidthMm(o, '育肥猪')).toBeCloseTo(16.15, 2)
  })

  it('maxWidth 封顶：12mm；maxWidth < fixed → 5.03mm；12.001 不越界', () => {
    expect(resolveCheckboxAutoWidthMm({ ...base, maxWidth: 12 }, '育肥猪')).toBe(12)
    expect(resolveCheckboxAutoWidthMm({ ...base, maxWidth: 4 }, '育肥猪')).toBeCloseTo(5.03, 2)
    expect(resolveCheckboxAutoWidthMm({ ...base, maxWidth: 12.001 }, '育肥猪')).toBe(12.001)
  })

  it('bolder / 字符串 700 与 bold 同宽（CJK 不放大）', () => {
    expect(resolveCheckboxAutoWidthMm({ ...base, fontWeight: 'bolder' }, '育肥猪'))
      .toBe(resolveCheckboxAutoWidthMm({ ...base, fontWeight: '700' }, '育肥猪'))
    expect(resolveCheckboxAutoWidthMm({ ...base, fontWeight: 'bold' }, '育肥猪'))
      .toBe(resolveCheckboxAutoWidthMm(base, '育肥猪'))
  })

  it('letterSpacing 按码点数加宽；labelPosition 左右不影响总宽', () => {
    expect(resolveCheckboxAutoWidthMm({ ...base, letterSpacing: 1 }, '育肥猪'))
      .toBeGreaterThan(resolveCheckboxAutoWidthMm(base, '育肥猪')!)
    expect(resolveCheckboxAutoWidthMm({ ...base, labelPosition: 'right' }, '育肥猪'))
      .toBe(resolveCheckboxAutoWidthMm({ ...base, labelPosition: 'left' }, '育肥猪'))
  })

  it('临时宽不自反馈：width 很小时方框仍按字号算', () => {
    expect(resolveCheckboxAutoWidthMm({ ...base, width: 1 }, '种')).toBeCloseTo(8.56, 2)
  })
})
