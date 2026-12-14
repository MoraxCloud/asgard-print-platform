// @vitest-environment happy-dom
// 属性台行类型批量设置：多行选区一次作用于整段，批量原子校验与菜单同口径。
import { describe, it, expect, vi } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { El } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { tableRowGroup } from '../table-props'
import type { TableRow } from '@worm-print-platform/core/designer'

function makeCtx(rows: TableRow[], r1: number, r2: number) {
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
  return { store, ctx, el }
}

function paint(node: El | string | Node): HTMLElement {
  const host = document.createElement('div')
  render(node, host)
  return host
}

function rowTypeSelect(host: HTMLElement): HTMLSelectElement {
  const field = [...host.querySelectorAll<HTMLElement>('.pd-field')]
    .find(f => (f.querySelector('.pd-label')?.textContent ?? '').includes('行类型'))
  if (!field) throw new Error('未找到行类型属性行')
  return field.querySelector<HTMLSelectElement>('select')!
}

function rowsOf(...types: TableRow['type'][]): TableRow[] {
  return types.map((type, i) => ({
    id: `r${i}`, type, height: 8,
    cells: [{ id: `c${i}`, formatter: 'x' }],
  }))
}

describe('行属性行类型批量设置', () => {
  it('多行选区显示「多选」占位，类型不一致时数据行禁用、行高隐藏', () => {
    const { ctx, el } = makeCtx(rowsOf('header', 'data', 'summary'), 0, 1)
    const host = paint(tableRowGroup(ctx, el))
    const select = rowTypeSelect(host)
    expect(select.value).toBe('__multi__')
    const options = Array.from(select.options)
    expect(options[0]!.textContent).toBe('多选')
    expect(options[0]!.disabled).toBe(true)
    expect(options.find(o => o.value === 'data')!.disabled).toBe(true)
    const labels = [...host.querySelectorAll('.pd-label')].map(n => n.textContent ?? '')
    expect(labels.some(t => t.includes('行高'))).toBe(false)
  })

  it('批量改为标题行：整段一次生效并只记一次历史', () => {
    const { store, ctx, el } = makeCtx(rowsOf('header', 'data', 'summary'), 0, 1)
    const select = rowTypeSelect(paint(tableRowGroup(ctx, el)))
    select.value = 'header'
    select.dispatchEvent(new Event('change'))
    const rows = store.elements[0]!.options.tableRows as TableRow[]
    expect(rows.map(r => r.type)).toEqual(['header', 'header', 'summary'])
    store.undo()
    expect((store.elements[0]!.options.tableRows as TableRow[]).map(r => r.type)).toEqual(['header', 'data', 'summary'])
  })

  it('批量不合法时原子回滚并提示失败原因', () => {
    const alertSpy = vi.fn()
    ;(globalThis as unknown as { alert: (m: string) => void }).alert = alertSpy
    const { store, ctx, el } = makeCtx(rowsOf('header', 'data', 'header'), 0, 1)
    const select = rowTypeSelect(paint(tableRowGroup(ctx, el)))
    select.value = 'subtotal'
    select.dispatchEvent(new Event('change'))
    expect(alertSpy.mock.calls[0]?.[0]).toContain('数据行')
    expect((store.elements[0]!.options.tableRows as TableRow[]).map(r => r.type))
      .toEqual(['header', 'data', 'header'])
  })

  it('多行类型一致时显示该类型，并保留块级表头重复开关', () => {
    const { ctx, el } = makeCtx(rowsOf('header', 'header', 'data'), 0, 1)
    const host = paint(tableRowGroup(ctx, el))
    expect(rowTypeSelect(host).value).toBe('header')
    const labels = [...host.querySelectorAll('.pd-label')].map(n => n.textContent ?? '')
    expect(labels.some(t => t.includes('表头每页重复'))).toBe(true)
  })
})
