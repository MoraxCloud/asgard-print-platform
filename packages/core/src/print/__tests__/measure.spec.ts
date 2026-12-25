import { describe, it, expect } from 'vitest'
import { normalizeMeasurements } from '../measure.js'
import { PX_PER_MM } from '../units.js'
import { createRuntimeBlockRegistry, registerRuntimeBlock } from '../../render/block-registry.js'
import type { TemplateData } from '../../render/types.js'

const template = {
  paperSize: 'A4',
  orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  elements: [
    { id: 'a', type: 'text', options: { left: 0, top: 0, width: 50, height: 10 } },
    { id: 't', type: 'table', options: { left: 0, top: 20, width: 100, height: 40, _repeatHeaderCount: 2 } },
  ],
} as unknown as TemplateData

const flowTemplate = {
  paperSize: 'A4',
  orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  elements: [
    { id: 'f', type: 'flowList', options: { left: 0, top: 0, width: 80, height: 24, flowLayoutMode: 'dynamic' } },
  ],
} as unknown as TemplateData

function expectMmArrayClose(actual: number[] | undefined, expected: number[]): void {
  expect(actual).toHaveLength(expected.length)
  actual?.forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, 9))
}

describe('normalizeMeasurements', () => {
  it('普通元素：像素高度换算为毫米，无行高与重复表头高度', () => {
    const map = normalizeMeasurements([{ id: 'a', heightPx: 38 }], template)
    const a = map.get('a')!
    expect(a.measuredHeight).toBeCloseTo(38 / PX_PER_MM, 9)
    expect(a.measuredRowHeights).toBeUndefined()
    expect(a.repeatHeaderHeight).toBe(0)
  })

  it('表格元素：行高逐行换算，重复表头高度取前 N 行之和', () => {
    const map = normalizeMeasurements(
      [{ id: 't', heightPx: 760, rowHeightsPx: [38, 38, 190, 190] }],
      template,
    )
    const t = map.get('t')!
    expectMmArrayClose(t.measuredRowHeights, [38 / PX_PER_MM, 38 / PX_PER_MM, 190 / PX_PER_MM, 190 / PX_PER_MM])
    expect(t.repeatHeaderHeight).toBeCloseTo((38 + 38) / PX_PER_MM, 9)
  })

  it('模板未知 id 或未配置重复表头时，重复表头高度为 0', () => {
    const map = normalizeMeasurements([{ id: 'ghost', heightPx: 76, rowHeightsPx: [38, 38] }], template)
    expect(map.get('ghost')!.repeatHeaderHeight).toBe(0)
  })

  it('表格元素：重复表头高度按 _repeatHeaderStart 偏移切片求和', () => {
    const offsetTemplate = {
      ...template,
      elements: [
        ...template.elements,
        {
          id: 't2', type: 'table',
          options: { left: 0, top: 20, width: 100, height: 40, _repeatHeaderStart: 1, _repeatHeaderCount: 2 },
        },
      ],
    } as unknown as TemplateData
    const map = normalizeMeasurements(
      [{ id: 't2', heightPx: 760, rowHeightsPx: [38, 38, 190, 190] }],
      offsetTemplate,
    )
    expect(map.get('t2')!.repeatHeaderHeight).toBeCloseTo((38 + 190) / PX_PER_MM, 9)
  })

  it('动态列表的 rowHeightsPx 写入 measuredFlowRowHeights', () => {
    const map = normalizeMeasurements([{ id: 'f', heightPx: 114, rowHeightsPx: [38, 76] }], flowTemplate)
    expectMmArrayClose(map.get('f')?.measuredFlowRowHeights, [38 / PX_PER_MM, 76 / PX_PER_MM])
    expect(map.get('f')?.measuredRowHeights).toBeUndefined()
  })

  it('容器内原子表格的测量归入 nestedBlocks，不污染容器直属视觉行通道', () => {
    const containerTemplate = {
      ...template,
      elements: [
        { id: 'div-1', type: 'div', options: { left: 0, top: 0, width: 180, height: 0, paginationMode: 'dynamic', _repeatHeaderCount: 1 } },
      ],
    } as unknown as TemplateData
    const map = normalizeMeasurements([{
      id: 'div-1',
      heightPx: 190,
      rowHeightsPx: [38, 152],
      nestedBlocks: {
        'k::0::0': {
          blockKey: 'k::0::0',
          heightPx: 152,
          rowHeightsPx: [38, 38, 76],
          repeatHeaderHeightPx: 38,
        },
        'k::1::0': {
          blockKey: 'k::1::0',
          heightPx: 114,
          rowHeightsPx: [38, 76],
        },
      },
    }], containerTemplate)

    const div = map.get('div-1')!
    expectMmArrayClose(div.measuredFlowRowHeights, [38 / PX_PER_MM, 152 / PX_PER_MM])
    expect(div.measuredRowHeights).toBeUndefined()
    expect(div.measuredHeight).toBeCloseTo(190 / PX_PER_MM, 9)
    expect(Object.keys(div.nestedBlocks ?? {})).toEqual(['k::0::0', 'k::1::0'])
    const first = div.nestedBlocks!['k::0::0']!
    expect(first.blockKey).toBe('k::0::0')
    expect(first.measuredHeight).toBeCloseTo(152 / PX_PER_MM, 9)
    expectMmArrayClose(first.measuredRowHeights, [38 / PX_PER_MM, 38 / PX_PER_MM, 76 / PX_PER_MM])
    expect(first.repeatHeaderHeight).toBeCloseTo(38 / PX_PER_MM, 9)
    expect(div.nestedBlocks!['k::1::0']!.measuredHeight).toBeCloseTo(114 / PX_PER_MM, 9)
    expectMmArrayClose(div.nestedBlocks!['k::1::0']!.measuredRowHeights, [38 / PX_PER_MM, 76 / PX_PER_MM])
  })

  it('嵌套块重复表头高度取对应嵌套表格实例的 _repeatHeaderStart/_repeatHeaderCount，不依赖容器顶层配置', () => {
    const firstHeader = { id: 't1', type: 'table', options: { _repeatHeaderStart: 1, _repeatHeaderCount: 2 } }
    const secondHeader = { id: 't2', type: 'table', options: { _repeatHeaderStart: 0, _repeatHeaderCount: 1 } }
    const registry = createRuntimeBlockRegistry()
    registerRuntimeBlock(registry, {
      blockKey: 'k::0::0', elementId: 't1', path: 'div-1/children:t1', templateIndex: 0,
      loopItemIndexes: [0], kind: 'table',
    }, firstHeader)
    registerRuntimeBlock(registry, {
      blockKey: 'k::1::0', elementId: 't2', path: 'div-1/children:t1', templateIndex: 0,
      loopItemIndexes: [1], kind: 'table',
    }, secondHeader)
    const containerTemplate = {
      ...template,
      elements: [
        { id: 'div-1', type: 'div', options: { left: 0, top: 0, width: 180, height: 0, paginationMode: 'dynamic', _repeatHeaderStart: 0, _repeatHeaderCount: 3 } },
      ],
      _runtimeBlocks: registry,
    } as unknown as TemplateData
    const map = normalizeMeasurements([{
      id: 'div-1',
      heightPx: 190,
      nestedBlocks: {
        'k::0::0': { blockKey: 'k::0::0', heightPx: 152, rowHeightsPx: [38, 38, 76] },
        'k::1::0': { blockKey: 'k::1::0', heightPx: 114, rowHeightsPx: [38, 76] },
      },
    }], containerTemplate)

    // 容器顶层 _repeatHeaderCount=3 不参与嵌套块计算；两实例各按自身重复表头段求和
    expect(map.get('div-1')!.nestedBlocks!['k::0::0']!.repeatHeaderHeight)
      .toBeCloseTo((38 + 76) / PX_PER_MM, 9)
    expect(map.get('div-1')!.nestedBlocks!['k::1::0']!.repeatHeaderHeight)
      .toBeCloseTo(38 / PX_PER_MM, 9)
  })

  it('嵌套块无实例信息时重复表头高度为 0，不回退容器顶层 _repeatHeaderCount', () => {
    const containerTemplate = {
      ...template,
      elements: [
        { id: 'div-1', type: 'div', options: { left: 0, top: 0, width: 180, height: 0, paginationMode: 'dynamic', _repeatHeaderStart: 1, _repeatHeaderCount: 2 } },
      ],
    } as unknown as TemplateData
    const map = normalizeMeasurements([{
      id: 'div-1',
      heightPx: 190,
      nestedBlocks: {
        'k::0::0': { blockKey: 'k::0::0', heightPx: 152, rowHeightsPx: [38, 38, 76] },
      },
    }], containerTemplate)
    expect(map.get('div-1')!.nestedBlocks!['k::0::0']!.repeatHeaderHeight).toBe(0)
  })
})
