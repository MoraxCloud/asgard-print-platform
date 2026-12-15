export type ElementPathStep =
  | { relation: 'cell'; row: number; column: number }
  | { relation: 'children'; id: string }
  | { relation: 'itemTemplate'; id: string }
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
    } else if (name === 'children' || name === 'itemTemplate') {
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
  if (node.kind !== 'element') return undefined
  const list = (node.element.options as any).itemTemplate
  const child = Array.isArray(list) ? list.find((el: E) => el.id === step.id) : undefined
  return child ? { kind: 'element', element: child } : undefined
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
  const siblings = last.relation === 'children'
    ? node.kind === 'cell' ? node.cell.children : (node.element.options as any).children
    : node.kind === 'element' ? (node.element.options as any).itemTemplate : undefined
  if (!Array.isArray(siblings)) return undefined
  const index = siblings.findIndex((el: E) => el.id === last.id)
  return index < 0 ? undefined : { siblings, index }
}

export const STRUCTURE_OPTION_FIELDS = ['tableRows', 'children', 'itemTemplate'] as const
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
    const itemTemplate = (el.options as any)?.itemTemplate
    if (Array.isArray(itemTemplate)) {
      for (const child of itemTemplate as E[]) {
        walk(child, { rootId: path.rootId, steps: [...path.steps, { relation: 'itemTemplate', id: child.id }] })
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
