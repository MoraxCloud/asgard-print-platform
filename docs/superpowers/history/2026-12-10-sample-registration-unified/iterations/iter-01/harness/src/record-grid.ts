// 记录网格原型：把扁平样品数组按记录组行优先装入固定行数的页槽，空槽只用于画网格，不进入真实记录上下文。

export interface RecordGridConfig {
  readonly groupsPerRow: number
  readonly cellsPerRecord: number
  readonly rowsPerPage: number
}

export interface RecordGroup {
  readonly recordIndex: number
  readonly record: Record<string, unknown>
}

export interface RecordGridRow {
  readonly slots: readonly (RecordGroup | null)[]
}

export interface RecordGridPage {
  readonly rows: readonly RecordGridRow[]
  readonly realGroups: number
  readonly emptyGroups: number
  readonly cellSlots: number
}

export type RecordGridDiagnosticCode =
  | 'record-grid.invalid-source'
  | 'record-grid.invalid-item'
  | 'record-grid.invalid-config'

export interface RecordGridDiagnostic {
  readonly code: RecordGridDiagnosticCode
  readonly message: string
  readonly index?: number
}

export type RecordGridResult =
  | {
      readonly ok: true
      readonly pages: readonly RecordGridPage[]
      readonly recordCount: number
      readonly totalSlots: number
      readonly emptySlots: number
    }
  | { readonly ok: false; readonly diagnostics: readonly RecordGridDiagnostic[] }

function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validateConfig(config: RecordGridConfig): RecordGridDiagnostic[] {
  const diagnostics: RecordGridDiagnostic[] = []
  for (const key of ['groupsPerRow', 'cellsPerRecord', 'rowsPerPage'] as const) {
    if (!isPositiveInteger(config[key])) {
      diagnostics.push({
        code: 'record-grid.invalid-config',
        message: `记录网格配置 ${key} 必须是正整数，实际为 ${String(config[key])}`,
      })
    }
  }
  return diagnostics
}

export function buildRecordGrid(source: unknown, config: RecordGridConfig): RecordGridResult {
  const configDiagnostics = validateConfig(config)
  if (configDiagnostics.length > 0) {
    return { ok: false, diagnostics: configDiagnostics }
  }

  if (!Array.isArray(source)) {
    return {
      ok: false,
      diagnostics: [{
        code: 'record-grid.invalid-source',
        message: '记录网格数据源必须是数组，且数组项为记录对象',
      }],
    }
  }

  const itemDiagnostics: RecordGridDiagnostic[] = []
  source.forEach((item, index) => {
    if (!isRecord(item)) {
      itemDiagnostics.push({
        code: 'record-grid.invalid-item',
        message: `记录网格数据源第 ${index} 项不是记录对象`,
        index,
      })
    }
  })
  if (itemDiagnostics.length > 0) {
    return { ok: false, diagnostics: itemDiagnostics }
  }

  const groups: RecordGroup[] = source.map((record, recordIndex) => ({
    recordIndex,
    record: record as Record<string, unknown>,
  }))
  const slotsPerPage = config.rowsPerPage * config.groupsPerRow
  const pageCount = Math.max(1, Math.ceil(groups.length / slotsPerPage))

  const pages: RecordGridPage[] = Array.from({ length: pageCount }, (_, pageIndex) => {
    const pageStart = pageIndex * slotsPerPage
    const rows: RecordGridRow[] = Array.from({ length: config.rowsPerPage }, (_, rowIndex) => ({
      slots: Array.from({ length: config.groupsPerRow }, (_, columnIndex) => {
        const groupIndex = pageStart + rowIndex * config.groupsPerRow + columnIndex
        return groups[groupIndex] ?? null
      }),
    }))
    const realGroups = Math.min(groups.length - pageStart, slotsPerPage)
    return {
      rows,
      realGroups,
      emptyGroups: slotsPerPage - realGroups,
      cellSlots: slotsPerPage * config.cellsPerRecord,
    }
  })

  const totalSlots = pageCount * slotsPerPage
  return {
    ok: true,
    pages,
    recordCount: groups.length,
    totalSlots,
    emptySlots: totalSlots - groups.length,
  }
}
