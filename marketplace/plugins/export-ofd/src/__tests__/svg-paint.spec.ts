import { expect, it } from 'vitest'
import { svgToOfdObjects } from '../svg-vector.js'

it('裁剪后保留局部坐标，按填充和描边透明度拆分对象', () => {
  const objects = svgToOfdObjects(`<svg viewBox="0 0 100 100">
    <style>.hidden {opacity:0}</style>
    <clipPath id="a"><rect x="10" y="20" width="60" height="40"/></clipPath>
    <path class="hidden" d="M0 0L100 100"/>
    <rect width="80" height="60" fill-opacity="0" stroke="#000" stroke-width="0"/>
    <g clip-path="url(#a)" opacity=".5">
      <path d="M10 20L90 60Z" fill="#123" fill-opacity=".5" stroke="#456" />
    </g></svg>`, { xMm: 1, yMm: 2, widthMm: 100, heightMm: 100 }, () => 1)
  expect(objects).toHaveLength(2)
  expect(objects[0]).toMatchObject({ fill: true, stroke: false, alpha: 64, boundary: [11, 22, 60, 40],
    abbreviatedData: 'M 0 0 L 80 40 C' })
  expect(objects[1]).toMatchObject({ fill: false, stroke: true, alpha: 128, boundary: [11, 22, 60, 40] })
})
