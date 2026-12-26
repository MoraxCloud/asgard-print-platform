// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import type { ElementType } from '@worm-print-platform/core/designer'
import { buildPathIndex, getTableCellBindings } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { bindingGroup } from '../binding'
import { tableSettingsGroup } from '../table-props'
import { flowListCells } from '../flow-list'
import { renderDesignElement } from '../elements'
import { renderExpressionEditor } from '../expression-editor'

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

  it('表格数据源通过表达式弹框选择并规范化写回 {path}', () => {
    const store = new DesignerStore()
    store.fields = [
      { id: 'f1', fieldKey: 'goods', fieldLabel: '商品明细', fieldType: 'list', sortOrder: 1 },
    ]
    const table = store.addElement('table', {
      left: 0, top: 0, width: 90, height: 20, dataSource: 'items',
      tableRows: [{ id: 'r0', type: 'data', height: 10, cells: [{ id: 'c0', formatter: '{name}' }] }],
    })
    const fired: Array<{ type: string; detail: unknown }> = []
    const ctx = ctxOf(store, { fire: (type, detail) => fired.push({ type, detail }) })
    const host = document.createElement('div')
    render(tableSettingsGroup(ctx, table), host)
    expect(host.querySelector('select.pd-select')).toBeNull()
    const input = host.querySelector<HTMLInputElement>('[data-focus-key="table:options.dataSource"]')!
    expect(input.value).toBe('{items}')
    host.querySelector<HTMLButtonElement>('.pd-expression-picker button')!.click()
    expect(fired[0]!.type).toBe('open-expression')
    expect((fired[0]!.detail as { targetPath: string; fieldOnly: boolean })).toMatchObject({
      targetPath: 'options.dataSource', fieldOnly: true,
    })
    input.value = 'goods'
    input.dispatchEvent(new Event('change'))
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

  it('表达式弹窗字段项展示并插入相对全路径，不出现数值下标', () => {
    const data = {
      groups: [
        { usage: '静脉输液', lines: [{ name: '葡萄糖' }, { name: '氨茶碱' }] },
        { usage: '口服', lines: [{ name: '阿奇霉素' }] },
      ],
    }
    const fields = [
      { id: '1', fieldKey: 'groups', fieldLabel: '药品组', fieldType: 'list' as const, sortOrder: 1 },
      { id: '2', fieldKey: 'groups.usage', fieldLabel: '用法', fieldType: 'string' as const, sortOrder: 2 },
      { id: '3', fieldKey: 'groups.lines.name', fieldLabel: '药品名称', fieldType: 'string' as const, sortOrder: 3 },
    ]
    const host = document.createElement('div')
    let applied = ''
    render(renderExpressionEditor({
      fields,
      pathIndex: buildPathIndex(data, fields),
      demoData: data,
      onClose: () => {},
      onApply: next => { applied = next.formatter ?? '' },
    }, { elementId: 'el-1', targetPath: 'options.formatter', value: '' }), host)
    const keys = [...host.querySelectorAll<HTMLElement>('.ee-field-item .ee-item-key')].map(e => e.textContent)
    expect(keys).toContain('groups.usage')
    expect(keys).toContain('groups.lines.name')
    expect(keys.some(k => /\[[0-9]+\]/.test(k ?? ''))).toBe(false)
    const row = [...host.querySelectorAll<HTMLElement>('.ee-field-item')]
      .find(r => r.querySelector('.ee-item-key')?.textContent === 'groups.lines.name')!
    row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const confirm = [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find(b => b.textContent?.includes('确定'))!
    confirm.click()
    expect(applied).toBe('{groups.lines.name}')
  })

  it('流式列表提供数据源表达式选择入口', () => {
    const store = new DesignerStore()
    const flow = store.addElement('flowList' as ElementType, { formatter: '{name}' })
    const fired: Array<{ type: string; detail: unknown }> = []
    const ctx = ctxOf(store, { fire: (type, detail) => fired.push({ type, detail }) })
    const host = document.createElement('div')
    render(bindingGroup(ctx, flow) as any, host)
    const input = host.querySelector<HTMLInputElement>('[data-focus-key="bind:options.dataSource"]')!
    expect(input).not.toBeNull()
    host.querySelector<HTMLButtonElement>('.pd-expression-picker button')!.click()
    expect(fired.some(e => e.type === 'open-expression'
      && (e.detail as { targetPath?: string })?.targetPath === 'options.dataSource')).toBe(true)
  })
})
