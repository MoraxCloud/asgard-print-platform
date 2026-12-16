// @vitest-environment happy-dom
// 区块小画布浮层：点击区块打开/手动关闭、仅画布内落点加入区块、主画布直接拖入区块被拦截、画布内拖动按缩放换算。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import { mmToPx } from '@worm-print-platform/core/designer'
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

beforeEach(stubStorage)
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

  it('双击区块打开悬浮小画布，展示子元素与关闭按钮', async () => {
    const { root, child } = await openCellWithChild()
    const overlay = root.querySelector<HTMLElement>('.cell-canvas-overlay')
    expect(overlay).not.toBeNull()
    const surface = overlay!.querySelector<HTMLElement>('[data-cell-canvas-surface]')!
    expect(surface).not.toBeNull()
    expect(Number(surface.dataset.cellCanvasScale)).toBeGreaterThan(0)
    const nested = surface.querySelector<HTMLElement>(`[data-el-id="${child.id}"]`)
    expect(nested).not.toBeNull()
    expect(parseFloat(nested!.style.left)).toBeCloseTo(10, 5)
    expect(overlay!.querySelector('.cell-canvas-dialog .pd-close')).not.toBeNull()
  })

  it('单击区块不打开小画布', async () => {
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
  })

  it('打开后选中项只在浮层内体现，主画布不显示选中态', async () => {
    const { root, store, child } = await openCellWithChild()
    expect([...store.selectedIds]).toEqual([])
    expect(store.nestedSelection).toBeNull()
    // 在浮层中单击子元素
    const surface = root.querySelector<HTMLElement>('[data-cell-canvas-surface]')!
    const nested = surface.querySelector<HTMLElement>(`[data-el-id="${child.id}"]`)!
    nested.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 50, clientY: 50 }))
    await frame()
    await frame()
    expect(store.nestedSelection).not.toBeNull()
    expect(root.querySelector('.canvas-area .print-element.selected')).toBeNull()
    const mini = root.querySelector<HTMLElement>('[data-cell-canvas-surface]')!
      .querySelector<HTMLElement>(`[data-el-id="${child.id}"]`)!
    expect(mini.classList.contains('selected')).toBe(true)
  })

  it('点击关闭按钮手动关闭浮层', async () => {
    const { root } = await openCellWithChild()
    root.querySelector<HTMLElement>('.cell-canvas-dialog .pd-close')!.click()
    await frame()
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
  })

  it('空区块打开显示拖入提示', async () => {
    const { root, store } = await mountDesigner()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 60, height: 30 })
    store.emit()
    await frame()
    await doubleClickCell(root, cell.id, 50, 50)
    const hint = root.querySelector<HTMLElement>('.cell-canvas-hint')
    expect(hint).not.toBeNull()
    expect((hint!.textContent ?? '').trim().length).toBeGreaterThan(0)
  })

  it('小画布内落点加入区块，越界落点被拒绝', async () => {
    const { root, store, cell, child } = await openCellWithChild()
    const surface = root.querySelector<HTMLElement>('[data-cell-canvas-surface]')!
    const scale = Number(surface.dataset.cellCanvasScale)
    const pxPerMm = scale * mmToPx(1)
    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => rectOf(pxPerMm * 100, pxPerMm * 50),
    })
    // 越界：不加入
    surface.dispatchEvent(dropEvent({ elementType: 'text', clientX: pxPerMm * 200, clientY: pxPerMm * 10 }))
    expect(cellChildren(store, cell.id)).toHaveLength(1)
    // 画布内：按落点（12,8）加入
    surface.dispatchEvent(dropEvent({ elementType: 'text', clientX: 12 * pxPerMm, clientY: 8 * pxPerMm }))
    const children = cellChildren(store, cell.id)
    expect(children).toHaveLength(2)
    expect(children[1]!.id).not.toBe(child.id)
    expect(children[1]!.options.left).toBeCloseTo(12, 5)
    expect(children[1]!.options.top).toBeCloseTo(8, 5)
  })

  it('主画布直接拖到区块上不再加入子元素', async () => {
    const { root, store } = await mountDesigner()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
    store.emit()
    await frame()
    const cellNode = root.querySelector<HTMLElement>(`[data-el-id="${cell.id}"]`)!
    cellNode.dispatchEvent(dropEvent({ elementType: 'text', clientX: 20, clientY: 20 }))
    expect(cellChildren(store, cell.id)).toHaveLength(0)
  })

  it('小画布内拖动子元素按小画布缩放换算 mm 并写回区块', async () => {
    const { root, store, cell, child } = await openCellWithChild()
    const surface = root.querySelector<HTMLElement>('[data-cell-canvas-surface]')!
    const scale = Number(surface.dataset.cellCanvasScale)
    const nested = surface.querySelector<HTMLElement>(`[data-el-id="${child.id}"]`)!
    const key = elementPathKey({ rootId: cell.id, steps: [{ relation: 'children', id: child.id }] })
    expect(nested.dataset.elementPathKey).toBe(key)
    nested.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }))
    const delta = 5 * scale * mmToPx(1)
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 50 + delta, clientY: 50 + delta }))
    expect(store.nestedLiveOptions(key)!.left).toBeCloseTo(15, 5)
    expect(store.nestedLiveOptions(key)!.top).toBeCloseTo(10, 5)
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 50 + delta, clientY: 50 + delta }))
    await frame()
    const childOptions = cellChildren(store, cell.id)[0]!.options
    expect(childOptions.left).toBeCloseTo(15, 5)
    expect(childOptions.top).toBeCloseTo(10, 5)
  })

  it('小画布选中子元素可通过属性台修改尺寸', async () => {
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

  it('小画布内选中子元素可拖拽手柄调整大小', async () => {
    const { root, store, cell, child } = await openCellWithChild()
    const path: ElementPath = { rootId: cell.id, steps: [{ relation: 'children', id: child.id }] }
    store.setNestedSelection(path)
    store.emit()
    await frame()
    await frame()
    const surface = root.querySelector<HTMLElement>('[data-cell-canvas-surface]')!
    const nested = surface.querySelector<HTMLElement>(`[data-el-id="${child.id}"]`)!
    const handle = nested.querySelector<HTMLElement>('.handle-se')
    expect(handle).not.toBeNull()
    const width0 = child.options.width!
    const height0 = child.options.height!
    const scale = Number(surface.dataset.cellCanvasScale)
    const pxPerMm = scale * mmToPx(1)
    handle!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }))
    const dx = 10 * pxPerMm
    const dy = 5 * pxPerMm
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 10 + dx, clientY: 10 + dy }))
    const key = elementPathKey(path)
    expect(store.nestedLiveOptions(key)!.width).toBeCloseTo(width0 + 10, 5)
    expect(store.nestedLiveOptions(key)!.height).toBeCloseTo(height0 + 5, 5)
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 10 + dx, clientY: 10 + dy }))
    await frame()
    expect(store.resolvePath(path)!.element.options.width).toBeCloseTo(width0 + 10, 5)
    expect(store.resolvePath(path)!.element.options.height).toBeCloseTo(height0 + 5, 5)
  })
})
