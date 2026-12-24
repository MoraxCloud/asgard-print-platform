import { PDFDocument } from 'pdf-lib'
import {
  bindData,
  collectFontIssues,
  escapeCssString,
  FALLBACK_FONT_STACK,
  generateHtml,
  getElementPlugin,
  getPaperDimensions,
  isBlockingFontIssue,
  mergeFontDeclarations,
  mergeHostAndTemplateFonts,
  normalizeTemplate,
  paginate,
  resolveContentPadding,
  truncateTextToWidthMm,
  estimateTextWidthMm,
  QR_FOREGROUND_COLOR_DEFAULT,
  QR_TEXT_DEFAULT_FONT_SIZE_PT,
  resolveQrForegroundColor,
  resolveEmbeddableSystemFontFamily,
  type ExportInput,
  type MultiPageTemplateData,
  type PageLayout,
  type PrintFontDeclaration,
  type PrintTemplateData,
  type PrintTemplateElement,
} from '@worm-print-platform/core'
import { t } from '@worm-print-platform/core/i18n'
import {
  mountHiddenIframe,
  parseCssColor,
  probeDocument,
  type DrawCommand,
  type ProbedBorderEdge,
  type ProbedPage,
} from './dom-probe.js'
import { drawProbedPages } from './draw-pdf.js'
import {
  buildHostFontDeclarations,
  PdfFontRegistry,
  type FontUsageRequest,
} from './fonts.js'
import {
  PdfFontValidationError,
  type PdfExportOptions,
  type PdfExportResult,
  type PdfExportWarning,
} from './types.js'
import { MM_TO_PT, ptToMm } from './units.js'

export { MM_TO_PT }

/** 图表专属 options 键：由 ECharts 插件的数据契约注入，导出插件不依赖该插件即可识别。 */
const CHART_OPTION_KEYS = [
  'chartOption',
  'chartDataSource',
  'chartCategoryField',
  'chartValueFields',
  'chartSeriesField',
  'chartBubble',
] as const

function isChartElement(type: string, options: Record<string, unknown>): boolean {
  if (type.endsWith('Chart')) return true
  return CHART_OPTION_KEYS.some(key => key in options)
}

