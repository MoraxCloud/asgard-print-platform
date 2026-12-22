import { describe, expect, it } from 'vitest'
import {
  buildLoopItemContext,
  dataSourceAliasPath,
  dataSourceFieldPath,
  formatDataSourceDisplay,
  normalizeDataSourceValue,
  parseDataSource,
  resolveDataSource,
  resolveTableRowDataRoot,
} from './data-source.js'
import { bindData } from './data-binder.js'
import { generateHtml } from './html-generator.js'

describe('parseDataSource / resolveDataSource', () => {
  it('裸 key 兼容旧语义，含点扁平 key 优先', () => {
    expect(resolveDataSource('items', { items: [1] }).value).toEqual([1])
    const flat = { 'a.b': [1], a: { b: [2] } }
    expect(resolveDataSource('a.b', flat).value).toEqual([1])
    expect(resolveDataSource('a.b', flat).via).toBe('flat')
    expect(resolveDataSource('a.b', { a: { b: [2] } }).value).toEqual([2])
    expect(resolveDataSource('goods-list', { 'goods-list': [3] }).value).toEqual([3])
    expect(resolveDataSource('商品', { 商品: [4] }).value).toEqual([4])
  })

  it('花括号纯路径走扁平优先，复杂表达式走 safeEval', () => {
    const data = { 'a.b': [1], a: { b: [2], other: [3] }, flag: true }
    expect(resolveDataSource('{a.b}', data).value).toEqual([1])
    expect(resolveDataSource('{a.b}', data).via).toBe('flat')
    expect(resolveDataSource('{a.b}', { a: { b: [2] } }).value).toEqual([2])
    expect(resolveDataSource('{商品}', { 商品: [{ name: '甲' }] }).value).toEqual([{ name: '甲' }])
    expect(resolveDataSource('{IF(flag, a.b, a.other)}', data).value).toEqual([2])
  })

  it('未命中、非数组与表达式异常不抛出', () => {
    expect(resolveDataSource('missing', {}).found).toBe(false)
    expect(resolveDataSource('{missing}', {}).found).toBe(false)
    expect(resolveDataSource('{a +}', { a: 1 }).found).toBe(false)
    const obj = resolveDataSource('{obj}', { obj: { x: 1 } })
    expect(obj.found).toBe(true)
    expect(obj.value).toEqual({ x: 1 })
  })

  it('解析空值', () => {
    expect(parseDataSource('').kind).toBe('empty')
    expect(parseDataSource('   ').kind).toBe('empty')
    expect(parseDataSource('{}').kind).toBe('empty')
    expect(resolveDataSource(undefined, {}).found).toBe(false)
  })
})

describe('buildLoopItemContext 深路径合并', () => {
  const data = {
    supplier: { name: '供应商' },
    departments: [
      {
        id: 'd1',
        name: '研发部',
        orders: [
          { no: 'O1', items: [{ sku: 'S1', qty: 2 }] },
          { no: 'O2', items: [{ sku: 'S2', qty: 3 }] },
        ],
      },
    ],
  }

  it('单层循环合并父数据与当前项，不修改原对象', () => {
    const item = data.departments[0]!
    const ctx = buildLoopItemContext(data, '{departments}', item)
    expect(ctx.supplier).toEqual({ name: '供应商' })
    expect(ctx.name).toBe('研发部')
    expect(ctx.departments).toBe(item)
    expect(data.departments[0]).toBe(item)
  })

  it('三层嵌套同时可用短字段与各级全路径，且不原地修改数据', () => {
    const dept = data.departments[0]!
    const order = dept.orders[0]!
    const item = order.items[0]!
    const ctx1 = buildLoopItemContext(data, '{departments}', dept)
    const ctx2 = buildLoopItemContext(ctx1, '{departments.orders}', order)
    const ctx3 = buildLoopItemContext(ctx2, '{departments.orders.items}', item)

    expect(ctx3.sku).toBe('S1')
    expect(ctx3.departments.id).toBe('d1')
    expect(ctx3.departments.name).toBe('研发部')
    expect(ctx3.departments.orders.no).toBe('O1')
    expect(ctx3.departments.orders.items.sku).toBe('S1')
    expect(resolveDataSource('{departments.orders.items.qty}', ctx3).value).toBe(2)
    expect(resolveDataSource('departments.orders.items.sku', ctx3).value).toBe('S1')

    // 深补丁只克隆路径上的祖先，不改写原始 printData
    expect(data.departments[0]!.orders[0]).toBe(order)
    expect(order.items[0]).toBe(item)
    expect((order as any).items).toBe(order.items)
    expect((data.departments[0] as any).orders).toBe(dept.orders)
    expect(ctx3.departments).not.toBe(dept)
    expect(ctx3.departments.orders).not.toBe(order)
  })

  it('裸含点 key 同时保留扁平别名与嵌套路径', () => {
    const order = data.departments[0]!.orders[0]!
    const ctx = buildLoopItemContext({ departments: data.departments[0] }, 'departments.orders', order)
    expect(ctx['departments.orders']).toBe(order)
    expect(resolveDataSource('{departments.orders.no}', ctx).value).toBe('O1')
    expect(resolveDataSource('departments.orders.no', ctx).value).toBe('O1')
  })

  it('扁平含点 key 与嵌套路径并存时保持别名并补丁路径', () => {
    const parent = { 'a.b': [1], a: { b: [2], c: 'keep' } }
    const item = { x: 1 }
    const ctx = buildLoopItemContext(parent, '{a.b}', item)
    expect(ctx['a.b']).toBe(item)
    expect(ctx.a.b).toBe(item)
    expect(ctx.a.c).toBe('keep')
    expect(resolveDataSource('{a.b.x}', ctx).value).toBe(1)
  })

  it('原始值项使用 $item 与路径别名，不展开字符串', () => {
    const ctx = buildLoopItemContext({ root: 1 }, 'nums', 5)
    expect(ctx.nums).toBe(5)
    expect(ctx.$item).toBe(5)
    expect((ctx as any)['0']).toBeUndefined()
  })

  it('复杂表达式不生成路径补丁，只展开字段并提供 $item', () => {
    const item = { x: 1 }
    const ctx = buildLoopItemContext({ root: 1 }, '{IF(root, a, b)}', item)
    expect(ctx.root).toBe(1)
    expect(ctx.x).toBe(1)
    expect(ctx.$item).toBe(item)
  })
})

