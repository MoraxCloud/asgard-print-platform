// @vitest-environment happy-dom
// 画布嵌套渲染与命中选择：路径 dataset、嵌套子树递归、mousedown 写入 nestedSelection、表格单元格子树。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { elementPathKey } from '@worm-print-platform/core'
import { mmToPx } from '@worm-print-platform/core/designer'
import type { ElementType, RuntimeElement, TableRow } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { render, h } from '../../core/h'
import { PrintDesignerElement, definePrintDesigner } from '../../print-designer'
import { renderTable } from '../table'

/** happy-dom 该版本未实现 Storage：面板折叠态读写需要 localStorage */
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

/** repaint 走 requestAnimationFrame，断言前先等一帧 */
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
  return { root: el.shadowRoot!, store }
}

async function openLayersTab(root: ShadowRoot) {
  const tabs = Array.from(root.querySelectorAll<HTMLElement>('.left-panel .pd-tab'))
  tabs[2]!.click()
  await frame()
}

// l1(区块) > l2(区块) > t1(文本)：两层区块嵌套。
// 经 addElement 构造以保证运行时 printElementType 完整，再把子元素从顶层池挪进容器。
function buildNested(store: DesignerStore) {
  const l1 = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
  const l2 = store.addElement('cell' as ElementType, { left: 12, top: 12, width: 90, height: 40 })
  const t1 = store.addElement('text', { left: 0, top: 0, width: 40, height: 8, formatter: 'x' })
  ;(l1.options as unknown as Record<string, unknown>).children = [l2]
  ;(l2.options as unknown as Record<string, unknown>).children = [t1]
  store.templateData = { ...store.templateData, elements: [l1] }
  return { l1, l2, t1 }
}

beforeEach(stubStorage)
afterEach(() => document.body.replaceChildren())