function normalizeFilename(raw?: string, templateName?: string): string {
  const base = (raw?.trim() || templateName?.trim() || 'print-document').replace(/[\\/:*?"<>|]/g, '_')
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`
}

/** 模板声明的首个字体族：system-fallback 下空 fontFamily 的默认族。 */
function firstTemplateFontFamily(template: ExportInput['template']): string | undefined {
  const items = Array.isArray(template) ? template : [template]
  for (const item of items) {
    const pages = Array.isArray(item?.pages) && item.pages.length > 0 ? item.pages : [item]
    for (const page of pages) {
      const family = page?.fonts?.find((font: PrintFontDeclaration) => typeof font?.family === 'string' && font.family.trim())?.family
      if (family) return family.trim()
    }
  }
  return undefined
}

/** 注入实测 iframe 的根字体族：空 fontFamily 元素的测量字体与绘制字体保持一致。 */
function defaultFontRootCss(family: string | undefined): string {
  if (!family) return ''
  const escaped = escapeCssString(family)
  return `.print-page, .print-sheet { font-family: "${escaped}", ${FALLBACK_FONT_STACK.join(', ')}; }`
}

function parseWeightNum(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw === 'string') {
    const l = raw.trim().toLowerCase()
    if (l === 'bold' || l === 'bolder') return 700
    const n = Number(l)
    if (Number.isFinite(n) && n > 0) return n
  }
  return 400
}

function collectRequestedFonts(pages: readonly PrintTemplateData[]): FontUsageRequest[] {
  const out: FontUsageRequest[] = []
  const push = (family?: unknown, weight?: unknown, style?: unknown) => {
    if (typeof family !== 'string' || !family.trim()) return
    const s: 'normal' | 'italic' = style === 'italic' || style === 'oblique' ? 'italic' : 'normal'
    out.push({ family: family.trim(), weight: parseWeightNum(weight), style: s })
  }

  const scanElements = (els?: readonly PrintTemplateElement[]) => {
    for (const el of els ?? []) {
      const o = (el.options ?? {}) as Record<string, any>
      if (o.visible === false) continue
      const type = String(el.type ?? (el as any).printElementType?.type ?? '')
      if (type === 'table') {
        const defFam = o.tableDefaultFontFamily ?? o.fontFamily
        push(defFam, o.fontWeight, o.fontStyle)
        for (const row of o.tableRows ?? []) {
          for (const cell of row?.cells ?? []) {
            if (!cell || cell.merged) continue
            push(cell.fontFamily ?? defFam, cell.fontWeight ?? o.fontWeight, cell.fontStyle ?? o.fontStyle)
          }
        }
      } else {
        push(o.fontFamily, o.fontWeight, o.fontStyle)
      }
    }
  }

  for (const page of pages) {
    scanElements(page.header?.elements)
    scanElements(page.elements)
    scanElements(page.footer?.elements)
  }
  return out
}

function combineHostPagesHtml(pages: ReadonlyArray<{ html?: string }>): string {
  const htmls = pages.map(p => p.html?.trim() ?? '').filter(Boolean)
  if (htmls.length === 0) return ''
  if (htmls.length === 1) {
    const one = htmls[0]!
    if (/<html\b|<!doctype\b/i.test(one)) return one
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>${one}</body></html>`
  }

  // 多页独立 HTML 文档合并为一个文档，保留首个文档的 <head> 样式与所有页面主体
  const firstHeadMatch = htmls[0]!.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)
  const headInner = firstHeadMatch ? firstHeadMatch[1]! : '<meta charset="UTF-8">'
  const bodies = htmls.map(h => {
    const m = h.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)
    return m ? m[1]! : h
  })
  return `<!DOCTYPE html><html><head>${headInner}</head><body>${bodies.join('\n')}</body></html>`
}

interface CoreFallbackArtifact {
  html: string
  pageSizesMm: Array<{ widthMm: number; heightMm: number }>
  boundPages: Array<{
    bound: PrintTemplateData
    layouts: PageLayout[]
    widthMm: number
    heightMm: number
  }>
}

function renderViaCoreFallback(
  template: PrintTemplateData | MultiPageTemplateData,
  data: Record<string, unknown>,
  options: PdfExportOptions,
): CoreFallbackArtifact {
  const templates = normalizeTemplate(template)
  const htmlParts: string[] = []
  const pageSizesMm: Array<{ widthMm: number; heightMm: number }> = []
  const boundPages: CoreFallbackArtifact['boundPages'] = []

  for (const tpl of templates) {
    const bound = bindData(tpl, data, options.baseUrl, options.fontBaseUrl)
    const measured = new Map<string, { id: string; measuredHeight: number; measuredRowHeights?: number[]; repeatHeaderHeight?: number }>()
    for (const el of bound.elements ?? []) {
      const opts = (el.options ?? {}) as Record<string, any>
      const renderRows = Array.isArray(opts._renderRows) ? (opts._renderRows as Array<{ height?: number }>) : undefined
      if (renderRows && renderRows.length > 0) {
        const measuredRowHeights = renderRows.map(r => Math.max(4, Number(r.height ?? 8)))
        const repeatStart = Number(opts._repeatHeaderStart ?? 0)
        const repeatCount = Number(opts._repeatHeaderCount ?? 0)
        measured.set(el.id, {
          id: el.id,
          measuredHeight: measuredRowHeights.reduce((s, h) => s + h, 0),
          measuredRowHeights,
          repeatHeaderHeight: measuredRowHeights
            .slice(repeatStart, repeatStart + repeatCount)
            .reduce((s, h) => s + h, 0),
        })
      } else {
        measured.set(el.id, { id: el.id, measuredHeight: Math.max(1, Number(opts.height ?? 10)) })
      }
    }
    const layouts = paginate(bound, measured)
    const paper = getPaperDimensions(bound)
    const html = generateHtml(bound, layouts, data, {
      codeRenderer: options.codeRenderer,
      baseUrl: options.baseUrl,
    })
    htmlParts.push(html)
    for (let i = 0; i < layouts.length; i++) {
      pageSizesMm.push({ widthMm: paper.width, heightMm: paper.height })
    }
    boundPages.push({ bound, layouts, widthMm: paper.width, heightMm: paper.height })
  }

  return {
    html: combineHostPagesHtml(htmlParts.map(html => ({ html }))),
    pageSizesMm,
    boundPages,
  }
}

