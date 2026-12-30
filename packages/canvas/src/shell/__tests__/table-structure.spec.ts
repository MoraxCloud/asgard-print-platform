// @vitest-environment happy-dom
// 表格属性面板「行与列」与共用执行器 applyTableInsert 的行为契约。
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setLocale, t as i18nT } from '@worm-print-platform/core/i18n'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { RuntimeElement, TableRow } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import { tr } from '../controls'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'
import { applyTableInsert } from '../table-actions'

function makeState(): ShellState {
  return {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
}

const historyLen = (store: DesignerStore): number =>
  (store as unknown as { undoStack: unknown[] }).undoStack.length

function ctxOf(store: DesignerStore): ShellCtx {
  return {
    store, format: new FormatToolbar(store), state: makeState(),
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
  }
}

function makeRows(): TableRow[] {
  return [
    {
      id: 'r1', type: 'header', height: 8, repeatOnPage: true,
      cells: [
        { id: 'c1', formatter: 'A1' },
        { id: 'c2', formatter: 'B1' },
        { id: 'c3', formatter: 'C1' },
      ],
    },
    {
      id: 'r2', type: 'data', height: 10,
      cells: [
        { id: 'c4', formatter: 'A2' },
        { id: 'c5', formatter: 'B2' },
        { id: 'c6', formatter: 'C2' },
      ],
    },
    {
      id: 'r3', type: 'footer', height: 6, repeatOnPage: true,
      cells: [
        { id: 'c7', formatter: 'A3' },
        { id: 'c8', formatter: 'B3' },
        { id: 'c9', formatter: 'C3' },
      ],
    },
  ]
}

function makeStore(): DesignerStore {
  const store = new DesignerStore()
  store.templateData.margins = { top: 10, right: 0, bottom: 10, left: 0 }
  store.addElement('table', {
    left: 10, top: 10, width: 150, height: 24,
    tableColWidths: [50, 50, 50], tableRows: makeRows(),
  } as never)
  return store
}

const NESTED_TABLE_PATH: ElementPath = { rootId: 'outer-div', steps: [{ relation: 'children', id: 'nested-table' }] }

function makeNestedStore(): { store: DesignerStore; table: RuntimeElement } {
  const store = new DesignerStore()
  const div = store.addElement('div' as never, {
    left: 10, top: 10, width: 160, height: 60,
  } as never)
  div.id = 'outer-div'
  const table = {
    id: 'nested-table',
    printElementType: { type: 'table', title: '表格' },
    options: {
      left: 0, top: 0, width: 70, height: 20,
      tableColWidths: [40, 30],
      tableRows: [
        { id: 'h', type: 'header', height: 6, cells: [{ id: 'h0', formatter: '名称' }, { id: 'h1', formatter: '数量' }] },
        { id: 'd', type: 'data', height: 6, cells: [{ id: 'd0', formatter: 'A' }, { id: 'd1', formatter: 'B' }] },
      ] as TableRow[],
    },
  } as RuntimeElement
  ;(div.options as unknown as { children: RuntimeElement[] }).children = [table]
  store.setNestedSelection(NESTED_TABLE_PATH)
  return { store, table }
}

function setCellSelection(store: DesignerStore, el: RuntimeElement, r1: number, c1: number, r2 = r1, c2 = c1) {
  store.selectOne(el.id)
  store.tableSelection = { elementId: el.id, r1, c1, r2, c2 }
}

afterEach(() => {
  setLocale('zh-CN')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('applyTableInsert 顶层表格', () => {
  it('row-above / row-below 按选区插入，继承行类型行高并只记一条历史，撤销一次恢复', () => {
    const store = makeStore()
    let el = store.elements[0]!
    let ctx = ctxOf(store)
    setCellSelection(store, el, 1, 0)
    const historyBefore = historyLen(store)

    expect(applyTableInsert(ctx, el, 'row-above')).toBe(true)
    const rows1 = el.options.tableRows as TableRow[]
    expect(rows1).toHaveLength(4)
    expect(rows1[1]!.type).toBe('header') // data → header
    expect(rows1[1]!.height).toBe(10)
    expect(rows1[2]!.cells[0]!.formatter).toBe('A2')
    expect(historyLen(store)).toBe(historyBefore + 1)
    expect(el.options.height).toBe(8 + 10 + 10 + 6)
    expect(store.tableSelection).toBeNull()
    expect(store.selectedIds.has(el.id)).toBe(true)

    store.undo()
    el = store.elements[0]!
    ctx = ctxOf(store)
    expect((el.options.tableRows as TableRow[])).toHaveLength(3)
    expect((el.options.tableRows as TableRow[])[1]!.type).toBe('data')
    expect(historyLen(store)).toBe(historyBefore)

    setCellSelection(store, el, 1, 0)
    expect(applyTableInsert(ctx, el, 'row-below')).toBe(true)
    const rows2 = el.options.tableRows as TableRow[]
    expect(rows2).toHaveLength(4)
    expect(rows2[2]!.type).toBe('header')
    expect(rows2[2]!.height).toBe(10)
    expect(rows2[1]!.cells[0]!.formatter).toBe('A2')
  })

  it('col-left / col-right 复制参照列宽并同步 options.width，连续插入保持表格选中', () => {
    const store = makeStore()
    store.templateData.paperSize = 'CUSTOM'
    store.templateData.customWidth = 300
    let el = store.elements[0]!
    let ctx = ctxOf(store)
    const alertSpy = vi.fn()
    vi.stubGlobal('alert', alertSpy)
    setCellSelection(store, el, 1, 1)
    const historyBefore = historyLen(store)

    expect(applyTableInsert(ctx, el, 'col-left')).toBe(true)
    expect(alertSpy).not.toHaveBeenCalled()
    expect(el.options.tableColWidths).toEqual([50, 50, 50, 50])
    expect((el.options.tableRows as TableRow[])[0]!.cells[1]!.formatter).toBeUndefined()
    expect((el.options.tableRows as TableRow[])[0]!.cells[2]!.formatter).toBe('B1')
    expect(el.options.width).toBe(200)
    expect(store.selectedIds.has(el.id)).toBe(true)
    expect(store.tableSelection).toBeNull()

    // 连续插入：无选区时绝对位置仍可用
    expect(applyTableInsert(ctx, el, 'col-last-after')).toBe(true)
    expect(el.options.tableColWidths).toEqual([50, 50, 50, 50, 50])
    expect(el.options.width).toBe(250)
    expect(historyLen(store)).toBe(historyBefore + 2)

    store.undo()
    el = store.elements[0]!
    ctx = ctxOf(store)
    expect(el.options.tableColWidths).toEqual([50, 50, 50, 50])
    store.undo()
    el = store.elements[0]!
    expect(el.options.tableColWidths).toEqual([50, 50, 50])
  })

  it('选区空矩阵与相对位置缺选区时拒绝并弹 alert，不写数据不记历史', () => {
    const store = makeStore()
    const el = store.elements[0]!
    const ctx = ctxOf(store)
    const alertSpy = vi.fn()
    vi.stubGlobal('alert', alertSpy)
    const historyBefore = historyLen(store)

    el.options.tableRows = []
    expect(applyTableInsert(ctx, el, 'row-first-after')).toBe(false)
    expect(alertSpy).toHaveBeenCalledWith(i18nT('table.insertUnavailable'))
    expect(historyLen(store)).toBe(historyBefore)

    el.options.tableRows = makeRows()
    el.options.tableColWidths = []
    expect(applyTableInsert(ctx, el, 'col-last-after')).toBe(false)
    expect(alertSpy).toHaveBeenCalledWith(i18nT('table.insertUnavailable'))

    el.options.tableColWidths = [50, 50, 50]
    expect(applyTableInsert(ctx, el, 'row-above')).toBe(false)
    expect(alertSpy).toHaveBeenCalledWith(i18nT('table.k462'))
    expect((el.options.tableRows as TableRow[])).toHaveLength(3)
    expect(historyLen(store)).toBe(historyBefore)
  })
})

describe('applyTableInsert 拒绝与二次确认', () => {
  it('列宽超上限弹 table.k460，数据与历史不变', () => {
    setLocale('zh-CN')
    const store = makeStore()
    const el = store.elements[0]!
    store.templateData.margins = { top: 0, right: 10, bottom: 0, left: 10 }
    const ctx = ctxOf(store)
    const alertSpy = vi.fn()
    vi.stubGlobal('alert', alertSpy)
    const before = JSON.stringify(el.options)
    const historyBefore = historyLen(store)
    setCellSelection(store, el, 0, 0)

    expect(applyTableInsert(ctx, el, 'col-left')).toBe(false)
    expect(alertSpy).toHaveBeenCalledWith(i18nT('table.k460', { v0: 200, v1: 190 }))
    expect(JSON.stringify(el.options)).toBe(before)
    expect(historyLen(store)).toBe(historyBefore)
    expect(store.tableSelection?.elementId).toBe(el.id)
  })

  it('gridReplacesContent 为真时确认取消不写入，确认才写入', () => {
    const store = makeStore()
    const el = store.elements[0]!
    const rows = makeRows()
    rows[1]!.type = 'grid'
    rows[1]!.height = 6
    rows[1]!.cells.forEach((c, i) => { c.formatter = rows[0]!.cells[i]!.formatter })
    el.options.tableRows = rows
    el.options.tableColWidths = [50, 50, 50]
    el.options.tableGridMode = 'fixed'
    el.options.tableGridPrefixColumns = 0
    el.options.tableGridCellsPerRecord = 1
    el.options.tableGridRowsPerPage = 1
    const confirmSpy = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.stubGlobal('confirm', confirmSpy)
    const ctx = ctxOf(store)
    const before = JSON.stringify(el.options)
    const historyBefore = historyLen(store)

    expect(applyTableInsert(ctx, el, 'row-first-before')).toBe(false)
    expect(confirmSpy).toHaveBeenCalledWith(i18nT('grid.replace'))
    expect(JSON.stringify(el.options)).toBe(before)
    expect(historyLen(store)).toBe(historyBefore)

    expect(applyTableInsert(ctx, el, 'row-first-before')).toBe(true)
    expect((el.options.tableRows as TableRow[])).toHaveLength(4)
    expect(historyLen(store)).toBe(historyBefore + 1)
  })
})

describe('applyTableInsert 嵌套表格', () => {
  it('经 ElementPath 原位写回，成功后 nestedSelection 指向表格路径且 tableSelection 为空', () => {
    const { store, table } = makeNestedStore()
    const ctx = ctxOf(store)
    store.tableSelection = { elementId: table.id, r1: 1, c1: 0, r2: 1, c2: 0 }
    const historyBefore = historyLen(store)

    expect(applyTableInsert(ctx, table, 'row-below')).toBe(true)
    expect((table.options.tableRows as TableRow[])).toHaveLength(3)
    expect((table.options.tableRows as TableRow[])[2]!.type).toBe('header')
    expect(table.options.height).toBe(18)
    expect(store.tableSelection).toBeNull()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey(NESTED_TABLE_PATH))
    expect(store.resolveSelection()?.element).toBe(table)
    expect(historyLen(store)).toBe(historyBefore + 1)

    store.undo()
    expect((store.resolvePath(NESTED_TABLE_PATH)?.element.options.tableRows as TableRow[])).toHaveLength(2)
  })
})

describe('属性面板「行与列」分组', () => {
  const absolutePositions = [
    'row-first-before', 'row-first-after', 'row-last-after',
    'col-first-before', 'col-first-after', 'col-last-after',
  ]
  function paintPanel(ctx: ShellCtx): HTMLElement {
    const host = document.createElement('div')
    document.body.replaceChildren(host)
    render(renderPropertyPanel(ctx), host)
    return host
  }

  function insertButtons(host: ParentNode): HTMLElement[] {
    return Array.from(host.querySelectorAll<HTMLElement>('[data-table-insert]'))
  }

  it('仅选中表格时显示默认展开的行与列分组和 6 个绝对按钮，不含相对按钮', () => {
    const store = makeStore()
    const el = store.elements[0]!
    store.selectOne(el.id)
    const ctx = ctxOf(store)
    const host = paintPanel(ctx)
    const structure = Array.from(host.querySelectorAll<HTMLElement>('.property-group'))
      .find(x => x.querySelector('.group-title')?.textContent?.trim() === tr(ctx, 'tableProps.rowColGroup'))
    expect(structure).toBeTruthy()
    expect(structure!.classList.contains('is-expanded')).toBe(true)
    expect(structure!.dataset.propGroup).toBe('content')
    expect(insertButtons(structure!).map(b => b.dataset.tableInsert)).toEqual(absolutePositions)
    expect([...insertButtons(structure!).map(b => b.classList.contains('small'))].every(Boolean)).toBe(true)
  })

  it('单元格选区属于本表时显示 4 个相对按钮，跨表选区不显示', () => {
    const store = makeStore()
    const el = store.elements[0]!
    store.selectOne(el.id)
    const ctx = ctxOf(store)
    setCellSelection(store, el, 1, 0)
    const withSel = paintPanel(ctx)
    const buttons = insertButtons(withSel)
    expect(buttons.map(b => b.dataset.tableInsert)).toEqual([
      'row-first-before', 'row-first-after', 'row-last-after', 'row-above', 'row-below',
      'col-first-before', 'col-first-after', 'col-last-after', 'col-left', 'col-right',
    ])
    const fields = Array.from(withSel.querySelectorAll<HTMLElement>('.pd-field'))
    const groups = fields.filter(f => f.textContent?.includes(tr(ctx, 'tableProps.insertRow')))
    expect(groups[0]!.querySelectorAll('.pd-button-group')).toHaveLength(2)

    const other = store.addElement('table', {
      left: 10, top: 50, width: 100, height: 20,
      tableColWidths: [30, 30], tableRows: makeRows().slice(0, 1),
    } as never)
    store.selectOne(el.id)
    store.tableSelection = { elementId: other.id, r1: 0, c1: 0, r2: 0, c2: 0 }
    const cross = paintPanel(ctx)
    expect(insertButtons(cross).map(b => b.dataset.tableInsert)).toEqual(absolutePositions)
  })

  it('矩阵为空时所有按钮 disabled 且 title 为插入不可用文案', () => {
    const store = makeStore()
    const el = store.elements[0]!
    store.selectOne(el.id)
    const ctx = ctxOf(store)
    el.options.tableRows = []
    const host = paintPanel(ctx)
    const buttons = insertButtons(host)
    expect(buttons.length).toBe(6)
    expect(buttons.every(b => (b as HTMLButtonElement).disabled)).toBe(true)
    expect(buttons.every(b => b.getAttribute('title') === tr(ctx, 'tableProps.insertUnavailable'))).toBe(true)
  })

  it('下钻作用域内不渲染行与列分组', () => {
    const store = makeStore()
    const el = store.elements[0]!
    store.selectOne(el.id)
    const ctx = ctxOf(store)
    ctx.scopePath = { rootId: el.id, steps: [] }
    const host = paintPanel(ctx)
    expect(insertButtons(host)).toHaveLength(0)
    expect(host.textContent).not.toContain(tr(ctx, 'tableProps.rowColGroup'))
  })

  it('点击分组按钮后行列变化、选区清空、表格仍选中且面板继续显示分组', () => {
    const store = makeStore()
    const el = store.elements[0]!
    store.selectOne(el.id)
    const ctx = ctxOf(store)
    ctx.repaint = () => { paintPanel(ctx) }
    const alertSpy = vi.fn()
    vi.stubGlobal('alert', alertSpy)
    const host = paintPanel(ctx)
    const btn = insertButtons(host).find(b => b.dataset.tableInsert === 'row-first-after')!
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const live = store.elements[0]!
    expect((live.options.tableRows as TableRow[])).toHaveLength(4)
    expect((live.options.tableRows as TableRow[])[1]!.type).toBe('header')
    expect(store.tableSelection).toBeNull()
    expect(store.selectedIds.has(live.id)).toBe(true)
    expect(paintPanel(ctx).textContent).toContain(tr(ctx, 'tableProps.rowColGroup'))
  })

  it('嵌套表格选中时分组可见并走 applyTableInsert 原位写回', () => {
    const { store, table } = makeNestedStore()
    const ctx = ctxOf(store)
    const host = paintPanel(ctx)
    const btn = insertButtons(host).find(b => b.dataset.tableInsert === 'row-last-after')!
    expect(btn).toBeTruthy()
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect((table.options.tableRows as TableRow[])).toHaveLength(3)
    expect(store.tableSelection).toBeNull()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey(NESTED_TABLE_PATH))
  })
})
