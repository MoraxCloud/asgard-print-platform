// @vitest-environment happy-dom
// 行属性「表头每页重复」按起始行续页重复：开关按有效重复区间回显，起点默认取选中标题行，
// 下拉可切换起始行，生成的持久化标记始终是表头区末尾连续后缀。
import { describe, it, expect } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { El } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { tableRowGroup } from '../table-props'
import type { TableRow } from '@worm-print-platform/core/designer'

function makeCtx(rows: TableRow[], r1: number, r2 = r1) {
  const store = new DesignerStore()
  store.addElement('table', {
    left: 10, top: 10, width: 150, height: 30,
    tableColWidths: [50, 50, 50],
    tableRows: rows,
  })
  const el = store.elements[0]!
  store.selectOne(el.id)
  store.tableSelection = { elementId: el.id, r1, c1: 0, r2, c2: 0 }
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: {},
  }
  return { store, ctx }
}

function paint(node: El | string | Node): HTMLElement {
  const host = document.createElement('div')
  render(node, host)
  return host
}

function paintGroup(store: DesignerStore, ctx: ShellCtx): HTMLElement {
  return paint(tableRowGroup(ctx, store.elements[0]!))
}

function findField(host: HTMLElement, label: string): HTMLElement | undefined {
  return [...host.querySelectorAll<HTMLElement>('.pd-field')]
    .find(f => (f.querySelector('.pd-label')?.textContent ?? '').includes(label))
}

function switchInput(host: HTMLElement, label: string): HTMLInputElement {
  const field = findField(host, label)
  if (!field) throw new Error(`未找到「${label}」属性行`)
  return field.querySelector<HTMLInputElement>('input.pd-switch')!
}

function selectInput(host: HTMLElement, label: string): HTMLSelectElement {
  const field = findField(host, label)
  if (!field) throw new Error(`未找到「${label}」属性行`)
  return field.querySelector<HTMLSelectElement>('select')!
}

function hints(host: HTMLElement): string[] {
  return [...host.querySelectorAll<HTMLElement>('.pd-hint')].map(n => n.textContent ?? '')
}

function headerRows(count: number, flags: Array<boolean | undefined> = []): TableRow[] {
  const rows: TableRow[] = Array.from({ length: count }, (_, i) => ({
    id: `h${i}`, type: 'header', height: 8,
    ...(flags[i] !== undefined ? { repeatOnPage: flags[i] } : {}),
    cells: [{ id: `hc${i}`, formatter: `H${i + 1}` }],
  }))
  rows.push({ id: 'd0', type: 'data', height: 8, cells: [{ id: 'dc0', formatter: '{name}' }] })
  return rows
}

function storedRows(store: DesignerStore): TableRow[] {
  return store.elements[0]!.options.tableRows as TableRow[]
}

