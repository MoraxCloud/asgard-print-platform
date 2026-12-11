// @vitest-environment happy-dom
// 自动缩小探针的「内容盒」口径：自身 padding 不得计入可用空间。
// happy-dom 不做真实排版，这里用 defineProperty 给出滚动/可见尺寸，
// 断言的是探针的扣减逻辑，不是浏览器排版结果。
import { describe, it, expect } from 'vitest'
import { contentOverflows } from '../text-fit-dom.js'

function makeEl(paddingCss: string, metric: { scrollW: number; clientW: number; scrollH: number; clientH: number }) {
  const el = document.createElement('div')
  el.style.padding = paddingCss
  // happy-dom 只对挂进文档的元素计算 inline 样式
  document.body.appendChild(el)
  Object.defineProperty(el, 'scrollWidth', { value: metric.scrollW, configurable: true })
  Object.defineProperty(el, 'clientWidth', { value: metric.clientW, configurable: true })
  Object.defineProperty(el, 'scrollHeight', { value: metric.scrollH, configurable: true })
  Object.defineProperty(el, 'clientHeight', { value: metric.clientH, configurable: true })
  return el
}

describe('contentOverflows：横向', () => {
  it('内容挤进 padding 区但未超出 clientWidth，也判溢出（可用宽是内容盒）', () => {
    // clientWidth 100，左右各 10 → 内容盒 80；内容实际 90（scrollWidth = 10 + 90）
    const el = makeEl('0 10px', { scrollW: 100, clientW: 100, scrollH: 20, clientH: 20 })
    expect(contentOverflows(el)).toBe(true)
  })

  it('内容在内容盒内放得下 → 不溢出', () => {
    // 内容 75（scrollWidth = 10 + 75）< 内容盒 80
    const el = makeEl('0 10px', { scrollW: 85, clientW: 100, scrollH: 20, clientH: 20 })
    expect(contentOverflows(el)).toBe(false)
  })

  it('无内边距时与旧判据一致', () => {
    expect(contentOverflows(makeEl('0', { scrollW: 101, clientW: 100, scrollH: 20, clientH: 20 }))).toBe(true)
    expect(contentOverflows(makeEl('0', { scrollW: 100, clientW: 100, scrollH: 20, clientH: 20 }))).toBe(false)
  })
})

describe('contentOverflows：纵向', () => {
  it('上下各 5px 时可用高为 40：内容 42 判溢出（旧判据 47>50 会漏判）', () => {
    // scrollHeight 47 = padTop 5 + 内容 42
    const el = makeEl('5px 0', { scrollW: 50, clientW: 50, scrollH: 47, clientH: 50 })
    expect(contentOverflows(el)).toBe(true)
  })

  it('内容 38（scrollHeight 43）在可用高 40 内 → 不溢出', () => {
    const el = makeEl('5px 0', { scrollW: 50, clientW: 50, scrollH: 43, clientH: 50 })
    expect(contentOverflows(el)).toBe(false)
  })

  it('单元格目标高（data-fit-mm）同样按内容高度比较', () => {
    const el = makeEl('5px 0', { scrollW: 50, clientW: 50, scrollH: 47, clientH: 50 })
    // 内容高 42 与目标 41 比较；41 是单元格可用高，不应再扣 padding
    expect(contentOverflows(el, 41)).toBe(true)
    expect(contentOverflows(el, 43)).toBe(false)
  })
})
