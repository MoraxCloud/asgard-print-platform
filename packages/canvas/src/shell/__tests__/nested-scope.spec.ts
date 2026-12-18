// @vitest-environment happy-dom
// 嵌套作用域 P1：属性台横幅、图层树同步、Esc 层序、同层轮换、焦点与关闭恢复。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType, RuntimeElement, TableCell, TableRow } from '@worm-print-platform/core/designer'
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

async function openLayersTab(root: ShadowRoot) {
  const tabs = Array.from(root.querySelectorAll<HTMLElement>('.left-panel .pd-tab'))
  tabs[2]!.click()
  await frame()
}

async function doubleTapLayer(root: ShadowRoot, id: string) {
  for (let i = 0; i < 2; i++) {
    const node = root.querySelector<HTMLElement>(`[data-layer-id="${id}"]`)!
    node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 300, clientY: 200 }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 300, clientY: 200 }))
  }
  await frame()
  await frame()
}

function addTable(store: DesignerStore, rowsOverride?: TableRow[], colWidths = [40, 60]) {
  const rows: TableRow[] = rowsOverride ?? [
    {
      id: 'r0', type: 'header', height: 10,
      cells: [
        { id: 'c00', colspan: 2 } as TableCell,
        { id: 'c01', merged: true } as TableCell,
      ],
    },
    {
      id: 'r1', type: 'data', height: 12,
      cells: [
        { id: 'c10' } as TableCell,
        { id: 'c11', children: [] } as TableCell,
      ],
    },
  ]
  return store.addElement('table' as ElementType, {
    left: 10, top: 10, width: 100, height: 22, tableColWidths: colWidths, tableRows: rows,
  })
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

  it('属性台展示当前作用域横幅与返回按钮', async () => {
    const { root, store, childPath } = await openCellWithChild()
    store.setNestedSelection(childPath)
    await frame()

    const banner = root.querySelector<HTMLElement>('.prop-scope')
    expect(banner).not.toBeNull()
    expect(banner!.getAttribute('aria-live')).toBe('polite')
    // 作用域横幅标签走 k366「作用域」，不得被越界 warning 文案（k368）覆盖
    expect(banner!.querySelector('.prop-scope-tag')!.textContent).toBe('作用域')
    const text = banner!.querySelector('.prop-scope-path')!.textContent ?? ''
    expect(text).toContain('区块')
    expect(text).toContain('文本')
    expect(banner!.querySelector('.prop-scope-up')).not.toBeNull()
  })

  it('返回按钮先把选中收回到作用域，再关闭浮层', async () => {
    const { root, store, childPath } = await openCellWithChild()
    store.setNestedSelection(childPath)
    await frame()

    root.querySelector<HTMLElement>('.prop-scope-up')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await frame()
    await frame()

    const text = root.querySelector('.prop-scope-path')?.textContent ?? ''
    expect(root.querySelector('.canvas-drill-bar')).not.toBeNull()
    expect(text).toContain('区块')
    expect(text).not.toContain('文本')

    root.querySelector<HTMLElement>('.prop-scope-up')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await frame()
    await frame()
    expect(root.querySelector('.canvas-drill-bar')).toBeNull()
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

  async function openTableCellOverlay() {
    const { root, store, el, host } = await mountDesigner()
    const table = addTable(store)
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 1, column: 1 }] }
    const child = store.addNestedElement(cellPath, { type: 'text', localDropPoint: { x: 5, y: 3 } })!
    store.emit()
    await frame()
    await openLayersTab(root)
    await doubleTapLayer(root, table.id)
    root.querySelector<HTMLElement>('[data-cell-picker-cell="1-1"]')!.click()
    await frame()
    await frame()
    return { root, store, el, host, table, cellPath, child }
  }

  it('Esc 从单元格作用域上行回选择面板，再按 Esc 关闭', async () => {
    const { root } = await openTableCellOverlay()
    expect(root.querySelector('.cell-canvas-overlay')).not.toBeNull()

    pressKey('Escape')
    await frame()
    await frame()
    expect(root.querySelector('[data-cell-canvas-surface]')).toBeNull()
    expect(root.querySelector('.cell-picker-overlay')).not.toBeNull()

    pressKey('Escape')
    await frame()
    expect(root.querySelector('.cell-picker-overlay')).toBeNull()
  })

  it('Enter 下钻到嵌套容器', async () => {
    const { root, store, cellPath } = await openTableCellOverlay()
    const div = store.addNestedElement(cellPath, { type: 'div', localDropPoint: { x: 5, y: 3 } })!
    store.emit()
    await frame()
    const divPath: ElementPath = { rootId: cellPath.rootId, steps: [...cellPath.steps, { relation: 'children', id: div.id }] }
    store.setNestedSelection(divPath)
    await frame()

    pressKey('Enter')
    await frame()

    // Enter 后作用域已变成 div：Backspace 命中「选中就是作用域自身」而只上行一层，不会删除 div
    pressKey('Backspace')
    await frame()
    expect(store.resolvePath(divPath)).not.toBeNull()
    expect(root.querySelector('[data-cell-canvas-surface]')).not.toBeNull()
  })

  it('关闭浮层后恢复打开前的选中', async () => {
    const { root, store } = await mountDesigner()
    const table = addTable(store)
    store.select(new Set([table.id]))
    await frame()
    await openLayersTab(root)
    await doubleTapLayer(root, table.id)
    root.querySelector<HTMLElement>('[data-cell-picker-cell="1-1"]')!.click()
    await frame()
    await frame()
    expect(store.selectedIds.size).toBe(0)

    pressKey('Escape')
    await frame()
    await frame()
    pressKey('Escape')
    await frame()
    await frame()

    expect([...store.selectedIds]).toEqual([table.id])
  })

  it('关闭浮层后焦点回到打开前的控件', async () => {
    const { root } = await openTableCellOverlay()
    const buttons = () => [...root.querySelectorAll<HTMLElement>('.designer-toolbar button')]
    const target = buttons()[0]!
    target.focus()
    expect(root.activeElement).toBe(target)

    pressKey('Escape')
    await frame()
    await frame()
    pressKey('Escape')
    await frame()
    await frame()

    const restored = root.activeElement as HTMLElement | null
    expect(restored).not.toBeNull()
    expect(buttons().indexOf(restored!)).toBe(0)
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
    expect(root.querySelector('.canvas-drill-bar')).not.toBeNull()

    store.setNestedSelection({ rootId: cell.id, steps: [] })
    await frame()
    pressKey('Backspace')
    await frame()
    expect(root.querySelector('.canvas-drill-bar')).toBeNull()
  })
})
