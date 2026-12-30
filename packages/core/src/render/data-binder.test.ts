import { describe, it, expect } from 'vitest'
import { bindData } from './data-binder.js'
import type { TemplateData } from './types.js'

function makeTemplate(tableOptions: Record<string, any>): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [{ id: 'tbl-1', type: 'table', options: { left: 0, top: 0, width: 150, ...tableOptions } }],
  } as TemplateData
}

const cell = (partial: Record<string, any> = {}) => ({ id: 'c', formatter: '', ...partial })

function dynamicRows() {
  return [
    { id: 'r1', type: 'header', height: 8, repeatOnPage: true, cells: [cell({ formatter: '品名' }), cell({ formatter: '数量' })] },
    { id: 'r2', type: 'data', height: 8, cells: [cell({ formatter: '{name}' }), cell({ formatter: '{qty}' })] },
    { id: 'r3', type: 'summary', height: 8, cells: [cell({ formatter: '合计：' }), cell({ formatter: '{SUM(qty)}' })] },
  ]
}

describe('bindTableData 动态模式', () => {
  it('data 行按列表展开 N 行，header/summary 各保留一行', () => {
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: dynamicRows(), fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A', qty: 2 }, { name: 'B', qty: 3 }] })
    const opts = bound.elements[0]!.options
    expect(opts._renderRows.map((r: any) => r.type)).toEqual(['header', 'data', 'data', 'summary'])
    expect(opts._renderRows[1].cells[0].content).toBe('A')
    expect(opts._renderRows[2].cells[1].content).toBe('3')
    expect(opts._repeatHeaderCount).toBe(1)
  })

  it('summary SUM 聚合', () => {
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: dynamicRows(), fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A', qty: 2 }, { name: 'B', qty: 3 }] })
    const summaryRow = bound.elements[0]!.options._renderRows[3]
    expect(summaryRow.cells[0].content).toBe('合计：')
    expect(summaryRow.cells[1].content).toBe('5')
  })

  it('summary MONEY(SUM(amount)) 格式化聚合', () => {
    const rows = dynamicRows()
    ;(rows[2]!.cells[1] as any).formatter = '{MONEY(SUM(qty))}'
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ qty: 2 }, { qty: 3 }] })
    expect(bound.elements[0]!.options._renderRows[3].cells[1].content).toBe('5.00')
  })

  it('data 行支持函数 {MONEY(qty)}', () => {
    const rows = dynamicRows()
    ;(rows[1]!.cells[1] as any).formatter = '{MONEY(qty)}'
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A', qty: 1299 }] })
    expect(bound.elements[0]!.options._renderRows[1].cells[1].content).toBe('1,299.00')
  })

  it('数据源缺失或非数组时 data 行展开 0 行', () => {
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: dynamicRows(), fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: 'not-array' })
    expect(bound.elements[0]!.options._renderRows.map((r: any) => r.type)).toEqual(['header', 'summary'])
  })

  it('显式 dataSource 非数组时不回落到顶层其他数组', () => {
    const rows = [
      { id: 'r1', type: 'header', height: 8, cells: [cell({ formatter: '名称' })] },
      { id: 'r2', type: 'data', height: 8, cells: [cell({ formatter: '{name}' })] },
    ]
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ dataSource: 'items' }] })
    const bound = bindData(t, { items: 'not-array', logs: [{ name: 'LOG-1' }] })
    expect(bound.elements[0]!.options._renderRows.map((r: any) => r.type)).toEqual(['header'])
    expect(JSON.stringify(bound.elements[0]!.options._renderRows)).not.toContain('LOG-1')
  })

  it('无 printData 时仍生成 _renderRows（data 行 0 行）', () => {
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: dynamicRows(), fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t)
    expect(bound.elements[0]!.options._renderRows).toBeDefined()
    expect(bound.elements[0]!.options._repeatHeaderCount).toBe(1)
  })

  it('merged 占位格 content 为空', () => {
    const rows = dynamicRows()
    ;(rows[0]!.cells[0] as any).colspan = 2
    ;(rows[0]!.cells[1] as any).merged = true
    const bound = bindData(makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] }), { items: [] })
    const header = bound.elements[0]!.options._renderRows[0]
    expect(header.cells[0].colspan).toBe(2)
    expect(header.cells[1].merged).toBe(true)
    expect(header.cells[1].content).toBe('')
  })
})

