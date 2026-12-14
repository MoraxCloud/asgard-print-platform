// 嵌套拖放（store 层）：落点容器决定子元素归属，容器规则拒绝非法类型。
import { describe, expect, it } from 'vitest'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType, RuntimeElement, TableRow } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store.js'

function storeWithLayout() {
  const store = new DesignerStore()
  const l1 = store.addElement('layoutContainer' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
  const l1Path: ElementPath = { rootId: l1.id, steps: [] }
  return { store, l1, l1Path }
}

describe('嵌套拖放', () => {
  it('素材拖入布局容器成为 children[0]', () => {
    const { store, l1Path } = storeWithLayout()
    store.addNestedElement(l1Path, { type: 'text', dropPoint: { x: 20, y: 20 } })
    const layout = store.resolvePath(l1Path)!.element
    const children = (layout.options as unknown as Record<string, unknown>).children as RuntimeElement[]
    expect(children).toHaveLength(1)
    expect(children[0]!.printElementType.type).toBe('text')
    // 本地坐标相对容器内框，且被钳制在容器内
    expect(children[0]!.options.left).toBeGreaterThanOrEqual(0)
    expect(children[0]!.options.top).toBeGreaterThanOrEqual(0)
    expect(children[0]!.options.left! + children[0]!.options.width!).toBeLessThanOrEqual(100)
    expect(store.nestedSelection?.steps.at(-1)).toMatchObject({ relation: 'children', id: children[0]!.id })
  })

  it('容器规则拒绝不允许的子元素（布局容器不收表格）', () => {
    const { store, l1Path } = storeWithLayout()
    store.addNestedElement(l1Path, { type: 'table' })
    const layout = store.resolvePath(l1Path)!.element
    expect((layout.options as unknown as Record<string, unknown>).children).toBeUndefined()
  })

  it('表格单元格接受循环容器', () => {
    const store = new DesignerStore()
    const rows: TableRow[] = [{ id: 'r', type: 'data', height: 8, cells: [{ id: 'c1' }] }]
    const tb = store.addElement('table', { left: 10, top: 10, width: 60, height: 8, tableRows: rows, tableColWidths: [60] })
    const cellPath: ElementPath = { rootId: tb.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    store.addNestedElement(cellPath, { type: 'loopContainer' as ElementType })
    const table = store.resolvePath({ rootId: tb.id, steps: [] })!.element
    const cell = table.options.tableRows![0]!.cells[0]!
    expect(cell.children).toHaveLength(1)
    expect((cell.children![0] as RuntimeElement).printElementType.type).toBe('loopContainer')
    expect(store.nestedSelection).toMatchObject({ rootId: tb.id, steps: [{ relation: 'cell', row: 0, column: 0 }, { relation: 'children' }] })
  })
})
