// 右键菜单键盘焦点：纯索引计算，DOM 由调用方负责。
export type MenuNavKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End'

export function nextMenuFocusIndex(count: number, current: number, key: MenuNavKey): number {
  if (count <= 0) return -1
  const index = current >= 0 && current < count ? current : 0
  switch (key) {
    case 'Home': return 0
    case 'End': return count - 1
    case 'ArrowDown': return (index + 1) % count
    case 'ArrowUp': return (index - 1 + count) % count
  }
}
