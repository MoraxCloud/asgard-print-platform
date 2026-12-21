import { describe, expect, it } from 'vitest'
import { nextMenuFocusIndex } from '../menu-nav'

describe('menu-nav', () => {
  it('在菜单项间回绕', () => {
    expect(nextMenuFocusIndex(3, 2, 'ArrowDown')).toBe(0)
    expect(nextMenuFocusIndex(3, 0, 'ArrowUp')).toBe(2)
    expect(nextMenuFocusIndex(3, 1, 'ArrowDown')).toBe(2)
  })

  it('Home/End 到首尾，越界或负数当前项归一到 0', () => {
    expect(nextMenuFocusIndex(3, 1, 'Home')).toBe(0)
    expect(nextMenuFocusIndex(3, 1, 'End')).toBe(2)
    expect(nextMenuFocusIndex(3, -1, 'ArrowDown')).toBe(1)
    expect(nextMenuFocusIndex(3, 9, 'ArrowUp')).toBe(2)
  })

  it('空菜单返回 -1', () => {
    expect(nextMenuFocusIndex(0, 0, 'ArrowDown')).toBe(-1)
  })
})
