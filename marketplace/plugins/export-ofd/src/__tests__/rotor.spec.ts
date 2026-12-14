import { describe, expect, it } from 'vitest'
import { buildRotorObjectTransform, composeOfdCtm } from '../ofd-xml.js'

type Ctm = [number, number, number, number, number, number]
const DESIGN_W = 297
const DESIGN_H = 210

/** core `buildRotorCss` 在 top-down 空间的物理映射（设计稿 Wd×Hd） */
function cssPoint(angle: 90 | 180 | 270, xMm: number, yMm: number): [number, number] {
  if (angle === 90) return [DESIGN_H - yMm, xMm]
  if (angle === 180) return [DESIGN_W - xMm, DESIGN_H - yMm]
  return [yMm, DESIGN_W - xMm]
}

/** 把 OFD 对象局部点经 Boundary 原点 + CTM 映射到页面坐标 */
function objectPoint(boundary: readonly number[], ctm: Ctm, u: number, v: number): [number, number] {
  const [a, b, c, d, e, f] = ctm
  return [boundary[0]! + a * u + c * v + e, boundary[1]! + b * u + d * v + f]
}

const expectClose = (a: number[], b: number[]) => {
  expect(a[0]).toBeCloseTo(b[0]!, 4)
  expect(a[1]).toBeCloseTo(b[1]!, 4)
}

describe('OFD 出纸转子变换', () => {
  const boundary = [10, 20, 40, 9] as const
  for (const angle of [90, 180, 270] as const) {
    it(`${angle}° 的对象外接框/CTM 与 core 转子 CSS 的物理映射一致`, () => {
      const rotated = buildRotorObjectTransform(boundary, angle, DESIGN_W, DESIGN_H)
      for (const [u, v] of [[0, 0], [40, 0], [0, 9], [40, 9]] as const) {
        expectClose(
          objectPoint(rotated.boundary, rotated.ctm, u, v),
          cssPoint(angle, boundary[0] + u, boundary[1] + v),
        )
      }
      const expectedBox = angle === 180 ? [40, 9] : [9, 40]
      expect(rotated.boundary.slice(2)).toEqual(expectedBox)
    })
  }

  it('复合 CTM 把已有元素级旋转一并带入转子空间', () => {
    const outer: Ctm = [0, 1, -1, 0, 9, 0]
    const inner: Ctm = [-1, 0, 0, -1, 40, 9]
    const composed = composeOfdCtm(outer, inner)
    for (const [u, v] of [[0, 0], [13, 4]] as const) {
      const direct = objectPoint([0, 0], outer, ...objectPoint([0, 0], inner, u, v))
      expectClose(objectPoint([0, 0], composed, u, v), direct)
    }
  })
})
