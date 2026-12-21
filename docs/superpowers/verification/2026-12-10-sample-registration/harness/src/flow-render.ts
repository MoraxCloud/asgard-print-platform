export type FlowChildTextFit = 'clip' | 'shrink'

export interface FlowFitKeyInput {
  readonly flowId: string
  readonly itemIndex: number
  readonly childId: string
}

export interface FlowTextFitResolution {
  readonly fit: FlowChildTextFit
  readonly diagnostic?: string
}

export interface FlowChildAttributeInput {
  readonly fitKey?: string
  readonly fit: FlowChildTextFit
  readonly measureId?: string
  readonly elementId?: string
}

export interface FlowRenderChild {
  readonly id: string
  readonly type?: string
  readonly options: Readonly<Record<string, unknown>>
}

export interface FlowRenderItemInstance {
  readonly index: number
  readonly itemCtx: Readonly<Record<string, unknown>>
  readonly children: readonly FlowRenderChild[]
}

export interface TextFitHandlers {
  readonly flow: (key: string) => void
  readonly element: (key: string) => void
}

export interface FlowContainerStyleInput {
  readonly mode: 'fixed' | 'dynamic'
  readonly columns: number
  readonly gapX: number
  readonly gapY: number
  readonly itemHeight: number
}

export interface FlowRowGapInput {
  readonly rowIndex: number
  readonly sliceStart: number
  readonly gapY: number
}

export interface FlowSliceVisibilityInput {
  readonly mode: 'fixed' | 'dynamic'
  readonly itemCount: number
}

export interface FlowItemBoxStyleInput {
  readonly width: number
  readonly height: number
  readonly backgroundColor?: string
  readonly borderWidthPt?: number
  readonly borderColor?: string
  readonly borderRadiusMm?: number
}

export interface PageNumberScanNode {
  readonly formatter?: string
  readonly children?: readonly PageNumberScanNode[]
  readonly flowItemTemplate?: readonly { readonly options: { readonly formatter?: string } }[]
}

export function buildFlowFitKey(input: FlowFitKeyInput): string {
  if (input.flowId.includes('|') || input.childId.includes('|')) {
    throw new Error('flow-fit-key: flowId/childId 不得包含 "|"')
  }
  return `fi|${input.flowId}|${input.itemIndex}|${input.childId}`
}

export function resolveFlowChildTextFit(value: string | undefined): FlowTextFitResolution {
  if (value === 'shrink') return { fit: 'shrink' }
  if (value === 'autoHeight') return { fit: 'clip', diagnostic: 'flow-item.text-fit-auto-height-fallback' }
  return { fit: 'clip' }
}

export function buildFlowChildAttributes(input: FlowChildAttributeInput): string {
  return input.fit === 'shrink' && input.fitKey !== undefined ? `data-fit-key="${input.fitKey}"` : ''
}

export function applyFlowFitSizes(
  instances: readonly FlowRenderItemInstance[],
  flowId: string,
  sizes: ReadonlyMap<string, number>,
): FlowRenderItemInstance[] {
  return instances.map(instance => ({
    ...instance,
    children: instance.children.map(child => {
      const key = buildFlowFitKey({ flowId, itemIndex: instance.index, childId: child.id })
      const size = sizes.get(key)
      if (size === undefined) return child
      return { ...child, options: { ...child.options, _fitFontSize: size } }
    }),
  }))
}

export function applyTextFitKey(key: string, handlers: TextFitHandlers): void {
  if (key.startsWith('fi|')) handlers.flow(key)
  else handlers.element(key)
}

export function buildFlowContainerStyle(input: FlowContainerStyleInput): string {
  if (input.mode === 'dynamic') return 'height:auto;overflow:visible'
  return `display:grid;grid-template-columns:repeat(${input.columns},minmax(0,1fr));column-gap:${input.gapX}mm;row-gap:${input.gapY}mm;grid-auto-rows:${input.itemHeight}mm;overflow:hidden`
}

export function buildFlowItemGridColumn(span: number): string {
  return `grid-column:span ${span}`
}

export function flowRowGapBefore(input: FlowRowGapInput): number {
  return input.rowIndex > input.sliceStart ? input.gapY : 0
}

export function shouldRenderFlowSlice(input: FlowSliceVisibilityInput): boolean {
  return input.mode === 'fixed' || input.itemCount > 0
}

export function buildFlowItemBoxStyle(input: FlowItemBoxStyleInput): string {
  return `position:relative;box-sizing:border-box;width:${input.width}mm;height:${input.height}mm;background:${input.backgroundColor ?? 'transparent'};border:${input.borderWidthPt ?? 0}pt solid ${input.borderColor ?? '#333'};border-radius:${input.borderRadiusMm ?? 0}mm;overflow:hidden`
}

export function templateReferencesPageNumbers(node: PageNumberScanNode): boolean {
  const pageNumberPattern = /\{(?:pageIndex|totalPages)\b/
  if (node.formatter !== undefined && pageNumberPattern.test(node.formatter)) return true
  return node.children?.some(templateReferencesPageNumbers) ?? false
}
