export const TABLE_CELL_CHILD_TYPES = ['longText', 'checkbox', 'checkboxLabel'] as const

export type TableCellChildType = (typeof TABLE_CELL_CHILD_TYPES)[number]

export interface CellChildLike {
  readonly id: string
  readonly type: string
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  readonly children?: readonly CellChildLike[]
}

export interface CellContentBox {
  readonly width: number
  readonly height: number
}

export interface ContractDiagnostic {
  readonly level: 'error' | 'warning'
  readonly code: string
  readonly path: string
  readonly message: string
}

export function isCellChildType(type: string): type is TableCellChildType {
  return (TABLE_CELL_CHILD_TYPES as readonly string[]).includes(type)
}

export function validateCellChildren(
  children: readonly CellChildLike[],
  contentBox: CellContentBox,
): ContractDiagnostic[] {
  const diagnostics: ContractDiagnostic[] = []
  const seenIds = new Set<string>()

  children.forEach((child, index) => {
    const path = `children[${index}]`
    if (!isCellChildType(child.type)) {
      diagnostics.push({
        level: 'error',
        code: 'cell-child.type-not-allowed',
        path,
        message: `${child.type} 不在单元格子元素白名单内`,
      })
    }
    if (seenIds.has(child.id)) {
      diagnostics.push({
        level: 'error',
        code: 'cell-child.duplicate-id',
        path,
        message: `childId 重复：${child.id}`,
      })
    }
    seenIds.add(child.id)
    if (child.left + child.width > contentBox.width) {
      diagnostics.push({
        level: 'warning',
        code: 'cell-child.out-of-bounds',
        path,
        message: `横向越界：${child.left}+${child.width} > ${contentBox.width}`,
      })
    }
    if (child.top + child.height > contentBox.height) {
      diagnostics.push({
        level: 'warning',
        code: 'cell-child.out-of-bounds',
        path,
        message: `纵向越界：${child.top}+${child.height} > ${contentBox.height}`,
      })
    }
    if (child.children !== undefined && child.children.length > 0) {
      diagnostics.push({
        level: 'error',
        code: 'cell-child.nested-children',
        path,
        message: 'children 不允许递归',
      })
    }
  })

  return diagnostics
}
