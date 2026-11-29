import { describe, expect, it } from 'vitest'
import { runInNewContext } from 'node:vm'
import {
  DYNAMIC_OPTION_KEYS,
  isDynamicOptionKey,
  validateElementScriptResult,
} from './dynamic-rules.js'

describe('动态规则目标键', () => {
  it('允许渲染属性，拒绝结构属性', () => {
    expect(isDynamicOptionKey('color')).toBe(true)
    expect(isDynamicOptionKey('visible')).toBe(true)
    expect(isDynamicOptionKey('fontSize')).toBe(true)
    expect(isDynamicOptionKey('tableRows')).toBe(false)
    expect(isDynamicOptionKey('dataSource')).toBe(false)
    expect(DYNAMIC_OPTION_KEYS).toContain('backgroundColor')
  })
})

describe('元素脚本补丁校验', () => {
  const context = { element: { id: 'tbl', type: 'table', options: {} } as never, dataRowCount: 3 }

  it('接受纯 JSON 元素与行补丁', () => {
    expect(() => validateElementScriptResult({
      visible: true,
      props: { color: '#d0021b', fontSize: 18 },
      rows: [{ index: 1, visible: false, cells: { 0: { color: '#f00' } } }],
    }, context)).not.toThrow()
  })

  it('拒绝越界行索引', () => {
    expect(() => validateElementScriptResult({ rows: [{ index: 99, visible: false }] }, context))
      .toThrow(/行索引/)
  })

  it('拒绝函数属性', () => {
    expect(() => validateElementScriptResult({ props: { color: () => '#f00' } }, context))
      .toThrow(/纯 JSON/)
  })

  it('拒绝未知补丁字段', () => {
    expect(() => validateElementScriptResult({ visble: true }, context))
      .toThrow(/未知字段/)
  })

  it('拒绝非对象单元格补丁', () => {
    expect(() => validateElementScriptResult({ rows: [{ index: 0, cells: { 0: '#f00' } }] }, context))
      .toThrow(/单元格补丁/)
  })

  it('拒绝未知单元格属性', () => {
    expect(() => validateElementScriptResult({ rows: [{ index: 0, cells: { 0: { content: 'x' } } }] }, context))
      .toThrow(/单元格属性/)
  })

  it('接受跨 realm 的纯 JSON 对象', () => {
    const patch = runInNewContext("({ visible: true, props: { color: '#f00' } })")
    expect(() => validateElementScriptResult(patch, context)).not.toThrow()
  })

  it('拒绝错误类型的元素与单元格属性', () => {
    expect(() => validateElementScriptResult({ props: { fontSize: '18' } }, context))
      .toThrow(/fontSize/)
    expect(() => validateElementScriptResult({ rows: [{ index: 0, cells: { 0: { wordWrap: 'yes' } } }] }, context))
      .toThrow(/wordWrap/)
  })
})
