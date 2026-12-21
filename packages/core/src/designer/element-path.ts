export type ElementPathStep =
  | { relation: 'cell'; row: number; column: number }
  | { relation: 'children'; id: string }
export interface ElementPath { rootId: string; steps: ElementPathStep[] }

export interface NestedElementLike {
  id: string
  type?: string
  printElementType?: { type?: string }
  options: object
}
export interface TemplateLike<E extends NestedElementLike = NestedElementLike> {
  elements: E[]
  header?: { elements: E[] }
  footer?: { elements: E[] }
}
export interface MultiPageTemplateLike<E extends NestedElementLike = NestedElementLike> { pages: TemplateLike<E>[] }
export type TemplateInput<E extends NestedElementLike = NestedElementLike> = TemplateLike<E> | MultiPageTemplateLike<E>

type PathNode<E extends NestedElementLike> = { kind: 'element'; element: E } | { kind: 'cell'; cell: { children?: E[] } }
export interface ElementPathAddress<E extends NestedElementLike = NestedElementLike> { siblings: E[]; index: number }

function stepKey(step: ElementPathStep): string {
  if (step.relation === 'cell') return `cell:${step.row}:${step.column}`
  return `${step.relation}:${encodeURIComponent(step.id)}`
}
export function elementPathKey(path: ElementPath): string {
  return [encodeURIComponent(path.rootId), ...path.steps.map(stepKey)].join('/')
}
export function parseElementPathKey(key: string): ElementPath | undefined {
  const [root, ...parts] = key.split('/')
  if (!root) return undefined
  const steps: ElementPathStep[] = []
  for (const part of parts) {
    const [name, a, b] = part.split(':')
    if (name === 'cell') {
      if (!a || !b) return undefined
      steps.push({ relation: 'cell', row: Number(a), column: Number(b) })
    } else if (name === 'children') {
      if (!a) return undefined
      steps.push({ relation: name, id: decodeURIComponent(a) })
    } else return undefined
  }
  return { rootId: decodeURIComponent(root), steps }
}
export function sameElementPath(a: ElementPath, b: ElementPath): boolean {
  return elementPathKey(a) === elementPathKey(b)
}
export function isElementPathPrefix(prefix: ElementPath, path: ElementPath): boolean {
  const p = elementPathKey(prefix)
  const k = elementPathKey(path)
  return k === p || k.startsWith(`${p}/`)
}
export function getTemplatePages<E extends NestedElementLike>(input: TemplateInput<E>): TemplateLike<E>[] {
  return 'pages' in input ? input.pages : [input]
}
function findRoot<E extends NestedElementLike>(template: TemplateInput<E>, id: string): E | undefined {
  for (const page of getTemplatePages(template)) {
    for (const list of [page.elements, page.header?.elements ?? [], page.footer?.elements ?? []]) {
      const hit = list.find((el) => el.id === id)
      if (hit) return hit
    }
  }
  return undefined
}
function elementType(el: NestedElementLike): string | undefined {
  return el.type ?? el.printElementType?.type
}
function descend<E extends NestedElementLike>(node: PathNode<E>, step: ElementPathStep): PathNode<E> | undefined {
  if (step.relation === 'cell') {
    if (node.kind !== 'element' || elementType(node.element) !== 'table') return undefined
    const rows = (node.element.options as any).tableRows
    const cell = Array.isArray(rows) ? rows[step.row]?.cells?.[step.column] : undefined
    return cell ? { kind: 'cell', cell } : undefined
  }
  if (step.relation === 'children') {
    const list = node.kind === 'cell' ? node.cell.children : (node.element.options as any).children
    const child = Array.isArray(list) ? list.find((el: E) => el.id === step.id) : undefined
    return child ? { kind: 'element', element: child } : undefined
  }
}
export function resolveElementPath<E extends NestedElementLike>(template: TemplateInput<E>, path: ElementPath): E | undefined {
  const root = findRoot(template, path.rootId)
  if (!root) return undefined
  let node: PathNode<E> = { kind: 'element', element: root }
  for (const step of path.steps) {
    const next: PathNode<E> | undefined = descend(node, step)
    if (!next) return undefined
    node = next
  }
  return node.kind === 'element' ? node.element : undefined
}

export interface TableCellPathTarget<E extends NestedElementLike = NestedElementLike> {
  table: E
  row: number
  column: number
  cell: Record<string, unknown>
}

