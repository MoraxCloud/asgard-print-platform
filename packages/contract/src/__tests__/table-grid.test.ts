import { describe, expect, it } from 'vitest'
import { elementOptionsSchema } from '../schema/element.js'

const row = { type: 'grid', height: 8, cells: [{}, { formatter: '{a}' }, { formatter: '{b}' }] }
const grid = {
  top: 0, left: 0, width: 75, height: 8, tableColWidths: [15, 30, 30],
  tableGridMode: 'dynamic', tableGridRowsPerPage: 14,
  tableGridPrefixColumns: 1, tableGridCellsPerRecord: 2, tableRows: [row],
}
describe('表格网格契约', () => {
  it('保留表格与单格配置，支持无设计器标识的输入', () => {
    expect(elementOptionsSchema.parse(grid)).toEqual(grid)
  })
  it.each([
    { tableGridPrefixColumns: -1 },
    { tableGridCellsPerRecord: 3 },
    { tableGridRowsPerPage: 1.5 },
    { tableRows: [row, row] },
    { tableRows: [row, { ...row, type: 'summary' }] },
    { tableRows: [{ ...row, cells: [{}, { gridMaxSpan: 0 }, {}] }] },
    { tableRows: [{ ...row, cells: [{}, { colspan: 2 }, { merged: true }] }] },
    { tableRows: [{ ...row, cells: [{ rowspan: 2 }, {}, {}] }] },
  ])('拒绝非法结构 %j', change => {
    expect(elementOptionsSchema.safeParse({ ...grid, ...change }).success).toBe(false)
  })
})
