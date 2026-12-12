import { gridColumn, gridSettings, type GridOptions } from '../designer/utils/table-grid.js'
import type { TableCell } from '../designer/types.js'
import { pointsToMm } from '../unit-system.js'
import { estimateTextWidthMm } from './flow-list.js'
import type { RenderCell, RenderCellBorder, RenderRow } from './types.js'

function borderMm(b?: RenderCellBorder): number {
  return b && b.style !== 'none' ? pointsToMm(b.width) : 0
}

/** 未达到上限就遇到行尾时返回超出剩余列数的跨度，调用方换行后按实际列宽重算。 */
function requiredSpan(o: GridOptions, cell: TableCell, text: string, start: number, loop: number): number {
  if (!o.tableGridAllowSpan || (cell.cellType ?? 'text') !== 'text') return 1
  const widths = o.tableColWidths!
  const max = Math.min(loop, cell.gridMaxSpan ?? loop)
  const size = cell.fontSize ?? o.tableDefaultFontSize ?? 10
  // 宽拉丁字母在常用西文字体中接近整字宽，避免按普通大写字母估算时提前截断。
  const need = estimateTextWidthMm(text.replace(/[WM]/g, '一'), size)
    + 2 * (cell.padding ?? o.tableDefaultPadding ?? 1)
    + borderMm(cell.borders?.left ?? o.tableDefaultBorders?.left)
    + borderMm(cell.borders?.right ?? o.tableDefaultBorders?.right)
  let width = 0
  for (let n = 1; n < max; n++) {
    width += widths[start + n - 1] ?? 0
    if (width >= need) return n
  }
  return max
}

export interface GridBody {
  rows: RenderRow[]
  blank: RenderRow
}

/** 前缀只求值一次，循环格按记录求值。投影为普通数据行，打印端仍复用表格切片和按值合并。 */
export function layoutGrid<T>(
  o: GridOptions,
  template: RenderRow,
  list: readonly T[],
  bind: (item: T, group: TableCell[]) => Pick<RenderCell, 'content' | 'rawFormatter' | 'gridContext'>[],
): GridBody {
  const { rows: [source], columns, prefix, group } = gridSettings(o)
  const cells = source!.cells.slice(prefix, prefix + group)
  const blank: RenderRow = {
    type: 'data', height: template.height,
    cells: Array.from({ length: columns }, (_, i) => {
      const cell = template.cells[gridColumn(i, prefix, group)]!
      const borders = { ...o.tableDefaultBorders, ...cell.borders }
      const maxPad = Math.max(0, (template.height - 0.5 - (borderMm(borders.top) + borderMm(borders.bottom)) / 2) / 2)
      return {
        ...cell, borders, textFit: 'clip', wordWrap: false,
        padding: Math.min(maxPad, cell.padding ?? o.tableDefaultPadding ?? 1),
        ...(i < prefix ? {} : { content: '', rawFormatter: undefined, colspan: 1, merged: false }),
      }
    }),
  }
  const rows: RenderRow[] = []
  let col = columns
  for (const item of list) {
    const values = bind(item, cells)
    const need = (start: number) => group > 1 ? group
      : requiredSpan(o, cells[0]!, values[0]!.content, start, columns - prefix)
    let span = col === columns ? group : need(col)
    if (col + span > columns) {
      rows.push({ ...blank, cells: blank.cells.slice() })
      col = prefix
      span = need(col)
    }
    const out = rows[rows.length - 1]!.cells
    for (let j = 0; j < span; j++) {
      const value = values[j]
      out[col + j] = value
        ? { ...out[col + j]!, content: value.content, rawFormatter: value.rawFormatter,
            gridContext: value.gridContext, colspan: group === 1 ? span : 1 }
        : { ...out[col + j]!, merged: true }
    }
    col += span
  }
  return { rows, blank }
}
