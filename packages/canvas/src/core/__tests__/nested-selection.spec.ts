import { describe, expect, it } from 'vitest'
import { elementPathKey, parseElementPathKey } from '@worm-print-platform/core'
import type { TemplateData } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store.js'

// l1(区块) > l2(区块) > t1(文本)：两层区块嵌套
function pageWithNestedCellAndText(): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait', unit: 'mm',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    elements: [
      { id: 'l1', type: 'cell', options: { left: 10, top: 10, width: 100, height: 50, children: [
        { id: 'l2', type: 'cell', options: { left: 12, top: 12, width: 90, height: 40, children: [
          { id: 't1', type: 'text', options: { left: 0, top: 0, width: 40, height: 8, formatter: 'x' } },
        ] } },
      ] } },
    ],
  } as unknown as TemplateData
}

const NESTED_PATH = 'l1/children:l2/children:t1'
const parsePath = (key: string) => parseElementPathKey(key)!

function storeWithNested() {
  const store = new DesignerStore()
  store.loadTemplate(pageWithNestedCellAndText())
  return store
}

describe('嵌套选择', () => {
  it('选中嵌套元素时根祖先仍在 selectedIds', () => {
    const store = storeWithNested()
    store.setNestedSelection(parsePath(NESTED_PATH))
    expect(store.nestedSelection?.steps.map((s) => (s.relation === 'cell' ? '' : s.id))).toEqual(['l2', 't1'])
    expect([...store.selectedIds]).toEqual(['l1'])
  })

  it('表格选择与嵌套选择互斥', () => {
    const store = storeWithNested()
    store.setNestedSelection(parsePath(NESTED_PATH))
    store.setTableSelection({ elementId: 'tb', r1: 0, c1: 0, r2: 0, c2: 0 })
    expect(store.nestedSelection).toBeNull()
  })

  it('表格单元格路径可选中：记录单元格选区，根元素仍在 selectedIds', () => {
    const store = new DesignerStore()
    store.loadTemplate({
      paperSize: 'A4', orientation: 'portrait', unit: 'mm',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      elements: [{
        id: 'tb', type: 'table', printElementType: { type: 'table' },
        options: {
          left: 10, top: 10, width: 100, height: 20, tableColWidths: [50, 50],
          tableRows: [{ id: 'r0', type: 'data', height: 20, cells: [{ id: 'c0' }, { id: 'c1', children: [] }] }],
        },
      }],
    } as unknown as TemplateData)
    const path = parsePath('tb/cell:0:1')
    store.setNestedSelection(path)
    expect(elementPathKey(store.nestedSelection!)).toBe('tb/cell:0:1')
    expect(store.selectedTableCell).toEqual({ tableId: 'tb', row: 0, column: 1 })
    expect(store.tableSelection).toEqual({ elementId: 'tb', r1: 0, c1: 1, r2: 0, c2: 1 })
    expect([...store.selectedIds]).toEqual(['tb'])
  })

  it('不存在的单元格路径不会覆盖选中', () => {
    const store = storeWithNested()
    store.setNestedSelection(parsePath(NESTED_PATH))
    store.setNestedSelection(parsePath('tb/cell:9:9'))
    expect(store.nestedSelection).toBeNull()
    expect([...store.selectedIds]).toEqual(['l1'])
  })

  it('撤销与切页清空嵌套选择', () => {
    const store = storeWithNested()
    store.setNestedSelection(parsePath(NESTED_PATH))
    store.undo()
    expect(store.nestedSelection).toBeNull()
  })

  it('路径失效时 resolveSelection 返回 null', () => {
    const store = storeWithNested()
    store.setNestedSelection(parsePath(NESTED_PATH))
    // 用结构删除入口制造路径失效（结构字段 children 已禁止经 updateElementAtPath 写入，R9）
    const ok = store.removeElementAtPath(parsePath('l1/children:l2'))
    expect(ok).toBe(true)
    expect(store.resolveSelection()).toBeNull()
  })

  it('updateElementAtPath 改的是嵌套目标而非根元素', () => {
    const store = storeWithNested()
    const path = parsePath(NESTED_PATH)
    expect(store.updateElementAtPath(path, { formatter: '新值' })).toBe(true)
    const json = JSON.parse(store.getTemplateJson()) as TemplateData
    const root = json.elements![0] as unknown as { options: { children: Array<{ options: { children: Array<{ options: { formatter?: string } }> } }> } }
    expect(root.options.children[0]!.options.children[0]!.options.formatter).toBe('新值')
  })

  it('嵌套路径 live 覆盖在提交前不改模板，提交后一条历史可撤销', () => {
    const store = storeWithNested()
    const path = parsePath(NESTED_PATH)
    const key = 'l1/children:l2/children:t1'
    store.livePatchAtPath(path, { left: 12.5, top: 3 })
    expect(store.nestedLiveOptions(key)).toMatchObject({ left: 12.5, top: 3 })
    expect(store.resolvePath(path)!.element.options.left).toBe(0)
    store.commitLiveAtPath()
    expect(store.nestedLiveOptions(key)).toBeUndefined()
    expect(store.resolvePath(path)!.element.options).toMatchObject({ left: 12.5, top: 3 })
    store.undo()
    expect(store.resolvePath(path)!.element.options.left).toBe(0)
  })

  it('discardLive 丢弃嵌套 live 覆盖', () => {
    const store = storeWithNested()
    const path = parsePath(NESTED_PATH)
    store.livePatchAtPath(path, { left: 9 })
    store.discardLive()
    expect(store.nestedLiveOptions('l1/children:l2/children:t1')).toBeUndefined()
    expect(store.resolvePath(path)!.element.options.left).toBe(0)
  })

  it('selectedTableCellPath：单格返回单元格，多选返回 null', () => {
    const store = new DesignerStore()
    store.loadTemplate({
      paperSize: 'A4', orientation: 'portrait', unit: 'mm',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      elements: [{
        id: 'tb', type: 'table', printElementType: { type: 'table' },
        options: {
          left: 10, top: 10, width: 100, height: 20, tableColWidths: [50, 50],
          tableRows: [{ id: 'r0', type: 'data', height: 20, cells: [{ id: 'c0' }, { id: 'c1' }] }],
        },
      }],
    } as unknown as TemplateData)
    store.setTableSelection({ elementId: 'tb', r1: 0, c1: 0, r2: 0, c2: 0 })
    expect(elementPathKey(store.selectedTableCellPath()!)).toBe('tb/cell:0:0')
    store.setTableSelection({ elementId: 'tb', r1: 0, c1: 0, r2: 0, c2: 1 })
    expect(store.selectedTableCellPath()).toBeNull()
  })

  it('selectedTableCellPath 回退嵌套路径，nearestTableCellPath 取最近单元格前缀', () => {
    const store = new DesignerStore()
    store.loadTemplate({
      paperSize: 'A4', orientation: 'portrait', unit: 'mm',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      elements: [{
        id: 'tb', type: 'table', printElementType: { type: 'table' },
        options: {
          left: 10, top: 10, width: 100, height: 20, tableColWidths: [50, 50],
          tableRows: [{ id: 'r0', type: 'data', height: 20, cells: [{
            id: 'c0',
            children: [{ id: 't1', type: 'text', options: { left: 0, top: 0, width: 10, height: 5 } }],
          }] }],
        },
      }],
    } as unknown as TemplateData)
    const textPath = parsePath('tb/cell:0:0/children:t1')
    expect(elementPathKey(store.nearestTableCellPath(textPath)!)).toBe('tb/cell:0:0')
    store.setNestedSelection(textPath)
    expect(store.tableSelection).toBeNull()
    expect(elementPathKey(store.selectedTableCellPath()!)).toBe('tb/cell:0:0')
    store.setNestedSelection(null)
    expect(store.selectedTableCellPath()).toBeNull()
    expect(store.nearestTableCellPath({ rootId: 'tb', steps: [] })).toBeNull()
  })
})
