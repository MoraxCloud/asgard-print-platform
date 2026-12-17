export const CONTAINER_LEAF_TYPES = [
  'text', 'longText', 'image', 'barcode', 'qrcode',
  'checkboxLabel', 'hline', 'vline', 'rect', 'oval',
] as const
export type ContainerLeafType = (typeof CONTAINER_LEAF_TYPES)[number]
/** 表格单元格与区块（cell）：叶子 + 可再嵌区块 */
export const TABLE_CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'cell'] as const
/** 区块（cell）自身：叶子 + 可再嵌 cell（深度上限 2） */
export const CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'cell'] as const
export type ContainerHost = 'cell'

export function getAllowedChildTypes(_host: ContainerHost): readonly string[] {
  return TABLE_CELL_CHILD_TYPES
}
export function canPlaceContainerChild(host: ContainerHost, childType: string, ancestorContainerTypes: readonly string[]): boolean {
  if (!getAllowedChildTypes(host).includes(childType)) return false
  if (childType !== 'cell') return true
  const ancestorCellCount = ancestorContainerTypes.filter((t) => t === 'cell').length
  return !cellDepthExceeded(ancestorCellCount)
}

/** cell 嵌套深度判定：链上已有 2 个 cell 时不能再嵌（上限 2 层 cell 元素）。 */
export function cellDepthExceeded(ancestorCellCount: number): boolean {
  return ancestorCellCount >= 2
}
