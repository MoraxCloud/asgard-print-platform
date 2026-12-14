// 设计器 store 自动宽度投影单测：§5.3/§5.5 装载、单改、批量、live 投影。
import { describe, it, expect } from 'vitest'
import type { TemplateData } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../core/store'

function template(el: Record<string, any>): TemplateData {
  return {
    unit: 'mm', paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, bottom: 10, left: 10, right: 10 },
    header: { height: 10, elements: [] }, footer: { height: 10, elements: [] },
    elements: [el], guides: [],
  } as unknown as TemplateData
}

const cb = (opts: Record<string, any>) => ({
  id: 'c1', type: 'checkboxLabel',
  options: {
    left: 10, top: 10, width: 30, height: 6, fontSize: 10,
    checkboxSizeMode: 'fontSize', labelGap: 1.5, ...opts,
  },
  printElementType: { type: 'checkboxLabel' },
})

describe('DesignerStore 自动宽度投影', () => {
  it('loadTemplate 时投影：autoWidth 且内容非空写 width', () => {
    const s = new DesignerStore()
    s.loadTemplate(template(cb({ autoWidth: true, formatter: '育肥猪' })))
    expect(s.elements[0]!.options.width).toBeCloseTo(15.62, 2)
  })

  it('空标签也投影为方框宽（只显示方框）', () => {
    const s = new DesignerStore()
    s.loadTemplate(template(cb({ autoWidth: true, formatter: '' })))
    expect(s.elements[0]!.options.width).toBeCloseTo(3.53, 2)
  })

  it('updateElement 内容变化后重投影 width', () => {
    const s = new DesignerStore()
    s.loadTemplate(template(cb({ autoWidth: true, formatter: '种' })))
    expect(s.elements[0]!.options.width).toBeCloseTo(8.56, 2)
    s.updateElement('c1', { formatter: '育肥猪' })
    expect(s.elements[0]!.options.width).toBeCloseTo(15.62, 2)
  })

  it('updateElements 批量设 width 被 auto 投影覆盖', () => {
    const s = new DesignerStore()
    s.loadTemplate(template(cb({ autoWidth: true, formatter: '种' })))
    s.updateElements(['c1'], { width: 100, formatter: '育肥猪' })
    expect(s.elements[0]!.options.width).toBeCloseTo(15.62, 2)
  })

  it('livePatch/commitLive 投影横向缩放', () => {
    const s = new DesignerStore()
    s.loadTemplate(template(cb({ autoWidth: true, formatter: '种' })))
    s.livePatch('c1', { fontSize: 20 })
    // 字号 20pt 方框边长 7.06mm 被 height 6mm 钳到 6mm；fixed=6+1.5，文本=7.06 → 14.56
    expect(s.elements[0]!.options.width).toBeCloseTo(14.56, 2)
    s.commitLive()
    expect(s.elements[0]!.options.width).toBeCloseTo(14.56, 2)
  })

  it('无 autoWidth 不投影', () => {
    const s = new DesignerStore()
    s.loadTemplate(template(cb({ autoWidth: false, formatter: '育肥猪' })))
    expect(s.elements[0]!.options.width).toBe(30)
  })
})
