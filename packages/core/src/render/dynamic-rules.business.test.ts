import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'
import { compactDynamicLayout } from './dynamic-layout.js'
import { DYNAMIC_OPTION_KEYS } from '../designer/types.js'
import type { TemplateData, TemplateElement } from './types.js'

function element(id: string, type: string, options: Record<string, unknown>): TemplateElement {
  return { id, type, options: { left: 0, top: 10, width: 50, height: 10, ...options } }
}

function template(elements: TemplateElement[]): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] }, elements,
  }
}

const expectedRenderKeys = [
  'textType', 'barcodeType', 'barWidth', 'barQuietZone', 'barHeight', 'barAutoWidth',
  'showBarcodeText', 'printerDpi', 'qrCodeLevel', 'qrQuietZone', 'fit', 'objectPosition',
  'fitScale', 'maxWidth', 'maxHeight', 'hideTitle', 'longTextIndent',
  'tableDefaultFontSize', 'tableDefaultFontFamily', 'tableDefaultColor',
  'tableDefaultPadding', 'tableDefaultBorders', 'flowColumns', 'flowRowHeight',
  'flowGapX', 'flowAutoSpan', 'flowMaxSpan', 'flowLayoutMode',
  'flowPaddingTop', 'flowPaddingRight', 'flowPaddingBottom', 'flowPaddingLeft',
  'checked',
] as const

describe('A 方案属性覆盖', () => {
  it('白名单覆盖图片、码制、表格与 flowList 渲染属性', () => {
    for (const key of expectedRenderKeys) expect(DYNAMIC_OPTION_KEYS).toContain(key)
  })

  const values: Record<string, unknown> = {
    left: 5, top: 6, width: 70, height: 8,
    marginTop: 1, marginRight: 2, marginBottom: 3, marginLeft: 4,
    visible: true, fontSize: 14, fontWeight: '700', fontFamily: 'Arial',
    color: '#123456', backgroundColor: '#abcdef', textAlign: 'center', verticalAlign: 'top',
    lineHeight: 1.2, letterSpacing: 1, textFit: 'clip', shrinkMinFontSize: 8,
    wordWrap: false, keepLineBreaks: true, repeatOnEveryPage: true, fixed: false,
    zIndex: 3, borderWidth: 2, borderStyle: 'dashed', borderColor: '#654321',
    borders: { top: { width: 2, color: '#f00' } },
    contentPaddingLeft: 1, contentPaddingTop: 2, contentPaddingRight: 3, contentPaddingBottom: 4,
    textDecoration: 'underline', src: '/img/{id}.png', formatter: '{name}', rotate: 30,
    textType: 'qrcode', barcodeType: 'CODE128', barWidth: 3, barQuietZone: 5,
    barHeight: 20, barAutoWidth: 'auto', showBarcodeText: true, printerDpi: 300,
    qrCodeLevel: 'M', qrQuietZone: 4, fit: 'cover', objectPosition: 'center',
    fitScale: 120, maxWidth: 40, maxHeight: 30, hideTitle: true, longTextIndent: 2,
    tableDefaultFontSize: 11, tableDefaultFontFamily: 'Arial', tableDefaultColor: '#222',
    tableDefaultPadding: 1.5, tableDefaultBorders: { top: { width: 1 } },
    flowColumns: 3, flowRowHeight: 9, flowGapX: 2, flowAutoSpan: true,
    flowMaxSpan: 2, flowLayoutMode: 'dynamic',
    flowPaddingTop: 1, flowPaddingRight: 2, flowPaddingBottom: 3, flowPaddingLeft: 4,
  }

  for (const [key, value] of Object.entries(values)) {
    it(`动态赋值 ${key}`, () => {
      const bound = bindData(template([element('target', 'text', {
        [key]: key === 'visible' ? false : undefined,
        dynamic: { [key]: JSON.stringify(value) },
      })]), { id: 'a', name: '甲' })
      expect(bound.elements[0]?.options[key]).toEqual(key === 'formatter' ? '甲' : value)
      expect(bound._dynamicDiagnostics ?? []).toHaveLength(0)
    })
  }

  it('formatter/src 支持先动态赋值再二次模板求值', () => {
    const bound = bindData(template([
      element('text', 'text', { dynamic: { formatter: "'{name}'" } }),
      element('image', 'image', { dynamic: { src: "'/img/{id}.png'" } }),
    ]), { id: 'a', name: '甲' }, 'https://cdn.example.com')
    expect(bound.elements[0]?.options.formatter).toBe('甲')
    expect(bound.elements[1]?.options.src).toBe('https://cdn.example.com/img/a.png')
  })

  it('错误结果类型保留原值并记录诊断', () => {
    const bound = bindData(template([element('target', 'text', {
      fontSize: 12, color: '#000', dynamic: { fontSize: "'18'", color: '123' },
    })]), {})
    expect(bound.elements[0]?.options.fontSize).toBe(12)
    expect(bound.elements[0]?.options.color).toBe('#000')
    expect(bound._dynamicDiagnostics?.map(item => item.code)).toEqual([
      'DYNAMIC_EVAL_FAILED', 'DYNAMIC_EVAL_FAILED',
    ])
  })
})

