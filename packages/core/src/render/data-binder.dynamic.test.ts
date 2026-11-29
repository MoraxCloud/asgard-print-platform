import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'
import type { TemplateData, TemplateElement } from './types.js'

function element(id: string, options: Record<string, unknown>): TemplateElement {
  return { id, type: 'text', options: { left: 0, top: 10, width: 100, height: 12, ...options } }
}

function template(elements: TemplateElement[]): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements,
  }
}

describe('dynamic 绑定', () => {
  it('falsy visible 剔除元素并记录原始布局', () => {
    const bound = bindData(template([element('badge', {
      dynamic: { visible: 'urgent', color: "'#d0021b'", fontSize: '18' },
    })]), { urgent: false })
    expect(bound.elements).toHaveLength(0)
    expect(bound._dynamicLayout?.hiddenIds).toEqual(['badge'])
    expect(bound._dynamicLayout?.originals.badge).toMatchObject({ top: 10, width: 100, height: 12 })
  })

  it('visible 为真时覆盖颜色与字号', () => {
    const bound = bindData(template([element('badge', {
      dynamic: { visible: 'urgent', color: "'#d0021b'", fontSize: '18' },
    })]), { urgent: true })
    expect(bound.elements[0]?.options.color).toBe('#d0021b')
    expect(bound.elements[0]?.options.fontSize).toBe(18)
    expect(bound._dynamicLayout?.hiddenIds).toEqual([])
  })

  it('非法 visible 按显示处理并记录诊断', () => {
    const bound = bindData(template([element('badge', {
      dynamic: { visible: 'MISSING_FN()' },
    })]), {})
    expect(bound.elements).toHaveLength(1)
    expect(bound._dynamicDiagnostics?.[0]?.code).toBe('DYNAMIC_EVAL_FAILED')
  })

  it('禁止页码变量，但字符串字面量不误报', () => {
    const hidden = bindData(template([
      element('page', { dynamic: { visible: 'pageIndex > 0' } }),
      element('literal', { dynamic: { color: "'pageIndex'" } }),
    ]), {})
    expect(hidden.elements.map(el => el.id)).toEqual(['page', 'literal'])
    expect(hidden.elements[1]?.options.color).toBe('pageIndex')
    expect(hidden._dynamicDiagnostics?.some(item => item.elementId === 'page')).toBe(true)
  })

  it('存量静态 visible:false 不改变历史出纸行为', () => {
    const bound = bindData(template([element('static', { visible: false })]), {})
    expect(bound.elements).toHaveLength(1)
    expect(bound._dynamicLayout).toBeUndefined()
  })

  it('页眉与页脚同样应用动态显隐', () => {
    const tpl = template([])
    tpl.header.elements = [element('header', { dynamic: { visible: 'showHeader' } })]
    tpl.footer.elements = [element('footer', { dynamic: { visible: 'showFooter' } })]
    const bound = bindData(tpl, { showHeader: false, showFooter: true })
    expect(bound.header.elements).toHaveLength(0)
    expect(bound.footer.elements).toHaveLength(1)
  })
})
