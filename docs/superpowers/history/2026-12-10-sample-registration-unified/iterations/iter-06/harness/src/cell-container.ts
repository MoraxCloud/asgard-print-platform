// 单元格容器原型：白名单、children 容器模式、格内唯一 id、textFit 降级与内容区换算。

export const TABLE_CELL_CHILD_TYPES = [
  'text',
  'longText',
  'checkbox',
  'checkboxLabel',
  'barcode',
  'qrcode',
  'image',
  'rect',
  'oval',
  'hline',
  'vline',
] as const

export type TableCellChildType = (typeof TABLE_CELL_CHILD_TYPES)[number]

const TABLE_CELL_CHILD_TYPE_SET: ReadonlySet<string> = new Set(TABLE_CELL_CHILD_TYPES)

export function isTableCellChildType(type: string): type is TableCellChildType {
  return TABLE_CELL_CHILD_TYPE_SET.has(type)
}

export interface CellChildData {
  readonly id: string
  readonly type: string
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  readonly textFit?: 'clip' | 'autoHeight' | 'shrink'
}

export interface TableCellData {
  readonly formatter?: string
  readonly cellType?: string
  readonly children?: readonly CellChildData[]
}

export interface CellChildDiagnostic {
  readonly code: string
  readonly path: string
  readonly message: string
}

export type CellContentResolution =
  | {
      readonly mode: 'leaf'
      readonly formatter: string | undefined
      readonly cellType: string | undefined
    }
  | {
      readonly mode: 'container'
      readonly children: readonly CellChildData[]
      readonly ignored: {
        readonly formatter: string | undefined
        readonly cellType: string | undefined
      }
      readonly diagnostics: readonly CellChildDiagnostic[]
    }

export function resolveCellContent(cell: TableCellData): CellContentResolution {
  if (cell.children === undefined) {
    return { mode: 'leaf', formatter: cell.formatter, cellType: cell.cellType }
  }

  const diagnostics: CellChildDiagnostic[] = []
  const seenIds = new Set<string>()

  for (const [index, child] of cell.children.entries()) {
    if (!isTableCellChildType(child.type)) {
      diagnostics.push({
        code: 'cell-child.type-not-allowed',
        path: `children[${index}].type`,
        message: `${child.type} 不在单元格子元素白名单内`,
      })
    }
    if (child.textFit === 'autoHeight' || child.textFit === 'shrink') {
      diagnostics.push({
        code: 'cell-child.text-fit-ignored',
        path: `children[${index}].textFit`,
        message: `单元格容器内忽略 textFit=${child.textFit}，固定按 clip 处理`,
      })
    }
    if (seenIds.has(child.id)) {
      diagnostics.push({
        code: 'cell-child.duplicate-id',
        path: `children[${index}].id`,
        message: `子元素 id ${child.id} 在本格内重复`,
      })
    }
    seenIds.add(child.id)
  }

  return {
    mode: 'container',
    children: cell.children,
    ignored: { formatter: cell.formatter, cellType: cell.cellType },
    diagnostics,
  }
}

export interface CellContentBoxInput {
  readonly width: number
  readonly height: number
  readonly paddingX: number
  readonly paddingY: number
}

export interface CellContentBox {
  readonly width: number
  readonly height: number
}

export function resolveCellContentBox(input: CellContentBoxInput): CellContentBox {
  // padding 吃掉整格时内容区退化为 0，不返回负尺寸。
  return {
    width: Math.max(0, input.width - 2 * input.paddingX),
    height: Math.max(0, input.height - 2 * input.paddingY),
  }
}

export interface CellChildDatasetInput {
  readonly r: number
  readonly c: number
  readonly childId: string
}

export function formatCellChildDataset(input: CellChildDatasetInput): string {
  return `${input.r}:${input.c}:${input.childId}`
}
