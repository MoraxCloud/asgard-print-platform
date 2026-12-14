import { describe, expect, it } from 'vitest'

import { CHECKBOX_OPTION_META, validateCheckboxOptions } from '../src/checkbox-contract.js'

describe('复选框契约（§6.3）', () => {
  it('checked 接受布尔或字符串，拒绝数字与对象', () => {
    expect(validateCheckboxOptions({ checked: true }, 'checkbox').ok).toBe(true)
    expect(validateCheckboxOptions({ checked: '{isVaccinated}' }, 'checkbox').ok).toBe(true)

    for (const checked of [1, null, { value: true }]) {
      const result = validateCheckboxOptions({ checked }, 'checkbox')
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.diagnostics[0].code).toBe('checkbox.invalid-checked')
    }
  })

  it('checkedStyle 只接受 check / cross / fill', () => {
    for (const checkedStyle of ['check', 'cross', 'fill']) {
      expect(validateCheckboxOptions({ checkedStyle }, 'checkbox').ok).toBe(true)
    }
    const result = validateCheckboxOptions({ checkedStyle: 'dot' }, 'checkbox')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('checkbox.invalid-enum')
  })

  it('labelPosition 只接受 left / right，且只属于 checkboxLabel', () => {
    expect(validateCheckboxOptions({ labelPosition: 'right' }, 'checkboxLabel').ok).toBe(true)

    const invalid = validateCheckboxOptions({ labelPosition: 'top' }, 'checkboxLabel')
    expect(invalid.ok).toBe(false)
    if (!invalid.ok) expect(invalid.diagnostics[0].code).toBe('checkbox.invalid-enum')

    const wrongVariant = validateCheckboxOptions({ labelPosition: 'left' }, 'checkbox')
    expect(wrongVariant.ok).toBe(false)
    if (!wrongVariant.ok) expect(wrongVariant.diagnostics[0].code).toBe('checkbox.label-option-not-allowed')
  })

  it('数值型选项必须是有限数字', () => {
    expect(validateCheckboxOptions({ checkedLineWidth: 0.6 }, 'checkbox').ok).toBe(true)

    for (const value of ['0.6', Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = validateCheckboxOptions({ checkedLineWidth: value }, 'checkbox')
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.diagnostics[0].code).toBe('checkbox.invalid-number')
    }
  })

  it('单位元数据：mm 用于几何，pt 用于线宽与边框', () => {
    expect(CHECKBOX_OPTION_META.checkedPadding).toMatchObject({ unit: 'mm' })
    expect(CHECKBOX_OPTION_META.checkboxRadius).toMatchObject({ unit: 'mm' })
    expect(CHECKBOX_OPTION_META.labelGap).toMatchObject({ unit: 'mm' })
    expect(CHECKBOX_OPTION_META.checkedLineWidth).toMatchObject({ unit: 'pt' })
    expect(CHECKBOX_OPTION_META.borderWidth).toMatchObject({ unit: 'pt' })
  })

  it('checked 的结构化覆盖声明为 boolean | string', () => {
    expect(CHECKBOX_OPTION_META.checked).toMatchObject({ type: 'text', union: ['boolean', 'string'] })
  })
})
