// 嵌套子元素的设计态几何：表格单元格继承、流式容器自然高度与子节点槽位。
// 出纸端的 0 是自适应哨兵（宽填满父内容宽、高随内容），画布不能把 0 当成真实尺寸渲染。
import {
  elementBorderSideMm,
  layoutDivItems,
  resolveCellNaturalHeightMm,
  resolveContainerAlignOffset,
  resolveContainerPadding,
} from '@worm-print-platform/core'
import type { RuntimeElement } from '@worm-print-platform/core/designer'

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

/** 设计态几何盒（mm）：本地坐标 + 尺寸 */
export interface DesignBox {
  left: number
  top: number
  width: number
  height: number
}

/** 设计态容器槽位：子元素在父容器内容盒内、经 core 排布算法算出的本地坐标（mm） */
export interface DesignSlot extends DesignBox {
  element: RuntimeElement
}

const designNum = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback
const designNonNeg = (v: unknown, fallback: number): number => {
  const n = designNum(v, fallback)
  return n >= 0 ? n : fallback
}

/**
 * 递归测量设计态子元素自然尺寸（mm）：嵌套 div 以自身 children 的排布包围盒为准，
 * 区块取 resolveCellNaturalHeightMm，叶子取作者宽高。与出纸端 measureLogicalItemSize 同一口径，
 * 仅补上「嵌套 div 自身 height=0 时需下钻测量」这一设计态必需的部分。
 * 自然测量不带对齐偏移：剥掉对齐配置再排布，避免「高度 ← 偏移 ← 高度」循环。
 */
export function measureDesignItemSize(el: RuntimeElement, parentInnerWidth = 0): { width: number; height: number } {
  const type = String(el.printElementType?.type ?? '')
  const o = el.options ?? {}
  if (type === 'div') {
    const kids = Array.isArray(o.children) ? o.children as RuntimeElement[] : []
    const measureOptions = { ...o }
    delete (measureOptions as Record<string, unknown>).verticalAlign
    delete (measureOptions as Record<string, unknown>).textAlign
    const slots = computeDesignSlotsFor({ ...el, options: measureOptions }, kids, parentInnerWidth)
    const authorW = designNonNeg(o.width, 0)
    const authorH = designNonNeg(o.height, 0)
    if (!slots.length) return { width: authorW, height: authorH }
    const pad = resolveContainerPadding(o)
    let right = 0
    let bottom = 0
    for (const slot of slots) {
      right = Math.max(right, slot.left + slot.width)
      bottom = Math.max(bottom, slot.top + slot.height)
    }
    return {
      width: authorW > 0 ? authorW : right + pad.left + pad.right,
      height: authorH > 0 ? authorH : bottom + pad.top + pad.bottom,
    }
  }
  if (type === 'cell') {
    const kids = Array.isArray(o.children) ? o.children as RuntimeElement[] : []
    return {
      width: designNonNeg(o.width, 0),
      height: resolveCellNaturalHeightMm(o, kids as unknown as Parameters<typeof resolveCellNaturalHeightMm>[1]),
    }
  }
  return { width: designNonNeg(o.width, 0), height: designNonNeg(o.height, 0) }
}

/** 未对齐的槽位与容器内容盒：对齐偏移与最终槽位都基于这份结果。 */
interface DesignSlotLayout {
  slots: DesignSlot[]
  contentBoxWidth: number
  contentBoxHeight: number
  columns: number
  /** cell 的 absolute 模式或其它不参与对齐的排布 */
  alignDisabled: boolean
  /** div 动态分页：每片高度由内容撑开，没有垂直余量 */
  dynamic: boolean
}