describe('A 方案布局快照', () => {
  it('dynamic fixed 求值后不参与占位收缩', () => {
    const bound = bindData(template([
      element('hidden', 'text', { top: 0, height: 12, dynamic: { visible: 'false' } }),
      element('probe', 'text', { top: 30, height: 4, dynamic: { fixed: 'true' } }),
    ]), {})
    compactDynamicLayout(bound, new Map([['probe', { id: 'probe', measuredHeight: 4 }]]))
    expect(bound.elements[0]?.options.top).toBe(30)
  })

  it('dynamic repeat 求值后不参与占位收缩', () => {
    const bound = bindData(template([
      element('hidden', 'text', { top: 0, height: 12, dynamic: { visible: 'false' } }),
      element('probe', 'text', { top: 30, height: 4, dynamic: { repeatOnEveryPage: 'true' } }),
    ]), {})
    compactDynamicLayout(bound, new Map([['probe', { id: 'probe', measuredHeight: 4 }]]))
    expect(bound.elements[0]?.options.top).toBe(30)
  })

  it('动态横移后的元素按新列判断占位', () => {
    const bound = bindData(template([
      element('hidden', 'text', { left: 0, top: 0, width: 50, height: 12, dynamic: { visible: 'false' } }),
      element('probe', 'text', { left: 60, top: 30, width: 50, height: 4, dynamic: { left: '60' } }),
    ]), {})
    compactDynamicLayout(bound, new Map([['probe', { id: 'probe', measuredHeight: 4 }]]))
    expect(bound.elements[0]?.options.top).toBe(30)
  })

  it('隐藏旋转元素按 AABB 高度收缩占位', () => {
    const bound = bindData(template([
      element('hidden', 'rect', { left: 0, top: 10, width: 20, height: 10, rotate: 90, dynamic: { visible: 'false' } }),
      element('probe', 'text', { left: 0, top: 40, width: 20, height: 4, dynamic: {} }),
    ]), {})
    compactDynamicLayout(bound, new Map([['probe', { id: 'probe', measuredHeight: 4 }]]))
    expect(bound.elements[0]?.options.top).toBe(20)
  })
})

describe('A 方案表达式与元素类型', () => {
  const visibleCases: Array<[string, unknown, boolean]> = [
    ['true', {}, true], ['false', {}, false], ['1', {}, true], ['0', {}, false],
    ["''", {}, false], ["'x'", {}, true], ['null', {}, false],
    ['obj.flag', { obj: { flag: true } }, true],
    ['IF(flag, true, false)', { flag: false }, false],
    ['amount > 0 ? true : false', { amount: -1 }, false],
  ]
  for (const [expression, data, expected] of visibleCases) {
    it(`visible 真值：${expression}`, () => {
      const bound = bindData(template([element('target', 'text', { dynamic: { visible: expression } })]), data)
      expect(bound.elements).toHaveLength(expected ? 1 : 0)
    })
  }

  const builtins = ['text', 'longText', 'image', 'table', 'flowList', 'hline', 'vline', 'rect', 'oval', 'barcode', 'qrcode', 'html', 'pageNumber']
  for (const type of builtins) {
    it(`${type} 支持动态隐藏`, () => {
      const bound = bindData(template([element('target', type, { dynamic: { visible: 'false' } })]), {})
      expect(bound.elements).toHaveLength(0)
      expect(bound._dynamicLayout?.hiddenIds).toContain('target')
    })
  }

  it('printElementType 兜底类型同样支持动态隐藏', () => {
    const target: TemplateElement = {
      id: 'target', printElementType: { type: 'text' },
      options: { left: 0, top: 0, width: 10, height: 10, dynamic: { visible: 'false' } },
    }
    expect(bindData(template([target]), {}).elements).toHaveLength(0)
  })

  it('checkboxLabel 的 checked 可被 dynamic 规则逐行驱动', () => {
    const bound = bindData(template([element('cb', 'checkboxLabel', {
      dynamic: { checked: "flag === 'Y'" },
    })]), { flag: 'Y' })
    expect(bound.elements[0]?.options.checked).toBe(true)
    expect(bound._dynamicDiagnostics ?? []).toHaveLength(0)
  })

  it('非法枚举与越界数值保留原值并诊断', () => {
    const bound = bindData(template([element('target', 'text', {
      textAlign: 'left', width: 20, fitScale: 100,
      dynamic: { textAlign: "'bad'", width: '-1', fitScale: '99' },
    })]), {})
    expect(bound.elements[0]?.options.textAlign).toBe('left')
    expect(bound.elements[0]?.options.width).toBe(20)
    expect(bound.elements[0]?.options.fitScale).toBe(100)
    expect(bound._dynamicDiagnostics).toHaveLength(3)
  })
})