/** 解析以 relation='cell' 结尾的路径：返回所属表格、行列与单元格本体（单元格不是 RuntimeElement）。 */
export function resolveTableCellPath<E extends NestedElementLike>(
  template: TemplateInput<E>,
  path: ElementPath,
): TableCellPathTarget<E> | undefined {
  const last = path.steps[path.steps.length - 1]
  if (!last || last.relation !== 'cell') return undefined
  const table = resolveElementPath(template, { rootId: path.rootId, steps: path.steps.slice(0, -1) })
  if (!table || elementType(table) !== 'table') return undefined
  const options = isRecord(table.options) ? table.options : {}
  const rows = options.tableRows
  const row = Array.isArray(rows) ? rows[last.row] : undefined
  const cell = isRecord(row) && Array.isArray(row.cells) ? row.cells[last.column] : undefined
  if (!isRecord(cell)) return undefined
  return { table, row: last.row, column: last.column, cell }
}

export function resolveElementPathAddress<E extends NestedElementLike>(template: TemplateInput<E>, path: ElementPath): ElementPathAddress<E> | undefined {
  const last = path.steps[path.steps.length - 1]
  if (!last || last.relation === 'cell') return undefined
  const root = findRoot(template, path.rootId)
  if (!root) return undefined
  let node: PathNode<E> = { kind: 'element', element: root }
  for (const step of path.steps.slice(0, -1)) {
    const next: PathNode<E> | undefined = descend(node, step)
    if (!next) return undefined
    node = next
  }
  const siblings = node.kind === 'cell' ? node.cell.children : (node.element.options as any).children
  if (!Array.isArray(siblings)) return undefined
  const index = siblings.findIndex((el: E) => el.id === last.id)
  return index < 0 ? undefined : { siblings, index }
}

export function parentElementPath(path: ElementPath): ElementPath | null {
  if (path.steps.length === 0) return null
  return { rootId: path.rootId, steps: path.steps.slice(0, -1) }
}

export function isDirectChildElementPath(scope: ElementPath, candidate: ElementPath): boolean {
  if (scope.rootId !== candidate.rootId) return false
  if (candidate.steps.length !== scope.steps.length + 1) return false
  if (!isElementPathPrefix(scope, candidate)) return false
  return candidate.steps[candidate.steps.length - 1]?.relation === 'children'
}

export function appendChildElementPath(scope: ElementPath, childId: string): ElementPath {
  return { rootId: scope.rootId, steps: [...scope.steps, { relation: 'children', id: childId }] }
}

export function resolveScopeDirectChildren<E extends NestedElementLike>(
  template: TemplateInput<E>,
  scope: ElementPath,
): Array<{ element: E; path: ElementPath }> {
  const last = scope.steps[scope.steps.length - 1]
  let list: unknown
  if (last?.relation === 'cell') {
    const hit = resolveTableCellPath(template, scope)
    list = hit?.cell.children
  } else {
    const el = resolveElementPath(template, scope)
    list = el && isRecord(el.options) ? el.options.children : undefined
  }
  if (!Array.isArray(list)) return []
  const out: Array<{ element: E; path: ElementPath }> = []
  for (const item of list) {
    if (!isRecord(item) || typeof item.id !== 'string' || item.id.length === 0) continue
    out.push({ element: item as unknown as E, path: appendChildElementPath(scope, item.id) })
  }
  return out
}

export function resolveScopeTarget<E extends NestedElementLike>(
  template: TemplateInput<E>,
  scope: ElementPath,
): { kind: 'element' | 'cell'; element?: E; cell?: Record<string, unknown> } | undefined {
  const last = scope.steps[scope.steps.length - 1]
  if (last?.relation === 'cell') {
    const hit = resolveTableCellPath(template, scope)
    return hit ? { kind: 'cell', cell: hit.cell } : undefined
  }
  const element = resolveElementPath(template, scope)
  if (!element || elementType(element) === 'table') return undefined
  return { kind: 'element', element }
}

export function resolveValidScopePath<E extends NestedElementLike>(
  template: TemplateInput<E>,
  scope: ElementPath,
): ElementPath | null {
  let current: ElementPath | null = scope
  while (current) {
    if (resolveScopeTarget(template, current)) return current
    current = parentElementPath(current)
  }
  return null
}

export const STRUCTURE_OPTION_FIELDS = ['tableRows', 'children'] as const
export type StructureOptionField = (typeof STRUCTURE_OPTION_FIELDS)[number]
export function isStructureOptionField(key: string): key is StructureOptionField {
  return (STRUCTURE_OPTION_FIELDS as readonly string[]).includes(key)
}

