import { describe, expect, it } from 'vitest'

import {
  TABLE_CELL_CHILD_TYPES,
  formatCellChildDataset,
  isTableCellChildType,
  resolveCellContent,
  resolveCellContentBox,
} from '../src/cell-container.js'
import type { CellChildData } from '../src/cell-container.js'

function child(partial: Partial<CellChildData> & { id: string; type: string }): CellChildData {
  return { left: 0, top: 0, width: 10, height: 5, ...partial }
}

describe('单元格容器白名单（§7.1）', () => {
  it('白名单与设计稿逐字一致', () => {
    expect([...TABLE_CELL_CHILD_TYPES]).toEqual([
      'text', 'longText', 'checkbox', 'checkboxLabel', 'barcode', 'qrcode',
      'image', 'rect', 'oval', 'hline', 'vline',
    ])
  })

  it('table / flowList / pageNumber / html 与插件类型不在白名单', () => {
    for (const type of ['table', 'flowList', 'pageNumber', 'html', 'plugin-echarts']) {
      expect(isTableCellChildType(type)).toBe(false)
    }
    expect(isTableCellChildType('checkbox')).toBe(true)
  })

  it('children 不存在是旧叶子格', () => {
    expect(resolveCellContent({ formatter: '{name}', cellType: 'text' })).toEqual({
      mode: 'leaf',
      formatter: '{name}',
      cellType: 'text',
    })
  })

  it('children 存在即容器模式，并忽略父格 formatter / cellType', () => {
    const result = resolveCellContent({
      formatter: '{name}',
      cellType: 'text',
      children: [child({ id: 'a', type: 'text' })],
    })
    expect(result.mode).toBe('container')
    if (result.mode !== 'container') return
    expect(result.ignored).toEqual({ formatter: '{name}', cellType: 'text' })
    expect(result.children).toHaveLength(1)
    expect(result.diagnostics).toHaveLength(0)
  })

  it('children: [] 是合法空容器', () => {
    const result = resolveCellContent({ formatter: '{name}', children: [] })
    expect(result.mode).toBe('container')
    if (result.mode !== 'container') return
    expect(result.children).toEqual([])
    expect(result.diagnostics).toEqual([])
  })

  it('白名单外类型报错', () => {
    const result = resolveCellContent({ children: [child({ id: 't', type: 'table' })] })
    expect(result.mode).toBe('container')
    if (result.mode !== 'container') return
    expect(result.diagnostics[0].code).toBe('cell-child.type-not-allowed')
  })

  it('子元素 id 在本格内唯一，跨格允许重复', () => {
    const duplicated = resolveCellContent({ children: [child({ id: 'a', type: 'text' }), child({ id: 'a', type: 'image' })] })
    expect(duplicated.mode).toBe('container')
    if (duplicated.mode !== 'container') return
    expect(duplicated.diagnostics.map(item => item.code)).toContain('cell-child.duplicate-id')

    const otherCell = resolveCellContent({ children: [child({ id: 'a', type: 'text' })] })
    expect(otherCell.mode).toBe('container')
    if (otherCell.mode !== 'container') return
    expect(otherCell.diagnostics).toEqual([])
  })

  it('autoHeight / shrink 被忽略并记诊断', () => {
    for (const textFit of ['autoHeight', 'shrink'] as const) {
      const result = resolveCellContent({ children: [child({ id: `a-${textFit}`, type: 'text', textFit })] })
      expect(result.mode).toBe('container')
      if (result.mode !== 'container') continue
      expect(result.diagnostics[0].code).toBe('cell-child.text-fit-ignored')
    }
  })

  it('内容区宽高扣除 padding', () => {
    expect(resolveCellContentBox({ width: 60, height: 20, paddingX: 2, paddingY: 1 })).toEqual({ width: 56, height: 18 })
  })

  it('dataset 标记为 r:c:childId', () => {
    expect(formatCellChildDataset({ r: 0, c: 1, childId: 'child-a' })).toBe('0:1:child-a')
  })
})
