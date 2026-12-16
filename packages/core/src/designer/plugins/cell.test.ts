import { describe, expect, it, afterEach } from 'vitest'
import { ensureBuiltinContainerPlugins, resetBuiltinContainerPlugins } from './builtin-containers.js'
import {
  computeCellCapacity,
  cellPlaceholderCount,
  layoutCellChildren,
  resolveCellAutoWidthMm,
} from './cell.js'
import { htmlDivBoxStyle } from './html-div.js'
import { getElementCapabilities } from '../element-capabilities.js'
import { getElementPlugin } from '../element-plugin-registry.js'
import { stripRuntimeOptionFields } from './runtime-fields.js'

afterEach(() => resetBuiltinContainerPlugins())

describe('cell 插件：注册与能力', () => {
  it('注册能力位与默认选项', () => {
    ensureBuiltinContainerPlugins()
    expect(getElementCapabilities('cell').title).toBe('单元')
    const plugin = getElementPlugin('cell')
    expect(plugin?.kind.label).toBe('单元')
    expect(plugin?.render?.html).toBeTypeOf('function')
  })
  it('htmlDiv 注册为 HTML 单元', () => {
    ensureBuiltinContainerPlugins()
    expect(getElementCapabilities('htmlDiv').title).toBe('HTML 单元')
    expect(getElementPlugin('htmlDiv')?.render?.html).toBeTypeOf('function')
  })
})

describe('cell 容量：横/纵循环与无数据占位', () => {
  it('row 不换行：一行，列数按宽度结算', () => {
    expect(computeCellCapacity({
      innerWidth: 62, innerHeight: 30, itemWidth: 20, itemHeight: 8,
      gapX: 1, gapY: 0, direction: 'row', wrap: false,
    })).toEqual({ columns: 3, rows: 1, capacity: 3 })
  })
  it('row 换行：列×行', () => {
    expect(computeCellCapacity({
      innerWidth: 62, innerHeight: 28, itemWidth: 20, itemHeight: 8,
      gapX: 1, gapY: 1, direction: 'row', wrap: true,
    })).toEqual({ columns: 3, rows: 3, capacity: 9 })
  })
  it('column：一项一行', () => {
    expect(computeCellCapacity({
      innerWidth: 62, innerHeight: 28, itemWidth: 20, itemHeight: 8,
      gapX: 1, gapY: 1, direction: 'column', wrap: true,
    })).toEqual({ columns: 1, rows: 3, capacity: 3 })
  })
  it('无数据占位 = 固定列数 × 固定行数', () => {
    expect(cellPlaceholderCount(3, 2)).toBe(6)
    expect(cellPlaceholderCount(0, 5)).toBe(0)
  })
})

describe('cell 排布：流式操作', () => {
  it('row 占位换行：当前行剩余不足整项时整项下移', () => {
    const placed = layoutCellChildren(
      [{ width: 20, height: 8 }, { width: 20, height: 8 }, { width: 20, height: 8 }],
      {
        innerWidth: 41, columns: 2, gapX: 1, gapY: 1, autoSpan: false,
        maxSpan: 1, fontSizePt: 10, itemHeight: 8, direction: 'row',
      },
    )
    expect(placed.map((p) => [p.left, p.top])).toEqual([[0, 0], [21, 0], [0, 9]])
  })
  it('column：一项一行，宽=内容宽', () => {
    const placed = layoutCellChildren(
      [{ width: 20, height: 8 }, { width: 20, height: 8 }],
      {
        innerWidth: 50, columns: 4, gapX: 1, gapY: 2, autoSpan: false,
        maxSpan: 1, fontSizePt: 10, itemHeight: 8, direction: 'column',
      },
    )
    expect(placed.map((p) => [p.left, p.top, p.width])).toEqual([[0, 0, 50], [0, 10, 50]])
  })
})

