import {
  bindData,
  normalizeTemplate,
  type MultiPageTemplateData,
  type PrintTemplateData,
  type PrintTemplateElement,
  type RenderCell,
  type RenderRow,
} from '@worm-print-platform/core'
import type { XlsxCell, XlsxExportOptions, XlsxRow } from './types.js'

const DECORATIVE_TYPES = new Set(['hline', 'vline', 'rect', 'oval', 'image'])
const CODE_TYPES = new Set(['barcode', 'qrcode'])

export interface ExtractedTextItem {
  top: number
  left: number
  text: string
}

export interface ExtractedTable {
  id: string
  title: string
  top: number
  left: number
  rows: XlsxRow[]
}

export type ExtractedBlock =
  | { kind: 'text'; top: number; left: number; text: string }
  | { kind: 'table'; top: number; left: number; table: ExtractedTable }

export interface ExtractedDocumentData {
  /** 按 页眉 → 正文（按真实 top/left 混排）→ 页脚 严格排序的块流 */
  blocks: ExtractedBlock[]
  headerFields: ExtractedTextItem[]
  tables: ExtractedTable[]
  footerFields: ExtractedTextItem[]
}

/**
 * 将纯数字或千分位数值字符串安全转为 number；
 * 保留前导零编号（如 "00123"）及 ≥12 位纯数字编码（如 13 位 EAN 条码、身份证号、长单号），
 * 避免 Excel 自动转科学计数法造成精度丢失。
 */
export function parseExcelCellValue(raw: string, parseNumbers = true): string | number {
  const trimmed = raw.trim()
  if (!parseNumbers || !trimmed) return trimmed
  // 含前导零的非小数编号（如 001、0102）保持文本
  if (/^-?0\d+$/.test(trimmed)) return trimmed
  // 去掉合法千分位逗号后校验纯数字格式
  const normalized = trimmed.replace(/,/g, '')
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return trimmed
  // 整数部分 ≥ 12 位（条码、单号、银行卡等）保持文本防止科学计数法失真
  const intPart = normalized.replace(/^-/, '').split('.')[0] ?? ''
  if (intPart.length >= 12) return trimmed
  const num = Number(normalized)
  return Number.isFinite(num) ? num : trimmed
}

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function isPurePageNumberPlaceholder(text: string): boolean {
  if (!/\{(?:pageIndex|totalPages)\b|\b(?:pageIndex|totalPages)\b/.test(text)) return false
  // 去掉页码占位表达式及常见页码修饰符后无实质业务文字，视为纯页码占位并跳过
  const stripped = text
    .replace(/\{[^}]*\}/g, '')
    .replace(/[第页共/／\s()（）\-—:：]/g, '')
  return stripped.length === 0
}

function extractElementText(el: PrintTemplateElement, includeCodesAsText: boolean): string {
  const o = (el.options ?? {}) as Record<string, unknown>
  if (o.visible === false) return ''
  const type = String(el.type ?? (el as { printElementType?: { type?: string } }).printElementType?.type ?? '')
  if (DECORATIVE_TYPES.has(type)) return ''
  if (CODE_TYPES.has(type)) {
    if (!includeCodesAsText) return ''
    return String(o.formatter ?? o.testData ?? '').trim()
  }
  if (type === 'div') {
    const items = Array.isArray(o._divItems) ? o._divItems as Array<{ elements?: PrintTemplateElement[]; isPlaceholder?: boolean }> : undefined
    if (items) {
      return items
        .filter(it => !it.isPlaceholder)
        .flatMap(it => (it.elements ?? []).map(c => extractElementText(c, includeCodesAsText)))
        .filter(Boolean)
        .join(' ')
    }
    const children = Array.isArray(o.children) ? o.children as PrintTemplateElement[] : []
    return children.map(c => extractElementText(c, includeCodesAsText)).filter(Boolean).join(' ')
  }
  if (type === 'cell') {
    const children = Array.isArray(o._cellChildren)
      ? o._cellChildren as PrintTemplateElement[]
      : (Array.isArray(o.children) ? o.children as PrintTemplateElement[] : [])
    return children.map(c => extractElementText(c, includeCodesAsText)).filter(Boolean).join(' ')
  }
  if (type === 'html') {
    return stripHtmlTags(String(o.html ?? o.formatter ?? o.testData ?? ''))
  }
  if (type === 'checkboxLabel' || type === 'checkbox') {
    const label = String(o.label ?? o.formatter ?? o.testData ?? '').trim()
    const checked = o.checked === true || o.checked === 'true' || o.value === true || o.value === 'true'
    return label ? `${checked ? '☑' : '☐'} ${label}` : (checked ? '☑' : '☐')
  }
  const text = String(o.formatter ?? o.text ?? o.testData ?? '').trim()
  return isPurePageNumberPlaceholder(text) ? '' : text
}

