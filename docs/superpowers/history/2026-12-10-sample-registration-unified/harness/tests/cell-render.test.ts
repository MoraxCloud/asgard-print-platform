import { describe, expect, it } from 'vitest'

import {
  buildCellContainerHtml,
  buildChildScope,
  collectTopLevelFitIds,
  measureTableRowHeight,
  resolveInteractiveInstanceIndex,
} from '../src/cell-render.js'

describe('单元格容器渲染（§7.3–§7.4）', () => {
  it('容器为 relative / 100% / overflow hidden / border-box', () => {
    const html = buildCellContainerHtml({ children: [], renderChild: () => '' })
    expect(html).toContain('position:relative')
    expect(html).toContain('width:100%')
    expect(html).toContain('height:100%')
    expect(html).toContain('overflow:hidden')
    expect(html).toContain('box-sizing:border-box')
  })

  it('子元素按 mm 绝对定位并调用 renderChild', () => {
    const html = buildCellContainerHtml({
      children: [{ id: 'a', type: 'text', left: 1, top: 2, width: 3, height: 4 }],
      renderChild: child => `<span>CHILD:${child.id}</span>`,
    })
    expect(html).toContain('position:absolute')
    expect(html).toContain('left:1mm')
    expect(html).toContain('top:2mm')
    expect(html).toContain('width:3mm')
    expect(html).toContain('height:4mm')
    expect(html).toContain('<span>CHILD:a</span>')
  })

  it('子元素不输出 measure / element / fit 标识', () => {
    const html = buildCellContainerHtml({
      children: [{ id: 'a', type: 'text', left: 0, top: 0, width: 3, height: 4 }],
      renderChild: () => '<span>CHILD</span>',
    })
    expect(html).not.toContain('data-measure-id')
    expect(html).not.toContain('data-element-id')
    expect(html).not.toContain('data-fit')
  })

  it('子元素作用域当前行优先，数据根兜底，页码最后覆盖', () => {
    const scope = buildChildScope({
      row: { name: '当前行', pageIndex: 99 },
      root: { name: '数据根', company: 'ACME', pageIndex: 1 },
      pageIndex: 2,
      totalPages: 5,
    })
    expect(scope).toEqual({ name: '当前行', company: 'ACME', pageIndex: 2, totalPages: 5 })
  })

  it('缺字段时回落到数据根', () => {
    const scope = buildChildScope({
      row: { name: '当前行' },
      root: { company: 'ACME' },
      pageIndex: 0,
      totalPages: 1,
    })
    expect(scope.company).toBe('ACME')
  })

  it('动态数据行多份实例只有设计态首行可交互', () => {
    expect(resolveInteractiveInstanceIndex('design', 3)).toBe(0)
    expect(resolveInteractiveInstanceIndex('preview', 3)).toBeUndefined()
    expect(resolveInteractiveInstanceIndex('print', 3)).toBeUndefined()
    expect(resolveInteractiveInstanceIndex('design', 0)).toBeUndefined()
  })

  it('绝对定位子元素不撑高表格行', () => {
    expect(measureTableRowHeight({ minHeightMm: 10, textFlowHeightMm: 8, absoluteChildHeightsMm: [30] })).toBe(10)
    expect(measureTableRowHeight({ minHeightMm: 10, textFlowHeightMm: 12, absoluteChildHeightsMm: [30] })).toBe(12)
  })

  it('字号回写只索引三区顶层，不进入单元格子元素', () => {
    const elements = [{
      id: 'text-1',
      fit: 'clip',
      cellChildren: [{ id: 'child-a', fit: 'clip' }],
    }]
    expect(collectTopLevelFitIds(elements)).toEqual(['text-1'])
  })
})
