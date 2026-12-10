import { mmToPx } from '@worm-print-platform/core'

/** mm → 逻辑像素（至少 1px，避免空尺寸 option 让 echarts 抛错） */
export function mmToChartPx(mm: number): number {
  const value = Number.isFinite(mm) ? mm : 0
  return Math.max(1, mmToPx(value))
}
