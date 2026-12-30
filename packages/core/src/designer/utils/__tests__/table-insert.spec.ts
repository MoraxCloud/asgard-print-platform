// 表格属性面板插入行列的 core 纯函数契约：位置映射、继承、合并、列宽上限与校验。
import { beforeEach, describe, expect, it } from 'vitest'
import { setLocale, t as tr } from '../../../i18n/index.js'
import type { ElementOptions, TableRow, TableRowType } from '../../types.js'
import { createCell, mergeCells } from '../table-matrix.js'
import { planTableInsert } from '../table-matrix.js'
import type { CellRect, TableInsertPosition } from '../table-matrix.js'

function makeRows(types: TableRowType[], cols: number, heights?: number[]): TableRow[] {
  return types.map((type, ri) => ({
    id: `row-${ri}`,
    type,
    height: heights?.[ri] ?? 8,
    cells: Array.from({ length: cols }, (_, ci) => {
      const cell = createCell()
      cell.formatter = `R${ri}C${ci}`
      return cell
    }),
  }))
}

function makeOptions(rows: TableRow[], colWidths: number[], extra: ElementOptions = {}): ElementOptions {
  return { tableRows: rows, tableColWidths: colWidths, ...extra }
}

const rect = (r1: number, c1: number, r2: number, c2: number): CellRect => ({ r1, c1, r2, c2 })

const maxW = 500

beforeEach(() => { setLocale('zh-CN') })

describe('planTableInsert 位置语义', () => {
  const cases: Array<{
    position: TableInsertPosition
    selection: CellRect | null
    rowCount: number
    colCount: number
    rowIndex: number
    colIndex: number
  }> = [
    { position: 'row-first-before', selection: null, rowCount: 4, colCount: 3, rowIndex: 0, colIndex: -1 },
    { position: 'row-first-after', selection: null, rowCount: 4, colCount: 3, rowIndex: 1, colIndex: -1 },
    { position: 'row-last-after', selection: null, rowCount: 4, colCount: 3, rowIndex: 3, colIndex: -1 },
    { position: 'row-above', selection: rect(1, 1, 1, 1), rowCount: 4, colCount: 3, rowIndex: 1, colIndex: -1 },
    { position: 'row-below', selection: rect(1, 1, 2, 2), rowCount: 4, colCount: 3, rowIndex: 3, colIndex: -1 },
    { position: 'col-first-before', selection: null, rowCount: 3, colCount: 4, rowIndex: -1, colIndex: 0 },
    { position: 'col-first-after', selection: null, rowCount: 3, colCount: 4, rowIndex: -1, colIndex: 1 },
    { position: 'col-last-after', selection: null, rowCount: 3, colCount: 4, rowIndex: -1, colIndex: 3 },
    { position: 'col-left', selection: rect(0, 1, 1, 1), rowCount: 3, colCount: 4, rowIndex: -1, colIndex: 1 },
    { position: 'col-right', selection: rect(0, 0, 1, 2), rowCount: 3, colCount: 4, rowIndex: -1, colIndex: 3 },
  ]

  for (const c of cases) {
    it(`${c.position} 插入下标与内容位置正确`, () => {
      const options = makeOptions(makeRows(['header', 'header', 'header'], 3), [10, 20, 30])
      const plan = planTableInsert(options, c.position, c.selection, maxW)
      expect(plan.ok).toBe(true)
      if (!plan.ok) return
      expect(plan.tableRows).toHaveLength(c.rowCount)
      expect(plan.tableColWidths).toHaveLength(c.colCount)
      if (c.rowIndex >= 0) {
        expect(plan.tableRows[c.rowIndex]!.cells.every(cell => !cell.formatter)).toBe(true)
        expect(plan.tableRows[c.rowCount - 1]!.cells[0]!.formatter)
          .toBe(c.rowIndex === c.rowCount - 1 ? undefined : `R${c.rowCount - 2}C0`)
      }
      if (c.colIndex >= 0) {
        expect(plan.tableRows.every(row => !row.cells[c.colIndex]!.formatter)).toBe(true)
        const neighbor = c.colIndex === c.colCount - 1
          ? plan.tableRows[0]!.cells[c.colIndex - 1]!.formatter
          : plan.tableRows[0]!.cells[c.colIndex + 1]!.formatter
        expect(neighbor).toBe(c.colIndex === c.colCount - 1 ? 'R0C2' : `R0C${c.colIndex}`)
      }
    })
  }

  it('单行表格 row-first-after 与 row-last-after 等价落点', () => {
    const options = makeOptions(makeRows(['header'], 3), [10, 20, 30])
    const a = planTableInsert(options, 'row-first-after', null, maxW)
    const b = planTableInsert(options, 'row-last-after', null, maxW)
    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return
    expect(a.tableRows).toHaveLength(2)
    expect(b.tableRows.map(r => r.type)).toEqual(a.tableRows.map(r => r.type))
    expect(a.tableRows[1]!.cells.every(cell => !cell.formatter)).toBe(true)
  })

  it('单列表格 col-first-after 与 col-last-after 等价落点', () => {
    const options = makeOptions(makeRows(['header', 'header'], 1), [10])
    const a = planTableInsert(options, 'col-first-after', null, maxW)
    const b = planTableInsert(options, 'col-last-after', null, maxW)
    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return
    expect(a.tableColWidths).toEqual([10, 10])
    expect(b.tableColWidths).toEqual(a.tableColWidths)
  })
})

