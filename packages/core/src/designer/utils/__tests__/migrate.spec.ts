// web/src/components/print/__tests__/migrate.spec.ts
import { describe, it, expect } from 'vitest'
import { normalizeTemplateUnits, stripBlockedElements, countBlockedElements } from '../migrate.js'
import type { TemplateData } from '../../types.js'
import { MM_PER_PT } from '../../../unit-system.js'
import { WATERMARK_DEFAULTS, resolveWatermarkLayout } from '../../../render/watermark.js'

const PT_TO_MM = MM_PER_PT

describe('normalizeTemplateUnits', () => {
  it('unit 为 mm 时不做换算', () => {
    const tpl = {
      unit: 'mm',
      elements: [{ id: '1', options: { left: 10, top: 20, width: 42, height: 8 } }],
    } as unknown as TemplateData
    const out = normalizeTemplateUnits(tpl)
    expect(out.elements![0]?.options.left).toBe(10)
    expect(out.elements![0]?.options.width).toBe(42)
  })

  it('旧 pt 数据换算为 mm（content 区）', () => {
    const tpl = {
      elements: [{ id: '1', options: { left: 120, top: 80, width: 425, height: 68 } }],
    } as unknown as TemplateData
    const out = normalizeTemplateUnits(tpl)
    const el = out.elements![0]?.options
    expect(Math.abs(el!.left - 120 * PT_TO_MM)).toBeLessThan(0.01)
    expect(Math.abs(el!.width - 425 * PT_TO_MM)).toBeLessThan(0.01)
  })

  it('页眉/页脚元素同样换算，并剥离已废弃的首页叠加字段', () => {
    const tpl = {
      header: { height: 10, elements: [{ id: 'h', options: { left: 20, top: 5, width: 100, height: 10 } }] },
      footer: { height: 10, elements: [{ id: 'f', options: { left: 20, top: 5, width: 100, height: 10 } }] },
      firstPageOverlay: { height: 0, elements: [{ id: 'o', options: { left: 20, top: 5, width: 100, height: 10 } }] },
    } as unknown as TemplateData
    const out = normalizeTemplateUnits(tpl)
    expect(out.header!.elements[0]?.options.left).toBeCloseTo(20 * PT_TO_MM, 1)
    expect(out.footer!.elements[0]?.options.top).toBeCloseTo(5 * PT_TO_MM, 1)
    expect('firstPageOverlay' in out).toBe(false)
  })

  it('unit 已是 mm 时同样剥离首页叠加字段（旧模板导入不留废弃键）', () => {
    const tpl = {
      unit: 'mm',
      firstPageOverlay: { height: 10, elements: [] },
      elements: [{ id: '1', options: { left: 10, top: 20, width: 42, height: 8 } }],
    } as unknown as TemplateData
    const out = normalizeTemplateUnits(tpl)
    expect('firstPageOverlay' in out).toBe(false)
    expect(out.elements![0]?.options.left).toBe(10)
  })
})

// 屏蔽类型（html）：出纸永远是空盒子，导入时一律剥离，且要在三个区都剥干净
describe('stripBlockedElements', () => {
  const mixed = () => ({
    unit: 'mm',
    elements: [
      { id: 'a', type: 'text', options: { left: 10 }, printElementType: { type: 'text', title: '文本' } },
      { id: 'b', type: 'html', options: { left: 20 }, printElementType: { type: 'html', title: 'HTML' } },
    ],
    header: { height: 10, elements: [{ id: 'h', type: 'html', options: {}, printElementType: { type: 'html' } }] },
    footer: { height: 10, elements: [{ id: 'f', type: 'html', options: {}, printElementType: { type: 'html' } }] },
  } as unknown as TemplateData)

  it('三区里的 html 元素全部被剥离，其余元素原样保留', () => {
    const out = stripBlockedElements(mixed())
    expect(out.elements).toHaveLength(1)
    expect(out.elements![0]!.id).toBe('a')
    expect(out.header!.elements).toHaveLength(0)
    expect(out.footer!.elements).toHaveLength(0)
  })

  it('反面对照：无屏蔽元素时逐字节不变（证明上一条的剥离不是整体丢弃）', () => {
    const clean = {
      unit: 'mm',
      elements: [{ id: 'a', type: 'text', options: { left: 10 }, printElementType: { type: 'text' } }],
    } as unknown as TemplateData
    expect(stripBlockedElements(clean)).toEqual(clean)
  })

  it('只有 printElementType.type 的运行时元素同样被识别', () => {
    const out = stripBlockedElements({
      unit: 'mm',
      elements: [{ id: 'x', options: {}, printElementType: { type: 'html' } }],
    } as unknown as TemplateData)
    expect(out.elements).toHaveLength(0)
  })

  it('normalizeTemplateUnits 已接剥离：旧模板导入不会带出 html 元素', () => {
    const out = normalizeTemplateUnits(mixed())
    expect(out.elements!.map(e => e.id)).toEqual(['a'])
  })

  it('countBlockedElements 供宿主在装载前计数提示（三区求和）', () => {
    expect(countBlockedElements(mixed())).toBe(3)
    expect(countBlockedElements({ unit: 'mm', elements: [] } as unknown as TemplateData)).toBe(0)
  })
})

