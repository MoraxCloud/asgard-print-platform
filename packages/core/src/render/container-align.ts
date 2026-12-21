// 容器内容整体对齐的偏移纯函数：出纸渲染与画布设计态共同消费，禁止两端各写一份公式。
// 几何一律 mm；包围盒不含内边距与边框，内容盒已由调用方扣除内边距与边框。
// 对齐只做整块平移，不改变子项相对坐标、行内顺序、gap 与子元素自身文字对齐。

export interface ContainerAlignOffsetInput {
  /** 容器内容盒宽 / 高（mm，已扣内边距与边框） */
  contentBoxWidth: number
  contentBoxHeight: number
  /** 排布结果包围盒宽 / 高（mm） */
  contentWidth: number
  contentHeight: number
  /** 容器 options.textAlign / options.verticalAlign 原值 */
  alignX?: unknown
  alignY?: unknown
}

export interface ContainerAlignOffset {
  x: number
  y: number
}

/** 尺寸项只认有限正数，其余（NaN / Infinity / 负数 / 非数值）按 0 */
function sizeMm(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

/** 水平档位：justify 与非法值按 left（容器不提供两端对齐） */
function normalizeAlignX(value: unknown): 'left' | 'center' | 'right' {
  return value === 'center' || value === 'right' ? value : 'left'
}

/** 垂直档位：缺省与非法值按 top，与存量逐字一致 */
function normalizeAlignY(value: unknown): 'top' | 'middle' | 'bottom' {
  return value === 'middle' || value === 'bottom' ? value : 'top'
}

/** 3 位小数舍入；负 0 归一为 0，避免浮点噪声进入内联样式 */
function roundMm(value: number): number {
  const rounded = Math.round(value * 1000) / 1000
  return rounded === 0 ? 0 : rounded
}

/**
 * 计算容器内容的整体对齐偏移（mm）：
 * - 剩余空间 = max(0, 内容盒 − 包围盒)，内容超出时不产生负偏移（保持既有溢出 / 裁切规则）；
 * - left / top → 0；center / middle → 剩余空间一半；right / bottom → 全部剩余空间。
 */
export function resolveContainerAlignOffset(input: ContainerAlignOffsetInput): ContainerAlignOffset {
  const boxW = sizeMm(input.contentBoxWidth)
  const boxH = sizeMm(input.contentBoxHeight)
  const contentW = sizeMm(input.contentWidth)
  const contentH = sizeMm(input.contentHeight)
  const alignX = normalizeAlignX(input.alignX)
  const alignY = normalizeAlignY(input.alignY)
  const freeW = Math.max(0, boxW - contentW)
  const freeH = Math.max(0, boxH - contentH)
  const x = alignX === 'center' ? freeW / 2 : alignX === 'right' ? freeW : 0
  const y = alignY === 'middle' ? freeH / 2 : alignY === 'bottom' ? freeH : 0
  return { x: roundMm(x), y: roundMm(y) }
}
