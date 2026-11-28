import {
  generateId, getElementCapabilityTypes, getElementPluginKinds, getElementPluginTypes,
  getZoneRects, isZoneAllowedType, syncTableElementSize,
} from '@worm-print-platform/core/designer'
import type {
  ElementOptions, ElementType, ElementZone, MultiPageTemplateData, PrintElementData, TemplateData,
} from '@worm-print-platform/core/designer'

export type TemplateChangeOperation =
  | { type: 'updateElement'; pageIndex?: number; id: string; changes: Partial<ElementOptions> }
  | {
      type: 'addElement'
      pageIndex?: number
      id?: string
      elementType: ElementType
      zone: ElementZone
      left: number
      top: number
      width: number
      height: number
      options?: Partial<ElementOptions>
    }
  | { type: 'deleteElement'; pageIndex?: number; id: string }
  | { type: 'moveElement'; pageIndex?: number; id: string; left: number; top: number; zone?: ElementZone }
  | { type: 'updatePage'; pageIndex?: number; changes: Partial<Omit<TemplateData, 'elements' | 'header' | 'footer'>> }

export interface TemplateChangeProposal {
  summary: string
  operations: TemplateChangeOperation[]
}

export interface TemplateChangeSummary {
  added: number
  updated: number
  moved: number
  deleted: number
  pages: number
  total: number
}

type TemplateInput = TemplateData | MultiPageTemplateData
type ElementZoneName = 'content' | 'header' | 'footer'

