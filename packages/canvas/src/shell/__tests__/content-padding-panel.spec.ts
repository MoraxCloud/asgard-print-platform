// @vitest-environment happy-dom
// 内容内边距属性组：text / longText 恒出，checkboxLabel 仅在有标签（复合模式）时出；
// 四边 stepper 写 contentPadding*（mm），0 / 空即未设，清回 undefined。
import { describe, it, expect } from 'vitest'
import type { ElementType } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'

const GROUP = '内边距'

function makeState(): ShellState {
  return {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
}

function makeCtx(type: ElementType, options: Record<string, unknown> = {}): ShellCtx {
  const store = new DesignerStore()
  store.addElement(type, { left: 10, top: 10, width: 40, height: 6, ...options })
  store.selectOne(store.elements[0]!.id)
  return {
    store, format: new FormatToolbar(store), state: makeState(),
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false,
    host: { fonts: [] },
  }
}

function paintPanel(ctx: ShellCtx): HTMLElement {
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  render(renderPropertyPanel(ctx), host)
  return host
}

const groupTitles = (host: ParentNode) => Array.from(host.querySelectorAll('.group-title'))
  .map(n => n.textContent ?? '')

const paddingGroup = (host: ParentNode) => Array.from(host.querySelectorAll<HTMLElement>('.property-group'))
  .find(g => g.querySelector('.group-title')?.textContent === GROUP)

const fieldLabels = (host: ParentNode) => Array.from(paddingGroup(host)?.querySelectorAll('.pd-label') ?? [])
  .map(n => n.textContent ?? '')

const setPadding = (host: ParentNode, label: string, value: string) => {
  const row = Array.from(paddingGroup(host)?.querySelectorAll<HTMLElement>('.pd-field') ?? [])
    .find(f => (f.querySelector('.pd-label')?.textContent ?? '').includes(label))
  const input = row?.querySelector('input.pd-step-input') as HTMLInputElement | null
  if (!input) throw new Error(`未找到内边距行：${label}`)
  input.value = value
  input.dispatchEvent(new Event('change'))
  return input
}

const inputValue = (host: ParentNode, label: string) => {
  const row = Array.from(paddingGroup(host)?.querySelectorAll<HTMLElement>('.pd-field') ?? [])
    .find(f => (f.querySelector('.pd-label')?.textContent ?? '').includes(label))
  return (row?.querySelector('input.pd-step-input') as HTMLInputElement | null)?.value
}

describe('内容内边距属性组', () => {
  it('text 出「内边距」组，四边标签齐备，排在边框与背景之后、分页配置之前', () => {
    const host = paintPanel(makeCtx('text'))
    const titles = groupTitles(host)
    expect(titles).toContain(GROUP)
    expect(titles.indexOf(GROUP)).toBeGreaterThan(titles.indexOf('边框与背景'))
    expect(titles.indexOf(GROUP)).toBeLessThan(titles.indexOf('分页配置'))
    expect(fieldLabels(host)).toEqual([
      '上内边距 (mm)', '右内边距 (mm)', '下内边距 (mm)', '左内边距 (mm)',
    ])
  })

  it('未设时四边留空；写入 mm 落 contentPadding*，写回 0 清成 undefined', () => {
    const ctx = makeCtx('text')
    const host = paintPanel(ctx)
    expect(inputValue(host, '上内边距')).toBe('')

    setPadding(host, '上内边距', '2')
    setPadding(host, '右内边距', '3')
    setPadding(host, '下内边距', '4')
    setPadding(host, '左内边距', '5')
    const o = ctx.store.elements[0]!.options
    expect(o.contentPaddingTop).toBe(2)
    expect(o.contentPaddingRight).toBe(3)
    expect(o.contentPaddingBottom).toBe(4)
    expect(o.contentPaddingLeft).toBe(5)

    setPadding(host, '上内边距', '0')
    expect(ctx.store.elements[0]!.options.contentPaddingTop).toBeUndefined()
  })

  it('longText 同样出组并回显存量字段', () => {
    const host = paintPanel(makeCtx('longText', { contentPaddingLeft: 2 }))
    expect(groupTitles(host)).toContain(GROUP)
    expect(inputValue(host, '左内边距')).toBe('2')
  })

  it('checkboxLabel 有标签时出组，纯方框（标签为空）不出', () => {
    const labeled = paintPanel(makeCtx('checkboxLabel', { formatter: 'A' }))
    expect(groupTitles(labeled)).toContain(GROUP)

    const pure = paintPanel(makeCtx('checkboxLabel', { formatter: '' }))
    expect(groupTitles(pure)).not.toContain(GROUP)
  })

  it('不支持内容内边距的元素（图片）不出组', () => {
    const host = paintPanel(makeCtx('image', { src: '' }))
    expect(groupTitles(host)).not.toContain(GROUP)
  })
})
