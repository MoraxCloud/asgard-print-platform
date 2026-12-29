// web/src/components/print/utils/table-matrix.ts
// Excel 风格表格矩阵结构操作纯函数库。
// 约定：函数原地修改传入的 rows/colWidths；返回 string 的函数以非空字符串为拒绝原因。
import { t as tr } from '../../i18n/index.js'
import type {
  TableRow, TableRowType, TableCell, TableCellBorder, TableCellBorders, TableCellType, ElementOptions,
} from '../types.js'
import type { BorderSpecDisplay } from './element-border-edit.js'
import { gridEditError, gridReplacesContent } from './table-grid.js'

export interface CellRect { r1: number; c1: number; r2: number; c2: number }

/** 单元格 ID 生成器：使用闭包隔离的计数器，避免全局变量冲突 */
function createCellIdGenerator() {
  let seq = 0
  return function genCellId(): string {
    seq += 1
    return `cell-${Date.now().toString(36)}-${seq}`
  }
}

/** 行 ID 生成器：使用闭包隔离的计数器 */
function createRowIdGenerator() {
  let seq = 0
  return function genRowId(): string {
    seq += 1
    return `row-${Date.now().toString(36)}-${seq}`
  }
}

// 模块级单例：同一模块内共享计数器
const genCellId = createCellIdGenerator()
const genRowId = createRowIdGenerator()

/** 单元格边框的缺省档：新建表格每格四边都是它；属性台取不到规格时也落回这一档 */
export const DEFAULT_BORDER: TableCellBorder = { width: 0.75, style: 'solid', color: '#333333' }

/** JSON 深拷贝：兼容 Vue reactive Proxy（structuredClone 对 Proxy 抛 DataCloneError） */
function deepClone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

export function createCell(partial?: Partial<TableCell>): TableCell {
  return {
    id: genCellId(),
    borders: {
      top: { ...DEFAULT_BORDER }, right: { ...DEFAULT_BORDER },
      bottom: { ...DEFAULT_BORDER }, left: { ...DEFAULT_BORDER },
    },
    ...partial,
  }
}

/** 默认新建表格：3 列 × 4 行（标题/数据/小计/汇总），列宽均分 50mm，表格组件默认显示当前页小计行 */
export function createDefaultTable(): { rows: TableRow[]; colWidths: number[] } {
  const colWidths = [50, 50, 50]
  const mk = (type: TableRowType, repeat?: boolean): TableRow => ({
    id: genRowId(),
    type,
    height: 8,
    ...(repeat !== undefined ? { repeatOnPage: repeat } : {}),
    cells: colWidths.map(() => createCell()),
  })
  const header = mk('header', true)
  header.cells.forEach((c, i) => { c.formatter = tr('table.defaultHeader', { index: i + 1 }); c.align = 'center'; c.fontWeight = 'bold' })
  return { rows: [header, mk('data'), mk('subtotal'), mk('summary')], colWidths }
}

/** 定位覆盖 (r,c) 的主格坐标（自身非 merged 即为主格） */
export function findMainCell(rows: TableRow[], r: number, c: number): { r: number; c: number } {
  if (!rows[r]!.cells[c]!.merged) { return { r, c } }
  for (let ri = r; ri >= 0; ri--) {
    for (let ci = c; ci >= 0; ci--) {
      const cell = rows[ri]!.cells[ci]!
      if (cell.merged) { continue }
      const rs = cell.rowspan ?? 1
      const cs = cell.colspan ?? 1
      if (ri + rs - 1 >= r && ci + cs - 1 >= c) { return { r: ri, c: ci } }
    }
  }
  return { r, c }
}

/** 主格覆盖矩形 */
export function getSpanRect(rows: TableRow[], r: number, c: number): CellRect {
  const main = findMainCell(rows, r, c)
  const cell = rows[main.r]!.cells[main.c]!
  return {
    r1: main.r, c1: main.c,
    r2: main.r + (cell.rowspan ?? 1) - 1,
    c2: main.c + (cell.colspan ?? 1) - 1,
  }
}

/** 由锚点/焦点推导矩形选区，并迭代扩展至完整包含所有跨越的合并格 */
export function normalizeSelection(
  rows: TableRow[], a: { r: number; c: number }, b: { r: number; c: number },
): CellRect {
  let rect: CellRect = {
    r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c),
    r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c),
  }
  for (;;) {
    let changed = false
    for (let r = rect.r1; r <= rect.r2; r++) {
      for (let c = rect.c1; c <= rect.c2; c++) {
        const span = getSpanRect(rows, r, c)
        const merged: CellRect = {
          r1: Math.min(rect.r1, span.r1), c1: Math.min(rect.c1, span.c1),
          r2: Math.max(rect.r2, span.r2), c2: Math.max(rect.c2, span.c2),
        }
        if (merged.r1 !== rect.r1 || merged.c1 !== rect.c1 || merged.r2 !== rect.r2 || merged.c2 !== rect.c2) {
          rect = merged
          changed = true
        }
      }
    }
    if (!changed) { return rect }
  }
}