describe('bindTableData footer 表脚', () => {
  it('footer 行整块保留在 _renderRows，重复标志与整表聚合正确', () => {
    const rows = [
      { id: 'r1', type: 'header', height: 8, repeatOnPage: true, cells: [cell({ formatter: '品名' }), cell({ formatter: '数量' })] },
      { id: 'r2', type: 'data', height: 8, cells: [cell({ formatter: '{name}' }), cell({ formatter: '{qty}' })] },
      { id: 'r3', type: 'footer', height: 6, repeatOnPage: true, cells: [cell({ formatter: '合计' }), cell({ formatter: '{SUM(qty)}' })] },
      { id: 'r4', type: 'footer', height: 10, cells: [cell({ formatter: '制表人：{order.by}' }), cell({ formatter: '' })] },
    ]
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A', qty: 2 }, { name: 'B', qty: 3 }], order: { by: '张三' } })
    const opts = bound.elements[0]!.options

    expect(opts._renderRows.map((r: any) => r.type)).toEqual(['header', 'data', 'data', 'footer', 'footer'])
    expect(opts._footerRows).toHaveLength(2)
    expect(opts._repeatFooter).toBe(true)
    // 表脚按整表上下文求值：SUM 跨全部数据行，而非按页
    expect(opts._footerRows[0].cells[1].content).toBe('5')
    expect(opts._footerRows[1].cells[0].content).toBe('制表人：张三')
  })

  it('未开启 repeatOnPage 时 _repeatFooter 为 false', () => {
    const rows = [
      { id: 'r1', type: 'data', height: 8, cells: [cell({ formatter: '{name}' })] },
      { id: 'r2', type: 'footer', height: 6, cells: [cell({ formatter: '备注' })] },
    ]
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A' }] })
    expect(bound.elements[0]!.options._repeatFooter).toBe(false)
  })
})

describe('bindTableData 数据行按值合并', () => {
  it('mergeSameValue 只透传声明，绑定阶段不归并（归并按渲染区间计算）', () => {
    const rows = dynamicRows()
    ;(rows[1]!.cells[0] as any).mergeSameValue = true
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A', qty: 1 }, { name: 'A', qty: 2 }, { name: 'B', qty: 3 }] })
    const dataRows = bound.elements[0]!.options._renderRows.slice(1, 4)
    // 绑定阶段必须逐行原样：一旦在此归并，分页引擎会把整段当成 keep-together 组，长明细一次都不切页
    expect(dataRows.map((r: any) => r.cells[0].rowspan)).toEqual([1, 1, 1])
    expect(dataRows.map((r: any) => r.cells[0].merged)).toEqual([false, false, false])
    expect(dataRows.map((r: any) => r.cells[0].content)).toEqual(['A', 'A', 'B'])
    expect(dataRows.map((r: any) => r.cells[0].mergeSameValue)).toEqual([true, true, true])
    // 未开启的列不带声明
    expect(dataRows[0].cells[1].mergeSameValue).toBeUndefined()
  })

  it('dynamic 数据行忽略模板静态 rowspan/merged（存量错位修复）', () => {
    const rows = dynamicRows()
    ;(rows[1]!.cells[0] as any).rowspan = 2
    ;(rows[1]!.cells[1] as any).merged = true
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A', qty: 1 }, { name: 'B', qty: 2 }] })
    const dataRows = bound.elements[0]!.options._renderRows.slice(1, 3)
    for (const r of dataRows) {
      expect(r.cells[0].rowspan).toBe(1)
      expect(r.cells[0].content).not.toBe('')
      expect(r.cells[1].merged).toBe(false)
      expect(r.cells[1].content).not.toBe('')
    }
  })

  it('横向合并（colspan 主格 + 同行占位格）不被归一清掉：列数守恒', () => {
    // 数据行内单行横向合并是合法操作，占位格一旦被清成实格就会多输出一个空 td，整表错列
    const rows = dynamicRows()
    ;(rows[1]!.cells[0] as any).colspan = 2
    ;(rows[1]!.cells[1] as any).merged = true
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A', qty: 1 }] })
    const dataRow = bound.elements[0]!.options._renderRows[1] as any
    expect(dataRow.cells[0].colspan).toBe(2)
    expect(dataRow.cells[1].merged).toBe(true)
    expect(dataRow.cells[1].content).toBe('')
    const renderedCols = dataRow.cells
      .filter((c: any) => !c.merged)
      .reduce((s: number, c: any) => s + (c.colspan ?? 1), 0)
    expect(renderedCols).toBe(2)
  })

  it('含页码表达式的列保留原文（按页重算，渲染期不参与归并）', () => {
    const rows = dynamicRows()
    ;(rows[1]!.cells[0] as any).formatter = '{name} 第{pageIndex}页'
    ;(rows[1]!.cells[0] as any).mergeSameValue = true
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A', qty: 1 }, { name: 'A', qty: 2 }] })
    const dataRows = bound.elements[0]!.options._renderRows.slice(1, 3)
    expect(dataRows[0].cells[0].rawFormatter).toBe('{name} 第{pageIndex}页')
    expect(dataRows[1].cells[0].rawFormatter).toBe('{name} 第{pageIndex}页')
    // 声明照常透传：是否跳过由渲染期按 rawFormatter 判定
    expect(dataRows[0].cells[0].mergeSameValue).toBe(true)
  })

  it('mergeSameValueMode 仅在开启 mergeSameValue 且为 hideDuplicate 时透传', () => {
    const rows = dynamicRows()
    ;(rows[1]!.cells[0] as any).mergeSameValue = true
    ;(rows[1]!.cells[0] as any).mergeSameValueMode = 'hideDuplicate'
    ;(rows[1]!.cells[1] as any).mergeSameValue = false
    ;(rows[1]!.cells[1] as any).mergeSameValueMode = 'hideDuplicate'
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: '01组', qty: 1 }, { name: '01组', qty: 2 }] })
    const dataRows = bound.elements[0]!.options._renderRows.slice(1, 3)
    expect(dataRows.map((r: any) => r.cells[0].mergeSameValueMode)).toEqual(['hideDuplicate', 'hideDuplicate'])
    expect(dataRows[0].cells[1].mergeSameValueMode).toBeUndefined()
  })
})