describe('画布嵌套渲染', () => {
  it('嵌套容器递归渲染并带显示路径与元素 id', async () => {
    const { root, store } = await mountDesigner()
    const { l2, t1 } = buildNested(store)
    store.emit()
    await frame()
    const nested = root.querySelector<HTMLElement>(`[data-element-path="elements[0].children[${l2.id}].children[${t1.id}]"]`)
    expect(nested).not.toBeNull()
    expect(nested!.getAttribute('data-el-id')).toBe(t1.id)
  })

  /** 就地层级模型：逐层双击进入容器后才能选中其内部子元素 */
  async function drillInto(root: ShadowRoot, id: string) {
    const node = root.querySelector<HTMLElement>(`[data-el-id="${id}"]`)!
    for (let i = 0; i < 2; i++) {
      node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
      window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 5, clientY: 5 }))
    }
    await frame()
    await frame()
  }

  it('逐层下钻后 mousedown 嵌套节点写入 nestedSelection，根祖先仍在 selectedIds', async () => {
    const { root, store } = await mountDesigner()
    const { l1, l2, t1 } = buildNested(store)
    store.selectOne(l1.id)
    store.emit()
    await frame()
    await drillInto(root, l1.id)
    await drillInto(root, l2.id)
    const nested = root.querySelector<HTMLElement>(`[data-el-id="${t1.id}"]`)!
    nested.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
    const last = store.nestedSelection?.steps.at(-1)
    expect(last).toMatchObject({ relation: 'children', id: t1.id })
    expect([...store.selectedIds]).toEqual([l1.id])
  })

  it('表格单元格子元素按 cell 路径渲染进 td', () => {
    const rows: TableRow[] = [{
      id: 'r1', type: 'data', height: 10,
      cells: [{
        id: 'c1', formatter: '{name}',
        children: [{ id: 'n1', type: 'text', options: { left: 1, top: 1, width: 20, height: 5 } }] as never,
      }],
    }]
    // 直接构造最小 store：表格元素走既有 addElement 默认工厂
    const store = new DesignerStore()
    store.addElement('table', {
      left: 10, top: 10, width: 100, height: 10,
      tableColWidths: [100], tableRows: rows,
    } as never)
    const el = store.elements[0]
    const seen: string[] = []
    const host = document.createElement('div')
    render(h('div', {}, [renderTable(
      el, store, () => {}, undefined, undefined,
      { rootId: el.id, steps: [] },
      (child: RuntimeElement, path) => {
        seen.push(elementPathKey(path))
        return h('div', { class: 'nested-marker', dataset: { elId: child.id } })
      },
    )]), host)
    expect(host.querySelectorAll('.nested-marker').length).toBe(1)
    expect(seen).toEqual([`${el.id}/cell:0:0/children:n1`])
  })

  it('表格单元格内的第一级布局容器宽高为 0 时继承单元格内容盒', () => {
    const rows: TableRow[] = [{
      id: 'r1', type: 'data', height: 20,
      cells: [{
        id: 'c1', padding: 1,
        children: [
          { id: 'd1', printElementType: { type: 'div' }, options: { left: 0, top: 0, width: 0, height: 0 } },
          { id: 'd2', printElementType: { type: 'div' }, options: { left: 3, top: 0, width: 40, height: 0 } },
        ],
      }] as never,
    }]
    const store = new DesignerStore()
    store.addElement('table', {
      left: 10, top: 10, width: 100, height: 20,
      tableColWidths: [100], tableRows: rows,
    } as never)
    const el = store.elements[0]
    const slots: Array<{ left: number; top: number; width: number; height: number } | undefined> = []
    const host = document.createElement('div')
    render(h('div', {}, [renderTable(
      el, store, () => {}, undefined, undefined,
      { rootId: el.id, steps: [] },
      (_child: RuntimeElement, _path, slot) => {
        slots.push(slot)
        return h('div', { class: 'nested-marker' })
      },
    )]), host)
    // 列宽 100、行高 20、padding 1：内容盒 98×18，继承宽度时原点落在内容区
    expect(slots[0]).toEqual({ left: 1, top: 1, width: 98, height: 18 })
    // 显式宽度保留作者坐标，只继承为 0 的高度
    expect(slots[1]).toEqual({ left: 3, top: 1, width: 40, height: 18 })
  })

  it('表格单元格内 0 尺寸布局容器的缩放起点继承单元格内容盒', () => {
    const store = new DesignerStore()
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, width: 100, height: 20,
      tableColWidths: [100],
      tableRows: [{ id: 'r0', type: 'data', height: 20, cells: [{ id: 'c0', padding: 1 }] }],
    } as never)
    const div = store.addElement('div' as ElementType, { left: 0, top: 0, width: 0, height: 0 })
    const rows = (table.options as { tableRows?: TableRow[] }).tableRows!
    ;(rows[0]!.cells[0] as { children?: RuntimeElement[] }).children = [div]
    const box = store.resolveNestedDisplayBox({
      rootId: table.id,
      steps: [{ relation: 'cell', row: 0, column: 0 }, { relation: 'children', id: div.id }],
    })
    expect(box).toEqual({ left: 1, top: 1, width: 98, height: 18 })
  })

  it('图层面板点击带布局容器的单元格：只高亮单元格，不展示父表格与子容器选中态', async () => {
    const { root, store } = await mountDesigner()
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, width: 100, height: 20,
      tableColWidths: [50, 50],
      tableRows: [{
        id: 'r0', type: 'data', height: 20,
        cells: [
          { id: 'c0', formatter: '甲' },
          { id: 'c1', formatter: '乙', children: [] },
        ],
      }],
    } as never)
    const div = store.addElement('div' as ElementType, { left: 1, top: 1, width: 40, height: 12 })
    const rows = (table.options as { tableRows?: TableRow[] }).tableRows!
    ;(rows[0]!.cells[1] as { children?: RuntimeElement[] }).children = [div]
    store.templateData = { ...store.templateData, elements: [table] }
    store.emit()
    await frame()
    await openLayersTab(root)
    root.querySelector<HTMLElement>(`[data-layer-id="${table.id}"] [data-layer-expand]`)!.click()
    await frame()
    const cellNode = root.querySelector<HTMLElement>('[data-layer-type="table-cell"]')!
    cellNode.click()
    await frame()
    await frame()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey({
      rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 1 }],
    }))
    expect(store.tableSelection).toEqual({ elementId: table.id, r1: 0, c1: 1, r2: 0, c2: 1 })

    const tableNode = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${table.id}"]`)!
    expect(tableNode.classList.contains('selected')).toBe(false)
    expect(tableNode.querySelector('.row-badges')).toBeNull()
    expect(tableNode.querySelector('.col-resize-layer')).toBeNull()
    const tds = tableNode.querySelectorAll('td')
    expect(tds[0]!.classList.contains('cell-selected')).toBe(false)
    expect(tds[1]!.classList.contains('cell-selected')).toBe(true)
    const divNode = tableNode.querySelector<HTMLElement>(`[data-el-id="${div.id}"]`)!
    expect(divNode).not.toBeNull()
    expect(divNode.classList.contains('selected')).toBe(false)

    expect(root.querySelector<HTMLElement>(`[data-layer-id="${table.id}"]`)!.classList.contains('active')).toBe(false)
    expect(root.querySelector<HTMLElement>('[data-layer-type="table-cell"]')!.classList.contains('active')).toBe(true)
  })

  it('图层面板点击单元格内的子元素：只高亮该元素，不展示父表格选中态', async () => {
    const { root, store } = await mountDesigner()
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, width: 100, height: 20,
      tableColWidths: [50, 50],
      tableRows: [{
        id: 'r0', type: 'data', height: 20,
        cells: [
          { id: 'c0', formatter: '甲' },
          { id: 'c1', formatter: '乙', children: [] },
        ],
      }],
    } as never)
    const div = store.addElement('div' as ElementType, { left: 1, top: 1, width: 40, height: 12 })
    const rows = (table.options as { tableRows?: TableRow[] }).tableRows!
    ;(rows[0]!.cells[1] as { children?: RuntimeElement[] }).children = [div]
    store.templateData = { ...store.templateData, elements: [table] }
    store.emit()
    await frame()
    await openLayersTab(root)
    root.querySelector<HTMLElement>(`[data-layer-id="${table.id}"] [data-layer-expand]`)!.click()
    await frame()
    const cellRow = root.querySelector<HTMLElement>('[data-layer-type="table-cell"]')!
    cellRow.querySelector<HTMLElement>('[data-layer-expand]')!.click()
    await frame()
    // repaint 会整体替换面板 DOM，必须重新查询
    const divRow = root.querySelector<HTMLElement>('[data-layer-type="table-cell"]')!.nextElementSibling as HTMLElement
    expect(divRow.classList.contains('layer-item')).toBe(true)
    divRow.click()
    await frame()
    await frame()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey({
      rootId: table.id,
      steps: [
        { relation: 'cell', row: 0, column: 1 },
        { relation: 'children', id: div.id },
      ],
    }))

    const tableNode = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${table.id}"]`)!
    expect(tableNode.classList.contains('selected')).toBe(false)
    expect(tableNode.querySelector('.row-badges')).toBeNull()
    expect(tableNode.querySelector('.col-resize-layer')).toBeNull()
    const divNode = tableNode.querySelector<HTMLElement>(`[data-el-id="${div.id}"]`)!
    expect(divNode).not.toBeNull()
    expect(divNode.classList.contains('selected')).toBe(true)
  })

  it('区块子元素按自身相对坐标渲染', async () => {
    const { root, store } = await mountDesigner()
    const l1 = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 60, height: 30 })
    const a = store.addElement('text', { left: 0, top: 0, width: 20, height: 5, formatter: 'A' })
    const b = store.addElement('text', { left: 22, top: 0, width: 20, height: 5, formatter: 'B' })
    ;(l1.options as unknown as Record<string, unknown>).children = [a, b]
    store.templateData = { ...store.templateData, elements: [l1] }
    store.emit()
    await frame()
    const ra = root.querySelector<HTMLElement>(`[data-el-id="${a.id}"]`)!
    const rb = root.querySelector<HTMLElement>(`[data-el-id="${b.id}"]`)!
    expect(ra.style.left).toBe('0mm')
    expect(rb.style.left).toBe('22mm')
  })

  it('布局容器子元素按 core 排布算法错行显示，不再重叠在原点', async () => {
    const { root, store } = await mountDesigner()
    const group = store.addElement('div' as ElementType, {
      left: 10, top: 10, width: 0, height: 0,
      direction: 'column', gapY: 0.5, wrap: true,
    })
    const rows: RuntimeElement[] = []
    for (let i = 0; i < 4; i++) {
      const row = store.addElement('div' as ElementType, {
        left: 0, top: 0, width: 0, height: 0,
        direction: 'row', gapX: 0.5, wrap: true,
      })
      const cell = store.addElement('cell' as ElementType, {
        left: 0, top: 0, width: 14.5, height: 5,
        childLayout: 'flow', direction: 'row', gapX: 0.5,
      })
      const item = store.addElement('text', {
        left: 0, top: 0, width: 13, height: 5, formatter: '{name}',
      })
      ;(cell.options as unknown as Record<string, unknown>).children = [item]
      ;(row.options as unknown as Record<string, unknown>).children = [cell]
      rows.push(row)
    }
    ;(group.options as unknown as Record<string, unknown>).children = rows
    store.templateData = { ...store.templateData, elements: [group] }
    store.emit()
    await frame()

    // 4 个子容器各自 top 错开 5.5mm（自然高度 5mm + gapY 0.5mm），不再全为 0
    const tops = rows.map(row => parseFloat(root.querySelector<HTMLElement>(`[data-el-id="${row.id}"]`)!.style.top))
    expect(tops).toEqual([0, 5.5, 11, 16.5])
  })

  it('嵌套子元素可拖动：实时跟手并按路径提交一条历史', async () => {
    const { root, store } = await mountDesigner()
    const { l1, l2, t1 } = buildNested(store)
    store.emit()
    await frame()
    await drillInto(root, l1.id)
    await drillInto(root, l2.id)
    const nested = root.querySelector<HTMLElement>(`[data-el-id="${t1.id}"]`)!
    const key = nested.dataset.elementPathKey!
    nested.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }))
    expect(store.nestedSelection).not.toBeNull()
    const delta = 10 * mmToPx(1)
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 100 + delta, clientY: 100 + delta }))
    const live = store.nestedLiveOptions(key)!
    expect(live.left).toBeCloseTo(10, 5)
    expect(live.top).toBeCloseTo(10, 5)
    expect(parseFloat(nested.style.left)).toBeCloseTo(10, 5)
    expect(parseFloat(nested.style.top)).toBeCloseTo(10, 5)
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 100 + delta, clientY: 100 + delta }))
    await frame()
    const readNestedPos = () => {
      const json = JSON.parse(store.getTemplateJson()) as {
        elements: Array<{ options: { children: Array<{ options: { children: Array<{ options: { left?: number; top?: number } }> } }> } }>
      }
      return json.elements[0]!.options.children[0]!.options.children[0]!.options
    }
    expect(readNestedPos().left).toBeCloseTo(10, 5)
    expect(readNestedPos().top).toBeCloseTo(10, 5)
    store.undo()
    expect(readNestedPos().left).toBe(0)
    expect(readNestedPos().top).toBe(0)
  })
})