/** 合并合法性校验，返回拒绝原因或 null */
export function canMergeReason(rows: TableRow[], rect: CellRect, prefix = 0): string | null {
  const cellCount = (rect.r2 - rect.r1 + 1) * (rect.c2 - rect.c1 + 1)
  if (cellCount < 2) { return tr('table.atLeastTwoCells') }
  const types = new Set<TableRowType>()
  for (let r = rect.r1; r <= rect.r2; r++) { types.add(rows[r]!.type) }
  if (types.has('grid') && (rect.r1 !== rect.r2 || rect.c2 >= prefix)) return tr('grid.merge-invalid')
  if (types.size > 1) { return tr('table.crossRowTypes') }
  // 数据行按列表逐项展开，模板静态纵向 span 复制到每个数据行会错位：
  // 跨行合并一律拒绝（横向单行合并不受限），纵向同值归并用单元格属性「按值合并」表达
  if (rect.r2 > rect.r1 && types.has('data')) {
    return tr('table.dataVerticalMerge')
  }
  // 与已有合并区部分重叠：normalize 后矩形应与选区一致
  const norm = normalizeSelection(rows, { r: rect.r1, c: rect.c1 }, { r: rect.r2, c: rect.c2 })
  if (norm.r1 !== rect.r1 || norm.c1 !== rect.c1 || norm.r2 !== rect.r2 || norm.c2 !== rect.c2) {
    return tr('table.partialOverlap')
  }
  return null
}

/** 合并：左上为主格，非空内容空格拼接并入主格 */
export function mergeCells(rows: TableRow[], rect: CellRect): void {
  assertNoNestedChildren(rows, rect)
  const main = rows[rect.r1]!.cells[rect.c1]!
  const contents: string[] = []
  for (let r = rect.r1; r <= rect.r2; r++) {
    for (let c = rect.c1; c <= rect.c2; c++) {
      const cell = rows[r]!.cells[c]!
      if (cell.formatter) { contents.push(cell.formatter) }
      if (r === rect.r1 && c === rect.c1) { continue }
      cell.merged = true
      cell.rowspan = 1
      cell.colspan = 1
      cell.formatter = ''
    }
  }
  main.rowspan = rect.r2 - rect.r1 + 1
  main.colspan = rect.c2 - rect.c1 + 1
  main.formatter = contents.join(' ')
}

/** 拆分选区内所有合并格：占位格恢复并复制主格样式 */
export function splitCells(rows: TableRow[], rect: CellRect): void {
  assertNoNestedChildren(rows, rect)
  for (let r = rect.r1; r <= rect.r2; r++) {
    for (let c = rect.c1; c <= rect.c2; c++) {
      const cell = rows[r]!.cells[c]!
      if (!cell.merged && ((cell.rowspan ?? 1) > 1 || (cell.colspan ?? 1) > 1)) {
        const span = getSpanRect(rows, r, c)
        const styleSrc = cell
        for (let sr = span.r1; sr <= span.r2; sr++) {
          for (let sc = span.c1; sc <= span.c2; sc++) {
            const t = rows[sr]!.cells[sc]!
            t.merged = false
            t.rowspan = 1
            t.colspan = 1
            copyCellStyle(styleSrc, t)
          }
        }
        cell.rowspan = 1
        cell.colspan = 1
      }
    }
  }
}

/** 含嵌套子元素的单元格参与合并/拆分会丢失子树，入口直接拒绝。 */
function assertNoNestedChildren(rows: TableRow[], rect: CellRect): void {
  for (let r = rect.r1; r <= rect.r2; r++) {
    for (let c = rect.c1; c <= rect.c2; c++) {
      const cell = rows[r]?.cells[c]
      if (cell?.children?.length) throw new Error(tr('table.nestedCellStructure'))
    }
  }
}

function copyCellStyle(src: TableCell, dst: TableCell): void {
  if (src === dst) { return }
  dst.align = src.align
  dst.valign = src.valign
  dst.fontSize = src.fontSize
  dst.fontFamily = src.fontFamily
  dst.fontWeight = src.fontWeight
  dst.color = src.color
  dst.backgroundColor = src.backgroundColor
  dst.borders = src.borders ? deepClone(src.borders) : undefined
  dst.padding = src.padding
  dst.wordWrap = src.wordWrap
}

/** 表格属性面板与右键菜单共用的插入位置语义 */
export type TableInsertPosition =
  | 'row-first-before' | 'row-first-after' | 'row-last-after' | 'row-above' | 'row-below'
  | 'col-first-before' | 'col-first-after' | 'col-last-after' | 'col-left' | 'col-right'

export type TableInsertPlan =
  | { ok: true; tableRows: TableRow[]; tableColWidths: number[]; replacesGridContent: boolean }
  | { ok: false; error: string }

/**
 * 插入行列的纯函数试算：在深拷贝上映射位置、校验列宽上限与网格规则，
 * 返回写回用的矩阵与替换确认标志；失败返回拒绝原因，入参始终不变。
 */
