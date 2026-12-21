import { describe, expect, it } from 'vitest'
import { elementPathKey } from '@worm-print-platform/core'
import { applyTemplateOperations, projectTemplateSummary } from '../template-operations.js'

const template = {
  paperSize: 'A4', orientation: 'portrait', unit: 'mm',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  elements: [
    { id: 'title', type: 'text', options: { left: 10, top: 10, width: 60, height: 8, formatter: '旧标题', fontSize: 12 }, printElementType: { type: 'text' } },
    { id: 'qrcode', type: 'qrcode', options: { left: 100, top: 20, width: 20, height: 20 }, printElementType: { type: 'qrcode' } },
  ],
}

describe('白名单模板 Patch', () => {
  it('一次应用更新和移动并返回变更路径，不修改输入', () => {
    const result = applyTemplateOperations(template, [
      { op: 'updateElement', elementId: 'title', changes: { formatter: '销售出库单', fontSize: 18 } },
      { op: 'moveElement', elementId: 'qrcode', x: 120, y: 30 },
    ])
    expect(result.templateJson).not.toBe(template)
    expect((result.templateJson as typeof template).elements[0]!.options).toMatchObject({ formatter: '销售出库单', fontSize: 18 })
    expect((result.templateJson as typeof template).elements[1]!.options).toMatchObject({ left: 120, top: 30 })
    expect(template.elements[0]!.options.formatter).toBe('旧标题')
    expect(result.changedPaths).toEqual([
      'elements[0].options.formatter', 'elements[0].options.fontSize',
      'elements[1].options.left', 'elements[1].options.top',
    ])
  })

  it('支持多页与页眉页脚元素', () => {
    const multi = { version: 1, pages: [{ ...template, elements: [], header: { height: 10, elements: [template.elements[0]] } }] }
    const result = applyTemplateOperations(multi, [{ op: 'moveElement', elementId: 'title', x: 1, y: 2 }])
    expect(result.changedPaths).toEqual(['pages[0].header.elements[0].options.left', 'pages[0].header.elements[0].options.top'])
  })

  it('元素缺失、重复或操作非法时整批拒绝', () => {
    expect(() => applyTemplateOperations(template, [{ op: 'moveElement', elementId: 'none', x: 1, y: 2 }])).toThrow('不存在')
    const duplicated = { ...template, elements: [template.elements[0], template.elements[0]] }
    expect(() => applyTemplateOperations(duplicated, [{ op: 'moveElement', elementId: 'title', x: 1, y: 2 }])).toThrow('重复')
    expect(() => applyTemplateOperations(template, [{ op: 'moveElement', elementId: 'title', x: Number.NaN, y: 2 }])).toThrow('有限数字')
    expect(() => applyTemplateOperations(template, [{ op: 'updateElement', elementId: 'title', changes: JSON.parse('{"__proto__":{"polluted":true}}') }])).toThrow()
    expect(() => applyTemplateOperations(template, [{ op: 'updateElement', elementId: 'title', changes: ['invalid'] as unknown as Record<string, unknown> }])).toThrow('对象')
  })
})

describe('模板摘要投影', () => {
  it('返回页面与元素索引，不泄露完整模板', () => {
    const summary = projectTemplateSummary(template, {})
    expect(summary).toMatchObject({ paperSize: 'A4', pageCount: 1 })
    const elements = (summary as { elements: Array<Record<string, unknown>> }).elements
    expect(elements).toHaveLength(2)
    expect(elements[0]).toMatchObject({ id: 'title', type: 'text', path: 'elements[0]' })
    expect(summary).not.toHaveProperty('templateJson')
  })

  it('支持元素过滤和字段白名单', () => {
    const summary = projectTemplateSummary(template, { elementIds: ['title'], includeFields: ['formatter'] })
    expect((summary as { elements: unknown[] }).elements).toEqual([
      expect.objectContaining({ id: 'title', options: { formatter: '旧标题' } }),
    ])
  })

  it('拒绝重复或空白的元素 ID', () => {
    expect(() => projectTemplateSummary(template, { elementIds: ['title', 'title'] })).toThrow('重复')
    expect(() => projectTemplateSummary(template, { elementIds: [' '] })).toThrow('空白')
  })
})

