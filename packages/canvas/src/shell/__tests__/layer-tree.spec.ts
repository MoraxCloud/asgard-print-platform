// @vitest-environment happy-dom
// 图层面板按 ElementPath 层级展开嵌套子元素：默认折叠、逐层展开；
// 表格只展开 children 非空的单元格；点选嵌套节点只 setting nestedSelection，不弹下钻浮层。
import { beforeEach, describe, expect, it } from 'vitest'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType, RuntimeElement } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { El } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { layersPane } from '../panels'

function makeState(expanded: string[] = []): ShellState {
  return {
    leftTab: 'layers', leftCollapsed: false, propTab: 'page', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
    expandedLayerPaths: new Set(expanded),
  }
}

function el(id: string, type: ElementType, options: Record<string, unknown> = {}): RuntimeElement {
  return { id, printElementType: { type, title: type }, options } as unknown as RuntimeElement
}

/** 构造：div1 → cell1 → cb1；table1 的 (0,1) 单元格有嵌套 text，(0,0) 空 */
function makeStore(): DesignerStore {
  const store = new DesignerStore()
  const cb1 = el('cb1', 'checkboxLabel', {})
  const cell1 = el('cell1', 'cell', { children: [cb1] })
  const div1 = el('div1', 'div', { children: [cell1] })
  const nestedText = el('t-nested', 'text', {})
  const table1 = el('table1', 'table', {
    tableRows: [{ id: 'r0', type: 'data', height: 10, cells: [
      { id: 'c00', formatter: 'a' },
      { id: 'c01', formatter: 'b', children: [nestedText] },
    ] }],
    tableColWidths: [30, 30],
  })
  store.loadTemplate({ elements: [div1, table1] } as never)
  return store
}

function makeCtx(store: DesignerStore, expanded: string[] = []): ShellCtx {
  return {
    store, format: new FormatToolbar(store), state: makeState(expanded),
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false,
    host: { fonts: [] },
  }
}

function paint(ctx: ShellCtx): HTMLElement {
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  render(layersPane(ctx) as El, host)
  return host
}

beforeEach(() => {
  document.body.replaceChildren()
})

