// 顶部格式工具栏对复选框的文字样式口径：与属性面板同一真源（元素定义注册表 propertyGroup==='text'），
// 不再维护第二份硬编码白名单；声明 text 分组的自定义元素与内置同权。
import { afterEach, describe, expect, it } from 'vitest'
import type { ElementOptions, ElementType, RuntimeElement } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../core/store'
import { FormatToolbar } from '../core/format'
import { registerElementDefinition, resetElementDefinitions } from '../core/element-definitions'

function harness(type: ElementType, options: Partial<ElementOptions> = {}) {
  const store = new DesignerStore()
  store.addElement(type, { left: 10, top: 10, width: 40, height: 8, ...options })
  const el = store.elements[0] as RuntimeElement
  store.selectOne(el.id)
  return { store, el, format: new FormatToolbar(store) }
}

afterEach(() => {
  resetElementDefinitions()
})

describe('复选框的顶部格式工具栏', () => {
  it('选中复选框时字体组可用（与属性面板 text 分组同口径）', () => {
    const { format } = harness('checkboxLabel')
    expect(format.fontEditable).toBe(true)
  })

  it('工具栏把字体/字号/颜色/对齐写入复选框 options', () => {
    const { format, el } = harness('checkboxLabel')
    format.applyStyle({ fontFamily: 'SimSun', fontSize: 14, color: '#ff0000', textAlign: 'center', verticalAlign: 'top' })
    expect(el.options.fontFamily).toBe('SimSun')
    expect(el.options.fontSize).toBe(14)
    expect(el.options.color).toBe('#ff0000')
    expect(el.options.textAlign).toBe('center')
    expect(el.options.verticalAlign).toBe('top')
  })

  it('values 回读复选框的字体与对齐', () => {
    const { format } = harness('checkboxLabel', { fontFamily: 'SimSun', fontSize: 14, textAlign: 'right', verticalAlign: 'bottom' })
    expect(format.values.fontFamily).toBe('SimSun')
    expect(format.values.fontSize).toBe(14)
    expect(format.values.textAlign).toBe('right')
    expect(format.values.verticalAlign).toBe('bottom')
  })

  it('加粗切换对复选框生效', () => {
    const { format, el } = harness('checkboxLabel')
    format.toggleBold()
    expect(el.options.fontWeight).toBe('bold')
    format.toggleBold()
    expect(el.options.fontWeight).toBe('normal')
  })

  it('下划线切换对复选框生效', () => {
    const { format, el } = harness('checkboxLabel')
    format.toggleUnderline()
    expect(el.options.textDecoration).toBe('underline')
    format.toggleUnderline()
    expect(el.options.textDecoration).toBeUndefined()
  })

  it('删除线切换对复选框生效', () => {
    const { format, el } = harness('checkboxLabel')
    format.toggleStrike()
    expect(el.options.textDecoration).toBe('line-through')
    format.toggleStrike()
    expect(el.options.textDecoration).toBeUndefined()
  })
})

describe('格式刷在文本与复选框之间互刷文字样式', () => {
  function painterHarness(sourceType: ElementType, targetType: ElementType, sourceOptions: Partial<ElementOptions>) {
    const store = new DesignerStore()
    store.addElement(sourceType, { left: 0, top: 0, width: 40, height: 8, ...sourceOptions })
    const source = store.elements[0] as RuntimeElement
    store.addElement(targetType, { left: 0, top: 20, width: 40, height: 8 })
    const target = store.elements[1] as RuntimeElement
    store.selectOne(source.id)
    const format = new FormatToolbar(store)
    return { store, format, source, target }
  }

  const TEXT_STYLE: Partial<ElementOptions> = {
    fontFamily: 'SimSun', fontSize: 16, fontWeight: 'bold', color: '#123456',
    textAlign: 'center', verticalAlign: 'bottom', textDecoration: 'underline',
  }

  it('文本的文字样式可以刷到复选框', () => {
    const { store, format, target } = painterHarness('text', 'checkboxLabel', TEXT_STYLE)
    expect(format.pickPainterSource()).toBe(true)
    store.selectOne(target.id)
    format.painterSyncSelection()
    expect(target.options.fontFamily).toBe('SimSun')
    expect(target.options.fontSize).toBe(16)
    expect(target.options.fontWeight).toBe('bold')
    expect(target.options.color).toBe('#123456')
    expect(target.options.textAlign).toBe('center')
    expect(target.options.verticalAlign).toBe('bottom')
    expect(target.options.textDecoration).toBe('underline')
  })

  it('复选框的文字样式可以刷到文本', () => {
    const { store, format, target } = painterHarness('checkboxLabel', 'text', TEXT_STYLE)
    expect(format.pickPainterSource()).toBe(true)
    store.selectOne(target.id)
    format.painterSyncSelection()
    expect(target.options.fontFamily).toBe('SimSun')
    expect(target.options.fontSize).toBe(16)
    expect(target.options.fontWeight).toBe('bold')
    expect(target.options.textDecoration).toBe('underline')
  })
})

describe('非文本类型的字体组门禁不回归', () => {
  it('选中图片时字体组仍禁用', () => {
    const { format } = harness('image')
    expect(format.fontEditable).toBe(false)
  })

  it('文本与图片混选时字体组仍禁用', () => {
    const store = new DesignerStore()
    store.addElement('text', { left: 0, top: 0, width: 40, height: 8 })
    store.addElement('image', { left: 0, top: 20, width: 40, height: 20 })
    store.select(new Set(store.elements.map(e => e.id)))
    const format = new FormatToolbar(store)
    expect(format.fontEditable).toBe(false)
  })

  it('自定义元素声明 propertyGroup=text 后字体组同样可用（插件同权）', () => {
    const release = registerElementDefinition({ type: 'stamp', label: '印章', icon: 'Type', material: true, propertyGroup: 'text' })
    try {
      const { format } = harness('stamp' as ElementType)
      expect(format.fontEditable).toBe(true)
    } finally {
      release()
    }
  })
})