describe('bindTableData 静态模式', () => {
  it('formatter 变量替换', () => {
    const t = makeTemplate({
      tableMode: 'static',
      tableRows: [{ id: 'r1', type: 'static', height: 8, cells: [cell({ formatter: '单号：{orderNo}' }), cell({ formatter: '固定' })] }],
    })
    const bound = bindData(t, { orderNo: 'SO-001' })
    const rows = bound.elements[0]!.options._renderRows
    expect(rows).toHaveLength(1)
    expect(rows[0].cells[0].content).toBe('单号：SO-001')
    expect(rows[0].cells[1].content).toBe('固定')
  })
})

describe('bindData 单元格码类配置透传', () => {
  it('二维码单元格的 qrQuietZone 与 qrCodeLevel 进入 _renderRows（漏一个字段属性台就失效）', () => {
    const t = makeTemplate({
      tableMode: 'static',
      tableRows: [{
        id: 'r1', type: 'static', height: 8,
        cells: [cell({ formatter: 'QR', cellType: 'qrcode', qrCodeLevel: 'H', qrQuietZone: 0 })],
      }],
    })
    const bound = bindData(t, {})
    const c = bound.elements[0]!.options._renderRows[0].cells[0]
    expect(c.cellType).toBe('qrcode')
    expect(c.qrCodeLevel).toBe('H')
    // 0 是合法档位，不能被 or/falsy 判断吃掉
    expect(c.qrQuietZone).toBe(0)
  })

  it('条形码单元格的 barQuietZone 进入 _renderRows（单元格字段是逐个白名单列举，漏一个属性台就静默失效）', () => {
    const t = makeTemplate({
      tableMode: 'static',
      tableRows: [{
        id: 'r1', type: 'static', height: 8,
        cells: [cell({ formatter: '12345678', cellType: 'barcode', barQuietZone: 0, barWidth: 6, barFontSize: 14 })],
      }],
    })
    const c = bindData(t, {}).elements[0]!.options._renderRows[0].cells[0]
    // 0 档就是「不留白边」，必须原样透传
    expect(c.barQuietZone).toBe(0)
    expect(c.barWidth).toBe(6)
    expect(c.barFontSize).toBe(14)
  })
})

describe('文本元素 formatter 求值', () => {
  it('文本元素 options.formatter 在绑定后求值', () => {
    const tpl = { paperSize: 'A4', orientation: 'portrait', margins: { top: 10, right: 10, bottom: 10, left: 10 }, header: { height: 10, elements: [] }, footer: { height: 10, elements: [] }, elements: [{ id: 'e1', type: 'text', options: { formatter: '公司：{company.name}' } }] } as any
    const bound = bindData(tpl, { company: { name: '乐檬' } })
    expect(bound.elements[0].options.formatter).toBe('公司：乐檬')
  })
})

