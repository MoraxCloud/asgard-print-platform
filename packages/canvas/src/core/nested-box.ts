// 嵌套子元素在表格单元格内的设计态几何：宽/高为 0 时按单元格内容区继承。
// 出纸端的 0 是自适应哨兵（宽填满父内容宽、高随内容），画布不能把 0 当成真实尺寸渲染。
import { resolveContainerPadding } from '@worm-print-platform/core'

/** 画布上的矩形几何（mm），与出纸端坐标口径一致 */
export interface NestedBoxMm {
  left: number
  top: number
  width: number
  height: number
}

/** 父内容盒：content* 为扣除内边距后的可用尺寸，padding 仅用于换算内容盒原点 */
export interface NestedParentBox {
  contentWidth: number
  contentHeight: number
  padding: { top: number; right: number; bottom: number; left: number }
}

const nonNeg = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0

/**
 * 单元格有效内边距：与 td 的 padding 同口径（单元格显式值优先，回落表格默认值）。
 */
export function resolveTableCellPadding(
  cell: Record<string, unknown> | undefined,
  tableDefaultPadding = 1,
): NestedParentBox['padding'] {
  const padding = typeof cell?.padding === 'number' ? cell.padding : tableDefaultPadding
  return resolveContainerPadding({ ...(cell ?? {}), padding })
}

/**
 * 0 维度按父内容盒继承，非 0 维度保留作者值。
 * td 的绝对定位包含块是 padding box，所以继承宽度时原点要加上 padding，盒子才落在内容区。
 */
export function resolveInheritedNestedBox(
  child: { left?: number; top?: number; width?: number; height?: number },
  parent: NestedParentBox,
): NestedBoxMm {
  const left = nonNeg(child.left)
  const top = nonNeg(child.top)
  const width = nonNeg(child.width)
  const height = nonNeg(child.height)
  return {
    left: width > 0 ? left : parent.padding.left + left,
    top: height > 0 ? top : parent.padding.top + top,
    width: width > 0 ? width : Math.max(0, parent.contentWidth),
    height: height > 0 ? height : Math.max(0, parent.contentHeight),
  }
}
