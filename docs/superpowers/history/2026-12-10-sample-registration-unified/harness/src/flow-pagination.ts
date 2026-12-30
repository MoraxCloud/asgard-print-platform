export interface FlowPaginationRowsInput {
  readonly itemRows?: readonly unknown[]
  readonly textRows?: readonly unknown[]
}

export interface FlowListKindInput {
  readonly type?: string
  readonly flowLayoutMode?: string
}

export interface RowNeedInput {
  readonly rowIndex: number
  readonly sliceStart: number
  readonly rowHeight: number
  readonly gapY: number
}

export interface FlowRowSlice {
  readonly startRow: number
  readonly endRow: number
  readonly usedHeight: number
  readonly overflow: boolean
}

export interface PaginateFlowRowsInput {
  readonly rowHeights: readonly number[]
  readonly pageHeight: number
  readonly gapY: number
}

export interface TailSliceRowsInput {
  readonly startRow: number
  readonly rowHeights: readonly number[]
  readonly gapY: number
  readonly budget: number
}

export interface FlowRowMeasureInput {
  readonly itemHeight: number
  readonly childContentHeight: number
}

export function resolveFlowPaginationRows(input: FlowPaginationRowsInput): readonly unknown[] {
  return input.itemRows ?? input.textRows ?? []
}

export function isDynamicFlowList(input: FlowListKindInput): boolean {
  return input.type === 'flowList' && input.flowLayoutMode === 'dynamic'
}

export function rowNeed(input: RowNeedInput): number {
  return input.rowHeight + (input.rowIndex > input.sliceStart ? input.gapY : 0)
}

export function paginateFlowRows(input: PaginateFlowRowsInput): FlowRowSlice[] {
  const slices: FlowRowSlice[] = []
  let startRow = 0
  while (startRow < input.rowHeights.length) {
    let endRow = startRow
    let usedHeight = 0
    while (endRow < input.rowHeights.length) {
      const need = rowNeed({
        rowIndex: endRow,
        sliceStart: startRow,
        rowHeight: input.rowHeights[endRow],
        gapY: input.gapY,
      })
      if (usedHeight + need > input.pageHeight) break
      usedHeight += need
      endRow += 1
    }
    if (endRow === startRow) {
      slices.push({ startRow, endRow: startRow, usedHeight: input.rowHeights[startRow], overflow: true })
      startRow += 1
      continue
    }
    slices.push({ startRow, endRow: endRow - 1, usedHeight, overflow: false })
    startRow = endRow
  }
  return slices
}

export function finalRowsHeight(rowHeights: readonly number[], gapY: number): number {
  if (rowHeights.length === 0) return 0
  const sum = rowHeights.reduce((total, height) => total + height, 0)
  return sum + gapY * (rowHeights.length - 1)
}

export function tailSliceRows(input: TailSliceRowsInput): number {
  let count = 0
  let usedHeight = 0
  for (let rowIndex = input.startRow; rowIndex < input.rowHeights.length; rowIndex += 1) {
    const need = rowNeed({
      rowIndex,
      sliceStart: input.startRow,
      rowHeight: input.rowHeights[rowIndex],
      gapY: input.gapY,
    })
    if (usedHeight + need > input.budget) break
    usedHeight += need
    count += 1
  }
  return count
}

export function normalizeFlowRowHeights(
  measured: readonly (number | undefined)[],
  rowCount: number,
  itemHeight: number,
): number[] {
  return Array.from({ length: rowCount }, (_value, index) => {
    const height = measured[index]
    return height !== undefined && Number.isFinite(height) && height > 0 ? height : itemHeight
  })
}

export function buildFlowMeasurePlan(rowCount: number): number[] {
  return Array.from({ length: rowCount }, (_value, index) => index)
}

export function measureFlowRowHeight(input: FlowRowMeasureInput): number {
  return input.itemHeight
}
