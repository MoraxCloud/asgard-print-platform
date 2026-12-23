import { describe, it, expect } from 'vitest'
import { resolveHeaderRepeatRange, setHeaderRepeatFrom } from '../table-header-repeat.js'
import type { TableRow } from '../../types.js'

function cell(partial: Record<string, unknown> = {}): TableRow['cells'][number] {
  return { id: 'c', formatter: '', ...partial } as TableRow['cells'][number]
}

function rowsOf(types: TableRow['type'][], repeat: Array<boolean | undefined> = []): TableRow[] {
  return types.map((type, i) => ({
    id: `r${i}`,
    type,
    height: 8,
    ...(repeat[i] !== undefined ? { repeatOnPage: repeat[i] } : {}),
    cells: [cell({ id: `c${i}` })],
  }))
}

describe('resolveHeaderRepeatRange', () => {
  it('无表头行或未开启重复 → 不重复', () => {
    expect(resolveHeaderRepeatRange(rowsOf(['data']))).toEqual({ start: 0, count: 0 })
    expect(resolveHeaderRepeatRange(rowsOf(['header', 'header', 'data'], [false, undefined]))).toEqual({ start: 0, count: 0 })
  })

  it('全部表头行开启 → 整块表头重复', () => {
    expect(resolveHeaderRepeatRange(rowsOf(['header', 'header', 'header', 'header', 'data'], [true, true, true, true])))
      .toEqual({ start: 0, count: 4 })
  })

  it('仅末行开启 / 末尾两行开启 → 只重复末尾连续后缀', () => {
    expect(resolveHeaderRepeatRange(rowsOf(['header', 'header', 'header', 'header', 'data'], [false, false, false, true])))
      .toEqual({ start: 3, count: 1 })
    expect(resolveHeaderRepeatRange(rowsOf(['header', 'header', 'header', 'header', 'data'], [false, false, true, true])))
      .toEqual({ start: 2, count: 2 })
    expect(resolveHeaderRepeatRange(rowsOf(['header', 'header', 'data'], [false, true])))
      .toEqual({ start: 1, count: 1 })
  })

  it('旧模板零散标记兼容整个表头区重复', () => {
    expect(resolveHeaderRepeatRange(rowsOf(['header', 'header', 'header', 'data'], [true, false, false])))
      .toEqual({ start: 0, count: 3 })
    expect(resolveHeaderRepeatRange(rowsOf(['header', 'header', 'header', 'data'], [true, false, true])))
      .toEqual({ start: 0, count: 3 })
    expect(resolveHeaderRepeatRange(rowsOf(['header', 'header', 'header', 'data'], [false, true, false])))
      .toEqual({ start: 0, count: 3 })
  })

  it('rowspan 依赖向上闭包：重复后缀自动纳入上方主格所在行', () => {
    const rows = rowsOf(['header', 'header', 'header', 'data'], [false, false, true])
    rows[1]!.cells[0]!.rowspan = 2 // 行1主格覆盖行1~2，仅重复行2会把表头切半截
    expect(resolveHeaderRepeatRange(rows)).toEqual({ start: 1, count: 2 })
  })

  it('rowspan 级联到首行 → 闭包后回到整块表头重复', () => {
    const rows = rowsOf(['header', 'header', 'header', 'data'], [false, false, true])
    rows[0]!.cells[0]!.rowspan = 3
    expect(resolveHeaderRepeatRange(rows)).toEqual({ start: 0, count: 3 })
  })

  it('脏数据：表头主格 rowspan 跨出表头区时沿用边界收缩', () => {
    const rows = rowsOf(['header', 'header', 'data'], [true, true])
    rows[0]!.cells[0]!.rowspan = 5
    expect(resolveHeaderRepeatRange(rows)).toEqual({ start: 0, count: 1 })
  })

  it('后缀 rowspan 跨出表头区时保持后缀起点，由渲染端按边界裁剪', () => {
    const rows = rowsOf(['header', 'header', 'header', 'data'], [false, true, true])
    rows[2]!.cells[0]!.rowspan = 2
    expect(resolveHeaderRepeatRange(rows)).toEqual({ start: 1, count: 2 })
  })
})

describe('setHeaderRepeatFrom', () => {
  it('从指定标题行写入连续后缀，并返回归一化区间', () => {
    const rows = rowsOf(['header', 'header', 'header', 'header', 'data'])
    expect(setHeaderRepeatFrom(rows, 3)).toEqual({ start: 3, count: 1 })
    expect(rows.slice(0, 4).map(r => r.repeatOnPage)).toEqual([false, false, false, true])

    expect(setHeaderRepeatFrom(rows, 1)).toEqual({ start: 1, count: 3 })
    expect(rows.slice(0, 4).map(r => r.repeatOnPage)).toEqual([false, true, true, true])

    expect(setHeaderRepeatFrom(rows, 0)).toEqual({ start: 0, count: 4 })
    expect(rows.slice(0, 4).map(r => r.repeatOnPage)).toEqual([true, true, true, true])
  })

  it('起点越界时钳制到首行 / 末行', () => {
    const rows = rowsOf(['header', 'header', 'header', 'data'])
    expect(setHeaderRepeatFrom(rows, 99)).toEqual({ start: 2, count: 1 })
    expect(rows.slice(0, 3).map(r => r.repeatOnPage)).toEqual([false, false, true])
    expect(setHeaderRepeatFrom(rows, -3)).toEqual({ start: 0, count: 3 })
    expect(rows.slice(0, 3).map(r => r.repeatOnPage)).toEqual([true, true, true])
  })

  it('rowspan 依赖闭包导致起点上移时同步回写持久化标记', () => {
    const rows = rowsOf(['header', 'header', 'header', 'data'])
    rows[1]!.cells[0]!.rowspan = 2
    expect(setHeaderRepeatFrom(rows, 2)).toEqual({ start: 1, count: 2 })
    expect(rows.slice(0, 3).map(r => r.repeatOnPage)).toEqual([false, true, true])
  })

  it('脏数据收缩后按实际区间回写，保留前缀非重合行不标记', () => {
    const rows = rowsOf(['header', 'header', 'data'])
    rows[0]!.cells[0]!.rowspan = 5
    expect(setHeaderRepeatFrom(rows, 1)).toEqual({ start: 0, count: 1 })
    expect(rows.slice(0, 2).map(r => r.repeatOnPage)).toEqual([true, false])
  })

  it('非 header 行标记不受影响', () => {
    const rows = rowsOf(['header', 'header', 'data'])
    rows[2]!.repeatOnPage = true
    setHeaderRepeatFrom(rows, 1)
    expect(rows[2]!.repeatOnPage).toBe(true)
  })
})