describe('bindData 点分路径', () => {
  const mkTpl = (rows: any[]): TemplateData => ({
    paperSize: 'A4', orientation: 'portrait', margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 10, elements: [] }, footer: { height: 10, elements: [] },
    elements: [{
      id: 't1', type: 'table',
      options: { tableMode: 'dynamic', fields: [{ text: '商品', dataSource: 'goods' }],
        tableRows: [
          { id: 'h', type: 'header', height: 8, cells: [{ id: 'c1', formatter: '名称' }] },
          { id: 'd', type: 'data', height: 8, cells: [{ id: 'c2', formatter: '{name}' }] },
          { id: 's', type: 'summary', height: 8, cells: [{ id: 'c3', formatter: '{SUM(amount)} 合计' }] },
        ] },
    }] as any,
    elements_rows: rows,
  } as any)

  it('表格 data 行按字段取值,dataKey=goods', () => {
    const tpl = mkTpl([])
    const data = { goods: [{ name: '手机', amount: 100 }, { name: '壳', amount: 20 }] }
    const bound = bindData(tpl as any, data)
    const renderRows = (bound.elements[0] as any).options._renderRows
    const dataRows = renderRows.filter((r: any) => r.type === 'data')
    expect(dataRows.length).toBe(2)
    expect(dataRows[0].cells[0].content).toBe('手机')
  })
  it('summary sum 聚合', () => {
    const tpl = mkTpl([])
    const data = { goods: [{ name: 'a', amount: 100 }, { name: 'b', amount: 20 }] }
    const bound = bindData(tpl as any, data)
    const summaryRow = (bound.elements[0] as any).options._renderRows.find((r: any) => r.type === 'summary')
    expect(summaryRow.cells[0].content).toContain('120')
  })
  it('变量替换支持点分 {company.name}', () => {
    const tpl = { paperSize: 'A4', orientation: 'portrait', margins: { top: 10, right: 10, bottom: 10, left: 10 }, header: { height: 10, elements: [] }, footer: { height: 10, elements: [] }, elements: [{ id: 'e1', type: 'text', options: { formatter: '{company.name}' } }] } as any
    const bound = bindData(tpl, { company: { name: '乐檬' } })
    expect(bound.elements[0].options.formatter).toBe('乐檬')
  })
})

describe('printData 列表数据绑定', () => {
  it('data 行 formatter 带列表前缀 {goods.name} 时按当前行取值', () => {
    const tpl = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [{
        id: 't1', type: 'table',
        options: { left: 10, top: 10, width: 100, height: 30, tableMode: 'dynamic',
          tableColWidths: [50, 50], fields: [],
          tableRows: [
            { id: 'd', type: 'data', height: 8, cells: [{ formatter: '{goods.name}' }, { formatter: '{goods.qty}' }] },
          ] },
      }],
    }
    const printData = { goods: [
      { name: '碳钢螺丝 M8', qty: 500 },
      { name: '不锈钢螺母 M10', qty: 200 },
      { name: '弹簧垫圈', qty: 1000 },
    ] }
    const bound = bindData(tpl as any, printData)
    const rows = (bound.elements![0].options as any)._renderRows
    expect(rows).toHaveLength(3)
    expect(rows[0].cells[0].content).toBe('碳钢螺丝 M8')
    expect(rows[0].cells[1].content).toBe('500')
    expect(rows[2].cells[0].content).toBe('弹簧垫圈')
  })

  it('显式 dataSource 配置优先于顶层数组推导', () => {
    const tpl = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [{
        id: 't1', type: 'table',
        options: { left: 10, top: 10, width: 100, height: 30, tableMode: 'dynamic',
          tableColWidths: [50, 50], fields: [], dataSource: 'goods',
          tableRows: [
            { id: 'd', type: 'data', height: 8, cells: [{ formatter: '{name}' }] },
          ] },
      }],
    }
    const printData = { other: [{ name: 'X' }], goods: [{ name: 'A1' }] }
    const bound = bindData(tpl as any, printData)
    const rows = (bound.elements![0].options as any)._renderRows
    expect(rows).toHaveLength(1)
    expect(rows[0].cells[0].content).toBe('A1')
  })

  it('summary 聚合 SUM(goods.amount) 支持列表前缀', () => {
    const tpl = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [{
        id: 't1', type: 'table',
        options: { left: 10, top: 10, width: 100, height: 30, tableMode: 'dynamic',
          tableColWidths: [50, 50], fields: [], dataSource: 'goods',
          tableRows: [
            { id: 's', type: 'summary', height: 8, cells: [{ formatter: '合计:{SUM(goods.amount)}' }] },
          ] },
      }],
    }
    const printData = { goods: [{ amount: 425 }, { amount: 240 }, { amount: 150 }] }
    const bound = bindData(tpl as any, printData)
    const summaryRow = (bound.elements![0].options as any)._renderRows.find((r: any) => r.type === 'summary')
    expect(summaryRow.cells[0].content).toContain('815')
  })

  it('fields 为空时从 printData 顶层推导首个数组为数据源', () => {
    const tpl = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [{
        id: 't1', type: 'table',
        options: { left: 10, top: 10, width: 100, height: 30, tableMode: 'dynamic',
          tableColWidths: [50, 50], fields: [],
          tableRows: [
            { id: 'd', type: 'data', height: 8, cells: [{ formatter: '{name}' }, { formatter: '{qty}' }] },
          ] },
      }],
    }
    const printData = { goods: [{ name: 'A1', qty: 2 }] }
    const bound = bindData(tpl as any, printData)
    const rows = (bound.elements![0].options as any)._renderRows
    expect(rows).toHaveLength(1)
    expect(rows[0].cells[0].content).toBe('A1')
  })
})

