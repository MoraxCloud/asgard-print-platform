import { describe, expect, it } from 'vitest'

import { resolveCheckboxBorder, resolveCheckboxRenderPlan } from '../src/checkbox-render.js'

const base = {
  width: 3.5,
  height: 3.5,
  checkedPadding: 0.6,
  checkedLineWidth: 0.6,
  borderWidth: 0.75,
  borderStyle: 'solid' as const,
  borderColor: '#333',
  checkboxRadius: 0,
}

describe('复选框落纸渲染（§6.5）', () => {
  it('checkbox 的框、圆角、背景与勾都落在外层', () => {
    const plan = resolveCheckboxRenderPlan({
      ...base,
      variant: 'checkbox',
      backgroundColor: '#fff',
      checkboxRadius: 1,
    })

    expect(plan.kind).toBe('checkbox')
    if (plan.kind !== 'checkbox') return
    expect(plan.outer.border).toBe('0.75pt solid #333')
    expect(plan.outer.borderRadius).toBe('1mm')
    expect(plan.outer.backgroundColor).toBe('#fff')
    expect(plan.outer.svg).toContain('<path')
  })

  it('checkboxLabel 的外层只铺背景，边框落在外层方框上', () => {
    const plan = resolveCheckboxRenderPlan({
      ...base,
      variant: 'checkboxLabel',
      width: 20,
      backgroundColor: '#fff',
      label: 'ABC',
      labelGap: 1.5,
    })

    expect(plan.kind).toBe('checkboxLabel')
    if (plan.kind !== 'checkboxLabel') return
    expect(plan.outer).toEqual({ backgroundColor: '#fff' })
    expect(plan.box.border).toBe('0.75pt solid #333')
    expect(plan.box.widthMm).toBe(3.5)
    expect(plan.box.heightMm).toBe(3.5)
    expect(plan.box.svg).toContain('<path')
  })

  it('borderStyle 为 none 时不输出边框但保留背景', () => {
    expect(resolveCheckboxBorder({ borderWidth: 0.75, borderStyle: 'none', borderColor: '#333' })).toBeUndefined()
    const plan = resolveCheckboxRenderPlan({
      ...base,
      variant: 'checkbox',
      borderStyle: 'none',
      backgroundColor: '#fff',
    })
    expect(plan.kind).toBe('checkbox')
    if (plan.kind !== 'checkbox') return
    expect(plan.outer.border).toBeUndefined()
    expect(plan.outer.backgroundColor).toBe('#fff')
  })

  it('borderWidth 小于等于 0 时不输出边框但保留背景', () => {
    expect(resolveCheckboxBorder({ borderWidth: 0, borderStyle: 'solid', borderColor: '#333' })).toBeUndefined()
    const plan = resolveCheckboxRenderPlan({
      ...base,
      variant: 'checkboxLabel',
      borderWidth: 0,
      backgroundColor: '#fff',
      label: 'A',
    })
    expect(plan.kind).toBe('checkboxLabel')
    if (plan.kind !== 'checkboxLabel') return
    expect(plan.box.border).toBeUndefined()
    expect(plan.outer.backgroundColor).toBe('#fff')
  })

  it('背景色由本分支输出，即使没有 textStyle', () => {
    const plan = resolveCheckboxRenderPlan({ ...base, variant: 'checkbox', backgroundColor: '#abc' })
    expect(plan.kind).toBe('checkbox')
    if (plan.kind !== 'checkbox') return
    expect(plan.outer.backgroundColor).toBe('#abc')
  })

  it('checkboxLabel 的标签宽度、间距与顺序复用排版结果', () => {
    const plan = resolveCheckboxRenderPlan({
      ...base,
      variant: 'checkboxLabel',
      width: 20,
      label: 'ABC',
      labelGap: 1.5,
      labelPosition: 'right',
    })
    expect(plan.kind).toBe('checkboxLabel')
    if (plan.kind !== 'checkboxLabel') return
    expect(plan.label).toEqual({ text: 'ABC', widthMm: 15, gapMm: 1.5, order: ['label', 'box'] })
  })

  it('标签为空时标签间距归零', () => {
    const plan = resolveCheckboxRenderPlan({ ...base, variant: 'checkboxLabel', width: 20, label: '', labelGap: 1.5 })
    expect(plan.kind).toBe('checkboxLabel')
    if (plan.kind !== 'checkboxLabel') return
    expect(plan.label.gapMm).toBe(0)
  })

  it('S 小于等于 0 时返回退化计划而不是负尺寸 SVG', () => {
    const plan = resolveCheckboxRenderPlan({ ...base, variant: 'checkbox', height: 1 })
    expect(plan).toEqual({
      kind: 'degenerate',
      code: 'checkbox.degenerate-box',
      message: expect.stringContaining('内边距'),
    })
  })
})
