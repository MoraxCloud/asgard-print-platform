import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'
import { generateHtml } from './html-generator.js'
import { paginate } from './pagination-engine.js'
import type { TemplateData } from './types.js'

function template(dynamic: boolean): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{ id: 'tbl', type: 'table', options: {
      left: 0, top: 0, width: 100, height: 16,
      dataSource: 'items', tableColWidths: [100],
      ...(dynamic ? { dynamic: {} } : {}),
      tableRows: [
        { type: 'header', height: 8, cells: [{ formatter: '名称' }] },
        { type: 'data', height: 8, cells: [{ formatter: '{items.name}' }] },
      ],
    } }],
  } as TemplateData
}

function render(dynamic: boolean): string {
  const data = { items: [{ name: '甲' }] }
  const bound = bindData(template(dynamic), data)
  const measured = new Map([['tbl', { id: 'tbl', measuredHeight: 16, measuredRowHeights: [8, 8] }]])
  return generateHtml(bound, paginate(bound, measured), data)
}

describe('动态表格行锚点', () => {
  it('动态模板最终趟输出稳定行索引', () => {
    expect(render(true)).toMatch(/<tr data-row-index="0"/)
    expect(render(true)).toMatch(/<tr data-row-index="1"/)
  })

  it('存量模板最终趟不新增行索引', () => {
    expect(render(false)).not.toContain('data-row-index')
  })
})