describe('数据源展示与规范写回', () => {
  it('合法纯路径包裹为 {path}，非法 key 保持原样', () => {
    expect(normalizeDataSourceValue('goods')).toBe('{goods}')
    expect(normalizeDataSourceValue(' {goods} ')).toBe('{goods}')
    expect(normalizeDataSourceValue('order.goods')).toBe('{order.goods}')
    expect(normalizeDataSourceValue('中文')).toBe('{中文}')
    expect(normalizeDataSourceValue('goods-list')).toBe('goods-list')
    expect(normalizeDataSourceValue('a b')).toBe('a b')
    expect(normalizeDataSourceValue('123items')).toBe('123items')
    expect(normalizeDataSourceValue('')).toBe('')
    expect(formatDataSourceDisplay('goods')).toBe('{goods}')
  })

  it('别名与 listField 路径规范化', () => {
    expect(dataSourceAliasPath('{goods}')).toBe('goods')
    expect(dataSourceAliasPath('goods-list')).toBe('goods-list')
    expect(dataSourceAliasPath('{IF(a, b, c)}')).toBeUndefined()
    expect(dataSourceFieldPath('{goods}')).toBe('goods')
    expect(dataSourceFieldPath('goods')).toBe('goods')
    expect(dataSourceFieldPath('{IF(a, b, c)}')).toBeUndefined()
  })
})

describe('resolveTableRowDataRoot', () => {
  const table = {
    options: {
      dataSource: '{departments.orders}',
      tableRows: [{ type: 'header' }, { type: 'data' }],
    },
  }
  const data = {
    departments: {
      name: '研发部',
      orders: [{ no: 'O1', items: [{ sku: 'S1' }] }],
    },
  }

  it('数据行返回首条记录的全路径合并上下文，非数据行回退原数据', () => {
    const rowCtx = resolveTableRowDataRoot(table, 1, data)
    expect(rowCtx.no).toBe('O1')
    expect(resolveDataSource('{departments.name}', rowCtx).value).toBe('研发部')
    expect(resolveDataSource('{departments.orders.no}', rowCtx).value).toBe('O1')
    expect(resolveTableRowDataRoot(table, 0, data)).toBe(data)
  })
})

describe('出纸绑定集成：嵌套 div 与复杂表达式数据源', () => {
  const tpl = (elements: any[]) => ({
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements,
  })
  const leaf = (id: string, formatter: string) => ({
    id, type: 'text',
    options: { left: 0, top: 0, width: 60, height: 6, formatter },
  })

  it('三层 div 循环全路径短字段与表达式 dataSource 均出图', () => {
    const elements = [{
      id: 'd1', type: 'div',
      options: {
        left: 10, top: 10, width: 120, height: 0,
        dataSource: '{departments}',
        children: [{
          id: 'd2', type: 'div',
          options: {
            left: 0, top: 0, width: 120, height: 0,
            dataSource: '{departments.orders}',
            children: [{
              id: 'd3', type: 'div',
              options: {
                left: 0, top: 0, width: 120, height: 0,
                dataSource: '{departments.orders.items}',
                children: [leaf('t', '{departments.id}|{departments.orders.no}|{departments.orders.items.sku}|{sku}')],
              },
            }],
          },
        }],
      },
    }]
    const data = {
      departments: [{ id: 'D1', name: '研发', orders: [{ no: 'O1', items: [{ sku: 'S1' }] }] }],
    }
    const bound = bindData(tpl(elements) as any, data)
    const html = generateHtml(bound, [], undefined, { isMeasurementPass: true })
    expect(html).toContain('D1|O1|S1|S1')
    expect(data.departments[0]!.orders[0]!.items[0]!.sku).toBe('S1')
  })

  it('复杂表达式 dataSource 仍展开当前项短字段', () => {
    const elements = [{
      id: 'd1', type: 'div',
      options: {
        left: 10, top: 10, width: 120, height: 0,
        dataSource: '{IF(true, goods, logs)}',
        children: [leaf('t', '{name}')],
      },
    }]
    const bound = bindData(tpl(elements) as any, {
      goods: [{ name: '甲' }], logs: [{ name: '乙' }],
    })
    const html = generateHtml(bound, [], undefined, { isMeasurementPass: true })
    expect(html).toContain('甲')
    expect(html).not.toContain('乙')
  })

  it('div 数据源未命中/非数组保持原诊断码', () => {
    const missing = bindData(tpl([{
      id: 'd1', type: 'div', options: { left: 0, top: 0, width: 50, height: 10, dataSource: '{missing}', children: [] },
    }]) as any, {})
    expect((missing.elements[0]!.options as any)._divDiagnostics).toContain('div.data-source-missing')
    const invalid = bindData(tpl([{
      id: 'd1', type: 'div', options: { left: 0, top: 0, width: 50, height: 10, dataSource: '{items}', children: [] },
    }]) as any, { items: 'not-array' })
    expect((invalid.elements[0]!.options as any)._divDiagnostics).toContain('div.data-source-invalid')
  })
})