export function forEachNestedElement<E extends NestedElementLike>(
  template: TemplateInput<E>,
  visit: (element: E, path: ElementPath) => void,
): void {
  const walk = (el: E, path: ElementPath): void => {
    visit(el, path)
    if (elementType(el) === 'table') {
      const rows = (el.options as any)?.tableRows
      if (Array.isArray(rows)) {
        rows.forEach((row: any, rowIndex: number) => {
          if (!Array.isArray(row?.cells)) return
          row.cells.forEach((cell: any, columnIndex: number) => {
            if (!Array.isArray(cell?.children)) return
            for (const child of cell.children as E[]) {
              walk(child, { rootId: path.rootId, steps: [...path.steps, { relation: 'cell', row: rowIndex, column: columnIndex }, { relation: 'children', id: child.id }] })
            }
          })
        })
      }
    }
    const children = (el.options as any)?.children
    if (Array.isArray(children)) {
      for (const child of children as E[]) {
        walk(child, { rootId: path.rootId, steps: [...path.steps, { relation: 'children', id: child.id }] })
      }
    }
  }
  for (const page of getTemplatePages(template)) {
    for (const el of page.elements) walk(el, { rootId: el.id, steps: [] })
    for (const el of page.header?.elements ?? []) walk(el, { rootId: el.id, steps: [] })
    for (const el of page.footer?.elements ?? []) walk(el, { rootId: el.id, steps: [] })
  }
}

export function collectNestedElements<E extends NestedElementLike>(template: TemplateInput<E>): Array<{ element: E; path: ElementPath }> {
  const out: Array<{ element: E; path: ElementPath }> = []
  forEachNestedElement(template, (element, path) => out.push({ element, path }))
  return out
}

export function getAncestorContainerTypes<E extends NestedElementLike>(template: TemplateInput<E>, path: ElementPath): string[] {
  const root = findRoot(template, path.rootId)
  if (!root) return []
  const types: string[] = [elementType(root) ?? ''].filter(Boolean)
  let node: PathNode<E> = { kind: 'element', element: root }
  for (const step of path.steps) {
    const next: PathNode<E> | undefined = descend(node, step)
    if (!next) return types
    node = next
    if (next.kind === 'element') types.push(elementType(next.element) ?? '')
  }
  // 末节点是路径目标元素本身，不是它的祖先。
  if (node.kind === 'element') types.pop()
  return types.filter(Boolean)
}

/** 图层树节点：字段顺序即图层面板的展示顺序（根层由调用方另按 zIndex 排序）。 */
export interface LayerTreeNode<E extends NestedElementLike = NestedElementLike> {
  id: string
  /** 选中与定位的唯一凭据；中间单元格节点也有合法路径。 */
  path: ElementPath
  /** 'element' | 'table-cell'，渲染层据此区分中间节点。 */
  type: 'element' | 'table-cell'
  /** 元素节点携带本体，单元格中间节点为 undefined。 */
  element?: E
  /** 数组顺序即布局/视觉顺序；单元格节点按 row,column 排列。 */
  children: LayerTreeNode<E>[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 汇总图层面板的可展开树：div/cell 的 children 逐层展开；表格只展开 children 非空的单元格，
 * 并以「单元格(row,column)」中间节点承接。遍历结构与 ElementPath 完全一致，供面板选中复用。
 */
export function collectLayerTree<E extends NestedElementLike>(template: TemplateInput<E>): LayerTreeNode<E>[] {
  const build = (el: E, rootId: string, steps: ElementPathStep[]): LayerTreeNode<E> => {
    const node: LayerTreeNode<E> = {
      id: el.id,
      path: { rootId, steps },
      type: 'element',
      element: el,
      children: [],
    }
    const opts = isRecord(el.options) ? el.options : {}
    if (elementType(el) === 'table') {
      const rows = opts.tableRows
      if (Array.isArray(rows)) {
        rows.forEach((row: unknown, rowIndex: number) => {
          if (!isRecord(row) || !Array.isArray(row.cells)) return
          row.cells.forEach((cell: unknown, columnIndex: number) => {
            if (!isRecord(cell) || !Array.isArray(cell.children) || cell.children.length === 0) return
            const cellStep: ElementPathStep = { relation: 'cell', row: rowIndex, column: columnIndex }
            const cellSteps = [...steps, cellStep]
            node.children.push({
              id: `cell:${rowIndex}:${columnIndex}`,
              path: { rootId, steps: cellSteps },
              type: 'table-cell',
              children: (cell.children as E[]).map(child =>
                build(child, rootId, [...cellSteps, { relation: 'children', id: child.id }])),
            })
          })
        })
      }
    }
    const children = opts.children
    if (Array.isArray(children)) {
      for (const child of children as E[]) {
        node.children.push(build(child, rootId, [...steps, { relation: 'children', id: child.id }]))
      }
    }
    return node
  }
  const roots: LayerTreeNode<E>[] = []
  for (const page of getTemplatePages(template)) {
    for (const list of [page.elements, page.header?.elements ?? [], page.footer?.elements ?? []]) {
      for (const el of list) roots.push(build(el, el.id, []))
    }
  }
  return roots
}
