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

  it('双击区块就地进入，子元素在主画布展示且出现下钻导航条', async () => {
    const { root, child } = await openCellWithChild()
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
    const bar = root.querySelector<HTMLElement>('.canvas-drill-bar')
    expect(bar).not.toBeNull()
    expect(bar!.querySelectorAll('.canvas-drill-actions .pd-icon-btn')).toHaveLength(2)
    const nested = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${child.id}"]`)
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
    expect(root.querySelector('.canvas-drill-bar')).toBeNull()
    expect(store.selectedIds.has(cell.id)).toBe(true)
  })

  it('进入后单击子元素在主画布高亮，根祖先保留 selectedIds', async () => {
    const { root, store, cell, child } = await openCellWithChild()
    expect([...store.selectedIds]).toEqual([cell.id])
    expect(store.nestedSelection).not.toBeNull()
    // 在当前层单击子元素
    const nested = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${child.id}"]`)!
    nested.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 50, clientY: 50 }))
    await frame()
    await frame()
    expect(store.nestedSelection).not.toBeNull()
    expect(store.selectedIds.has(cell.id)).toBe(true)
    const painted = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${child.id}"]`)!
    expect(painted.classList.contains('selected')).toBe(true)
  })

  it('点击导航条退出按钮结束就地编辑', async () => {
    const { root, store } = await openCellWithChild()
    const buttons = root.querySelectorAll<HTMLElement>('.canvas-drill-actions .pd-icon-btn')
    buttons[buttons.length - 1]!.click()
    await frame()
    await frame()
    expect(root.querySelector('.canvas-drill-bar')).toBeNull()
    expect(store.nestedSelection).toBeNull()
  })

  it('空区块进入后子元素列表显示空态提示', async () => {
    const { root, store } = await mountDesigner()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 60, height: 30 })
    store.emit()
    await frame()
    await doubleClickCell(root, cell.id, 50, 50)
    expect(root.querySelector('.canvas-drill-bar')).not.toBeNull()
    expect(root.querySelector('.container-child-row')).toBeNull()
    expect(root.querySelector('.property-panel')?.textContent).toContain('暂无子元素')
  })

  it('主画布落点直接加入区块：非法子级拒绝，合法子级按落点摆放', async () => {
    const { root, store, cell, child } = await openCellWithChild()
    const node = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${cell.id}"]`)!
    const pxPerMm = mmToPx(1) * (store.scale / 100)
    Object.defineProperty(node, 'getBoundingClientRect', {
      configurable: true,
      value: () => rectOf(pxPerMm * 100, pxPerMm * 50),
    })
    // 非法子级（表格不能进区块）：不加入
    node.dispatchEvent(dropEvent({ elementType: 'table', clientX: pxPerMm * 12, clientY: pxPerMm * 8 }))
    expect(cellChildren(store, cell.id)).toHaveLength(1)
    // 合法：按落点（12,8）加入
    node.dispatchEvent(dropEvent({ elementType: 'text', clientX: 12 * pxPerMm, clientY: 8 * pxPerMm }))
    const children = cellChildren(store, cell.id)
    expect(children).toHaveLength(2)
    expect(children[1]!.id).not.toBe(child.id)
    expect(children[1]!.options.left).toBeCloseTo(12, 5)
    expect(children[1]!.options.top).toBeCloseTo(8, 5)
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

  it('就地编辑中拖动子元素按画布缩放换算 mm 并写回区块', async () => {
    const { root, store, cell, child } = await openCellWithChild()
    const nested = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${child.id}"]`)!
    const key = elementPathKey({ rootId: cell.id, steps: [{ relation: 'children', id: child.id }] })
    expect(nested.dataset.elementPathKey).toBe(key)
    nested.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }))
    const delta = 5 * mmToPx(1) * (store.scale / 100)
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
    const nested = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${child.id}"]`)!
    const handle = nested.querySelector<HTMLElement>('.handle-se')
    expect(handle).not.toBeNull()
    const width0 = child.options.width!
    const height0 = child.options.height!
    const pxPerMm = mmToPx(1) * (store.scale / 100)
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
    expect(root.querySelector('.canvas-drill-bar')).not.toBeNull()
    expect(store.nestedSelection?.rootId).toBe(div.id)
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
    expect(root.querySelector('.canvas-drill-bar')).toBeNull()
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

describe('表格单元格选择面板与单元格子布局画布', () => {
  it('双击 table 图层打开行列网格选择面板，合并从属格不显示按钮', async () => {
    const { root, store } = await mountDesigner()
    const table = addTable(store)
    await frame()
    await openLayersTab(root)
    await doubleTapLayer(root, table.id)
    const picker = root.querySelector<HTMLElement>('.cell-picker-overlay')!
    expect(picker).not.toBeNull()
    expect(picker.dataset.cellCanvasKind).toBe('picker')
    const buttons = Array.from(picker.querySelectorAll<HTMLElement>('[data-cell-picker-cell]'))
    expect(buttons.map(b => b.dataset.cellPickerCell).sort()).toEqual(['0-0', '1-0', '1-1'])
    expect(picker.querySelector('[data-cell-picker-cell="0-1"]')).toBeNull()
    expect(picker.querySelector<HTMLElement>('[data-cell-picker-cell="0-0"]')!.style.gridColumn).toContain('span 2')
  })

  it('表格无行列时单元格选择面板显示空态提示', async () => {
    const { root, store } = await mountDesigner()
    const table = addTable(store, [], [])
    await frame()
    await openLayersTab(root)
    await doubleTapLayer(root, table.id)
    const picker = root.querySelector<HTMLElement>('.cell-picker-overlay')!
    expect(picker).not.toBeNull()
    const hint = picker.querySelector<HTMLElement>('.cell-picker-empty')
    expect(hint).not.toBeNull()
    expect((hint!.textContent ?? '').trim().length).toBeGreaterThan(0)
  })

  it('选择单元格进入子布局画布并展示单元格 children，面包屑可返回选择面板与关闭', async () => {
    const { root, store } = await mountDesigner()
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
    expect(root.querySelector('.cell-picker-overlay')).toBeNull()
    const overlay = root.querySelector<HTMLElement>('.cell-canvas-overlay')!
    expect(overlay).not.toBeNull()
    expect(overlay.dataset.cellCanvasKind).toBe('cell')
    const surface = overlay.querySelector<HTMLElement>('[data-cell-canvas-surface]')!
    expect(surface.dataset.containerType).toBe('cell')
    expect(surface.dataset.containerLayoutMode).toBe('absolute')
    expect(surface.style.width).toBe('60mm')
    expect(surface.style.height).toBe('12mm')
    expect(surface.querySelector<HTMLElement>(`[data-el-id="${child.id}"]`)).not.toBeNull()

    // 面包屑：表格项可点击回到选择面板，单元格当前项不可点击
    const crumbs = Array.from(overlay.querySelectorAll<HTMLElement>('.cell-canvas-breadcrumbs > *'))
    expect(crumbs.length).toBeGreaterThan(1)
    const back = overlay.querySelector<HTMLElement>('.cell-canvas-crumb-btn')!
    expect(back).not.toBeNull()
    back.click()
    await frame()
    await frame()
    expect(root.querySelector('.cell-picker-overlay')).not.toBeNull()
    expect(root.querySelector('[data-cell-canvas-surface]')).toBeNull()

    // 再进入并关闭
    root.querySelector<HTMLElement>('[data-cell-picker-cell="1-1"]')!.click()
    await frame()
    await frame()
    root.querySelector<HTMLElement>('.cell-canvas-dialog .pd-close')!.click()
    await frame()
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
    expect(root.querySelector('.cell-picker-overlay')).toBeNull()
  })

  it('单元格子布局画布可落点加入子元素', async () => {
    const { root, store } = await mountDesigner()
    const table = addTable(store)
    await frame()
    await openLayersTab(root)
    await doubleTapLayer(root, table.id)
    root.querySelector<HTMLElement>('[data-cell-picker-cell="1-1"]')!.click()
    await frame()
    await frame()
    const surface = root.querySelector<HTMLElement>('[data-cell-canvas-surface]')!
    const scale = Number(surface.dataset.cellCanvasScale)
    const pxPerMm = scale * mmToPx(1)
    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => rectOf(pxPerMm * 60, pxPerMm * 12),
    })
    surface.dispatchEvent(dropEvent({ elementType: 'text', clientX: 6 * pxPerMm, clientY: 3 * pxPerMm }))
    const cell = (table.options.tableRows as TableRow[])[1]!.cells[1]!
    expect(cell.children).toHaveLength(1)
    expect(cell.children![0]!.options.left).toBeCloseTo(6, 5)
    expect(cell.children![0]!.options.top).toBeCloseTo(3, 5)
  })

  it('单元格子布局画布忽略 cell 的流式标记，按绝对坐标布局', async () => {
    const { root, store } = await mountDesigner()
    const table = addTable(store)
    const cell = (table.options.tableRows as TableRow[])[1]!.cells[1]!
    ;(cell as unknown as { childLayout?: string }).childLayout = 'flow'
    store.emit()
    await frame()
    await openLayersTab(root)
    await doubleTapLayer(root, table.id)
    root.querySelector<HTMLElement>('[data-cell-picker-cell="1-1"]')!.click()
    await frame()
    await frame()
    const surface = root.querySelector<HTMLElement>('[data-cell-canvas-surface]')!
    expect(surface.dataset.containerLayoutMode).toBe('absolute')
    expect(surface.classList.contains('is-flow-layout')).toBe(false)
  })

  it('单元格子布局画布内子元素可选中并拖动', async () => {
    const { root, store } = await mountDesigner()
    const table = addTable(store)
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 1, column: 1 }] }
    const child = store.addNestedElement(cellPath, { type: 'text', localDropPoint: { x: 2, y: 2 } })!
    const childPath: ElementPath = { rootId: table.id, steps: [...cellPath.steps, { relation: 'children', id: child.id }] }
    store.emit()
    await frame()
    await openLayersTab(root)
    await doubleTapLayer(root, table.id)
    root.querySelector<HTMLElement>('[data-cell-picker-cell="1-1"]')!.click()
    await frame()
    await frame()
    const surface = root.querySelector<HTMLElement>('[data-cell-canvas-surface]')!
    const node = surface.querySelector<HTMLElement>(`[data-el-id="${child.id}"]`)!
    node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }))
    // 浮层内的钳制作用域是 cellCanvasPath，而不是为空的 drillPath
    expect(store.nestedSelection).not.toBeNull()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey(childPath))
    const key = elementPathKey(childPath)
    const left0 = child.options.left!
    const scale = Number(surface.dataset.cellCanvasScale)
    const delta = 5 * scale * mmToPx(1)
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 50 + delta, clientY: 50 }))
    expect(store.nestedLiveOptions(key)!.left).toBeCloseTo(left0 + 5, 5)
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 50 + delta, clientY: 50 }))
    await frame()
    expect(child.options.left).toBeCloseTo(left0 + 5, 5)
  })

  it('路径失效后浮层自动关闭', async () => {
    const { root, store } = await mountDesigner()
    const table = addTable(store)
    await frame()
    await openLayersTab(root)
    await doubleTapLayer(root, table.id)
    root.querySelector<HTMLElement>('[data-cell-picker-cell="1-1"]')!.click()
    await frame()
    await frame()
    expect(root.querySelector('[data-cell-canvas-surface]')).not.toBeNull()
    // 删除该单元格
    const rows = table.options.tableRows as TableRow[]
    rows[1]!.cells.splice(1, 1)
    store.emit()
    await frame()
    await frame()
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()

    // 重新打开选择面板后删除整张表
    await doubleTapLayer(root, table.id)
    expect(root.querySelector('.cell-picker-overlay')).not.toBeNull()
    store.templateData.elements = (store.elements as RuntimeElement[]).filter(el => el.id !== table.id)
    store.emit()
    await frame()
    await frame()
    expect(root.querySelector('.cell-picker-overlay')).toBeNull()
  })

  it('浮层铺满 canvas-area 且舞台随可用区域自适应缩放，区域变化后重算', async () => {
    const originalRO = globalThis.ResizeObserver
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    const callbacks: Array<() => void> = []
    class FakeRO {
      constructor(private cb: ResizeObserverCallback) {}
      observe() { callbacks.push(() => this.cb([], this as unknown as ResizeObserver)) }
      unobserve() {}
      disconnect() {}
    }
    let areaRect = { left: 20, top: 30, width: 1000, height: 700, right: 1020, bottom: 730, x: 20, y: 30, toJSON: () => ({}) } as DOMRect
    globalThis.ResizeObserver = FakeRO as unknown as typeof ResizeObserver
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.classList?.contains('canvas-area')) return areaRect
      return originalRect.call(this)
    }
    try {
      const { root, store } = await mountDesigner()
      const table = addTable(store)
      await frame()
      await openLayersTab(root)
      await doubleTapLayer(root, table.id)
      root.querySelector<HTMLElement>('[data-cell-picker-cell="1-1"]')!.click()
      await frame()
      await frame()
      let overlay = root.querySelector<HTMLElement>('.cell-canvas-overlay')!
      expect(overlay).not.toBeNull()
      expect(overlay.style.left).toBe('20px')
      expect(overlay.style.top).toBe('30px')
      expect(overlay.style.width).toBe('1000px')
      expect(overlay.style.height).toBe('700px')
      const scale1 = Number(root.querySelector<HTMLElement>('[data-cell-canvas-surface]')!.dataset.cellCanvasScale)
      expect(scale1).toBeGreaterThan(520 / mmToPx(100))
      expect(scale1).toBeLessThanOrEqual(3)

      // 画布区域缩小后触发 ResizeObserver，浮层矩形与倍率重算
      areaRect = { left: 40, top: 50, width: 500, height: 400, right: 540, bottom: 450, x: 40, y: 50, toJSON: () => ({}) } as DOMRect
      for (const cb of [...callbacks]) cb()
      await frame()
      await frame()
      overlay = root.querySelector<HTMLElement>('.cell-canvas-overlay')!
      expect(overlay.style.left).toBe('40px')
      expect(overlay.style.top).toBe('50px')
      expect(overlay.style.width).toBe('500px')
      expect(overlay.style.height).toBe('400px')
      const scale2 = Number(root.querySelector<HTMLElement>('[data-cell-canvas-surface]')!.dataset.cellCanvasScale)
      expect(scale2).toBeLessThan(scale1)
      expect(scale2).toBeGreaterThanOrEqual(0.05)
    } finally {
      globalThis.ResizeObserver = originalRO
      HTMLElement.prototype.getBoundingClientRect = originalRect
    }
  })

  it('浮层打开期间尺寸未变的观察回调不重建浮层，延时点击关闭仍生效', async () => {
    const originalRO = globalThis.ResizeObserver
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    const callbacks: Array<() => void> = []
    class FakeRO {
      constructor(private cb: ResizeObserverCallback) {}
      observe() { callbacks.push(() => this.cb([], this as unknown as ResizeObserver)) }
      unobserve() {}
      disconnect() {}
    }
    const areaRect = { left: 20, top: 30, width: 1000, height: 700, right: 1020, bottom: 730, x: 20, y: 30, toJSON: () => ({}) } as DOMRect
    globalThis.ResizeObserver = FakeRO as unknown as typeof ResizeObserver
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.classList?.contains('canvas-area')) return areaRect
      return originalRect.call(this)
    }
    try {
      const { root, store } = await mountDesigner()
      const table = addTable(store)
      await frame()
      await openLayersTab(root)
      await doubleTapLayer(root, table.id)
      const overlay = root.querySelector<HTMLElement>('.cell-picker-overlay')!
      const close = overlay.querySelector<HTMLElement>('.pd-close')!
      expect(overlay).not.toBeNull()
      // 整树重建后新挂的 RO 会立即通知一次：同尺寸回调不得再触发重绘替换浮层节点，否则按下与抬起之间节点被换掉会吞掉 click
      for (const cb of [...callbacks]) cb()
      await frame()
      expect(root.querySelector('.cell-picker-overlay')).toBe(overlay)
      expect(root.querySelector('.pd-close')).toBe(close)
      close.click()
      await frame()
      expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
    } finally {
      globalThis.ResizeObserver = originalRO
      HTMLElement.prototype.getBoundingClientRect = originalRect
    }
  })
})