describe('bindData 图片 src', () => {
  function makeImageTemplate(src: string): TemplateData {
    return {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [{ id: 'img-1', type: 'image', options: { left: 0, top: 0, width: 30, height: 30, src } }],
    } as TemplateData
  }

  it('{字段} 表达式求值为打印数据中的绝对 URL（动态传参）', () => {
    const t = makeImageTemplate('{photoUrl}')
    const bound = bindData(t, { photoUrl: 'https://x.com/sign.png' })
    expect(bound.elements[0]!.options.src).toBe('https://x.com/sign.png')
  })

  it('{字段} 缺失时整段回落为 exampleValue，不输出字面表达式', () => {
    const base = makeImageTemplate('{photoUrl}')
    const el = base.elements[0]!
    const t: TemplateData = {
      ...base,
      elements: [{ ...el, options: { ...el.options, exampleValue: '/images/placeholder.png' } }],
    }
    const bound = bindData(t, {}, 'http://localhost:10103')
    expect(bound.elements[0]!.options.src).toBe('http://localhost:10103/images/placeholder.png')
  })

  it('{字段} 缺失且无 exampleValue 时 src 为空，不拼出坏 URL', () => {
    const bound = bindData(makeImageTemplate('{photoUrl}'), {}, 'http://localhost:10103')
    expect(bound.elements[0]!.options.src).toBe('')
  })

  it('相对路径 src 拼接服务端 base URL', () => {
    const t = makeImageTemplate('/docfiles/20260824/1_logo.png')
    const bound = bindData(t, undefined, 'http://localhost:10103')
    expect(bound.elements[0]!.options.src).toBe('http://localhost:10103/docfiles/20260824/1_logo.png')
  })

  it('绝对 URL src 不拼接 base URL', () => {
    const t = makeImageTemplate('https://x.com/logo.png')
    const bound = bindData(t, undefined, 'http://localhost:10103')
    expect(bound.elements[0]!.options.src).toBe('https://x.com/logo.png')
  })

  it('未传 baseUrl 时相对路径保持原样（兼容旧调用）', () => {
    const t = makeImageTemplate('/docfiles/20260824/1_logo.png')
    const bound = bindData(t)
    expect(bound.elements[0]!.options.src).toBe('/docfiles/20260824/1_logo.png')
  })

  it('不含 / 前缀的站点相对路径同样拼接 baseUrl（Pages 子路径部署）', () => {
    const t = makeImageTemplate('images/goods-1.png')
    const bound = bindData(t, undefined, 'http://localhost:10103/sub/path/')
    expect(bound.elements[0]!.options.src).toBe('http://localhost:10103/sub/path/images/goods-1.png')
  })

  it('协议相对（//）、data:、blob: 等带协议的 URL 一律不拼接', () => {
    const base = 'http://localhost:10103/sub/'
    expect(bindData(makeImageTemplate('//cdn.example.com/a.png'), undefined, base).elements[0]!.options.src).toBe('//cdn.example.com/a.png')
    expect(bindData(makeImageTemplate('data:image/png;base64,AAA'), undefined, base).elements[0]!.options.src).toBe('data:image/png;base64,AAA')
    expect(bindData(makeImageTemplate('blob:http://x/1'), undefined, base).elements[0]!.options.src).toBe('blob:http://x/1')
  })

  it('模板声明字体的相对 url 拼接 baseUrl，绝对 url 原样保留', () => {
    const t = {
      ...makeImageTemplate('/docfiles/a.png'),
      fonts: [
        {
          family: 'Noto Sans SC',
          files: [
            { url: '/fonts/noto-400.woff2', weight: 400 },
            { url: 'https://cdn.example.com/x.woff2' },
          ],
        },
      ],
    }
    const bound = bindData(t, undefined, 'http://host.docker.internal:9303/')
    expect(bound.fonts![0]!.files[0]!.url).toBe('http://host.docker.internal:9303/fonts/noto-400.woff2')
    expect(bound.fonts![0]!.files[1]!.url).toBe('https://cdn.example.com/x.woff2')
  })

  it('未传 baseUrl 时字体 url 保持原样（浏览器同源场景）', () => {
    const t = {
      ...makeImageTemplate('/docfiles/a.png'),
      fonts: [{ family: 'Noto Sans SC', files: [{ url: '/fonts/noto-400.woff2' }] }],
    }
    const bound = bindData(t)
    expect(bound.fonts![0]!.files[0]!.url).toBe('/fonts/noto-400.woff2')
  })

  it('fontBaseUrl 与图片 baseUrl 解耦：图片按图片基址、字体按字体基址', () => {
    const t = {
      ...makeImageTemplate('/docfiles/a.png'),
      fonts: [{ family: 'Noto Sans SC', files: [{ url: '/fonts/noto-400.woff2' }] }],
    }
    const bound = bindData(t, undefined, 'http://oss.example.com', 'https://cdn.example.com/fonts-base')
    expect(bound.elements[0]!.options.src).toBe('http://oss.example.com/docfiles/a.png')
    expect(bound.fonts![0]!.files[0]!.url).toBe('https://cdn.example.com/fonts-base/fonts/noto-400.woff2')
  })

  it('fontBaseUrl 传空串时不拼接（浏览器按文档 origin 解析）', () => {
    const t = {
      ...makeImageTemplate('/docfiles/a.png'),
      fonts: [{ family: 'Noto Sans SC', files: [{ url: '/fonts/noto-400.woff2' }] }],
    }
    const bound = bindData(t, undefined, 'http://oss.example.com', '')
    expect(bound.elements[0]!.options.src).toBe('http://oss.example.com/docfiles/a.png')
    expect(bound.fonts![0]!.files[0]!.url).toBe('/fonts/noto-400.woff2')
  })

  it('协议相对字体 url（//）不拼接基址', () => {
    const t = {
      ...makeImageTemplate('/docfiles/a.png'),
      fonts: [{ family: 'Noto Sans SC', files: [{ url: '//cdn.example.com/x.woff2' }] }],
    }
    const bound = bindData(t, undefined, 'http://oss.example.com')
    expect(bound.fonts![0]!.files[0]!.url).toBe('//cdn.example.com/x.woff2')
  })
})