describe('cell 单向动态宽度', () => {
  it('固定构件 + 内容自然宽，maxWidth 封顶', () => {
    const base = { contentPaddingLeft: 1, contentPaddingRight: 1, fontSize: 10, maxWidth: 20 }
    expect(resolveCellAutoWidthMm(base, [{ left: 0, text: '育肥猪' }])).toBeCloseTo(12.59, 2)
    expect(resolveCellAutoWidthMm({ ...base, maxWidth: 9 }, [{ left: 0, text: '育肥猪' }])).toBe(9)
  })
  it('多子元素取最大右边界；空内容返回 null', () => {
    expect(resolveCellAutoWidthMm({}, [{ left: 5, width: 30 }, { left: 0, width: 10 }])).toBe(35)
    expect(resolveCellAutoWidthMm({}, [])).toBeNull()
  })
})

describe('cell 绑定：静态 / 循环 / 无数据占位', () => {
  const child = (id: string) => ({ id, type: 'text', options: { left: 0, top: 0, width: 10, height: 5, formatter: '{name}' } })

  it('静态 children 随数据绑定', () => {
    ensureBuiltinContainerPlugins()
    const plugin = getElementPlugin('cell')!
    const bound = plugin.binding!.bind({ children: [child('t1')] }, { name: 'HELLO' }) as any
    expect(bound._cellChildren[0].options.formatter).toBe('HELLO')
  })

  it('循环：按列表逐项绑定，每项独立上下文', () => {
    ensureBuiltinContainerPlugins()
    const plugin = getElementPlugin('cell')!
    const bound = plugin.binding!.bind(
      {
        dataSource: 'items', direction: 'row', width: 100, height: 30,
        itemWidth: 20, itemHeight: 8, gapX: 1, gapY: 0, wrap: true,
        children: [child('t1')],
      },
      { items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] },
    ) as any
    expect(bound._cellItems).toHaveLength(3)
    expect(bound._cellItems.map((i: any) => i.elements[0].options.formatter)).toEqual(['A', 'B', 'C'])
  })

  it('无数据：按固定列数×行数渲染占位空项', () => {
    ensureBuiltinContainerPlugins()
    const plugin = getElementPlugin('cell')!
    const bound = plugin.binding!.bind(
      {
        dataSource: 'items', direction: 'row', width: 100, height: 30,
        itemWidth: 20, itemHeight: 8, gapX: 1, gapY: 0, wrap: true,
        fixedColumns: 3, fixedRows: 2, children: [child('t1')],
      },
      { items: [] },
    ) as any
    expect(bound._cellItems).toHaveLength(6)
    expect(bound._cellDiagnostics).toContain('cell.emptyWithPlaceholders')
  })

  it('运行时字段在序列化前被剥离', () => {
    const tpl = { pages: [{ elements: [{ id: 'c1', type: 'cell', options: { _cellItems: [1], _cellChildren: [2] } }] }] } as any
    const stripped = stripRuntimeOptionFields(tpl)
    expect(stripped.pages[0].elements[0].options._cellItems).toBeUndefined()
    expect(stripped.pages[0].elements[0].options._cellChildren).toBeUndefined()
  })
})

describe('htmlDiv：盒模型与绑定', () => {
  it('行为与 HTML 一致：块级、height:auto、盒模型', () => {
    const style = htmlDivBoxStyle({ width: 60, height: 0, padding: 2, borderWidth: 1, borderColor: '#f00' })
    expect(style).toContain('display:block')
    expect(style).toContain('box-sizing:border-box')
    expect(style).toContain('height:auto')
    expect(style).toContain('width:60mm')
    expect(style).toContain('border:1mm solid #f00')
  })
  it('有高度时用固定高度', () => {
    expect(htmlDivBoxStyle({ width: 60, height: 20 })).toContain('height:20mm')
  })
  it('formatter 的 {字段} 由通用绑定求值后原样注入', () => {
    ensureBuiltinContainerPlugins()
    const plugin = getElementPlugin('htmlDiv')!
    const markup = plugin.render!.html!({ formatter: '<p>hi</p>' } as any)
    expect(markup).toContain('<div class="print-html-div"')
    expect(markup).toContain('<p>hi</p>')
  })
})
