import { expect, it, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { drawSvgVectorOnPdfPage, parseSvgVector } from '../svg-vector.js'

it('跳过透明标题、不可见描边、裁剪定义和无法解析的裁剪区域', () => {
  const svg = `<svg viewBox="0 0 100 100">
    <style>.zr0-cls-1 { fill:rgb(0,0,0); fill-opacity:0; stroke-width:0 }</style>
    <defs><clipPath id="plot"><path d="M1 2l60 0l0 40l-60 0Z"/></clipPath></defs>
    <path d="M-3 -1l106 0l0 22l-106 0Z" fill="rgb(0,0,0)" fill-opacity="0" stroke="#333" stroke-width="0"/>
    <path class="zr0-cls-1" stroke="#333" d="M0 0L50 50"/>
    <rect width="50" height="50" opacity="0"/>
    <path fill="none" stroke="#000" stroke-opacity="0" d="M1 2L2 3"/>
    <path fill="none" stroke="none" d="M1 2L2 3"/>
    <g clip-path="url(#missing)"><path d="M0 0L90 90"/></g>
    <g clip-path="url(#plot)"><path d="M0 0L90 90" fill="#abc"/></g>
  </svg>`
  const parsed = parseSvgVector(svg)!
  expect(parsed.rects).toHaveLength(0)
  expect(parsed.paths).toHaveLength(1)
  expect(parsed.paths[0]).toMatchObject({ fill: '#abc', clip: { x: 1, y: 2, width: 60, height: 40 } })
})

it('只描边的路径不填充，并分别应用组、类和行内透明度', async () => {
  const page = (await PDFDocument.create()).addPage()
  const path = vi.spyOn(page, 'drawSvgPath')
  const rect = vi.spyOn(page, 'drawRectangle')
  drawSvgVectorOnPdfPage(page, `<svg width="100" height="100">
    <style>.line {fill:none; stroke:#123; stroke-opacity:50%}</style>
    <g opacity=".5">
      <path class="line" d="M0 0L20 30L50 5Z" fill="#000"/>
      <rect width="10" height="10" style="fill-opacity:.8" stroke="#000" stroke-width="0"/>
    </g></svg>`, 0, 100, 100, 100)
  expect(path.mock.calls[0]?.[1]).toMatchObject({ color: undefined, opacity: 0, borderOpacity: .25, borderWidth: 1 })
  expect(rect.mock.calls[0]?.[0]).toMatchObject({ opacity: .4, borderWidth: 0 })
})

it('保留折线标记的等比缩放和平移，复杂静态类规则不会回退为黑块', () => {
  const parsed = parseSvgVector(`<svg width="100" height="100">
    <style>g .bg {fill-opacity:0}</style>
    <g><path class="bg" d="M0 0L50 50Z"/></g>
    <path transform="matrix(3,0,0,3,12,24)" d="M1 0L0 1Z" fill="#fff"/>
  </svg>`)!
  expect(parsed.paths).toHaveLength(1)
  expect(parsed.paths[0]).toMatchObject({ translateX: 12, translateY: 24, scale: 3 })
})

it('SVG <line>/<circle> 必须落到 drawSvgPath：line 只描边，circle 闭合填充', async () => {
  const page = (await PDFDocument.create()).addPage()
  const path = vi.spyOn(page, 'drawSvgPath')
  drawSvgVectorOnPdfPage(page, `<svg width="100" height="100" viewBox="0 0 100 100">
    <line x1="10" y1="20" x2="90" y2="20" stroke="#dfe6ee" stroke-width="4"/>
    <circle cx="50" cy="50" r="10" fill="#d0453b"/>
  </svg>`, 0, 100, 100, 100)
  expect(path).toHaveBeenCalledTimes(2)
  expect(path.mock.calls[0]?.[1]).toMatchObject({ color: undefined, borderWidth: 4 })
  expect(path.mock.calls[0]?.[1]?.borderColor).toBeDefined()
  expect(path.mock.calls[1]?.[1]?.color).toBeDefined()
  expect(path.mock.calls[1]?.[1]?.borderColor).toBeUndefined()
})
