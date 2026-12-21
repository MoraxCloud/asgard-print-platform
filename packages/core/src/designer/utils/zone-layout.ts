// web/src/components/print/utils/zone-layout.ts
// 页眉/页脚/内容三区几何计算与归区逻辑（区域元素坐标相对区域左上角，mm）
import type { RuntimeElement, TemplateData, ElementZone } from '../types.js'
import { getElementCapabilities, getElementCapabilityTypes } from '../element-capabilities.js'
import { getPaperDimensions } from './default-config.js'
import { scaleTableMatrix } from './table-matrix.js'

/**
 * 允许放入页眉/页脚的元素类型。
 * 由能力位注册表派生：内置基线 + 插件声明，顺序与内置声明顺序一致。
 * 保留数组形态以兼容既有消费方；新代码请直接用 `isZoneAllowedType(type)`。
 */
export function getZoneAllowedTypes(): string[] {
  return getElementCapabilityTypes().filter(type => getElementCapabilities(type).zoneAllowed === true)
}

export const ZONE_ALLOWED_TYPES: string[] = getZoneAllowedTypes()

/** 该类型是否允许放入页眉/页脚（含插件声明；未声明回落 false） */
export function isZoneAllowedType(type: string): boolean {
  return getElementCapabilities(type).zoneAllowed === true
}

export interface ZoneRectPt {
  left: number
  top: number
  width: number
  height: number
}

/** 纸张宽高（mm，含方向；CUSTOM 读取 customWidth/customHeight，缺省回退 A4） */
export function getPaperSizeMM(t: TemplateData): { width: number; height: number } {
  return getPaperDimensions(t)
}

/** 三区在纸面坐标系中的矩形（mm），布局：上边距→页眉→内容→页脚→下边距 */
export function getZoneRects(t: TemplateData): Record<ElementZone, ZoneRectPt> {
  const paper = getPaperSizeMM(t)
  const m = t.margins
  const headerH = t.header.height
  const footerH = t.footer.height
  const contentW = paper.width - m.left - m.right
  const contentH = paper.height - m.top - m.bottom - headerH - footerH
  const rect = (l: number, tp: number, w: number, h: number): ZoneRectPt => ({
    left: l, top: tp, width: w, height: h,
  })
  return {
    header: rect(m.left, m.top, contentW, headerH),
    content: rect(m.left, m.top + headerH, contentW, contentH),
    footer: rect(m.left, paper.height - m.bottom - footerH, contentW, footerH),
  }
}

/** 纸面 mm 坐标 → 命中区域（高度为 0 的区域不参与命中） */
export function zoneFromPaperPoint(t: TemplateData, _x: number, y: number): ElementZone {
  const r = getZoneRects(t)
  if (r.footer.height > 0 && y >= r.footer.top) return 'footer'
  if (r.header.height > 0 && y < r.header.top + r.header.height) return 'header'
  return 'content'
}

/** 将元素局部坐标 clamp 到区域矩形内（原地修改）；表格元素同步回写矩阵避免钳制/自愈振荡 */
export function clampToZone(el: RuntimeElement, zone: ZoneRectPt): void {
  const o = el.options
  const clampedW = Math.min(o.width, zone.width)
  const clampedH = Math.min(o.height, zone.height)
  if (
    el.printElementType.type === 'table'
    && ((o.tableColWidths?.length ?? 0) > 0 || (o.tableRows?.length ?? 0) > 0)
  ) {
    // 表格尺寸真源在矩阵：先按钳后目标缩放矩阵；若钳后目标小于下限和，保留下限和并接受溢出（与加载自愈同口径）
    const scaled = scaleTableMatrix(o, clampedW, clampedH, zone.width)
    o.tableColWidths = scaled.tableColWidths
    o.tableRows = scaled.tableRows
    o.width = scaled.width
    o.height = scaled.height
  } else {
    o.width = clampedW
    o.height = clampedH
  }
  o.left = Math.min(Math.max(0, o.left), Math.max(0, zone.width - o.width))
  o.top = Math.min(Math.max(0, o.top), Math.max(0, zone.height - o.height))
}

/**
 * 拖拽/缩放结束后按元素中心点归区：
 * 跨区时换算坐标并改写 zone；页眉/页脚内 clamp；类型不允许时拒绝跨入并 clamp 回内容区。
 */
export function finalizeElementZone(
  el: RuntimeElement,
  t: TemplateData,
): { rejected: boolean } {
  const rects = getZoneRects(t)
  const fromZone: ElementZone = el.zone || 'content'
  const from = rects[fromZone]
  const cx = from.left + el.options.left + el.options.width / 2
  const cy = from.top + el.options.top + el.options.height / 2
  let target = zoneFromPaperPoint(t, cx, cy)
  let rejected = false
  if (target !== 'content' && !isZoneAllowedType(el.printElementType.type)) {
    target = 'content'
    rejected = true
  }
  if (target !== fromZone) {
    const to = rects[target]
    el.options.left = from.left + el.options.left - to.left
    el.options.top = from.top + el.options.top - to.top
    el.zone = target
  }
  if (target !== 'content') {
    clampToZone(el, rects[target])
  } else if (rejected) {
    clampToZone(el, rects.content)
  }
  return { rejected }
}