describe('bindTableData 小计行 subtotal', () => {
  function subtotalRows() {
    return [
      { id: 'r1', type: 'header', height: 8, repeatOnPage: true, cells: [cell({ formatter: '品名' }), cell({ formatter: '数量' })] },
      { id: 'r2', type: 'data', height: 8, cells: [cell({ formatter: '{name}' }), cell({ formatter: '{qty}' })] },
      { id: 'r3', type: 'subtotal', height: 8, cells: [cell({ formatter: '本页小计：' }), cell({ formatter: '{SUM(qty)}' })] },
      { id: 'r4', type: 'summary', height: 8, cells: [cell({ formatter: '合计：' }), cell({ formatter: '{SUM(qty)}' })] },
    ]
  }

  it('subtotal 生成占位行（整表聚合）并保留 rawFormatter', () => {
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: subtotalRows(), fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A', qty: 2 }, { name: 'B', qty: 3 }] })
    const opts = bound.elements[0]!.options
    // 占位行保留在 _renderRows 末尾供测量高度；顺序 header/data/data/subtotal/summary
    expect(opts._renderRows.map((r: any) => r.type)).toEqual(['header', 'data', 'data', 'subtotal', 'summary'])
    const sub = opts._renderRows[3]
    expect(sub.cells[0].content).toBe('本页小计：')
    expect(sub.cells[1].content).toBe('5') // 占位 = 整表聚合
    expect(sub.cells[1].rawFormatter).toBe('{SUM(qty)}')
  })

  it('每页上下文 _dataRowCtx 与 data 展开行一一对应，dataStartIdx 指向 header 之后', () => {
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: subtotalRows(), fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A', qty: 2 }, { name: 'B', qty: 3 }] })
    const opts = bound.elements[0]!.options
    expect(opts._dataRowCtx).toHaveLength(2)
    expect(opts._dataRowCtx[0]).toMatchObject({ name: 'A', qty: 2 })
    expect(opts._dataStartIdx).toBe(1)
    expect(opts._subtotalTemplates).toHaveLength(1)
    expect(opts._subtotalTemplates[0].cells[1].rawFormatter).toBe('{SUM(qty)}')
    expect(opts._summaryRows).toHaveLength(1)
    expect(opts._summaryRows[0].cells[1].content).toBe('5')
  })
})

