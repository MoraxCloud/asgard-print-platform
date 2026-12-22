// @vitest-environment happy-dom
// 属性台几何字段越界 mm：标红 + aria-live warning，且不改写模板数值（R6 / 验收标准 5）。
import { beforeEach, describe, expect, it } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'

function paintText() {
  const store = new DesignerStore()
  const el = store.addElement('text', { left: 10, top: 10, width: 60, height: 20, formatter: 'x' } as never)
  store.selectOne(el.id)
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store),
    state: {
      leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
      openDd: null, collapsedGroups: new Set<string>(), renamingPage: null,
    } as unknown as ShellState,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
  } as unknown as ShellCtx
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  render(renderPropertyPanel(ctx), host)
  return { host, el, ctx }
}

function fieldByKey(host: HTMLElement, key: string): HTMLElement | undefined {
  return Array.from(host.querySelectorAll<HTMLElement>('[data-prop-key]'))
    .find(f => f.dataset.propKey === key)
}

beforeEach(() => document.body.replaceChildren())

describe('属性台几何字段越界校验', () => {
  it('X 输入越界 mm 时标红并给出 warning，但不改写模板 left', () => {
    const { host, el } = paintText()
    const row = fieldByKey(host, 'ps-left')!
    expect(row).toBeTruthy()
    const input = row.querySelector('input.pd-step-input') as HTMLInputElement
    const before = el.options.left
    input.value = '-5'
    input.dispatchEvent(new Event('change', { bubbles: true }))
    expect(el.options.left).toBe(before)
    expect(row.querySelector('input.pd-step-input')?.classList.contains('is-overflow')).toBe(true)
    // warning 文案走独立键 k368，不得覆盖既有 k366「作用域」文案（防重复键回归）
    const warnText = row.querySelector('[aria-live]')?.textContent ?? ''
    expect(warnText.length).toBeGreaterThan(0)
    expect(warnText).not.toBe('作用域')
    expect(warnText).not.toBe('Scope')
  })

  it('合法范围内的几何输入仍正常写回', () => {
    const { host, el } = paintText()
    const row = fieldByKey(host, 'ps-left')!
    const input = row.querySelector('input.pd-step-input') as HTMLInputElement
    input.value = '25'
    input.dispatchEvent(new Event('change', { bubbles: true }))
    expect(el.options.left).toBe(25)
    expect(row.querySelector('input.pd-step-input')?.classList.contains('is-overflow')).toBe(false)
  })
})
