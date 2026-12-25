// 运行期块注册表、blockKey 与 textFit 键贯通
import { describe, it, expect } from 'vitest'
import {
  createRuntimeBlockRegistry,
  createNestedTableBlockKey,
  registerRuntimeBlock,
  getRuntimeBlockInstance,
} from './block-registry.js'
import { bindData } from './data-binder.js'
import { cellFitKey, parseCellFitKey } from './text-fit.js'
import { applyTextFitSizes } from '../print/apply-text-fit.js'
import type { TemplateData, TemplateElement } from './types.js'

function tableRows(): any[] {
  return [
    { id: 'r-head', type: 'header', height: 8, cells: [{ id: 'c-h1', formatter: '组名' }, { id: 'c-h2', formatter: '品名' }] },
    { id: 'r-data', type: 'data', height: 8, cells: [
      { id: 'c-d1', formatter: '{groupName}', textFit: 'shrink' },
      { id: 'c-d2', formatter: '{drugs.name}', textFit: 'shrink' },
    ] },
    { id: 'r-sub', type: 'subtotal', height: 8, cells: [{ id: 'c-st', formatter: '小计', textFit: 'shrink' }] },
    { id: 'r-foot', type: 'footer', height: 8, cells: [{ id: 'c-ft', formatter: '表脚', textFit: 'shrink' }] },
    { id: 'r-sum', type: 'summary', height: 8, cells: [{ id: 'c-sm', formatter: '汇总', textFit: 'shrink' }] },
  ]
}

function nestedTableTemplate(withTopTable = false): TemplateData {
  const nestedTable: TemplateElement = {
    id: 'tbl-nested',
    type: 'table',
    options: {
      width: 160, tableColWidths: [80, 80], tableMode: 'dynamic',
      dataSource: 'drugs',
      dynamic: { visible: '!hidden' },
      tableRows: tableRows(),
    },
  }
  const elements: TemplateElement[] = [
    {
      id: 'div-1', type: 'div',
      options: {
        left: 0, top: 0, width: 170, height: 100,
        dataSource: 'groups', paginationMode: 'dynamic',
        children: [nestedTable],
      },
    },
  ]
  if (withTopTable) {
    elements.push({
      id: 'tbl-top', type: 'table',
      options: {
        left: 0, top: 120, width: 100, tableColWidths: [50, 50], tableMode: 'dynamic',
        dataSource: 'items',
        tableRows: [
          { id: 'tr-h', type: 'header', height: 8, cells: [{ id: 'tc-h', formatter: '名称' }] },
          { id: 'tr-d', type: 'data', height: 8, cells: [{ id: 'tc-d', formatter: '{name}', textFit: 'shrink' }] },
        ],
      },
    })
  }
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements,
  } as TemplateData
}

const nestedData = {
  groups: [
    { groupName: '第一组', hidden: false, drugs: [{ name: '药A' }] },
    { groupName: '隐藏组', hidden: true, drugs: [{ name: '药B' }] },
    { groupName: '第三组', hidden: false, drugs: [{ name: '药C' }] },
  ],
  items: [{ name: '顶层项' }],
}

