// 嵌套拖放（store 层）：落点容器决定子元素归属，容器规则拒绝非法类型。
import { describe, expect, it } from 'vitest'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType, RuntimeElement, TableRow } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store.js'

function storeWithCell() {
  const store = new DesignerStore()
  const l1 = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
  const l1Path: ElementPath = { rootId: l1.id, steps: [] }
  return { store, l1, l1Path }
}

describe('嵌套拖放', () => {
  it('素材拖入区块成为 children[0]', () => {
    const { store, l1Path } = storeWithCell()
    store.addNestedElement(l1Path, { type: 'text', dropPoint: { x: 20, y: 20 } })
    const layout = store.resolvePath(l1Path)!.element
    const children = (layout.options as unknown as Record<string, unknown>).children as RuntimeElement[]
    expect(children).toHaveLength(1)
    expect(children[0]!.printElementType.type).toBe('text')
    // 区块内子元素从 (0,0) 起步
    expect(children[0]!.options.left).toBe(0)
    expect(children[0]!.options.top).toBe(0)
    expect(store.nestedSelection?.steps.at(-1)).toMatchObject({ relation: 'children', id: children[0]!.id })
  })

  it('连续加入无落点子元素时向下错开，不叠在原点', () => {
    const { store, l1Path } = storeWithCell()
    store.addNestedElement(l1Path, { type: 'text' })
    store.addNestedElement(l1Path, { type: 'text' })
    const layout = store.resolvePath(l1Path)!.element
    const children = (layout.options as unknown as Record<string, unknown>).children as RuntimeElement[]
    expect(children).toHaveLength(2)
    expect(children[0]!.options).toMatchObject({ left: 0, top: 0 })
    // 第二个元素的 top = 第一个底边（height） + 1mm 间隙
    expect(children[1]!.options.left).toBe(0)
    expect(children[1]!.options.top).toBeCloseTo((children[0]!.options.height ?? 0) + 1, 5)
  })

  it('带容器本地落点按落点摆放并钳制在容器内', () => {
    const { store, l1Path } = storeWithCell()
    store.addNestedElement(l1Path, { type: 'text', localDropPoint: { x: 20, y: 6 } })
    const layout = store.resolvePath(l1Path)!.element
    const children = (layout.options as unknown as Record<string, unknown>).children as RuntimeElement[]
    expect(children[0]!.options.left).toBe(20)
    expect(children[0]!.options.top).toBe(6)
    // 越界落点被钳到容器右下边界
    store.addNestedElement(l1Path, { type: 'text', localDropPoint: { x: 999, y: 999 } })
    const next = (layout.options as unknown as Record<string, unknown>).children as RuntimeElement[]
    expect(next[1]!.options.left).toBeCloseTo(100 - (next[1]!.options.width ?? 0), 5)
    expect(next[1]!.options.top).toBeCloseTo(50 - (next[1]!.options.height ?? 0), 5)
  })

  it('落点在子元素上时换算回父容器坐标', () => {
    const { store, l1Path } = storeWithCell()
    const first = store.addNestedElement(l1Path, { type: 'text', localDropPoint: { x: 3, y: 2 } })!
    const childPath: ElementPath = { rootId: l1Path.rootId, steps: [{ relation: 'children', id: first.id }] }
    store.addNestedElement(childPath, { type: 'text', localDropPoint: { x: 10, y: 5 } })
    const layout = store.resolvePath(l1Path)!.element
    const children = (layout.options as unknown as Record<string, unknown>).children as RuntimeElement[]
    expect(children).toHaveLength(2)
    expect(children[1]!.options.left).toBe(13)
    expect(children[1]!.options.top).toBe(7)
  })

  it('容器规则拒绝不允许的子元素（区块不收表格）', () => {
    const { store, l1Path } = storeWithCell()
    store.addNestedElement(l1Path, { type: 'table' })
    const layout = store.resolvePath(l1Path)!.element
    const children = (layout.options as unknown as Record<string, unknown>).children as unknown[] | undefined
    expect(children ?? []).toHaveLength(0)
  })

  it('表格单元格接受区块', () => {
    const store = new DesignerStore()
    const rows: TableRow[] = [{ id: 'r', type: 'data', height: 8, cells: [{ id: 'c1' }] }]
    const tb = store.addElement('table', { left: 10, top: 10, width: 60, height: 8, tableRows: rows, tableColWidths: [60] })
    const cellPath: ElementPath = { rootId: tb.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    store.addNestedElement(cellPath, { type: 'cell' as ElementType })
    const table = store.resolvePath({ rootId: tb.id, steps: [] })!.element
    const cell = table.options.tableRows![0]!.cells[0]!
    expect(cell.children).toHaveLength(1)
    expect((cell.children![0] as RuntimeElement).printElementType.type).toBe('cell')
    expect(store.nestedSelection).toMatchObject({ rootId: tb.id, steps: [{ relation: 'cell', row: 0, column: 0 }, { relation: 'children' }] })
  })

  it('表格单元格拒绝 HTML 盒子（非区块类型）', () => {
    const store = new DesignerStore()
    const rows: TableRow[] = [{ id: 'r', type: 'data', height: 8, cells: [{ id: 'c1' }] }]
    const tb = store.addElement('table', { left: 10, top: 10, width: 60, height: 8, tableRows: rows, tableColWidths: [60] })
    const cellPath: ElementPath = { rootId: tb.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    store.addNestedElement(cellPath, { type: 'htmlDiv' as ElementType })
    const table = store.resolvePath({ rootId: tb.id, steps: [] })!.element
    const cell = table.options.tableRows![0]!.cells[0]!
    expect(cell.children).toBeUndefined()
    expect(store.nestedSelection).toBeNull()
  })
})

describe('嵌套落点扣除容器对齐偏移', () => {
  it('跨容器移动后视觉位置不跳（扣两个容器的偏移差）', () => {
    const store = new DesignerStore()
    const a = store.addElement('div' as ElementType, {
      left: 0, top: 0, width: 100, height: 40, textAlign: 'center', verticalAlign: 'middle',
    })
    const b = store.addElement('div' as ElementType, {
      left: 50, top: 0, width: 100, height: 40, textAlign: 'center', verticalAlign: 'middle',
    })
    const aPath: ElementPath = { rootId: a.id, steps: [] }
    const bPath: ElementPath = { rootId: b.id, steps: [] }
    const aChild = store.addNestedElement(aPath, { type: 'cell' as ElementType })!
    Object.assign(aChild.options, { left: 10, top: 5, width: 40, height: 8 })
    const bChild = store.addNestedElement(bPath, { type: 'cell' as ElementType })!
    Object.assign(bChild.options, { left: 0, top: 0, width: 60, height: 10 })
    const aAlign = store.containerAlignOffsetAtPath(aPath)
    const bAlign = store.containerAlignOffsetAtPath(bPath)
    expect(aAlign).not.toEqual(bAlign)
    const visualBefore = a.options.left + aAlign.x + aChild.options.left
    const aChildPath: ElementPath = { rootId: a.id, steps: [{ relation: 'children', id: aChild.id }] }
    expect(store.moveElementTo(aChildPath, bPath)).not.toBeNull()
    const moved = (b.options.children as RuntimeElement[]).find(c => c.id === aChild.id)!
    expect(b.options.left + bAlign.x + moved.options.left).toBeCloseTo(visualBefore, 5)
  })

  it('表格单元格（absolute）不参与容器对齐，偏移为 0', () => {
    const store = new DesignerStore()
    const table = store.addElement('table' as ElementType, {
      left: 0, top: 0, width: 100, height: 20,
      tableColWidths: [100],
      tableRows: [{ id: 'r', type: 'data', height: 20, cells: [{ id: 'c0', children: [] }] }],
    } as never)
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    expect(store.containerAlignOffsetAtPath(cellPath)).toEqual({ x: 0, y: 0 })
  })
})