function extractTableRows(el: PrintTemplateElement, parseNumbers: boolean): XlsxRow[] {
  const o = (el.options ?? {}) as Record<string, unknown>
  const rawRows = (Array.isArray(o._renderRows) ? o._renderRows : o.tableRows) as RenderRow[] | undefined
  if (!Array.isArray(rawRows) || rawRows.length === 0) return []

  const out: XlsxRow[] = []
  for (const row of rawRows) {
    if (!row) continue
    // 纯数据导出不分页，跳过分页专用的每页小计行与隐藏行
    if (row.type === 'subtotal') continue
    if ((row as unknown as { visible?: boolean }).visible === false) continue

    const isHeader = row.type === 'header'
    const isSummary = row.type === 'summary' || row.type === 'footer'
    const style = isHeader ? 1 : isSummary ? 3 : 2
    const cells: Array<XlsxCell | null> = []

    for (const cell of (row.cells ?? []) as Array<RenderCell & { formatter?: string; children?: PrintTemplateElement[] }>) {
      if (!cell || cell.merged) {
        cells.push(null)
        continue
      }
      let text = String(cell.content ?? cell.formatter ?? '').trim()
      // 兼容 cell 统一容器：若单元格内包含嵌套子元素则顺次拼出文本
      if (!text && Array.isArray(cell.children) && cell.children.length > 0) {
        text = cell.children
          .map(child => extractElementText(child, true))
          .filter(Boolean)
          .join(' ')
      }
      const value = isHeader ? text : parseExcelCellValue(text, parseNumbers)
      cells.push({
        value,
        style,
        // 仅保留表头自身的多级合并，数据区零冗余合并以保障筛选/排序
        colspan: isHeader ? Math.max(1, cell.colspan ?? 1) : 1,
        rowspan: isHeader ? Math.max(1, cell.rowspan ?? 1) : 1,
      })
    }

    if (cells.some(c => c !== null)) {
      out.push({ cells })
    }
  }
  return out
}

interface BoundDivItem {
  elements?: PrintTemplateElement[]
  isPlaceholder?: boolean
  index?: number
}

interface BoundDivRow {
  top?: number
  items?: Array<BoundDivItem & { left?: number }>
}

/** 以容器视觉行几何作为循环项的逻辑坐标，保证多实例顺序稳定且不与顶层块重叠 */
function resolveDivItemOffsets(o: Record<string, unknown>): Map<number, { top: number; left: number }> {
  const offsets = new Map<number, { top: number; left: number }>()
  const rows = Array.isArray(o._divRows) ? (o._divRows as BoundDivRow[]) : undefined
  if (rows) {
    for (const row of rows) {
      for (const item of row.items ?? []) {
        if (item.index === undefined) continue
        offsets.set(item.index, { top: Number(row.top ?? 0), left: Number(item.left ?? 0) })
      }
    }
  }
  return offsets
}

