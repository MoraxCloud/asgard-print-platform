import { describe, expect, it } from 'vitest'
import { LOOP_CONTAINER_PLUGIN, computeLoopCapacity, layoutLoopItems } from './loop-container.js'

const kind = LOOP_CONTAINER_PLUGIN.kinds[0]!
const text = (id: string) => ({
  id, type: 'text',
  options: { left: 0, top: 0, width: 10, height: 5, formatter: '{name}' },
  printElementType: { type: 'text' },
})

describe('loopContainer 容量', () => {
  it('换行：列数取整，半项不占位', () => {
    expect(computeLoopCapacity({ innerWidth: 55, innerHeight: 25, itemWidth: 20, itemHeight: 10, gapX: 2, gapY: 2, wrap: true }))
      .toEqual({ columns: 2, rows: 2, capacity: 4 })
  })
  it('不换行只排一行，列数按宽度结算', () => {
    expect(computeLoopCapacity({ innerWidth: 100, innerHeight: 35, itemWidth: 20, itemHeight: 10, gapX: 2, gapY: 2, wrap: false }))
      .toEqual({ columns: 4, rows: 1, capacity: 4 })
  })
  it('宽度不足一项时容量为 0，不强行塞入', () => {
    expect(computeLoopCapacity({ innerWidth: 19, innerHeight: 35, itemWidth: 20, itemHeight: 10, gapX: 2, gapY: 2, wrap: true }))
      .toEqual({ columns: 0, rows: 3, capacity: 0 })
  })
  it('间隙为 0 与高度边界', () => {
    expect(computeLoopCapacity({ innerWidth: 60, innerHeight: 20, itemWidth: 20, itemHeight: 10, gapX: 0, gapY: 0, wrap: true }))
      .toEqual({ columns: 3, rows: 2, capacity: 6 })
  })
  it('位置无末项间距', () => {
    expect(layoutLoopItems(3, { columns: 2, itemWidth: 20, itemHeight: 10, gapX: 2, gapY: 2 }))
      .toEqual([{ left: 0, top: 0 }, { left: 22, top: 0 }, { left: 0, top: 12 }])
  })
})

describe('loopContainer 默认值与数据源', () => {
  it('默认不换行，横向间距 1mm、纵向 0，且不伪造 itemHeight', () => {
    const options = kind.capabilities?.defaultOptions?.() ?? {}
    expect(options.wrap).toBe(false)
    expect(options.itemGapX).toBe(1)
    expect(options.itemGapY).toBe(0)
    expect(options.itemHeight).toBeUndefined()
  })

  it('缺失 dataSource 时输出 0 项并给出诊断，不扫描其他数组兜底', () => {
    const result = kind.binding?.bind?.({ width: 60, height: 30, itemWidth: 20, itemTemplate: [text('t1')] }, { items: [{ name: 'A' }] })
    expect(result?._loopItems).toEqual([])
    expect(result?._loopDiagnostics).toContain('loop.missingDataSource')
  })

  it('dataSource 不是数组时输出 0 项并给出诊断', () => {
    const result = kind.binding?.bind?.({ dataSource: 'items', width: 60, height: 30, itemWidth: 20, itemTemplate: [text('t1')] }, { items: 'nope' })
    expect(result?._loopItems).toEqual([])
    expect(result?._loopDiagnostics).toContain('loop.invalidDataSource')
  })

  it('不换行时项盒高度取容器内容高，而不是 itemHeight', () => {
    const html = kind.render?.html?.({
      widthMm: 60, heightMm: 26.7, padding: 0, wrap: false,
      itemWidth: 20, itemGapX: 1, itemHeight: 3,
      _loopItems: [{ index: 0, elements: [] }],
      renderNested: () => '',
    })
    expect(html).toContain('height:26.7mm')
    expect(html).not.toContain('height:3mm')
  })
})
