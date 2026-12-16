import { describe, expect, it } from 'vitest'
import { parseElementPathKey } from '@worm-print-platform/core'
import type { RuntimeElement, TemplateData } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store.js'

// l1(布局) > l2(循环) > t1(文本)：三层嵌套覆盖 children 与 itemTemplate
function pageWithLayoutLoopAndText(): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait', unit: 'mm',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    elements: [
      { id: 'l1', type: 'layoutContainer', options: { left: 10, top: 10, width: 100, height: 50, children: [
        { id: 'l2', type: 'loopContainer', options: { left: 12, top: 12, width: 90, height: 40, itemTemplate: [
          { id: 't1', type: 'text', options: { left: 0, top: 0, width: 40, height: 8, formatter: 'x' } },
        ] } },
      ] } },
    ],
  } as unknown as TemplateData
}

const NESTED_PATH = 'l1/children:l2/itemTemplate:t1'
const parsePath = (key: string) => parseElementPathKey(key)!

function storeWithNested() {
  const store = new DesignerStore()
  store.loadTemplate(pageWithLayoutLoopAndText())
  return store
}

describe('嵌套选择', () => {
  it('选中嵌套元素时根祖先仍在 selectedIds', () => {
    const store = storeWithNested()
    store.setNestedSelection(parsePath(NESTED_PATH))
    expect(store.nestedSelection?.steps.map((s) => (s.relation === 'cell' ? '' : s.id))).toEqual(['l2', 't1'])
    expect([...store.selectedIds]).toEqual(['l1'])
  })

  it('表格选择与嵌套选择互斥', () => {
    const store = storeWithNested()
    store.setNestedSelection(parsePath(NESTED_PATH))
    store.setTableSelection({ elementId: 'tb', r1: 0, c1: 0, r2: 0, c2: 0 })
    expect(store.nestedSelection).toBeNull()
  })

  it('撤销与切页清空嵌套选择', () => {
    const store = storeWithNested()
    store.setNestedSelection(parsePath(NESTED_PATH))
    store.undo()
    expect(store.nestedSelection).toBeNull()
  })

  it('路径失效时 resolveSelection 返回 null', () => {
    const store = storeWithNested()
    store.setNestedSelection(parsePath(NESTED_PATH))
    const ok = store.updateElementAtPath(parsePath('l1/children:l2'), { itemTemplate: [] } as unknown as Partial<RuntimeElement['options']>)
    expect(ok).toBe(true)
    expect(store.resolveSelection()).toBeNull()
  })

  it('updateElementAtPath 改的是嵌套目标而非根元素', () => {
    const store = storeWithNested()
    const path = parsePath(NESTED_PATH)
    expect(store.updateElementAtPath(path, { formatter: '新值' })).toBe(true)
    const json = JSON.parse(store.getTemplateJson()) as TemplateData
    const root = json.elements![0] as unknown as { options: { children: Array<{ options: { itemTemplate: Array<{ options: { formatter?: string } }> } }> } }
    expect(root.options.children[0]!.options.itemTemplate[0]!.options.formatter).toBe('新值')
  })
})