describe('多级表头重复行数解析', () => {
  /** 两级表头：行0「基本信息」跨 2 列 + 「金额」跨 2 行；行1「姓名」「年龄」 */
  function twoLevelHeader(repeatFlags: boolean[]) {
    return [
      { id: 'h0', type: 'header', height: 8, repeatOnPage: repeatFlags[0], cells: [
        cell({ formatter: '基本信息', colspan: 2 }), cell({ formatter: '', merged: true }), cell({ formatter: '金额', rowspan: 2 }),
      ] },
      { id: 'h1', type: 'header', height: 8, repeatOnPage: repeatFlags[1], cells: [
        cell({ formatter: '姓名' }), cell({ formatter: '年龄' }), cell({ formatter: '', merged: true }),
      ] },
      { id: 'd0', type: 'data', height: 8, cells: [
        cell({ formatter: '{name}' }), cell({ formatter: '{age}' }), cell({ formatter: '{amt}' }),
      ] },
    ]
  }

  function repeatCountOf(rows: any[]): number {
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    return bindData(t, { items: [] }).elements[0]!.options._repeatHeaderCount
  }

  it('单行表头：行为与既有一致', () => {
    expect(repeatCountOf(dynamicRows())).toBe(1)
  })

  it('只勾首行 → 整个表头区重复（多级表头不再被切在半截上）', () => {
    expect(repeatCountOf(twoLevelHeader([true, false]))).toBe(2)
  })

  it('只勾第二行 → 整个表头区重复', () => {
    expect(repeatCountOf(twoLevelHeader([false, true]))).toBe(2)
  })

  it('两行都不勾 → 不重复', () => {
    expect(repeatCountOf(twoLevelHeader([false, false]))).toBe(0)
  })

  it('非 header 开头 → 表头区为空，不重复', () => {
    const rows = twoLevelHeader([true, true])
    rows.unshift({ id: 'x', type: 'data', height: 8, repeatOnPage: true, cells: [cell({ formatter: '{name}' }), cell(), cell()] })
    expect(repeatCountOf(rows)).toBe(0)
  })

  it('脏数据：表头主格 rowspan 跨到数据行 → 收缩到最近的完整边界', () => {
    const rows = twoLevelHeader([true, true])
    ;(rows[0]!.cells[2] as any).rowspan = 5 // 跨出表头区（3 行中的 2 行）
    ;(rows[1]!.cells[2] as any).rowspan = 5
    expect(repeatCountOf(rows)).toBe(1)
  })

  function headerRangeOf(rows: any[]) {
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    const opts = bindData(t, { items: [] }).elements[0]!.options
    return { start: opts._repeatHeaderStart, count: opts._repeatHeaderCount }
  }

  function fourHeaders(flags: boolean[]) {
    const headers = flags.map((flag, i) => ({
      id: `h${i}`, type: 'header', height: 8, repeatOnPage: flag,
      cells: [cell({ formatter: `H${i + 1}` })],
    }))
    return [
      ...headers,
      { id: 'd0', type: 'data', height: 8, cells: [cell({ formatter: '{name}' })] },
    ]
  }

  it('仅末行开启 → 写入 start=3、count=1', () => {
    expect(headerRangeOf(fourHeaders([false, false, false, true]))).toEqual({ start: 3, count: 1 })
  })

  it('末尾两行开启 → 写入 start=2、count=2', () => {
    expect(headerRangeOf(fourHeaders([false, false, true, true]))).toEqual({ start: 2, count: 2 })
  })

  it('全部开启 / 旧零散标记 → 写入 start=0 的整块重复', () => {
    expect(headerRangeOf(fourHeaders([true, true, true, true]))).toEqual({ start: 0, count: 4 })
    expect(headerRangeOf(fourHeaders([true, false, false, false]))).toEqual({ start: 0, count: 4 })
    expect(headerRangeOf(fourHeaders([false, true, false, false]))).toEqual({ start: 0, count: 4 })
  })

  it('运行时区间字段只写入绑定结果，不污染原始模板', () => {
    const rows = fourHeaders([false, false, false, true])
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ text: 'items', dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A' }] })
    expect((t.elements[0]!.options as any)._repeatHeaderStart).toBeUndefined()
    expect((t.elements[0]!.options as any)._repeatHeaderCount).toBeUndefined()
    expect(bound.elements[0]!.options._repeatHeaderStart).toBe(3)
    expect(bound.elements[0]!.options._repeatHeaderCount).toBe(1)
  })
})

