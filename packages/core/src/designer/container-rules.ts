export const CONTAINER_LEAF_TYPES = [
  'text', 'longText', 'image', 'barcode', 'qrcode',
  'checkboxLabel', 'hline', 'vline', 'rect', 'oval',
] as const
export type ContainerLeafType = (typeof CONTAINER_LEAF_TYPES)[number]

/** 布局容器（div）允许的子级：区块（cell）、子布局容器（div）与嵌套表格（table） */
export const DIV_CHILD_TYPES = ['cell', 'div', 'table'] as const
/** 表格单元格允许的子级：叶子元素 + 布局容器（div） + 区块（cell） */
export const TABLE_CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'div', 'cell'] as const
/** 区块（cell）自身允许的子级：仅叶子元素（禁止任何容器嵌套） */
export const CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES] as const

export type ContainerHost = 'tableCell' | 'div' | 'cell'

/** div 祖先链上限：最多 2 层 div */
export const MAX_DIV_DEPTH = 2
/**
 * 表格单元格内 div 的层数上限：与 MAX_DIV_DEPTH 对齐，允许 2 层（单元格 → div(1) → div(2)）。
 * 更深的结构视为存量模板，contract 校验只报 warning，不阻断加载与出纸。
 */
export const MAX_TABLE_CELL_DIV_DEPTH = 2
/** cell 祖先链上限：cell 内不允许再嵌 cell（链上最多 1 个 cell） */
export const MAX_CELL_DEPTH = 1
/** Schema 静态递归深度上限：精确覆盖最深合法路径 tableCell → div(1) → div(2) → cell(3) → leaf(4) */
export const MAX_SCHEMA_DEPTH = 4

export function isContainerElementType(type: string | undefined | null): type is 'div' | 'cell' {
  return type === 'div' || type === 'cell'
}

export function getAllowedChildTypes(host: ContainerHost): readonly string[] {
  switch (host) {
    case 'div': return DIV_CHILD_TYPES
    case 'cell': return CELL_CHILD_TYPES
    case 'tableCell': return TABLE_CELL_CHILD_TYPES
  }
}

/** div 嵌套深度判定：链上已有 2 个 div 时不能再嵌子 div。 */
export function divDepthExceeded(ancestorDivCount: number): boolean {
  return ancestorDivCount >= MAX_DIV_DEPTH
}

/** 表格单元格内 div 嵌套深度判定：已有 2 个 div 时不再允许新建子 div（与 divDepthExceeded 等价）。 */
export function tableCellDivDepthExceeded(ancestorDivCount: number): boolean {
  return ancestorDivCount >= MAX_TABLE_CELL_DIV_DEPTH
}

/** cell 嵌套深度判定：祖先中已有 cell 时不能再嵌 cell。 */
export function cellDepthExceeded(ancestorCellCount: number): boolean {
  return ancestorCellCount >= MAX_CELL_DEPTH
}

export type ContainerChildRejection =
  | 'type-not-allowed'
  | 'table-in-table-ancestor'
  | 'table-in-zone'
  | 'table-cell-div-limit'
  | 'div-depth-limit'
  | 'cell-depth-limit'

export interface ContainerChildOptions { inZone?: boolean }

/**
 * 容器子级拒绝原因（嵌套位置/祖先/区域单一谓词）：
 * 类型白名单 → 表格祖先 → 页眉/页脚区域 → 表格单元格内 div 上限 → div 通用上限 → cell 上限。
 * `canPlaceContainerChild` 只判断是否为 null，UI 用具体原因给出可读提示。
 */
export function containerChildRejection(
  host: ContainerHost,
  childType: string,
  ancestorContainerTypes: readonly string[],
  opts?: ContainerChildOptions,
): ContainerChildRejection | null {
  if (!getAllowedChildTypes(host).includes(childType)) return 'type-not-allowed'
  if (childType === 'table') {
    if (ancestorContainerTypes.includes('table')) return 'table-in-table-ancestor'
    if (opts?.inZone === true) return 'table-in-zone'
    return null
  }
  if (childType === 'div') {
    const ancestorDivCount = ancestorContainerTypes.filter((t) => t === 'div').length
    if (ancestorContainerTypes.includes('table') && tableCellDivDepthExceeded(ancestorDivCount)) {
      return 'table-cell-div-limit'
    }
    if (divDepthExceeded(ancestorDivCount)) return 'div-depth-limit'
  }
  if (childType === 'cell') {
    const ancestorCellCount = ancestorContainerTypes.filter((t) => t === 'cell').length
    if (cellDepthExceeded(ancestorCellCount)) return 'cell-depth-limit'
  }
  return null
}

export function canPlaceContainerChild(
  host: ContainerHost,
  childType: string,
  ancestorContainerTypes: readonly string[],
  opts?: ContainerChildOptions,
): boolean {
  return containerChildRejection(host, childType, ancestorContainerTypes, opts) === null
}
