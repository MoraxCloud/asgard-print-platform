// @vitest-environment happy-dom
// 区块小画布浮层：点击区块打开/手动关闭、仅画布内落点加入区块、主画布直接拖入区块被拦截、画布内拖动按缩放换算。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import { mmToPx } from '@worm-print-platform/core/designer'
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
  return { root: el.shadowRoot!, store, host }
}

function rectOf(width: number, height: number): DOMRect {
  return {
    x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height,
    toJSON: () => ({}),
  } as DOMRect
}

function cellChildren(store: DesignerStore, rootId: string): RuntimeElement[] {
  const cell = store.elements.find(e => e.id === rootId)!
  const children = (cell.options as unknown as Record<string, unknown>).children
  return Array.isArray(children) ? children as RuntimeElement[] : []
}

function dropEvent(data: { elementType?: string; fieldKey?: string; clientX: number; clientY: number }) {
  const ev = new Event('drop', { bubbles: true, cancelable: true })
  Object.defineProperties(ev, {
    dataTransfer: {
      value: {
        types: [data.elementType ? 'elementtype' : 'fieldkey'],
        getData: (type: string) => (type === 'elementType' ? data.elementType ?? '' : type === 'fieldKey' ? data.fieldKey ?? '' : ''),
        dropEffect: 'none',
      },
    },
    clientX: { value: data.clientX },
    clientY: { value: data.clientY },
    ctrlKey: { value: false },
    metaKey: { value: false },
  })
  return ev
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

beforeEach(() => {
  stubStorage()
  // happy-dom 未实现 alert：非法落点回落顶层时 store 会提示，测试只需记录不中断
  Object.defineProperty(window, 'alert', { configurable: true, value: () => {} })
})
afterEach(() => document.body.replaceChildren())

describe('区块小画布浮层', () => {
  async function openCellWithChild() {
    const { root, store } = await mountDesigner()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
    const child = store.addNestedElement({ rootId: cell.id, steps: [] }, {
      type: 'text',
      localDropPoint: { x: 10, y: 5 },
    })!
    store.emit()
    await frame()
    await doubleClickCell(root, cell.id, 100, 100)
    return { root, store, cell, child }
  }

  it('双击区块就地进入，子元素在作用域舞台展示且出现编辑栏', async () => {
    const { root, child } = await openCellWithChild()
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
    const bar = root.querySelector<HTMLElement>('.scope-edit-bar')
    expect(bar).not.toBeNull()
    expect(bar!.querySelector('[data-drill-up]')).not.toBeNull()
    expect(bar!.querySelector('[data-drill-exit]')).not.toBeNull()
    const nested = root.querySelector<HTMLElement>(`.scope-stage [data-el-id="${child.id}"]`)
    expect(nested).not.toBeNull()
    expect(parseFloat(nested!.style.left)).toBeCloseTo(10, 5)
  })

  it('单击区块只选中，不进入容器', async () => {
    const { root, store } = await mountDesigner()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 60, height: 30 })
    store.emit()
    await frame()
    const node = root.querySelector<HTMLElement>(`[data-el-id="${cell.id}"]`)!
    node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 50, clientY: 50 }))
    await frame()
    await frame()
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
    expect(root.querySelector('.scope-stage')).toBeNull()
    expect(store.selectedIds.has(cell.id)).toBe(true)
  })

  it('进入后单击子元素在舞台高亮，根祖先保留 selectedIds', async () => {
    const { root, store, cell, child } = await openCellWithChild()
    expect([...store.selectedIds]).toEqual([cell.id])
    // 进入作用域不预选任何直接子节点
    expect(store.nestedSelection).toBeNull()
    // 在当前层单击子元素
    const nested = root.querySelector<HTMLElement>(`.scope-stage [data-el-id="${child.id}"]`)!
    nested.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 50, clientY: 50 }))
    await frame()
    await frame()
    expect(store.nestedSelection).not.toBeNull()
    expect(store.selectedIds.has(cell.id)).toBe(true)
    const painted = root.querySelector<HTMLElement>(`.scope-stage [data-el-id="${child.id}"]`)!
    expect(painted.classList.contains('is-selected')).toBe(true)
  })

  it('点击编辑栏退出按钮结束就地编辑', async () => {
    const { root, store } = await openCellWithChild()
    root.querySelector<HTMLElement>('[data-drill-exit]')!.click()
    await frame()
    await frame()
    expect(root.querySelector('.scope-stage')).toBeNull()
    expect(store.nestedSelection).toBeNull()
  })

  it('空区块进入后属性台只显示当前层布局设置，不渲染作用域概览', async () => {
    const { root, store } = await mountDesigner()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 60, height: 30 })
    store.emit()
    await frame()
    await doubleClickCell(root, cell.id, 50, 50)
    expect(root.querySelector('.scope-edit-bar')).not.toBeNull()
    expect(root.querySelector('.container-child-row')).toBeNull()
    const panelText = root.querySelector('.property-panel')?.textContent ?? ''
    expect(panelText).toContain('区块设置')
    expect(panelText).not.toContain('作用域概览')
    expect(panelText).not.toContain('当前作用域没有直接子节点')
    expect(root.querySelector('[data-scope-overview]')).toBeNull()
  })

  it('主画布落点直接加入区块：非法子级拒绝，合法子级按落点摆放', async () => {
    const { root, store } = await mountDesigner()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
    const child = store.addNestedElement({ rootId: cell.id, steps: [] }, {
      type: 'text',
      localDropPoint: { x: 10, y: 5 },
    })!
    store.emit()
    await frame()
    const node = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${child.id}"]`)!
    const pxPerMm = mmToPx(1) * (store.scale / 100)
    Object.defineProperty(node, 'getBoundingClientRect', {
      configurable: true,
      value: () => rectOf(pxPerMm * 100, pxPerMm * 50),
    })
    // 非法子级（表格不能进区块）：不加入
    node.dispatchEvent(dropEvent({ elementType: 'table', clientX: pxPerMm * 12, clientY: pxPerMm * 8 }))
    expect(cellChildren(store, cell.id)).toHaveLength(1)
    // 合法：按落点（12,8）叠加命中子元素偏移（10,5）加入
    node.dispatchEvent(dropEvent({ elementType: 'text', clientX: 12 * pxPerMm, clientY: 8 * pxPerMm }))
    const children = cellChildren(store, cell.id)
    expect(children).toHaveLength(2)
    expect(children[1]!.id).not.toBe(child.id)
    expect(children[1]!.options.left).toBeCloseTo(22, 5)
    expect(children[1]!.options.top).toBeCloseTo(13, 5)
  })

  it('主画布直接拖到区块上加入子元素（就地编辑口径）', async () => {
    const { root, store } = await mountDesigner()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
    store.emit()
    await frame()
    const cellNode = root.querySelector<HTMLElement>(`[data-el-id="${cell.id}"]`)!
    cellNode.dispatchEvent(dropEvent({ elementType: 'text', clientX: 20, clientY: 20 }))
    expect(cellChildren(store, cell.id)).toHaveLength(1)
  })

  it('就地编辑中拖动子元素按舞台缩放换算 mm 并写回区块', async () => {
    const { root, store, cell, child } = await openCellWithChild()
    const nested = root.querySelector<HTMLElement>(`.scope-stage [data-el-id="${child.id}"]`)!
    const key = elementPathKey({ rootId: cell.id, steps: [{ relation: 'children', id: child.id }] })
    expect(nested.dataset.elementPathKey).toBe(key)
    nested.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }))
    // 舞台按 store.scopeFitScale 显示，拖动增量必须按该倍率换算
    const delta = 5 * mmToPx(1) * store.scopeFitScale
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 50 + delta, clientY: 50 + delta }))
    expect(store.nestedLiveOptions(key)!.left).toBeCloseTo(15, 5)
    expect(store.nestedLiveOptions(key)!.top).toBeCloseTo(10, 5)
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 50 + delta, clientY: 50 + delta }))
    await frame()
    const childOptions = cellChildren(store, cell.id)[0]!.options
    expect(childOptions.left).toBeCloseTo(15, 5)
    expect(childOptions.top).toBeCloseTo(10, 5)
  })

  it('就地选中子元素可通过属性台修改尺寸', async () => {
    const { root, store, cell, child } = await openCellWithChild()
    const path: ElementPath = { rootId: cell.id, steps: [{ relation: 'children', id: child.id }] }
    store.setNestedSelection(path)
    store.emit()
    await frame()
    const field = root.querySelector<HTMLElement>('[data-prop-key="ps-width"]')
    expect(field).not.toBeNull()
    const input = field!.querySelector<HTMLInputElement>('input')!
    input.value = '30'
    input.dispatchEvent(new Event('change'))
    await frame()
    expect(store.resolvePath(path)!.element.options.width).toBeCloseTo(30, 5)
  })

  it('就地选中子元素可拖拽手柄调整大小', async () => {
    const { root, store, cell, child } = await openCellWithChild()
    const path: ElementPath = { rootId: cell.id, steps: [{ relation: 'children', id: child.id }] }
    store.setNestedSelection(path)
    store.emit()
    await frame()
    await frame()
    const nested = root.querySelector<HTMLElement>(`.scope-stage [data-el-id="${child.id}"]`)!
    const handle = nested.querySelector<HTMLElement>('.scope-child-handle.handle-se')
    expect(handle).not.toBeNull()
    const width0 = child.options.width!
    const height0 = child.options.height!
    const pxPerMm = mmToPx(1) * store.scopeFitScale
    handle!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }))
    const dx = 10 * pxPerMm
    const dy = 5 * pxPerMm
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 10 + dx, clientY: 10 + dy }))
    const key = elementPathKey(path)
    expect(store.nestedLiveOptions(key)!.width).toBeCloseTo(width0 + 10, 5)
    expect(store.nestedLiveOptions(key)!.height).toBeCloseTo(height0 + 5, 5)
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 10 + dx, clientY: 10 + dy }))
    await frame()
    expect(store.resolvePath(path)!.element.options.width).toBeCloseTo(width0 + 10, 5)
    expect(store.resolvePath(path)!.element.options.height).toBeCloseTo(height0 + 5, 5)
  })
})

