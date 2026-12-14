// 元素类型统一判定：顶层 type 优先，printElementType.type 兜底，缺省 text。
import { describe, it, expect } from 'vitest'
import { resolveElementType } from './element-type.js'

describe('resolveElementType', () => {
  it('顶层 type 优先', () => {
    expect(resolveElementType({ type: 'checkboxLabel', printElementType: { type: 'text' } })).toBe('checkboxLabel')
    expect(resolveElementType({ type: 'text' })).toBe('text')
  })

  it('无顶层 type 时用 printElementType.type', () => {
    expect(resolveElementType({ printElementType: { type: 'text' } })).toBe('text')
    expect(resolveElementType({ printElementType: { type: 'checkboxLabel' } })).toBe('checkboxLabel')
  })

  it('都没有时缺省 text', () => {
    expect(resolveElementType({})).toBe('text')
    expect(resolveElementType({ printElementType: undefined })).toBe('text')
  })

  it('顶层 type 为空串/空值时回退到 printElementType.type', () => {
    expect(resolveElementType({ type: '', printElementType: { type: 'text' } })).toBe('text')
  })
})
