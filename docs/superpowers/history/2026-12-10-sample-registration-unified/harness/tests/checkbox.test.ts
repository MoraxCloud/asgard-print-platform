import { describe, expect, it } from 'vitest'
import { pointsToMm } from '@worm-print-platform/core'

import {
  CHECKBOX_DEFAULTS,
  CHECKBOX_LABEL_DEFAULTS,
  CHECKBOX_PATHS,
  CHECKBOX_TRUTHY_VALUES,
  evaluateChecked,
  isCheckedValue,
  renderCheckboxSvg,
  resolveCheckboxGeometry,
  resolveCheckboxLabelLayout,
} from '../src/checkbox.js'

describe('复选框求值（§6.4）', () => {
  it('checked 为 true 时勾选，false / 缺省 / 空串为空框', () => {
    expect(evaluateChecked(true, () => undefined)).toEqual({ checked: true, failed: false })
    expect(evaluateChecked(false, () => undefined)).toEqual({ checked: false, failed: false })
    expect(evaluateChecked(undefined, () => undefined)).toEqual({ checked: false, failed: false })
    expect(evaluateChecked('', () => undefined)).toEqual({ checked: false, failed: false })
  })

  it('字符串表达式按绑定结果判真', () => {
    for (const value of [true, 'true', 1, '1', 'Y', '是']) {
      expect(evaluateChecked('{isVaccinated}', () => value)).toEqual({ checked: true, failed: false })
    }
    for (const value of [false, 'false', 0, '0', 'N', '否', 'no', null]) {
      expect(evaluateChecked('{isVaccinated}', () => value)).toEqual({ checked: false, failed: false })
    }
  })

  it('求值抛错或缺字段判假并标记失败', () => {
    expect(evaluateChecked('{missing}', () => {
      throw new Error('字段缺失')
    })).toEqual({ checked: false, failed: true })
    expect(evaluateChecked('{missing}', () => undefined)).toEqual({ checked: false, failed: true })
  })

  it('判真集合与设计稿一致', () => {
    expect([...CHECKBOX_TRUTHY_VALUES]).toEqual([true, 'true', 1, '1', 'Y', '是'])
    expect(isCheckedValue('YES')).toBe(false)
    expect(isCheckedValue('y')).toBe(false)
  })

  it('非表达式字符串按原值判真', () => {
    expect(evaluateChecked('Y', value => value)).toEqual({ checked: true, failed: false })
    expect(evaluateChecked('N', value => value)).toEqual({ checked: false, failed: false })
  })
})

describe('复选框几何（§6.5）', () => {
  const base = { width: 3.5, height: 3.5, checkedPadding: 0.6, checkedLineWidth: 0.6 }

  it('S 取元素盒短边减两倍内边距', () => {
    const geometry = resolveCheckboxGeometry(base)
    expect(geometry.ok).toBe(true)
    if (!geometry.ok) return
    expect(geometry.size).toBeCloseTo(2.3, 10)
  })

  it('宽大于高时仍以短边为准', () => {
    const geometry = resolveCheckboxGeometry({ ...base, width: 8 })
    expect(geometry.ok).toBe(true)
    if (!geometry.ok) return
    expect(geometry.size).toBeCloseTo(2.3, 10)
  })

  it('checkboxLabel 的方框恒为 height × height', () => {
    const geometry = resolveCheckboxGeometry({ ...base, variant: 'label', width: 20 })
    expect(geometry.ok).toBe(true)
    if (!geometry.ok) return
    expect(geometry.boxWidth).toBe(3.5)
    expect(geometry.boxHeight).toBe(3.5)
    expect(geometry.size).toBeCloseTo(2.3, 10)
  })

  it('线宽先由 pt 转 mm，再映射到 100 单位视口', () => {
    const geometry = resolveCheckboxGeometry(base)
    expect(geometry.ok).toBe(true)
    if (!geometry.ok) return
    expect(geometry.strokeWidth).toBeCloseTo((pointsToMm(0.6) / 2.3) * 100, 10)
  })

  it('视口固定为 100×100 且不保持宽高比', () => {
    const geometry = resolveCheckboxGeometry(base)
    expect(geometry.ok).toBe(true)
    if (!geometry.ok) return
    expect(geometry.viewBox).toBe('0 0 100 100')
    expect(geometry.preserveAspectRatio).toBe('none')
  })

  it('内边距吃掉整格时不画勾并给出诊断', () => {
    const geometry = resolveCheckboxGeometry({ ...base, height: 1 })
    expect(geometry).toEqual({
      ok: false,
      code: 'checkbox.degenerate-box',
      message: expect.stringContaining('内边距'),
    })
  })

  it('勾选图形只用 path / rect，描边写成标签属性', () => {
    const check = renderCheckboxSvg({ style: 'check', color: '#333333', strokeWidth: 9.203 })
    expect(check).toContain('<path')
    expect(check).toContain('stroke="#333333"')
    expect(check).toContain('stroke-width="9.203"')
    expect(check).not.toMatch(/<(polyline|line|circle)/)

    const fill = renderCheckboxSvg({ style: 'fill', color: '#333333' })
    expect(fill).toContain('<rect')
    expect(fill).toContain('fill="#333333"')
    expect(fill).not.toContain('stroke=')
  })

  it('check / cross 路径与设计稿一致', () => {
    expect(CHECKBOX_PATHS.check).toBe('M 20 55 L 42 76 L 80 26')
    expect(CHECKBOX_PATHS.cross).toBe('M 25 25 L 75 75 M 75 25 L 25 75')
  })
})

describe('checkboxLabel 排版（§6.5）', () => {
  it('标签为空时间距归零，非空时使用 labelGap', () => {
    const empty = resolveCheckboxLabelLayout({ width: 20, height: 3.5, label: '', labelGap: 1.5 })
    expect(empty).toEqual({ boxSize: 3.5, gap: 0, labelWidth: 16.5, order: ['box', 'label'] })

    const filled = resolveCheckboxLabelLayout({ width: 20, height: 3.5, label: 'ABC', labelGap: 1.5 })
    expect(filled.gap).toBe(1.5)
    expect(filled.labelWidth).toBe(15)
  })

  it('labelPosition 决定框与标签顺序，缺省在左', () => {
    expect(resolveCheckboxLabelLayout({ width: 20, height: 3.5, label: 'A', labelGap: 1.5 }).order).toEqual(['box', 'label'])
    expect(resolveCheckboxLabelLayout({ width: 20, height: 3.5, label: 'A', labelGap: 1.5, labelPosition: 'right' }).order).toEqual(['label', 'box'])
  })

  it('拖宽盒子不会改变方框形状', () => {
    const layout = resolveCheckboxLabelLayout({ width: 40, height: 3.5, label: 'A', labelGap: 1.5 })
    expect(layout.boxSize).toBe(3.5)
    expect(layout.labelWidth).toBe(35)
  })
})

describe('复选框默认值（§6.7）', () => {
  it('checkbox 默认值与设计稿一致', () => {
    expect(CHECKBOX_DEFAULTS).toEqual({
      checkedStyle: 'check',
      checkedColor: '#333333',
      checkedLineWidth: 0.6,
      checkedPadding: 0.6,
      checkboxRadius: 0,
      borderWidth: 0.75,
      borderColor: '#333',
    })
  })

  it('checkboxLabel 额外默认值', () => {
    expect(CHECKBOX_LABEL_DEFAULTS).toMatchObject({
      labelPosition: 'left',
      labelGap: 1.5,
      formatter: '',
    })
  })
})
