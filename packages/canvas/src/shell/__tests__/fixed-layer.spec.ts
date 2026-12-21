// @vitest-environment happy-dom
// 「每页固定」层级与设计器帮助图标：出纸与设计器共用 core 高位常量，文案走 i18n。
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { AUTO_FIXED_Z_INDEX } from '@worm-print-platform/core'
import type { ElementType } from '@worm-print-platform/core/designer'
import { definePrintDesigner, type PrintDesignerElement } from '../../index.js'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'
import { elementStyle } from '../elements'

function frame() {
  return new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

function makeStore(options: Record<string, unknown> = {}): DesignerStore {
  const store = new DesignerStore()
  store.addElement('text' as ElementType, { left: 10, top: 10, width: 40, height: 8, ...options })
  return store
}

function makeCtx(store: DesignerStore): ShellCtx {
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  return {
    store, format: new FormatToolbar(store), state, repaint: () => {}, fire: () => {},
    showHelp: true, isEdit: false, host: { fonts: [] },
  }
}

describe('每页固定：设计器层级与帮助图标', () => {
  it('fixed 且未设 zIndex 时设计器使用 core 高位常量', () => {
    const store = makeStore({ fixed: true })
    expect(elementStyle(store.elements[0]!).zIndex).toBe(String(AUTO_FIXED_Z_INDEX))
  })

  it('显式 zIndex 按原值，不被自动置顶覆盖', () => {
    const store = makeStore({ fixed: true, zIndex: 5 })
    expect(elementStyle(store.elements[0]!).zIndex).toBe('5')
  })

  it('非 fixed 元素层级维持既有口径', () => {
    const store = makeStore()
    expect(elementStyle(store.elements[0]!).zIndex).toBe('auto')
    const withZero = makeStore({ zIndex: 0 })
    expect(elementStyle(withZero.elements[0]!).zIndex).toBe('auto')
  })

  it('每页固定行带简约帮助图标，悬停展示详细说明', () => {
    const store = makeStore({ fixed: true })
    store.selectOne(store.elements[0]!.id)
    const host = document.createElement('div')
    render(renderPropertyPanel(makeCtx(store)), host)
    const label = [...host.querySelectorAll('.pd-label')]
      .find(n => (n.textContent ?? '').includes('每页固定'))
    expect(label).toBeTruthy()
    const help = label!.querySelector('.pd-help')
    expect(help).toBeTruthy()
    expect(help!.getAttribute('data-tip')).toContain('按设计坐标在每一页同位置显示')
  })

  it('属性台 data-tip 的 CSS 气泡整体关闭，交由固定浮层', () => {
    const css = readFileSync(resolve(process.cwd(), '../core/src/styles/designer.css'), 'utf8')
    expect(css).toMatch(/\.property-panel \[data-tip\]::after\s*\{[^}]*content:\s*none/)
  })

  it('布局容器帮助图标悬停走固定浮层，靠近视口底部时向上翻转', async () => {
    definePrintDesigner()
    const host = document.createElement('div')
    document.body.replaceChildren(host)
    const designer = document.createElement('print-designer') as PrintDesignerElement
    host.appendChild(designer)
    await frame()

    const store = (designer as unknown as { store: DesignerStore }).store
    store.addElement('div' as ElementType, { left: 10, top: 10, width: 80, height: 30 })
    store.selectOne(store.elements[0]!.id)
    await frame()

    const shadow = designer.shadowRoot!
    const group = [...shadow.querySelectorAll<HTMLElement>('.property-group')]
      .find(el => el.querySelector('.group-title')?.textContent?.trim() === '布局容器设置')
    expect(group).toBeTruthy()
    const field = [...group!.querySelectorAll<HTMLElement>('.pd-field')]
      .find(el => el.querySelector('.pd-label-t')?.textContent?.trim() === '溢出处理')
    expect(field).toBeTruthy()
    const help = field!.querySelector<HTMLElement>('.pd-help[data-tip]')
    expect(help).toBeTruthy()

    const panel = shadow.querySelector<HTMLElement>('.property-panel')!
    expect(panel).toBeTruthy()
    vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({
      x: 200, y: 100, left: 200, top: 100, right: 504, bottom: 700,
      width: 304, height: 600, toJSON: () => ({}),
    } as DOMRect)
    const rect = {
      x: 270, y: 500, left: 270, top: 500, right: 283, bottom: 513,
      width: 13, height: 13, toJSON: () => ({}),
    } as DOMRect
    vi.spyOn(help!, 'getBoundingClientRect').mockReturnValue(rect)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(196)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(80)

    const innerHeightDescriptor = Object.getOwnPropertyDescriptor(window, 'innerHeight')
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 540 })
    try {
      help!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      await new Promise(resolve => setTimeout(resolve, 320))
      const tip = shadow.querySelector<HTMLElement>('.pd-hover-tip')
      expect(tip?.textContent).toBe(help!.dataset.tip)
      expect(tip?.style.maxWidth).toBe('304px')
      expect(tip?.style.left).toBe('298px')
      expect(tip?.style.top).toBe('414px')

      help!.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
      expect(shadow.querySelector('.pd-hover-tip')).toBeNull()

      help!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
      expect(shadow.querySelector('.pd-hover-tip')?.textContent).toBe(help!.dataset.tip)
      help!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      expect(shadow.querySelector('.pd-hover-tip')).toBeNull()

      // 复位按钮同样由固定浮层承接：CSS ::after 被关闭后提示不能丢
      const resetBtn = shadow.querySelector<HTMLElement>('.pd-reset-btn[data-tip]')
      expect(resetBtn).toBeTruthy()
      vi.spyOn(resetBtn!, 'getBoundingClientRect').mockReturnValue(rect)
      resetBtn!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      await new Promise(resolve => setTimeout(resolve, 320))
      expect(shadow.querySelector('.pd-hover-tip')?.textContent).toBe(resetBtn!.dataset.tip)
      resetBtn!.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
      expect(shadow.querySelector('.pd-hover-tip')).toBeNull()
    } finally {
      if (innerHeightDescriptor) Object.defineProperty(window, 'innerHeight', innerHeightDescriptor)
      else Reflect.deleteProperty(window, 'innerHeight')
    }
  })
})
