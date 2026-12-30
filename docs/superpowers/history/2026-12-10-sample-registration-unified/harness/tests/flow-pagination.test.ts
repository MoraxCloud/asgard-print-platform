import { describe, expect, it } from 'vitest'

import {
  buildFlowMeasurePlan,
  finalRowsHeight,
  isDynamicFlowList,
  measureFlowRowHeight,
  normalizeFlowRowHeights,
  paginateFlowRows,
  resolveFlowPaginationRows,
  rowNeed,
  tailSliceRows,
} from '../src/flow-pagination.js'

describe('流式复合项测量与分页（§8.7）', () => {
  it('行数据源优先 _flowItemRows，再回退 _flowRows', () => {
    expect(resolveFlowPaginationRows({ itemRows: [1], textRows: [2] })).toEqual([1])
    expect(resolveFlowPaginationRows({ textRows: [2] })).toEqual([2])
    expect(resolveFlowPaginationRows({})).toEqual([])
  })

  it('动态判据对文本模式与项模板模式一致', () => {
    expect(isDynamicFlowList({ type: 'flowList', flowLayoutMode: 'dynamic' })).toBe(true)
    expect(isDynamicFlowList({ type: 'flowList', flowLayoutMode: 'fixed' })).toBe(false)
    expect(isDynamicFlowList({ type: 'table', flowLayoutMode: 'dynamic' })).toBe(false)
  })

  it('need(r) 只在片内非首行加 gapY', () => {
    expect(rowNeed({ rowIndex: 0, sliceStart: 0, rowHeight: 10, gapY: 2 })).toBe(10)
    expect(rowNeed({ rowIndex: 1, sliceStart: 0, rowHeight: 10, gapY: 2 })).toBe(12)
    expect(rowNeed({ rowIndex: 3, sliceStart: 3, rowHeight: 10, gapY: 2 })).toBe(10)
  })

  it('按 need(r) 切片，行间 gap 计入预算', () => {
    const slices = paginateFlowRows({ rowHeights: [10, 10, 10], pageHeight: 24, gapY: 2 })
    expect(slices).toEqual([
      { startRow: 0, endRow: 1, usedHeight: 22, overflow: false },
      { startRow: 2, endRow: 2, usedHeight: 10, overflow: false },
    ])
  })

  it('换页后的第一行不加 gapY', () => {
    const slices = paginateFlowRows({ rowHeights: [10, 10, 10], pageHeight: 20, gapY: 2 })
    expect(slices.map(slice => [slice.startRow, slice.endRow, slice.usedHeight])).toEqual([[0, 0, 10], [1, 1, 10], [2, 2, 10]])
  })

  it('单行高于整页时留在空页并标 overflow，gapY 不参与判断', () => {
    const slices = paginateFlowRows({ rowHeights: [30, 10], pageHeight: 20, gapY: 2 })
    expect(slices[0]).toEqual({ startRow: 0, endRow: 0, usedHeight: 30, overflow: true })
    expect(slices[1]).toEqual({ startRow: 1, endRow: 1, usedHeight: 10, overflow: false })
  })

  it('空行区间不产出切片', () => {
    expect(paginateFlowRows({ rowHeights: [], pageHeight: 20, gapY: 2 })).toEqual([])
  })

  it('尾行总高计入行间 gapY', () => {
    expect(finalRowsHeight([10, 10, 10], 2)).toBe(34)
    expect(finalRowsHeight([], 2)).toBe(0)
  })

  it('尾行移页按 need(r) 换算可保留行数，不按裸行高', () => {
    expect(tailSliceRows({ startRow: 0, rowHeights: [10, 10], gapY: 2, budget: 21 })).toBe(1)
    expect(tailSliceRows({ startRow: 0, rowHeights: [10, 10], gapY: 2, budget: 22 })).toBe(2)
  })

  it('测量缺行回退 flowItemHeight，不按短数组截断', () => {
    expect(normalizeFlowRowHeights([10], 3, 8)).toEqual([10, 8, 8])
    expect(normalizeFlowRowHeights([10, undefined, Number.NaN], 3, 8)).toEqual([10, 8, 8])
  })

  it('测量趟覆盖完整动态列表所有行', () => {
    expect(buildFlowMeasurePlan(3)).toEqual([0, 1, 2])
    expect(buildFlowMeasurePlan(0)).toEqual([])
  })

  it('项模板模式行高固定为 flowItemHeight，不被子元素内容撑高', () => {
    expect(measureFlowRowHeight({ itemHeight: 5, childContentHeight: 30 })).toBe(5)
  })
})
