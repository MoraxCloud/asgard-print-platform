import { describe, expect, it } from 'vitest'
import {
  DYNAMIC_OPTION_KEYS,
  isDynamicOptionKey,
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
