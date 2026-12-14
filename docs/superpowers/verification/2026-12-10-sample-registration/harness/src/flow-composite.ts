import { pointsToMm } from '@worm-print-platform/core'

export const FLOW_ITEM_CHILD_TYPES = ['text', 'image', 'barcode', 'qrcode', 'hline', 'vline', 'rect', 'oval'] as const

export type FlowItemChildType = (typeof FLOW_ITEM_CHILD_TYPES)[number]

const FLOW_ITEM_CHILD_TYPE_SET: ReadonlySet<string> = new Set(FLOW_ITEM_CHILD_TYPES)

export interface FlowItemElement {
  readonly id: string
  readonly type: string
  readonly options: {
    readonly left: number
    readonly top: number
    readonly width?: number
    readonly height?: number
    readonly [key: string]: unknown
  }
}

export interface FlowOptions {
  readonly flowDirection?: 'row' | 'column'
  readonly flowColumns?: number
  readonly flowItemWidth?: number
  readonly flowItemHeight?: number
  readonly flowGapX?: number
  readonly flowGapY?: number
  readonly flowAutoSpan?: boolean
  readonly flowMaxSpan?: number
  readonly flowItemTemplate?: readonly FlowItemElement[]
  readonly flowItemBackgroundColor?: string
  readonly flowItemBorderWidth?: number
  readonly flowItemBorderColor?: string
  readonly flowItemBorderRadius?: number
  readonly flowRowHeight?: number
  readonly flowPaddingLeft?: number
  readonly flowPaddingRight?: number
  readonly formatter?: string
}

export interface NormalizedFlowOptions {
  readonly direction: 'row' | 'column'
  readonly columns: number
  readonly gapX: number
  readonly gapY: number
  readonly autoSpan: boolean
  readonly maxSpan: number
  readonly itemHeight: number
  readonly backgroundColor: string
  readonly borderWidthPt: number
  readonly borderColor: string
  readonly borderRadiusMm: number
}

export interface FlowItemStyleInput {
  readonly backgroundColor?: string
  readonly borderWidthPt?: number
  readonly borderColor?: string
  readonly borderRadiusMm?: number
  readonly fallbackBorderColor?: string
}

export interface FlowItemBoxInput {
  readonly width: number
  readonly height: number
  readonly borderWidthPt: number
}

export interface FlowItemContentBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface FlowTemplateDiagnostic {
  readonly code: string
  readonly itemId?: string
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function resolveColumns(value: number | undefined): number {
  return clamp(Math.round(finiteOr(value, 4)), 1, 12)
}

function resolveGapX(value: number | undefined): number {
  return clamp(finiteOr(value, 4), 0, 50)
}

function resolveRowHeight(value: number | undefined): number {
  return clamp(finiteOr(value, 8), 3, 100)
}

function resolveMaxSpan(value: number | undefined, columns: number): number {
  const fallback = Math.min(2, columns)
  return clamp(Math.round(finiteOr(value, fallback)), 1, columns)
}

function resolveItemHeight(options: FlowOptions): number {
  if (typeof options.flowItemHeight === 'number' && Number.isFinite(options.flowItemHeight)) {
    return Math.max(0, options.flowItemHeight)
  }
  return resolveRowHeight(options.flowRowHeight)
}

export function normalizeFlowOptions(options: FlowOptions): NormalizedFlowOptions {
  const direction = options.flowDirection === 'column' ? 'column' : 'row'
  const columns = direction === 'row' ? resolveColumns(options.flowColumns) : 1
  const gapX = direction === 'row' ? resolveGapX(options.flowGapX) : 0
  return {
    direction,
    columns,
    gapX,
    gapY: Math.max(0, finiteOr(options.flowGapY, 0)),
    autoSpan: options.flowAutoSpan === true,
    maxSpan: resolveMaxSpan(options.flowMaxSpan, columns),
    itemHeight: resolveItemHeight(options),
    backgroundColor: options.flowItemBackgroundColor ?? 'transparent',
    borderWidthPt: Math.max(0, finiteOr(options.flowItemBorderWidth, 0)),
    borderColor: options.flowItemBorderColor ?? '#333',
    borderRadiusMm: Math.max(0, finiteOr(options.flowItemBorderRadius, 0)),
  }
}

export function resolveFlowItemWidth(options: FlowOptions, colW: number): number {
  return Math.max(0, finiteOr(options.flowItemWidth, colW))
}

export function buildFlowItemStyle(input: FlowItemStyleInput): string {
  const backgroundColor = input.backgroundColor ?? 'transparent'
  const borderWidthPt = Math.max(0, finiteOr(input.borderWidthPt, 0))
  const borderColor = input.borderColor ?? input.fallbackBorderColor ?? '#333'
  const borderRadiusMm = Math.max(0, finiteOr(input.borderRadiusMm, 0))
  return `box-sizing:border-box;overflow:hidden;background-color:${backgroundColor};border:${borderWidthPt}pt solid ${borderColor};border-radius:${borderRadiusMm}mm;`
}

export function resolveFlowItemContentBox(input: FlowItemBoxInput): FlowItemContentBox {
  const border = pointsToMm(Math.max(0, finiteOr(input.borderWidthPt, 0)))
  return {
    x: border,
    y: border,
    width: Math.max(0, input.width - 2 * border),
    height: Math.max(0, input.height - 2 * border),
  }
}

export function validateFlowItemTemplate(template: readonly FlowItemElement[]): FlowTemplateDiagnostic[] {
  const diagnostics: FlowTemplateDiagnostic[] = []
  for (const item of template) {
    if (!FLOW_ITEM_CHILD_TYPE_SET.has(item.type)) {
      diagnostics.push({ code: 'flow-item.type-not-allowed', itemId: item.id })
      continue
    }
    const needsWidth = item.type !== 'vline'
    const needsHeight = item.type !== 'hline'
    if ((needsWidth && item.options.width === undefined) || (needsHeight && item.options.height === undefined)) {
      diagnostics.push({ code: 'flow-item.geometry-required', itemId: item.id })
    }
  }
  return diagnostics
}

export function resolveLegacyFormatter(options: FlowOptions): string | undefined {
  return options.flowItemTemplate === undefined ? options.formatter : undefined
}

export function enterItemEditing(options: FlowOptions): FlowOptions {
  return { ...options }
}

export function addFlowItemChild(options: FlowOptions, child: FlowItemElement): FlowOptions {
  return { ...options, flowItemTemplate: [...(options.flowItemTemplate ?? []), child] }
}
