// @vitest-environment happy-dom
// web/src/components/print/__tests__/useResize.spec.ts
import { describe, it, expect } from 'vitest'
import { calcMultiResizeRects, calcResizeRect, RESIZE_POINTS } from '../useResize.js'

const startRect = { left: 100, top: 100, width: 80, height: 60 }

describe('RESIZE_POINTS', () => {
  it('包含 8 个方位', () => {
    expect(RESIZE_POINTS).toEqual(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'])
  })
})

describe('calcResizeRect', () => {
  it('e：向右拉伸只改宽度', () => {
    expect(calcResizeRect('e', startRect, 10, 5, 10, 10)).toEqual({ left: 100, top: 100, width: 90, height: 60 })
  })

  it('w：向左拉伸改宽度并平移 left', () => {
    expect(calcResizeRect('w', startRect, -10, 0, 10, 10)).toEqual({ left: 90, top: 100, width: 90, height: 60 })
  })

  it('s：向下拉伸只改高度', () => {
    expect(calcResizeRect('s', startRect, 0, 15, 10, 10)).toEqual({ left: 100, top: 100, width: 80, height: 75 })
  })

  it('n：向上拉伸改高度并平移 top', () => {
    expect(calcResizeRect('n', startRect, 0, -15, 10, 10)).toEqual({ left: 100, top: 85, width: 80, height: 75 })
  })

  it('se：右下角同时改宽高', () => {
    expect(calcResizeRect('se', startRect, 10, 20, 10, 10)).toEqual({ left: 100, top: 100, width: 90, height: 80 })
  })

  it('nw：左上角改宽高并平移 left/top', () => {
    expect(calcResizeRect('nw', startRect, -10, -20, 10, 10)).toEqual({ left: 90, top: 80, width: 90, height: 80 })
  })

  it('sw：左下角改宽高并平移 left', () => {
    expect(calcResizeRect('sw', startRect, -10, 20, 10, 10)).toEqual({ left: 90, top: 100, width: 90, height: 80 })
  })

  it('ne：右上角改宽高并平移 top', () => {
    expect(calcResizeRect('ne', startRect, 10, -20, 10, 10)).toEqual({ left: 100, top: 80, width: 90, height: 80 })
  })

  it('最小宽高约束：w 方向缩到 minW 时 left 停在右缘 - minW', () => {
    expect(calcResizeRect('w', startRect, 200, 0, 10, 10)).toEqual({ left: 170, top: 100, width: 10, height: 60 })
  })

  it('最小宽高约束：n 方向缩到 minH 时 top 停在下缘 - minH', () => {
    expect(calcResizeRect('n', startRect, 0, 200, 10, 10)).toEqual({ left: 100, top: 150, width: 80, height: 10 })
  })
})

describe('calcMultiResizeRects', () => {
  const groupOrigin = { left: 10, top: 20, width: 100, height: 50 }
  const items = [
    { id: 'a', left: 10, top: 20, width: 40, height: 20 },
    { id: 'b', left: 60, top: 40, width: 50, height: 30 },
  ]

  it('e 方向：仅等比缩放 X 与 width，Y 与 height 保持原值', () => {
    const res = calcMultiResizeRects('e', groupOrigin, items, 100, 15, 3.5, 3.5)
    // scaleX = 200 / 100 = 2
    expect(res.get('a')).toEqual({ left: 10, top: 20, width: 80, height: 20 })
    expect(res.get('b')).toEqual({ left: 110, top: 40, width: 100, height: 30 })
  })

  it('se 方向：同时等比缩放 X/Y/width/height', () => {
    const res = calcMultiResizeRects('se', groupOrigin, items, 50, 25, 3.5, 3.5)
    // scaleX = 1.5, scaleY = 1.5
    expect(res.get('a')).toEqual({ left: 10, top: 20, width: 60, height: 30 })
    expect(res.get('b')).toEqual({ left: 85, top: 50, width: 75, height: 45 })
  })

  it('nw 方向：锚定右下角并同步平移各成员 left/top', () => {
    const res = calcMultiResizeRects('nw', groupOrigin, items, -50, -25, 3.5, 3.5)
    // nextGroup: left=-40, top=-5, width=150 (1.5x), height=75 (1.5x)
    expect(res.get('a')).toEqual({ left: -40, top: -5, width: 60, height: 30 })
    expect(res.get('b')).toEqual({ left: 35, top: 25, width: 75, height: 45 })
  })

  it('支持传入吸附后的 targetGroupRect 并钳制成员 minW / minH', () => {
    const snappedGroup = { left: 10, top: 20, width: 5, height: 5 }
    const res = calcMultiResizeRects('se', groupOrigin, items, -95, -45, 3.5, 3.5, snappedGroup)
    expect(res.get('a')!.width).toBe(3.5)
    expect(res.get('a')!.height).toBe(3.5)
  })
})
