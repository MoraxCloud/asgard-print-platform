import { describe, expect, it } from 'vitest'
import { cellLayoutRejectionReason, scopeAddRejectionReason } from '../scope-reasons'
import type { CellLayoutRejection, ScopeAddRejection } from '../../core/store'

describe('scope-reasons', () => {
  it('首层布局容器拒绝原因映射到文案 key', () => {
    const cases: Array<[CellLayoutRejection, string]> = [
      ['invalid-path', 'canvas.scopeInvalidTarget'],
      ['locked', 'canvas.scopeLockedCell'],
      ['merged', 'canvas.scopeMergedCell'],
      ['has-div', 'canvas.scopeMaxTableCellDiv'],
    ]
    for (const [rejection, key] of cases) expect(cellLayoutRejectionReason(rejection).key).toBe(key)
  })

  it('作用域新增拒绝原因按宿主区分类型不允许', () => {
    expect(scopeAddRejectionReason('type-not-allowed', 'div').key).toBe('canvas.scopeDivOnlyAccepts')
    expect(scopeAddRejectionReason('type-not-allowed', 'cell').key).toBe('canvas.scopeCellOnlyLeaves')
    expect(scopeAddRejectionReason('type-not-allowed', 'tableCell').key).toBe('canvas.scopeInvalidTarget')
  })

  it('其余枚举映射与未知值回落', () => {
    const cases: Array<[ScopeAddRejection, string]> = [
      ['invalid-scope', 'canvas.scopeInvalidTarget'],
      ['locked', 'canvas.scopeLockedCell'],
      ['merged', 'canvas.scopeMergedCell'],
      ['has-div', 'canvas.scopeMaxTableCellDiv'],
      ['table-cell-div-limit', 'canvas.scopeMaxDivDepth'],
      ['div-depth-limit', 'canvas.scopeMaxDivDepth'],
      ['cell-depth-limit', 'canvas.scopeCellOnlyLeaves'],
    ]
    for (const [rejection, key] of cases) expect(scopeAddRejectionReason(rejection, null).key).toBe(key)
    expect(scopeAddRejectionReason('unknown' as ScopeAddRejection, null).key).toBe('canvas.scopeInvalidTarget')
  })
})
