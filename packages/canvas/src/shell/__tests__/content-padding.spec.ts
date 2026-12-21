// @vitest-environment happy-dom
// 画布端内容内边距：统一落在外层元素框；文本内容样式不再各自拼 padding，
// 复选框设 padding 即强制方框下沉，标签不吃外层内边距。
import { describe, expect, it } from 'vitest'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import { getElementDefinition } from '../../core/element-definitions'
import '../elements'
import { elementStyle, textLikeStyle } from '../elements'
import { render } from '../../core/h'
import type { El } from '../../core/h'

function element(type: string, options: Record<string, unknown> = {}): RuntimeElement {
  return {
    id: `el-${type}`,
    printElementType: { type, title: type },
    options: { left: 0, top: 0, width: 20, height: 3.5, ...options },
  } as unknown as RuntimeElement
}

function mountCheckbox(options: Record<string, unknown> = {}): HTMLElement {
  const container = document.createElement('div')
  const renderer = getElementDefinition('checkboxLabel')?.renderContent
  expect(renderer).toBeTypeOf('function')
  render(renderer!(element('checkboxLabel', options), true) as El, container)
  return container
}

describe('画布元素框：内边距统一落在最外层', () => {
  it('text 设四边内边距 → 外层框输出 padding 与 border-box', () => {
    const style = elementStyle(element('text', {
      contentPaddingTop: 1, contentPaddingRight: 2, contentPaddingBottom: 3, contentPaddingLeft: 4,
    }))
    expect(style.padding).toBe('1mm 2mm 3mm 4mm')
    expect(style.boxSizing).toBe('border-box')
  })

  it('longText 同样在外层框输出内边距', () => {
    const style = elementStyle(element('longText', { contentPaddingLeft: 2 }))
    expect(style.padding).toBe('0mm 0mm 0mm 2mm')
  })

  it('未设内边距 / 范围外元素（flowList）不输出 padding', () => {
    expect(elementStyle(element('text'))).not.toHaveProperty('padding')
    expect(elementStyle(element('flowList', { contentPaddingLeft: 2 }))).not.toHaveProperty('padding')
  })

  it('二维码设内边距 → 外层框输出 padding 与 border-box（缩小码面露背景）', () => {
    const style = elementStyle(element('qrcode', { contentPaddingTop: 2, contentPaddingRight: 2, contentPaddingBottom: 2, contentPaddingLeft: 2 }))
    expect(style.padding).toBe('2mm 2mm 2mm 2mm')
    expect(style.boxSizing).toBe('border-box')
  })

  it('二维码背景色落外层框（与出纸同层，内边距区与背景同染）；非二维码不在此处落背景', () => {
    expect(elementStyle(element('qrcode', { backgroundColor: '#1677ff' })).backgroundColor).toBe('#1677ff')
    expect(elementStyle(element('text', { backgroundColor: '#1677ff' }))).not.toHaveProperty('backgroundColor')
    expect(elementStyle(element('flowList', { backgroundColor: '#1677ff' }))).not.toHaveProperty('backgroundColor')
  })
})

describe('文本内容样式：不再各自拼内边距', () => {
  it('text 的行内样式不带 padding（避免与外层框双重内缩）', () => {
    const { style } = textLikeStyle(element('text', { contentPaddingLeft: 2 }))
    expect(style).not.toHaveProperty('padding')
  })

  it('longText 的行内样式不带 padding', () => {
    const { style } = textLikeStyle(element('longText', { contentPaddingLeft: 2 }))
    expect(style).not.toHaveProperty('padding')
  })
})

describe('复选框：内边距强制下沉且标签不重复内缩', () => {
  it('纯方框设内边距 → 方框下沉内层，按内容盒夹取（高 3.5 扣上下 1 → 1.5mm）', () => {
    const root = mountCheckbox({
      checked: true, formatter: '', contentPaddingTop: 1, contentPaddingBottom: 1,
    })
    const inner = (root.firstElementChild as HTMLElement).querySelector('div') as HTMLElement
    expect(inner).toBeTruthy()
    expect(inner.style.width).toBe('1.5mm')
    expect(inner.style.height).toBe('1.5mm')
  })

  it('纯方框未设内边距 → 保持旧画法（元素盒即方框，不下沉）', () => {
    const root = mountCheckbox({ checked: true, formatter: '', width: 3.5, height: 3.5 })
    expect(root.querySelector('.print-checkbox-box')).toBeNull()
  })

  it('复合模式标签文字不吃 contentPadding', () => {
    const root = mountCheckbox({ checked: true, formatter: 'A', contentPaddingLeft: 2 })
    const label = root.querySelector('.print-checkbox-label-text') as HTMLElement
    expect(label.style.padding).toBe('')
  })
})
