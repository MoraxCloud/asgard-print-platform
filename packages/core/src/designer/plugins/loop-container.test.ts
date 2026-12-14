import { describe, expect, it } from 'vitest'
import { computeLoopCapacity, layoutLoopItems } from './loop-container.js'

describe('loopContainer 容量', () => {
  it('换行：列数取整，半项不占位', () => {
    expect(computeLoopCapacity({ innerWidth: 55, innerHeight: 25, itemWidth: 20, itemHeight: 10, gapX: 2, gapY: 2, wrap: true }))
      .toEqual({ columns: 2, rows: 2, capacity: 4 })
  })
  it('不换行只有一列', () => {
    expect(computeLoopCapacity({ innerWidth: 100, innerHeight: 35, itemWidth: 20, itemHeight: 10, gapX: 2, gapY: 2, wrap: false }))
      .toEqual({ columns: 1, rows: 3, capacity: 3 })
  })
  it('间隙为 0 与高度边界', () => {
    expect(computeLoopCapacity({ innerWidth: 60, innerHeight: 20, itemWidth: 20, itemHeight: 10, gapX: 0, gapY: 0, wrap: true }))
      .toEqual({ columns: 3, rows: 2, capacity: 6 })
  })
  it('位置无末项间距', () => {
    expect(layoutLoopItems(3, { columns: 2, itemWidth: 20, itemHeight: 10, gapX: 2, gapY: 2 }))
      .toEqual([{ left: 0, top: 0 }, { left: 22, top: 0 }, { left: 0, top: 12 }])
  })
})