function layoutDesignSlots(
  container: RuntimeElement,
  children: RuntimeElement[],
  parentInnerWidth: number,
  parentInnerHeight: number,
): DesignSlotLayout {
  const type = String(container.printElementType?.type ?? '')
  const o = container.options ?? {}
  const pad = resolveContainerPadding(o)
  const borderW = elementBorderSideMm(o, 'left') + elementBorderSideMm(o, 'right')
  const borderH = elementBorderSideMm(o, 'top') + elementBorderSideMm(o, 'bottom')
  const rawW = designNonNeg(o.width, 0)
  const rawH = designNonNeg(o.height, 0)
  const outerW = rawW > 0 ? rawW : parentInnerWidth
  const outerH = rawH > 0 ? rawH : parentInnerHeight
  const contentBoxWidth = Math.max(0, outerW - pad.left - pad.right - borderW)
  const contentBoxHeight = Math.max(0, outerH - pad.top - pad.bottom - borderH)
  const columns = type === 'div' ? Math.max(0, Math.floor(designNum(o.columns, 0))) : 0
  const dynamic = type === 'div' && o.paginationMode === 'dynamic'

  if (type === 'cell' && o.childLayout !== 'flow') {
    return {
      slots: children.map(c => ({
        element: c,
        left: designNonNeg(c.options?.left, 0),
        top: designNonNeg(c.options?.top, 0),
        width: designNonNeg(c.options?.width, 0),
        height: measureDesignItemSize(c, contentBoxWidth).height,
      })),
      contentBoxWidth,
      contentBoxHeight,
      columns,
      alignDisabled: true,
      dynamic,
    }
  }

  if (type === 'cell') {
    const direction = o.direction === 'column' ? 'column' : 'row'
    const gapX = designNonNeg(o.gapX, 1)
    const gapY = designNonNeg(o.gapY, 0)
    let cursorX = 0
    let cursorY = 0
    const slots = children.map(c => {
      const size = measureDesignItemSize(c, contentBoxWidth)
      const slot: DesignSlot = { element: c, left: cursorX, top: cursorY, width: size.width, height: size.height }
      if (direction === 'column') cursorY += size.height + gapY
      else cursorX += size.width + gapX
      return slot
    })
    return { slots, contentBoxWidth, contentBoxHeight, columns, alignDisabled: false, dynamic }
  }

  const direction = o.direction === 'column' ? 'column' : 'row'
  const gapX = designNonNeg(o.gapX, 1)
  const gapY = designNonNeg(o.gapY, 0)
  const rows = layoutDivItems(
    children.map(c => {
      const size = measureDesignItemSize(c, contentBoxWidth)
      return { width: size.width, height: size.height, contentWidth: size.width }
    }),
    {
      innerWidth: contentBoxWidth, direction, columns, gapX, gapY,
      wrap: o.wrap !== false,
      autoSpan: o.autoSpan === true,
      maxSpan: Math.max(1, Math.floor(designNum(o.maxSpan, 2))),
    },
  )
  const slots = rows.flatMap(row => row.items.map(p => ({
    element: children[p.itemIndex]!,
    left: p.left,
    top: row.top,
    width: p.width,
    height: p.height,
  })))
  return { slots, contentBoxWidth, contentBoxHeight, columns, alignDisabled: false, dynamic }
}

function alignOffsetOf(container: RuntimeElement, layout: DesignSlotLayout): { x: number; y: number } {
  if (layout.alignDisabled) return { x: 0, y: 0 }
  const o = container.options ?? {}
  let contentWidth = 0
  let contentHeight = 0
  for (const slot of layout.slots) {
    contentWidth = Math.max(contentWidth, slot.left + slot.width)
    contentHeight = Math.max(contentHeight, slot.top + slot.height)
  }
  const offset = resolveContainerAlignOffset({
    contentBoxWidth: layout.contentBoxWidth,
    contentBoxHeight: layout.contentBoxHeight,
    contentWidth,
    contentHeight,
    alignX: o.textAlign,
    alignY: o.verticalAlign,
  })
  return {
    // 固定列位网格的列宽均分占满内容宽，不产生水平偏移；动态分页每片没有垂直余量。
    x: layout.columns > 0 ? 0 : offset.x,
    y: layout.dynamic ? 0 : offset.y,
  }
}

/** 容器内容整体对齐偏移（mm）：与槽位共用同一份计算，供拖拽/落点写回时扣除。 */
export function resolveDesignContainerAlignOffset(
  container: RuntimeElement,
  children: RuntimeElement[],
  parentInnerWidth = 0,
  parentInnerHeight = 0,
): { x: number; y: number } {
  if (!children.length) return { x: 0, y: 0 }
  return alignOffsetOf(container, layoutDesignSlots(container, children, parentInnerWidth, parentInnerHeight))
}

/**
 * 按 core 同一份 layoutDivItems 算法算出容器直接子元素的本地槽位（mm）。
 * 设计态不绑数据，故只对模板 children 排布一次；div 复用 core 排布，cell(flow) 与
 * renderCellInnerHtml 的游标累加同口径，cell(absolute) 保留作者坐标。
 * 槽位叠加与出纸同一份 resolveContainerAlignOffset 的整块平移；
 * parentInnerHeight 供未设自身高度的容器确定内容盒高（自然高度测量不传，避免循环）。
 */
export function computeDesignSlotsFor(
  container: RuntimeElement,
  children: RuntimeElement[],
  parentInnerWidth = 0,
  parentInnerHeight = 0,
): DesignSlot[] {
  if (!children.length) return []
  const layout = layoutDesignSlots(container, children, parentInnerWidth, parentInnerHeight)
  const offset = alignOffsetOf(container, layout)
  if (offset.x === 0 && offset.y === 0) return layout.slots
  return layout.slots.map(slot => ({
    ...slot,
    left: slot.left + offset.x,
    top: slot.top + offset.y,
  }))
}
