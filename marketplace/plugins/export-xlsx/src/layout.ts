import {
  bindData,
  evaluateTemplate,
  getPaperDimensions,
  isMultiPageTemplate,
  paginate,
  type MultiPageTemplateData,
  type PageLayout,
  type PageSection,
  type PrintTemplateData,
  type PrintTemplateElement,
  type RenderCell,
  type RenderRow,
  type RenderedPage,
} from '@worm-print-platform/core'

export interface ResolvedTableSlice {
  element: PrintTemplateElement
  colWidthsMm: number[]
  rows: RenderRow[]
  /** 本片在原表中的切片类型标记 */
  isContinuation: boolean
}

export interface ResolvedExportPage {
  pageIndex: number
  totalPages: number
  widthMm: number
  heightMm: number
  template: PrintTemplateData
  sourcePage?: RenderedPage
  tableSlices: ResolvedTableSlice[]
  nonTableElements: PrintTemplateElement[]
}

function isTableElement(el: PrintTemplateElement): boolean {
  return el.type === 'table' || el.printElementType?.type === 'table'
}

/** 求值单页小计行或含页码表达式的单元格内容 */
function resolveSliceRows(
  element: PrintTemplateElement,
  section: PageSection,
  pageIndex: number,
  totalPages: number,
  printData: Record<string, unknown>,
): RenderRow[] {
  const allRows: RenderRow[] = Array.isArray(element.options?._renderRows)
    ? (element.options._renderRows as RenderRow[])
    : []
  if (allRows.length === 0) return []

  const repeatHeaderCount: number = Number(element.options?._repeatHeaderCount ?? 0)
  const subtotalRows: RenderRow[] = Array.isArray(element.options?._subtotalTemplates)
    ? (element.options._subtotalTemplates as RenderRow[])
    : []
  const footerRows: RenderRow[] = Array.isArray(element.options?._footerRows)
    ? (element.options._footerRows as RenderRow[])
    : []
  const summaryRows: RenderRow[] = Array.isArray(element.options?._summaryRows)
    ? (element.options._summaryRows as RenderRow[])
    : []

  const start = section.startRow ?? 0
  const end = section.endRow ?? allRows.length
  const out: RenderRow[] = []

  // 续页重复表头
  if (section.repeatHeader && repeatHeaderCount > 0) {
    out.push(...allRows.slice(0, repeatHeaderCount))
  }

  // 主体切片行
  const bodySlice = allRows.slice(start, end)
  out.push(...bodySlice)

  // 提取本页数据行对应的原始记录（用于小计求值）
  const dataSourceKey: string | undefined = element.options?.dataSource
  const sourceList = dataSourceKey && Array.isArray(printData[dataSourceKey])
    ? (printData[dataSourceKey] as Record<string, unknown>[])
    : []
  const dataRowIndices = bodySlice
    .map((r, idx) => (r.type === 'data' ? start + idx - repeatHeaderCount : -1))
    .filter(i => i >= 0 && i < sourceList.length)
  const pageDataRecords = dataRowIndices.map(i => sourceList[i])

  const evalCtx: Record<string, unknown> = {
    ...printData,
    pageIndex,
    totalPages,
    rows: pageDataRecords,
    ...(dataSourceKey ? { [dataSourceKey]: pageDataRecords, pageRows: pageDataRecords } : { pageRows: pageDataRecords }),
  }

  const evalCells = (rows: RenderRow[], usePageData: boolean): RenderRow[] =>
    rows.map(row => ({
      ...row,
      cells: row.cells.map((cell): RenderCell => {
        if (!cell.rawFormatter) return cell
        try {
          const ctx = usePageData ? evalCtx : { ...printData, pageIndex, totalPages }
          const evaluated = evaluateTemplate(cell.rawFormatter, ctx)
          return { ...cell, content: evaluated }
        } catch {
          return cell
        }
      }),
    }))

  if (section.subtotal && subtotalRows.length > 0) {
    out.push(...evalCells(subtotalRows, true))
  }
  if (section.footer && footerRows.length > 0) {
    out.push(...evalCells(footerRows, false))
  }
  if (section.summary && summaryRows.length > 0) {
    out.push(...evalCells(summaryRows, false))
  }

  // 对主体切片中引用了 pageIndex/totalPages 的单元格做最终求值
  return out.map(row => ({
    ...row,
    cells: row.cells.map((cell): RenderCell => {
      if (!cell.rawFormatter || row.type === 'subtotal' || row.type === 'footer' || row.type === 'summary') {
        return cell
      }
      if (/pageIndex|totalPages/.test(cell.rawFormatter)) {
        try {
          return { ...cell, content: evaluateTemplate(cell.rawFormatter, { ...printData, pageIndex, totalPages }) }
        } catch {
          return cell
        }
      }
      return cell
    }),
  }))
}

