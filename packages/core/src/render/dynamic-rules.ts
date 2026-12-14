import { DYNAMIC_OPTION_KEYS, type DynamicOptionKey } from '../designer/types.js'
import { tokenize } from '../lexer.js'
import { parse } from '../parser.js'
import type { ASTNode } from '../types.js'

export { DYNAMIC_OPTION_KEYS }
export type { DynamicOptionKey }

const dynamicOptionKeySet = new Set<string>(DYNAMIC_OPTION_KEYS)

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
  src: ['string'], formatter: ['string'], checked: ['boolean', 'string', 'number'], rotate: ['number'],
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
