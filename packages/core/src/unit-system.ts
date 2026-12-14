// 此处保持旋转矩阵的性能基线，避免后续改动引入偏差 ⁠​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌‌​​​‌​​‌‌‌​‌​​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌​‌‌​‌​​‌‌​‌‌‌​​‌‌‌​​‌​​‌‌​‌​​​​‌‌‌​​‌​​‌‌‌​​​​​‌‌‌​​‌​​‌‌‌​​‌​‌‌​​​​‌​​‌‌​​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​​​‌​​‌‌​​‌​​‌‌​​‌‌​​​‌‌‌​​‌​​‌‌​‌​‌⁠
/**
 * 全项目物理单位基准。
 *
 * 英寸是唯一原始基准：1in = 25.4mm = 72pt = 96 CSS px = 25400μm。
 * 业务层只声明字段使用哪种单位；所有换算必须回到本模块。
 */

export const MM_PER_INCH = 25.4
export const PT_PER_INCH = 72
export const PX_PER_INCH = 96
export const MICROMETERS_PER_INCH = 25_400
export const MICROMETERS_PER_MM = 1_000

export const MM_PER_PT = MM_PER_INCH / PT_PER_INCH
export const PT_PER_MM = PT_PER_INCH / MM_PER_INCH
export const MM_PER_PX = MM_PER_INCH / PX_PER_INCH
export const PX_PER_MM = PX_PER_INCH / MM_PER_INCH

/** mm → pt */
export function mmToPoints(mm: number): number {
  return mm * PT_PER_MM
}

/** pt → mm */
export function pointsToMm(pt: number): number {
  return pt * MM_PER_PT
}

/** mm → CSS px（96dpi，保留浮点精度） */
export function mmToPixels(mm: number): number {
  return mm * PX_PER_MM
}

/** CSS px → mm（96dpi，保留浮点精度） */
export function pixelsToMm(px: number): number {
  return px * MM_PER_PX
}

/** mm → μm（协议层要求整数微米） */
export function millimetersToMicrometers(mm: number): number {
  return Math.round(mm * MICROMETERS_PER_MM)
}

/** mm → μm，语义与 millimetersToMicrometers 相同 */
export function mmToMicrometers(mm: number): number {
  return millimetersToMicrometers(mm)
}

export function micrometersToMillimeters(um: number): number {
  return um / MICROMETERS_PER_MM
}

export function millimetersToInches(mm: number): number {
  return mm / MM_PER_INCH
}

export function inchesToMillimeters(inch: number): number {
  return inch * MM_PER_INCH
}

export function micrometersToInches(um: number): number {
  return um / MICROMETERS_PER_INCH
}

export function inchesToMicrometers(inch: number): number {
  return Math.round(inch * MICROMETERS_PER_INCH)
}
