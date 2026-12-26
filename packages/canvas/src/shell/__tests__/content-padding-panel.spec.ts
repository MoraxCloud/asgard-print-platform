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

const GROUP = '位置与尺寸'
const PADDING_DIVIDER = '内边距 (mm)'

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

const positionGroup = (host: ParentNode) => Array.from(host.querySelectorAll<HTMLElement>('.property-group'))
  .find(g => g.querySelector('.group-title')?.textContent === GROUP)

const dividerTitles = (host: ParentNode) => Array.from(positionGroup(host)?.querySelectorAll('.pd-divider') ?? [])
  .map(n => n.textContent ?? '')

const fieldLabels = (host: ParentNode) => Array.from(positionGroup(host)?.querySelectorAll('.pd-label') ?? [])
  .map(n => n.textContent ?? '')

const paddingRow = (host: ParentNode, label: string) =>
  Array.from(positionGroup(host)?.querySelectorAll<HTMLElement>('.pd-field') ?? [])
    .find(f => (f.querySelector('.pd-label')?.textContent ?? '').includes(label))

const setPadding = (host: ParentNode, label: string, value: string) => {
  const input = paddingRow(host, label)?.querySelector('input.pd-step-input') as HTMLInputElement | null
  if (!input) throw new Error(`未找到内边距行：${label}`)
  input.value = value
  input.dispatchEvent(new Event('change'))
  return input
}

const inputValue = (host: ParentNode, label: string) =>
  (paddingRow(host, label)?.querySelector('input.pd-step-input') as HTMLInputElement | null)?.value

describe('内容内边距（并入位置与尺寸）', () => {
  it('text 在「位置与尺寸」中出内边距分隔与四边字段，排在外边距之后', () => {
    const host = paintPanel(makeCtx('text'))
    expect(groupTitles(host)).not.toContain('内边距')
    const dividers = dividerTitles(host)
    expect(dividers).toContain(PADDING_DIVIDER)
    expect(dividers.indexOf(PADDING_DIVIDER)).toBeGreaterThan(dividers.indexOf('外边距 (mm)'))
    expect(fieldLabels(host).slice(-4)).toEqual([
      '上内边距 (mm)', '右内边距 (mm)', '下内边距 (mm)', '左内边距 (mm)',
    ])
  })

  it('未设时四边留空；写入 mm 落 contentPadding*，写回 0 清成 undefined', () => {
    const ctx = makeCtx('text')
    ctx.repaint = () => { paintPanel(ctx) }
    const host = paintPanel(ctx)
    host.querySelector<HTMLButtonElement>('.fold-head .collapse-toggle')!.click()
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

  it('longText 同样出内边距并回显存量字段', () => {
    const host = paintPanel(makeCtx('longText', { contentPaddingLeft: 2 }))
    expect(dividerTitles(host)).toContain(PADDING_DIVIDER)
    expect(inputValue(host, '左内边距')).toBe('2')
  })

  it('checkboxLabel 有标签时出内边距，纯方框（标签为空）不出', () => {
    const labeled = paintPanel(makeCtx('checkboxLabel', { formatter: 'A' }))
    expect(dividerTitles(labeled)).toContain(PADDING_DIVIDER)

    const pure = paintPanel(makeCtx('checkboxLabel', { formatter: '' }))
    expect(dividerTitles(pure)).not.toContain(PADDING_DIVIDER)
    expect(dividerTitles(pure)).toContain('外边距 (mm)')
  })

  it('不支持内容内边距的元素（图片）不出内边距', () => {
    const host = paintPanel(makeCtx('image', { src: '' }))
    expect(dividerTitles(host)).not.toContain(PADDING_DIVIDER)
    expect(fieldLabels(host).some(label => label.includes('内边距'))).toBe(false)
  })
})
