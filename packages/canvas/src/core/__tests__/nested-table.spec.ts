// 布局容器嵌套表格（store 层）：拖入/创建规则、历史撤销、嵌套路径与单元格选区。
import { describe, expect, it } from 'vitest'
import { elementPathKey, parseElementPathKey } from '@worm-print-platform/core'
import type { TemplateData } from '@worm-print-platform/core/designer'
import type { ElementType, RuntimeElement, TableRow } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store.js'

function nestedTableOptions(overrides: Record<string, unknown> = {}) {
  return {
    left: 0, top: 0, width: 70, height: 18,
    tableColWidths: [40, 30],
    tableRows: [
      { id: 'h', type: 'header', height: 6, cells: [{ id: 'h0', formatter: '表头' }, { id: 'h1', formatter: '数量' }] },
      { id: 'd', type: 'data', height: 6, cells: [{ id: 'd0', formatter: '{name}' }, { id: 'd1', formatter: '{qty}' }] },
      { id: 's', type: 'subtotal', height: 6, cells: [{ id: 's0', formatter: '小计' }, { id: 's1', formatter: '{sum}' }] },
    ] as TableRow[],
    ...overrides,
  }
}

function templateWithDivTable(divOptions: Record<string, unknown> = {}): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait', unit: 'mm',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    elements: [{
      id: 'outer-div', type: 'div', printElementType: { type: 'div', title: '布局容器' },
      options: {
        left: 10, top: 10, width: 100, height: 40,
        children: [{
          id: 'nested-table', type: 'table', printElementType: { type: 'table', title: '表格' },
          options: nestedTableOptions(),
        }],
        ...divOptions,
      },
    }],
  } as unknown as TemplateData
}

describe('嵌套表格拖入与创建', () => {
  it('表格可拖入布局容器直接子级，写为 children 且只记一条历史、撤销整体回滚', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    const path = { rootId: div.id, steps: [] }
    const historyBefore = (store as unknown as { undoStack: unknown[] }).undoStack.length
    const added = store.addNestedElement(path, { type: 'table' })
    expect(added).not.toBeNull()
    expect((store as unknown as { undoStack: unknown[] }).undoStack.length).toBe(historyBefore + 1)
    const children = (div.options as unknown as { children?: RuntimeElement[] }).children ?? []
    expect(children).toHaveLength(1)
    expect(children[0]!.id).toBe(added!.id)
    expect(children[0]!.printElementType.type).toBe('table')
    expect(store.nestedSelection).toMatchObject({ rootId: div.id, steps: [{ relation: 'children', id: added!.id }] })
    store.undo()
    expect(store.elements.some(e => e.id === div.id)).toBe(true)
    const restored = (store.resolvePath({ rootId: div.id, steps: [] })!.element.options as unknown as { children?: unknown[] }).children
    expect(restored ?? []).toHaveLength(0)
  })

  it('区块与表格单元格拒绝表格并给出可读拒绝原因', () => {
    const store = new DesignerStore()
    const block = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    const blockPath = { rootId: block.id, steps: [] }
    expect(store.addNestedElement(blockPath, { type: 'table' })).toBeNull()
    expect(store.lastAddRejection).toBe('type-not-allowed')
    expect(store.scopeAddRejection(blockPath, 'table')).toBe('type-not-allowed')

    const table = store.addElement('table' as ElementType, nestedTableOptions() as never)
    const cellPath = { rootId: table.id, steps: [{ relation: 'cell' as const, row: 0, column: 0 }] }
    expect(store.addNestedElement(cellPath, { type: 'table' })).toBeNull()
    expect(store.lastAddRejection).toBe('type-not-allowed')
    expect(store.scopeAddRejection(cellPath, 'table')).toBe('type-not-allowed')
  })

  it('祖先链含 table 时拒绝嵌套表格（table → 单元格 children → div → table）', () => {
    const store = new DesignerStore()
    const table = store.addElement('table' as ElementType, nestedTableOptions() as never)
    const cellPath = { rootId: table.id, steps: [{ relation: 'cell' as const, row: 0, column: 0 }] }
    const innerDiv = store.addNestedElement(cellPath, { type: 'div' })!
    const innerDivPath = { rootId: table.id, steps: [...cellPath.steps, { relation: 'children' as const, id: innerDiv.id }] }
    expect(store.addNestedElement(innerDivPath, { type: 'table' })).toBeNull()
    expect(store.lastAddRejection).toBe('table-in-table-ancestor')
    expect(store.scopeAddRejection(innerDivPath, 'table')).toBe('table-in-table-ancestor')
  })

  it('页眉/页脚区域内的 div 拒绝嵌套表格并给出 in-zone 原因', () => {
    const store = new DesignerStore()
    const headerDiv = store.addElement('div' as ElementType, { left: 0, top: 0, width: 100, height: 10 }, { x: 20, y: 2 })
    expect(headerDiv.zone).toBe('header')
    const path = { rootId: headerDiv.id, steps: [] }
    expect(store.addNestedElement(path, { type: 'table' })).toBeNull()
    expect(store.lastAddRejection).toBe('table-in-zone')
    expect(store.scopeAddRejection(path, 'table')).toBe('table-in-zone')
    expect(store.resolveScopeAddTarget(path, 'table').rejection).toBe('table-in-zone')
  })

  it('组合添加与作用域允许表格进入 div，不破坏原有叶子补区块规则', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    const path = { rootId: div.id, steps: [] }
    const result = store.addContentToScope(path, 'table')
    expect(result.ok && result.mode).toBe('direct')
    const text = store.addContentToScope(path, 'text')
    expect(text.ok && text.mode).toBe('wrap-block')
  })
})

