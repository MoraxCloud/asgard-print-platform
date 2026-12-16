// 表格转循环容器：取 data 行单元格生成循环项模板，数据源沿用表格配置。
import { describe, expect, it } from 'vitest'
import type { RuntimeElement, TableRow } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store.js'

function rows(): TableRow[] {
  return [
    { id: 'h', type: 'header', height: 8, cells: [{ id: 'h1' }, { id: 'h2' }] },
    { id: 'd', type: 'data', height: 8, cells: [{ id: 'd1', formatter: '订单号' }, { id: 'd2', formatter: '金额' }] },
  ]
}

describe('convertTableToLoop', () => {
  it('表格转换为循环容器', () => {
    const store = new DesignerStore()
    const tb = store.addElement('table', {
      left: 10, top: 10, width: 80, height: 20,
      tableRows: rows(), tableColWidths: [40, 40], dataSource: 'orders',
    })
    store.convertTableToLoop(tb.id)
    const els = store.templateData.elements as RuntimeElement[]
    expect(els.some(e => e.id === tb.id)).toBe(false)
    const loop = els.find(e => (e.printElementType.type as string) === 'loopContainer')!
    expect(loop).toBeDefined()
    const items = (loop.options as unknown as Record<string, unknown>).itemTemplate as RuntimeElement[]
    expect(items).toHaveLength(2)
    expect(items[0]!.printElementType.type).toBe('text')
    expect(items[0]!.options.formatter).toBe('订单号')
    expect(items[1]!.options.left).toBe(40)
    expect(loop.options.dataSource).toBe('orders')
    expect(store.selectedElement?.id).toBe(loop.id)
  })

  it('无 data 行时不做转换', () => {
    const store = new DesignerStore()
    const tb = store.addElement('table', {
      left: 10, top: 10, width: 80, height: 20,
      tableRows: [{ id: 'h', type: 'header', height: 8, cells: [{ id: 'h1' }] }],
      tableColWidths: [80],
    })
    store.convertTableToLoop(tb.id)
    expect((store.templateData.elements as RuntimeElement[]).some(e => e.id === tb.id)).toBe(true)
  })
})
