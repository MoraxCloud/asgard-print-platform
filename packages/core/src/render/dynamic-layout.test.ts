import { describe, expect, it } from 'vitest'
import { compactDynamicLayout } from './dynamic-layout.js'
import type { DynamicLayoutMeta, MeasuredElement, TemplateData, TemplateElement } from './types.js'

function original(top: number, overrides: Partial<DynamicLayoutMeta['originals'][string]> = {}) {
  return { left: 0, top, width: 100, height: 12, fixed: false, repeat: false, ...overrides }
}

function fixture(
  originals: DynamicLayoutMeta['originals'],
  hiddenIds: string[],
  measured: MeasuredElement[],
): TemplateData {
  const elements: TemplateElement[] = Object.entries(originals)
    .filter(([id]) => !hiddenIds.includes(id))
    .map(([id, box]) => ({ id, type: 'text', options: { ...box } }))
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements,
    _dynamicLayout: { originals, hiddenIds },
  }
}

describe('动态布局占位收缩', () => {
  it('隐藏元素后，后续同列元素上移其高度', () => {
    const bound = fixture({
      hidden: original(10), probe: original(30, { height: 4 }),
    }, ['hidden'], [{ id: 'probe', measuredHeight: 4 }])
    compactDynamicLayout(bound, new Map([['probe', { id: 'probe', measuredHeight: 4 }]]))
    expect(bound.elements[0]?.options.top).toBe(18)
  })

  it('fixed 元素不接收位移', () => {
    const bound = fixture({
      hidden: original(10), probe: original(30, { height: 4, fixed: true }),
    }, ['hidden'], [{ id: 'probe', measuredHeight: 4 }])
    compactDynamicLayout(bound, new Map([['probe', { id: 'probe', measuredHeight: 4 }]]))
    expect(bound.elements[0]?.options.top).toBe(30)
  })

  it('横向不相交的列不受隐藏元素影响', () => {
    const bound = fixture({
      hidden: original(10, { width: 50 }),
      probe: original(30, { left: 60, width: 50, height: 4 }),
    }, ['hidden'], [{ id: 'probe', measuredHeight: 4 }])
    compactDynamicLayout(bound, new Map([['probe', { id: 'probe', measuredHeight: 4 }]]))
    expect(bound.elements[0]?.options.top).toBe(30)
  })

  it('可见元素实测长高时，后续元素下推增量', () => {
    const bound = fixture({
      grow: original(10), probe: original(30, { height: 4 }),
    }, [], [
      { id: 'grow', measuredHeight: 20 },
      { id: 'probe', measuredHeight: 4 },
    ])
    compactDynamicLayout(bound, new Map([
      ['grow', { id: 'grow', measuredHeight: 20 }],
      ['probe', { id: 'probe', measuredHeight: 4 }],
    ]))
    expect(bound.elements.find(el => el.id === 'probe')?.options.top).toBe(38)
  })

  it('表格隐藏行造成实测缩高时，后续元素上移', () => {
    const bound = fixture({
      table: original(10, { height: 32 }), probe: original(50, { height: 4 }),
    }, [], [
      { id: 'table', measuredHeight: 24 },
      { id: 'probe', measuredHeight: 4 },
    ])
    bound.elements[0]!.type = 'table'
    compactDynamicLayout(bound, new Map([
      ['table', { id: 'table', measuredHeight: 24 }],
      ['probe', { id: 'probe', measuredHeight: 4 }],
    ]))
    expect(bound.elements.find(el => el.id === 'probe')?.options.top).toBe(42)
  })

  it('无动态元数据时逐字不变', () => {
    const bound = fixture({ probe: original(30, { height: 4 }) }, [], [])
    delete bound._dynamicLayout
    const before = JSON.stringify(bound)
    compactDynamicLayout(bound, new Map())
    expect(JSON.stringify(bound)).toBe(before)
  })
})
