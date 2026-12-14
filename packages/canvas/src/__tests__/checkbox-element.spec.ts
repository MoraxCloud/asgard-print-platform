// 复选框画布渲染器：几何/点集必须来自 core，设计态表达式显示空框。
import { describe, expect, it } from 'vitest'
import { CHECKBOX_PATHS } from '@worm-print-platform/core/designer'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import { getElementDefinition } from '../core/element-definitions'
// 模块加载即注入内置渲染器，测试必须触发同一条注册链路
import '../shell/elements'
import { render } from '../core/h'
import type { El } from '../core/h'

function element(options: Record<string, unknown> = {}): RuntimeElement {
  return {
    id: 'el-checkboxLabel',
    printElementType: { type: 'checkboxLabel', title: 'checkboxLabel' },
    options: { left: 0, top: 0, width: 20, height: 3.5, ...options },
  } as unknown as RuntimeElement
}

function mount(options: Record<string, unknown> = {}): HTMLElement {
  const container = document.createElement('div')
  const renderer = getElementDefinition('checkboxLabel')?.renderContent
  expect(renderer).toBeTypeOf('function')
  render(renderer!(element(options), true) as El, container)
  return container
}

describe('复选框画布渲染', () => {
  it('空标签为纯方框：外层边框 + core 的 check 点集', () => {
    const root = mount({ checked: true, formatter: '', width: 6, height: 3.5 })
    const outer = root.firstElementChild as HTMLElement
    expect(outer.classList.contains('print-checkbox')).toBe(true)
    expect(outer.style.border).toContain('0.75pt solid')
    const path = outer.querySelector('svg path')
    expect(path?.getAttribute('d')).toBe(CHECKBOX_PATHS.check)
    expect(path?.getAttribute('stroke')).toBe('#333333')
  })

  it('纯空白标签同样走纯方框模式', () => {
    const root = mount({ checked: true, formatter: '   ' })
    expect(root.querySelector('.print-checkbox-box')).toBeNull()
    expect((root.firstElementChild as HTMLElement).style.border).toContain('0.75pt solid')
  })

  it('表达式在设计态显示空框，不求值', () => {
    const root = mount({ checked: '{isVaccinated}' })
    expect(root.querySelector('svg')).toBeNull()
  })

  it('cross 样式复用 core 的 cross 点集', () => {
    const root = mount({ checked: true, checkedStyle: 'cross' })
    expect(root.querySelector('svg path')?.getAttribute('d')).toBe(CHECKBOX_PATHS.cross)
  })

  it('非空标签把边框放进内层方框，右侧位把标签放前', () => {
    const root = mount({ checked: true, formatter: 'A', labelPosition: 'right' })
    const outer = root.firstElementChild as HTMLElement
    expect(outer.style.border).toBe('')
    const box = root.querySelector('.print-checkbox-box')!
    const label = root.querySelector('.print-checkbox-label-text') as HTMLElement
    expect(label.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(label.style.marginRight).toBe('1.5mm')
    expect((box as HTMLElement).style.border).toContain('0.75pt solid')
  })
})

describe('复选框画布渲染：方框尺寸策略', () => {
  it('未写字段时沿用容器高度（存量模板观感不变）', () => {
    const root = mount({ checked: true, formatter: 'A', width: 20, height: 8 })
    expect((root.querySelector('.print-checkbox-box') as HTMLElement).style.width).toBe('8mm')
  })

  it('跟随字号时方框与标签等大，按 pt 换算 mm', () => {
    const root = mount({
      checked: true, formatter: 'A', width: 20, height: 8,
      checkboxSizeMode: 'fontSize', fontSize: 10,
    })
    expect((root.querySelector('.print-checkbox-box') as HTMLElement).style.width).toBe('3.527778mm')
  })

  it('显式边长优先于模式，并按容器高度夹取', () => {
    const exact = mount({ checked: true, formatter: 'A', width: 20, height: 8, checkboxSize: 5 })
    expect((exact.querySelector('.print-checkbox-box') as HTMLElement).style.width).toBe('5mm')
    const clamped = mount({ checked: true, formatter: 'A', width: 20, height: 8, checkboxSize: 30 })
    expect((clamped.querySelector('.print-checkbox-box') as HTMLElement).style.width).toBe('8mm')
  })

  it('纯方框模式改过尺寸后下沉一层正方形，边框归正方形、背景留外层', () => {
    const root = mount({
      checked: true, formatter: '', width: 12, height: 6,
      checkboxSize: 4, backgroundColor: '#ff0000',
    })
    const outer = root.firstElementChild as HTMLElement
    expect(outer.style.border).toBe('')
    expect(outer.style.backgroundColor).toBe('#ff0000')
    const inner = outer.querySelector(':scope > div') as HTMLElement
    expect(inner.style.width).toBe('4mm')
    expect(inner.style.height).toBe('4mm')
    expect(inner.style.border).toContain('0.75pt solid')
  })

  it('标签文字吃字体设置：字号/字重/颜色落到标签节点，且方框随字号走', () => {
    const root = mount({
      checked: true, formatter: 'A', width: 20, height: 12,
      checkboxSizeMode: 'fontSize', fontSize: 14, fontWeight: 'bold', color: '#00aa00',
    })
    const label = root.querySelector('.print-checkbox-label-text') as HTMLElement
    expect(label.style.fontSize).toBe('14pt')
    expect(label.style.fontWeight).toBe('bold')
    expect(label.style.color).toBe('#00aa00')
    expect((root.querySelector('.print-checkbox-box') as HTMLElement).style.width).toBe('4.938889mm')
  })
})
