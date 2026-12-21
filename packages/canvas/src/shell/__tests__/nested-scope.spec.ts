// @vitest-environment happy-dom
// 嵌套作用域 P1：属性台横幅、图层树同步、同层轮换与容器编辑退出。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType, RuntimeElement } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { PrintDesignerElement, definePrintDesigner } from '../../print-designer'

function stubStorage() {
  const map = new Map<string, string>()
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => { map.set(k, String(v)) },
      removeItem: (k: string) => { map.delete(k) },
      clear: () => map.clear(),
    },
  })
}

function frame() {
  return new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}

async function mountDesigner() {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  const store = (el as unknown as { store: DesignerStore }).store
  await frame()
  return { root: el.shadowRoot!, store, host, el }
}

async function doubleClickCell(root: ShadowRoot, cellId: string, x: number, y: number) {
  const node = root.querySelector<HTMLElement>(`[data-el-id="${cellId}"]`)!
  for (let i = 0; i < 2; i++) {
    node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: x, clientY: y }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: x, clientY: y }))
  }
  await frame()
  await frame()
}

function pressKey(key: string, init: KeyboardEventInit = {}) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }))
}

function cellChildren(store: DesignerStore, rootId: string): RuntimeElement[] {
  const cell = store.elements.find(e => e.id === rootId)!
  const children = (cell.options as unknown as Record<string, unknown>).children
  return Array.isArray(children) ? children as RuntimeElement[] : []
}

beforeEach(stubStorage)
afterEach(() => document.body.replaceChildren())

describe('嵌套作用域 P1', () => {
  async function openCellWithChild() {
    const { root, store, host, el } = await mountDesigner()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
    const child = store.addNestedElement({ rootId: cell.id, steps: [] }, {
      type: 'text',
      localDropPoint: { x: 10, y: 5 },
    })!
    store.emit()
    await frame()
    await doubleClickCell(root, cell.id, 100, 100)
    const childPath: ElementPath = { rootId: cell.id, steps: [{ relation: 'children', id: child.id }] }
    return { root, store, host, el, cell, child, childPath }
  }

  it('属性台展示当前作用域横幅', async () => {
    const { root, store, childPath } = await openCellWithChild()
    store.setNestedSelection(childPath)
    await frame()

    const banner = root.querySelector<HTMLElement>('.prop-scope')
    expect(banner).not.toBeNull()
    expect(banner!.getAttribute('aria-live')).toBe('polite')
    // 作用域横幅标签走 k366「作用域」，不得被越界 warning 文案（k368）覆盖
    expect(banner!.querySelector('.prop-scope-tag')!.textContent).toBe('作用域')
    const text = banner!.querySelector('.prop-scope-path')!.textContent ?? ''
    // 横幅只展示当前作用域，不因选中直接子节点而被替换为子节点路径
    expect(text).toContain('区块')
    expect(text).not.toContain('文本')
    // 根作用域隐藏返回按钮，退出走编辑栏
    expect(banner!.querySelector('.prop-scope-up')).toBeNull()
  })

  it('属性台返回按钮从子作用域回到上级并选中刚离开的节点', async () => {
    const { root, store } = await mountDesigner()
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, width: 100, height: 20,
      tableColWidths: [100],
      tableRows: [{ id: 'r0', type: 'data', height: 20, cells: [{ id: 'c0' }] }],
    } as never)
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    const div = store.addNestedElement(cellPath, { type: 'div' })!
    const divPath: ElementPath = { rootId: table.id, steps: [...cellPath.steps, { relation: 'children', id: div.id }] }
    store.emit()
    await frame()
    // 双击单元格进入作用域
    const td = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${table.id}"] td`)!
    for (let i = 0; i < 2; i++) {
      td.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }))
      window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 10, clientY: 10 }))
    }
    await frame(); await frame()
    // 双击格内布局容器进入下一层
    for (let i = 0; i < 2; i++) {
      const node = root.querySelector<HTMLElement>(`.scope-stage [data-el-id="${div.id}"]`)!
      node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }))
      window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 10, clientY: 10 }))
    }
    await frame(); await frame()

    const up = root.querySelector<HTMLElement>('.prop-scope-up')
    expect(up).not.toBeNull()
    up!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await frame()
    await frame()

    expect(root.querySelector('.scope-stage')).not.toBeNull()
    const text = root.querySelector('.prop-scope-path')?.textContent ?? ''
    expect(text).toContain('单元格(1,1)')
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey(divPath))
  })

  it('图层树自动展开并定位当前嵌套层', async () => {
    const { root, store, el, cell, childPath } = await openCellWithChild()
    const childB = store.addNestedElement({ rootId: cell.id, steps: [] }, {
      type: 'text',
      localDropPoint: { x: 30, y: 5 },
    })!
    store.emit()
    await frame()

    store.setNestedSelection(childPath)
    await frame()

    const state = (el as unknown as { state: { expandedLayerPaths?: Set<string> } }).state
    expect(state.expandedLayerPaths?.has(elementPathKey({ rootId: cell.id, steps: [] }))).toBe(true)
    expect(state.expandedLayerPaths?.has(elementPathKey(childPath))).toBe(true)
    const first = root.querySelector('[data-layer-current]')
    expect(first).not.toBeNull()

    store.setNestedSelection({ rootId: cell.id, steps: [{ relation: 'children', id: childB.id }] })
    await frame()
    const second = root.querySelector('[data-layer-current]')
    expect(second).not.toBeNull()
    expect(second).not.toBe(first)
  })

  it('Tab / Shift+Tab 在同层兄弟间轮换并回绕', async () => {
    const { store, cell, child } = await openCellWithChild()
    const childB = store.addNestedElement({ rootId: cell.id, steps: [] }, {
      type: 'text',
      localDropPoint: { x: 30, y: 5 },
    })!
    store.emit()
    await frame()
    const pathA: ElementPath = { rootId: cell.id, steps: [{ relation: 'children', id: child.id }] }
    const pathB: ElementPath = { rootId: cell.id, steps: [{ relation: 'children', id: childB.id }] }
    store.setNestedSelection(pathA)
    await frame()

    pressKey('Tab')
    await frame()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey(pathB))

    pressKey('Tab')
    await frame()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey(pathA))

    pressKey('Tab', { shiftKey: true })
    await frame()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey(pathB))
  })

  it('Backspace：选中子元素时删除，选中作用域自身时退出容器编辑', async () => {
    const { root, store, cell, childPath } = await openCellWithChild()
    expect(cellChildren(store, cell.id)).toHaveLength(1)

    store.setNestedSelection(childPath)
    await frame()
    pressKey('Backspace')
    await frame()
    expect(cellChildren(store, cell.id)).toHaveLength(0)
    expect(root.querySelector('.scope-stage')).not.toBeNull()

    store.setNestedSelection({ rootId: cell.id, steps: [] })
    await frame()
    pressKey('Backspace')
    await frame()
    expect(root.querySelector('.scope-stage')).toBeNull()
  })
})
