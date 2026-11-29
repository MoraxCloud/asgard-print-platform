import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'
import type { ElementScriptResult } from './dynamic-rules.js'
import type { TemplateData } from './types.js'

function tableTemplate(): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{ id: 'tbl', type: 'table', options: {
      left: 0, top: 10, width: 100, height: 32,
      dataSource: 'items', tableColWidths: [50, 50],
      tableRows: [
        { type: 'header', height: 8, cells: [{ formatter: '名称' }, { formatter: '数量' }] },
        { type: 'data', height: 8, cells: [{ formatter: '{items.name}' }, { formatter: '{items.qty}' }] },
        { type: 'summary', height: 8, cells: [{ formatter: '合计' }, { formatter: '{SUM(qty)}' }] },
      ],
    } }],
  } as TemplateData
}

const data = { items: [{ name: '甲', qty: 1 }, { name: '乙', qty: 2 }, { name: '丙', qty: 3 }] }
const patches = (patch: ElementScriptResult) => new Map([['tbl', patch]])

describe('元素脚本补丁应用', () => {
  it('隐藏数据行并同步渲染行与数据上下文', () => {
    const bound = bindData(tableTemplate(), data, undefined, undefined, patches({
      rows: [{ index: 1, visible: false }],
    }))
    const opts = bound.elements[0]!.options
    expect(opts._renderRows.map((row: any) => row.type)).toEqual(['header', 'data', 'data', 'summary'])
    expect(opts._renderRows[1].cells[0].content).toBe('甲')
    expect(opts._renderRows[2].cells[0].content).toBe('丙')
    expect(opts._dataRowCtx).toHaveLength(2)
    expect(opts._dataRowCtx[1].name).toBe('丙')
  })

  it('单元格补丁按原始数据行索引生效', () => {
    const bound = bindData(tableTemplate(), data, undefined, undefined, patches({
      rows: [
        { index: 1, visible: false },
        { index: 2, cells: { 0: { color: '#d0021b', fontSize: 18 } } },
      ],
    }))
    const cell = bound.elements[0]!.options._renderRows[2].cells[0]
    expect(cell.content).toBe('丙')
    expect(cell.color).toBe('#d0021b')
    expect(cell.fontSize).toBe(18)
  })

  it('隐藏行不参与整表汇总', () => {
    const bound = bindData(tableTemplate(), data, undefined, undefined, patches({
      rows: [{ index: 1, visible: false }],
    }))
    expect(bound.elements[0]!.options._renderRows[3].cells[1].content).toBe('4')
  })

  it('脚本 visible 优先于 dynamic.visible', () => {
    const tpl = tableTemplate()
    tpl.elements = [{ id: 'badge', type: 'text', options: {
      left: 0, top: 0, width: 20, height: 10,
      dynamic: { visible: 'false', color: "'#000'" },
    } }]
    const rescued = bindData(tpl, {}, undefined, undefined, new Map([['badge', {
      visible: true, props: { color: '#f00' },
    }]]))
    expect(rescued.elements).toHaveLength(1)
    expect(rescued.elements[0]?.options.color).toBe('#f00')
  })

  it('非法行索引拒绝整份补丁并记录诊断', () => {
    const bound = bindData(tableTemplate(), data, undefined, undefined, patches({
      rows: [{ index: 99, visible: false }],
    }))
    expect(bound.elements[0]!.options._renderRows).toHaveLength(5)
    expect(bound._dynamicDiagnostics?.[0]?.code).toBe('SCRIPT_PATCH_INVALID')
  })
})
