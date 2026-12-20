// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import type { ElementType } from '@worm-print-platform/core/designer'
import { getTableCellBindings } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { bindingGroup } from '../binding'
import { tableSettingsGroup } from '../table-props'
import { flowListCells } from '../flow-list'
import { renderDesignElement } from '../elements'

function ctxOf(store: DesignerStore, overrides: Partial<ShellCtx> = {}): ShellCtx {
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  return {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
    ...overrides,
  }
}

describe('dataSource 表达式化（画布）', () => {
  it('div 绑定输入框展示 {path}，写回规范化 {path}，非法裸 key 保持原样', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 0, top: 0, width: 50, height: 10, dataSource: 'goods' })
    const ctx = ctxOf(store)
    const host = document.createElement('div')
    render(bindingGroup(ctx, div) as any, host)
    const input = host.querySelector<HTMLInputElement>('[data-focus-key="bind:options.dataSource"]')!
    expect(input.value).toBe('{goods}')

    input.value = 'items'
    input.dispatchEvent(new Event('change'))
    expect(store.elements.find(e => e.id === div.id)!.options.dataSource).toBe('{items}')

    const el = store.elements.find(e => e.id === div.id)!
    const host2 = document.createElement('div')
    render(bindingGroup(ctx, el) as any, host2)
    const input2 = host2.querySelector<HTMLInputElement>('[data-focus-key="bind:options.dataSource"]')!
    expect(input2.value).toBe('{items}')
    input2.value = 'goods-list'
    input2.dispatchEvent(new Event('change'))
    expect(store.elements.find(e => e.id === div.id)!.options.dataSource).toBe('goods-list')

    const host3 = document.createElement('div')
    render(bindingGroup(ctx, store.elements.find(e => e.id === div.id)!) as any, host3)
    const input3 = host3.querySelector<HTMLInputElement>('[data-focus-key="bind:options.dataSource"]')!
    expect(input3.value).toBe('goods-list')
  })

  it('表格数据源下拉选项与回写统一为 {fieldKey}', () => {
    const store = new DesignerStore()
    store.fields = [
      { id: 'f1', fieldKey: 'goods', fieldLabel: '商品明细', fieldType: 'list', sortOrder: 1 },
    ]
    const table = store.addElement('table', {
      left: 0, top: 0, width: 90, height: 20, dataSource: 'items',
      tableRows: [{ id: 'r0', type: 'data', height: 10, cells: [{ id: 'c0', formatter: '{name}' }] }],
    })
    const ctx = ctxOf(store)
    const host = document.createElement('div')
    render(tableSettingsGroup(ctx, table), host)
    const option = [...host.querySelectorAll<HTMLOptionElement>('option')]
      .find(o => o.value === '{goods}')
    expect(option).toBeTruthy()
    const select = option!.closest('select')!
    select.value = '{goods}'
    select.dispatchEvent(new Event('change'))
    expect(store.elements.find(e => e.id === table.id)!.options.dataSource).toBe('{goods}')
  })

  it('表格单元格绑定 listField 去掉表达式花括号', () => {
    const store = new DesignerStore()
    const table = store.addElement('table', {
      left: 0, top: 0, width: 90, height: 20, dataSource: '{departments.orders}',
      tableRows: [{ id: 'r0', type: 'data', height: 10, cells: [{ id: 'c0', formatter: '{no}' }] }],
    })
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    store.selectOne(table.id)
    const ctx = ctxOf(store)
    const host = document.createElement('div')
    render(bindingGroup(ctx, table) as any, host)
    expect(host.querySelector('[data-focus-key="bind:options.tableRows[0].cells[0].formatter"]')).not.toBeNull()
    // listField 规范化由绑定注册表覆盖，见 core binding-registry 单测与下方直接断言
    expect(getTableCellBindings('data', 0, 0, '{departments.orders}')[0]!.listField).toBe('departments.orders')
  })

  it('流式列表读取显式 dataSource，支持嵌套全路径与复杂表达式', () => {
    const store = new DesignerStore()
    const flow = store.addElement('flowList' as ElementType, {
      formatter: '{departments.orders.no}-{no}',
      dataSource: '{departments.orders}',
    }) as any
    const data = [{
      departments: {
        orders: [{ no: 'O1', items: [{ name: '甲' }] }],
      },
    }]
    expect(flowListCells(flow, data)).toEqual(['O1-O1'])

    const complex = store.addElement('flowList' as ElementType, {
      formatter: '{name}',
      dataSource: '{IF(true, goods, logs)}',
    }) as any
    expect(flowListCells(complex, [{ goods: [{ name: 'A' }], logs: [{ name: 'B' }] }])).toEqual(['A'])
  })

  it('画布循环预览使用合并作用域，嵌套全路径与短字段可取', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, {
      left: 0, top: 0, width: 100, height: 20, dataSource: '{departments.orders}',
      children: [{
        id: 'child-text', type: 'text',
        printElementType: { type: 'text', title: '文本' },
        options: { left: 0, top: 0, width: 80, height: 6, formatter: '{departments.orders.no}-{no}' },
      }],
    })
    const ctx = ctxOf(store)
    ctx.host.designData = [{ departments: { orders: [{ no: 'O1' }] } }]
    ctx.state.containerPreviewIndex = new Map([[div.id, 0]])
    const host = document.createElement('div')
    render(renderDesignElement(ctx, div, false, { rootId: div.id, steps: [] }, '0') as any, host)
    expect(host.textContent ?? '').toContain('O1-O1')
  })
})
