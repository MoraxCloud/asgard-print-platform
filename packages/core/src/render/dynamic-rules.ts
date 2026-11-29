import { DYNAMIC_OPTION_KEYS, type DynamicOptionKey } from '../designer/types.js'
import { tokenize } from '../lexer.js'
import { parse } from '../parser.js'
import type { ASTNode } from '../types.js'
import type { TemplateElement } from './types.js'

export { DYNAMIC_OPTION_KEYS }
export type { DynamicOptionKey }

export interface ElementScriptResult {
  visible?: boolean
  props?: Partial<Record<DynamicOptionKey, unknown>>
  rows?: Array<{
    index: number
    visible?: boolean
    cells?: Record<number, Record<string, unknown>>
  }>
}

export interface ElementScriptRequest {
  elementId: string
  source: string
  data: Record<string, unknown>
  options: Record<string, unknown>
}

export interface ElementScriptValidationContext {
  element: TemplateElement
  dataRowCount: number
}

const dynamicOptionKeySet = new Set<string>(DYNAMIC_OPTION_KEYS)

const DYNAMIC_CELL_KEYS = [
  'cellType', 'barcodeType', 'qrCodeLevel', 'qrQuietZone', 'barQuietZone',
  'barHeight', 'barWidth', 'barFontSize', 'showBarcodeText', 'printerDpi',
  'fit', 'objectPosition', 'fitScale', 'maxWidth', 'maxHeight',
  'align', 'valign', 'fontSize', 'fontFamily', 'fontWeight', 'color',
  'backgroundColor', 'borders', 'padding', 'wordWrap', 'textFit', 'shrinkMinFontSize',
] as const
const dynamicCellKeySet = new Set<string>(DYNAMIC_CELL_KEYS)

const optionKinds: Record<string, readonly string[]> = {
  left: ['number'], top: ['number'], width: ['number'], height: ['number'],
  marginTop: ['number'], marginRight: ['number'], marginBottom: ['number'], marginLeft: ['number'],
  visible: ['boolean'], fontSize: ['number'], fontFamily: ['string'], fontWeight: ['string'],
  color: ['string'], backgroundColor: ['string'], textAlign: ['string'], verticalAlign: ['string'],
  lineHeight: ['number'], letterSpacing: ['number'], textFit: ['string'], shrinkMinFontSize: ['number'],
  wordWrap: ['boolean'], keepLineBreaks: ['boolean'], repeatOnEveryPage: ['boolean'], fixed: ['boolean'],
  zIndex: ['number'], borderWidth: ['number'], borderStyle: ['string'], borderColor: ['string'],
  borders: ['object'], contentPaddingLeft: ['number'], contentPaddingTop: ['number'],
  contentPaddingRight: ['number'], contentPaddingBottom: ['number'], textDecoration: ['string'],
  src: ['string'], formatter: ['string'], rotate: ['number'],
  textType: ['string'], barcodeType: ['string'], barWidth: ['number'], barQuietZone: ['number'],
  barHeight: ['number'], barAutoWidth: ['string'], showBarcodeText: ['boolean'], printerDpi: ['number'],
  qrCodeLevel: ['string'], qrQuietZone: ['number'], fit: ['string'], objectPosition: ['string'],
  fitScale: ['number'], maxWidth: ['number'], maxHeight: ['number'], hideTitle: ['boolean'],
  longTextIndent: ['number'], tableDefaultFontSize: ['number'], tableDefaultFontFamily: ['string'],
  tableDefaultColor: ['string'], tableDefaultPadding: ['number'], tableDefaultBorders: ['object'],
  flowColumns: ['number'], flowRowHeight: ['number'], flowGapX: ['number'], flowAutoSpan: ['boolean'],
  flowMaxSpan: ['number'], flowLayoutMode: ['string'], flowPaddingTop: ['number'],
  flowPaddingRight: ['number'], flowPaddingBottom: ['number'], flowPaddingLeft: ['number'],
}

const cellKinds: Record<string, readonly string[]> = {
  cellType: ['string'], barcodeType: ['string'], qrCodeLevel: ['string'], qrQuietZone: ['number'],
  barQuietZone: ['number'], barHeight: ['number'], barWidth: ['number'], barFontSize: ['number'],
  showBarcodeText: ['boolean'], printerDpi: ['number'], fit: ['string'], objectPosition: ['string'],
  fitScale: ['number'], maxWidth: ['number'], maxHeight: ['number'], align: ['string'], valign: ['string'],
  fontSize: ['number'], fontFamily: ['string'], fontWeight: ['string'], color: ['string'],
  backgroundColor: ['string'], borders: ['object'], padding: ['number'], wordWrap: ['boolean'],
  textFit: ['string'], shrinkMinFontSize: ['number'],
}

const optionEnums: Record<string, readonly string[]> = {
  textAlign: ['left', 'center', 'right', 'justify'],
  verticalAlign: ['top', 'middle', 'bottom'],
  textFit: ['clip', 'shrink', 'autoHeight'],
  fit: ['contain', 'cover', 'fill', 'none', 'scale-down'],
  qrCodeLevel: ['L', 'M', 'Q', 'H'],
  textType: ['barcode', 'qrcode'],
  flowLayoutMode: ['fixed', 'dynamic'],
}

const optionRanges: Record<string, { min?: number; max?: number }> = {
  width: { min: 0 }, height: { min: 0 }, fitScale: { min: 100, max: 400 },
  rotate: { min: 0, max: 360 }, printerDpi: { min: 1 },
}