describe('图层面板嵌套树', () => {
  it('默认折叠：只渲染顶层元素，不渲染任何子节点', () => {
    const host = paint(makeCtx(makeStore()))
    const items = Array.from(host.querySelectorAll<HTMLElement>('.layer-item'))
    const labels = items.map(n => n.querySelector('.layer-name')?.textContent)
    expect(labels).toEqual(['布局容器 1', '表格 1'])
    expect(host.querySelectorAll('.layer-child').length).toBe(0)
  })

  it('可展开节点带 data-layer-expand 与 aria-expanded=false', () => {
    const host = paint(makeCtx(makeStore()))
    const btn = host.querySelector<HTMLElement>('[data-layer-expand]')
    expect(btn).toBeTruthy()
    expect(btn?.getAttribute('aria-expanded')).toBe('false')
  })

  it('逐层展开 div → cell → checkboxLabel（默认折叠，需逐层点开）', () => {
    const divKey = elementPathKey({ rootId: 'div1', steps: [] })
    // 只展开 div：显示 cell，但 cell 仍折叠，cb 不出现
    const oneLevel = paint(makeCtx(makeStore(), [divKey]))
    expect(Array.from(oneLevel.querySelectorAll('.layer-name')).map(n => n.textContent))
      .toEqual(['布局容器 1', '区块 1', '表格 1'])
    // 再展开 cell：显示 cb
    const cellKey = elementPathKey({ rootId: 'div1', steps: [{ relation: 'children', id: 'cell1' }] })
    const twoLevels = paint(makeCtx(makeStore(), [divKey, cellKey]))
    expect(Array.from(twoLevels.querySelectorAll('.layer-name')).map(n => n.textContent))
      .toEqual(['布局容器 1', '区块 1', '复选框 1', '表格 1'])
    expect(twoLevels.querySelectorAll('.layer-child').length).toBe(2)
  })

  it('同类未命名元素显示稳定编号，自定义 title 保持原名', () => {
    const store = new DesignerStore({
      initialTemplate: { elements: [el('t1', 'text'), el('t2', 'text'), el('t3', 'text', { title: '标题A' })] } as never,
    })
    const host = paint(makeCtx(store))
    expect(Array.from(host.querySelectorAll('.layer-name')).map(n => n.textContent))
      .toEqual(['文本 1', '文本 2', '标题A'])
  })

  it('嵌套子元素与表格单元格中间节点编号口径一致', () => {
    const store = makeStore()
    const divKey = elementPathKey({ rootId: 'div1', steps: [] })
    const cellKey = elementPathKey({ rootId: 'div1', steps: [{ relation: 'children', id: 'cell1' }] })
    const host = paint(makeCtx(store, [
      divKey, cellKey,
      elementPathKey({ rootId: 'table1', steps: [] }),
      elementPathKey({ rootId: 'table1', steps: [{ relation: 'cell', row: 0, column: 1 }] }),
    ]))
    expect(Array.from(host.querySelectorAll('.layer-name')).map(n => n.textContent))
      .toEqual(['布局容器 1', '区块 1', '复选框 1', '表格 1', '单元格 (1,2)', '文本 1'])
  })

  it('表格只展开有嵌套的单元格，显示「单元格 (行,列)」中间节点', () => {
    const pathKey = elementPathKey({ rootId: 'table1', steps: [] })
    const host = paint(makeCtx(makeStore(), [pathKey]))
    const cellNode = host.querySelector<HTMLElement>('[data-layer-type="table-cell"]')
    expect(cellNode).toBeTruthy()
    expect(cellNode?.querySelector('.layer-name')?.textContent).toContain('单元格')
    // 空格 (0,0) 不出现：只有一个单元格中间节点
    expect(host.querySelectorAll('[data-layer-type="table-cell"]').length).toBe(1)
  })

  it('点击嵌套节点设置 nestedSelection，且不进入作用域', () => {
    const store = makeStore()
    let opened = 0
    const ctx = makeCtx(store, [elementPathKey({ rootId: 'div1', steps: [] })])
    ctx.fire = (action) => { if (action === 'drill-open') opened++ }
    const host = paint(ctx)
    const child = host.querySelector<HTMLElement>('.layer-child')
    child?.click()
    expect(store.nestedSelection).not.toBeNull()
    expect(elementPathKey(store.nestedSelection!)).toBe(
      elementPathKey({ rootId: 'div1', steps: [{ relation: 'children', id: 'cell1' }] }),
    )
    expect(opened).toBe(0)
  })

  it('点击表格单元格节点选中单元格：仅单元格行 active，父表格行不 active', () => {
    const store = makeStore()
    const tablePath = { rootId: 'table1', steps: [] }
    const ctx = makeCtx(store, [
      elementPathKey(tablePath),
      elementPathKey({ rootId: 'table1', steps: [{ relation: 'cell', row: 0, column: 1 }] }),
    ])
    const first = paint(ctx)
    first.querySelector<HTMLElement>('[data-layer-type="table-cell"]')!.click()
    expect(elementPathKey(store.nestedSelection!)).toBe('table1/cell:0:1')
    expect(store.selectedTableCell).toEqual({ tableId: 'table1', row: 0, column: 1 })
    expect(store.tableSelection).toEqual({ elementId: 'table1', r1: 0, c1: 1, r2: 0, c2: 1 })
    const after = paint(ctx)
    const current = after.querySelector<HTMLElement>('[data-layer-current]')!
    expect(current.dataset.layerType).toBe('table-cell')
    expect(current.classList.contains('active')).toBe(true)
    expect(after.querySelector<HTMLElement>('[data-layer-id="table1"]')!.classList.contains('active')).toBe(false)
    expect(Array.from(after.querySelectorAll<HTMLElement>('.layer-child'))
      .filter((row) => row.dataset.layerType !== 'table-cell')
      .every((row) => !row.classList.contains('active'))).toBe(true)
  })

  it('非空单元格图层行提供行内“编辑”按钮并派发进入事件', () => {
    const store = makeStore()
    const fired: Array<{ type: string; detail: unknown }> = []
    const ctx = makeCtx(store, [elementPathKey({ rootId: 'table1', steps: [] })])
    ctx.fire = (type, detail) => fired.push({ type, detail })
    const host = paint(ctx)
    const button = host.querySelector<HTMLButtonElement>('[data-layer-edit-cell]')!
    expect(button).not.toBeNull()
    expect(button.getAttribute('aria-disabled')).toBe('false')
    button.click()
    expect(fired[0]!.type).toBe('cell-enter-layout')
    expect(elementPathKey(fired[0]!.detail as ElementPath)).toBe('table1/cell:0:1')
  })

  it('锁定表格与合并单元格的行内“编辑”按钮 aria-disabled、可聚焦并派发原因', () => {
    const store = makeStore()
    const table = store.elements.find(el => el.id === 'table1')!
    table.options.locked = true
    const fired: Array<{ type: string; detail: unknown }> = []
    const ctx = makeCtx(store, [elementPathKey({ rootId: 'table1', steps: [] })])
    ctx.fire = (type, detail) => fired.push({ type, detail })
    let button = paint(ctx).querySelector<HTMLButtonElement>('[data-layer-edit-cell]')!
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(button.hasAttribute('disabled')).toBe(false)
    button.click()
    expect(fired.at(-1)).toEqual({ type: 'scope-notice', detail: { key: 'canvas.scopeLockedCell' } })

    table.options.locked = false
    const cell = table.options.tableRows![0]!.cells[1] as unknown as Record<string, unknown>
    cell.merged = true
    button = paint(ctx).querySelector<HTMLButtonElement>('[data-layer-edit-cell]')!
    expect(button.getAttribute('aria-disabled')).toBe('true')
    button.click()
    expect(fired.at(-1)).toEqual({ type: 'scope-notice', detail: { key: 'canvas.scopeMergedCell' } })
  })
})
