// SVG 矢量解析回归：任意 SVG 图片里的基础图元（line/circle/ellipse）必须转成路径，
// 否则直接 PDF/OFD 导出会静默丢图元（体检报告参考区间带丢失的根因）。
import { describe, expect, it } from 'vitest'
import { parseSvgVector } from './svg-vector.js'

describe('parseSvgVector 基础图元', () => {
  it('line 转为两点路径：保留描边与线宽，且不填充', () => {
    const parsed = parseSvgVector(`<svg viewBox="0 0 100 50">
      <line x1="10" y1="20" x2="90" y2="20" stroke="#dfe6ee" stroke-width="4"/>
    </svg>`)!
    expect(parsed.paths).toHaveLength(1)
    expect(parsed.paths[0]).toMatchObject({
      d: 'M 10 20 L 90 20',
      stroke: '#dfe6ee',
      strokeWidth: 4,
      fill: 'none',
    })
  })

  it('circle 转为闭合贝塞尔路径：保留圆心/半径与填充', () => {
    const parsed = parseSvgVector(`<svg viewBox="0 0 100 100">
      <circle cx="50" cy="40" r="10" fill="#d0453b"/>
    </svg>`)!
    expect(parsed.paths).toHaveLength(1)
    const path = parsed.paths[0]!
    expect(path.d.startsWith('M 40 40')).toBe(true)
    expect(path.d.trim().endsWith('Z')).toBe(true)
    expect(path.d.match(/C/g)).toHaveLength(4)
    expect(path.fill).toBe('#d0453b')
    // 贝塞尔极值点应到达圆的外接框四边
    expect(path.d).toContain('60 40')
    expect(path.d).toContain('50 50')
    expect(path.d).toContain('50 30')
  })

  it('ellipse 转为闭合贝塞尔路径并继承组平移', () => {
    const parsed = parseSvgVector(`<svg viewBox="0 0 100 100">
      <g transform="translate(5 7)"><ellipse cx="20" cy="30" rx="8" ry="4" fill="none" stroke="#2e8b6b" stroke-width="2"/></g>
    </svg>`)!
    expect(parsed.paths).toHaveLength(1)
    const path = parsed.paths[0]!
    expect(path.translateX).toBe(5)
    expect(path.translateY).toBe(7)
    expect(path.d.startsWith('M 12 30')).toBe(true)
    expect(path.d.trim().endsWith('Z')).toBe(true)
    expect(path.stroke).toBe('#2e8b6b')
    expect(path.fill).toBe('none')
  })

  it('半径为 0 或无描边的 line 不产生可见路径', () => {
    const parsed = parseSvgVector(`<svg viewBox="0 0 10 10">
      <circle cx="5" cy="5" r="0"/>
      <line x1="0" y1="0" x2="10" y2="10"/>
    </svg>`)!
    expect(parsed.paths).toHaveLength(0)
  })

  it('rect/polygon/text 的既有解析行为保持不变', () => {
    const parsed = parseSvgVector(`<svg viewBox="0 0 10 10">
      <rect x="1" y="2" width="3" height="4" fill="#abc"/>
      <polygon points="0,0 10,0 5,10" fill="#ff0000"/>
      <text x="1" y="9" font-size="2">T</text>
    </svg>`)!
    expect(parsed.rects).toHaveLength(1)
    expect(parsed.paths).toHaveLength(1)
    expect(parsed.paths[0]!.d.trim().endsWith('Z')).toBe(true)
    expect(parsed.texts).toHaveLength(1)
  })
})
