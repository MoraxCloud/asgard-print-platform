import { describe, expect, it } from 'vitest'
import {
  CONTAINER_LEAF_TYPES,
  TABLE_CELL_CHILD_TYPES,
  DIV_CHILD_TYPES,
  CELL_CHILD_TYPES,
  MAX_DIV_DEPTH,
  MAX_CELL_DEPTH,
  MAX_SCHEMA_DEPTH,
  MAX_TABLE_CELL_DIV_DEPTH,
  canPlaceContainerChild,
  containerChildRejection,
  divDepthExceeded,
  tableCellDivDepthExceeded,
  cellDepthExceeded,
} from './container-rules.js'

describe('container rules', () => {
  it('叶子白名单恰好是十类', () => {
    expect([...CONTAINER_LEAF_TYPES].sort()).toEqual(
      ['barcode', 'checkboxLabel', 'hline', 'image', 'longText', 'oval', 'qrcode', 'rect', 'text', 'vline'],
    )
  })

  it('宿主允许子级符合统一布局规则', () => {
    expect(TABLE_CELL_CHILD_TYPES).toContain('div')
    expect(TABLE_CELL_CHILD_TYPES).toContain('cell')
    expect(TABLE_CELL_CHILD_TYPES).not.toContain('loopContainer')
    expect(TABLE_CELL_CHILD_TYPES).not.toContain('layoutContainer')
    expect(TABLE_CELL_CHILD_TYPES).not.toContain('table')

    expect([...DIV_CHILD_TYPES].sort()).toEqual(['cell', 'div'])
    expect(CELL_CHILD_TYPES).toEqual(CONTAINER_LEAF_TYPES)
    expect(MAX_DIV_DEPTH).toBe(2)
    expect(MAX_CELL_DEPTH).toBe(1)
    expect(MAX_SCHEMA_DEPTH).toBe(4)
  })

  it('div 祖先链最多 2 层；div 内只允许 cell 与子 div', () => {
    expect(divDepthExceeded(0)).toBe(false)
    expect(divDepthExceeded(1)).toBe(false)
    expect(divDepthExceeded(2)).toBe(true)

    expect(canPlaceContainerChild('div', 'div', ['div'])).toBe(true)
    expect(canPlaceContainerChild('div', 'div', ['div', 'div'])).toBe(false)
    expect(canPlaceContainerChild('div', 'cell', ['div', 'div'])).toBe(true)
    expect(canPlaceContainerChild('div', 'text', ['div'])).toBe(false)
  })

  it('表格单元格内最多 2 层 div（与 div 通用上限一致）', () => {
    expect(MAX_TABLE_CELL_DIV_DEPTH).toBe(2)
    expect(tableCellDivDepthExceeded(0)).toBe(false)
    expect(tableCellDivDepthExceeded(1)).toBe(false)
    expect(tableCellDivDepthExceeded(2)).toBe(true)

    // 第一个 div：允许
    expect(canPlaceContainerChild('tableCell', 'div', ['table'])).toBe(true)
    // 第二个 div（嵌在第一个 div 里）：允许
    expect(canPlaceContainerChild('div', 'div', ['table', 'div'])).toBe(true)
    // 第三个 div：拒绝
    expect(canPlaceContainerChild('div', 'div', ['table', 'div', 'div'])).toBe(false)
    // div 内放 cell 不受影响
    expect(canPlaceContainerChild('div', 'cell', ['table', 'div'])).toBe(true)
    // 最深合法路径：表格单元格 → div(1) → div(2) → cell → 叶子
    expect(canPlaceContainerChild('cell', 'checkboxLabel', ['table', 'div', 'div', 'cell'])).toBe(true)
    // 页面级 div 仍是 2 层上限，不被表格规则误伤
    expect(canPlaceContainerChild('div', 'div', ['div'])).toBe(true)
  })

  it('cell 内禁止再嵌任何容器（div/cell/table）', () => {
    expect(cellDepthExceeded(0)).toBe(false)
    expect(cellDepthExceeded(1)).toBe(true)

    expect(canPlaceContainerChild('cell', 'text', ['cell'])).toBe(true)
    expect(canPlaceContainerChild('cell', 'checkboxLabel', ['div', 'div', 'cell'])).toBe(true)
    expect(canPlaceContainerChild('cell', 'cell', ['cell'])).toBe(false)
    expect(canPlaceContainerChild('cell', 'div', ['cell'])).toBe(false)
    expect(canPlaceContainerChild('cell', 'html', ['cell'])).toBe(false)
    expect(canPlaceContainerChild('cell', 'table', ['cell'])).toBe(false)
  })

  it('拒绝原因区分类型、表格单元格上限、div 上限与 cell 上限', () => {
    expect(containerChildRejection('tableCell', 'div', ['table'])).toBeNull()
    expect(containerChildRejection('div', 'div', ['table', 'div'])).toBeNull()
    expect(containerChildRejection('div', 'div', ['table', 'div', 'div'])).toBe('table-cell-div-limit')
    expect(containerChildRejection('div', 'div', ['div'])).toBeNull()
    expect(containerChildRejection('div', 'div', ['div', 'div'])).toBe('div-depth-limit')
    expect(containerChildRejection('div', 'text', ['div'])).toBe('type-not-allowed')
    expect(containerChildRejection('cell', 'div', ['cell'])).toBe('type-not-allowed')
    expect(containerChildRejection('cell', 'cell', ['cell'])).toBe('type-not-allowed')
    // canPlaceContainerChild 与原因查询保持同一判据
    const cases: Array<[Parameters<typeof canPlaceContainerChild>[0], string, string[]]> = [
      ['tableCell', 'div', ['table']],
      ['div', 'div', ['table', 'div']],
      ['div', 'div', ['table', 'div', 'div']],
      ['div', 'div', ['div']],
      ['div', 'div', ['div', 'div']],
      ['div', 'cell', ['div', 'div']],
      ['div', 'text', ['div']],
      ['cell', 'text', ['cell']],
      ['cell', 'div', ['cell']],
    ]
    for (const [host, childType, ancestors] of cases) {
      expect(canPlaceContainerChild(host, childType, ancestors))
        .toBe(containerChildRejection(host, childType, ancestors) === null)
    }
  })
})