export function planTableInsert(
  options: ElementOptions,
  position: TableInsertPosition,
  selection: CellRect | null,
  maxTableWidth: number,
): TableInsertPlan {
  const srcRows = options.tableRows
  const srcCols = options.tableColWidths
  if (!srcRows?.length || !srcCols?.length) {
    return { ok: false, error: tr('table.insertUnavailable') }
  }
  const rows = deepClone(srcRows)
  const cols = deepClone(srcCols)
  const isRow = position.startsWith('row-')
  const isRelative = position === 'row-above' || position === 'row-below'
    || position === 'col-left' || position === 'col-right'
  let index: number
  if (isRelative) {
    if (!selection
      || selection.r1 < 0 || selection.r1 > selection.r2 || selection.r2 >= rows.length
      || selection.c1 < 0 || selection.c1 > selection.c2 || selection.c2 >= cols.length) {
      return { ok: false, error: tr('table.k462') }
    }
    index = isRow
      ? (position === 'row-above' ? selection.r1 : selection.r2)
      : (position === 'col-left' ? selection.c1 : selection.c2)
  } else {
    index = position === 'row-last-after' ? rows.length - 1
      : position === 'col-last-after' ? cols.length - 1 : 0
  }
  if (isRow) {
    insertRow(rows, index, position === 'row-first-before' || position === 'row-above' ? 'above' : 'below')
  } else {
    const totalWidth = cols.reduce((s, w) => s + w, 0) + (cols[index] ?? 0)
    if (totalWidth > maxTableWidth) {
      return { ok: false, error: tr('table.k460', { v0: Math.round(totalWidth * 10) / 10, v1: maxTableWidth }) }
    }
    insertCol(rows, cols, index, position === 'col-first-before' || position === 'col-left' ? 'left' : 'right')
  }
  const draft = { ...options, tableRows: rows, tableColWidths: cols }
  const error = gridEditError(draft)
  if (error) return { ok: false, error }
  return { ok: true, tableRows: rows, tableColWidths: cols, replacesGridContent: gridReplacesContent(draft) }
}

