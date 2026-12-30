// @vitest-environment happy-dom
// 设计器嵌套表格：真实渲染、路径选择/单元格选区、双击写回、循环单表格预览与列宽保持。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType, RuntimeElement, TableRow } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { PrintDesignerElement, definePrintDesigner } from '../../print-designer'

const ctxTarget: Record<string, unknown> = { measureText: (t: unknown) => ({ width: String(t).length * 8 }) }
const noopCtx: Record<string, unknown> = new Proxy(ctxTarget, {
  get: (target, prop) => (prop in target ? target[prop as string] : () => noopCtx),
  set: () => true,
})
;(HTMLCanvasElement.prototype as unknown as { getContext: (t: string) => unknown }).getContext = () => noopCtx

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
  return { root: el.shadowRoot!, store, el }
}

function nestedTableOptions(overrides: Record<string, unknown> = {}) {
  return {
    title: '嵌套表格',
    left: 0, top: 0, width: 70, height: 26,
    tableColWidths: [40, 30],
    tableDefaultFontSize: 10,
    tableDefaultBorders: { top: { borderWidth: '0.5pt', borderStyle: 'solid', borderColor: '#333' } },
    tableRows: [
      { id: 'h', type: 'header', height: 6, cells: [
        { id: 'h0', formatter: '表头A', fontSize: 11, color: '#112233' },
        { id: 'h1', formatter: '表头B' },
      ] },
      { id: 'd', type: 'data', height: 6, cells: [
        { id: 'd0', formatter: '{item.name}', rowspan: 1, colspan: 1, children: [{
          id: 'cell-text', type: 'text', printElementType: { type: 'text', title: '文本' },
          options: { left: 0, top: 0, width: 20, height: 5, formatter: '格内文本' },
        }] },
        { id: 'd1', formatter: '{item.qty}' },
      ] },
      { id: 's', type: 'subtotal', height: 6, cells: [
        { id: 's0', formatter: '小计', colspan: 2 },
      ] },
      { id: 'f', type: 'footer', height: 4, cells: [
        { id: 'f0', formatter: '表脚' },
        { id: 'f1', formatter: '说明' },
      ] },
      { id: 'sum', type: 'summary', height: 4, cells: [
        { id: 'sum0', formatter: '汇总' },
        { id: 'sum1', formatter: '{total}' },
      ] },
    ] as TableRow[],
    ...overrides,
  }
}

function templateWithDivTable(divOverrides: Record<string, unknown> = {}) {
  return {
    paperSize: 'A4', orientation: 'portrait', unit: 'mm',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    elements: [{
      id: 'outer-div', type: 'div', printElementType: { type: 'div', title: '布局容器' },
      options: {
        left: 10, top: 10, width: 160, height: 60,
        children: [{
          id: 'nested-table', type: 'table', printElementType: { type: 'table', title: '表格' },
          options: nestedTableOptions(),
        }],
        ...divOverrides,
      },
    }],
  } as never
}

async function loadAndPaint(store: DesignerStore, template: unknown) {
  store.loadTemplate(template as never)
  store.emit()
  await frame()
  await frame()
}

function click(node: HTMLElement, x = 20, y = 20, timeStamp = 1000) {
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })
  Object.defineProperty(down, 'timeStamp', { value: timeStamp })
  node.dispatchEvent(down)
  window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: x, clientY: y }))
}

async function dblClick(root: ShadowRoot, sel: string) {
  for (let i = 0; i < 2; i++) {
    await frame()
    const node = root.querySelector<HTMLElement>(sel)
    if (!node) throw new Error(`节点不存在: ${sel}`)
    click(node, 20, 20, 1000 + i * 50)
  }
  await frame()
  await frame()
}

function dropEvent(type: string) {
  const ev = new Event('drop', { bubbles: true, cancelable: true })
  Object.defineProperties(ev, {
    dataTransfer: {
      value: {
        types: ['elementtype'],
        getData: (key: string) => (key === 'elementType' ? type : ''),
        dropEffect: 'none',
      },
    },
    clientX: { value: 20 },
    clientY: { value: 20 },
    ctrlKey: { value: false },
    metaKey: { value: false },
  })
  return ev
}

beforeEach(() => {
  stubStorage()
  Object.defineProperty(window, 'alert', { configurable: true, value: () => {} })
})
afterEach(() => document.body.replaceChildren())

