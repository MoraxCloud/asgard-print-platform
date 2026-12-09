import {
  getPaperDimensions,
  mergeFontDeclarations,
  mmToPoints,
  normalizeTemplate,
  pixelsToMm,
  resolveFontDeclaration,
  type MultiPageTemplateData,
  type PrintFontDeclaration,
  type PrintTemplateData,
  type PrintTemplateElement,
  type RenderCell,
  type RenderRow,
  type RenderedPage,
} from '@worm-print-platform/core'
import type { ResolvedExportPage, ResolvedTableSlice } from './layout.js'

function parseMmAttr(raw?: string | null): number | undefined {
  if (!raw) return undefined
  const m = raw.trim().match(/^([\d.]+)\s*mm$/i)
  if (!m) return undefined
  const v = Number(m[1])
  return Number.isFinite(v) && v > 0 ? v : undefined
}

function parsePtAttr(raw?: string | null): number | undefined {
  if (!raw) return undefined
  const m = raw.trim().match(/^([\d.]+)\s*pt$/i)
  if (!m) return undefined
  const v = Number(m[1])
  return Number.isFinite(v) && v > 0 ? v : undefined
}

function parseBorderSide(raw?: string | null): { width: number; style: string; color: string } | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (!trimmed || /^none$/i.test(trimmed)) return undefined
  const m = trimmed.match(/^([\d.]+)(pt|px|mm)?\s+(solid|dashed|dotted|double)\s+(.+)$/i)
  if (!m) return undefined
  const val = Number(m[1])
  if (!Number.isFinite(val) || val <= 0) return undefined
  const unit = (m[2] ?? 'pt').toLowerCase()
  const widthPt = unit === 'px' ? mmToPoints(pixelsToMm(val)) : unit === 'mm' ? mmToPoints(val) : val
  return { width: widthPt, style: m[3]!.toLowerCase(), color: m[4]!.trim() }
}

