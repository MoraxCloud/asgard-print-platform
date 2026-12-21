import { computeFlowLayout, type FlowLayoutItem } from './flow-layout.js'
import type { FlowOptions } from './flow-composite.js'

export type FlowBindingMode = 'legacy-text' | 'composite'

export interface FlowChildInput {
  readonly id: string
  readonly type: string
  readonly options: Readonly<Record<string, unknown>>
}

export interface FlowBoundChild {
  readonly id: string
  readonly type: string
  readonly options: Readonly<Record<string, unknown>>
}

export interface FlowItemInstance {
  readonly index: number
  readonly key?: string
  readonly itemCtx: Readonly<Record<string, unknown>>
  readonly children: readonly FlowBoundChild[]
}

export interface FlowItemPlacement {
  readonly index: number
  readonly span: number
}

export interface FlowItemRow {
  readonly items: readonly FlowItemPlacement[]
}

export interface FlowSourceResult {
  readonly key?: string
  readonly items: readonly unknown[]
  readonly diagnostics: readonly string[]
}

export interface FlowSourceInput {
  readonly data: Readonly<Record<string, unknown>>
  readonly dataSource?: string
  readonly template: readonly FlowChildInput[]
}

export interface FlowRowLayoutOptions {
  readonly flowDirection?: 'row' | 'column'
  readonly flowColumns?: number
  readonly flowItemWidth?: number
  readonly flowItemHeight?: number
  readonly flowGapX?: number
  readonly flowGapY?: number
  readonly flowAutoSpan?: boolean
  readonly flowMaxSpan?: number
  readonly flowRowHeight?: number
  readonly flowPaddingLeft?: number
  readonly flowPaddingRight?: number
}

export interface FlowBindingOptions extends FlowRowLayoutOptions {
  readonly dataSource?: string
  readonly formatter?: string
  readonly flowItemTemplate?: readonly FlowChildInput[]
}

export interface BindFlowListInput {
  readonly data: Readonly<Record<string, unknown>>
  readonly options: FlowBindingOptions
  readonly dynamic: boolean
  readonly elementWidth?: number
}

export interface BindFlowListResult {
  readonly mode: FlowBindingMode
  readonly instances?: readonly FlowItemInstance[]
  readonly rows?: readonly FlowItemRow[]
  readonly legacyFlowItems?: readonly unknown[]
  readonly legacyFlowRows?: readonly unknown[]
  readonly diagnostics: readonly string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function cloneUnknown(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cloneUnknown)
  if (isRecord(value)) return cloneRecord(value)
  return value
}

function cloneRecord(value: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const copy: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value)) copy[key] = cloneUnknown(entry)
  return copy
}

export function interpolate(template: string, ctx: Readonly<Record<string, unknown>>): string {
  return template.replace(/\{([^{}]+)\}/g, (_match, expression: string) => {
    const parts = expression.split('.')
    let value: unknown = ctx[parts[0]]
    for (const part of parts.slice(1)) value = isRecord(value) ? value[part] : undefined
    return value === undefined ? '' : String(value)
  })
}