function assertValueKind(key: string, value: unknown, kinds: Record<string, readonly string[]>): void {
  const allowed = kinds[key]
  if (!allowed) return
  const actual = value === null ? 'null' : typeof value
  if (!allowed.includes(actual) || (actual === 'number' && !Number.isFinite(value))) {
    throw new Error(`属性类型错误：${key} 需要 ${allowed.join('/')}`)
  }
}

export function assertDynamicOptionValue(key: string, value: unknown): void {
  assertValueKind(key, value, optionKinds)
  const allowed = optionEnums[key]
  if (allowed && !allowed.includes(String(value))) {
    throw new Error(`属性枚举值错误：${key}=${String(value)}`)
  }
  const range = optionRanges[key]
  if (range && typeof value === 'number') {
    if (range.min !== undefined && value < range.min) throw new Error(`属性值小于下限：${key}`)
    if (range.max !== undefined && value > range.max) throw new Error(`属性值大于上限：${key}`)
  }
}

export function isDynamicOptionKey(key: string): key is DynamicOptionKey {
  return dynamicOptionKeySet.has(key)
}

export function expressionReferencesPageNumbers(expression: string): boolean {
  let ast: ASTNode
  try {
    ast = parse(tokenize(expression))
  } catch {
    return false
  }
  const visit = (node: ASTNode): boolean => {
    switch (node.type) {
      case 'ident': return node.name === 'pageIndex' || node.name === 'totalPages'
      case 'binary': return visit(node.left) || visit(node.right)
      case 'unary': return visit(node.arg)
      case 'ternary': return visit(node.cond) || visit(node.consequent) || visit(node.alternate)
      case 'member': return visit(node.object)
      case 'call': return visit(node.callee) || node.args.some(visit)
      case 'array': return node.elements.some(visit)
      case 'object': return node.properties.some(property => visit(property.value))
      default: return false
    }
  }
  return visit(ast)
}

function isPlainJson(value: unknown, seen = new Set<object>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value !== 'object') return false
  if (seen.has(value)) return false
  seen.add(value)
  if (Array.isArray(value)) return value.every(item => isPlainJson(item, seen))
  const proto = Object.getPrototypeOf(value)
  if (proto !== null && Object.getPrototypeOf(proto) !== null) return false
  return Object.values(value as Record<string, unknown>).every(item => isPlainJson(item, seen))
}

export function validateElementScriptResult(
  result: unknown,
  context: ElementScriptValidationContext,
): asserts result is ElementScriptResult {
  if (!isPlainJson(result)) throw new Error('脚本返回值必须是纯 JSON')
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error('脚本返回值必须是对象')
  }
  const patch = result as Record<string, unknown>
  for (const key of Object.keys(patch)) {
    if (!['visible', 'props', 'rows'].includes(key)) throw new Error(`脚本补丁未知字段：${key}`)
  }
  if ('visible' in patch && typeof patch.visible !== 'boolean') {
    throw new Error('脚本 visible 必须是布尔值')
  }
  if ('props' in patch) {
    if (!patch.props || typeof patch.props !== 'object' || Array.isArray(patch.props)) {
      throw new Error('脚本 props 必须是对象')
    }
    for (const [key, value] of Object.entries(patch.props)) {
      if (!isDynamicOptionKey(key)) throw new Error(`脚本属性不在白名单：${key}`)
      assertDynamicOptionValue(key, value)
    }
  }
  if ('rows' in patch) {
    const type = context.element.type || context.element.printElementType?.type
    if (type !== 'table') throw new Error('脚本 rows 仅适用于表格元素')
    if (!Array.isArray(patch.rows)) throw new Error('脚本 rows 必须是数组')
    const seen = new Set<number>()
    const columnCount = Array.isArray(context.element.options.tableColWidths)
      ? context.element.options.tableColWidths.length
      : Number.POSITIVE_INFINITY
    for (const row of patch.rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('脚本行补丁必须是对象')
      const item = row as Record<string, unknown>
      for (const key of Object.keys(item)) {
        if (!['index', 'visible', 'cells'].includes(key)) throw new Error(`脚本行补丁未知字段：${key}`)
      }
      if (!Number.isInteger(item.index) || (item.index as number) < 0 || (item.index as number) >= context.dataRowCount) {
        throw new Error(`脚本行索引越界：${String(item.index)}`)
      }
      if (seen.has(item.index as number)) throw new Error(`脚本行索引重复：${item.index}`)
      seen.add(item.index as number)
      if ('visible' in item && typeof item.visible !== 'boolean') throw new Error('脚本行 visible 必须是布尔值')
      if ('cells' in item) {
        if (!item.cells || typeof item.cells !== 'object' || Array.isArray(item.cells)) {
          throw new Error('脚本行 cells 必须是对象')
        }
        for (const [key, cellPatch] of Object.entries(item.cells)) {
          const column = Number(key)
          if (!Number.isInteger(column) || column < 0 || column >= columnCount) {
            throw new Error(`脚本列索引越界：${key}`)
          }
          if (!cellPatch || typeof cellPatch !== 'object' || Array.isArray(cellPatch)) {
            throw new Error(`脚本单元格补丁必须是对象：${key}`)
          }
          for (const [cellKey, cellValue] of Object.entries(cellPatch)) {
            if (!dynamicCellKeySet.has(cellKey)) throw new Error(`脚本单元格属性不在白名单：${cellKey}`)
            assertValueKind(cellKey, cellValue, cellKinds)
          }
        }
      }
    }
  }
}
