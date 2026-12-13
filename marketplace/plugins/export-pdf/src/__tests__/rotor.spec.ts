import { describe, expect, it } from 'vitest'
import { rotorCtm } from '../draw-pdf.js'
import type { ProbedPage } from '../dom-probe.js'

const K = 72 / 25.4
const PAGE_H_MM = 297

/** 出纸端 top-down 坐标 → PDF 用户坐标（原点左下、y 向上） */
const toPdf = (xMm: number, yMm: number): [number, number] => [K * xMm, K * PAGE_H_MM - K * yMm]
const apply = (m: readonly number[], [u, v]: [number, number]): [number, number] => [
  m[0]! * u + m[2]! * v + m[4]!,
  m[1]! * u + m[3]! * v + m[5]!,
]
const expectClose = (a: [number, number], b: [number, number]) => {
  expect(a[0]).toBeCloseTo(b[0], 6)
  expect(a[1]).toBeCloseTo(b[1], 6)
}

/** core `buildRotorCss` 在 top-down 空间的物理映射（设计稿 Wd×Hd） */
function rotorCssPoint(angle: 90 | 180 | 270, xMm: number, yMm: number, designW: number, designH: number): [number, number] {
  if (angle === 90) return [designH - yMm, xMm]
  if (angle === 180) return [designW - xMm, designH - yMm]
  return [yMm, designW - xMm]
}

describe('rotorCtm 出纸转子矩阵', () => {
  for (const angle of [90, 180, 270] as const) {
    it(`${angle}° 与 core 转子 CSS 的物理映射一致`, () => {
      const rotor: NonNullable<ProbedPage['rotor']> = { angle, designWidthMm: 297, designHeightMm: 210 }
      const m = rotorCtm(rotor, 0, K * PAGE_H_MM, 1)
      for (const [x, y] of [[0, 0], [297, 210], [10, 20]] as const) {
        expectClose(apply(m, toPdf(x, y)), toPdf(...rotorCssPoint(angle, x, y, 297, 210)))
      }
    })
  }

  it('90° 的矩阵为顺时针旋转加平移', () => {
    const m = rotorCtm({ angle: 90, designWidthMm: 297, designHeightMm: 210 }, 0, K * PAGE_H_MM, 1)
    expect(m.slice(0, 4)).toEqual([0, -1, 1, 0])
    expect(m[4]).toBeCloseTo(-K * 87, 6)
    expect(m[5]).toBeCloseTo(K * 297, 6)
  })
})
