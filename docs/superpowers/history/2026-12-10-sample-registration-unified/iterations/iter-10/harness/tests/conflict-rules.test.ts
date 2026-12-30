import { describe, expect, it } from 'vitest'

import {
  canContain,
  CONTAINER_CAPABILITIES,
  CONTAINER_CHILD_WHITELIST,
  contributesToRowHeight,
  dependsOn,
  emptyOutput,
  GENERIC_CONTAINER_ELEMENTS,
  isDeprecatedModeField,
  resolveCellTextFit,
  resolveChildAddress,
  SAMPLE_DETAIL_CARRIER,
} from '../src/conflict-rules.js'
import { FLOW_ITEM_CHILD_TYPES } from '../src/flow-composite.js'

describe('冲突裁决与组合规则（§9）', () => {
  it('样品明细以 table 承载，table 与 flowList 不互相嵌套', () => {
    expect(SAMPLE_DETAIL_CARRIER).toBe('table')
    expect(canContain('table', 'flowList')).toBe(false)
    expect(canContain('flowList', 'table')).toBe(false)
    expect(canContain('table', 'cellContainer')).toBe(true)
  })

  it('不新增通用容器元素，容器能力只有 tableCell 与 flowItem', () => {
    expect(GENERIC_CONTAINER_ELEMENTS).toEqual([])
    expect(CONTAINER_CAPABILITIES).toEqual(['tableCell', 'flowItem'])
  })

  it('容器白名单按容器分别定义', () => {
    expect(CONTAINER_CHILD_WHITELIST.tableCell).toEqual(['longText', 'checkbox', 'checkboxLabel'])
    expect(CONTAINER_CHILD_WHITELIST.flowItem).toEqual(FLOW_ITEM_CHILD_TYPES)
    expect(CONTAINER_CHILD_WHITELIST.flowItem).not.toContain('checkbox')
    expect(CONTAINER_CHILD_WHITELIST.tableCell).not.toContain('barcode')
  })

  it('表格不依赖复选框，单元格容器依赖复选框，流式项独立', () => {
    expect(dependsOn('table', 'checkbox')).toBe(false)
    expect(dependsOn('cellContainer', 'checkbox')).toBe(true)
    expect(dependsOn('flowList', 'table')).toBe(false)
  })

  it('含子元素的样品格只能 clip，shrink 被忽略并记诊断', () => {
    expect(resolveCellTextFit(true, 'shrink')).toEqual({ fit: 'clip', diagnostic: 'cell.shrink-ignored-with-children' })
    expect(resolveCellTextFit(true, 'clip')).toEqual({ fit: 'clip' })
  })

  it('普通样品格可用 shrink，autoHeight 一律禁止', () => {
    expect(resolveCellTextFit(false, 'shrink')).toEqual({ fit: 'shrink' })
    expect(resolveCellTextFit(false, 'autoHeight')).toEqual({ fit: 'clip', diagnostic: 'cell.auto-height-forbidden' })
    expect(resolveCellTextFit(true, 'autoHeight')).toEqual({ fit: 'clip', diagnostic: 'cell.auto-height-forbidden' })
  })

  it('空数组各自保留语义：table 一页空网格，flow 固定空框、动态无空页', () => {
    expect(emptyOutput('table')).toEqual({ pages: 1, rows: 14, frame: true })
    expect(emptyOutput('flowList', 'fixed')).toEqual({ pages: 1, rows: 0, frame: true })
    expect(emptyOutput('flowList', 'dynamic')).toEqual({ pages: 0, rows: 0, frame: false })
  })

  it('子元素寻址：单元格用 ElementPath，流式项用复合键，禁止全局 id', () => {
    expect(resolveChildAddress({ container: 'tableCell', elementId: 'el', row: 0, col: 1, childId: 'a' })).toBe('el#0:1/a')
    expect(resolveChildAddress({ container: 'flowItem', flowId: 'f', itemIndex: 2, childId: 'a' })).toBe('fi|f|2|a')
    expect(() => resolveChildAddress({ container: 'tableCell', childId: 'a' })).toThrow()
    expect(() => resolveChildAddress({ container: 'flowItem', childId: 'a' })).toThrow()
  })

  it('tableMode 已废弃，flowLayoutMode 仍有效', () => {
    expect(isDeprecatedModeField('tableMode')).toBe(true)
    expect(isDeprecatedModeField('flowLayoutMode')).toBe(false)
  })

  it('只有文本流参与行高，绝对子元素与固定项高不撑高', () => {
    expect(contributesToRowHeight('textFlow')).toBe(true)
    expect(contributesToRowHeight('absoluteChild')).toBe(false)
    expect(contributesToRowHeight('fixedItemHeight')).toBe(false)
  })
})
