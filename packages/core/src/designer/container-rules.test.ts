import { describe, expect, it } from 'vitest'
import {
  CONTAINER_LEAF_TYPES,
  TABLE_CELL_CHILD_TYPES,
  CELL_CHILD_TYPES,
  canPlaceContainerChild,
  cellDepthExceeded,
} from './container-rules.js'

describe('container rules', () => {
  it('叶子白名单恰好是十类', () => {
    expect([...CONTAINER_LEAF_TYPES].sort()).toEqual(
      ['barcode', 'checkboxLabel', 'hline', 'image', 'longText', 'oval', 'qrcode', 'rect', 'text', 'vline'],
    )
  })
  it('表格单元格与区块只允许叶子与区块', () => {
    expect(TABLE_CELL_CHILD_TYPES).toContain('cell')
    expect(TABLE_CELL_CHILD_TYPES).not.toContain('loopContainer')
    expect(TABLE_CELL_CHILD_TYPES).not.toContain('layoutContainer')
    expect(TABLE_CELL_CHILD_TYPES).not.toContain('table')
    expect(CELL_CHILD_TYPES).toEqual(TABLE_CELL_CHILD_TYPES)
  })
  it('区块嵌套深度：第 2 个区块祖先内拒绝再嵌', () => {
    expect(cellDepthExceeded(0)).toBe(false)
    expect(cellDepthExceeded(1)).toBe(false)
    expect(cellDepthExceeded(2)).toBe(true)
    expect(canPlaceContainerChild('cell', 'cell', [])).toBe(true)
    expect(canPlaceContainerChild('cell', 'cell', ['cell'])).toBe(true)
    expect(canPlaceContainerChild('cell', 'cell', ['cell', 'cell'])).toBe(false)
  })
  it('html/table 不能进入容器宿主', () => {
    expect(canPlaceContainerChild('cell', 'html', [])).toBe(false)
    expect(canPlaceContainerChild('cell', 'table', [])).toBe(false)
  })
})