describe('运行期块注册表与 blockKey', () => {
  it('createRuntimeBlockRegistry 返回按 key 与按元素 ID 索引的两张表', () => {
    const registry = createRuntimeBlockRegistry()
    expect(registry.byKey.size).toBe(0)
    expect(registry.byElement.size).toBe(0)
    const info = {
      blockKey: 'div-1%2Fchildren%3Atbl-nested::0::0',
      elementId: 'tbl-nested',
      path: 'div-1/children:tbl-nested',
      templateIndex: 0,
      loopItemIndexes: [0],
      kind: 'table' as const,
    }
    registerRuntimeBlock(registry, info)
    expect(registry.byKey.get(info.blockKey)).toBe(info)
    expect(registry.byElement.get('tbl-nested')).toEqual([info])
    expect(getRuntimeBlockInstance(info)).toBeUndefined()
  })

  it('createNestedTableBlockKey 不含原始 #，路径段编码且区分循环索引与模板下标', () => {
    const key = createNestedTableBlockKey('div#1/children:tbl#a', [0, 2], 3)
    expect(key).not.toContain('#')
    expect(key).toContain(encodeURIComponent('div#1/children:tbl#a'))
    expect(key).toBe(createNestedTableBlockKey('div#1/children:tbl#a', [0, 2], 3))
    expect(key).not.toBe(createNestedTableBlockKey('div#1/children:tbl#a', [0, 3], 3))
    expect(key).not.toBe(createNestedTableBlockKey('div#1/children:tbl#a', [0, 2], 4))
    expect(key).not.toBe(createNestedTableBlockKey('div#1/children:tbl#b', [0, 2], 3))
  })

  it('bindData 为循环中的表格实例生成稳定、唯一的 blockKey，并使用原始数组 index', () => {
    const template = nestedTableTemplate(true)
    const original = JSON.stringify(template)
    const bound = bindData(template, nestedData)
    expect(JSON.stringify(template)).toBe(original)
    expect(template._runtimeBlocks).toBeUndefined()

    const registry = bound._runtimeBlocks
    expect(registry).toBeDefined()
    const entries = registry!.byElement.get('tbl-nested') ?? []
    expect(entries).toHaveLength(2)
    expect(entries.map(e => e.loopItemIndexes)).toEqual([[0], [2]])
    expect(entries.map(e => e.templateIndex)).toEqual([0, 0])
    expect(entries.map(e => e.elementId)).toEqual(['tbl-nested', 'tbl-nested'])
    expect(entries[0]!.path).toContain('div-1')
    expect(entries[0]!.path).toContain('tbl-nested')
    expect(entries[0]!.kind).toBe('table')
    expect(new Set(entries.map(e => e.blockKey)).size).toBe(2)
    entries.forEach(e => {
      expect(e.blockKey).not.toContain('#')
      expect(e.blockKey).toBe(createNestedTableBlockKey(e.path, e.loopItemIndexes, e.templateIndex))
    })

    // 顶层表格不写入 _blockKey、不进入注册表
    const top = bound.elements.find(e => e.id === 'tbl-top')!
    expect(top.options._blockKey).toBeUndefined()
    expect(registry!.byElement.get('tbl-top')).toBeUndefined()

    // 两个循环实例各自持有独立 _blockKey 与独立绑定行
    const nested = bound.elements[0]!.options._divRows
    expect(nested).toHaveLength(2)
    const instances = nested.map((row: any) => row.items[0].elements[0] as TemplateElement)
    expect(instances.map((el: TemplateElement) => el.options._blockKey)).toEqual(entries.map(e => e.blockKey))
    expect(instances.map((el: TemplateElement) => (el.options._renderRows as any[])[1].cells[0].content)).toEqual(['第一组', '第三组'])
    expect(instances.map((el: TemplateElement) => getRuntimeBlockInstance(registry!.byKey.get(el.options._blockKey)!))).toEqual(instances)
  })

  it('静态 children 的表格使用模板子项下标，不产生循环索引', () => {
    const template = nestedTableTemplate()
    delete (template.elements[0]!.options as any).dataSource
    template.elements[0]!.options.children = [
      { id: 'label-0', type: 'text', options: { formatter: '标题' } },
      template.elements[0]!.options.children![0]!,
    ] as TemplateElement[]
    const bound = bindData(template, nestedData)
    const entries = bound._runtimeBlocks!.byElement.get('tbl-nested') ?? []
    expect(entries).toHaveLength(1)
    expect(entries[0]!.loopItemIndexes).toEqual([])
    expect(entries[0]!.templateIndex).toBe(1)
    expect(entries[0]!.blockKey).toBe(createNestedTableBlockKey(entries[0]!.path, [], 1))
  })
})

