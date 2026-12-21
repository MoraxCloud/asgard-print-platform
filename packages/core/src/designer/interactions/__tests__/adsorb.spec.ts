import { describe, it, expect } from 'vitest'
import { computeAdsorb, computeResizeAdsorb, computeUnionRect } from '../adsorb.js'

describe('computeAdsorb（独立 X/Y 轴吸附回归）', () => {
  it('X 轴与 Y 轴各自独立取最近吸附点，互不阻塞', () => {
    const moving = { id: 'a', left: 10.2, top: 20.6, width: 30, height: 10 }
    const others = [
      { id: 'b', left: 10, top: 80, width: 40, height: 10 },
      { id: 'c', left: 90, top: 20, width: 40, height: 10 },
    ]
    const res = computeAdsorb(moving, others)
    // X 距 b.left=10 为 0.2mm，Y 距 c.top=20 为 0.6mm（均 ≤ 1mm），两轴都必须同时吸附
    expect(res.left).toBeCloseTo(10, 5)
    expect(res.top).toBeCloseTo(20, 5)
    expect(res.lines.some(l => l.type === 'vertical' && l.position === 10)).toBe(true)
    expect(res.lines.some(l => l.type === 'horizontal' && l.position === 20)).toBe(true)
  })

  it('手动参考线在 X/Y 轴上独立参与最近距离竞争', () => {
    const moving = { id: 'a', left: 50.3, top: 30.7, width: 20, height: 10 }
    const others = [{ id: 'b', left: 50.8, top: 30.9, width: 20, height: 10 }]
    const res = computeAdsorb(moving, others, { vertical: [50], horizontal: [30] })
    // 手动参考线 50 距 50.3 为 0.3 < 0.5；水平方向 b.top=30.9 距 30.7 为 0.2 < 0.7
    expect(res.left).toBeCloseTo(50, 5)
    expect(res.top).toBeCloseTo(30.9, 5)
  })
})

describe('computeUnionRect', () => {
  it('空数组返回 null', () => {
    expect(computeUnionRect([])).toBeNull()
  })

  it('计算多个矩形的联合包围盒', () => {
    expect(computeUnionRect([
      { left: 10, top: 20, width: 30, height: 10 },
      { left: 50, top: 5, width: 20, height: 40 },
    ])).toEqual({ left: 10, top: 5, width: 60, height: 40 })
  })
})

describe('computeResizeAdsorb（按缩放方向吸附）', () => {
  const others = [
    { id: 'ref', left: 100, top: 50, width: 40, height: 20 }, // right=140, vCenter=120, bottom=70, hCenter=60
  ]

  it('e 方向：吸附右缘到目标右缘，保持左缘不动，仅输出竖直参考线', () => {
    const rect = { id: 'a', left: 20, top: 10, width: 119.4, height: 15 } // right=139.4 距 140 为 0.6mm
    const res = computeResizeAdsorb('e', rect, others)
    expect(res.left).toBe(20)
    expect(res.width).toBeCloseTo(120, 5)
    expect(res.top).toBe(10)
    expect(res.height).toBe(15)
    expect(res.lines.some(l => l.type === 'vertical' && l.position === 140)).toBe(true)
    expect(res.lines.some(l => l.type === 'horizontal')).toBe(false)
  })

  it('w 方向：吸附左缘到目标左缘，保持右缘锚定', () => {
    const rect = { id: 'a', left: 100.5, top: 10, width: 49.5, height: 15 } // anchorRight=150
    const res = computeResizeAdsorb('w', rect, others)
    expect(res.left).toBeCloseTo(100, 5)
    expect(res.width).toBeCloseTo(50, 5)
    expect(res.left + res.width).toBeCloseTo(150, 5)
    expect(res.lines.some(l => l.type === 'vertical' && l.position === 100)).toBe(true)
  })

  it('s 方向：吸附下缘到目标下缘，保持上缘不动，仅输出水平参考线', () => {
    const rect = { id: 'a', left: 10, top: 20, width: 30, height: 49.3 } // bottom=69.3 距 70 为 0.7mm
    const res = computeResizeAdsorb('s', rect, others)
    expect(res.top).toBe(20)
    expect(res.height).toBeCloseTo(50, 5)
    expect(res.lines.some(l => l.type === 'horizontal' && l.position === 70)).toBe(true)
    expect(res.lines.some(l => l.type === 'vertical')).toBe(false)
  })

  it('n 方向：吸附上缘到目标上缘，保持下缘锚定', () => {
    const rect = { id: 'a', left: 10, top: 50.4, width: 30, height: 29.6 } // anchorBottom=80
    const res = computeResizeAdsorb('n', rect, others)
    expect(res.top).toBeCloseTo(50, 5)
    expect(res.height).toBeCloseTo(30, 5)
    expect(res.top + res.height).toBeCloseTo(80, 5)
  })

  it('se 角手柄：同时独立吸附右缘与下缘', () => {
    const rect = { id: 'a', left: 20, top: 10, width: 99.6, height: 59.5 } // right=119.6→120(vCenter), bottom=69.5→70
    const res = computeResizeAdsorb('se', rect, others)
    expect(res.width).toBeCloseTo(100, 5)
    expect(res.height).toBeCloseTo(60, 5)
    expect(res.lines.some(l => l.type === 'vertical' && l.position === 120)).toBe(true)
    expect(res.lines.some(l => l.type === 'horizontal' && l.position === 70)).toBe(true)
  })

  it('遵守 minWidth / minHeight 下限，不会吸附到导致宽高过小的目标', () => {
    const rect = { id: 'a', left: 98, top: 10, width: 4, height: 15 } // right=102，目标 left=100 仅留 width=2 < 3.5
    const res = computeResizeAdsorb('e', rect, others, undefined, { adsorbMin: 3, minWidth: 3.5 })
    expect(res.width).toBe(4)
  })

  it('支持手动参考线吸附', () => {
    const rect = { id: 'a', left: 10, top: 10, width: 39.4, height: 20 } // right=49.4 距 50 为 0.6mm
    const res = computeResizeAdsorb('e', rect, [], { vertical: [50], horizontal: [] })
    expect(res.width).toBeCloseTo(40, 5)
    expect(res.lines.some(l => l.type === 'vertical' && l.position === 50)).toBe(true)
  })
})
