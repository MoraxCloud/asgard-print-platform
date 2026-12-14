// 记录网格契约（A）：显式数据源、单 data 行、列数整除、合法行数、固定分页、数据组禁跨列/合并、未知字段不静默回退。
import { describe, expect, it } from 'vitest'
import { validateRecordGridContract } from '../src/record-grid-contract'
import type { TableCellInput, TableRecordGridInput, TableRowInput } from '../src/record-grid-contract'

function cell(overrides: Partial<TableCellInput> = {}): TableCellInput {
  return { field: 'sampleNo', ...overrides }
}

function dataRow(cells: number, overrides: Partial<TableRowInput> = {}): TableRowInput {
  return {
    type: 'data',
    cells: Array.from({ length: cells }, () => cell()),
    ...overrides,
  }
}

function input(overrides: Partial<TableRecordGridInput> = {}): TableRecordGridInput {
  return {
    dataSource: 'samples',
    tableRecordGrid: { leadingCells: 1, cellsPerRecord: 2 },
    tablePagination: { enabled: true, rowsPerPage: 14 },
    rows: [
      { type: 'header', cells: [cell(), cell(), cell()] },
      dataRow(7),
    ],
    ...overrides,
  }
}

describe('validateRecordGridContract 合法基线', () => {
  it('7 列减 1 个前置列、每组 2 格推导出每行 3 组', () => {
    const result = validateRecordGridContract(input())

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.groupsPerRow).toBe(3)
    expect(result.rowsPerPage).toBe(14)
  })

  it('已废弃的 tableMode 不作为开关，记录网格仍然有效', () => {
    const result = validateRecordGridContract(input({ tableMode: 'normal' }))

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.groupsPerRow).toBe(3)
  })
})

describe('validateRecordGridContract 数据源与配置', () => {
  it('缺少显式 dataSource 时拒绝', () => {
    const result = validateRecordGridContract(input({ dataSource: undefined }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.missing-data-source')
    expect(result.diagnostics[0].path).toBe('table.dataSource')
  })

  it('dataSource 不是非空字符串时拒绝', () => {
    const result = validateRecordGridContract(input({ dataSource: '' }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.invalid-data-source')
  })

  it('缺少 tableRecordGrid 时拒绝', () => {
    const result = validateRecordGridContract(input({ tableRecordGrid: undefined }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.missing-config')
  })

  it('leadingCells 为负数或非整数时拒绝', () => {
    for (const leadingCells of [-1, 1.5]) {
      const result = validateRecordGridContract(input({ tableRecordGrid: { leadingCells, cellsPerRecord: 2 } }))
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.diagnostics[0].code).toBe('record-grid.invalid-leading-cells')
    }
  })

  it('cellsPerRecord 为 0 或非整数时拒绝', () => {
    for (const cellsPerRecord of [0, 2.5]) {
      const result = validateRecordGridContract(input({ tableRecordGrid: { leadingCells: 1, cellsPerRecord } }))
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.diagnostics[0].code).toBe('record-grid.invalid-cells-per-record')
    }
  })

  it('tableRecordGrid 中出现未知字段时拒绝而不是静默忽略', () => {
    const result = validateRecordGridContract(input({
      tableRecordGrid: { leadingCells: 1, cellsPerRecord: 2, cellPerRecord: 2 },
    }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.unknown-option')
    expect(result.diagnostics[0].path).toContain('cellPerRecord')
  })

  it('未启用 table 分页时拒绝', () => {
    const result = validateRecordGridContract(input({ tablePagination: { enabled: false, rowsPerPage: 14 } }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.pagination-disabled')
  })

  it('rowsPerPage 缺失或不是正整数时拒绝', () => {
    for (const rowsPerPage of [undefined, 0, 2.5]) {
      const result = validateRecordGridContract(input({ tablePagination: { enabled: true, rowsPerPage } }))
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.diagnostics[0].code).toBe('record-grid.invalid-rows-per-page')
    }
  })
})

describe('validateRecordGridContract 行与单元格', () => {
  it('必须恰好一条 data 模板行：0 条或 2 条都拒绝', () => {
    for (const rows of [
      [{ type: 'header', cells: [cell()] }],
      [dataRow(7), dataRow(7)],
    ]) {
      const result = validateRecordGridContract(input({ rows }))
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.diagnostics[0].code).toBe('record-grid.data-row-count')
    }
  })

  it('单元格总数减前置列后不能被每组格数整除时拒绝', () => {
    const result = validateRecordGridContract(input({ rows: [dataRow(8)] }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.invalid-cell-count')
  })

  it('单元格总数小于前置列时拒绝', () => {
    const result = validateRecordGridContract(input({ rows: [dataRow(0)] }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.invalid-cell-count')
  })

  it('数据组单元格带 rowspan、colspan 或 merged 时逐个拒绝', () => {
    const cells = [cell(), cell({ rowspan: 2 }), cell({ colspan: 2 }), cell({ merged: true }), cell()]
    const result = validateRecordGridContract(input({ rows: [dataRow(5, { cells })] }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    const spanDiagnostics = result.diagnostics.filter(item => item.code === 'record-grid.forbidden-cell-span')
    expect(spanDiagnostics).toHaveLength(3)
    expect(spanDiagnostics.map(item => item.path)).toEqual([
      'table.rows[0].cells[1]',
      'table.rows[0].cells[2]',
      'table.rows[0].cells[3]',
    ])
  })

  it('小计、汇总或动态 footer 行首期不支持', () => {
    const unsupportedRows: TableRowInput[] = [
      { type: 'subtotal', cells: [cell()] },
      { type: 'summary', cells: [cell()] },
      { type: 'footer', dynamic: true, cells: [cell()] },
    ]
    for (const row of unsupportedRows) {
      const result = validateRecordGridContract(input({ rows: [dataRow(7), row] }))
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.diagnostics[0].code).toBe('record-grid.unsupported-row-type')
    }
  })

  it('静态 footer 行不触发动态 footer 限制', () => {
    const result = validateRecordGridContract(input({
      rows: [dataRow(7), { type: 'footer', cells: [cell()] }],
    }))

    expect(result.ok).toBe(true)
  })
})
