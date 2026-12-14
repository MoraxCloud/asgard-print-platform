import { describe, expect, it } from 'vitest'
import {
  CONTAINER_LEAF_TYPES,
  TABLE_CELL_CHILD_TYPES,
  LAYOUT_CONTAINER_CHILD_TYPES,
  LOOP_ITEM_CHILD_TYPES,
  canPlaceContainerChild,
  containerDepthExceeded,
} from './container-rules.js'

describe('container rules', () => {
  it('叶子白名单恰好是十类', () => {
    expect([...CONTAINER_LEAF_TYPES].sort()).toEqual(
      ['barcode', 'checkboxLabel', 'hline', 'image', 'longText', 'oval', 'qrcode', 'rect', 'text', 'vline'],
    )
  })
  it('表格单元格只允许 loopContainer 作为容器子树', () => {
    expect(TABLE_CELL_CHILD_TYPES).toContain('loopContainer')
    expect(TABLE_CELL_CHILD_TYPES).not.toContain('layoutContainer')
    expect(TABLE_CELL_CHILD_TYPES).not.toContain('table')
  })
  it('布局容器允许循环容器，循环项模板不允许任何容器', () => {
    expect(LAYOUT_CONTAINER_CHILD_TYPES).toContain('loopContainer')
    expect(LOOP_ITEM_CHILD_TYPES).not.toContain('loopContainer')
    expect(LOOP_ITEM_CHILD_TYPES).not.toContain('layoutContainer')
  })
  it('固定深度：布局>循环允许，循环>循环与布局>布局拒绝', () => {
    expect(containerDepthExceeded('loopContainer', ['layoutContainer'])).toBe(false)
    expect(containerDepthExceeded('loopContainer', ['loopContainer'])).toBe(true)
    expect(containerDepthExceeded('layoutContainer', ['layoutContainer'])).toBe(true)
  })
  it('html/table 不能进入任何容器宿主', () => {
    expect(canPlaceContainerChild('cell', 'html', [])).toBe(false)
    expect(canPlaceContainerChild('layout', 'table', [])).toBe(false)
  })
})