// 嵌套容器：屏蔽/计数/单位换算必须下钻 children / itemTemplate / 单元格 children
describe('嵌套元素遍历（strip / count / 单位换算）', () => {
  const nested = () => ({
    unit: 'pt',
    elements: [
      { id: 'l1', type: 'layoutContainer', options: { left: 10, children: [
        { id: 't1', type: 'text', options: { left: 10 } },
        { id: 'h1', type: 'html', options: {} },
      ] } },
      { id: 'lp1', type: 'loopContainer', options: { itemTemplate: [
        { id: 'h2', type: 'html', options: {} },
        { id: 't2', type: 'text', options: { top: 5 } },
      ] } },
      { id: 'tb', type: 'table', options: { tableRows: [{ id: 'r', type: 'data', height: 5, cells: [
        { id: 'c1', formatter: '', children: [
          { id: 'h3', type: 'html', options: {} },
          { id: 't3', type: 'text', options: { width: 20 } },
        ] },
      ] }] } },
    ],
  } as unknown as TemplateData)

  it('strip 与 count 下钻三层嵌套且口径一致', () => {
    expect(countBlockedElements(nested())).toBe(3)
    const out = stripBlockedElements(nested())
    const dump = JSON.stringify(out)
    expect(dump).not.toContain('"html"')
    for (const id of ['t1', 't2', 't3']) expect(dump).toContain(`"${id}"`)
  })

  it('pt→mm 换算覆盖嵌套元素几何（只动 8 个几何键）', () => {
    const out = normalizeTemplateUnits(nested())
    const l1 = out.elements![0]!
    const t1 = (l1.options.children as Array<{ options: Record<string, number> }>)[0]!
    const lp = out.elements![1]!
    // 先剥离后换算：嵌套 html 已删除，索引按剥离后的数组取
    const t2 = (lp.options.itemTemplate as Array<{ options: Record<string, number> }>)[0]!
    const tb = out.elements![2]!
    const t3 = (tb.options.tableRows![0]!.cells[0]!.children as Array<{ options: Record<string, number> }>)[0]!
    expect(l1.options.left).toBe(3.53)
    expect(t1.options.left).toBe(3.53)
    expect(t2.options.top).toBe(1.76)
    expect(t3.options.width).toBe(7.06)
    expect(out.unit).toBe('mm')
  })

  it('多页 wrapper：逐页剥离/换算（wrapper 自身不丢 pages）', () => {
    const out = normalizeTemplateUnits({
      version: 1,
      pages: [
        { unit: 'pt', elements: [{ id: 'a', type: 'text', options: { left: 10 } }] },
        { unit: 'mm', elements: [{ id: 'b', type: 'html', options: {} }, { id: 'c', type: 'text', options: {} }] },
      ],
    } as unknown as TemplateData)
    const pages = (out as unknown as { pages: TemplateData[] }).pages
    expect(pages).toHaveLength(2)
    expect(pages[0]!.unit).toBe('mm')
    expect(pages[0]!.elements![0]!.options.left).toBe(3.53)
    expect(pages[1]!.elements!.map(e => e.id)).toEqual(['c'])
  })
})

describe('复选框存量边框语义迁移（装载路径）', () => {
  const legacy = () => ({
    unit: 'mm',
    elements: [
      { id: 'cb', type: 'checkboxLabel', options: { left: 10, top: 10, width: 20, height: 3.5, borderWidth: 1, borderStyle: 'dashed', borderColor: '#ff0000' } },
      { id: 'tx', type: 'text', options: { left: 10, top: 20, width: 20, height: 5, borderWidth: 1 } },
    ],
    header: { height: 10, elements: [{ id: 'hcb', type: 'checkboxLabel', options: { borderWidth: 0.75 } }] },
    footer: { height: 10, elements: [{ id: 'fcb', printElementType: { type: 'checkboxLabel' }, options: { borderColor: '#123456' } }] },
  } as unknown as TemplateData)

  it('三区 checkboxLabel 的旧边框键搬到 boxBorder*，文本元素不受影响', () => {
    const out = normalizeTemplateUnits(legacy())
    expect(out.elements![0]!.options).toMatchObject({ boxBorderWidth: 1, boxBorderStyle: 'dashed', boxBorderColor: '#ff0000' })
    expect(out.elements![0]!.options).not.toHaveProperty('borderWidth')
    expect(out.elements![1]!.options).toMatchObject({ borderWidth: 1 })
    expect(out.header!.elements[0]!.options).toMatchObject({ boxBorderWidth: 0.75 })
    expect(out.footer!.elements[0]!.options).toMatchObject({ boxBorderWidth: 0.75, boxBorderColor: '#123456' })
  })

  it('迁移幂等：二次装载不再改动', () => {
    const once = normalizeTemplateUnits(legacy())
    expect(normalizeTemplateUnits(once)).toEqual(once)
  })

  it('已写 boxBorderWidth 的新模板保留元素边框字段', () => {
    const tpl = {
      unit: 'mm',
      elements: [{ id: 'cb', type: 'checkboxLabel', options: { boxBorderWidth: 0.5, borderWidth: 2 } }],
    } as unknown as TemplateData
    const out = normalizeTemplateUnits(tpl)
    expect(out.elements![0]!.options).toMatchObject({ boxBorderWidth: 0.5, borderWidth: 2 })
  })
})