async function openLayersTab(root: ShadowRoot) {
  const tabs = Array.from(root.querySelectorAll<HTMLElement>('.left-panel .pd-tab'))
  tabs[2]!.click()
  await frame()
}

async function doubleTapLayer(root: ShadowRoot, id: string) {
  for (let i = 0; i < 2; i++) {
    const node = root.querySelector<HTMLElement>(`[data-layer-id="${id}"]`)!
    expect(node).not.toBeNull()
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
  const table = store.addElement('table' as ElementType, {
    left: 10, top: 10, width: 100, height: 22, tableColWidths: colWidths, tableRows: rows,
  } as never)
  store.emit()
  return table
}

describe('图层双击入口', () => {
  it('单击图层只选中元素，不打开子布局浮层', async () => {
    const { root, store } = await mountDesigner()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
    store.emit()
    await frame()
    await openLayersTab(root)
    const node = root.querySelector<HTMLElement>(`[data-layer-id="${div.id}"]`)!
    node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 300, clientY: 200 }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 300, clientY: 200 }))
    await frame()
    expect(store.selectedIds.has(div.id)).toBe(true)
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
  })

  it('双击 div / cell 图层就地进入容器', async () => {
    const { root, store } = await mountDesigner()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
    store.emit()
    await frame()
    await openLayersTab(root)
    await doubleTapLayer(root, div.id)
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
    expect(root.querySelector('.scope-stage')).not.toBeNull()
    const internals = root.host as unknown as { drillPath: ElementPath | null }
    expect(internals.drillPath?.rootId).toBe(div.id)
  })

  it('双击锁定图层只选中不打开浮层', async () => {
    const { root, store } = await mountDesigner()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
    div.options.locked = true
    store.emit()
    await frame()
    await openLayersTab(root)
    await doubleTapLayer(root, div.id)
    expect(store.selectedIds.has(div.id)).toBe(true)
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
    expect(root.querySelector('.scope-stage')).toBeNull()
  })

  it('锁定表格双击不打开单元格选择面板', async () => {
    const { root, store } = await mountDesigner()
    const table = addTable(store)
    table.options.locked = true
    store.emit()
    await frame()
    await openLayersTab(root)
    await doubleTapLayer(root, table.id)
    expect(store.selectedIds.has(table.id)).toBe(true)
    expect(root.querySelector('.cell-picker-overlay')).toBeNull()
  })
})
