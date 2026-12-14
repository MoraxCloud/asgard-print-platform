import { describe, it, expect } from 'vitest'
import { AUTO_FIXED_Z_INDEX, resolveElementZIndex } from './fixed-layer.js'

describe('resolveElementZIndex', () => {
  it('显式 zIndex 原样尊重，含 0', () => {
    expect(resolveElementZIndex({ zIndex: 0 })).toBe(0)
    expect(resolveElementZIndex({ zIndex: 999 })).toBe(999)
    expect(resolveElementZIndex({ fixed: true, zIndex: 5 })).toBe(5)
  })

  it('fixed 且未设 zIndex 时取高位常量，浮于正文之上', () => {
    expect(resolveElementZIndex({ fixed: true })).toBe(AUTO_FIXED_Z_INDEX)
    expect(AUTO_FIXED_Z_INDEX).toBeGreaterThan(999)
    expect(AUTO_FIXED_Z_INDEX).toBeLessThan(2_147_483_647)
  })

  it('普通元素未设 zIndex 时不输出层级', () => {
    expect(resolveElementZIndex()).toBeUndefined()
    expect(resolveElementZIndex({})).toBeUndefined()
    expect(resolveElementZIndex({ fixed: false })).toBeUndefined()
  })

  it('非法 zIndex 视为未设，fixed 仍自动置顶', () => {
    expect(resolveElementZIndex({ fixed: true, zIndex: Number.NaN })).toBe(AUTO_FIXED_Z_INDEX)
    expect(resolveElementZIndex({ zIndex: Number.NaN })).toBeUndefined()
  })
})
