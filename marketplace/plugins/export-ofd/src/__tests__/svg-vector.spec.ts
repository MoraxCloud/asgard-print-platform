// SVG 矢量解析回归：polygon/polyline 是 ECharts 漏斗图与饼图引导线的主要图元，必须转成路径。
import { describe, expect, it } from 'vitest'
import { parseSvgVector, svgToOfdObjects } from '../index.js'

describe('SVG 矢量解析（OFD）', () => {
  it('polygon/polyline 必须转为路径：polygon 闭合、polyline 不闭合，并保留填充与描边', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10">
      <polygon points="0,0 10,0 5,10" fill="#ff0000"/>
      <polyline points="0,5 10,5" fill="none" stroke="#0000ff" stroke-width="1"/>
    </svg>`
    const parsed = parseSvgVector(svg)!
    expect(parsed.paths).toHaveLength(2)
    expect(parsed.paths[0]!.d).toMatch(/^M\s*0[\s,]+0/)
    expect(parsed.paths[0]!.d.trim().endsWith('Z')).toBe(true)
    expect(parsed.paths[0]!.fill).toBe('#ff0000')
    expect(parsed.paths[1]!.d.trim().endsWith('Z')).toBe(false)
    expect(parsed.paths[1]!.stroke).toBe('#0000ff')
  })

  it('line/circle 必须转为 OFD 路径：line 只描边，circle 闭合填充', () => {
    const svg = `<svg viewBox="0 0 100 100">
      <line x1="10" y1="20" x2="90" y2="20" stroke="#dfe6ee" stroke-width="4"/>
      <circle cx="50" cy="50" r="10" fill="#d0453b"/>
    </svg>`
    let id = 1
    const objects = svgToOfdObjects(svg, { xMm: 0, yMm: 0, widthMm: 100, heightMm: 100 }, () => id++)
    expect(objects).toHaveLength(2)
    const line = objects[0]!
    expect(line.kind).toBe('path')
    if (line.kind !== 'path') return
    expect(line.abbreviatedData).toBe('M 10 20 L 90 20')
    expect(line.fill).toBe(false)
    expect(line.stroke).toBe(true)
    expect(line.lineWidthMm).toBeCloseTo(4, 3)
    const circle = objects[1]!
    expect(circle.kind).toBe('path')
    if (circle.kind !== 'path') return
    expect(circle.abbreviatedData).toContain('B ')
    expect(circle.abbreviatedData.trim().endsWith('C')).toBe(true)
    expect(circle.fillColorRgb).toEqual([208, 69, 59])
    expect(circle.stroke).toBe(false)
  })
})