describe('planTableInsert 行类型、行高与 repeatOnPage', () => {
  it('header 保持 header、data 降级 header、footer 保持 footer，行高复制参照行', () => {
    const rows = makeRows(['header', 'data', 'footer'], 2, [8, 12, 7])
    rows[0]!.repeatOnPage = true
    rows[2]!.repeatOnPage = true
    const options = makeOptions(rows, [20, 20])

    const h = planTableInsert(options, 'row-first-after', null, maxW)
    expect(h.ok).toBe(true)
    if (h.ok) expect(h.tableRows[1]).toMatchObject({ type: 'header', height: 8, repeatOnPage: true })

    const d = planTableInsert(options, 'row-below', rect(1, 0, 1, 0), maxW)
    expect(d.ok).toBe(true)
    if (d.ok) {
      expect(d.tableRows[2]).toMatchObject({ type: 'header', height: 12 })
      expect(d.tableRows[2]!.repeatOnPage).not.toBe(true)
    }

    const f = planTableInsert(options, 'row-last-after', null, maxW)
    expect(f.ok).toBe(true)
    if (f.ok) expect(f.tableRows[3]).toMatchObject({ type: 'footer', height: 7, repeatOnPage: true })
  })
})

describe('planTableInsert 合并单元格', () => {
  it('纵向合并中间插行：主格 rowspan+1、新行对应格 merged', () => {
    const rows = makeRows(['header', 'header', 'header'], 3)
    mergeCells(rows, rect(0, 0, 1, 0))
    const plan = planTableInsert(makeOptions(rows, [20, 20, 20]), 'row-first-after', null, maxW)
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.tableRows[0]!.cells[0]!.rowspan).toBe(3)
    expect(plan.tableRows[1]!.cells[0]!.merged).toBe(true)
  })

  it('横向合并中间插列：主格 colspan+1、新列对应格 merged', () => {
    const rows = makeRows(['header', 'header'], 3)
    mergeCells(rows, rect(0, 0, 0, 1))
    const plan = planTableInsert(makeOptions(rows, [20, 20, 20]), 'col-first-after', null, maxW)
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.tableRows[0]!.cells[0]!.colspan).toBe(3)
    expect(plan.tableRows[0]!.cells[1]!.merged).toBe(true)
  })

  it('首行前 / 首列前插入不改变原合并', () => {
    const rows = makeRows(['header', 'header'], 3)
    mergeCells(rows, rect(0, 0, 1, 0))
    mergeCells(rows, rect(0, 1, 0, 2))
    const opt = makeOptions(rows, [20, 20, 20])
    const r = planTableInsert(opt, 'row-first-before', null, maxW)
    const c = planTableInsert(opt, 'col-first-before', null, maxW)
    expect(r.ok && c.ok).toBe(true)
    if (!r.ok || !c.ok) return
    expect(r.tableRows[1]!.cells[0]!.rowspan).toBe(2)
    expect(r.tableRows[0]!.cells[0]!.merged).not.toBe(true)
    expect(c.tableRows[0]!.cells[2]!.colspan).toBe(2)
    expect(c.tableRows[0]!.cells[0]!.merged).not.toBe(true)
  })
})

