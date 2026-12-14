import { describe, expect, it } from 'vitest'
import {
  elementPathKey, parseElementPathKey, isElementPathPrefix, resolveElementPath, resolveElementPathAddress,
} from './element-path.js'

const item = { id: 'i1', type: 'text', options: {} }
const loop = { id: 'n1', type: 'loopContainer', options: { itemTemplate: [item] } }
const fixture = {
  elements: [
    { id: 't1', type: 'table', options: { tableRows: [
      { id: 'r0', type: 'data', height: 10, cells: [
        { id: 'c00', formatter: 'x' },
        { id: 'c01', formatter: 'y', children: [loop] },
      ] },
    ] } },
    { id: 'l1', type: 'layoutContainer', options: { children: [{ id: 'n2', type: 'text', options: {} }] } },
  ],
}

describe('element path', () => {
  it('路径键可往返（id 取自同一父数组）', () => {
    const path = { rootId: 't1', steps: [
      { relation: 'cell', row: 0, column: 1 },
      { relation: 'children', id: 'n1' },
      { relation: 'itemTemplate', id: 'i1' },
    ] } as const
    expect(parseElementPathKey(elementPathKey(path))).toEqual(path)
  })
  it('解析表格单元格子树与循环项模板', () => {
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'n1' }] })?.id).toBe('n1')
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'n1' }, { relation: 'itemTemplate', id: 'i1' }] })?.id).toBe('i1')
  })
  it('不存在的行列或 id 返回 undefined', () => {
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 9, column: 9 }] })).toBeUndefined()
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'missing' }] })).toBeUndefined()
  })
  it('地址返回父数组与索引', () => {
    const children = resolveElementPathAddress(fixture, { rootId: 'l1', steps: [{ relation: 'children', id: 'n2' }] })
    expect(children?.index).toBe(0)
    expect(children?.siblings[0]?.id).toBe('n2')
  })
  it('前缀判定按段边界', () => {
    const a = { rootId: 'l1', steps: [{ relation: 'children', id: 'n2' }] } as const
    const b = { rootId: 'l1', steps: [{ relation: 'children', id: 'n2' }, { relation: 'itemTemplate', id: 'x' }] } as const
    expect(isElementPathPrefix(a, b)).toBe(true)
    expect(isElementPathPrefix(b, a)).toBe(false)
  })
})