describe('嵌套元素寻址与结构字段保护', () => {
  const nested = () => ({
    paperSize: 'A4', unit: 'mm', margins: {},
    elements: [
      { id: 'layout', type: 'cell', options: { children: [
        { id: 'n1', type: 'text', options: { formatter: '旧值' } },
      ] } },
      { id: 'tb', type: 'table', options: { tableRows: [{ id: 'r', type: 'data', height: 5, cells: [
        { id: 'c1', formatter: '', children: [{ id: 'dup', type: 'text', options: {} }] },
        { id: 'c2', formatter: '', children: [{ id: 'dup', type: 'text', options: {} }] },
      ] }] } },
    ],
  } as any)
  const findById = (t: any, id: string): any => {
    let hit: any
    const walk = (els: any[] | undefined) => els?.forEach((el) => {
      if (!hit && el?.id === id) hit = el
      walk(el?.options?.children)
      el?.options?.tableRows?.forEach((row: any) => row.cells?.forEach((cell: any) => walk(cell.children)))
    })
    walk(t.elements)
    return hit
  }

  it('可以按 id 更新嵌套子元素，变更路径带嵌套段', () => {
    const result = applyTemplateOperations(nested(), [
      { op: 'updateElement', elementId: 'n1', changes: { formatter: '新值' } },
    ])
    expect(findById(result.templateJson, 'n1').options.formatter).toBe('新值')
    expect(result.changedPaths).toEqual(['elements[0].children[n1].options.formatter'])
  })

  it('结构字段只读', () => {
    expect(() => applyTemplateOperations(nested(), [
      { op: 'updateElement', elementId: 'n1', changes: { children: [] } },
    ])).toThrow(/只读|STRUCTURE/)
  })

  it('跨单元格重复 id 拒绝并给出全部路径', () => {
    expect(() => applyTemplateOperations(nested(), [
      { op: 'updateElement', elementId: 'dup', changes: { formatter: 'x' } },
    ])).toThrow(/dup.*tableRows\[0\]\.cells\[0\]\.children\[dup\].*tableRows\[0\]\.cells\[1\]\.children\[dup\]/)
  })

  it('摘要投影包含嵌套元素路径', () => {
    const summary = projectTemplateSummary(nested(), { elementIds: ['n1'] }) as { elements: Array<Record<string, unknown>> }
    expect(summary.elements[0]).toMatchObject({ id: 'n1', path: 'elements[0].children[n1]' })
  })

  it('按路径寻址更新嵌套节点，多单元格同 ID 不误报', () => {
    const t = nested()
    const path = elementPathKey({ rootId: 'tb', steps: [
      { relation: 'cell', row: 0, column: 1 },
      { relation: 'children', id: 'dup' },
    ] })
    const result = applyTemplateOperations(t, [
      { op: 'updateElementAtPath', path, changes: { formatter: '第二格' } },
    ])
    // 只改第二格 (0,1) 的 dup，第一格 (0,0) 不变
    expect(result.templateJson.elements[1].options.tableRows[0].cells[1].children[0].options.formatter).toBe('第二格')
    expect(result.templateJson.elements[1].options.tableRows[0].cells[0].children[0].options).toEqual({})
  })

  it('按路径移动嵌套节点坐标', () => {
    const t = nested()
    const path = elementPathKey({ rootId: 'layout', steps: [{ relation: 'children', id: 'n1' }] })
    const result = applyTemplateOperations(t, [{ op: 'moveElementAtPath', path, x: 5, y: 6 }])
    expect(result.templateJson.elements[0].options.children[0].options).toMatchObject({ left: 5, top: 6 })
  })

  it('按路径工具写结构字段同样被拒绝', () => {
    const t = nested()
    const path = elementPathKey({ rootId: 'layout', steps: [{ relation: 'children', id: 'n1' }] })
    expect(() => applyTemplateOperations(t, [
      { op: 'updateElementAtPath', path, changes: { children: [] } },
    ])).toThrow(/只读|STRUCTURE/)
  })

  it('路径不存在或非法时整批拒绝', () => {
    const t = nested()
    expect(() => applyTemplateOperations(t, [
      { op: 'updateElementAtPath', path: 'layout/children:not-exist', changes: { formatter: 'x' } },
    ])).toThrow(/不存在/)
    expect(() => applyTemplateOperations(t, [
      { op: 'updateElementAtPath', path: 'garbage', changes: { formatter: 'x' } },
    ])).toThrow()
  })
})