/** 插入行。index 为参照行，position 决定插在其上方或下方 */
export function insertRow(rows: TableRow[], index: number, position: 'above' | 'below'): void {
  const insertAt = position === 'above' ? index : index + 1
  const ref = rows[index]!
  const colCount = ref.cells.length
  // 参照行为 data 时新行降级为 header（data 全表唯一）
  const type: TableRowType = ref.type === 'data' ? 'header' : ref.type
  const newRow: TableRow = {
    id: `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    height: ref.height,
    // 新表头/表脚行沿用相邻同类行的重复设置：漏勾会让续片只重复部分行，多级表头或表脚块断裂
    ...(type === 'header' || type === 'footer'
      ? { repeatOnPage: [rows[insertAt - 1], rows[insertAt]].find(r => r?.type === type)?.repeatOnPage === true }
      : {}),
    cells: type === 'grid'
      ? ref.cells.map(cell => ({ ...deepClone(cell), id: genCellId() }))
      : Array.from({ length: colCount }, () => createCell()),
  }
  // 处理跨越插入边界的纵向合并：主格 rowspan+1，新行对应格置 merged
  for (let c = 0; c < colCount; c++) {
    if (insertAt > 0 && insertAt < rows.length) {
      const span = getSpanRect(rows, insertAt - 1, c)
      if (span.r1 < insertAt && span.r2 >= insertAt) {
        const main = rows[span.r1]!.cells[span.c1]!
        main.rowspan = (main.rowspan ?? 1) + 1
        newRow.cells[c]!.merged = true
      }
    }
  }
  rows.splice(insertAt, 0, newRow)
}

/** 删除行；主格在被删行时移交下一行 */
export function deleteRow(rows: TableRow[], index: number): string | null {
  if (rows.length <= 1) { return tr('table.lastRow') }
  const row = rows[index]!
  const colCount = row.cells.length
  for (let c = 0; c < colCount; c++) {
    const cell = row.cells[c]!
    if (!cell.merged && (cell.rowspan ?? 1) > 1) {
      // 主格在被删行：移交到下一行
      const next = rows[index + 1]!.cells[c]!
      Object.assign(next, deepClone(cell), { id: next.id })
      next.rowspan = (cell.rowspan ?? 1) - 1
      next.merged = false
    } else if (cell.merged) {
      // 被删行处于某纵向合并中间：主格 rowspan-1
      const span = getSpanRect(rows, index, c)
      if (span.r1 < index && span.c1 === c) {
        const main = rows[span.r1]!.cells[span.c1]!
        main.rowspan = (main.rowspan ?? 1) - 1
      }
    }
  }
  rows.splice(index, 1)
  return null
}

/** 插入列 */
export function insertCol(
  rows: TableRow[], colWidths: number[], index: number, position: 'left' | 'right',
): void {
  const insertAt = position === 'left' ? index : index + 1
  colWidths.splice(insertAt, 0, colWidths[index]!)
  for (const row of rows) {
    const newCell = createCell()
    if (insertAt > 0 && insertAt < row.cells.length) {
      const r = rows.indexOf(row)
      const span = getSpanRect(rows, r, insertAt - 1)
      if (span.c1 < insertAt && span.c2 >= insertAt) {
        const main = rows[span.r1]!.cells[span.c1]!
        // 每个横跨行都会命中一次，只在主格所在行加 colspan
        if (r === span.r1) { main.colspan = (main.colspan ?? 1) + 1 }
        newCell.merged = true
      }
    }
    row.cells.splice(insertAt, 0, newCell)
  }
}

/** 删除列；主格在被删列时移交右侧列 */
export function deleteCol(rows: TableRow[], colWidths: number[], index: number): string | null {
  if (colWidths.length <= 1) { return tr('table.lastColumn') }
  for (let r = 0; r < rows.length; r++) {
    const cell = rows[r]!.cells[index]!
    if (!cell.merged && (cell.colspan ?? 1) > 1) {
      const next = rows[r]!.cells[index + 1]!
      Object.assign(next, deepClone(cell), { id: next.id })
      next.colspan = (cell.colspan ?? 1) - 1
      next.merged = false
    } else if (cell.merged) {
      const span = getSpanRect(rows, r, index)
      if (span.c1 < index && span.r1 === r) {
        const main = rows[span.r1]!.cells[span.c1]!
        main.colspan = (main.colspan ?? 1) - 1
      }
    }
  }
  for (const row of rows) { row.cells.splice(index, 1) }
  colWidths.splice(index, 1)
  return null
}

// 整段同时转换，避免从默认的「数据、小计、汇总」切换时出现非法中间态。
function changeGridRange(rows: TableRow[], start: number, end: number, type: TableRowType): string | null {
  const types = rows.map((r, i) => i >= start && i <= end ? type : r.type)
  if (types.includes('grid')) {
    const first = types.indexOf('grid')
    const last = types.lastIndexOf('grid')
    if (types.some((t, i) => t !== (i < first ? 'header' : i > last ? 'footer' : 'grid'))) {
      return tr('grid.row-mixed')
    }
  } else if (type === 'data' && start !== end) return tr('table.batchDataRow')
  else if (type === 'subtotal' || type === 'summary') return tr('table.subtotalAfterData')
  for (let i = start; i <= end; i++) {
    const row = rows[i]!
    row.type = type
    if (type === 'header' || type === 'footer') row.repeatOnPage = rows.some(r => r.type === type && r.repeatOnPage)
    else delete row.repeatOnPage
  }
  return null
}

/** 仅修改网格块尾部，保留表头、表脚和未删除的行标识。 */
export function resizeGridRows(rows: TableRow[], count: number): void {
  const first = rows.findIndex(row => row.type === 'grid')
  if (first < 0 || !Number.isSafeInteger(count) || count < 1) return
  const size = rows.filter(row => row.type === 'grid').length
  if (size > count) rows.splice(first + count, size - count)
  for (let i = size; i < count; i++) insertRow(rows, first + i - 1, 'below')
}

/**
 * 行类型变更校验 + 写入。
 * 约束：header 顶部连续；data 唯一；subtotal/footer/summary 在 data 之后；
 * 固定顺序 subtotal → summary → footer；footer 行必须连续且位于最末（整块原子）。
 */
export function setRowType(
  rows: TableRow[], index: number, type: TableRowType,
): string | null {
  if (type === 'grid' || rows.some(r => r.type === 'grid')) {
    return changeGridRange(rows, index, index, type)
  }
  if (type === 'data') {
    const existing = rows.findIndex((r, i) => r.type === 'data' && i !== index)
    if (existing >= 0) { return tr('table.dataRowExists', { row: existing + 1 }) }
  }
  if (type === 'header') {
    // 设置后 header 行必须从第 0 行起连续
    for (let i = 0; i < index; i++) {
      if (rows[i]!.type !== 'header') { return tr('table.headerContinuous') }
    }
  }
  if (type === 'subtotal' || type === 'summary') {
    const dataIdx = rows.findIndex(r => r.type === 'data')
    if (dataIdx < 0) { return tr('table.subtotalAfterData') }
    if (index < dataIdx) { return tr('table.subtotalBeforeData') }
  }
  if (type === 'subtotal') {
    // 目标状态：本行设为小计后，其上方不得存在表脚或汇总行（小计必须位于二者之前）
    if (rows.slice(0, index).some(r => r.type === 'footer')) return tr('table.subtotalBeforeFooter')
    if (rows.slice(0, index).some(r => r.type === 'summary')) return tr('table.subtotalBeforeSummary')
  }
  if (type === 'summary') {
    // 汇总必须位于小计之后、表脚之前
    if (rows.slice(0, index).some(r => r.type === 'footer')) return tr('table.summaryBeforeFooter')
    if (rows.slice(index + 1).some(r => r.type === 'subtotal')) return tr('table.summaryAfterSubtotal')
  }
  if (type === 'footer') {
    const dataIdx = rows.findIndex(r => r.type === 'data')
    if (dataIdx < 0) return tr('table.footerAfterData')
    if (index < dataIdx) return tr('table.footerBeforeData')
    // 表脚是最后一段：其后不能再有任何非 footer 行
    if (rows.slice(index + 1).some(r => r.type !== 'footer')) return tr('table.footerMustBeLast')
    // 目标状态下所有 footer 行必须连续
    const next = rows.map((r, i) => (i === index ? { ...r, type } : r))
    const first = next.findIndex(r => r.type === 'footer')
    const last = next.length - 1 - [...next].reverse().findIndex(r => r.type === 'footer')
    for (let i = first; i <= last; i++) {
      if (next[i]!.type !== 'footer') return tr('table.footerContinuous')
    }
  }
  // 取消 header 时校验剩余 header 仍连续（中间行取消会断开）
  if (rows[index]!.type === 'header' && type !== 'header') {
    for (let i = index + 1; i < rows.length; i++) {
      if (rows[i]!.type === 'header') { return tr('table.headerBreak') }
    }
  }
  rows[index]!.type = type
  if (type === 'header') {
    // 多级表头作为一个结构整体重复：新表头行沿用相邻表头行的设置，避免漏勾导致续片表头断裂
    const neighbour = [rows[index - 1], rows[index + 1]].find(r => r?.type === 'header')
    rows[index]!.repeatOnPage = rows[index]!.repeatOnPage !== undefined
      ? rows[index]!.repeatOnPage === true
      : neighbour?.repeatOnPage === true
  } else {
    if (type === 'footer') {
      // 转为表脚时默认不重复；相邻表脚已开启时沿用，保证整块一致
      const neighbour = [rows[index - 1], rows[index + 1]].find(r => r?.type === 'footer')
      rows[index]!.repeatOnPage = neighbour?.repeatOnPage === true
    } else {
      delete rows[index]!.repeatOnPage
    }
  }
  return null
}

/**
 * 批量设置闭区间 [r1, r2] 的行类型（选区覆盖的多行）。
 * 单行委托 setRowType；多行先在深拷贝上按正序、倒序各试算一次——进表头需正序，
 * 构造靠尾的表脚块与「汇总在小计之后」需倒序。全部行合法才把试算结果的类型与
 * 重复设置回写真实行，任一行失败则整批不生效。数据行整表唯一，多行区间直接拒绝。
 */
export function setRowTypeRange(
  rows: TableRow[], r1: number, r2: number, type: TableRowType,
): string | null {
  const start = Math.min(r1, r2)
  const end = Math.max(r1, r2)
  if (type === 'grid' || rows.some(r => r.type === 'grid')) {
    return changeGridRange(rows, start, end, type)
  }
  if (start === end) return setRowType(rows, start, type)
  if (type === 'data') return tr('table.batchDataRow')

  const indexes = Array.from({ length: end - start + 1 }, (_, i) => start + i)
  type Attempt = { draft: TableRow[]; error: null } | { draft: null; error: string }
  const attempt = (order: number[]): Attempt => {
    const draft = deepClone(rows)
    for (const index of order) {
      const error = setRowType(draft, index, type)
      if (error) return { draft: null, error }
    }
    return { draft, error: null }
  }

  const first = attempt(indexes)
  const applied = first.error === null ? first : attempt([...indexes].reverse())
  if (applied.error !== null) return first.error
  for (const index of indexes) {
    rows[index]!.type = applied.draft[index]!.type
    if (applied.draft[index]!.repeatOnPage === undefined) delete rows[index]!.repeatOnPage
    else rows[index]!.repeatOnPage = applied.draft[index]!.repeatOnPage
  }
  return null
}

/**
 * 统一设置表头区的「每页顶部重复」。
 * 多级表头的各行由 rowspan/colspan 连成结构整体，只勾选其中部分行会让续片表头被切在半截上，
 * 因此该开关作用于整个表头区（第 0 行起的连续 header 行）而非单行。
 */
export function setHeaderRepeat(rows: TableRow[], enabled: boolean): void {
  for (const row of rows) {
    if (row.type !== 'header') break
    row.repeatOnPage = enabled
  }
}

/**
 * 统一设置表脚块的「每页重复」。
 * 表脚是整块原子：所有 footer 行共用同一开关，避免只重复部分行把表脚拆开。
 */
export function setFooterRepeat(rows: TableRow[], enabled: boolean): void {
  for (const row of rows) {
    if (row.type !== 'footer') continue
    row.repeatOnPage = enabled
  }
}

export type BorderPreset = 'all' | 'outer' | 'inner' | 'none'

/** 按预设批量写边框；none 时清空选区内所有格的 borders */
export function applyBorderPreset(
  rows: TableRow[], rect: CellRect, preset: BorderPreset, border: TableCellBorder,
): void {
  for (let r = rect.r1; r <= rect.r2; r++) {
    for (let c = rect.c1; c <= rect.c2; c++) {
      const cell = rows[r]!.cells[c]!
      if (cell.merged) { continue }
      if (preset === 'none') {
        delete cell.borders
        continue
      }
      const span = getSpanRect(rows, r, c)
      const atTop = span.r1 === rect.r1
      const atBottom = span.r2 === rect.r2
      const atLeft = span.c1 === rect.c1
      const atRight = span.c2 === rect.c2
      const b = { ...(cell.borders ?? {}) }
      if (preset === 'all') {
        b.top = { ...border }; b.bottom = { ...border }; b.left = { ...border }; b.right = { ...border }
      } else if (preset === 'outer') {
        if (atTop) { b.top = { ...border } }
        if (atBottom) { b.bottom = { ...border } }
        if (atLeft) { b.left = { ...border } }
        if (atRight) { b.right = { ...border } }
      } else if (preset === 'inner') {
        if (!atTop) { b.top = { ...border } }
        if (!atBottom) { b.bottom = { ...border } }
        if (!atLeft) { b.left = { ...border } }
        if (!atRight) { b.right = { ...border } }
      }
      cell.borders = b
    }
  }
}

/** 线型/宽度/颜色是待应用规格（初值取自选区真实边框）的文案语义键 */
export const CELL_BORDER_APPLY_HINT_KEY = 'constants.hint.border.pending'

/** 多选态边框说明语义键：多选不回显单格，三行只作批写规格 */
export const CELL_BORDER_APPLY_HINT_MULTI_KEY = 'constants.hint.border.multi'

/** 单格四边规格不一致的说明语义键：不一致的字段显示「混合」，未改项批写仍按缺省档 */
export const CELL_BORDER_APPLY_HINT_MIXED_KEY = 'constants.hint.border.mixed'

/**
 * 单边写入：只动那一条边，其余三边原样保留。
 * 属性台勾选框与工具栏单边按钮共用此口径——早先属性台按「本地勾选集合」整组覆盖，
 * 勾一条边会把模型里已有的另外三条边删掉。
 * border 传 null 即撤掉该边；四条边撤空后不留空对象。
 */
export function setCellBorderEdge(
  cell: TableCell, side: keyof TableCellBorders, border: TableCellBorder | null,
): void {
  const nb = { ...(cell.borders ?? {}) } as TableCellBorders
  if (border) nb[side] = { ...border }
  else delete nb[side]
  cell.borders = nb.top || nb.right || nb.bottom || nb.left ? nb : undefined
}

/** 选区内的可写单元格（跳过被合并覆盖的占位格）：单/多选判定、共有类型、边框派生都以此为准 */
export function collectWritableCells(rows: TableRow[], rect: CellRect): TableCell[] {
  const out: TableCell[] = []
  for (let r = rect.r1; r <= rect.r2; r++) {
    for (let c = rect.c1; c <= rect.c2; c++) {
      const cell = rows[r]?.cells[c]
      if (cell && !cell.merged) out.push(cell)
    }
  }
  return out
}

/**
 * 单元格台模式：可写格=1 为单选，≥2 为多选。
 * 跨行/跨列的合并格虽然 rect 跨多个下标，但只有一个可写主格，仍按单选处理（正常回显）。
 */
export function resolveCellGroupMode(
  rows: TableRow[], rect: CellRect,
): { mode: 'single' | 'multi'; count: number } {
  const count = collectWritableCells(rows, rect).length
  return { mode: count > 1 ? 'multi' : 'single', count }
}

/**
 * 多选时类型专属行（码制/条宽/静区/缩放…）的共有类型：全部可写格同类型才返回该类型，
 * 混合返回 null。text 是合法返回值（未设置 cellType 即 text），供调用方决定文字类行是否出现。
 */
export function resolveSharedCellType(rows: TableRow[], rect: CellRect): TableCellType | null {
  const cells = collectWritableCells(rows, rect)
  if (!cells.length) return null
  const first = cells[0]!.cellType ?? 'text'
  return cells.every(c => (c.cellType ?? 'text') === first) ? first : null
}

/**
 * 单元格台「线型 / 宽度 / 颜色」三行的待应用规格（方案 B：跟着选区走，不再存本地草稿）。
 * 取选区内所有可写格已存在的边：规格全一致就回显该值，不一致逐字段给 mixed（界面留空报「混合」），
 * 一条边都没有给 undefined——由界面落回缺省档，保证点预设真的出框。
 * 多选时界面不调用本函数（只回显单格配置），由缺省档充当批写源。
 */
export function resolveCellBorderDisplay(rows: TableRow[], rect: CellRect): BorderSpecDisplay {
  const edges: TableCellBorder[] = []
  for (const cell of collectWritableCells(rows, rect)) {
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const b = cell.borders?.[side]
      if (b) edges.push(b)
    }
  }
  const pick = (get: (b: TableCellBorder) => string | number | undefined) => {
    if (!edges.length) return undefined
    const first = get(edges[0]!)
    return edges.every(b => get(b) === first) ? first : 'mixed'
  }
  return {
    width: pick(b => b.width) as BorderSpecDisplay['width'],
    style: pick(b => b.style) as BorderSpecDisplay['style'],
    color: pick(b => b.color) as BorderSpecDisplay['color'],
  }
}

/** 设计态下无边框单元格的辅助虚线：与背景网格线同风格（浅灰虚线），略深保证可读 */
export const GHOST_BORDER_CSS = '1px dashed rgba(0,0,0,0.18)'

/**
 * 解析单元格某条边的最终 CSS border 值。
 * - 有真实边框（style 非 none）→ 返回 `${width}pt ${style} ${color}`
 * - 设计态且开关开启、且该边无边框 → 返回虚拟虚线（仅设计稿展示，不影响预览/打印）
 * - 其余情况（预览态 / 开关关闭）→ 'none'
 */
export function resolveCellBorderCss(
  b: TableCellBorder | undefined,
  opts: { designMode?: boolean; showGhostBorder?: boolean } = {},
): string {
  if (b && b.style !== 'none') return `${b.width}pt ${b.style} ${b.color}`
  if (opts.designMode && opts.showGhostBorder !== false) return GHOST_BORDER_CSS
  return 'none'
}

/** 表格元素尺寸派生：options.width/height 恒等于列宽和/行高和（mm），与渲染端一致 */
export function syncTableElementSize(options: ElementOptions): void {
  const wMm = (options.tableColWidths ?? []).reduce((s, w) => s + w, 0)
  const hMm = (options.tableRows ?? []).reduce((s, r) => s + r.height, 0)
  options.width = Math.round(wMm * 100) / 100
  options.height = Math.round(hMm * 100) / 100
}

/** 列宽拖拽的最小列宽（mm），与属性面板列宽输入下限一致 */
export const MIN_COL_WIDTH_MM = 5

/** 表格行高编辑下限（mm），与属性面板行高输入下限一致（与流式列表行高语义独立） */
export const MIN_ROW_HEIGHT_MM = 3

/** 表格整体缩放返回的不可变补丁（width/height 为量化后矩阵之和，不再二次派生） */
export interface TableResizePatch {
  width: number
  height: number
  tableColWidths: number[]
  tableRows: TableRow[]
}

const SCALE_NOOP_EPSILON_MM = 0.1

/** 量化到 0.1mm 整数单位（tenth） */
function toTenths(mm: number): number {
  return Math.round(mm * 10)
}

/** 0.1mm 整数单位转回 mm（消除二进制浮点尾差） */
function fromTenths(tenths: number): number {
  return Math.round(tenths) / 10
}

/**
 * 将正数序列按原比例分摊到目标总和（0.1mm 粒度），采用「迭代下限冻结 + 最大余数法」：
 * - 每项严格不低于 mins[i]；
 * - 目标低于下限和时直接返回下限和；
 * - 否则数学上保证 sum(result) === round(targetMm * 10) / 10 且未触底项保持原始比例。
 */
function distributeScaledDimension(
  values: readonly number[],
  mins: readonly number[],
  targetMm: number,
): number[] {
  const n = values.length
  if (n === 0) return []

  const minTenths = mins.map(toTenths)
  const minSumTenths = minTenths.reduce((s, v) => s + v, 0)
  const targetTenths = Math.max(minSumTenths, toTenths(targetMm))

  if (targetTenths <= minSumTenths) {
    return minTenths.map(fromTenths)
  }

  // 1. 迭代下限冻结（water-filling）：锁定触底项后将剩余预算按原比例重分配给未冻结项
  const frozen = new Array<boolean>(n).fill(false)
  const exactTenths = new Array<number>(n).fill(0)
  for (;;) {
    let frozenSum = 0
    let freeOrigSum = 0
    let freeCount = 0
    for (let i = 0; i < n; i++) {
      if (frozen[i]) {
        frozenSum += minTenths[i]!
      } else {
        freeOrigSum += Math.max(0, values[i]!)
        freeCount++
      }
    }
    const remaining = targetTenths - frozenSum
    if (freeCount === 0 || remaining <= 0) {
      for (let i = 0; i < n; i++) {
        if (!frozen[i]) exactTenths[i] = minTenths[i]!
      }
      break
    }

    let newlyFrozen = false
    for (let i = 0; i < n; i++) {
      if (frozen[i]) continue
      const share = freeOrigSum > 0
        ? (remaining * Math.max(0, values[i]!)) / freeOrigSum
        : remaining / freeCount
      if (share <= minTenths[i]!) {
        frozen[i] = true
        exactTenths[i] = minTenths[i]!
        newlyFrozen = true
      } else {
        exactTenths[i] = share
      }
    }
    if (!newlyFrozen) break
  }

  // 2. 最大余数法（Largest Remainder）：在满足 >= minTenths[i] 前提下精确凑齐 targetTenths
  const resultTenths = new Array<number>(n)
  const remainders: Array<{ index: number; rem: number }> = []
  let floorSum = 0
  for (let i = 0; i < n; i++) {
    if (frozen[i]) {
      resultTenths[i] = minTenths[i]!
      floorSum += minTenths[i]!
    } else {
      const fl = Math.max(minTenths[i]!, Math.floor(exactTenths[i]!))
      resultTenths[i] = fl
      floorSum += fl
      remainders.push({ index: i, rem: exactTenths[i]! - fl })
    }
  }

  let deficit = targetTenths - floorSum
  if (deficit > 0 && remainders.length > 0) {
    remainders.sort((a, b) => (b.rem - a.rem) || (a.index - b.index))
    for (let k = 0; k < deficit; k++) {
      const idx = remainders[k % remainders.length]!.index
      resultTenths[idx]! += 1
    }
  } else if (deficit < 0) {
    // 极端浮点向下调整：只从高于下限的项扣减
    remainders.sort((a, b) => (a.rem - b.rem) || (b.index - a.index))
    for (const item of remainders) {
      while (deficit < 0 && resultTenths[item.index]! > minTenths[item.index]!) {
        resultTenths[item.index]! -= 1
        deficit += 1
      }
      if (deficit === 0) break
    }
  }

  return resultTenths.map(fromTenths)
}

/**
 * 表格整体缩放纯函数：按比例分摊目标宽高到 `tableColWidths` 与 `tableRows[].height`。
 * - 不修改入参；行对象浅拷贝仅改 `height`，`cells` 引用不变；
 * - 存量低于标准下限的列/行以下限 `min(标准下限, 原值)` 保护，不强行拉宽；
 * - 宽度上限仅在宽度维度实际变化时按 `effectiveMax = max(maxWidth, 当前列宽和)` 封顶；
 * - 单维目标与当前和在 0.1mm 内相等时原样返回，避免纯高度缩放改写列宽。
 */
export function scaleTableMatrix(
  source: Pick<ElementOptions, 'tableColWidths' | 'tableRows'>,
  targetWidth: number,
  targetHeight: number,
  maxWidth?: number,
): TableResizePatch {
  const srcCols = source.tableColWidths ?? []
  const srcRows = source.tableRows ?? []

  const curWidth = srcCols.reduce((s, w) => s + w, 0)
  const curHeight = srcRows.reduce((s, r) => s + r.height, 0)

  // 宽度维度
  let nextCols: number[]
  let nextWidth: number
  if (srcCols.length === 0) {
    nextCols = []
    nextWidth = 0
  } else if (!Number.isFinite(targetWidth) || Math.abs(targetWidth - curWidth) < SCALE_NOOP_EPSILON_MM) {
    nextCols = [...srcCols]
    nextWidth = Math.round(curWidth * 100) / 100
  } else {
    const colMins = srcCols.map(w => Math.min(MIN_COL_WIDTH_MM, Math.max(0, w)))
    const effectiveMax = maxWidth !== undefined && Number.isFinite(maxWidth)
      ? Math.max(maxWidth, curWidth)
      : Infinity
    const boundedTargetW = Math.min(targetWidth, effectiveMax)
    nextCols = distributeScaledDimension(srcCols, colMins, boundedTargetW)
    nextWidth = fromTenths(nextCols.reduce((s, w) => s + toTenths(w), 0))
  }

  // 高度维度
  let nextRows: TableRow[]
  let nextHeight: number
  if (srcRows.length === 0) {
    nextRows = []
    nextHeight = 0
  } else if (!Number.isFinite(targetHeight) || Math.abs(targetHeight - curHeight) < SCALE_NOOP_EPSILON_MM) {
    nextRows = srcRows.map(r => ({ ...r }))
    nextHeight = Math.round(curHeight * 100) / 100
  } else {
    const srcHeights = srcRows.map(r => r.height)
    const rowMins = srcHeights.map(h => Math.min(MIN_ROW_HEIGHT_MM, Math.max(0, h)))
    const nextHeights = distributeScaledDimension(srcHeights, rowMins, targetHeight)
    // 十分位余数不能只落到最后一个网格行，否则缩放后同构校验失败。
    const grid = srcRows.flatMap((r, i) => r.type === 'grid' ? [nextHeights[i]!] : [])
    const common = grid.length ? grid.reduce((sum, h) => sum + h, 0) / grid.length : 0
    nextRows = srcRows.map((r, i) => ({ ...r, height: r.type === 'grid' ? common : nextHeights[i]! }))
    nextHeight = fromTenths(nextHeights.reduce((s, h) => s + toTenths(h), 0))
  }

  return {
    width: nextWidth,
    height: nextHeight,
    tableColWidths: nextCols,
    tableRows: nextRows,
  }
}

/**
 * 列宽拖拽钳制（纯函数，不修改入参，调用方负责回写）：
 * 返回目标列宽在 [MIN_COL_WIDTH_MM, maxTableWidth - 其余列和] 范围内的钳制值，
 * 结果保留 0.1mm 精度。maxTableWidth 为 Infinity 时不设总宽上限。
 */
export function clampResizedColumnWidth(
  colWidths: number[],
  index: number,
  targetMm: number,
  maxTableWidth: number,
): number {
  const others = colWidths.reduce((s, w, i) => (i === index ? s : s + w), 0)
  const cap = maxTableWidth === Infinity
    ? Infinity
    : Math.max(MIN_COL_WIDTH_MM, maxTableWidth - others)
  const rounded = Math.round(targetMm * 10) / 10
  return Math.min(Math.max(rounded, MIN_COL_WIDTH_MM), cap)
}
