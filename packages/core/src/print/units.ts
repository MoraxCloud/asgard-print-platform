import { mmToPixels, pixelsToMm } from '../unit-system.js'

export {
  MICROMETERS_PER_INCH,
  MICROMETERS_PER_MM,
  MM_PER_INCH,
  MM_PER_PT,
  MM_PER_PX,
  PT_PER_INCH,
  PT_PER_MM,
  PX_PER_INCH,
  PX_PER_MM,
  inchesToMicrometers,
  inchesToMillimeters,
  micrometersToInches,
  micrometersToMillimeters,
  millimetersToInches,
  millimetersToMicrometers,
  mmToMicrometers,
  mmToPixels,
  mmToPoints,
  pixelsToMm,
  pointsToMm,
} from '../unit-system.js'

export function pxToMm(px: number): number {
  return pixelsToMm(px)
}

export function mmToPx(mm: number): number {
  return Math.round(mmToPixels(mm))
}
