import { describe, expect, it } from 'vitest'
import {
  MICROMETERS_PER_INCH,
  MICROMETERS_PER_MM,
  MM_PER_INCH,
  MM_PER_PT,
  MM_PER_PX,
  PT_PER_INCH,
  PT_PER_MM,
  PX_PER_INCH,
  PX_PER_MM,
  millimetersToInches,
  millimetersToMicrometers,
  micrometersToMillimeters,
  mmToMicrometers,
  mmToPixels,
  mmToPoints,
  pixelsToMm,
  pointsToMm,
} from './unit-system.js'

describe('单位系统', () => {
  it('以英寸为唯一基准导出物理单位比例', () => {
    expect(MM_PER_INCH).toBe(25.4)
    expect(PT_PER_INCH).toBe(72)
    expect(PX_PER_INCH).toBe(96)
    expect(MICROMETERS_PER_INCH).toBe(25_400)
    expect(MICROMETERS_PER_MM).toBe(1_000)
    expect(MM_PER_PT).toBe(25.4 / 72)
    expect(PT_PER_MM).toBe(72 / 25.4)
    expect(MM_PER_PX).toBe(25.4 / 96)
    expect(PX_PER_MM).toBe(96 / 25.4)
  })

  it('毫米与 pt 双向换算可无损回转', () => {
    expect(mmToPoints(25.4)).toBeCloseTo(72, 12)
    expect(pointsToMm(72)).toBeCloseTo(25.4, 12)
    expect(pointsToMm(mmToPoints(12.5))).toBeCloseTo(12.5, 12)
  })

  it('毫米与 CSS px 双向换算可无损回转', () => {
    expect(mmToPixels(25.4)).toBeCloseTo(96, 12)
    expect(pixelsToMm(96)).toBeCloseTo(25.4, 12)
    expect(pixelsToMm(mmToPixels(80))).toBeCloseTo(80, 12)
  })

  it('毫米、微米与英寸互转使用同一套基准', () => {
    expect(mmToMicrometers(25.4)).toBe(25_400)
    expect(millimetersToMicrometers(25.4)).toBe(25_400)
    expect(micrometersToMillimeters(25_400)).toBe(25.4)
    expect(millimetersToInches(25.4)).toBe(1)
  })
})
