import { describe, expect, it } from 'vitest'
import {
  appendChildElementPath,
  isDirectChildElementPath,
  parentElementPath,
  resolveScopeDirectChildren,
  resolveScopeTarget,
  resolveValidScopePath,
} from '../element-path.js'
import type { ElementPath } from '../element-path.js'

const childA = { id: 'a', type: 'text', options: { left: 1 } }
const childB = { id: 'b', type: 'cell', options: { children: [{ id: 'grand', type: 'text', options: {} }] } }
const fixture = {
  elements: [
    {
      id: 't1',
      type: 'table',
      options: {
        tableRows: [
          {
            id: 'r0',
            type: 'data',
            height: 10,
            cells: [
              { id: 'c00', formatter: 'x' },
              { id: 'c01', formatter: 'y', children: [childA, childB] },
              { id: 'c02', formatter: 'z', children: [] },
            ],
          },
        ],
      },
    },
    { id: 'd1', type: 'div', options: { children: [childA] } },
    { id: 'd2', type: 'div', options: { children: [] } },
  ],
}

const cellScope: ElementPath = { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }] }
const divScope: ElementPath = { rootId: 'd1', steps: [] }

describe('element path scope queries', () => {
  it('表格单元格作用域直接子节点顺序与路径与 children 一致', () => {
    const children = resolveScopeDirectChildren(fixture, cellScope)
    expect(children.map((entry) => entry.element.id)).toEqual(['a', 'b'])
    expect(children.map((entry) => entry.path)).toEqual([
      { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'a' }] },
      { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'b' }] },
    ])
  })

  it('元素作用域直接子节点取 options.children 并忽略非法项', () => {
    const template = {
      elements: [
        { id: 'd', type: 'div', options: { children: [childA, null, { options: {} }, childB] } },
      ],
    }
    const scope: ElementPath = { rootId: 'd', steps: [] }
    expect(resolveScopeDirectChildren(template, scope).map((entry) => entry.element.id)).toEqual(['a', 'b'])
  })

  it('isDirectChildElementPath 仅认可同 root 的下一层 children 步骤', () => {
    const parent: ElementPath = { rootId: 'd1', steps: [] }
    const child = appendChildElementPath(parent, 'a')
    const grandchild = appendChildElementPath(child, 'grand')
    expect(isDirectChildElementPath(parent, child)).toBe(true)
    expect(isDirectChildElementPath(parent, parent)).toBe(false)
    expect(isDirectChildElementPath(child, parent)).toBe(false)
    expect(isDirectChildElementPath(parent, grandchild)).toBe(false)
    expect(isDirectChildElementPath(parent, { rootId: 'd2', steps: [{ relation: 'children', id: 'a' }] })).toBe(false)
    expect(isDirectChildElementPath(parent, { rootId: 'd1', steps: [{ relation: 'cell', row: 0, column: 1 }] })).toBe(false)
  })

  it('parentElementPath 对根路径返回 null，其余弹出末步', () => {
    expect(parentElementPath({ rootId: 'd1', steps: [] })).toBeNull()
    expect(parentElementPath(cellScope)).toEqual({ rootId: 't1', steps: [] })
    expect(parentElementPath({ rootId: 'd1', steps: [{ relation: 'children', id: 'a' }] })).toEqual({ rootId: 'd1', steps: [] })
  })

  it('resolveScopeTarget 区分元素与表格单元格并拒绝表格本体', () => {
    expect(resolveScopeTarget(fixture, cellScope)).toMatchObject({ kind: 'cell', cell: { id: 'c01' } })
    expect(resolveScopeTarget(fixture, divScope)).toMatchObject({ kind: 'element', element: { id: 'd1' } })
    expect(resolveScopeTarget(fixture, { rootId: 't1', steps: [] })).toBeUndefined()
    expect(resolveScopeTarget(fixture, { rootId: 'missing', steps: [] })).toBeUndefined()
  })

  it('resolveValidScopePath 从失效路径回退到最近的合法祖先，表格根不算合法目标', () => {
    const deletedChild: ElementPath = {
      rootId: 'd1',
      steps: [{ relation: 'children', id: 'missing' }],
    }
    expect(resolveValidScopePath(fixture, deletedChild)).toEqual(divScope)

    const deletedUnderCell: ElementPath = {
      rootId: 't1',
      steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'missing' }],
    }
    expect(resolveValidScopePath(fixture, deletedUnderCell)).toEqual(cellScope)

    expect(resolveValidScopePath(fixture, { rootId: 't1', steps: [{ relation: 'children', id: 'missing' }] })).toBeNull()
    expect(resolveValidScopePath(fixture, { rootId: 'gone', steps: [] })).toBeNull()
  })

  it('空 div 与空表格单元格作用域返回空数组', () => {
    expect(resolveScopeDirectChildren(fixture, { rootId: 'd2', steps: [] })).toEqual([])
    expect(resolveScopeDirectChildren(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 2 }] })).toEqual([])
  })
})
