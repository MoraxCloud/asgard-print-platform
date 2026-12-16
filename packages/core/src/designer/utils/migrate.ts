// web/src/components/print/utils/migrate.ts
// 存量模板元素坐标 pt → mm 迁移（旧数据无 unit 标记，默认按 pt 处理）
import type { TemplateData, PrintElementData, WatermarkOptions } from '../types.js'
import { pixelsToMm } from '../../unit-system.js'
import { WATERMARK_DEFAULTS } from '../../render/watermark.js'
import { migrateCheckboxLegacyOptions } from '../../render/checkbox.js'
import { ptToMm } from './units.js'
import { isBlockedElementType } from './element-factory.js'

const PT_KEYS = ['left', 'top', 'width', 'height', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft'] as const

/** 元素类型可能落在 type 或 printElementType.type 两处（设计器模型与运行时模型同 JSON） */
function elementTypeOf(el: PrintElementData): string | undefined {
  return el.type ?? el.printElementType?.type
}

/**
 * 元素树递归：children / itemTemplate / 单元格 children 三层嵌套，先处理子树再交给 fn；
 * fn 返回 undefined 即删除该元素。不改动入参。
 */
function transformElements(
  els: PrintElementData[] | undefined,
  fn: (el: PrintElementData) => PrintElementData | undefined,
): PrintElementData[] {
  const out: PrintElementData[] = []
  for (const el of els ?? []) {
    const options = el.options as unknown as Record<string, unknown> | undefined
    let next = el
    if (options) {
      const nested: Record<string, unknown> = { ...options }
      if (Array.isArray(options.children)) nested.children = transformElements(options.children as PrintElementData[], fn)
      if (Array.isArray(options.itemTemplate)) nested.itemTemplate = transformElements(options.itemTemplate as PrintElementData[], fn)
      if (Array.isArray(options.tableRows)) {
        nested.tableRows = (options.tableRows as Array<Record<string, unknown>>).map((row) => {
          if (!Array.isArray(row.cells)) return row
          return {
            ...row,
            cells: (row.cells as Array<Record<string, unknown>>).map((cell) => Array.isArray(cell.children)
              ? { ...cell, children: transformElements(cell.children as PrintElementData[], fn) }
              : cell),
          }
        })
      }
      next = { ...el, options: nested as unknown as PrintElementData['options'] }
    }
    const kept = fn(next)
    if (kept) out.push(kept)
  }
  return out
}

/** 多页 wrapper：pages 逐页处理，其余结构键原样保留；非 wrapper 返回 undefined */
function mapPages(data: TemplateData, fn: (page: TemplateData) => TemplateData): TemplateData | undefined {
  const pages = (data as unknown as { pages?: unknown }).pages
  if (!Array.isArray(pages)) return undefined
  return { ...data, pages: pages.map((page) => fn(page as TemplateData)) } as unknown as TemplateData
}

/** 剥离屏蔽元素：三区与嵌套容器各自过滤，返回新对象，不改动入参 */
export function stripBlockedElements(data: TemplateData): TemplateData {
  const pages = mapPages(data, stripBlockedElements)
  if (pages) return pages
  const keep = (el: PrintElementData): PrintElementData | undefined =>
    (isBlockedElementType(elementTypeOf(el)) ? undefined : el)
  return {
    ...data,
    elements: transformElements(data.elements, keep),
    header: data.header ? { ...data.header, elements: transformElements(data.header.elements, keep) } : data.header,
    footer: data.footer ? { ...data.footer, elements: transformElements(data.footer.elements, keep) } : data.footer,
  }
}

/** 装载前统计被屏蔽元素数量，供宿主弹提示（与 stripBlockedElements 同判据，覆盖嵌套与多页） */
export function countBlockedElements(data?: TemplateData | null): number {
  if (!data) return 0
  const pages = (data as unknown as { pages?: unknown }).pages
  if (Array.isArray(pages)) return pages.reduce<number>((n, page) => n + countBlockedElements(page as TemplateData), 0)
  const count = (els?: PrintElementData[]): number => {
    let n = 0
    transformElements(els, (el) => {
      if (isBlockedElementType(elementTypeOf(el))) n += 1
      return el
    })
    return n
  }
  return count(data.elements) + count(data.header?.elements) + count(data.footer?.elements)
}

function convertElement(el: PrintElementData): PrintElementData {
  const options = { ...el.options }
  for (const key of PT_KEYS) {
    const v = options[key]
    if (typeof v === 'number' && Number.isFinite(v)) {
      ;(options as Record<string, unknown>)[key] = round2(ptToMm(v))
    }
  }
  return { ...el, options }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * 水印瓦片 px → mm：只在 tileUnit 缺省（历史模板）时换算，并补写 mm 标记。
 * 换算结果与渲染侧同口径夹到下限，并丢弃非有限值，避免落盘值与实际出图不一致。
 */
function migrateWatermarkTile(wm: WatermarkOptions | undefined): WatermarkOptions | undefined {
  if (!wm || wm.tileUnit === 'mm') return wm
  const toMm = (v: number | undefined, minMm: number): number | undefined => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return undefined
    return round4(Math.max(minMm, pixelsToMm(v)))
  }
  const next: WatermarkOptions = { ...wm, tileUnit: 'mm' }
  next.tileWidth = toMm(wm.tileWidth, WATERMARK_DEFAULTS.minTileWidth)
  next.tileHeight = toMm(wm.tileHeight, WATERMARK_DEFAULTS.minTileHeight)
  if (next.tileWidth === undefined) delete next.tileWidth
  if (next.tileHeight === undefined) delete next.tileHeight
  return next
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

/** 复选框存量边框语义迁移（borderWidth → boxBorder*）：与 unit 标记无关，三区统一过一遍 */
function migrateCheckboxBorders(data: TemplateData): TemplateData {
  const map = (els: PrintElementData[]): PrintElementData[] =>
    transformElements(els, el => elementTypeOf(el) === 'checkboxLabel'
      ? { ...el, options: migrateCheckboxLegacyOptions(el.options) }
      : el)
  return {
    ...data,
    elements: data.elements ? map(data.elements) : data.elements,
    header: data.header ? { ...data.header, elements: map(data.header.elements) } : data.header,
    footer: data.footer ? { ...data.footer, elements: map(data.footer.elements) } : data.footer,
  }
}

export function normalizeTemplateUnits(data: TemplateData): TemplateData {
  // 多页 wrapper：逐页走同一套迁移（wrapper 只有 version/pages/plugins，水印等在各页内）
  const pages = mapPages(data, normalizeTemplateUnits)
  if (pages) return pages
  // 1.3.5 起首页叠加区已移除：残留该键的旧模板一律剥离，既不换算也不再进渲染
  const rest: Record<string, unknown> = { ...data }
  delete rest.firstPageOverlay
  // 水印瓦片 px → mm 与模板 unit 标记无关：任何仍缺 tileUnit 的模板都要迁移
  rest.watermark = migrateWatermarkTile(rest.watermark as WatermarkOptions | undefined)
  // 屏蔽元素类型（html）一律剥离：画布上能看见却永不出纸的元素，导入后不该继续留着骗人
  const stripped = stripBlockedElements(rest as unknown as TemplateData)
  // 复选框边框语义迁移同样与 unit 标记无关：mm 模板也要搬字段，否则面板把方框边框回显成元素边框
  const migrated = migrateCheckboxBorders(stripped)
  if (migrated.unit === 'mm') return migrated
  const src = migrated
  const convert = (els?: PrintElementData[]): PrintElementData[] => transformElements(els, convertElement)
  return {
    ...src,
    unit: 'mm',
    elements: convert(src.elements),
    header: src.header ? { ...src.header, elements: convert(src.header.elements) } : src.header,
    footer: src.footer ? { ...src.footer, elements: convert(src.footer.elements) } : src.footer,
  }
}
