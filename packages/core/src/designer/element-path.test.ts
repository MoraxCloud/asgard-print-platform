import { describe, expect, it } from 'vitest'
import {
  elementPathKey, parseElementPathKey, isElementPathPrefix, resolveElementPath, resolveTableCellPath, resolveElementPathAddress,
  collectNestedElements, getAncestorContainerTypes, STRUCTURE_OPTION_FIELDS, isStructureOptionField,
  collectLayerTree,
} from './element-path.js'
import type { ElementPath } from './element-path.js'

const item = { id: 'i1', type: 'text', options: {} }
const block = { id: 'n1', type: 'cell', options: { children: [item] } }
const fixture = {
  elements: [
    { id: 't1', type: 'table', options: { tableRows: [
      { id: 'r0', type: 'data', height: 10, cells: [
        { id: 'c00', formatter: 'x' },
        { id: 'c01', formatter: 'y', children: [block] },
      ] },
    ] } },
    { id: 'l1', type: 'cell', options: { children: [{ id: 'n2', type: 'text', options: {} }] } },
  ],
}

describe('element path', () => {
  it('路径键可往返（id 取自同一父数组）', () => {
    const path: ElementPath = { rootId: 't1', steps: [
      { relation: 'cell', row: 0, column: 1 },
      { relation: 'children', id: 'n1' },
      { relation: 'children', id: 'i1' },
    ] }
    expect(parseElementPathKey(elementPathKey(path))).toEqual(path)
  })
  it('解析表格单元格子树与区块子树', () => {
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'n1' }] })?.id).toBe('n1')
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'n1' }, { relation: 'children', id: 'i1' }] })?.id).toBe('i1')
  })
  it('不存在的行列或 id 返回 undefined', () => {
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 9, column: 9 }] })).toBeUndefined()
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'missing' }] })).toBeUndefined()
  })
  it('解析表格单元格路径（relation=cell）', () => {
    const hit = resolveTableCellPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }] })
    expect(hit?.table.id).toBe('t1')
    expect(hit?.row).toBe(0)
    expect(hit?.column).toBe(1)
    expect(hit?.cell.id).toBe('c01')
    expect(resolveTableCellPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 9, column: 9 }] })).toBeUndefined()
    expect(resolveTableCellPath(fixture, { rootId: 'l1', steps: [{ relation: 'cell', row: 0, column: 0 }] })).toBeUndefined()
    expect(resolveTableCellPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'n1' }] })).toBeUndefined()
  })
  it('地址返回父数组与索引', () => {
    const children = resolveElementPathAddress(fixture, { rootId: 'l1', steps: [{ relation: 'children', id: 'n2' }] })
    expect(children?.index).toBe(0)
    expect(children?.siblings[0]?.id).toBe('n2')
  })
  it('前缀判定按段边界', () => {
    const a: ElementPath = { rootId: 'l1', steps: [{ relation: 'children', id: 'n2' }] }
    const b: ElementPath = { rootId: 'l1', steps: [{ relation: 'children', id: 'n2' }, { relation: 'children', id: 'x' }] }
    expect(isElementPathPrefix(a, b)).toBe(true)
    expect(isElementPathPrefix(b, a)).toBe(false)
  })
  it('递归遍历覆盖三区、单元格子树与区块子树', () => {
    const visited = collectNestedElements(fixture).map((entry) => entry.element.id)
    expect(visited).toEqual(['t1', 'n1', 'i1', 'l1', 'n2'])
  })
  it('祖先容器类型不包含目标元素自身', () => {
    const blockPath: ElementPath = { rootId: 't1', steps: [
      { relation: 'cell', row: 0, column: 1 },
      { relation: 'children', id: 'n1' },
    ] }
    expect(getAncestorContainerTypes(fixture, blockPath)).toEqual(['table'])
    const itemPath: ElementPath = { rootId: 't1', steps: [
      ...blockPath.steps,
      { relation: 'children', id: 'i1' },
    ] }
    expect(getAncestorContainerTypes(fixture, itemPath)).toEqual(['table', 'cell'])
  })
  it('结构字段登记与判断', () => {
    expect([...STRUCTURE_OPTION_FIELDS]).toEqual(['tableRows', 'children'])
    expect(isStructureOptionField('children')).toBe(true)
    expect(isStructureOptionField('left')).toBe(false)
  })
  it('图层树：div 的 children 与表格有嵌套的单元格都产出节点，空单元格不产出', () => {
    const tree = collectLayerTree(fixture)
    // 顶层 t1(table), l1(cell)
    expect(tree.map(n => n.id)).toEqual(['t1', 'l1'])
    // t1 下有嵌套的单元格 (0,1) 产出中间节点，空单元格 (0,0) 不产出
    expect(tree[0]!.children.map(n => n.id)).toEqual(['cell:0:1'])
    expect(tree[0]!.children[0]!.type).toBe('table-cell')
    // 单元格中间节点下挂 block(n1) → item(i1)
    expect(tree[0]!.children[0]!.children.map(n => n.id)).toEqual(['n1'])
    expect(tree[0]!.children[0]!.children[0]!.children.map(n => n.id)).toEqual(['i1'])
    // l1(cell) 下挂 n2
    expect(tree[1]!.children.map(n => n.id)).toEqual(['n2'])
  })
  it('图层树：节点 path 可解析回真实元素', () => {
    const tree = collectLayerTree(fixture)
    const nested = tree[0]!.children[0]!.children[0]! // t1 → cell(0,1) → n1
    expect(resolveElementPath(fixture, nested.path)?.id).toBe('n1')
  })
})
