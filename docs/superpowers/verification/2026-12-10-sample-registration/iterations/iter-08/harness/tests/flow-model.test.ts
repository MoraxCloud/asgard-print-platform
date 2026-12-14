import { describe, expect, it } from 'vitest'

import {
  FLOW_ITEM_CHILD_TYPES,
  addFlowItemChild,
  buildFlowItemStyle,
  enterItemEditing,
  normalizeFlowOptions,
  resolveFlowItemContentBox,
  resolveFlowItemWidth,
  resolveLegacyFormatter,
  validateFlowItemTemplate,
} from '../src/flow-composite.js'

const child = { id: 't1', type: 'text', options: { left: 1, top: 1, width: 10, height: 5 } }

describe('流式复合项数据模型（§8.3）', () => {
  it('缺省值：row、4 列、gapX 4、gapY 0、不跨列、项高 8', () => {
    expect(normalizeFlowOptions({})).toEqual({
      direction: 'row',
      columns: 4,
      gapX: 4,
      gapY: 0,
      autoSpan: false,
      maxSpan: 2,
      itemHeight: 8,
      backgroundColor: 'transparent',
      borderWidthPt: 0,
      borderColor: '#333',
      borderRadiusMm: 0,
    })
  })

  it('列数与间距沿用现有钳制口径', () => {
    expect(normalizeFlowOptions({ flowColumns: 99 }).columns).toBe(12)
    expect(normalizeFlowOptions({ flowColumns: 0 }).columns).toBe(1)
    expect(normalizeFlowOptions({ flowGapX: -5 }).gapX).toBe(0)
    expect(normalizeFlowOptions({ flowGapX: 99 }).gapX).toBe(50)
    expect(normalizeFlowOptions({ flowGapY: -2 }).gapY).toBe(0)
    expect(normalizeFlowOptions({ flowRowHeight: 1 }).itemHeight).toBe(3)
  })

  it('column 方向列数固定 1、横向间距 0', () => {
    const normalized = normalizeFlowOptions({ flowDirection: 'column', flowColumns: 6, flowGapX: 9 })
    expect(normalized.direction).toBe('column')
    expect(normalized.columns).toBe(1)
    expect(normalized.gapX).toBe(0)
  })

  it('项高优先 flowItemHeight，再 flowRowHeight，最后 8', () => {
    expect(normalizeFlowOptions({ flowItemHeight: 12, flowRowHeight: 10 }).itemHeight).toBe(12)
    expect(normalizeFlowOptions({ flowRowHeight: 10 }).itemHeight).toBe(10)
    expect(normalizeFlowOptions({}).itemHeight).toBe(8)
  })

  it('flowItemWidth 缺省等于单列宽', () => {
    expect(resolveFlowItemWidth({}, 12.5)).toBe(12.5)
    expect(resolveFlowItemWidth({ flowItemWidth: 30 }, 12.5)).toBe(30)
  })

  it('项框样式默认透明、0pt、#333、0mm，并 border-box + 裁切', () => {
    const style = buildFlowItemStyle({})
    expect(style).toContain('box-sizing:border-box')
    expect(style).toContain('overflow:hidden')
    expect(style).toContain('background-color:transparent')
    expect(style).toContain('border:0pt solid #333')
    expect(style).toContain('border-radius:0mm')
  })

  it('项框样式支持自定义边框、圆角与背景', () => {
    const style = buildFlowItemStyle({ backgroundColor: '#f00', borderWidthPt: 0.75, borderColor: '#123456', borderRadiusMm: 2 })
    expect(style).toContain('background-color:#f00')
    expect(style).toContain('border:0.75pt solid #123456')
    expect(style).toContain('border-radius:2mm')
  })

  it('内容盒从边框盒四边扣除边框宽度并钳 0', () => {
    const box = resolveFlowItemContentBox({ width: 20, height: 10, borderWidthPt: 0.75 })
    const border = (0.75 * 25.4) / 72
    expect(box.x).toBeCloseTo(border, 10)
    expect(box.y).toBeCloseTo(border, 10)
    expect(box.width).toBeCloseTo(20 - 2 * border, 10)
    expect(box.height).toBeCloseTo(10 - 2 * border, 10)

    const empty = resolveFlowItemContentBox({ width: 1, height: 1, borderWidthPt: 10 })
    expect(empty.width).toBe(0)
    expect(empty.height).toBe(0)
  })

  it('项模板白名单 8 类全部放行', () => {
    for (const type of FLOW_ITEM_CHILD_TYPES) {
      const width = type === 'vline' ? undefined : 5
      const height = type === 'hline' ? undefined : 5
      const diagnostics = validateFlowItemTemplate([{ id: type, type, options: { left: 0, top: 0, width, height } }])
      expect(diagnostics, type).toEqual([])
    }
  })

  it('flowList/table/html/longText 被契约层拒绝', () => {
    for (const type of ['flowList', 'table', 'html', 'longText']) {
      const diagnostics = validateFlowItemTemplate([{ id: type, type, options: { left: 0, top: 0, width: 5, height: 5 } }])
      expect(diagnostics.map(d => d.code), type).toContain('flow-item.type-not-allowed')
    }
  })

  it('几何键按子类型必填，空模板合法', () => {
    expect(validateFlowItemTemplate([])).toEqual([])
    expect(validateFlowItemTemplate([{ id: 't', type: 'text', options: { left: 0, top: 0, width: 5 } }]).map(d => d.code)).toContain('flow-item.geometry-required')
    expect(validateFlowItemTemplate([{ id: 'h', type: 'hline', options: { left: 0, top: 0, width: 5 } }])).toEqual([])
    expect(validateFlowItemTemplate([{ id: 'h', type: 'hline', options: { left: 0, top: 0 } }]).map(d => d.code)).toContain('flow-item.geometry-required')
    expect(validateFlowItemTemplate([{ id: 'v', type: 'vline', options: { left: 0, top: 0, height: 5 } }])).toEqual([])
  })

  it('模板存在即复合模式，formatter 不再参与渲染', () => {
    expect(resolveLegacyFormatter({ formatter: '{name}' })).toBe('{name}')
    expect(resolveLegacyFormatter({ formatter: '{name}', flowItemTemplate: [] })).toBeUndefined()
  })

  it('进入编辑态不主动写入空模板，首次加子元素才创建', () => {
    const untouched = enterItemEditing({ flowColumns: 2 })
    expect('flowItemTemplate' in untouched).toBe(false)

    const created = addFlowItemChild(untouched, child)
    expect(created.flowItemTemplate).toEqual([child])

    const preserving = enterItemEditing({ flowItemTemplate: [] })
    expect(preserving.flowItemTemplate).toEqual([])
  })
})