/** 无浏览器 DOM 测量结果时，按设计行高与元素高度构造默认 MeasuredElement Map，供 core.paginate 切片 */
function buildDefaultMeasuredMap(boundTemplate: PrintTemplateData): Map<string, {
  id: string
  measuredHeight: number
  measuredRowHeights?: number[]
  repeatHeaderHeight?: number
}> {
  const map = new Map<string, {
    id: string
    measuredHeight: number
    measuredRowHeights?: number[]
    repeatHeaderHeight?: number
  }>()
  for (const el of boundTemplate.elements) {
    const renderRows = Array.isArray(el.options?._renderRows)
      ? (el.options._renderRows as RenderRow[])
      : undefined
    if (renderRows && renderRows.length > 0) {
      const measuredRowHeights = renderRows.map(r => Math.max(4, Number(r.height ?? 8)))
      const repeatHeaderCount = Number(el.options?._repeatHeaderCount ?? 0)
      const repeatHeaderHeight = measuredRowHeights.slice(0, repeatHeaderCount).reduce((s, h) => s + h, 0)
      const measuredHeight = measuredRowHeights.reduce((s, h) => s + h, 0)
      map.set(el.id, { id: el.id, measuredHeight, measuredRowHeights, repeatHeaderHeight })
    } else {
      map.set(el.id, { id: el.id, measuredHeight: Math.max(1, Number(el.options?.height ?? 10)) })
    }
  }
  return map
}

/** 从模板页构造回退的 PageLayout（当调用方未在 RenderedPage 中附带 pageLayout 时复用 core.paginate） */
function resolveLayoutsForTemplate(
  boundTemplate: PrintTemplateData,
  providedLayouts?: readonly PageLayout[],
): PageLayout[] {
  if (providedLayouts && providedLayouts.length > 0) {
    return [...providedLayouts]
  }
  return paginate(boundTemplate, buildDefaultMeasuredMap(boundTemplate))
}

function getTemplatesList(template: PrintTemplateData | MultiPageTemplateData): PrintTemplateData[] {
  if (isMultiPageTemplate(template as unknown as MultiPageTemplateData)) {
    return (template as unknown as MultiPageTemplateData).pages
  }
  return [template as PrintTemplateData]
}

/**
 * 将 ExportInput 规范化为逐页结构化导出模型。
 * 复用 core 的 bindData + paginate，确保表头/表脚/小计/总计与渲染管线语义一致。
 */
export function resolveExportPages(
  pages: readonly RenderedPage[],
  template: PrintTemplateData | MultiPageTemplateData,
  printData: Record<string, unknown>,
): ResolvedExportPage[] {
  const templates = getTemplatesList(template)
  const resolved: ResolvedExportPage[] = []

  // 检查调用方是否在 pages[i] 中透传了 pageLayout
  const providedLayouts = pages
    .map(p => p.pageLayout as PageLayout | undefined)
    .filter((l): l is PageLayout => Boolean(l && Array.isArray(l.sections)))

  let globalPageCursor = 0

  for (let tIdx = 0; tIdx < templates.length; tIdx++) {
    const rawTpl = templates[tIdx]!
    const bound = bindData(rawTpl, printData)
    const dim = getPaperDimensions(bound)

    const layouts = templates.length === 1 && providedLayouts.length > 0
      ? providedLayouts
      : resolveLayoutsForTemplate(bound)

    const elementMap = new Map<string, PrintTemplateElement>()
    for (const el of bound.elements) elementMap.set(el.id, el)

    for (let lIdx = 0; lIdx < layouts.length; lIdx++) {
      const layout = layouts[lIdx]!
      const sourcePage = pages[globalPageCursor]
      const widthMm = typeof sourcePage?.widthMm === 'number' && sourcePage.widthMm > 0 ? sourcePage.widthMm : dim.width
      const heightMm = typeof sourcePage?.heightMm === 'number' && sourcePage.heightMm > 0 ? sourcePage.heightMm : dim.height

      resolved.push({
        pageIndex: globalPageCursor + 1,
        totalPages: 0, // 汇总后回填
        widthMm,
        heightMm,
        template: bound,
        sourcePage,
        tableSlices: [],
        nonTableElements: [],
      })

      const target = resolved[resolved.length - 1]!
      // 收集页眉非表格元素
      for (const hEl of bound.header?.elements ?? []) {
        if (!isTableElement(hEl)) target.nonTableElements.push(hEl)
      }

      const seenNonTable = new Set<string>()
      for (const section of layout.sections) {
        const el = elementMap.get(section.elementId)
        if (!el) continue
        if (isTableElement(el)) {
          const colWidthsMm: number[] = Array.isArray(el.options?.tableColWidths)
            ? (el.options.tableColWidths as number[])
            : []
          const rows = resolveSliceRows(el, section, globalPageCursor + 1, layouts.length, printData)
          target.tableSlices.push({
            element: el,
            colWidthsMm,
            rows,
            isContinuation: Boolean(section.repeatHeader),
          })
        } else if (!seenNonTable.has(el.id)) {
          seenNonTable.add(el.id)
          target.nonTableElements.push(el)
        }
      }

      // 收集页脚非表格元素
      for (const fEl of bound.footer?.elements ?? []) {
        if (!isTableElement(fEl)) target.nonTableElements.push(fEl)
      }

      globalPageCursor++
    }
  }

  const total = resolved.length
  for (const page of resolved) {
    page.totalPages = total
  }
  return resolved
}
