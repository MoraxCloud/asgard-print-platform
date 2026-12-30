import { TABLE_CELL_CHILD_TYPES } from './cell-contract.js'
import { FLOW_ITEM_CHILD_TYPES } from './flow-composite.js'

export type Capability = 'table' | 'cellContainer' | 'flowList' | 'checkbox'

export type ContainerKind = 'tableCell' | 'flowItem'

export const SAMPLE_DETAIL_CARRIER = 'table' as const

export const GENERIC_CONTAINER_ELEMENTS: readonly string[] = []

export const CONTAINER_CAPABILITIES: readonly ContainerKind[] = ['tableCell', 'flowItem']

export const CONTAINER_CHILD_WHITELIST: Readonly<Record<ContainerKind, readonly string[]>> = {
  tableCell: TABLE_CELL_CHILD_TYPES,
  flowItem: FLOW_ITEM_CHILD_TYPES,
}

const CONTAINS: Readonly<Record<Capability, readonly Capability[]>> = {
  table: ['cellContainer', 'checkbox'],
  cellContainer: ['checkbox'],
  flowList: [],
  checkbox: [],
}

export function canContain(host: Capability, child: Capability): boolean {
  return CONTAINS[host].includes(child)
}

export const CAPABILITY_DEPENDENCIES: Readonly<Record<Capability, readonly Capability[]>> = {
  table: [],
  checkbox: [],
  cellContainer: ['checkbox'],
  flowList: [],
}

export function dependsOn(host: Capability, dependency: Capability): boolean {
  const queue: Capability[] = [...CAPABILITY_DEPENDENCIES[host]]
  const seen = new Set<Capability>()
  while (queue.length > 0) {
    const current = queue.shift()
    if (current === undefined) break
    if (current === dependency) return true
    if (seen.has(current)) continue
    seen.add(current)
    queue.push(...CAPABILITY_DEPENDENCIES[current])
  }
  return false
}

export type TextFitRequest = 'shrink' | 'clip' | 'autoHeight'

export interface TextFitDecision {
  readonly fit: 'clip' | 'shrink'
  readonly diagnostic?: string
}

export function resolveCellTextFit(hasChildren: boolean, requested: TextFitRequest | undefined): TextFitDecision {
  if (requested === 'autoHeight') return { fit: 'clip', diagnostic: 'cell.auto-height-forbidden' }
  if (hasChildren) {
    return requested === 'shrink'
      ? { fit: 'clip', diagnostic: 'cell.shrink-ignored-with-children' }
      : { fit: 'clip' }
  }
  return { fit: requested === 'shrink' ? 'shrink' : 'clip' }
}

export interface EmptyOutput {
  readonly pages: number
  readonly rows: number
  readonly frame: boolean
}

export function emptyOutput(capability: 'table' | 'flowList', mode: 'fixed' | 'dynamic' = 'fixed'): EmptyOutput {
  if (capability === 'table') return { pages: 1, rows: 14, frame: true }
  return mode === 'fixed'
    ? { pages: 1, rows: 0, frame: true }
    : { pages: 0, rows: 0, frame: false }
}

export interface ChildAddressInput {
  readonly container: ContainerKind
  readonly childId: string
  readonly elementId?: string
  readonly row?: number
  readonly col?: number
  readonly flowId?: string
  readonly itemIndex?: number
}

export function resolveChildAddress(input: ChildAddressInput): string {
  if (input.container === 'tableCell') {
    if (input.elementId === undefined || input.row === undefined || input.col === undefined) {
      throw new Error('cellChild 需要 elementId/row/col')
    }
    return `${input.elementId}#${input.row}:${input.col}/${input.childId}`
  }
  if (input.flowId === undefined || input.itemIndex === undefined) {
    throw new Error('flowItemChild 需要 flowId/itemIndex')
  }
  return `fi|${input.flowId}|${input.itemIndex}|${input.childId}`
}

export function isDeprecatedModeField(field: string): boolean {
  return field === 'tableMode'
}

export type HeightParticipant = 'textFlow' | 'absoluteChild' | 'fixedItemHeight'

export function contributesToRowHeight(participant: HeightParticipant): boolean {
  return participant === 'textFlow'
}
