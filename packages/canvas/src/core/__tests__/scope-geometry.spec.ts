// 作用域舞台几何：直接子节点、内容盒（固定/表格/自动高度）、视图换算。
import { describe, expect, it } from 'vitest'
import type { ElementPath } from '@worm-print-platform/core'
import { appendChildElementPath, elementPathKey, mmToPixels } from '@worm-print-platform/core'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store.js'

function child(id: string, left: number, top: number, width: number, height: number): RuntimeElement {
  return {
    id,
    type: 'text',
    options: { left, top, width, height, formatter: id },
    printElementType: { type: 'text' },
  } as unknown as RuntimeElement
}

function tableStore(rowHeight: number, children: RuntimeElement[]) {
  const store = new DesignerStore()
  const table = {
    id: 't1',
    type: 'table',
    options: {
      left: 0,
      top: 0,
      width: 80,
      height: 40,
      tableColWidths: [40, 40],
      tableRows: [{ id: 'r0', type: 'data', height: rowHeight, cells: [{ id: 'c0', children }] }],
    },
    printElementType: { type: 'table' },
  } as unknown as RuntimeElement
  store.templateData = { ...store.templateData, elements: [table] }
  return store
}

function topCellStore(options: Record<string, unknown>, children: RuntimeElement[]) {
  const store = new DesignerStore()
  const cell = {
    id: 'c1',
    type: 'cell',
    options: { left: 10, top: 10, width: 50, height: 30, children, ...options },
    printElementType: { type: 'cell' },
  } as unknown as RuntimeElement
  store.templateData = { ...store.templateData, elements: [cell] }
  return store
}

function flowDivStore() {
  const store = new DesignerStore()
  const row = (id: string): RuntimeElement => ({
    id,
    type: 'div',
    options: {
      left: 0,
      top: 0,
      width: 73.87,
      height: 0,
      direction: 'row',
      gapX: 0.5,
      gapY: 0,
      padding: 0,
      children: [{
        id: `${id}-cell`,
        type: 'cell',
        options: {
          left: 0,
          top: 0,
          width: 14.37,
          height: 5,
          childLayout: 'flow',
          direction: 'row',
          gapX: 0.5,
          gapY: 0,
          padding: 0,
          children: [],
        },
        printElementType: { type: 'cell' },
      }],
    },
    printElementType: { type: 'div' },
  } as unknown as RuntimeElement)
  const group = {
    id: 'animal-groups',
    type: 'div',
    options: {
      left: 0,
      top: 0,
      width: 75.47,
      height: 0,
      direction: 'column',
      columns: 0,
      gapX: 0,
      gapY: 0.5,
      wrap: true,
      padding: 0.8,
      children: [row('animal-row-1'), row('animal-row-2'), row('animal-row-3'), row('animal-row-4')],
    },
    printElementType: { type: 'div' },
  } as unknown as RuntimeElement
  store.templateData = { ...store.templateData, elements: [group] }
  return { store, group }
}

describe('作用域几何', () => {
  it('固定 div 内容盒扣除 padding 且 autoHeight=false', () => {
    const store = new DesignerStore()
    const div = {
      id: 'd1',
      type: 'div',
      options: {
        left: 0, top: 0, width: 80, height: 40,
        padding: 2, contentPaddingLeft: 10, contentPaddingRight: 5,
        contentPaddingTop: 4, contentPaddingBottom: 6, children: [child('a', 1, 1, 10, 5)],
      },
      printElementType: { type: 'div' },
    } as unknown as RuntimeElement
    store.templateData = { ...store.templateData, elements: [div] }
    const box = store.scopeContentBox({ rootId: 'd1', steps: [] })!
    expect(box.width).toBeCloseTo(65, 5)
    expect(box.height).toBeCloseTo(30, 5)
    expect(box.padding).toEqual({ top: 4, right: 5, bottom: 6, left: 10 })
    expect(box.autoHeight).toBe(false)
  })

  it('表格单元格按内容下边界撑高并 autoHeight=true', () => {
    const store = tableStore(20, [child('a', 2, 10, 20, 20)])
    const scope: ElementPath = { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 0 }] }
    const box = store.scopeContentBox(scope)!
    expect(box.autoHeight).toBe(true)
    expect(box.height).toBeCloseTo(30, 5)
    expect(box.width).toBeGreaterThan(0)
  })

  it('表格单元格子元素未超出时取行高下限（可用内容高 = 行高扣内边距）', () => {
    const store = tableStore(20, [child('a', 2, 2, 20, 5)])
    const scope: ElementPath = { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 0 }] }
    expect(store.scopeContentBox(scope)!.height).toBeCloseTo(18, 5)
  })

  it('空表格单元格回落模型行高（可用内容高）', () => {
    const store = tableStore(20, [])
    const scope: ElementPath = { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 0 }] }
    expect(store.scopeContentBox(scope)!.height).toBeCloseTo(18, 5)
  })

  it('height<=0 的继承哨兵按自动高度撑开', () => {
    const store = topCellStore({ height: 0, childLayout: 'absolute' }, [child('a', 1, 2, 10, 8)])
    const box = store.scopeContentBox({ rootId: 'c1', steps: [] })!
    expect(box.autoHeight).toBe(true)
    expect(box.height).toBeCloseTo(10, 5)
  })

  it('直接子节点只含当前作用域节点，路径写回不改动模板', () => {
    const store = topCellStore({}, [child('a', 1, 1, 10, 5), child('b', 2, 2, 10, 5)])
    const scope: ElementPath = { rootId: 'c1', steps: [] }
    const before = JSON.stringify(store.templateData)
    const children = store.scopeDirectChildren(scope)
    expect(children.map(item => item.id)).toEqual(['a', 'b'])
    const path = appendChildElementPath(scope, 'a')
    expect(elementPathKey(path)).toContain('a')
    expect(JSON.stringify(store.templateData)).toBe(before)
  })

  it('视图 px/mm 按缩放比例线性换算', () => {
    const store = new DesignerStore()
    expect(store.pxPerMmAtViewScale(100)).toBeCloseTo(mmToPixels(1), 8)
    expect(store.pxPerMmAtViewScale(200)).toBeCloseTo(mmToPixels(1) * 2, 8)
  })

  it('流式 div 作用域按自然排布计算高度，不再把 height=0 当成空舞台', () => {
    const { store } = flowDivStore()
    const box = store.scopeContentBox({ rootId: 'animal-groups', steps: [] })!
    // 宽 = 75.47 - 0.8×2；高 = 4×5 + 3×0.5
    expect(box.width).toBeCloseTo(73.87, 5)
    expect(box.height).toBeCloseTo(21.5, 5)
    expect(box.autoHeight).toBe(true)
  })

  it('流式 div 的直接子节点使用实际排布槽位，而不是全部叠在 left=0/top=0/height=0', () => {
    const { store } = flowDivStore()
    const scope = { rootId: 'animal-groups', steps: [] } as const
    const rowBoxes = ['animal-row-1', 'animal-row-2', 'animal-row-3', 'animal-row-4'].map((id) =>
      store.resolveNestedDisplayBox({
        rootId: scope.rootId,
        steps: [{ relation: 'children', id }],
      }))
    expect(rowBoxes.map(box => box.top)).toEqual([0, 5.5, 11, 16.5])
    expect(rowBoxes.every(box => Math.abs(box.width - 73.87) < 1e-6)).toBe(true)
    expect(rowBoxes.every(box => Math.abs(box.height - 5) < 1e-6)).toBe(true)
  })
})