function combineHostPagesHtml(pages: ReadonlyArray<{ html?: string }>): string {
  const htmls = pages.map(p => p.html?.trim() ?? '').filter(Boolean)
  if (htmls.length === 0) return ''
  if (htmls.length === 1) {
    const one = htmls[0]!
    if (/<html\b|<!doctype\b/i.test(one)) return one
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>${one}</body></html>`
  }
  const firstHead = htmls[0]!.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? '<meta charset="UTF-8">'
  const bodies = htmls.map(h => h.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? h)
  return `<!DOCTYPE html><html><head>${firstHead}</head><body>${bodies.join('\n')}</body></html>`
}

function extractTableSliceFromElement(
  tableEl: Element,
  elementId: string,
  templateEl: PrintTemplateElement | undefined,
  fonts: readonly PrintFontDeclaration[],
  isContinuation: boolean,
): ResolvedTableSlice {
  const colEls = Array.from(tableEl.querySelectorAll('colgroup > col'))
  const colWidthsMm = colEls
    .map(col => parseMmAttr((col as HTMLElement).style?.width))
    .filter((w): w is number => w !== undefined)

  const trEls = Array.from(tableEl.querySelectorAll('tr'))
  const rows: RenderRow[] = []
  // 追踪被上方 rowspan 占用的单元格坐标 `${r}:${c}`
  const occupied = new Set<string>()

  for (let ri = 0; ri < trEls.length; ri++) {
    const tr = trEls[ri] as HTMLElement
    const inThead = Boolean(tr.closest('thead'))
    const rowKindAttr = tr.getAttribute('data-row-kind') ?? tr.getAttribute('data-row-type') ?? ''
    const rowType: RenderRow['type'] =
      rowKindAttr === 'subtotal' || rowKindAttr === 'summary' || rowKindAttr === 'footer' || rowKindAttr === 'header'
        ? rowKindAttr
        : inThead
          ? 'header'
          : 'data'
    const heightMm = parseMmAttr(tr.style?.height) ?? 8

    const cells: RenderCell[] = []
    let colCursor = 0
    const domCells = Array.from(tr.children).filter(
      el => el.tagName.toLowerCase() === 'td' || el.tagName.toLowerCase() === 'th',
    ) as HTMLElement[]

    for (const td of domCells) {
      while (occupied.has(`${ri}:${colCursor}`)) {
        cells.push({ content: '', rowspan: 1, colspan: 1, merged: true })
        colCursor++
      }
      const colspan = Math.max(1, Number(td.getAttribute('colspan') ?? 1) || 1)
      const rowspan = Math.max(1, Number(td.getAttribute('rowspan') ?? 1) || 1)
      const st = td.style
      const rawFam = st?.fontFamily?.split(',')[0]?.replace(/^["']|["']$/g, '').trim()
      const fontFamily = rawFam ? (resolveFontDeclaration(rawFam, fonts)?.family ?? rawFam) : undefined

      const borders: RenderCell['borders'] = {}
      const topB = parseBorderSide(st?.borderTop || st?.border)
      const rightB = parseBorderSide(st?.borderRight || st?.border)
      const bottomB = parseBorderSide(st?.borderBottom || st?.border)
      const leftB = parseBorderSide(st?.borderLeft || st?.border)
      if (topB) borders.top = topB
      if (rightB) borders.right = rightB
      if (bottomB) borders.bottom = bottomB
      if (leftB) borders.left = leftB

      const cell: RenderCell = {
        content: (td.textContent ?? '').trim(),
        colspan,
        rowspan,
        merged: false,
        align: st?.textAlign || undefined,
        valign: st?.verticalAlign || undefined,
        fontSize: parsePtAttr(st?.fontSize),
        fontFamily,
        fontWeight: st?.fontWeight || undefined,
        color: st?.color || undefined,
        backgroundColor: st?.backgroundColor || undefined,
        borders: Object.keys(borders).length > 0 ? borders : undefined,
      }
      cells.push(cell)

      for (let dr = 0; dr < rowspan; dr++) {
        for (let dc = 0; dc < colspan; dc++) {
          if (dr === 0 && dc === 0) continue
          occupied.add(`${ri + dr}:${colCursor + dc}`)
          if (dr === 0) {
            cells.push({ content: '', rowspan: 1, colspan: 1, merged: true })
          }
        }
      }
      colCursor += colspan
    }

    while (occupied.has(`${ri}:${colCursor}`)) {
      cells.push({ content: '', rowspan: 1, colspan: 1, merged: true })
      colCursor++
    }

    rows.push({ type: rowType, height: heightMm, cells })
  }

  const fallbackEl: PrintTemplateElement = templateEl ?? {
    id: elementId,
    type: 'table',
    options: { left: 0, top: 0, width: colWidthsMm.reduce((s, w) => s + w, 0) || 180, height: 30, tableColWidths: colWidthsMm },
  }

  return {
    element: fallbackEl,
    colWidthsMm: colWidthsMm.length > 0 ? colWidthsMm : (Array.isArray(fallbackEl.options?.tableColWidths) ? fallbackEl.options.tableColWidths : []),
    rows,
    isContinuation,
  }
}

/**
 * 直接从宿主已渲染的 HTML 提取分页表格与非表格元素，避免二次调用 core 分页/求值管线（与 export-pdf 同源）。
 * 仅在存在 DOMParser 的环境（浏览器 / happy-dom）中调用。
 */
export function extractPagesFromHostHtml(
  pages: readonly RenderedPage[],
  template: PrintTemplateData | MultiPageTemplateData,
): ResolvedExportPage[] {
  if (typeof DOMParser === 'undefined') return []
  const html = combineHostPagesHtml(pages)
  if (!html) return []

  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')
  const sheets = Array.from(doc.querySelectorAll('.print-sheet'))
  const roots = sheets.length > 0 ? sheets : Array.from(doc.querySelectorAll('.print-page'))
  if (roots.length === 0) return []

  const templates = normalizeTemplate(template)
  const primaryTpl = templates[0]!
  const fonts = templates.length > 1 ? mergeFontDeclarations(templates) : (primaryTpl.fonts ?? [])
  const tplElById = new Map<string, PrintTemplateElement>()
  for (const t of templates) {
    for (const el of [...(t.header?.elements ?? []), ...(t.elements ?? []), ...(t.footer?.elements ?? [])]) {
      tplElById.set(el.id, el)
    }
  }

  const seenTableIds = new Set<string>()
  const totalPages = roots.length
  const defPaper = getPaperDimensions(primaryTpl)
  const out: ResolvedExportPage[] = []

  for (let i = 0; i < roots.length; i++) {
    const root = roots[i]!
    const srcPage = pages[i]
    const widthMm = typeof srcPage?.widthMm === 'number' && srcPage.widthMm > 0 ? srcPage.widthMm : defPaper.width
    const heightMm = typeof srcPage?.heightMm === 'number' && srcPage.heightMm > 0 ? srcPage.heightMm : defPaper.height

    const tableSlices: ResolvedTableSlice[] = []
    const nonTableElements: PrintTemplateElement[] = []
    const tableEls = Array.from(root.querySelectorAll('table'))

    for (let ti = 0; ti < tableEls.length; ti++) {
      const tableEl = tableEls[ti]!
      const ownerEl = tableEl.closest('[data-element-id]')
      const elId = ownerEl?.getAttribute('data-element-id') || `table-${i}-${ti}`
      const isCont = seenTableIds.has(elId)
      seenTableIds.add(elId)
      tableSlices.push(extractTableSliceFromElement(tableEl, elId, tplElById.get(elId), fonts, isCont))
    }

    // 收集同页非表格元素（跳过表格容器与表格内部节点）
    const taggedEls = Array.from(root.querySelectorAll('[data-element-id]'))
    const seenNonTable = new Set<string>()
    for (const el of taggedEls) {
      if (el.querySelector('table') || el.closest('table')) continue
      const elId = el.getAttribute('data-element-id')
      if (!elId || seenNonTable.has(elId)) continue
      seenNonTable.add(elId)
      const matched = tplElById.get(elId)
      if (matched) {
        nonTableElements.push(matched)
      }
    }

    out.push({
      pageIndex: i + 1,
      totalPages,
      widthMm,
      heightMm,
      template: templates[Math.min(i, templates.length - 1)] ?? primaryTpl,
      sourcePage: srcPage,
      tableSlices,
      nonTableElements,
    })
  }

  return out
}