describe('嵌套表格画布真实渲染', () => {
  it('容器内 table 渲染完整矩阵、列宽、行类型、合并与单元格样式', async () => {
    const { root, store } = await mountDesigner()
    await loadAndPaint(store, templateWithDivTable())
    const divNode = root.querySelector<HTMLElement>('[data-el-id="outer-div"]')!
    const tableEl = divNode.querySelector<HTMLElement>('[data-el-id="nested-table"]')
    expect(tableEl).not.toBeNull()
    expect(tableEl!.dataset.elementPathKey).toBe('outer-div/children:nested-table')
    const table = tableEl!.querySelector('table')!
    expect(table).not.toBeNull()
    const cols = table.querySelectorAll('colgroup col')
    expect([...cols].map(c => (c as HTMLElement).style.width)).toEqual(['40mm', '30mm'])
    const rows = table.querySelectorAll('tbody tr')
    expect(rows).toHaveLength(5)
    expect(table.textContent).toContain('表头A')
    expect(table.textContent).toContain('小计')
    expect(table.textContent).toContain('表脚')
    expect(table.textContent).toContain('汇总')
    const subtotalCell = rows[2]!.querySelector('td')!
    expect(subtotalCell.getAttribute('colspan')).toBe('2')
    const headerCell = rows[0]!.querySelector('td')!
    expect(headerCell.style.fontSize).toBe('11pt')
    expect((headerCell.getAttribute('style') ?? '').replace(/\s/g, '')).toContain('color:#112233')
    expect(tableEl!.style.width).toBe('70mm')
  })

  it('列宽之和决定嵌套表格宽度，容器缩放不改变表格列宽', async () => {
    const { root, store } = await mountDesigner()
    await loadAndPaint(store, templateWithDivTable({ width: 300, direction: 'column' }))
    const tableEl = root.querySelector<HTMLElement>('[data-el-id="nested-table"]')!
    expect(tableEl.style.width).toBe('70mm')
    const cols = tableEl.querySelectorAll('colgroup col')
    expect([...cols].map(c => (c as HTMLElement).style.width)).toEqual(['40mm', '30mm'])
  })
})

describe('嵌套表格拖入拒绝提示', () => {
  it('素材台表格拖入布局容器写入 children，拒绝时给可读 i18n 原因而非静默丢弃', async () => {
    const { root, store } = await mountDesigner()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 160, height: 60 })
    const block = store.addElement('cell' as ElementType, { left: 10, top: 80, width: 80, height: 20 })
    store.emit()
    await frame()
    await frame()
    const topCount = store.elements.length
    root.querySelector<HTMLElement>(`[data-el-id="${block.id}"]`)!.dispatchEvent(dropEvent('table'))
    await frame()
    await frame()
    expect(store.elements.length).toBe(topCount)
    expect(store.elements.filter(e => e.printElementType.type === 'table')).toHaveLength(0)
    expect(root.querySelector('.status-scope-notice')?.textContent).toContain('叶子元素')

    root.querySelector<HTMLElement>(`[data-el-id="${div.id}"]`)!.dispatchEvent(dropEvent('table'))
    await frame()
    await frame()
    expect(store.elements.length).toBe(topCount)
    const children = (store.resolvePath({ rootId: div.id, steps: [] })!.element.options as unknown as { children?: RuntimeElement[] }).children ?? []
    expect(children).toHaveLength(1)
    expect(children[0]!.printElementType.type).toBe('table')

    const headerDiv = store.addElement('div' as ElementType, { left: 0, top: 0, width: 100, height: 10 }, { x: 20, y: 2 })
    expect(headerDiv.zone).toBe('header')
    store.emit()
    await frame()
    await frame()
    root.querySelector<HTMLElement>(`[data-el-id="${headerDiv.id}"]`)!.dispatchEvent(dropEvent('table'))
    await frame()
    await frame()
    expect(root.querySelector('.status-scope-notice')?.textContent).toContain('页眉/页脚')
    expect((headerDiv.options as unknown as { children?: unknown[] }).children ?? []).toHaveLength(0)
  })
})

