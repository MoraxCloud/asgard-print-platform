import { describe, expect, it } from 'vitest'
import { templateDataSchema } from '../schema/template.js'
import { elementTypeSchema } from '../schema/element.js'

const el = (id: string, type: string, options: Record<string, unknown>) => ({
  id, type, printElementType: { type }, options: { left: 0, top: 0, width: 10, height: 10, ...options },
})
const page = (elements: unknown[]) => ({
  paperSize: 'A4', orientation: 'portrait', unit: 'mm',
  margins: { top: 0, right: 0, bottom: 0, left: 0 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] }, elements,
})

describe('嵌套元素 schema', () => {
  it('声明了两种容器类型', () => {
    expect(elementTypeSchema.options).toEqual(expect.arrayContaining(['layoutContainer', 'loopContainer']))
  })
  it('layout > loop > text 合法', () => {
    const t = page([el('l1', 'layoutContainer', { children: [
      el('l2', 'loopContainer', { itemTemplate: [el('t1', 'text', { formatter: 'x' })] }),
    ] })])
    expect(templateDataSchema.safeParse(t).success).toBe(true)
  })
  it('超过固定深度被拒绝', () => {
    const t = page([el('a', 'layoutContainer', { children: [
      el('b', 'layoutContainer', { children: [
        el('c', 'layoutContainer', { children: [el('d', 'text', { formatter: 'x' })] }),
      ] }),
    ] })])
    expect(templateDataSchema.safeParse(t).success).toBe(false)
  })
  it('表格单元格 children 合法', () => {
    const t = page([el('tb', 'table', { tableRows: [{ id: 'r1', type: 'data', height: 5, cells: [
      { id: 'c1', formatter: '', children: [el('l1', 'loopContainer', { itemTemplate: [el('t1', 'text', { formatter: 'x' })] })] },
    ] }] })])
    expect(templateDataSchema.safeParse(t).success).toBe(true)
  })
})
