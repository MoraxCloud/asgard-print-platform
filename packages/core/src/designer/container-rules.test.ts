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

  it('表格单元格内新建 div 只允许 1 层（存量 2 层由 contract 报 warning）', () => {
    expect(MAX_TABLE_CELL_DIV_DEPTH).toBe(1)
    expect(tableCellDivDepthExceeded(0)).toBe(false)
    expect(tableCellDivDepthExceeded(1)).toBe(true)

    // 第一个 div：允许
    expect(canPlaceContainerChild('tableCell', 'div', ['table'])).toBe(true)
    // 第二个 div（嵌在第一个 div 里）：设计器侧拒绝
    expect(canPlaceContainerChild('div', 'div', ['table', 'div'])).toBe(false)
    // div 内放 cell 不受影响
    expect(canPlaceContainerChild('div', 'cell', ['table', 'div'])).toBe(true)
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
})
