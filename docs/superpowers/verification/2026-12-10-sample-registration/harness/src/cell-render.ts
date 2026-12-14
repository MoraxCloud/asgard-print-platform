export interface CellChildLayout {
  readonly id: string
  readonly type: string
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  readonly fit?: string
}

export interface CellContainerHtmlInput {
  readonly children: readonly CellChildLayout[]
  readonly renderChild: (child: CellChildLayout) => string
}

export function buildCellContainerHtml(input: CellContainerHtmlInput): string {
  const children = input.children
    .map(child => `<div style="position:absolute;left:${child.left}mm;top:${child.top}mm;width:${child.width}mm;height:${child.height}mm;">${input.renderChild(child)}</div>`)
    .join('')
  return `<div style="position:relative;width:100%;height:100%;overflow:hidden;box-sizing:border-box;">${children}</div>`
}

export interface ChildScopeInput {
  readonly row: Readonly<Record<string, unknown>>
  readonly root: Readonly<Record<string, unknown>>
  readonly pageIndex: number
  readonly totalPages: number
}

export function buildChildScope(input: ChildScopeInput): Readonly<Record<string, unknown>> {
  return { ...input.root, ...input.row, pageIndex: input.pageIndex, totalPages: input.totalPages }
}

export type RenderMode = 'design' | 'preview' | 'print'

export function resolveInteractiveInstanceIndex(mode: RenderMode, instanceCount: number): number | undefined {
  if (mode !== 'design' || instanceCount <= 0) return undefined
  return 0
}

export interface RowMeasureInput {
  readonly minHeightMm: number
  readonly textFlowHeightMm: number
  readonly absoluteChildHeightsMm: readonly number[]
}

export function measureTableRowHeight(input: RowMeasureInput): number {
  // 绝对定位子元素不参与文档流，行高只看文本流高度与 min-height。
  return Math.max(input.minHeightMm, input.textFlowHeightMm)
}

export interface FitNode {
  readonly id: string
  readonly fit?: string
  readonly children?: readonly FitNode[]
  readonly cellChildren?: readonly FitNode[]
}

export function collectTopLevelFitIds(elements: readonly FitNode[]): string[] {
  return elements.filter(element => element.fit !== undefined).map(element => element.id)
}
