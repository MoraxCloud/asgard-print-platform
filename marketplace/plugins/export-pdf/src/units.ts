import {
  mmToPixels,
  mmToPoints,
  pixelsToMm,
  pointsToMm,
} from '@worm-print-platform/core'

/** 1mm 对应的 PDF pt（来源于 @worm-print-platform/core 唯一单位真源） */
export const MM_TO_PT = mmToPoints(1)

export const mmToPt = mmToPoints
export const ptToMm = pointsToMm
export const pxToMm = pixelsToMm
export const mmToPx = mmToPixels

/** CSS px → PDF pt（经由 core 单位真源换算，96dpi px → mm → 72dpi pt） */
export function pxToPt(px: number): number {
  return mmToPoints(pixelsToMm(px))
}
