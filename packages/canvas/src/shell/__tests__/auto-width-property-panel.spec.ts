// @vitest-environment happy-dom
// 属性台自动宽度单测：§7.1/§7.4 开关、W 读写 maxWidth、reset、空内容禁用、隐藏文本选项。
import { describe, expect, it } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'

function paint(type: 'checkboxLabel' | 'text', options: Record<string, any> = {}) {
  const store = new DesignerStore()
  store.addElement(type, options)
  const el = store.elements[0]!
  store.selectOne(el.id)
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
  }
  const host = document.createElement('div')
  render(renderPropertyPanel(ctx), host)
  return { store, el, host }
}

function fieldByLabel(host: HTMLElement, label: string): HTMLElement | undefined {
  return [...host.querySelectorAll<HTMLElement>('.pd-field')]
    .find(f => (f.querySelector('.pd-label')?.textContent ?? '').includes(label))
}

describe('属性台自动宽度开关', () => {
  it('checkboxLabel 开启写 autoWidth=true 且 maxWidth 不小于当前宽', () => {
    const { el, host } = paint('checkboxLabel', { formatter: '育肥猪', width: 30 })
    const row = fieldByLabel(host, '自动宽度')!
    const sw = row.querySelector<HTMLInputElement>('input[type=checkbox]')!
    sw.checked = !sw.checked
    sw.dispatchEvent(new Event('change'))
    expect(el.options.autoWidth).toBe(true)
    expect(typeof el.options.maxWidth).toBe('number')
    expect(el.options.maxWidth!).toBeGreaterThanOrEqual(30)
  })

  it('关闭保留 autoWidth=false 且保留 maxWidth', () => {
    const { el, host } = paint('checkboxLabel', { formatter: '种', autoWidth: true, maxWidth: 20 })
    const sw = fieldByLabel(host, '自动宽度')!.querySelector<HTMLInputElement>('input[type=checkbox]')!
    sw.checked = !sw.checked
    sw.dispatchEvent(new Event('change'))
    expect(el.options.autoWidth).toBe(false)
    expect(el.options.maxWidth).toBe(20)
  })

  it('text 开启也写 autoWidth=true', () => {
    const { el, host } = paint('text', { formatter: '育肥猪', width: 30 })
    const sw = fieldByLabel(host, '自动宽度')!.querySelector<HTMLInputElement>('input[type=checkbox]')!
    sw.checked = !sw.checked
    sw.dispatchEvent(new Event('change'))
    expect(el.options.autoWidth).toBe(true)
  })

  it('自动模式下隐藏 textFit/wordWrap 等行', () => {
    const { host } = paint('text', { formatter: '育肥猪', autoWidth: true })
    expect(fieldByLabel(host, '文字溢出')).toBeUndefined()
    expect(fieldByLabel(host, '自动换行')).toBeUndefined()
  })

  it('text 空内容时 W 禁用', () => {
    const { host } = paint('text', { formatter: '', autoWidth: true })
    const wRow = fieldByLabel(host, 'W')!
    const input = wRow.querySelector<HTMLInputElement>('input')!
    expect(input.disabled).toBe(true)
  })

  it('checkboxLabel 空标签时 W 仍可用（只显示方框）', () => {
    const { host } = paint('checkboxLabel', { formatter: '', autoWidth: true, width: 30 })
    const wRow = fieldByLabel(host, 'W')!
    const input = wRow.querySelector<HTMLInputElement>('input')!
    expect(input.disabled).toBe(false)
  })
})
