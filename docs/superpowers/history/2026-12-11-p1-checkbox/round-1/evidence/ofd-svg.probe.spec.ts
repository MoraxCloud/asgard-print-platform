import { describe, expect, it } from 'vitest'
import { parseSvgVector } from '../svg-vector.js'

// 第 1 轮 PDCA 探针：验证 spec §6.5 关于 OFD SVG 子集的两条假设。
// 路径 B：只读探针，不改产品实现；结论写入 round-1/notes.md 后本文件按提示词清理。

describe('探针1：OFD parseSvgVector 只认 g/rect/path/text', () => {
  it('同段 SVG 含 path 与 polyline/line/circle，只解析出 path', () => {
    const svg = `<svg viewBox="0 0 100 100">
      <path d="M 20 55 L 42 76 L 80 26" stroke="#333" stroke-width="12"></path>
      <polyline points="0,0 100,100" stroke="#333"></polyline>
      <line x1="0" y1="0" x2="100" y2="100" stroke="#333"></line>
      <circle cx="50" cy="50" r="20" stroke="#333"></circle>
    </svg>`
    const parsed = parseSvgVector(svg)
    expect(parsed).not.toBeNull()
    expect(parsed!.paths.length).toBe(1)
    expect(parsed!.paths[0]!.d).toBe('M 20 55 L 42 76 L 80 26')
    expect(parsed!.paths.some(p => p.d.includes('0,0'))).toBe(false)
  })
})

describe('探针2：stroke-width 只读 SVG 标签属性', () => {
  it('写成标签属性时保留，写成 style 时丢失', () => {
    const attrSvg = `<svg viewBox="0 0 100 100"><path d="M 0 0 L 10 10" stroke-width="12" stroke="#333"></path></svg>`
    const styleSvg = `<svg viewBox="0 0 100 100"><path d="M 0 0 L 10 10" style="stroke-width:12;stroke:#333"></path></svg>`
    const fromAttr = parseSvgVector(attrSvg)!
    const fromStyle = parseSvgVector(styleSvg)!
    expect(fromAttr.paths[0]!.strokeWidth).toBe(12)
    expect(fromStyle.paths[0]!.strokeWidth).toBeUndefined()
    expect(fromStyle.paths[0]!.stroke).toBe('#333')
  })
})
