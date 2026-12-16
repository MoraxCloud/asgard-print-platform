export const CONTAINER_LEAF_TYPES = [
  'text', 'longText', 'image', 'barcode', 'qrcode',
  'checkboxLabel', 'hline', 'vline', 'rect', 'oval',
] as const
export type ContainerLeafType = (typeof CONTAINER_LEAF_TYPES)[number]
/** 表格单元格：叶子 + 循环容器 + 新区块（cell） */
export const TABLE_CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer', 'cell'] as const
export const LAYOUT_CONTAINER_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer', 'cell'] as const
export const LOOP_ITEM_CHILD_TYPES = [...CONTAINER_LEAF_TYPES] as const
/** 区块（cell）自身：叶子 + 可再嵌 cell（临时深度上限 2），与旧容器平级 */
export const CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'cell'] as const
export type ContainerHost = 'cell' | 'layout' | 'loopItem'

export function getAllowedChildTypes(host: ContainerHost): readonly string[] {
  switch (host) {
    case 'cell': return TABLE_CELL_CHILD_TYPES
    case 'layout': return LAYOUT_CONTAINER_CHILD_TYPES
    case 'loopItem': return LOOP_ITEM_CHILD_TYPES
  }
}
/** cell 的专属白名单（cell 作为宿主时用，区别于表格单元格的 'cell' host 口径） */
export function getCellChildTypes(): readonly string[] {
  return CELL_CHILD_TYPES
}
export function canPlaceContainerChild(host: ContainerHost, childType: string, ancestorContainerTypes: readonly string[]): boolean {
  if (!getAllowedChildTypes(host).includes(childType)) return false
  if (childType !== 'layoutContainer' && childType !== 'loopContainer') return true
  return !containerDepthExceeded(childType, ancestorContainerTypes)
}
export function containerDepthExceeded(childType: string, ancestorContainerTypes: readonly string[]): boolean {
  const containerAncestors = ancestorContainerTypes.filter((t) => t === 'layoutContainer' || t === 'loopContainer')
  if (childType === 'loopContainer') {
    return containerAncestors.length >= 2 || containerAncestors.includes('loopContainer')
  }
  if (childType === 'layoutContainer') {
    return containerAncestors.length >= 1
  }
  return false
}

/** cell 嵌套深度判定：cell 祖先数 >= 1 时禁止再嵌（根 cell 算 0，子 cell 算 1，临时上限 2）。 */
export function cellDepthExceeded(ancestorCellCount: number): boolean {
  return ancestorCellCount >= 1
}