describe('嵌套表格路径与选区', () => {
  it('按 ElementPath 解析嵌套表格与单元格，selectedTableCell/tableSelection 指向嵌套表格', () => {
    const store = new DesignerStore()
    store.loadTemplate(templateWithDivTable())
    const tablePath = parseElementPathKey('outer-div/children:nested-table')!
    expect(store.resolvePath(tablePath)?.element.id).toBe('nested-table')
    const cellPath = parseElementPathKey('outer-div/children:nested-table/cell:1:0')!
    store.setNestedSelection(cellPath)
    expect(elementPathKey(store.nestedSelection!)).toBe('outer-div/children:nested-table/cell:1:0')
    expect(store.tableSelection).toEqual({ elementId: 'nested-table', r1: 1, c1: 0, r2: 1, c2: 0 })
    expect(store.selectedTableCell).toEqual({ tableId: 'nested-table', row: 1, column: 0 })
    expect(elementPathKey(store.selectedTableCellPath()!)).toBe('outer-div/children:nested-table/cell:1:0')
    expect([...store.selectedIds]).toEqual(['outer-div'])
  })

  it('选中嵌套表格本身清空单元格选区并保留根祖先上下文', () => {
    const store = new DesignerStore()
    store.loadTemplate(templateWithDivTable())
    const tablePath = parseElementPathKey('outer-div/children:nested-table')!
    store.setNestedSelection(tablePath)
    expect(store.nestedSelection).toEqual(tablePath)
    expect(store.tableSelection).toBeNull()
    expect(store.selectedTableCell).toBeNull()
    expect([...store.selectedIds]).toEqual(['outer-div'])
  })

  it('按嵌套路径更新属性只改嵌套表格并记一条历史，撤销恢复', () => {
    const store = new DesignerStore()
    store.loadTemplate(templateWithDivTable())
    const tablePath = parseElementPathKey('outer-div/children:nested-table')!
    expect(store.updateElementAtPath(tablePath, { dataSource: '{lines}' })).toBe(true)
    expect(store.resolvePath(tablePath)!.element.options.dataSource).toBe('{lines}')
    store.undo()
    expect(store.resolvePath(tablePath)!.element.options.dataSource).toBeUndefined()
  })
})
