import { pxToMm } from './units.js'
import type { RawMeasurement } from './types.js'
import type { MeasuredElement, TemplateData } from '../render/types.js'
import { resolveFlowLayoutMode } from '../render/flow-list.js'
import { resolveDivPaginationMode } from '../render/html-container.js'
import { getRuntimeBlockInstance, type RuntimeBlockRegistry } from '../render/block-registry.js'

/** 是否 dynamic 模式的流式列表或顶层动态 div：逐行高度写入 measuredFlowRowHeights，不占用表格通道 */
function isDynamicFlowAnchor(element: { type?: string; printElementType?: { type?: string }; options?: Record<string, any> } | undefined): boolean {
  const type = element?.type ?? element?.printElementType?.type
  if (type === 'flowList') return resolveFlowLayoutMode(element?.options?.flowLayoutMode) === 'dynamic'
  if (type === 'div') return resolveDivPaginationMode(element?.options?.paginationMode) === 'dynamic'
  return false
}

/**
 * 原始测量 → 分页输入。三端共用：px→mm、表格行高、重复表头段高度。
 * repeatHeaderHeight = 从 `options._repeatHeaderStart` 起 `options._repeatHeaderCount` 个渲染行高之和。
 * dynamic 模式的 flowList 逐行高度归入 measuredFlowRowHeights；表格仍走 measuredRowHeights。
 */
export function normalizeMeasurements(
  raw: RawMeasurement[],
  template: TemplateData,
): Map<string, MeasuredElement> {
  const index = new Map(template.elements.map(el => [el.id, el]))
  const registry = (template as TemplateData & { _runtimeBlocks?: RuntimeBlockRegistry })._runtimeBlocks
  const measured = new Map<string, MeasuredElement>()
  for (const item of raw) {
    const element = index.get(item.id)
    const repeatStart: number = Number(element?.options?._repeatHeaderStart ?? 0)
    const repeatCount: number = Number(element?.options?._repeatHeaderCount ?? 0)
    const rowHeights = item.rowHeightsPx?.map(pxToMm)
    const dynamicFlow = isDynamicFlowAnchor(element)
    const nestedBlocks = item.nestedBlocks
      ? Object.fromEntries(Object.entries(item.nestedBlocks).map(([key, block]) => {
          const blockRowHeights = block.rowHeightsPx?.map(pxToMm)
          // 嵌套块的重复表头段取其自身绑定实例的 _repeatHeaderStart/_repeatHeaderCount，
          // 绝不可套用容器顶层的 _repeatHeaderCount（两者语义完全不同）
          const instance = registry?.byKey.get(block.blockKey ?? key)
          const tableEl = instance ? getRuntimeBlockInstance(instance) : undefined
          const blockRepeatStart = tableEl ? Number(tableEl.options?._repeatHeaderStart ?? 0) : 0
          const blockRepeatCount = tableEl ? Number(tableEl.options?._repeatHeaderCount ?? 0) : 0
          const repeatHeaderHeight = block.repeatHeaderHeightPx !== undefined
            ? pxToMm(block.repeatHeaderHeightPx)
            : (blockRowHeights && blockRowHeights.length > 0 && blockRepeatCount > 0
                ? blockRowHeights.slice(blockRepeatStart, blockRepeatStart + blockRepeatCount)
                    .reduce((sum, h) => sum + h, 0)
                : 0)
          return [key, {
            blockKey: block.blockKey ?? key,
            measuredHeight: pxToMm(block.heightPx),
            ...(blockRowHeights ? { measuredRowHeights: blockRowHeights } : {}),
            repeatHeaderHeight,
          }]
        }))
      : undefined
    measured.set(item.id, {
      id: item.id,
      measuredHeight: pxToMm(item.heightPx),
      ...(dynamicFlow ? { measuredFlowRowHeights: rowHeights } : { measuredRowHeights: rowHeights }),
      repeatHeaderHeight:
        rowHeights && rowHeights.length > 0 && repeatCount > 0
          ? rowHeights.slice(repeatStart, repeatStart + repeatCount).reduce((sum, h) => sum + h, 0)
          : 0,
      ...(nestedBlocks ? { nestedBlocks } : {}),
    })
  }
  return measured
}
