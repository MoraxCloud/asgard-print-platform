// 图表元素 PDF 导出的复现与回归用例（PDCA 验证代码）
// 根源：ECharts SSR SVG 把定位写在元素自身的 transform="translate(...)" 上，
// 而导出侧的轻量 SVG 解析器只继承 <g> 的 translate，导致图表文字全部堆在原点。
import { describe, expect, it } from 'vitest'
import { renderChartToSvg } from '@worm-print-platform/plugin-echarts/kit'
import { parseSvgVector } from '../index.js'

const CHART_SVG = renderChartToSvg({
  key: 'c1',
  type: 'barChart',
  option: {
    series: [{ type: 'bar', data: [3, 5, 2] }],
    xAxis: { type: 'category', data: ['A', 'B', 'C'] },
    yAxis: { type: 'value' },
  },
  widthMm: 40,
  heightMm: 20,
})

describe('图表 SVG 矢量解析（PDF）', () => {
  it('ECharts 文字定位来自元素自身 transform，解析后必须在各自位置而非原点', () => {
    const parsed = parseSvgVector(CHART_SVG)!
    expect(parsed).not.toBeNull()
    const categoryX = parsed.texts.filter(t => t.text === 'A' || t.text === 'B' || t.text === 'C')
    expect(categoryX).toHaveLength(3)
    // 三个类目标签的 x 必须互不相同（原缺陷：全部为 0）
    expect(new Set(categoryX.map(t => t.x)).size).toBe(3)
    for (const t of categoryX) expect(t.x).toBeGreaterThan(0)
    // 数值轴标签同理
    const values = parsed.texts.filter(t => /^\d+$/.test(t.text))
    expect(values.length).toBeGreaterThan(0)
    for (const t of values) expect(t.x).toBeGreaterThan(0)
  })

  it('图表柱体路径必须保留填充色', () => {
    const parsed = parseSvgVector(CHART_SVG)!
    expect(parsed.paths.some(p => p.fill && p.fill !== 'none')).toBe(true)
  })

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
