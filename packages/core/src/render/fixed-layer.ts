// 每页固定元素的叠放层级：与用户可配的 zIndex 分离，保证 fixed 浮于正文之上。
// 常量取 CSS z-index 安全上限（2^31-1）以内的高位值，避免外部模板的超大 zIndex 反超。

/** 未显式设置 zIndex 的「每页固定」元素使用的叠放层级 */
export const AUTO_FIXED_Z_INDEX = 2_147_483_000

export interface FixedLayerOptions {
  fixed?: boolean
  zIndex?: number
}

/**
 * 元素最终渲染 z-index：
 * - 显式 zIndex（含 0）原样尊重；
 * - fixed 且未设 zIndex 时取高位常量，浮于正文之上；
 * - 其余返回 undefined，由 CSS 回退 DOM 顺序。
 */
export function resolveElementZIndex(options?: FixedLayerOptions): number | undefined {
  const explicit = options?.zIndex
  if (typeof explicit === 'number' && Number.isFinite(explicit)) return explicit
  if (options?.fixed === true) return AUTO_FIXED_Z_INDEX
  return undefined
}
