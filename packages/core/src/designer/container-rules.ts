export const CONTAINER_LEAF_TYPES = [
  'text', 'longText', 'image', 'barcode', 'qrcode',
  'checkboxLabel', 'hline', 'vline', 'rect', 'oval',
] as const
export type ContainerLeafType = (typeof CONTAINER_LEAF_TYPES)[number]

/** 布局容器（div）允许的子级：仅区块（cell）与子布局容器（div） */
export const DIV_CHILD_TYPES = ['cell', 'div'] as const
/** 表格单元格允许的子级：叶子元素 + 布局容器（div） + 区块（cell） */
export const TABLE_CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'div', 'cell'] as const
/** 区块（cell）自身允许的子级：仅叶子元素（禁止任何容器嵌套） */
export const CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES] as const

export type ContainerHost = 'tableCell' | 'div' | 'cell'

/** div 祖先链上限：最多 2 层 div */
export const MAX_DIV_DEPTH = 2
/**
 * 表格单元格内 div 的层数上限：新建/拖入只允许 1 层。
 * 存量模板可能已有 2 层，contract 校验对此只报 warning，不阻断加载与出纸。
 */
export const MAX_TABLE_CELL_DIV_DEPTH = 1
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

/** 表格单元格内 div 嵌套深度判定：已有 1 个 div 时不再允许新建子 div。 */
export function tableCellDivDepthExceeded(ancestorDivCount: number): boolean {
  return ancestorDivCount >= MAX_TABLE_CELL_DIV_DEPTH
}

/** cell 嵌套深度判定：祖先中已有 cell 时不能再嵌 cell。 */
export function cellDepthExceeded(ancestorCellCount: number): boolean {
  return ancestorCellCount >= MAX_CELL_DEPTH
}

export function canPlaceContainerChild(
  host: ContainerHost,
  childType: string,
  ancestorContainerTypes: readonly string[],
): boolean {
  if (!getAllowedChildTypes(host).includes(childType)) return false
  if (childType === 'div') {
    const ancestorDivCount = ancestorContainerTypes.filter((t) => t === 'div').length
    // 表格单元格内更严：新建只允许 1 层 div（存量 2 层由 contract 降级为 warning）
    if (ancestorContainerTypes.includes('table') && tableCellDivDepthExceeded(ancestorDivCount)) return false
    return !divDepthExceeded(ancestorDivCount)
  }
  if (childType === 'cell') {
    const ancestorCellCount = ancestorContainerTypes.filter((t) => t === 'cell').length
    return !cellDepthExceeded(ancestorCellCount)
  }
  return true
}