/**
 * 纯 Node 无 DOM 环境回退：根据 core 绑定与分页后的模板结构直接生成 ProbedPage[]，
 * 与浏览器 DOM 实测共用同一份 drawProbedPages 与严格字体注册表。
 */
function buildNodeFallbackPages(
  artifact: CoreFallbackArtifact,
  options: PdfExportOptions,
  emitWarning: (w: PdfExportWarning) => void,
): ProbedPage[] {
  const out: ProbedPage[] = []
  let globalPageIndex = 0
  const warnedChartIds = new Set<string>()

  for (const item of artifact.boundPages) {
    const { bound, layouts, widthMm, heightMm } = item
    const margins = bound.margins ?? { top: 0, right: 0, bottom: 0, left: 0 }
    const headerH = bound.header?.height ?? 0
    const footerH = bound.footer?.height ?? 0
    const elMap = new Map<string, PrintTemplateElement>()
    for (const el of bound.elements ?? []) elMap.set(el.id, el)

    const pushElementCommands = (
      el: PrintTemplateElement,
      offsetXMm: number,
      offsetYMm: number,
      commands: DrawCommand[],
      pageIndex: number,
    ) => {
      const o = (el.options ?? {}) as Record<string, any>
      if (o.visible === false) return
      const type = String(el.type ?? (el as any).printElementType?.type ?? '')
      const xMm = offsetXMm + Number(o.left ?? 0)
      const yMm = offsetYMm + Number(o.top ?? 0)
      const wMm = Number(o.width ?? 0)
      const hMm = Number(o.height ?? 0)
      const opacity = typeof o.opacity === 'number' ? o.opacity : 1
      const rotationDeg = typeof o.rotation === 'number' ? o.rotation : undefined

      if (isChartElement(type, o)) {
        // 插件已注册时用同一 SSR 渲染器产出 SVG，再走矢量命令；未注册才告警丢弃
        let svg: string | undefined
        try {
          const markup = getElementPlugin(type)?.render?.html?.({
            type,
            ...o,
            widthMm: wMm,
            heightMm: hMm,
            fontFamily: o.fontFamily,
            key: `node-fallback:${el.id}`,
          })
          svg = typeof markup === 'string' ? /<svg[\s\S]*?<\/svg>/i.exec(markup)?.[0] : undefined
        } catch {
          svg = undefined
        }
        if (svg) {
          commands.push({
            kind: 'svg',
            svgHtml: svg,
            xMm,
            yMm,
            widthMm: wMm,
            heightMm: hMm,
            fontFamily: typeof o.fontFamily === 'string' ? o.fontFamily : undefined,
            opacity,
            rotationDeg,
            elementId: el.id,
          })
          return
        }
        if (!warnedChartIds.has(el.id)) {
          warnedChartIds.add(el.id)
          emitWarning({
            code: 'CHART_UNSUPPORTED',
            elementId: el.id,
            elementType: type,
            pageIndex,
            message: t('export-pdf.warning.chartUnsupported', { id: el.id }),
          })
        }
        return
      }

      if (type === 'hline' || type === 'vline' || type === 'rect' || type === 'oval') {
        const bw = Number(o.borderWidth ?? (type === 'rect' || type === 'oval' ? 1 : 0.75))
        const bs = String(o.borderStyle ?? 'solid')
        const bc = parseCssColor(o.borderColor) ?? { r: 0.2, g: 0.2, b: 0.2, a: 1 }
        const edge: ProbedBorderEdge = { widthPt: bw, style: bs, color: bc }
        const borders: Partial<Record<'top' | 'right' | 'bottom' | 'left', ProbedBorderEdge>> =
          type === 'hline'
            ? { top: edge }
            : type === 'vline'
              ? { left: edge }
              : { top: edge, right: edge, bottom: edge, left: edge }
        commands.push({
          kind: 'rect',
          xMm,
          yMm,
          widthMm: type === 'vline' ? 0 : wMm,
          heightMm: type === 'hline' ? 0 : hMm,
          fillColor: parseCssColor(o.backgroundColor),
          borders,
          opacity,
          rotationDeg,
          elementId: el.id,
        })
        return
      }

      if (type === 'image') {
        const src = String(o.src ?? o.formatter ?? o.testData ?? '').trim()
        if (src) {
          commands.push({
            kind: 'image',
            src,
            xMm,
            yMm,
            widthMm: wMm,
            heightMm: hMm,
            objectFit: 'contain',
            opacity,
            rotationDeg,
            elementId: el.id,
          })
        }
        return
      }

      if (type === 'barcode' || type === 'qrcode') {
        const value = String(o.formatter ?? o.testData ?? '').trim()
        const isQr = type === 'qrcode'
        // 二维码新外观（与 html-generator 同口径）：背景铺满元素盒、内容内边距收缩码区、
        // 码值文本按 qrShowText/qrTextPosition 上图下码或上码下图；条形码保持原行为
        let codeX = xMm
        let codeY = yMm
        let codeW = wMm
        let codeH = hMm
        if (isQr) {
          const bg = parseCssColor(o.backgroundColor)
          if (bg) {
            commands.push({
              kind: 'rect',
              xMm,
              yMm,
              widthMm: wMm,
              heightMm: hMm,
              fillColor: bg,
              opacity,
              rotationDeg,
              elementId: el.id,
            })
          }
          const pad = resolveContentPadding(o)
          codeX = xMm + pad.left
          codeY = yMm + pad.top
          codeW = Math.max(0, wMm - pad.left - pad.right)
          codeH = Math.max(0, hMm - pad.top - pad.bottom)
          if (o.qrShowText === true) {
            const fontSizePt = typeof o.fontSize === 'number' ? o.fontSize : QR_TEXT_DEFAULT_FONT_SIZE_PT
            const textH = Math.min(codeH, ptToMm(fontSizePt) * 1.2)
            const isBottom = o.qrTextPosition === 'bottom'
            const truncated = truncateTextToWidthMm(value, codeW, fontSizePt).text
            const textW = estimateTextWidthMm(truncated, fontSizePt)
            commands.push({
              kind: 'textLine',
              text: truncated,
              xMm: codeX + Math.max(0, (codeW - textW) / 2),
              yMm: isBottom ? codeY + codeH - textH : codeY,
              widthMm: codeW,
              heightMm: textH,
              fontFamily: String(o.fontFamily ?? ''),
              fontSizePt,
              fontWeight: 400,
              fontStyle: 'normal',
              color: parseCssColor(resolveQrForegroundColor(o.qrForegroundColor) ?? QR_FOREGROUND_COLOR_DEFAULT)
                ?? { r: 0, g: 0, b: 0, a: 1 },
              opacity,
              rotationDeg,
              elementId: el.id,
            })
            if (isBottom) codeH = Math.max(0, codeH - textH)
            else { codeY += textH; codeH = Math.max(0, codeH - textH) }
          }
        }
        if (value && options.codeRenderer) {
          try {
            const svg = options.codeRenderer.render(value, type, o as any)
            if (svg && svg.includes('<svg')) {
              // 二维码按正方形码面在码区内 contain 居中（与 img object-fit:contain 同口径）
              const size = isQr ? Math.min(codeW, codeH) : 0
              commands.push({
                kind: 'svg',
                svgHtml: svg,
                xMm: isQr ? codeX + (codeW - size) / 2 : xMm,
                yMm: isQr ? codeY + (codeH - size) / 2 : yMm,
                widthMm: isQr ? size : wMm,
                heightMm: isQr ? size : hMm,
                fontFamily: typeof o.fontFamily === 'string' ? o.fontFamily : undefined,
                opacity,
                rotationDeg,
                elementId: el.id,
              })
              return
            }
          } catch (err) {
            emitWarning({
              code: 'CODE_RENDER_FAILED',
              elementId: el.id,
              elementType: type,
              pageIndex,
              error: err instanceof Error ? err.message : String(err),
              message: `码值元素（${el.id}）渲染失败：${err instanceof Error ? err.message : String(err)}`,
            })
          }
        }
        if (value) {
          commands.push({
            kind: 'textLine',
            text: value,
            xMm: isQr ? codeX : xMm,
            yMm: isQr ? codeY : yMm,
            widthMm: isQr ? codeW : wMm,
            heightMm: isQr ? codeH : hMm,
            fontFamily: String(o.fontFamily ?? ''),
            fontSizePt: Number(o.fontSize ?? 10),
            fontWeight: parseWeightNum(o.fontWeight),
            fontStyle: o.fontStyle === 'italic' ? 'italic' : 'normal',
            color: parseCssColor(o.color) ?? { r: 0.2, g: 0.2, b: 0.2, a: 1 },
            opacity,
            rotationDeg,
            elementId: el.id,
          })
        }
        return
      }

      if (type === 'table') {
        const colWidths: number[] = Array.isArray(o.tableColWidths) ? o.tableColWidths : []
        const rows: any[] = Array.isArray(o.tableRows) ? o.tableRows : []
        const defFam = String(o.tableDefaultFontFamily ?? o.fontFamily ?? '')
        const defSize = Number(o.tableDefaultFontSize ?? o.fontSize ?? 10)
        const defColor = parseCssColor(o.tableDefaultColor ?? o.color) ?? { r: 0.2, g: 0.2, b: 0.2, a: 1 }
        const defPad = Number(o.tableDefaultPadding ?? 1)
        let curY = yMm
        for (const row of rows) {
          const rh = Number(row?.height ?? 8)
          let curX = xMm
          const cells: any[] = Array.isArray(row?.cells) ? row.cells : []
          for (let ci = 0; ci < cells.length; ci++) {
            const cw = Number(colWidths[ci] ?? 20)
            const cell = cells[ci]
            if (cell && !cell.merged) {
              const spanCols = Math.max(1, Number(cell.colspan ?? 1))
              const cellW = colWidths.slice(ci, ci + spanCols).reduce((s, v) => s + Number(v || 0), 0) || cw
              const edge: ProbedBorderEdge = {
                widthPt: 0.75,
                style: 'solid',
                color: { r: 0.8, g: 0.8, b: 0.8, a: 1 },
              }
              commands.push({
                kind: 'rect',
                xMm: curX,
                yMm: curY,
                widthMm: cellW,
                heightMm: rh,
                fillColor: parseCssColor(cell.backgroundColor),
                borders: { top: edge, right: edge, bottom: edge, left: edge },
                opacity,
                elementId: el.id,
              })
              const txt = String(cell.formatter ?? cell.content ?? '').trim()
              if (txt) {
                commands.push({
                  kind: 'textLine',
                  text: txt,
                  xMm: curX + defPad,
                  yMm: curY + defPad,
                  widthMm: Math.max(0, cellW - defPad * 2),
                  heightMm: Math.max(0, rh - defPad * 2),
                  fontFamily: String(cell.fontFamily ?? defFam),
                  fontSizePt: Number(cell.fittedFontSize ?? cell.fontSize ?? defSize),
                  fontWeight: parseWeightNum(cell.fontWeight ?? o.fontWeight),
                  fontStyle: cell.fontStyle === 'italic' ? 'italic' : 'normal',
                  color: parseCssColor(cell.color) ?? defColor,
                  opacity,
                  elementId: el.id,
                })
              }
            }
            curX += cw
          }
          curY += rh
        }
        return
      }

      // 文本 / 长文本 / 页码 / 流式列表
      const fill = parseCssColor(o.backgroundColor)
      if (fill) {
        commands.push({
          kind: 'rect',
          xMm,
          yMm,
          widthMm: wMm,
          heightMm: hMm,
          fillColor: fill,
          opacity,
          rotationDeg,
          elementId: el.id,
        })
      }

      const rawText = String(o.formatter ?? o.testData ?? o.title ?? '')
        .replace(/\{pageIndex\}/g, String(pageIndex + 1))
        .replace(/\{totalPages\}/g, String(layouts.length))
      const lines = rawText.split(/\r?\n/).filter(l => l.trim().length > 0)
      const fontSizePt = Number(o._fitFontSize ?? o.fontSize ?? 12)
      const lineStepMm = Number(o.lineHeight ? ptToMm(o.lineHeight) : ptToMm(fontSizePt) * 1.35)
      for (let li = 0; li < lines.length; li++) {
        commands.push({
          kind: 'textLine',
          text: lines[li]!,
          xMm,
          yMm: yMm + li * lineStepMm,
          widthMm: wMm,
          heightMm: lineStepMm,
          fontFamily: String(o.fontFamily ?? ''),
          fontSizePt,
          fontWeight: parseWeightNum(o.fontWeight),
          fontStyle: o.fontStyle === 'italic' ? 'italic' : 'normal',
          color: parseCssColor(o.color) ?? { r: 0.2, g: 0.2, b: 0.2, a: 1 },
          textDecoration: typeof o.textDecoration === 'string' ? o.textDecoration : undefined,
          opacity,
          rotationDeg,
          elementId: el.id,
        })
      }
    }

    for (const layout of layouts) {
      const pageIndex = globalPageIndex++
      const commands: DrawCommand[] = []

      for (const hEl of bound.header?.elements ?? []) {
        pushElementCommands(hEl, margins.left, margins.top, commands, pageIndex)
      }

      const contentTopMm = margins.top + headerH
      for (const sec of layout.sections) {
        const el = elMap.get(sec.elementId)
        if (!el) continue
        const topOverride = sec.renderTop !== undefined ? sec.renderTop - Number((el.options as any)?.top ?? 0) : 0
        pushElementCommands(el, margins.left, contentTopMm + topOverride, commands, pageIndex)
      }

      const footerTopMm = heightMm - margins.bottom - footerH
      for (const fEl of bound.footer?.elements ?? []) {
        pushElementCommands(fEl, margins.left, footerTopMm, commands, pageIndex)
      }

      out.push({ pageIndex, widthMm, heightMm, commands })
    }
  }

  return out
}