describe('元素外边距单位迁移', () => {
  it('旧 pt 模板换算四边距，mm 模板幂等', () => {
    const tpl = {
      elements: [{ id: 'e', options: {
        left: 72, top: 72, width: 72, height: 72,
        marginTop: 36, marginRight: -36, marginBottom: 72, marginLeft: 18,
      } }],
    } as unknown as TemplateData
    const out = normalizeTemplateUnits(tpl)
    expect(out.elements[0]!.options).toMatchObject({
      marginTop: 12.7, marginRight: -12.7, marginBottom: 25.4, marginLeft: 6.35,
    })
    expect(normalizeTemplateUnits(out)).toEqual(out)
  })
})

describe('水印瓦片单位迁移（px → mm）', () => {
  it('缺 tileUnit 的历史模板按 px 换算为 mm 并补写标记', () => {
    const tpl = {
      unit: 'mm',
      elements: [],
      watermark: { mode: 'fixed', content: '内部', tileWidth: 260, tileHeight: 180 },
    } as unknown as TemplateData
    const out = normalizeTemplateUnits(tpl)
    expect(out.watermark).toMatchObject({ tileUnit: 'mm', tileWidth: 68.7917, tileHeight: 47.625 })
  })

  it('已标 mm 的模板幂等，不重复换算', () => {
    const tpl = {
      unit: 'mm',
      elements: [],
      watermark: { mode: 'fixed', content: '内部', tileUnit: 'mm', tileWidth: 68.7917, tileHeight: 47.625 },
    } as unknown as TemplateData
    const out = normalizeTemplateUnits(tpl)
    expect(out.watermark).toMatchObject({ tileUnit: 'mm', tileWidth: 68.7917, tileHeight: 47.625 })
    expect(normalizeTemplateUnits(out)).toEqual(out)
  })

  it('未配置瓦片尺寸的水印只补标记，不改其它键', () => {
    const tpl = {
      unit: 'mm',
      elements: [],
      watermark: { mode: 'binding', binding: '${d.wm}', rotate: 15 },
    } as unknown as TemplateData
    const out = normalizeTemplateUnits(tpl)
    expect(out.watermark).toMatchObject({ tileUnit: 'mm', binding: '${d.wm}', rotate: 15 })
    expect(out.watermark!.tileWidth).toBeUndefined()
  })

  it('换算结果夹到下限，与渲染侧口径一致', () => {
    const tpl = {
      unit: 'mm',
      elements: [],
      watermark: { mode: 'fixed', content: '内部', tileWidth: 100, tileHeight: 80 },
    } as unknown as TemplateData
    const out = normalizeTemplateUnits(tpl)
    expect(out.watermark).toMatchObject({
      tileUnit: 'mm',
      tileWidth: WATERMARK_DEFAULTS.minTileWidth,
      tileHeight: WATERMARK_DEFAULTS.minTileHeight,
    })
    // 渲染侧对同一份模板给出的瓦片尺寸应与落盘值一致
    const layout = resolveWatermarkLayout(out.watermark, [], { width: 210, height: 297 })
    expect(layout!.tileWidthMm).toBe(WATERMARK_DEFAULTS.minTileWidth)
    expect(layout!.tileHeightMm).toBe(WATERMARK_DEFAULTS.minTileHeight)
  })

  it('负数与零不再原样落盘，统一夹到下限', () => {
    for (const tileWidth of [-260, 0]) {
      const tpl = {
        unit: 'mm',
        elements: [],
        watermark: { mode: 'fixed', content: '内部', tileWidth, tileHeight: tileWidth },
      } as unknown as TemplateData
      const out = normalizeTemplateUnits(tpl)
      expect(out.watermark!.tileWidth).toBe(WATERMARK_DEFAULTS.minTileWidth)
      expect(out.watermark!.tileHeight).toBe(WATERMARK_DEFAULTS.minTileHeight)
    }
  })

  it('非有限瓦片值被丢弃，回退到默认尺寸', () => {
    const tpl = {
      unit: 'mm',
      elements: [],
      watermark: { mode: 'fixed', content: '内部', tileWidth: Number.NaN, tileHeight: Number.POSITIVE_INFINITY },
    } as unknown as TemplateData
    const out = normalizeTemplateUnits(tpl)
    expect(out.watermark!.tileUnit).toBe('mm')
    expect(out.watermark!.tileWidth).toBeUndefined()
    expect(out.watermark!.tileHeight).toBeUndefined()
    expect(JSON.stringify(out.watermark)).not.toContain('null')
  })
})
