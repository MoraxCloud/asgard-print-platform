// 出纸链路自动宽度投影单测：§5.1 bindElement / §5.2 withPageNumbers。
import { describe, it, expect } from 'vitest'
import { bindData } from './data-binder.js'
import type { TemplateData } from './types.js'

function tmpl(el: Record<string, any>): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [{ id: 'e', options: { left: 0, top: 0, width: 30, height: 6 }, ...el }],
  } as unknown as TemplateData
}

const cbBase = {
  type: 'checkboxLabel',
  printElementType: { type: 'checkboxLabel' },
  options: {
    left: 0, top: 0, width: 30, height: 6, fontSize: 10,
    checkboxSizeMode: 'fontSize', labelGap: 1.5, autoWidth: true, formatter: '种',
  },
}

describe('bindData 自动宽度投影', () => {
  it('checkboxLabel 顶层 type：绑定后写 width', () => {
    const bound = bindData(tmpl(cbBase), {})
    expect(bound.elements[0]!.options.width).toBeCloseTo(8.56, 2)
  })

  it('printElementType.type 兜底：text 写宽度', () => {
    const el = {
      id: 'e',
      printElementType: { type: 'text' },
      options: { left: 0, top: 0, width: 30, height: 6, fontSize: 10, autoWidth: true, formatter: '育肥猪' },
    }
    const bound = bindData(tmpl(el), {})
    expect(bound.elements[0]!.options.width).toBeCloseTo(10.59, 2)
  })

  it('formatter 求值后按绑定值写宽', () => {
    const el = {
      ...cbBase,
      options: { ...cbBase.options, formatter: '{name}', testData: '种' },
    }
    const bound = bindData(tmpl(el), { name: '育肥猪' })
    expect(bound.elements[0]!.options.width).toBeCloseTo(15.62, 2)
  })

  it('空标签也投影为方框宽（只显示方框）', () => {
    const el = {
      ...cbBase,
      options: { ...cbBase.options, formatter: '', testData: '' },
    }
    const bound = bindData(tmpl(el), {})
    expect(bound.elements[0]!.options.width).toBeCloseTo(3.53, 2)
  })

  it('autoWidth 非 true 不投影', () => {
    const el = {
      ...cbBase,
      options: { ...cbBase.options, autoWidth: false, formatter: '育肥猪' },
    }
    const bound = bindData(tmpl(el), {})
    expect(bound.elements[0]!.options.width).toBe(30)
  })

  it('longText 带 autoWidth 不受影响', () => {
    const el = {
      type: 'longText', printElementType: { type: 'longText' },
      options: { left: 0, top: 0, width: 30, height: 6, fontSize: 10, autoWidth: true, formatter: '育肥猪' },
    }
    const bound = bindData(tmpl(el), {})
    expect(bound.elements[0]!.options.width).toBe(30)
  })
})
