import { describe, expect, it } from 'vitest'

import {
  createSelectionState,
  resolvePath,
  resolvePropertyPanelTarget,
  selectCellChild,
  selectTableCell,
  selectTopLevelElement,
} from '../src/cell-addressing.js'
import type { ElementNode } from '../src/cell-addressing.js'

const root: ElementNode = {
  id: 'table-1',
  type: 'table',
  cells: [
    { r: 0, c: 0, children: [{ id: 'child-a', type: 'text', label: 'cell-0-0' }] },
    { r: 1, c: 1, children: [{ id: 'child-a', type: 'text', label: 'cell-1-1' }] },
  ],
}

describe('ElementPath 寻址（§7.2）', () => {
  it('顶层元素只带 elementId', () => {
    const result = resolvePath(root, { elementId: 'table-1' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.element.id).toBe('table-1')
    expect(result.cell).toBeUndefined()
    expect(result.child).toBeUndefined()
  })

  it('单元格路径使用 0 基行列', () => {
    const result = resolvePath(root, { elementId: 'table-1', cell: { r: 1, c: 1 } })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.cell).toMatchObject({ r: 1, c: 1 })
    expect(result.child).toBeUndefined()
  })

  it('子元素路径必须同时带 cell 与 childId', () => {
    const result = resolvePath(root, { elementId: 'table-1', cell: { r: 1, c: 1 }, childId: 'child-a' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.child?.label).toBe('cell-1-1')
  })

  it('跨格重复 childId 靠 cell 坐标区分，禁止全局按 id 定位', () => {
    const first = resolvePath(root, { elementId: 'table-1', cell: { r: 0, c: 0 }, childId: 'child-a' })
    const second = resolvePath(root, { elementId: 'table-1', cell: { r: 1, c: 1 }, childId: 'child-a' })
    expect(first.ok && first.child?.label).toBe('cell-0-0')
    expect(second.ok && second.child?.label).toBe('cell-1-1')

    const global = resolvePath(root, { elementId: 'table-1', childId: 'child-a' })
    expect(global).toMatchObject({ ok: false, code: 'path.invalid' })
  })

  it('元素、单元格、子元素缺失分别给出明确错误', () => {
    expect(resolvePath(root, { elementId: 'missing' })).toMatchObject({ ok: false, code: 'path.element-not-found' })
    expect(resolvePath(root, { elementId: 'table-1', cell: { r: 9, c: 9 } })).toMatchObject({ ok: false, code: 'path.cell-not-found' })
    expect(resolvePath(root, { elementId: 'table-1', cell: { r: 0, c: 0 }, childId: 'missing' })).toMatchObject({ ok: false, code: 'path.child-not-found' })
  })
})

describe('选中态正交字段（§7.2）', () => {
  it('选中子元素清空 selectedIds 与 tableSelection', () => {
    const before = selectTableCell(createSelectionState(), { r: 1, c: 1 })
    const after = selectCellChild(before, { elementId: 'table-1', r: 1, c: 1, childId: 'child-a' })
    expect(after.selectedIds).toEqual([])
    expect(after.tableSelection).toBeNull()
    expect(after.cellChildSelection).toEqual({ elementId: 'table-1', r: 1, c: 1, childId: 'child-a' })
  })

  it('选中顶层元素清空 cellChildSelection', () => {
    const before = selectCellChild(createSelectionState(), { elementId: 'table-1', r: 0, c: 0, childId: 'child-a' })
    const after = selectTopLevelElement(before, 'text-1')
    expect(after.selectedIds).toEqual(['text-1'])
    expect(after.cellChildSelection).toBeNull()
  })

  it('选中单元格清空 cellChildSelection 与 selectedIds', () => {
    const before = selectCellChild(createSelectionState(), { elementId: 'table-1', r: 0, c: 0, childId: 'child-a' })
    const after = selectTableCell(before, { r: 2, c: 3 })
    expect(after.selectedIds).toEqual([])
    expect(after.cellChildSelection).toBeNull()
    expect(after.tableSelection).toEqual({ r: 2, c: 3 })
  })

  it('子元素 id 永远不写进 selectedIds', () => {
    const after = selectCellChild(createSelectionState(), { elementId: 'table-1', r: 0, c: 0, childId: 'child-a' })
    expect(after.selectedIds).not.toContain('child-a')
  })

  it('属性台判定顺序：子元素 → 单元格 → 顶层元素 → 页面', () => {
    expect(resolvePropertyPanelTarget({ selectedIds: ['text-1'], tableSelection: { r: 1, c: 1 }, cellChildSelection: { elementId: 'table-1', r: 1, c: 1, childId: 'child-a' } })).toBe('cell-child')
    expect(resolvePropertyPanelTarget({ selectedIds: ['text-1'], tableSelection: { r: 1, c: 1 }, cellChildSelection: null })).toBe('table')
    expect(resolvePropertyPanelTarget({ selectedIds: ['text-1'], tableSelection: null, cellChildSelection: null })).toBe('element')
    expect(resolvePropertyPanelTarget(createSelectionState())).toBe('page')
  })
})
