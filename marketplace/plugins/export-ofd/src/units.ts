import {
  mmToPixels,
  mmToPoints,
  pixelsToMm,
  pointsToMm,
} from '@worm-print-platform/core'

export const mmToPt = mmToPoints
export const ptToMm = pointsToMm
export const pxToMm = pixelsToMm
export const mmToPx = mmToPixels

export function pxToPt(px: number): number {
  return mmToPoints(pixelsToMm(px))
}