describe('planTableInsert 列宽与上限校验', () => {
  it('新列复制参照列宽，超过 maxTableWidth 返回 table.k460 且不修改入参', () => {
    const rows = makeRows(['header'], 3)
    const cols = [10, 20, 30]
    const options = makeOptions(rows, cols)
    const before = JSON.stringify(options)

    expect(planTableInsert(options, 'col-first-before', null, maxW)).toMatchObject({
      ok: true, tableColWidths: [10, 10, 20, 30],
    })
    expect(planTableInsert(options, 'col-first-after', null, maxW)).toMatchObject({
      ok: true, tableColWidths: [10, 10, 20, 30],
    })
    expect(planTableInsert(options, 'col-last-after', null, maxW)).toMatchObject({
      ok: true, tableColWidths: [10, 20, 30, 30],
    })

    const rejected = planTableInsert(options, 'col-first-before', null, 65)
    expect(rejected).toEqual({ ok: false, error: tr('table.k460', { v0: 70, v1: 65 }) })
    expect(JSON.stringify(options)).toBe(before)
  })
})

describe('planTableInsert 网格校验与替换确认标志', () => {
  function gridOptions(dynamic: boolean, distinctFormatter: boolean): ElementOptions {
    const rows = makeRows(['header', 'grid', 'grid', 'footer'], 2, [8, 6, 6, 8])
    rows[2]!.cells.forEach((cell, i) => { cell.formatter = rows[1]!.cells[i]!.formatter })
    if (distinctFormatter) rows[2]!.cells[0]!.formatter = 'B'
    return makeOptions(rows, [20, 20], {
      tableGridMode: dynamic ? 'dynamic' : 'fixed',
      tableGridPrefixColumns: 0,
      tableGridCellsPerRecord: 2,
      tableGridRowsPerPage: 1,
    })
  }

  it('动态网格表加行被 gridEditError 拒绝', () => {
    const plan = planTableInsert(gridOptions(true, false), 'row-first-after', null, maxW)
    expect(plan).toEqual({ ok: false, error: tr('grid.template-count') })
  })

  it('网格模板内容差异时 replacesGridContent 为 true，一致时为 false', () => {
    const a = planTableInsert(gridOptions(false, true), 'row-first-before', null, maxW)
    const b = planTableInsert(gridOptions(false, false), 'row-first-before', null, maxW)
    expect(a.ok && b.ok).toBe(true)
    if (a.ok) expect(a.replacesGridContent).toBe(true)
    if (b.ok) expect(b.replacesGridContent).toBe(false)
  })

  it('普通表格插入 ok 且 replacesGridContent 为 false', () => {
    const plan = planTableInsert(makeOptions(makeRows(['header', 'data'], 2), [20, 20]), 'row-first-after', null, maxW)
    expect(plan.ok).toBe(true)
    if (plan.ok) expect(plan.replacesGridContent).toBe(false)
  })
})

describe('planTableInsert 边界', () => {
  it('tableRows 或 tableColWidths 为空返回 table.insertUnavailable', () => {
    expect(planTableInsert(makeOptions([], [20]), 'row-first-after', null, maxW))
      .toEqual({ ok: false, error: tr('table.insertUnavailable') })
    expect(planTableInsert(makeOptions(makeRows(['header'], 1), []), 'col-first-after', null, maxW))
      .toEqual({ ok: false, error: tr('table.insertUnavailable') })
  })

  it('相对位置缺少选区或选区越界返回 table.k462', () => {
    const options = makeOptions(makeRows(['header', 'data'], 2), [20, 20])
    expect(planTableInsert(options, 'row-above', null, maxW))
      .toEqual({ ok: false, error: tr('table.k462') })
    expect(planTableInsert(options, 'col-right', rect(0, 0, 5, 5), maxW))
      .toEqual({ ok: false, error: tr('table.k462') })
  })

  it('成功路径不原地修改 options', () => {
    const options = makeOptions(makeRows(['header', 'data'], 2), [20, 20])
    const before = JSON.stringify(options)
    const plan = planTableInsert(options, 'row-first-after', null, maxW)
    expect(plan.ok).toBe(true)
    expect(JSON.stringify(options)).toBe(before)
  })
})
