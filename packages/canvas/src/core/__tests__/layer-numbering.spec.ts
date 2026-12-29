import { describe, expect, it } from 'vitest'
import type { TemplateData } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store'
import { ensureLayerNumbers } from '../layer-numbering'

function element(id: string, type: string, options: Record<string, unknown> = {}) {
  return { id, type, printElementType: { type }, options } as never
}

function page(elements: unknown[], header: unknown[] = [], footer: unknown[] = []): TemplateData {
  return { elements, header: { height: 10, elements: header }, footer: { height: 10, elements: footer } } as never
}

describe('ensureLayerNumbers', () => {
  it('按模板顺序为同类型元素在全模板唯一编号，已有合法值保留并从最大值继续', () => {
    const pages = [
      page([
        element('t1', 'text'),
        element('t2', 'text', { title: '自定义标题' }),
        element('t3', 'text', { layerNo: 7 }),
        element('r1', 'rect'),
      ]),
      page([element('t4', 'text')], [element('t-header', 'text')], [element('t-footer', 'text')]),
    ]
    ensureLayerNumbers(pages)
    const nos = [pages[0]!.elements[0], pages[0]!.elements[1], pages[0]!.elements[2], pages[1]!.elements[0], pages[1]!.header!.elements[0], pages[1]!.footer!.elements[0]]
      .map(e => (e as { options: { layerNo?: number } }).options.layerNo)
    expect(nos).toEqual([1, 2, 7, 8, 9, 10])
    expect((pages[0]!.elements[3] as { options: { layerNo?: number } }).options.layerNo).toBe(1)
  })

  it('覆盖嵌套 children 与表格单元格内子元素', () => {
    const nested = element('t-nested', 'text')
    const inCell = element('t-cell', 'text')
    const pages = [page([
      element('div1', 'div', { children: [nested] }),
      element('table1', 'table', {
        tableRows: [{ id: 'r0', type: 'data', height: 10, cells: [
          { id: 'c00', formatter: 'a', children: [inCell] },
        ] }],
      }),
    ])]
    ensureLayerNumbers(pages)
    expect((nested as { options: { layerNo?: number } }).options.layerNo).toBe(1)
    expect((inCell as { options: { layerNo?: number } }).options.layerNo).toBe(2)
  })

  it('对重复出现的合法 layerNo 去重，保证全模板按类型唯一', () => {
    const pages = [
      page([element('t1', 'text', { layerNo: 2 })]),
      page([element('t2', 'text', { layerNo: 2 }), element('t3', 'text')]),
    ]
    ensureLayerNumbers(pages)
    expect(pages[0]!.elements[0]!.options.layerNo).toBe(2)
    expect(pages[1]!.elements[0]!.options.layerNo).toBe(3)
    expect(pages[1]!.elements[1]!.options.layerNo).toBe(4)
  })

  it('把非法 layerNo 视为缺失并重新分配正整数', () => {
    const bad = [element('t0', 'text', { layerNo: 0 }), element('t-neg', 'text', { layerNo: -2 }), element('t-float', 'text', { layerNo: 1.5 }), element('t-str', 'text', { layerNo: '3' })]
    const pages = [page(bad)]
    ensureLayerNumbers(pages)
    expect(bad.map(e => (e as { options: { layerNo?: number } }).options.layerNo)).toEqual([1, 2, 3, 4])
  })
})

describe('DesignerStore 图层编号兜底', () => {
  it('打开旧模板即显示编号，但不改写传入模板对象', () => {
    const old = { elements: [element('t1', 'text'), element('t2', 'text')] }
    const snapshot = JSON.stringify(old)
    const store = new DesignerStore({ initialTemplate: old as never })
    expect(JSON.stringify(old)).toBe(snapshot)
    expect(store.elements.map(e => e.options.layerNo)).toEqual([1, 2])
  })

  it('修改旧模板后保存自动补齐全模板编号，新增元素取同类型最大号 + 1', () => {
    const store = new DesignerStore({ initialTemplate: { elements: [element('t1', 'text'), element('t2', 'text')] } as never })
    const added = store.addElement('text')
    const out = JSON.parse(store.getTemplateJson()) as { elements: { options: { layerNo?: number } }[] }
    expect(out.elements.map(e => e.options.layerNo)).toEqual([1, 2, 3])
    expect(added.options.layerNo).toBe(3)
  })

  it('删除元素后其余编号不重排，再新增取当前最大号 + 1', () => {
    const store = new DesignerStore({ initialTemplate: { elements: [element('t1', 'text'), element('t2', 'text'), element('t3', 'text')] } as never })
    store.select(new Set([store.elements[0]!.id]))
    store.deleteSelected()
    expect(store.elements.map(e => e.options.layerNo)).toEqual([2, 3])
    const added = store.addElement('text')
    expect(added.options.layerNo).toBe(4)
  })

  it('复制粘贴的副本获得独立新编号', () => {
    const store = new DesignerStore({ initialTemplate: { elements: [element('t1', 'text')] } as never })
    store.select(new Set([store.elements[0]!.id]))
    store.copy()
    store.paste()
    expect(store.elements.map(e => e.options.layerNo)).toEqual([1, 2])
  })

  it('多页旧模板装载与整页复制后，同类型编号在全模板唯一', () => {
    const store = new DesignerStore({
      initialTemplate: { pages: [
        { elements: [element('p1-t1', 'text')] },
        { elements: [element('p2-t1', 'text')] },
      ] } as never,
    })
    expect(store.pages[0]!.elements[0]!.options.layerNo).toBe(1)
    expect(store.pages[1]!.elements[0]!.options.layerNo).toBe(2)
    store.duplicatePage(0)
    const out = JSON.parse(store.getTemplateJson()) as { pages: { elements: { options: { layerNo?: number } }[] }[] }
    expect(out.pages[2]!.elements[0]!.options.layerNo).toBe(3)
  })

  it('Alt+拖拽克隆副本获得独立新编号', () => {
    const store = new DesignerStore({ initialTemplate: { elements: [element('t1', 'text')] } as never })
    const src = store.elements[0]!
    const copy = JSON.parse(JSON.stringify(src)) as typeof src
    copy.id = 't1-clone'
    store.cloneElement(copy)
    expect(store.elements.map(e => e.options.layerNo)).toEqual([1, 2])
  })

  it('打开含嵌套子元素的旧模板不改写传入对象', () => {
    const nested = element('t-nested', 'text')
    const old = { elements: [element('div1', 'div', { children: [nested] })] }
    const snapshot = JSON.stringify(old)
    new DesignerStore({ initialTemplate: old as never })
    expect(JSON.stringify(old)).toBe(snapshot)
  })
})
