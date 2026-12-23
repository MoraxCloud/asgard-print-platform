// @vitest-environment happy-dom
// 行属性「表脚每页重复」开关口径：表脚是整块原子，开关状态必须取整块而非当前行，
// 否则插入脚行后 UI 显示「关」、实际出纸仍每页重复。
import { describe, it, expect } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { El } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { tableRowGroup } from '../table-props'
import type { TableRow } from '@worm-print-platform/core/designer'

function makeCtx(rows: TableRow[], selectRowIndex: number) {
  const store = new DesignerStore()
  store.addElement('table', {
    left: 10, top: 10, width: 150, height: 30,
    tableColWidths: [50, 50, 50],
    tableRows: rows,
  })
  const el = store.elements[0]!
  store.selectOne(el.id)
  store.tableSelection = { elementId: el.id, r1: selectRowIndex, c1: 0, r2: selectRowIndex, c2: 0 }
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: {},
  }
  return { store, ctx, el }
}

function paint(node: El | string | Node): HTMLElement {
  const host = document.createElement('div')
  render(node, host)
  return host
}

function footerSwitch(host: HTMLElement): HTMLInputElement {
  const field = [...host.querySelectorAll<HTMLElement>('.pd-field')]
    .find(f => (f.querySelector('.pd-label')?.textContent ?? '').includes('表脚每页重复'))
  if (!field) throw new Error('未找到「表脚每页重复」属性行')
  return field.querySelector<HTMLInputElement>('input.pd-switch')!
}

function footerRows(repeat: (boolean | undefined)[]): TableRow[] {
  const rows: TableRow[] = [
    { id: 'r1', type: 'data', height: 8, cells: [{ id: 'c1', formatter: '{name}' }] },
  ]
  repeat.forEach((flag, i) => {
    rows.push({
      id: `f${i}`, type: 'footer', height: 6,
      ...(flag === undefined ? {} : { repeatOnPage: flag }),
      cells: [{ id: `fc${i}`, formatter: '表脚' }],
    })
  })
  return rows
}

describe('行属性「表脚每页重复」整块口径', () => {
  it('当前脚行自身未勾选、兄弟脚行已勾选时，开关显示为开', () => {
    const { ctx, el } = makeCtx(footerRows([true, undefined]), 2)
    expect(footerSwitch(paint(tableRowGroup(ctx, el))).checked).toBe(true)
  })

  it('全部脚行都未勾选时开关为关', () => {
    const { ctx, el } = makeCtx(footerRows([undefined, false]), 1)
    expect(footerSwitch(paint(tableRowGroup(ctx, el))).checked).toBe(false)
  })

  it('关闭开关会清掉整块表脚的重复设置', () => {
    const { store, ctx, el } = makeCtx(footerRows([true, true]), 2)
    const input = footerSwitch(paint(tableRowGroup(ctx, el)))
    input.checked = false
    input.dispatchEvent(new Event('change'))
    const rows = store.elements[0]!.options.tableRows as TableRow[]
    expect(rows.filter(r => r.type === 'footer').map(r => r.repeatOnPage)).toEqual([false, false])
  })

  it('切换表脚重复后撤销可恢复原标记', () => {
    const { store, ctx, el } = makeCtx(footerRows([true, true]), 2)
    const input = footerSwitch(paint(tableRowGroup(ctx, el)))
    input.checked = false
    input.dispatchEvent(new Event('change'))
    expect((store.elements[0]!.options.tableRows as TableRow[]).filter(r => r.type === 'footer').map(r => r.repeatOnPage))
      .toEqual([false, false])

    store.undo()
    expect((store.elements[0]!.options.tableRows as TableRow[]).filter(r => r.type === 'footer').map(r => r.repeatOnPage))
      .toEqual([true, true])
  })
})
