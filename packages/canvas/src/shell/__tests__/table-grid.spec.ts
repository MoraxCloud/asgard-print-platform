// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import { writeBindingValue } from '../binding'
import type { ShellCtx } from '../controls'
import { tableSettingsGroup, tableCellGroup } from '../table-props'
import { renderTable } from '../table'

function setup() {
  const store = new DesignerStore()
  store.addElement('table', {
    left: 0, top: 0, width: 90, height: 20, dataSource: 'list',
    tableDefaultBorders: { top: { style: 'solid', color: '#000', width: 0.75 } },
    tableColWidths: [30, 30, 30], tableGridPrefixColumns: 1, tableGridAllowSpan: true,
    tableRows: [0, 1].map(r => ({
      type: 'grid', id: 'r' + r, height: 10, cells: ['类别', '{list.value}', '{list.value}']
        .map((formatter, c) => ({ id: r + '-' + c, formatter, mergeSameValue: c === 0 })),
    })),
  })
  const el = store.elements[0]!
  const host = document.createElement('div')
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store),
    state: { leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
      openDd: null, collapsedGroups: new Set(), renamingPage: null },
    repaint: () => { host.replaceChildren(); render(tableSettingsGroup(ctx, el), host) },
    fire: () => {}, showHelp: true, isEdit: false, host: {},
  }
  ctx.repaint()
  const field = (label: string) => Array.from(host.querySelectorAll('.pd-field'))
    .find(f => f.querySelector('.pd-label')?.textContent === label)
  return { ctx, el, store, host, field }
}

describe('网格设计器', () => {
  it('输入固定行数后确认切为动态，撤销还原原有行数', () => {
    const { ctx, field, el, store } = setup()
    const input = field('每页固定行数')!.querySelector('input')!
    input.value = '14'
    input.dispatchEvent(new Event('change'))
    expect(el.options.tableRows).toHaveLength(14)
    expect(el.options.height).toBe(140)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    try {
      for (const n of [14, 1]) {
        ctx.repaint()
        const select = field('网格行数')!.querySelector('select')!
        select.value = 'dynamic'
        select.dispatchEvent(new Event('change'))
        expect(el.options.tableRows).toHaveLength(n)
      }
      expect(el.options.tableGridRowsPerPage).toBe(14)
      store.undo()
      expect(store.elements[0]!.options.tableRows).toHaveLength(14)
    } finally { confirm.mockRestore() }
  })

  it('任意循环格改表达式同步到首行，画布按记录铺开，前缀只显示一次', () => {
    const { el, store, host } = setup()
    writeBindingValue(store, el, 'options.tableRows[1].cells[2].formatter', '{list.title}')
    expect(el.options.tableRows![0]!.cells[1]!.formatter).toBe('{list.title}')
    host.replaceChildren()
    render(renderTable(el, store, () => {}, [{ list: ['甲', '乙', '丙'].map(title => ({ title })) }]), host)
    expect(host.querySelector('td')?.rowSpan).toBe(2)
    expect(host.querySelector('td')?.style.borderTopStyle).toBe('solid')
    expect(host.querySelector('tbody')?.textContent).toBe('类别甲乙丙')
    expect(el.options.tableRows![0]!.cells[0]!.rowspan).toBeUndefined()
    store.undo()
    expect(store.elements[0]!.options.tableRows![1]!.cells[2]!.formatter).toBe('{list.value}')
  })

  it('仅循环区单格文本显示最大跨列数', () => {
    const { ctx, field, el, store, host } = setup()
    for (const col of [0, 1]) {
      store.tableSelection = { elementId: el.id, r1: 1, r2: 1, c1: col, c2: col }
      host.replaceChildren()
      render(tableCellGroup(ctx, el), host)
      expect(!!field('最大跨列数')).toBe(col === 1)
    }
  })
})