describe('行属性「表头每页重复」按起始行续页重复', () => {
  it('选中第 4 个标题行开启：仅第 4 行标记为重复，并显示起始行下拉与提示', () => {
    const { store, ctx } = makeCtx(headerRows(4, [false, false, false, false]), 3)
    const before = paintGroup(store, ctx)
    expect(findField(before, '续页重复起始行')).toBeUndefined()
    expect(hints(before)).toContain('续页不重复表头')

    const input = switchInput(before, '表头每页重复')
    expect(input.checked).toBe(false)
    input.checked = true
    input.dispatchEvent(new Event('change'))

    expect(storedRows(store).slice(0, 4).map(r => r.repeatOnPage)).toEqual([false, false, false, true])
    const host = paintGroup(store, ctx)
    const select = selectInput(host, '续页重复起始行')
    expect(select.value).toBe('3')
    expect(Array.from(select.options).map(o => o.textContent)).toEqual([
      '第 1 行（第 1~4 行）',
      '第 2 行（第 2~4 行）',
      '第 3 行（第 3~4 行）',
      '第 4 行（仅第 4 行）',
    ])
    expect(hints(host)).toContain('续页将重复：第 4 行')
  })

  it('选中第 1 个标题行开启：回到整块表头每页重复', () => {
    const { store, ctx } = makeCtx(headerRows(4, [false, false, false, false]), 0)
    const input = switchInput(paintGroup(store, ctx), '表头每页重复')
    input.checked = true
    input.dispatchEvent(new Event('change'))

    expect(storedRows(store).slice(0, 4).map(r => r.repeatOnPage)).toEqual([true, true, true, true])
    const host = paintGroup(store, ctx)
    expect(selectInput(host, '续页重复起始行').value).toBe('0')
    expect(hints(host)).toContain('续页将重复：第 1~4 行')
  })

  it('切换起始行下拉：表头标记改写为对应连续后缀并正确回显', () => {
    const { store, ctx } = makeCtx(headerRows(4, [false, false, false, true]), 3)
    const select = selectInput(paintGroup(store, ctx), '续页重复起始行')
    select.value = '1'
    select.dispatchEvent(new Event('change'))

    expect(storedRows(store).slice(0, 4).map(r => r.repeatOnPage)).toEqual([false, true, true, true])
    const host = paintGroup(store, ctx)
    expect(selectInput(host, '续页重复起始行').value).toBe('1')
    expect(hints(host)).toContain('续页将重复：第 2~4 行')
  })

  it('关闭开关：清空全部标题行重复，隐藏起始行下拉并提示不重复', () => {
    const { store, ctx } = makeCtx(headerRows(4, [false, true, true, true]), 1)
    const input = switchInput(paintGroup(store, ctx), '表头每页重复')
    expect(input.checked).toBe(true)
    input.checked = false
    input.dispatchEvent(new Event('change'))

    expect(storedRows(store).slice(0, 4).map(r => r.repeatOnPage)).toEqual([false, false, false, false])
    const host = paintGroup(store, ctx)
    expect(findField(host, '续页重复起始行')).toBeUndefined()
    expect(hints(host)).toContain('续页不重复表头')
  })

  it('多选标题行开启：默认起点取选区最靠上的标题行', () => {
    const { store, ctx } = makeCtx(headerRows(4, [false, false, false, false]), 1, 2)
    const input = switchInput(paintGroup(store, ctx), '表头每页重复')
    input.checked = true
    input.dispatchEvent(new Event('change'))

    expect(storedRows(store).slice(0, 4).map(r => r.repeatOnPage)).toEqual([false, true, true, true])
    expect(selectInput(paintGroup(store, ctx), '续页重复起始行').value).toBe('1')
  })

  it('rowspan 关联时自动向上纳入主格行并回显实际起点', () => {
    const rows: TableRow[] = [
      { id: 'h0', type: 'header', height: 8, repeatOnPage: false, cells: [{ id: 'c0', formatter: 'H1' }] },
      { id: 'h1', type: 'header', height: 8, repeatOnPage: false, cells: [{ id: 'c1', formatter: '分组', rowspan: 2 }] },
      { id: 'h2', type: 'header', height: 8, repeatOnPage: false, cells: [{ id: 'c2', merged: true }] },
      { id: 'd0', type: 'data', height: 8, cells: [{ id: 'c3', formatter: '{name}' }] },
    ]
    const { store, ctx } = makeCtx(rows, 2)
    const input = switchInput(paintGroup(store, ctx), '表头每页重复')
    input.checked = true
    input.dispatchEvent(new Event('change'))

    expect(storedRows(store).slice(0, 3).map(r => r.repeatOnPage)).toEqual([false, true, true])
    const host = paintGroup(store, ctx)
    expect(selectInput(host, '续页重复起始行').value).toBe('1')
    expect(hints(host)).toContain('续页将重复：第 2~3 行')
  })

  it('只有一行标题行时只保留开关，不显示起始行下拉', () => {
    const { store, ctx } = makeCtx(headerRows(1, [false]), 0)
    const input = switchInput(paintGroup(store, ctx), '表头每页重复')
    input.checked = true
    input.dispatchEvent(new Event('change'))

    const host = paintGroup(store, ctx)
    expect(findField(host, '续页重复起始行')).toBeUndefined()
    expect(hints(host)).toContain('续页将重复：第 1 行')
  })

  it('开启开关后撤销可恢复原重复标记', () => {
    const { store, ctx } = makeCtx(headerRows(4, [false, false, false, false]), 3)
    const input = switchInput(paintGroup(store, ctx), '表头每页重复')
    input.checked = true
    input.dispatchEvent(new Event('change'))
    expect(storedRows(store).slice(0, 4).map(r => r.repeatOnPage)).toEqual([false, false, false, true])

    store.undo()
    expect(storedRows(store).slice(0, 4).map(r => r.repeatOnPage)).toEqual([false, false, false, false])
  })

  it('切换起始行后撤销可恢复之前的重复标记', () => {
    const { store, ctx } = makeCtx(headerRows(4, [false, false, false, true]), 3)
    const select = selectInput(paintGroup(store, ctx), '续页重复起始行')
    select.value = '2'
    select.dispatchEvent(new Event('change'))
    expect(storedRows(store).slice(0, 4).map(r => r.repeatOnPage)).toEqual([false, false, true, true])

    store.undo()
    expect(storedRows(store).slice(0, 4).map(r => r.repeatOnPage)).toEqual([false, false, false, true])
  })
})