function collectElementsRecursive(
  elements: readonly PrintTemplateElement[] | undefined,
  offsetTop: number,
  offsetLeft: number,
  targetBlocks: ExtractedBlock[],
  targetTexts: ExtractedTextItem[],
  targetTables: ExtractedTable[],
  options: { includeCodesAsText: boolean; parseNumbers: boolean },
): void {
  for (const el of elements ?? []) {
    const o = (el.options ?? {}) as Record<string, unknown>
    if (o.visible === false) continue
    const type = String(el.type ?? (el as { printElementType?: { type?: string } }).printElementType?.type ?? '')
    const top = offsetTop + Number(o.top ?? 0)
    const left = offsetLeft + Number(o.left ?? 0)

    if (type === 'table') {
      const rows = extractTableRows(el, options.parseNumbers)
      if (rows.length > 0) {
        const table: ExtractedTable = {
          id: el.id,
          title: String(o.title ?? o.tableTitle ?? '').trim() || `数据表${targetTables.length + 1}`,
          top,
          left,
          rows,
        }
        targetTables.push(table)
        targetBlocks.push({ kind: 'table', top, left, table })
      }
      continue
    }

    // 布局容器循环绑定产物：逐项递归 bound elements，避免重复遍历未绑定的 options.children
    if (type === 'div' && Array.isArray(o._divItems)) {
      const items = o._divItems as BoundDivItem[]
      const offsets = resolveDivItemOffsets(o)
      items.forEach((item, position) => {
        if (item.isPlaceholder || !Array.isArray(item.elements)) return
        const index = item.index ?? position
        const pos = offsets.get(index) ?? { top: position * 1000, left: 0 }
        collectElementsRecursive(
          item.elements,
          top + pos.top,
          left + pos.left,
          targetBlocks,
          targetTexts,
          targetTables,
          options,
        )
      })
      continue
    }

    // 兼容容器类元素（如 cell / loop / container）嵌套 children；cell 优先取绑定产物 _cellChildren
    const children = type === 'cell' && Array.isArray(o._cellChildren)
      ? (o._cellChildren as PrintTemplateElement[])
      : ((el as unknown as { children?: PrintTemplateElement[] }).children
        ?? (Array.isArray(o.children) ? (o.children as PrintTemplateElement[]) : undefined))
    if (Array.isArray(children) && children.length > 0) {
      collectElementsRecursive(children, top, left, targetBlocks, targetTexts, targetTables, options)
      continue
    }

    const text = extractElementText(el, options.includeCodesAsText)
    if (text) {
      targetTexts.push({ top, left, text })
      targetBlocks.push({ kind: 'text', top, left, text })
    }
  }
}

/** 将同一水平行（top 差 ≤ 3mm）的非表格文本归并成一行，保持单据头/尾紧凑清爽 */
export function groupTextItemsToRows(items: readonly ExtractedTextItem[]): XlsxRow[] {
  if (items.length === 0) return []
  const sorted = [...items].sort((a, b) => (a.top - b.top) || (a.left - b.left))
  const groups: ExtractedTextItem[][] = []

  for (const item of sorted) {
    const last = groups[groups.length - 1]
    if (last && Math.abs(item.top - last[0]!.top) <= 3) {
      last.push(item)
    } else {
      groups.push([item])
    }
  }

  return groups.map(group => {
    group.sort((a, b) => a.left - b.left)
    return {
      cells: group.map(item => ({ value: item.text, style: 0 as const })),
    }
  })
}

/**
 * 复用 core.bindData（跳过 paginate）抽取完整同源业务数据。
 */
export function extractDocumentData(
  template: PrintTemplateData | MultiPageTemplateData,
  printData: Record<string, unknown>,
  options: XlsxExportOptions = {},
): ExtractedDocumentData {
  const includeCodesAsText = options.includeCodesAsText !== false
  const parseNumbers = options.parseNumbers !== false
  const templates = normalizeTemplate(template)

  const blocks: ExtractedBlock[] = []
  const headerFields: ExtractedTextItem[] = []
  const tables: ExtractedTable[] = []
  const footerFields: ExtractedTextItem[] = []

  let pageOffsetTop = 0
  for (const tpl of templates) {
    const bound = bindData(tpl, printData)
    collectElementsRecursive(bound.header?.elements, pageOffsetTop, 0, blocks, headerFields, tables, { includeCodesAsText, parseNumbers })
    const bodyBaseTop = pageOffsetTop + Number(bound.header?.height ?? 0) + 100
    collectElementsRecursive(bound.elements, bodyBaseTop, 0, blocks, headerFields, tables, { includeCodesAsText, parseNumbers })
    const footerBaseTop = bodyBaseTop + 10000
    collectElementsRecursive(bound.footer?.elements, footerBaseTop, 0, blocks, footerFields, tables, { includeCodesAsText, parseNumbers })
    pageOffsetTop += 20000
  }

  blocks.sort((a, b) => (a.top - b.top) || (a.left - b.left))

  return { blocks, headerFields, tables, footerFields }
}
