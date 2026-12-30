// 记录网格契约原型：校验显式数据源、单 data 行、列数关系、固定分页、数据组跨列/合并与未知字段，避免静默回退。

export interface TableCellInput {
  readonly rowspan?: number
  readonly colspan?: number
  readonly merged?: boolean
  readonly [key: string]: unknown
}

export interface TableRowInput {
  readonly type: string
  readonly dynamic?: boolean
  readonly cells: readonly TableCellInput[]
  readonly [key: string]: unknown
}

export interface TableRecordGridInput {
  readonly dataSource?: unknown
  readonly tableRecordGrid?: Readonly<Record<string, unknown>>
  readonly tablePagination?: Readonly<Record<string, unknown>>
  readonly tableMode?: unknown
  readonly rows: readonly TableRowInput[]
}

export interface ContractDiagnostic {
  readonly code: string
  readonly message: string
  readonly path: string
}

export type RecordGridContractResult =
  | { readonly ok: true; readonly groupsPerRow: number; readonly rowsPerPage: number }
  | { readonly ok: false; readonly diagnostics: readonly ContractDiagnostic[] }

const RECORD_GRID_KEYS = ['leadingCells', 'cellsPerRecord'] as const
const UNSUPPORTED_ROW_TYPES = new Set(['subtotal', 'summary'])

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function diagnostic(code: string, path: string, message: string): ContractDiagnostic {
  return { code, path, message }
}

export function validateRecordGridContract(input: TableRecordGridInput): RecordGridContractResult {
  const diagnostics: ContractDiagnostic[] = []

  if (input.dataSource === undefined) {
    diagnostics.push(diagnostic('record-grid.missing-data-source', 'table.dataSource', '记录网格必须显式声明 dataSource'))
  } else if (!isNonEmptyString(input.dataSource)) {
    diagnostics.push(diagnostic('record-grid.invalid-data-source', 'table.dataSource', 'dataSource 必须是非空字符串'))
  }

  const config = input.tableRecordGrid
  if (config === undefined) {
    diagnostics.push(diagnostic('record-grid.missing-config', 'table.tableRecordGrid', '缺少 tableRecordGrid 配置'))
    return { ok: false, diagnostics }
  }

  for (const key of Object.keys(config)) {
    if (!RECORD_GRID_KEYS.includes(key as (typeof RECORD_GRID_KEYS)[number])) {
      diagnostics.push(diagnostic('record-grid.unknown-option', `table.tableRecordGrid.${key}`, `未知的记录网格字段 ${key}`))
    }
  }

  const leadingCells = config.leadingCells
  if (!isInteger(leadingCells) || leadingCells < 0) {
    diagnostics.push(diagnostic('record-grid.invalid-leading-cells', 'table.tableRecordGrid.leadingCells', 'leadingCells 必须是大于等于 0 的整数'))
  }

  const cellsPerRecord = config.cellsPerRecord
  if (!isInteger(cellsPerRecord) || cellsPerRecord <= 0) {
    diagnostics.push(diagnostic('record-grid.invalid-cells-per-record', 'table.tableRecordGrid.cellsPerRecord', 'cellsPerRecord 必须是正整数'))
  }

  const pagination = input.tablePagination
  if (pagination?.enabled !== true) {
    diagnostics.push(diagnostic('record-grid.pagination-disabled', 'table.tablePagination.enabled', '记录网格必须启用 table 分页'))
  }
  const rowsPerPage = pagination?.rowsPerPage
  if (!isInteger(rowsPerPage) || rowsPerPage <= 0) {
    diagnostics.push(diagnostic('record-grid.invalid-rows-per-page', 'table.tablePagination.rowsPerPage', 'rowsPerPage 必须是正整数'))
  }

  const dataRows = input.rows.filter(row => row.type === 'data')
  if (dataRows.length !== 1) {
    diagnostics.push(diagnostic('record-grid.data-row-count', 'table.rows', `记录网格必须恰好有一条 data 模板行，实际 ${dataRows.length} 条`))
  }

  for (const [rowIndex, row] of input.rows.entries()) {
    if (UNSUPPORTED_ROW_TYPES.has(row.type) || (row.type === 'footer' && row.dynamic === true)) {
      diagnostics.push(diagnostic('record-grid.unsupported-row-type', `table.rows[${rowIndex}]`, `记录网格首期不支持 ${row.type} 行`))
    }
  }

  const dataRow = dataRows[0]
  if (dataRow !== undefined && isInteger(leadingCells) && leadingCells >= 0 && isInteger(cellsPerRecord) && cellsPerRecord > 0) {
    const cellCount = dataRow.cells.length
    const remaining = cellCount - leadingCells
    if (remaining < 0 || remaining % cellsPerRecord !== 0 || remaining / cellsPerRecord < 1) {
      diagnostics.push(diagnostic('record-grid.invalid-cell-count', 'table.rows[0].cells', `单元格数 ${cellCount} 减前置列 ${leadingCells} 后必须能被每组 ${cellsPerRecord} 格整除且至少一组`))
    } else {
      for (let index = leadingCells; index < cellCount; index += 1) {
        const cell = dataRow.cells[index]
        const hasSpan = (typeof cell.rowspan === 'number' && cell.rowspan > 1)
          || (typeof cell.colspan === 'number' && cell.colspan > 1)
          || cell.merged === true
        if (hasSpan) {
          diagnostics.push(diagnostic('record-grid.forbidden-cell-span', `table.rows[0].cells[${index}]`, '样品数据组禁止 rowspan、colspan 与 merged'))
        }
      }
    }
  }

  if (
    diagnostics.length > 0
    || !isInteger(leadingCells)
    || !isInteger(cellsPerRecord)
    || !isInteger(rowsPerPage)
    || dataRow === undefined
  ) {
    return { ok: false, diagnostics }
  }

  return {
    ok: true,
    groupsPerRow: (dataRow.cells.length - leadingCells) / cellsPerRecord,
    rowsPerPage,
  }
}
