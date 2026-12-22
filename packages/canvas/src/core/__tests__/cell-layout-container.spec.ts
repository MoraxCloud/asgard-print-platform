import { beforeEach, describe, expect, it } from 'vitest'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import type { ElementPath } from '@worm-print-platform/core'
import { DesignerStore } from '../store'

function cellChildren(store: DesignerStore, tableId: string, row = 0, column = 0): RuntimeElement[] {
  const table = store.elements.find(el => el.id === tableId)!
  const cell = table.options.tableRows?.[row]?.cells?.[column] as { children?: RuntimeElement[] } | undefined
  return cell?.children ?? []
}

describe('DesignerStore：单元格首个布局容器', () => {
  let store: DesignerStore
  let tableId: string
  let cellPath: ElementPath

  beforeEach(() => {
    store = new DesignerStore()
    const table = store.addElement('table', { left: 5, top: 5 })
    tableId = table.id
    cellPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
  })

  it('创建首个 div：四个几何为 0、padding 保持出厂 0、其余 options 为出厂默认', () => {
    const result = store.addLayoutContainerToCell(cellPath)!
    expect(result).not.toBeNull()
    const children = cellChildren(store, tableId)
    expect(children).toHaveLength(1)
    const div = children[0]!
    expect(div.id).toBe(result.element.id)
    expect(div.options).toMatchObject({
      left: 0, top: 0, width: 0, height: 0, padding: 0,
      direction: 'row', columns: 0, gapX: 1, wrap: true, overflow: 'hidden',
    })
    expect(div.options.children).toEqual([])
    expect(store.nestedSelection).toEqual(result.path)
    for (const key of ['left', 'top', 'width', 'height'] as const) {
      expect(typeof div.options[key]).toBe('number')
    }
  })

  it('已有叶子元素时追加而非覆盖', () => {
    store.addNestedElement(cellPath, { type: 'text' })
    expect(cellChildren(store, tableId)).toHaveLength(1)
    expect(store.addLayoutContainerToCell(cellPath)).not.toBeNull()
    const children = cellChildren(store, tableId)
    expect(children).toHaveLength(2)
    expect(children[0]!.printElementType?.type).toBe('text')
    expect(children[1]!.printElementType?.type).toBe('div')
  })

  it('只记一条历史：撤销一次即整体移除', () => {
    store.addLayoutContainerToCell(cellPath)
    expect(cellChildren(store, tableId)).toHaveLength(1)
    store.undo()
    expect(cellChildren(store, tableId)).toHaveLength(0)
  })

  it('已有 div 时拒绝，且不新增历史', () => {
    store.addLayoutContainerToCell(cellPath)
    expect(store.cellLayoutAddRejection(cellPath)).toBe('has-div')
    expect(store.addLayoutContainerToCell(cellPath)).toBeNull()
    expect(cellChildren(store, tableId)).toHaveLength(1)
    store.undo()
    expect(cellChildren(store, tableId)).toHaveLength(0)
  })

  it('锁定表格、合并从属格与无效路径都拒绝且不写历史', () => {
    const table = store.elements.find(el => el.id === tableId)!
    table.options.locked = true
    expect(store.cellLayoutAddRejection(cellPath)).toBe('locked')
    expect(store.addLayoutContainerToCell(cellPath)).toBeNull()
    table.options.locked = false

    const cell = table.options.tableRows?.[0]?.cells?.[0] as { merged?: boolean } | undefined
    if (cell) cell.merged = true
    expect(store.cellLayoutAddRejection(cellPath)).toBe('merged')
    expect(store.addLayoutContainerToCell(cellPath)).toBeNull()

    expect(store.cellLayoutAddRejection({ rootId: 'missing', steps: [] })).toBe('invalid-path')
    expect(store.addLayoutContainerToCell({ rootId: 'missing', steps: [] })).toBeNull()
    expect(cellChildren(store, tableId)).toHaveLength(0)
  })
})
