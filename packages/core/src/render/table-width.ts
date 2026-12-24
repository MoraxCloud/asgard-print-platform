// 表格宽度的唯一口径（mm）：绑定、渲染、分页与契约共用，避免各处各自回退。

/** 有效列宽：非负有限数值 */
function validWidth(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

/**
 * 解析表格宽度（mm）。
 * 有有效 tableColWidths 时取列宽和（忽略非法项），否则回退 options.width，均无效时返回 0。
 * 保留原始浮点，不做额外舍入。
 */
export function resolveTableWidthMm(options: { tableColWidths?: unknown; width?: unknown } | undefined): number {
  const colWidths = options?.tableColWidths
  if (Array.isArray(colWidths)) {
    let sum = 0
    let hasValid = false
    for (const raw of colWidths) {
      const w = validWidth(raw)
      if (w !== undefined) {
        sum += w
        hasValid = true
      }
    }
    if (hasValid) return sum
  }
  return validWidth(options?.width) ?? 0
}
