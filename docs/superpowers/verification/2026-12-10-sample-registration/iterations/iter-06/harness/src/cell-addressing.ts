// 单元格子元素寻址原型：ElementPath 的层级形状、0 基行列、跨格重复 id 与正交选中态。

export interface ElementPath {
  readonly elementId: string
  readonly cell?: { readonly r: number; readonly c: number }
  readonly childId?: string
}

export interface CellNode {
  readonly r: number
  readonly c: number
  readonly children?: readonly ElementNode[]
}

export interface ElementNode {
  readonly id: string
  readonly type: string
  readonly label?: string
  readonly cells?: readonly CellNode[]
}

export type PathErrorCode =
  | 'path.invalid'
  | 'path.element-not-found'
  | 'path.cell-not-found'
  | 'path.child-not-found'

export type ResolvedPath =
  | {
      readonly ok: true
      readonly element: ElementNode
      readonly cell?: CellNode
      readonly child?: ElementNode
    }
  | {
      readonly ok: false
      readonly code: PathErrorCode
      readonly message: string
    }

export function resolvePath(root: ElementNode, path: ElementPath): ResolvedPath {
  if (path.elementId !== root.id) {
    return { ok: false, code: 'path.element-not-found', message: `找不到顶层元素 ${path.elementId}` }
  }
  if (path.childId !== undefined && path.cell === undefined) {
    return { ok: false, code: 'path.invalid', message: '子元素路径必须同时携带 cell 行列，禁止按 id 全局定位' }
  }
  if (path.cell === undefined) {
    return { ok: true, element: root }
  }

  const cell = root.cells?.find(item => item.r === path.cell?.r && item.c === path.cell?.c)
  if (cell === undefined) {
    return { ok: false, code: 'path.cell-not-found', message: `找不到单元格 ${path.cell.r}:${path.cell.c}` }
  }
  if (path.childId === undefined) {
    return { ok: true, element: root, cell }
  }

  const child = cell.children?.find(item => item.id === path.childId)
  if (child === undefined) {
    return { ok: false, code: 'path.child-not-found', message: `单元格 ${path.cell.r}:${path.cell.c} 内找不到子元素 ${path.childId}` }
  }
  return { ok: true, element: root, cell, child }
}

export interface CellChildSelection {
  readonly elementId: string
  readonly r: number
  readonly c: number
  readonly childId: string
}

export interface TableSelection {
  readonly r: number
  readonly c: number
}

export interface SelectionState {
  readonly selectedIds: readonly string[]
  readonly tableSelection: TableSelection | null
  readonly cellChildSelection: CellChildSelection | null
}

export function createSelectionState(): SelectionState {
  return { selectedIds: [], tableSelection: null, cellChildSelection: null }
}

export function selectCellChild(_state: SelectionState, selection: CellChildSelection): SelectionState {
  return { selectedIds: [], tableSelection: null, cellChildSelection: selection }
}

export function selectTableCell(_state: SelectionState, selection: TableSelection): SelectionState {
  return { selectedIds: [], tableSelection: selection, cellChildSelection: null }
}

export function selectTopLevelElement(_state: SelectionState, id: string): SelectionState {
  return { selectedIds: [id], tableSelection: null, cellChildSelection: null }
}

export type PropertyPanelTarget = 'cell-child' | 'table' | 'element' | 'page'

export function resolvePropertyPanelTarget(state: SelectionState): PropertyPanelTarget {
  if (state.cellChildSelection !== null) return 'cell-child'
  if (state.tableSelection !== null) return 'table'
  if (state.selectedIds.length > 0) return 'element'
  return 'page'
}
