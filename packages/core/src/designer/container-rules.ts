export const CONTAINER_LEAF_TYPES = [
  'text', 'longText', 'image', 'barcode', 'qrcode',
  'checkboxLabel', 'hline', 'vline', 'rect', 'oval',
] as const
export type ContainerLeafType = (typeof CONTAINER_LEAF_TYPES)[number]
export const TABLE_CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer'] as const
export const LAYOUT_CONTAINER_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer'] as const
export const LOOP_ITEM_CHILD_TYPES = [...CONTAINER_LEAF_TYPES] as const
export type ContainerHost = 'cell' | 'layout' | 'loopItem'

export function getAllowedChildTypes(host: ContainerHost): readonly string[] {
  switch (host) {
    case 'cell': return TABLE_CELL_CHILD_TYPES
    case 'layout': return LAYOUT_CONTAINER_CHILD_TYPES
    case 'loopItem': return LOOP_ITEM_CHILD_TYPES
  }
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
