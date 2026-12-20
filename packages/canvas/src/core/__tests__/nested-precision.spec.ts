// @vitest-environment happy-dom
// R6 精确操作：嵌套元素几何先钳进父容器内容盒（扣除 contentPadding），
// 属性台越界 mm 不写回模板（标红 warning 由视图层负责），一次手势一条撤销。
import { describe, expect, it } from 'vitest'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store'

function makeNested() {
  const store = new DesignerStore()
  const parent = store.addElement('div' as ElementType, {
    left: 10, top: 10, width: 50, height: 30,
    contentPaddingLeft: 2, contentPaddingRight: 2, contentPaddingTop: 2, contentPaddingBottom: 2,
  })
  const parentPath: ElementPath = { rootId: parent.id, steps: [] }
  const child = store.addNestedElement(parentPath, {
    type: 'cell' as never,
    // addNestedElement 不接受 options 覆盖，下面直接改
  })!
  child.options.width = 10
  child.options.height = 5
  child.options.left = 0
  child.options.top = 0
  const childPath: ElementPath = { rootId: parent.id, steps: [{ relation: 'children', id: child.id }] }
  return { store, parent, child, parentPath, childPath }
}

describe('嵌套精确操作', () => {
  it('嵌套子元素写回坐标时钳进父容器内容盒（扣除 contentPadding）', () => {
    const { store, childPath, child } = makeNested()
    // 拖到远超父容器右下：left 上限 = 50 - 2(右padding) - 10(自身宽) = 38；top 上限 = 30 - 2 - 5 = 23
    store.livePatchAtPath(childPath, { left: 100, top: 100, width: 10, height: 5 })
    store.commitLiveAtPath()
    expect(child.options.left).toBe(38)
    expect(child.options.top).toBe(23)
  })

  it('嵌套子元素坐标不为负，钳到父内容盒左上角', () => {
    const { store, childPath, child } = makeNested()
    store.livePatchAtPath(childPath, { left: -20, top: -20, width: 10, height: 5 })
    store.commitLiveAtPath()
    expect(child.options.left).toBe(2) // 左 padding
    expect(child.options.top).toBe(2)
  })

  it('表格单元格内子元素写回坐标时钳进单元格内容盒（内容宽×内容高）', () => {
    const store = new DesignerStore()
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, width: 60, height: 20,
      tableColWidths: [40, 20],
      tableRows: [{ id: 'r', type: 'data', height: 15, cells: [
        { id: 'c00', formatter: '', children: [] },
        { id: 'c01', formatter: '' },
      ] }],
    } as never)
    const childPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }, { relation: 'children', id: 'x' }] }
    // 直接把子元素放进单元格 children（addNestedElement 对 cell 步路径支持有限）
    const cell = table.options.tableRows![0]!.cells[0]!
    cell.children = [{ id: 'x', printElementType: { type: 'text' }, options: { left: 0, top: 0, width: 10, height: 5 } }]
    store.livePatchAtPath(childPath, { left: 100, top: 100, width: 10, height: 5 })
    store.commitLiveAtPath()
    // 列宽 40、行高 15，默认内边距 1：内容盒 38×13 → left 上限 38-10=28，top 上限 13-5=8
    expect(cell.children[0].options.left).toBe(28)
    expect(cell.children[0].options.top).toBe(8)
  })

  it('一次手势（多次 livePatch + 一次 commit）只记一条撤销', () => {
    const { store, childPath } = makeNested()
    store.livePatchAtPath(childPath, { left: 5, top: 5, width: 10, height: 5 })
    store.livePatchAtPath(childPath, { left: 8, top: 8, width: 10, height: 5 })
    store.livePatchAtPath(childPath, { left: 12, top: 12, width: 10, height: 5 })
    store.commitLiveAtPath()
    // 多次 livePatch 只产生一条历史：一次 undo 即回到手势前坐标（undo 替换 pages，需重新解析）
    store.undo()
    expect(store.resolvePath(childPath)!.element.options.left).toBe(0)
    expect(store.resolvePath(childPath)!.element.options.top).toBe(0)
  })
})
