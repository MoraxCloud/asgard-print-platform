// SVG 矢量解析回归：polygon/polyline 是 ECharts 漏斗图与饼图引导线的主要图元，必须转成路径。
import { describe, expect, it } from 'vitest'
import { parseSvgVector } from '../index.js'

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
})