describe('cellFitKey / parseCellFitKey 新旧键兼容', () => {
  it('顶层键格式不变且可无歧义解析', () => {
    const key = cellFitKey('el-1-ab', 'st', 3, 2)
    expect(key).toBe('el-1-ab#st#3:2')
    expect(parseCellFitKey(key)).toEqual({ elementId: 'el-1-ab', kind: 'st', rowIndex: 3, colIndex: 2 })
  })

  it('带 blockKey 前缀的键与旧键解析器无歧义，即使路径含 # 或空白', () => {
    const blockKey = createNestedTableBlockKey('div #1/children:tbl#a', [0, 2], 1)
    for (const kind of ['b', 'st', 'ft', 'sm'] as const) {
      const key = cellFitKey('tbl-nested', kind, 4, 1, blockKey)
      expect(key).toBe(`${blockKey}#${kind}#4:1`)
      expect(parseCellFitKey(key)).toEqual({
        elementId: blockKey, blockKey, kind, rowIndex: 4, colIndex: 1,
      })
    }
    expect(parseCellFitKey('el#x#0:0')).toBeUndefined()
    expect(parseCellFitKey('el#b#a:b')).toBeUndefined()
    expect(parseCellFitKey('el-1-ab')).toBeUndefined()
  })
})

describe('applyTextFitSizes 通过注册表分别回写多实例', () => {
  it('两个循环实例的同表单元格各写各的字号，覆盖正文/小计/表脚/汇总，互不污染', () => {
    const bound = bindData(nestedTableTemplate(true), nestedData)
    const entries = bound._runtimeBlocks!.byElement.get('tbl-nested')!
    const [k0, k2] = entries.map(e => e.blockKey)
    const nested = bound.elements[0]!.options._divRows
    const [inst0, inst2] = nested.map((row: any) => row.items[0].elements[0] as TemplateElement)

    applyTextFitSizes(bound, [
      { key: cellFitKey('tbl-nested', 'b', 1, 0, k0), fontSizePt: 6.5 },
      { key: cellFitKey('tbl-nested', 'st', 0, 0, k0), fontSizePt: 7.5 },
      { key: cellFitKey('tbl-nested', 'ft', 0, 0, k0), fontSizePt: 8.5 },
      { key: cellFitKey('tbl-nested', 'sm', 0, 0, k0), fontSizePt: 9.5 },
      { key: cellFitKey('tbl-nested', 'b', 1, 0, k2), fontSizePt: 10.5 },
      { key: 'tbl-top#b#1:0', fontSizePt: 11.5 },
    ])

    const rowOf = (el: TemplateElement, source: string, index: number) =>
      (el.options[source] as any[])[index].cells[0] as Record<string, any>
    expect(rowOf(inst0!, '_renderRows', 1).fittedFontSize).toBe(6.5)
    expect(rowOf(inst0!, '_subtotalTemplates', 0).fittedFontSize).toBe(7.5)
    expect(rowOf(inst0!, '_footerRows', 0).fittedFontSize).toBe(8.5)
    expect(rowOf(inst0!, '_summaryRows', 0).fittedFontSize).toBe(9.5)
    expect(rowOf(inst2!, '_renderRows', 1).fittedFontSize).toBe(10.5)
    expect(rowOf(inst2!, '_subtotalTemplates', 0).fittedFontSize).toBeUndefined()
    expect(rowOf(inst2!, '_footerRows', 0).fittedFontSize).toBeUndefined()
    expect(rowOf(inst2!, '_summaryRows', 0).fittedFontSize).toBeUndefined()
    const top = bound.elements.find(e => e.id === 'tbl-top')!
    expect(rowOf(top, '_renderRows', 1).fittedFontSize).toBe(11.5)
  })

  it('显式传入 registry 时同样按块键回写', () => {
    const bound = bindData(nestedTableTemplate(), nestedData)
    const registry = bound._runtimeBlocks!
    const k0 = registry.byElement.get('tbl-nested')![0]!.blockKey
    const inst0 = bound.elements[0]!.options._divRows[0].items[0].elements[0] as TemplateElement
    applyTextFitSizes(bound, [{ key: cellFitKey('tbl-nested', 'b', 1, 1, k0), fontSizePt: 5.25 }], registry)
    expect((inst0.options._renderRows as any[])[1].cells[1].fittedFontSize).toBe(5.25)
  })
})
