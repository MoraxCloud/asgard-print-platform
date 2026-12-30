import {
  normalizeFlowOptions,
  resolveFlowItemWidth,
  type FlowOptions,
} from './flow-composite.js'

export interface FlowLayoutInput {
  readonly elementWidth: number
  readonly options: FlowOptions
  readonly itemCount: number
}

export interface FlowLayoutItem {
  readonly index: number
  readonly row: number
  readonly column: number
  readonly span: number
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface FlowLayoutDiagnostic {
  readonly code: string
  readonly itemIndex?: number
}

export interface FlowLayoutResult {
  readonly columns: number
  readonly gapX: number
  readonly gapY: number
  readonly colW: number
  readonly itemHeight: number
  readonly rows: number
  readonly items: readonly FlowLayoutItem[]
  readonly diagnostics: readonly FlowLayoutDiagnostic[]
}

interface SpanResult {
  readonly span: number
  readonly diagnostics: readonly string[]
}

function resolveSpan(options: FlowOptions, colW: number, gapX: number, columns: number, maxSpan: number): SpanResult {
  const itemWidth = resolveFlowItemWidth(options, colW)
  if (options.flowAutoSpan !== true) {
    return itemWidth > colW
      ? { span: 1, diagnostics: ['flow.item-clipped'] }
      : { span: 1, diagnostics: [] }
  }
  if (itemWidth <= colW) return { span: 1, diagnostics: [] }

  const denominator = colW + gapX
  const raw = denominator > 0 ? Math.ceil((itemWidth + gapX) / denominator) : columns + 1
  return {
    span: Math.min(raw, maxSpan, columns),
    diagnostics: raw > columns ? ['flow.item-width-exceeds'] : [],
  }
}

function readPadding(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

export function computeFlowLayout(input: FlowLayoutInput): FlowLayoutResult {
  const normalized = normalizeFlowOptions(input.options)
  const contentWidth = Math.max(0, input.elementWidth - readPadding(input.options.flowPaddingLeft) - readPadding(input.options.flowPaddingRight))

  let columns = normalized.columns
  let gapX = normalized.gapX
  let colW = columns > 0 ? (contentWidth - (columns - 1) * gapX) / columns : 0
  const diagnostics: FlowLayoutDiagnostic[] = []

  if (colW <= 0) {
    columns = 1
    gapX = 0
    colW = contentWidth
    diagnostics.push({ code: 'flow.columns-fallback' })
  }

  const { gapY, itemHeight, maxSpan } = normalized
  const items: FlowLayoutItem[] = []

  if (normalized.direction === 'column') {
    for (let index = 0; index < input.itemCount; index++) {
      items.push({
        index,
        row: index,
        column: 0,
        span: 1,
        left: 0,
        top: index * (itemHeight + gapY),
        width: contentWidth,
        height: itemHeight,
      })
    }
    return { columns: 1, gapX: 0, gapY, colW: contentWidth, itemHeight, rows: input.itemCount, items, diagnostics }
  }

  let row = 0
  let remaining = columns
  let columnCursor = 0

  for (let index = 0; index < input.itemCount; index++) {
    const spanResult = resolveSpan(input.options, colW, gapX, columns, maxSpan)
    for (const code of spanResult.diagnostics) diagnostics.push({ code, itemIndex: index })

    if (spanResult.span > remaining) {
      row++
      remaining = columns
      columnCursor = 0
    }

    items.push({
      index,
      row,
      column: columnCursor,
      span: spanResult.span,
      left: columnCursor * (colW + gapX),
      top: row * (itemHeight + gapY),
      width: spanResult.span * colW + (spanResult.span - 1) * gapX,
      height: itemHeight,
    })

    remaining -= spanResult.span
    columnCursor += spanResult.span
  }

  return {
    columns,
    gapX,
    gapY,
    colW,
    itemHeight,
    rows: input.itemCount === 0 ? 0 : row + 1,
    items,
    diagnostics,
  }
}