function referencesPageNumbers(expression: string): boolean {
  return /\{(?:pageIndex|totalPages)\b/.test(expression)
}

const CONTENT_FIELDS: Readonly<Record<string, string>> = {
  text: 'formatter',
  barcode: 'formatter',
  qrcode: 'formatter',
  image: 'src',
}

function candidateExpression(child: FlowChildInput): string | undefined {
  const field = CONTENT_FIELDS[child.type]
  if (field === undefined) return undefined
  const value = child.options[field]
  return typeof value === 'string' ? value : undefined
}

export function collectFlowSourceCandidates(template: readonly FlowChildInput[]): string[] {
  const keys = new Set<string>()
  for (const child of template) {
    const expression = candidateExpression(child)
    if (expression === undefined) continue
    for (const match of expression.matchAll(/\{([A-Za-z_$][\w$]*)/g)) keys.add(match[1])
  }
  return [...keys]
}

export function resolveFlowListSource(input: FlowSourceInput): FlowSourceResult {
  if (input.dataSource !== undefined) {
    const value = input.data[input.dataSource]
    return { key: input.dataSource, items: Array.isArray(value) ? value : [], diagnostics: [] }
  }

  const candidates = collectFlowSourceCandidates(input.template).filter(key => Array.isArray(input.data[key]))
  const firstArrayKey = Object.keys(input.data).find(key => Array.isArray(input.data[key]))

  if (candidates.length === 1) {
    const key = candidates[0]
    return { key, items: input.data[key] as readonly unknown[], diagnostics: [] }
  }

  const diagnostics = candidates.length > 1 ? ['flow.source.ambiguous'] : []
  if (firstArrayKey === undefined) return { items: [], diagnostics }
  return { key: firstArrayKey, items: input.data[firstArrayKey] as readonly unknown[], diagnostics }
}

function bindFlowItemChild(child: FlowChildInput, ctx: Readonly<Record<string, unknown>>): FlowBoundChild {
  const options = cloneRecord(child.options)
  const field = CONTENT_FIELDS[child.type]
  const expression = field === undefined ? undefined : options[field]
  if (field !== undefined && typeof expression === 'string') {
    if (referencesPageNumbers(expression)) options.rawFormatter = expression
    else options[field] = interpolate(expression, ctx)
  }
  return { id: child.id, type: child.type, options }
}

export interface BuildFlowItemInstancesInput {
  readonly template: readonly FlowChildInput[]
  readonly items: readonly unknown[]
  readonly data: Readonly<Record<string, unknown>>
  readonly key?: string
}

export function buildFlowItemInstances(input: BuildFlowItemInstancesInput): FlowItemInstance[] {
  return input.items.map((item, index) => {
    const itemRecord = isRecord(item) ? item : {}
    const itemCtx: Record<string, unknown> = { ...input.data, ...itemRecord }
    if (input.key !== undefined) itemCtx[input.key] = item
    return {
      index,
      ...(input.key === undefined ? {} : { key: input.key }),
      itemCtx,
      children: input.template.map(child => bindFlowItemChild(child, itemCtx)),
    }
  })
}

export interface PageVars {
  readonly pageIndex: number
  readonly totalPages: number
}

export function renderFlowChildContent(raw: string, pageVars: PageVars, itemCtx: Readonly<Record<string, unknown>>): string {
  return interpolate(raw, { ...pageVars, data: itemCtx })
}

export interface BuildFlowItemRowsInput {
  readonly instances: readonly FlowItemInstance[]
  readonly options: FlowRowLayoutOptions
  readonly elementWidth: number
}

export function buildFlowItemRows(input: BuildFlowItemRowsInput): FlowItemRow[] {
  const layout = computeFlowLayout({
    elementWidth: input.elementWidth,
    options: input.options as FlowOptions,
    itemCount: input.instances.length,
  })
  const rows: Array<{ items: Array<{ index: number; span: number }> }> = []
  for (const item of layout.items as readonly FlowLayoutItem[]) {
    while (rows.length <= item.row) rows.push({ items: [] })
    rows[item.row].items.push({ index: item.index, span: item.span })
  }
  return rows
}

export function bindFlowList(input: BindFlowListInput): BindFlowListResult {
  const template = input.options.flowItemTemplate
  if (!Array.isArray(template)) {
    return {
      mode: 'legacy-text',
      legacyFlowItems: input.dynamic ? undefined : [],
      legacyFlowRows: input.dynamic ? [] : undefined,
      diagnostics: [],
    }
  }

  const source = resolveFlowListSource({ data: input.data, dataSource: input.options.dataSource, template })
  const instances = buildFlowItemInstances({ template, items: source.items, data: input.data, key: source.key })
  const diagnostics: string[] = []
  if (input.options.formatter !== undefined) diagnostics.push('flow-item.template-overrides-formatter')
  diagnostics.push(...source.diagnostics)

  const rows = input.dynamic
    ? buildFlowItemRows({ instances, options: input.options, elementWidth: input.elementWidth ?? 100 })
    : undefined
  return { mode: 'composite', instances, rows, diagnostics }
}

export function toRuntimeFields(result: BindFlowListResult): Record<string, unknown> {
  const fields: Record<string, unknown> = {}
  if (result.mode === 'legacy-text') {
    if (result.legacyFlowItems !== undefined) fields._flowItems = result.legacyFlowItems
    if (result.legacyFlowRows !== undefined) fields._flowRows = result.legacyFlowRows
    return fields
  }
  fields._flowItemInstances = result.instances ?? []
  if (result.rows !== undefined) fields._flowItemRows = result.rows
  if (result.diagnostics.length > 0) fields._flowItemDiagnostics = result.diagnostics
  return fields
}