/**
 * 纯前端矢量 PDF 导出主入口：
 * 1. 执行严格字体声明校验（缺声明/无在线 URL/字体栈一律抛 PdfFontValidationError，不产出半成品 PDF）
 * 2. 优先复用宿主传入的 input.pages[].html，仅当 pages 为空时回退 core 渲染（绝不重复渲染）
 * 3. 若宿主提供 options.htmlToPdf，在字体校验通过后直接接管 HTML→PDF
 * 4. 拉取并子集嵌入已声明的在线字体，将同一份字节以 @font-face 注入离屏 iframe 实测布局，再矢量落盘
 */
export async function exportToPdf(
  input: ExportInput,
  options: PdfExportOptions = {},
): Promise<PdfExportResult> {
  const warnings: PdfExportWarning[] = []
  const emitWarning = (w: PdfExportWarning) => {
    warnings.push(w)
    options.onWarning?.(w)
  }

  const template = input.template
  const effectiveFontBaseUrl = options.fontBaseUrl ?? options.baseUrl
  const hostFontDecls = buildHostFontDeclarations(options.fonts)
  // 缺省保持 online-only，确保三端一致；系统字体回退必须由调用方显式开启。
  const fontPolicy = options.fontPolicy ?? 'online-only'
  const defaultFontFamily =
    options.defaultFontFamily ??
    (fontPolicy === 'system-fallback' ? firstTemplateFontFamily(template) : undefined)
  const installedSystemFonts =
    fontPolicy === 'system-fallback' && options.systemFontProvider?.listFamilies
      ? await options.systemFontProvider.listFamilies()
      : undefined
  // 默认族若嵌入许可受限（如 macOS PingFang SC 为 fsType=4），继续挑选可嵌入的本机字体，
  // 保证测量字体与最终绘制字体一致
  const embeddableDefault =
    fontPolicy === 'system-fallback'
      ? await resolveEmbeddableSystemFontFamily(options.systemFontProvider, installedSystemFonts ?? [], defaultFontFamily)
      : undefined
  const effectiveDefaultFontFamily = embeddableDefault?.family ?? defaultFontFamily

  // 1. 强校验字体声明（无论是否走 htmlToPdf 钩子均执行）
  const fontIssues = collectFontIssues(template, {
    hostFonts: hostFontDecls,
    fontBaseUrl: effectiveFontBaseUrl,
    strictWeights: options.strictWeights,
    fontPolicy,
    availableSystemFonts: installedSystemFonts,
    defaultFontFamily: effectiveDefaultFontFamily,
  })

  const blockingIssues = fontIssues.filter(isBlockingFontIssue)
  if (blockingIssues.length > 0) {
    throw new PdfFontValidationError(blockingIssues)
  }

  for (const issue of fontIssues) {
    if (
      issue.code === 'FONT_WEIGHT_MISSING' ||
      issue.code === 'FONT_ALIAS_CONFLICT' ||
      issue.code === 'FONT_SYSTEM_FALLBACK'
    ) {
      emitWarning({
        code: issue.code,
        fontFamily: issue.fontFamily,
        elementId: issue.elementId,
        pageIndex: issue.pageIndex,
        message: issue.message,
      })
    }
  }

  // 2. 优先复用宿主已渲染的 pages[].html，缺省才回退 core
  const templates = normalizeTemplate(template)
  const hasHostHtml =
    Array.isArray(input.pages) &&
    input.pages.length > 0 &&
    input.pages.some(p => typeof p.html === 'string' && p.html.trim().length > 0)

  let html = ''
  let pageSizesMm: Array<{ widthMm: number; heightMm: number }> = []
  let fallbackArtifact: CoreFallbackArtifact | undefined

  const hasDom = typeof document !== 'undefined' && Boolean(document.body)

  if (hasHostHtml) {
    // 优先直接复用宿主已渲染的 HTML，绝不重复执行 core HTML 渲染管线
    html = combineHostPagesHtml(input.pages)
    const defaultPaper = getPaperDimensions(templates[0]!)
    pageSizesMm = input.pages.map(p => ({
      widthMm: typeof p.widthMm === 'number' && p.widthMm > 0 ? p.widthMm : defaultPaper.width,
      heightMm: typeof p.heightMm === 'number' && p.heightMm > 0 ? p.heightMm : defaultPaper.height,
    }))
  } else if (hasDom) {
    // 浏览器环境且宿主未传 HTML：复用 @worm-print-platform/core/browser 的两遍实测 HTML 管线，
    // 保证与预览/打印走同一套分页、自动缩小、连续纸测高与码值渲染，不另起炉灶。
    try {
      const browserCore = await import('@worm-print-platform/core/browser')
      const rendered = await browserCore.renderHtmlPages(
        template,
        (input.printData ?? {}) as Record<string, unknown>,
        options.baseUrl,
        options.codeRenderer ?? browserCore.browserCodeRenderer,
        { fontBaseUrl: options.fontBaseUrl, fontPolicy, installedFontFamilies: installedSystemFonts },
      )
      html = rendered.html
      pageSizesMm = Array.from({ length: rendered.pageCount }, (_, idx) => {
        const paper = rendered.pagePaperMm?.[idx] ?? rendered.paperMm
        return { widthMm: paper.width, heightMm: paper.height }
      })
    } catch {
      // 无完整浏览器布局引擎的轻量 DOM 环境（如 happy-dom）回退到 core 同构管线
      fallbackArtifact = renderViaCoreFallback(
        template,
        (input.printData ?? {}) as Record<string, unknown>,
        options,
      )
      html = fallbackArtifact.html
      pageSizesMm = fallbackArtifact.pageSizesMm
    }
  } else {
    fallbackArtifact = renderViaCoreFallback(
      template,
      (input.printData ?? {}) as Record<string, unknown>,
      options,
    )
    html = fallbackArtifact.html
    pageSizesMm = fallbackArtifact.pageSizesMm
  }

  const filename = normalizeFilename(options.filename, templates[0]?.name)

  // 3. 可选 htmlToPdf 引擎钩子短路
  if (typeof options.htmlToPdf === 'function') {
    const raw = await options.htmlToPdf({ html, pageSizesMm, template })
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw)
    const copy = new Uint8Array(bytes.byteLength)
    copy.set(bytes)
    return {
      filename,
      blob: new Blob([copy], { type: 'application/pdf' }),
      pageCount: pageSizesMm.length,
      pageSizesMm,
      warnings,
    }
  }

  // 4. 加载并子集嵌入已声明的在线字体（无任何内置字体兜底、不借用其他家族字体）
  const pdfDoc = await PDFDocument.create()
  if (options.title) pdfDoc.setTitle(options.title)
  if (options.author) pdfDoc.setAuthor(options.author)

  const tplFonts: PrintFontDeclaration[] =
    templates.length > 1 ? mergeFontDeclarations(templates) : (templates[0]?.fonts ?? [])
  const mergedDeclarations = mergeHostAndTemplateFonts(tplFonts, hostFontDecls)
  const requestedFonts = collectRequestedFonts(templates)

  const fontRegistry = await PdfFontRegistry.load(
    pdfDoc,
    mergedDeclarations,
    requestedFonts,
    {
      baseUrl: options.baseUrl,
      fontBaseUrl: options.fontBaseUrl,
      fonts: options.fonts,
      fontLoader: options.fontLoader,
      strictGlyphs: options.strictGlyphs,
      fontPolicy,
      systemFontProvider: options.systemFontProvider,
      defaultFontFamily: effectiveDefaultFontFamily,
    },
    emitWarning,
  )

  // 5. 浏览器环境走隐藏 iframe DOM 实测布局；纯 Node 无 DOM 环境走结构化回退
  let probedPages: ProbedPage[] = []

  if (hasDom) {
    const { css: iframeFontCss, revoke } = fontRegistry.buildIframeFontFaceCss()
    const measureFontCss = [iframeFontCss, defaultFontRootCss(effectiveDefaultFontFamily)].filter(Boolean).join('\n')
    const maxWidthMm = pageSizesMm.length > 0 ? Math.max(...pageSizesMm.map(p => p.widthMm)) : 210
    let cleanupIframe: (() => void) | undefined
    try {
      const mounted = await mountHiddenIframe(html, maxWidthMm, measureFontCss)
      cleanupIframe = mounted.cleanup
      probedPages = probeDocument(mounted.doc, {
        pagePaperMm: pageSizesMm,
        emitWarning,
      })
    } finally {
      cleanupIframe?.()
      revoke()
    }
  } else {
    const artifact =
      fallbackArtifact ??
      renderViaCoreFallback(template, (input.printData ?? {}) as Record<string, unknown>, options)
    probedPages = buildNodeFallbackPages(artifact, options, emitWarning)
  }

  // 6. 矢量落盘（支持 crop 与 a4-tile）
  const outPageSizesMm = await drawProbedPages(pdfDoc, probedPages, fontRegistry, {
    layoutMode: options.layoutMode ?? 'crop',
    tileGapMm: options.tileGapMm ?? 4,
    showCropMarks: options.showCropMarks !== false,
    chunkBudgetMs: options.chunkBudgetMs ?? 16,
    baseUrl: options.baseUrl,
    emitWarning,
  })

  const bytes = await pdfDoc.save({ useObjectStreams: false })
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return {
    filename,
    blob: new Blob([copy], { type: 'application/pdf' }),
    pageCount: outPageSizesMm.length,
    pageSizesMm: outPageSizesMm,
    warnings,
  }
}
