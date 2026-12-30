import { describe, expect, it } from 'vitest'

import { isCellChildType, TABLE_CELL_CHILD_TYPES, validateCellChildren } from '../src/cell-contract.js'

const box = { width: 56, height: 18 }
const child = { id: 'c1', type: 'longText', left: 0, top: 0, width: 56, height: 18 }

describe('单元格容器契约与体检（§7.7、§11.4）', () => {
  it('白名单内且未越界的 children 通过', () => {
    expect(validateCellChildren([
      child,
      { id: 'c2', type: 'checkbox', left: 0, top: 0, width: 5, height: 5 },
      { id: 'c3', type: 'checkboxLabel', left: 5, top: 0, width: 20, height: 5 },
    ], box)).toEqual([])
  })

  it('白名单外类型报 error', () => {
    const diagnostics = validateCellChildren([{ ...child, type: 'barcode' }], box)
    expect(diagnostics).toContainEqual(expect.objectContaining({ level: 'error', code: 'cell-child.type-not-allowed' }))
  })

  it('重复 childId 报 error', () => {
    const diagnostics = validateCellChildren([child, { ...child, type: 'checkbox' }], box)
    expect(diagnostics).toContainEqual(expect.objectContaining({ level: 'error', code: 'cell-child.duplicate-id' }))
  })

  it('越界坐标报 warning（x、y 各一条）', () => {
    const diagnostics = validateCellChildren([{ ...child, left: 50, width: 8, top: 15, height: 5 }], box)
    expect(diagnostics.filter(item => item.code === 'cell-child.out-of-bounds').map(item => item.level)).toEqual(['warning', 'warning'])
  })

  it('children 不允许递归', () => {
    const diagnostics = validateCellChildren([{ ...child, children: [{ ...child, id: 'nested' }] }], box)
    expect(diagnostics).toContainEqual(expect.objectContaining({ level: 'error', code: 'cell-child.nested-children' }))
  })

  it('类型闸门与白名单逐字一致', () => {
    expect(TABLE_CELL_CHILD_TYPES).toEqual(['longText', 'checkbox', 'checkboxLabel'])
    expect(isCellChildType('checkbox')).toBe(true)
    expect(isCellChildType('barcode')).toBe(false)
  })
})