const OPERATION_TYPES = new Set(['updateElement', 'addElement', 'deleteElement', 'moveElement', 'updatePage'])
const ZONE_TYPES = new Set<ElementZoneName>(['content', 'header', 'footer'])
const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor'])
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/
const COLOR_VALUE = /^(?:#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla)\(\s*[-+0-9.%,\s]+\)|[a-z]{1,32})$/i
const CSS_TEXT_KEYS = new Set(['fontFamily', 'fontWeight', 'borderStyle', 'textDecoration', 'objectPosition'])
const COLOR_KEYS = new Set(['color', 'backgroundColor', 'borderColor', 'tableDefaultColor', 'pageBackground'])
const POSITIVE_OPTION_KEYS = new Set(['width', 'height', 'fontSize', 'lineHeight', 'borderWidth', 'fitScale'])
const NUMERIC_OPTION_KEYS = new Set([
  'left', 'top', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'fontSize', 'lineHeight', 'letterSpacing',
  'shrinkMinFontSize', 'borderWidth', 'contentPaddingLeft', 'contentPaddingTop', 'contentPaddingRight', 'contentPaddingBottom',
  'barWidth', 'barQuietZone', 'barHeight', 'printerDpi', 'qrQuietZone', 'fitScale', 'maxWidth', 'maxHeight', 'rotate',
  'zIndex', 'tableDefaultFontSize', 'tableDefaultPadding', 'longTextIndent', 'flowColumns', 'flowRowHeight', 'flowGapX',
  'flowMaxSpan', 'flowPaddingTop', 'flowPaddingRight', 'flowPaddingBottom', 'flowPaddingLeft',
])
const BASE_OPTION_KEYS = new Set([
  'left', 'top', 'width', 'height', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'title', 'testData',
  'exampleValue', 'fontSize', 'fontWeight', 'fontFamily', 'color', 'backgroundColor', 'textAlign', 'verticalAlign',
  'lineHeight', 'letterSpacing', 'textFit', 'shrinkMinFontSize', 'wordWrap', 'keepLineBreaks', 'repeatOnEveryPage',
  'fixed', 'locked', 'visible', 'borderWidth', 'borderStyle', 'borderColor', 'borders', 'contentPaddingLeft',
  'contentPaddingTop', 'contentPaddingRight', 'contentPaddingBottom', 'textDecoration', 'textType', 'barcodeType',
  'barWidth', 'barQuietZone', 'barHeight', 'barAutoWidth', 'showBarcodeText', 'printerDpi', 'qrCodeLevel', 'qrQuietZone',
  'src', 'fit', 'objectPosition', 'fitScale', 'maxWidth', 'maxHeight', 'hideTitle', 'draggable', 'axis', 'rotate',
  'zIndex', 'groupId', 'pagination', 'tablePagination', 'tableMode', 'tableRows', 'tableColWidths',
  'tableDefaultFontSize', 'tableDefaultFontFamily', 'tableDefaultColor', 'tableDefaultPadding', 'tableDefaultBorders',
  'dataSource', 'fields', 'formatter', 'styler', 'rowStyler', 'longTextIndent', 'flowColumns', 'flowRowHeight',
  'flowGapX', 'flowAutoSpan', 'flowMaxSpan', 'flowLayoutMode', 'flowPaddingTop', 'flowPaddingRight',
  'flowPaddingBottom', 'flowPaddingLeft',
])
const PAGE_KEYS = new Set([
  'name', 'paperSize', 'orientation', 'outputRotation', 'margins', 'unit', 'customWidth', 'customHeight', 'pageBackground',
])
const PAPER_SIZES = new Set([
  'A4', 'A3', 'A5', 'Letter', 'Legal', 'DOT_FULL', 'DOT_HALF', 'DOT_THIRD', 'LABEL_80X60', 'LABEL_60X40',
  'LABEL_40X30', 'THERMAL_57', 'THERMAL_80', 'THERMAL_110', 'CUSTOM', 'CONTINUOUS',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function validateColor(value: unknown) {
  const values = Array.isArray(value) ? value : [value]
  if (!values.length || values.some(item => typeof item !== 'string' || !COLOR_VALUE.test(item))) {
    throw new Error('颜色值不安全')
  }
}

function validateUrl(value: unknown) {
  if (typeof value !== 'string' || !/^(?:https?:\/\/|data:image\/(?:png|jpeg|gif|webp);base64,|blob:|\/|\.{1,2}\/)/i.test(value)) {
    throw new Error('图片 URL 或地址不安全')
  }
}

function assertSafeJson(value: unknown, depth = 0): void {
  if (depth > 20) throw new Error('JSON 嵌套过深')
  if (value === null || typeof value === 'boolean') return
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('JSON 包含非有限数字')
    return
  }
  if (typeof value === 'string') {
    if (value.length > 20000) throw new Error('JSON 字符串过长')
    if (/[<>\u0000]/.test(value)) throw new Error('JSON 包含不安全的 HTML 字符')
    return
  }
  if (Array.isArray(value)) {
    if (value.length > 1000) throw new Error('JSON 数组过长')
    value.forEach(item => assertSafeJson(item, depth + 1))
    return
  }
  if (!isRecord(value)) throw new Error('JSON 包含不支持的值')
  const keys = Object.keys(value)
  if (keys.length > 300) throw new Error('JSON 字段过多')
  for (const key of keys) {
    if (DANGEROUS_KEYS.has(key) || key.startsWith('on')) throw new Error(`JSON 包含禁止字段：${key}`)
    const item = value[key]
    if (COLOR_KEYS.has(key)) validateColor(item)
    if (key === 'src') validateUrl(item)
    assertSafeJson(item, depth + 1)
  }
}

function allowedOptionKeys(type: string): Set<string> {
  const keys = new Set(BASE_OPTION_KEYS)
  for (const { kind } of getElementPluginKinds()) {
    if (kind.type !== type) continue
    for (const key of Object.keys(kind.optionMeta ?? {})) keys.add(key)
  }
  return keys
}

function validateOptions(type: string, options: unknown): asserts options is Partial<ElementOptions> {
  assertSafeJson(options)
  if (!isRecord(options)) throw new Error('元素 options 必须是对象')
  const allowed = allowedOptionKeys(type)
  for (const key of Object.keys(options)) {
    if (!allowed.has(key)) throw new Error(`不支持的 options 字段：${key}`)
  }
  for (const key of NUMERIC_OPTION_KEYS) {
    if (key in options && !isFiniteNumber(options[key])) throw new Error(`options.${key} 必须是有限数字`)
  }
  for (const key of POSITIVE_OPTION_KEYS) {
    if (key in options && (!isFiniteNumber(options[key]) || (options[key] as number) <= 0)) {
      throw new Error(`options.${key} 必须大于 0`)
    }
  }
  for (const key of CSS_TEXT_KEYS) {
    if (key in options && (typeof options[key] !== 'string' || /[;{}]/.test(options[key] as string))) {
      throw new Error(`options.${key} 包含不安全的 CSS 字符`)
    }
  }
  if ('src' in options) validateUrl(options.src)
  if ('groupId' in options && (typeof options.groupId !== 'string' || !SAFE_ID.test(options.groupId))) {
    throw new Error('options.groupId 不安全')
  }
}

function validatePageChanges(changes: unknown): asserts changes is Partial<TemplateData> {
  assertSafeJson(changes)
  if (!isRecord(changes)) throw new Error('updatePage.changes 必须是对象')
  for (const key of Object.keys(changes)) {
    if (!PAGE_KEYS.has(key)) throw new Error(`updatePage 不允许修改 ${key}`)
  }
  if ('name' in changes && typeof changes.name !== 'string') throw new Error('页面名称必须是字符串')
  if ('paperSize' in changes && (typeof changes.paperSize !== 'string' || !PAPER_SIZES.has(changes.paperSize))) {
    throw new Error('纸张类型无效')
  }
  if ('orientation' in changes && !['portrait', 'landscape'].includes(String(changes.orientation))) {
    throw new Error('纸张方向无效')
  }
  if ('outputRotation' in changes && ![0, 90, 180, 270].includes(Number(changes.outputRotation))) {
    throw new Error('出纸旋转角度无效')
  }
  if ('unit' in changes && !['mm', 'pt'].includes(String(changes.unit))) throw new Error('模板单位无效')
  for (const key of ['customWidth', 'customHeight'] as const) {
    if (key in changes && (!isFiniteNumber(changes[key]) || (changes[key] as number) <= 0)) throw new Error(`${key} 必须大于 0`)
  }
  if ('pageBackground' in changes) validateColor(changes.pageBackground)
  if ('margins' in changes) {
    const margins = changes.margins
    if (!isRecord(margins)) throw new Error('margins 必须是对象')
    for (const key of ['top', 'right', 'bottom', 'left'] as const) {
      if (!isFiniteNumber(margins[key]) || (margins[key] as number) < 0) throw new Error('margins 必须是非负有限数字')
    }
  }
}

function requireElementType(type: unknown): asserts type is ElementType {
  if (typeof type !== 'string' || !type) throw new Error('缺少元素类型')
  if (type === 'html') throw new Error('AI 不允许创建或修改 html 元素')
  const known = new Set([...getElementCapabilityTypes(), ...getElementPluginTypes()])
  if (!known.has(type)) throw new Error(`未知元素类型：${type}`)
}

export function parseTemplateChangeProposal(value: unknown): TemplateChangeProposal {
  assertSafeJson(value)
  if (!isRecord(value)) throw new Error('修改方案必须是对象')
  if (typeof value.summary !== 'string' || !value.summary.trim()) throw new Error('修改方案缺少 summary')
  if (value.summary.length > 500) throw new Error('修改摘要过长')
  if (!Array.isArray(value.operations)) throw new Error('修改方案缺少 operations')
  if (value.operations.length > 50) throw new Error('单次最多提交 50 个操作')
  for (const operation of value.operations) {
    if (!isRecord(operation) || typeof operation.type !== 'string' || !OPERATION_TYPES.has(operation.type)) {
      throw new Error('包含不支持的操作')
    }
  }
  return {
    summary: value.summary.trim(),
    operations: value.operations as TemplateChangeOperation[],
  }
}

export function summarizeTemplateChanges(operations: readonly TemplateChangeOperation[]): TemplateChangeSummary {
  const summary: TemplateChangeSummary = { added: 0, updated: 0, moved: 0, deleted: 0, pages: 0, total: operations.length }
  for (const operation of operations) {
    if (operation.type === 'addElement') summary.added += 1
    else if (operation.type === 'updateElement') summary.updated += 1
    else if (operation.type === 'moveElement') summary.moved += 1
    else if (operation.type === 'deleteElement') summary.deleted += 1
    else if (operation.type === 'updatePage') summary.pages += 1
  }
  return summary
}

function pagesOf(template: TemplateInput): TemplateData[] {
  return Array.isArray((template as MultiPageTemplateData).pages)
    ? (template as MultiPageTemplateData).pages
    : [template as TemplateData]
}

function pageAt(template: TemplateInput, index = 0): TemplateData {
  const pages = pagesOf(template)
  if (!Number.isInteger(index) || index < 0 || index >= pages.length) throw new Error('pageIndex 超出范围')
  return pages[index]!
}

function zoneElements(page: TemplateData, zone: ElementZoneName): PrintElementData[] {
  if (zone === 'header') return page.header?.elements ?? []
  if (zone === 'footer') return page.footer?.elements ?? []
  return page.elements ?? []
}

function locate(page: TemplateData, id: string): { zone: ElementZoneName; index: number; element: PrintElementData } | null {
  for (const zone of ['content', 'header', 'footer'] as const) {
    const elements = zoneElements(page, zone)
    const index = elements.findIndex(element => element.id === id)
    if (index >= 0) return { zone, index, element: elements[index]! }
  }
  return null
}

function requireElement(page: TemplateData, id: string) {
  const found = locate(page, id)
  if (!found) throw new Error(`元素不存在：${id}`)
  if (found.element.printElementType?.type === 'html') throw new Error('AI 不允许修改 html 元素')
  if (found.element.options?.locked) throw new Error(`元素已锁定：${id}`)
  return found
}

function requireZone(zone: unknown): asserts zone is ElementZoneName {
  if (typeof zone !== 'string' || !ZONE_TYPES.has(zone as ElementZoneName)) throw new Error('无效的元素区域')
}

function requirePoint(left: unknown, top: unknown) {
  if (!isFiniteNumber(left) || !isFiniteNumber(top)) throw new Error('元素坐标必须是有限数字')
}

export function applyTemplateChanges(template: TemplateInput, operations: readonly TemplateChangeOperation[]): TemplateInput {
  if (operations.length > 50) throw new Error('单次最多提交 50 个操作')
  const next = structuredClone(template)

  for (const operation of operations) {
    const page = pageAt(next, operation.pageIndex)
    if (operation.type === 'updateElement') {
      const found = requireElement(page, operation.id)
      validateOptions(found.element.printElementType.type, operation.changes)
      Object.assign(found.element.options, operation.changes)
      if (found.element.printElementType.type === 'table') syncTableElementSize(found.element.options)
      continue
    }

    if (operation.type === 'addElement') {
      requireElementType(operation.elementType)
      requireZone(operation.zone)
      requirePoint(operation.left, operation.top)
      if (!isFiniteNumber(operation.width) || operation.width <= 0) throw new Error('元素宽度必须大于 0')
      if (!isFiniteNumber(operation.height) || operation.height <= 0) throw new Error('元素高度必须大于 0')
      if (operation.zone !== 'content' && !isZoneAllowedType(operation.elementType)) {
        throw new Error(`元素类型 ${operation.elementType} 不能放入 ${operation.zone}`)
      }
      const id = operation.id || generateId()
      if (!SAFE_ID.test(id)) throw new Error('新增元素 id 不安全')
      if (locate(page, id)) throw new Error(`元素 id 已存在：${id}`)
      validateOptions(operation.elementType, operation.options ?? {})
      const rect = getZoneRects(page)[operation.zone]
      const element: PrintElementData = {
        id,
        type: operation.elementType,
        options: {
          ...(operation.options ?? {}),
          left: operation.left - rect.left,
          top: operation.top - rect.top,
          width: operation.width,
          height: operation.height,
        },
        printElementType: { type: operation.elementType },
      }
      zoneElements(page, operation.zone).push(element)
      continue
    }

    if (operation.type === 'deleteElement') {
      const found = requireElement(page, operation.id)
      zoneElements(page, found.zone).splice(found.index, 1)
      continue
    }

    if (operation.type === 'moveElement') {
      const found = requireElement(page, operation.id)
      requirePoint(operation.left, operation.top)
      const targetZone = operation.zone ?? found.zone
      requireZone(targetZone)
      if (targetZone !== 'content' && !isZoneAllowedType(found.element.printElementType.type)) {
        throw new Error(`元素类型 ${found.element.printElementType.type} 不能放入 ${targetZone}`)
      }
      const rect = getZoneRects(page)[targetZone]
      found.element.options.left = operation.left - rect.left
      found.element.options.top = operation.top - rect.top
      if (targetZone !== found.zone) {
        zoneElements(page, found.zone).splice(found.index, 1)
        zoneElements(page, targetZone).push(found.element)
      }
      continue
    }

    validatePageChanges(operation.changes)
    Object.assign(page, operation.changes)
  }

  return next
}