describe('嵌套表格选择与单元格交互', () => {
  it('点击嵌套表格单元格设置嵌套路径与 tableSelection，不触发外层容器拖拽/高亮整表', async () => {
    const { root, store } = await mountDesigner()
    await loadAndPaint(store, templateWithDivTable())
    const td = root.querySelector<HTMLElement>('[data-element-path-key="outer-div/children:nested-table/cell:1:0"]')!
    expect(td).not.toBeNull()
    click(td)
    await frame()
    await frame()
    expect(elementPathKey(store.nestedSelection!)).toBe('outer-div/children:nested-table/cell:1:0')
    expect(store.tableSelection).toEqual({ elementId: 'nested-table', r1: 1, c1: 0, r2: 1, c2: 0 })
    expect(store.selectedTableCell).toEqual({ tableId: 'nested-table', row: 1, column: 0 })
    expect(store.draggingIds.size).toBe(0)
    const divNode = root.querySelector<HTMLElement>('[data-el-id="outer-div"]')!
    expect(divNode.classList.contains('selected')).toBe(false)
    const tableNode = root.querySelector<HTMLElement>('[data-el-id="nested-table"]')!
    expect(tableNode.querySelector('.row-badges')).toBeNull()
    expect(tableNode.querySelector('.col-resize-layer')).toBeNull()
    const paintedTd = root.querySelector<HTMLElement>('[data-element-path-key="outer-div/children:nested-table/cell:1:0"]')!
    expect(paintedTd.classList.contains('cell-selected')).toBe(true)
  })

  it('双击嵌套表格单元格打开表达式编辑器，写回嵌套路径并记录历史', async () => {
    const { root, store } = await mountDesigner()
    await loadAndPaint(store, templateWithDivTable())
    const historyBefore = (store as unknown as { undoStack: unknown[] }).undoStack.length
    await dblClick(root, '[data-element-path-key="outer-div/children:nested-table/cell:1:1"]')
    const overlay = root.querySelector<HTMLElement>('.pd-dialog-overlay')
    expect(overlay).not.toBeNull()
    const textarea = root.querySelector<HTMLTextAreaElement>('.ee-textarea')!
    expect(textarea.value).toBe('{item.qty}')
    textarea.value = '{item.amount}'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    const apply = Array.from(root.querySelectorAll<HTMLElement>('.pd-dialog-footer .pd-button'))
      .find(b => b.textContent === '确定')!
    apply.click()
    await frame()
    await frame()
    const path: ElementPath = { rootId: 'outer-div', steps: [{ relation: 'children', id: 'nested-table' }] }
    const nested = store.resolvePath(path)!.element
    expect((nested.options.tableRows![1]!.cells[1] as { formatter?: string }).formatter).toBe('{item.amount}')
    expect(store.getTemplateJson()).toContain('{item.amount}')
    expect((store as unknown as { undoStack: unknown[] }).undoStack.length).toBeGreaterThan(historyBefore)
    store.undo()
    expect((store.resolvePath(path)!.element.options.tableRows![1]!.cells[1] as { formatter?: string }).formatter).toBe('{item.qty}')
  })

  it('图层树展示嵌套表格及其非空单元格，点击按 ElementPath 选中', async () => {
    const { root, store } = await mountDesigner()
    await loadAndPaint(store, templateWithDivTable())
    const tabs = Array.from(root.querySelectorAll<HTMLElement>('.left-panel .pd-tab'))
    tabs[2]!.click()
    await frame()
    root.querySelector<HTMLElement>('[data-layer-id="outer-div"] [data-layer-expand]')!.click()
    await frame()
    const childRows = Array.from(root.querySelectorAll<HTMLElement>('.layer-child'))
    const tableLayer = childRows.find(row => row.querySelector('.layer-name')?.textContent === '嵌套表格')
    expect(tableLayer).not.toBeNull()
    expect(tableLayer!.hasAttribute('data-layer-current')).toBe(false)
    tableLayer!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
    tableLayer!.click()
    await frame()
    await frame()
    expect(elementPathKey(store.nestedSelection!)).toBe('outer-div/children:nested-table')
    const fresh = Array.from(root.querySelectorAll<HTMLElement>('.layer-child'))
      .find(row => row.querySelector('.layer-name')?.textContent === '嵌套表格')!
    fresh.querySelector<HTMLElement>('[data-layer-expand]')!.click()
    await frame()
    expect(root.querySelectorAll('[data-layer-type="table-cell"]').length).toBeGreaterThan(0)
  })
})

describe('容器循环预览下的嵌套表格单实例', () => {
  it('dataSource 多项循环时只渲染当前预览组的一张表格，切换预览项后换组', async () => {
    const { root, store, el } = await mountDesigner()
    await loadAndPaint(store, templateWithDivTable({
      dataSource: '{groups}',
      paginationMode: 'dynamic',
      children: [{
        id: 'nested-table', type: 'table', printElementType: { type: 'table', title: '表格' },
        options: nestedTableOptions({
          dataSource: '{lines}',
          tableRows: [
            { id: 'h', type: 'header', height: 6, cells: [{ id: 'h0', formatter: '名称' }, { id: 'h1', formatter: '数量' }] },
            { id: 'd', type: 'data', height: 6, cells: [{ id: 'd0', formatter: '{title}' }, { id: 'd1', formatter: '{code}' }] },
          ] as TableRow[],
        }),
      }],
    }))
    store.fields = []
    el.designData = [{
      groups: [
        { title: '第一组', code: 'A1', lines: [{ name: 'A1', qty: '1' }] },
        { title: '第二组', code: 'B1', lines: [{ name: 'B1', qty: '2' }] },
      ],
    }]
    store.emit()
    await frame()
    await frame()
    let tables = root.querySelectorAll('[data-el-id="nested-table"] table')
    expect(tables.length).toBe(1)
    expect(tables[0]!.textContent).toContain('A1')
    expect(tables[0]!.textContent).not.toContain('B1')
    for (const node of root.querySelectorAll<HTMLElement>('[data-el-id="nested-table"]')) {
      expect(node.style.width).toBe('70mm')
    }

    const designer = el as unknown as {
      state: { containerPreviewIndex?: Map<string, number> }
      repaint(): void
    }
    designer.state.containerPreviewIndex = new Map([['outer-div', 1]])
    designer.repaint()
    await frame()
    await frame()
    tables = root.querySelectorAll('[data-el-id="nested-table"] table')
    expect(tables.length).toBe(1)
    expect(tables[0]!.textContent).toContain('B1')
    expect(tables[0]!.textContent).not.toContain('A1')
  })
})
