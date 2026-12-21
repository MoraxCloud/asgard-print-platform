import { describe, expect, it } from 'vitest'

import {
  bindFlowList,
  buildFlowItemInstances,
  renderFlowChildContent,
  resolveFlowListSource,
  toRuntimeFields,
} from '../src/flow-binding.js'

const text = (formatter: string) => ({ id: 't', type: 'text', options: { formatter } })

describe('流式复合项数据绑定（§8.5）', () => {
  it('显式 dataSource 不存在时返回空列表，不扫顶层数组兜底', () => {
    const result = resolveFlowListSource({ data: { other: [1, 2] }, dataSource: 'missing', template: [] })
    expect(result.key).toBe('missing')
    expect(result.items).toEqual([])
  })

  it('显式 dataSource 存在时优先于顶层第一个数组', () => {
    const result = resolveFlowListSource({ data: { first: [1], orders: [2, 3] }, dataSource: 'orders', template: [] })
    expect(result.key).toBe('orders')
    expect(result.items).toEqual([2, 3])
  })

  it('未显式声明时用模板表达式里的唯一数组键', () => {
    const result = resolveFlowListSource({
      data: { first: [1], orders: [{ name: 'A' }] },
      template: [text('{orders.name}')],
    })
    expect(result.key).toBe('orders')
    expect(result.items).toEqual([{ name: 'A' }])
  })

  it('候选键多于一个时回退顶层第一个数组并记诊断', () => {
    const result = resolveFlowListSource({
      data: { first: [1], orders: [2], codes: [3] },
      template: [text('{orders.x}'), { id: 'b', type: 'barcode', options: { formatter: '{codes}' } }],
    })
    expect(result.key).toBe('first')
    expect(result.items).toEqual([1])
    expect(result.diagnostics).toContain('flow.source.ambiguous')
  })

  it('没有候选键时回退顶层第一个数组', () => {
    const result = resolveFlowListSource({ data: { first: [1], second: [2] }, template: [{ id: 'r', type: 'rect', options: {} }] })
    expect(result.key).toBe('first')
  })

  it('形状字段的表达式不参与列表源识别', () => {
    const result = resolveFlowListSource({
      data: { orders: [1], other: [2] },
      template: [{ id: 'r', type: 'rect', options: { left: '{other}' } }],
    })
    expect(result.key).toBe('orders')
  })

  it('逐项上下文为根数据 + 当前项 + 列表键，且模板被深拷贝', () => {
    const template = [text('{name}')]
    const items = [{ name: 'A' }, { name: 'B' }]
    const instances = buildFlowItemInstances({ template, items, data: { name: 'root', list: items }, key: 'list' })

    expect(instances[0].itemCtx).toMatchObject({ name: 'A', list: items[0] })
    expect(instances[1].itemCtx.name).toBe('B')
    expect(instances[0].children[0].options.formatter).toBe('A')
    expect(instances[0].children[0]).not.toBe(instances[1].children[0])
    expect(template[0].options.formatter).toBe('{name}')
  })

  it('子元素几何不求值，只绑定内容字段', () => {
    const instances = buildFlowItemInstances({
      template: [{ id: 't', type: 'text', options: { left: '{x}', top: 2, width: 10, height: 5, formatter: '{name}' } }],
      items: [{ name: 'A' }],
      data: { x: 99 },
    })
    const options = instances[0].children[0].options
    expect(options.left).toBe('{x}')
    expect(options.top).toBe(2)
    expect(options.formatter).toBe('A')
  })

  it('页码表达式绑定期保留，渲染趟用页码 + 项上下文重算', () => {
    const instances = buildFlowItemInstances({
      template: [text('{pageIndex}-{data.name}')],
      items: [{ name: 'A' }],
      data: {},
      key: 'list',
    })
    const raw = instances[0].children[0].options.rawFormatter
    expect(raw).toBe('{pageIndex}-{data.name}')
    expect(renderFlowChildContent(String(raw), { pageIndex: 2, totalPages: 5 }, instances[0].itemCtx)).toBe('2-A')
  })

  it('运行态字段分流：旧模式不写 _flowItem*，复合模式不写 _flowItems/_flowRows', () => {
    const legacyFixed = toRuntimeFields(bindFlowList({ data: {}, options: {}, dynamic: false }))
    expect(legacyFixed._flowItems).toEqual([])
    expect(legacyFixed).not.toHaveProperty('_flowRows')
    expect(legacyFixed).not.toHaveProperty('_flowItemInstances')
    expect(legacyFixed).not.toHaveProperty('_flowItemRows')

    const legacyDynamic = toRuntimeFields(bindFlowList({ data: {}, options: {}, dynamic: true }))
    expect(legacyDynamic._flowRows).toEqual([])
    expect(legacyDynamic).not.toHaveProperty('_flowItems')

    const composite = toRuntimeFields(bindFlowList({
      data: { list: [{ name: 'A' }, { name: 'B' }] },
      options: {
        flowItemTemplate: [text('{name}')],
        flowColumns: 4,
        flowGapX: 0,
        flowAutoSpan: true,
        flowMaxSpan: 4,
        flowItemWidth: 30,
      },
      dynamic: true,
      elementWidth: 40,
    }))
    expect(composite._flowItemInstances).toHaveLength(2)
    expect(composite._flowItemRows).toEqual([
      { items: [{ index: 0, span: 3 }] },
      { items: [{ index: 1, span: 3 }] },
    ])
    expect(composite).not.toHaveProperty('_flowItems')
    expect(composite).not.toHaveProperty('_flowRows')
  })

  it('固定模式不写 _flowItemRows，诊断只在非空时写入运行态', () => {
    const fixed = toRuntimeFields(bindFlowList({
      data: { a: [1] },
      options: { flowItemTemplate: [text('{a.x}')] },
      dynamic: false,
    }))
    expect(fixed._flowItemInstances).toEqual([{ index: 0, key: 'a', itemCtx: { a: 1 }, children: [{ id: 't', type: 'text', options: { formatter: '' } }] }])
    expect(fixed).not.toHaveProperty('_flowItemRows')
    expect(fixed).not.toHaveProperty('_flowItemDiagnostics')

    const dirty = bindFlowList({
      data: { a: [1], b: [2] },
      options: { formatter: 'old', flowItemTemplate: [text('{a.x}'), { id: 'b', type: 'barcode', options: { formatter: '{b}' } }] },
      dynamic: false,
    })
    expect(dirty.diagnostics).toContain('flow-item.template-overrides-formatter')
    expect(dirty.diagnostics).toContain('flow.source.ambiguous')
    expect(toRuntimeFields(dirty)._flowItemDiagnostics).toEqual(dirty.diagnostics)
  })

  it('空列表输出空实例数组', () => {
    const result = bindFlowList({ data: { list: [] }, options: { flowItemTemplate: [text('{name}')] }, dynamic: true })
    expect(result.instances).toEqual([])
    expect(result.diagnostics).toEqual([])
  })
})