describe('条形码单元格 barHeight 透传', () => {
  it('barHeight 进入 _renderRows：漏进白名单就只在设计器生效、出纸静默按缺省', () => {
    const t = makeTemplate({
      tableMode: 'static',
      tableRows: [{
        id: 'r1', type: 'static', height: 8,
        cells: [cell({ formatter: '12345678', cellType: 'barcode', barHeight: 20 })],
      }],
    })
    const c = bindData(t, {}).elements[0]!.options._renderRows[0].cells[0]
    expect(c.barHeight).toBe(20)
  })
})

function textTemplate(options: Record<string, any>): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [{ id: 'txt-1', type: 'text', options: { left: 0, top: 0, width: 100, ...options } }],
  } as TemplateData
}

describe('元素示例值兜底（#IKVLXT）', () => {
  it('空数据 + 自定义 exampleValue → formatter 整段回落为示例值', () => {
    const t = textTemplate({ formatter: '物料名称：{ItemName}', exampleValue: '示例：物料名称' })
    expect(bindData(t, {}).elements[0]!.options.formatter).toBe('示例：物料名称')
  })

  it('空数据 + 无 exampleValue → 按元素类型取默认示例值', () => {
    const t = textTemplate({ formatter: '物料名称：{ItemName}' })
    expect(bindData(t, {}).elements[0]!.options.formatter).toBe('示例文本')
  })

  it('真实数据优先：字段有值时正常求值，不回落', () => {
    const t = textTemplate({ formatter: '物料名称：{ItemName}', exampleValue: '示例：物料名称' })
    expect(bindData(t, { ItemName: '碳钢螺丝' }).elements[0]!.options.formatter)
      .toBe('物料名称：碳钢螺丝')
  })

  it('未提供 printData（undefined）同样回落', () => {
    const t = textTemplate({ formatter: '{ItemName}', exampleValue: '示例值' })
    expect(bindData(t, undefined).elements[0]!.options.formatter).toBe('示例值')
  })

  it('纯字面文本元素不受影响', () => {
    const t = textTemplate({ formatter: '物料名称：', exampleValue: '示例文本' })
    expect(bindData(t, {}).elements[0]!.options.formatter).toBe('物料名称：')
  })
})

describe('表格单元格字段缺失回落', () => {
  it('静态单元格缺字段时渲染空串，不泄漏 {expr} 原文', () => {
    const rows = [{ id: 'r1', type: 'static', height: 8, cells: [cell({ formatter: '{missing}' })] }]
    const bound = bindData(makeTemplate({ tableMode: 'static', tableRows: rows }), {})
    expect(bound.elements[0]!.options._renderRows[0].cells[0].content).toBe('')
  })

  it('动态数据行缺字段时同样渲染空串', () => {
    const rows = [
      { id: 'r1', type: 'header', height: 8, cells: [cell({ formatter: '名称' })] },
      { id: 'r2', type: 'data', height: 8, cells: [cell({ formatter: '{missing}' })] },
    ]
    const t = makeTemplate({ tableMode: 'dynamic', tableRows: rows, fields: [{ dataSource: 'items' }] })
    const bound = bindData(t, { items: [{ name: 'A' }] })
    expect(bound.elements[0]!.options._renderRows[1].cells[0].content).toBe('')
  })
})
