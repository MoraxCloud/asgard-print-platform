import { t as tr } from '../../i18n/index.js'
import type { ElementOptions, TableRow, TableCell } from '../types.js'
import type { CellRect } from './table-matrix.js'

export type GridOptions = Pick<ElementOptions,
  'tableRows' | 'tableColWidths' | 'tableGridMode' | 'tableGridPrefixColumns' |
  'tableGridCellsPerRecord' | 'tableGridRowsPerPage' | 'tableGridAllowSpan' |
  'tableDefaultFontSize' | 'tableDefaultPadding' | 'tableDefaultBorders'>

export function gridSettings(o: GridOptions) {
  const rows = Array.isArray(o.tableRows) ? o.tableRows.filter(r => r.type === 'grid') : []
  const columns = o.tableColWidths?.length ?? 0
  const prefix = o.tableGridPrefixColumns ?? 0
  const group = o.tableGridCellsPerRecord ?? 1
  const fixed = o.tableGridMode !== 'dynamic'
  const limit = fixed ? rows.length : o.tableGridRowsPerPage ?? 1
  return { rows, columns, prefix, group, fixed, limit }
}

export type GridCode = 'grid.columns-invalid' | 'grid.row-mixed' | 'grid.template-count'
  | 'grid.row-heterogeneous' | 'grid.merge-invalid' | 'grid.prefix-merge-overflow'
  | 'grid.tail-slots' | 'grid.span-ignored' | 'grid.repeat-ignored' | 'grid.page-capacity'

function signature(row: TableRow): string {
  return JSON.stringify(row.cells, (key, value: unknown) => {
    if (key === 'id') return undefined
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
  })
}

/** 编辑中的草稿允许各行暂时不同，提交时再从被编辑行同步。 */
export function gridError(o: GridOptions, draft = false): GridCode | undefined {
  const { rows, columns, prefix, group, fixed, limit } = gridSettings(o)
  const first = rows[0]
  if (!first) return
  if (!Number.isInteger(prefix) || prefix < 0 || !Number.isInteger(group) || group < 1
    || prefix + group > columns || o.tableColWidths?.some(w => !Number.isFinite(w) || w <= 0)) {
    return 'grid.columns-invalid'
  }
  if ((!fixed && rows.length !== 1) || !Number.isSafeInteger(limit) || limit < 1) return 'grid.template-count'
  const all = o.tableRows ?? []
  const start = all.indexOf(first)
  if (all.some((r, i) => r.type !== (i < start ? 'header' : i < start + rows.length ? 'grid' : 'footer'))) {
    return 'grid.row-mixed'
  }
  if (all.slice(0, start).some((r, i) => r.cells.some(c => i + (c.rowspan ?? 1) > start))) {
    return 'grid.merge-invalid'
  }
  const base = draft || rows.length === 1 ? '' : signature(first)
  for (const row of rows) {
    if (!Number.isFinite(row.height) || row.height <= 0 || row.cells.length !== columns) return 'grid.columns-invalid'
    let covered = 0
    for (const [i, cell] of row.cells.entries()) {
      const span = cell.colspan ?? 1
      if ((cell.rowspan ?? 1) !== 1 || !Number.isInteger(span) || span < 1
        || Boolean(cell.merged) !== (i < covered) || (i >= prefix && (span > 1 || cell.mergeSameValue || cell.mergeSameValueMode !== undefined))) {
        return 'grid.merge-invalid'
      }
      if (span > 1) {
        if (i + span > prefix) return 'grid.prefix-merge-overflow'
        covered = i + span
      }
      if (cell.gridMaxSpan !== undefined && (!Number.isSafeInteger(cell.gridMaxSpan) || cell.gridMaxSpan < 1)) {
        return 'grid.columns-invalid'
      }
    }
    if (!draft && row !== first && (row.height !== first.height || signature(row) !== base)) return 'grid.row-heterogeneous'
  }
}

export function gridHints(o: GridOptions): GridCode[] {
  const { rows, columns, prefix, group } = gridSettings(o)
  if (!rows.length) return []
  const hints: GridCode[] = []
  if ((columns - prefix) % group) hints.push('grid.tail-slots')
  if (rows.some(r => r.repeatOnPage)) hints.push('grid.repeat-ignored')
  if (rows[0]!.cells.some((c, i) => c.gridMaxSpan !== undefined
    && (i < prefix || group !== 1 || !o.tableGridAllowSpan || (c.cellType ?? 'text') !== 'text'))) hints.push('grid.span-ignored')
  return hints
}

export function gridColumn(col: number, prefix: number, group: number): number {
  return col < prefix ? col : prefix + (col - prefix) % group
}

/** 仅在设计态写入。每个物理格保留自己的 ID，避免选区、历史及嵌套边框共享引用。 */
export function syncGridRows(o: GridOptions, edited?: CellRect): void {
  const { rows, prefix, group } = gridSettings(o)
  const first = rows[0]
  if (!first || gridError(o, true)) return
  const source = edited && o.tableRows?.slice(edited.r1, edited.r2 + 1).find(r => r.type === 'grid')
  const template = first.cells.slice()
  if (edited && source) {
    for (let i = edited.c1; i <= edited.c2; i++) {
      if (source.cells[i]) template[gridColumn(i, prefix, group)] = source.cells[i]!
    }
  }
  for (const row of rows) {
    row.height = source?.height ?? first.height
    row.cells = row.cells.map(({ id }, c) => {
      const cell = template[gridColumn(c, prefix, group)]!
      return { ...JSON.parse(JSON.stringify(cell)) as TableCell, id }
    })
    // 网格行是纯展示结构：同步模板时不允许把嵌套子元素带进网格行
    if (row.type === 'grid') for (const cell of row.cells) delete (cell as { children?: unknown }).children
  }
}

export function gridReplacesContent(o: GridOptions): boolean {
  const { rows, prefix, group } = gridSettings(o)
  return rows.some(row => row.cells.some((cell, i) => !!cell.formatter
    && cell.formatter !== rows[0]?.cells[gridColumn(i, prefix, group)]?.formatter))
}

/** 在修改结构前对副本校验，拒绝后保留原模板及撤销栈。 */
export function gridEditError(o: GridOptions): string | null {
  const code = gridError(o, true)
  return code ? tr(code) : null
}
