import { strToU8, zipSync, type Zippable } from 'fflate'
import {
  bindData,
  collectFontIssues,
  composeContinuousHeight,
  escapeCssString,
  FALLBACK_FONT_STACK,
  generateHtml,
  getElementPlugin,
  getPaperDimensions,
  isBlockingFontIssue,
  isCheckboxSizeOverridden,
  isCheckedValue,
  isContinuousPaper,
  isSfntEmbeddingAllowed,
  mergeFontDeclarations,
  mergeHostAndTemplateFonts,
  normalizeFontQuery,
  normalizeTemplate,
  paginate,
  pickDefaultSystemFontFamily,
  resolveCheckboxBoxSizeFromOptions,
  resolveCheckboxGeometry,
  resolveCheckboxLabelLayout,
  resolveCheckboxSvgSpec,
  resolveContentPadding,
  normalizeAutoWidthLabel,
  normalizeFontWeight,
  elementBorderSideMm,
  truncateTextToWidthMm,
  estimateTextWidthMm,
  QR_FOREGROUND_COLOR_DEFAULT,
  QR_TEXT_DEFAULT_FONT_SIZE_PT,
  resolveQrForegroundColor,
  resolveEmbeddableSystemFontFamily,
  resolveFontDeclaration,
  selectNearestFontFile,
  type ExportInput,
  type FontIssue,
  type MultiPageTemplateData,
  type PageLayout,
  type PrintFontDeclaration,
  type PrintTemplateData,
  type PrintTemplateElement,
} from '@worm-print-platform/core'
import { t } from '@worm-print-platform/core/i18n'
import { fitImageRect, pixelsToMm } from '@worm-print-platform/core'
import {
  mountHiddenIframe,
  parseCssColor,
  probeDocument,
  type DrawCommand,
  type ProbedBorderEdge,
  type ProbedPage,
} from './dom-probe.js'
import {
  buildCenterRotationCtm,
  buildRotorObjectTransform,
  composeOfdCtm,
  buildDocumentResXml,
  buildDocumentXml,
  buildOfdRootXml,
  buildPageContentXml,
  buildPublicResXml,
  buildRoundedRectAbbreviatedData,
  buildSignaturesXml,
  estimateCharAdvancesMm,
  fmtMm,
  type OfdFontDef,
  type OfdMediaDef,
  type OfdPageModel,
  type OfdPageObject,
} from './ofd-xml.js'
import { svgToOfdObjects } from './svg-vector.js'
import { parseTtfCmap, type TtfCmapChecker } from './ttf-cmap.js'
import {
  OfdFontValidationError,
  type OfdExportOptions,
  type OfdExportResult,
  type OfdExportWarning,
  type OfdFontAsset,
  type OfdFontIssue,
} from './types.js'
import { ptToMm } from './units.js'
import { readImagePixelSize } from './image-size.js'

const OFD_MIME = 'application/ofd'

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
  const base = (raw?.trim() || templateName?.trim() || 'document').replace(/[\\/:*?"<>|]/g, '_')
  return base.toLowerCase().endsWith('.ofd') ? base : `${base}.ofd`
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

function toUint8Array(data: Uint8Array | ArrayBuffer): Uint8Array {
  return data instanceof Uint8Array ? data : new Uint8Array(data)
}

function decodeBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'))
  }
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
  }
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)
}

export function resolveFontUrl(url: string, fontBaseUrl?: string, baseUrl?: string): string {
  const trimmed = url.trim()
  if (/^https?:\/\/|^data:|^blob:/i.test(trimmed)) return trimmed
  const base = (fontBaseUrl ?? baseUrl ?? '').trim()
  if (!base) return trimmed
  try {
    return new URL(trimmed, base.endsWith('/') ? base : `${base}/`).toString()
  } catch {
    return trimmed
  }
}

async function defaultFetchFontBytes(url: string): Promise<Uint8Array | null> {
  if (/^data:/i.test(url)) {
    const comma = url.indexOf(',')
    if (comma < 0) return null
    const header = url.slice(0, comma)
    const body = url.slice(comma + 1)
    return /;base64/i.test(header) ? decodeBase64(body) : new TextEncoder().encode(decodeURIComponent(body))
  }
  if (typeof fetch !== 'function') return null
  const resp = await fetch(url)
  if (!resp.ok) throw new Error(`HTTP ${resp.status} ${resp.statusText || ''}`.trim())
  return new Uint8Array(await resp.arrayBuffer())
}

function normalizeHostFontAsset(raw: Uint8Array | ArrayBuffer | OfdFontAsset): OfdFontAsset {
  if (raw instanceof Uint8Array || raw instanceof ArrayBuffer) {
    return { bytes: toUint8Array(raw), format: 'ttf' }
  }
  return { ...raw, bytes: toUint8Array(raw.bytes) }
}

function buildHostFontDeclarations(
  hostFonts?: Record<string, Uint8Array | ArrayBuffer | OfdFontAsset>,
): PrintFontDeclaration[] {
  if (!hostFonts) return []
  const out: PrintFontDeclaration[] = []
  for (const [family, raw] of Object.entries(hostFonts)) {
    const trimmed = family.trim()
    if (!trimmed || !raw) continue
    const asset = normalizeHostFontAsset(raw)
    if (asset.bytes.byteLength === 0) continue
    out.push({
      family: trimmed,
      files: [{ url: 'data:font/ttf;base64,HOST_INJECTED', weight: 400, style: 'normal' }],
    })
  }
  return out
}

interface LoadedOfdFont {
  def: OfdFontDef
  bytes: Uint8Array
  supportedChars?: ReadonlySet<string>
  cmapChecker?: TtfCmapChecker | null
}

class OfdResourceContext {
  private nextId = 1
  readonly fonts: OfdFontDef[] = []
  readonly medias: OfdMediaDef[] = []
  readonly resFiles: Record<string, Uint8Array> = {}
  private readonly loadedByKey = new Map<string, LoadedOfdFont>()
  private readonly declarations: readonly PrintFontDeclaration[]
  private readonly warnedGlyphKeys = new Set<string>()
  private readonly mediaCache = new Map<string, { kind: 'image'; def: OfdMediaDef } | { kind: 'svg'; svgHtml: string } | null>()
  /** system-fallback 下缺失字体优先回落的默认族 */
  private defaultFamily?: string

  constructor(declarations: readonly PrintFontDeclaration[]) {
    this.declarations = declarations
  }

  /** 指定缺失字体优先回落的系统默认族（需已注册到 loadedByKey 才生效） */
  setDefaultFamily(family?: string): void {
    this.defaultFamily = family
  }

  allocId(): number {
    return this.nextId++
  }

  get maxUnitId(): number {
    return this.nextId - 1
  }

  registerLoadedFont(family: string, asset: OfdFontAsset): LoadedOfdFont {
    const key = normalizeFontQuery(family)
    const existing = this.loadedByKey.get(key)
    if (existing) return existing

    const id = this.allocId()
    const ext = asset.format ?? 'ttf'
    const fontFile = `font_${id}.${ext}`
    this.resFiles[`Doc_0/Res/${fontFile}`] = asset.bytes
    const def: OfdFontDef = { id, fontName: family, familyName: family, fontFile }
    this.fonts.push(def)
    const cmapChecker = asset.supportedChars ? null : parseTtfCmap(asset.bytes)
    const entry: LoadedOfdFont = { def, bytes: asset.bytes, supportedChars: asset.supportedChars, cmapChecker }
    this.loadedByKey.set(key, entry)
    return entry
  }

  addImage(bytes: Uint8Array, format: 'png' | 'jpeg'): OfdMediaDef {
    const id = this.allocId()
    const ext = format === 'jpeg' ? 'jpg' : 'png'
    const mediaFile = `img_${id}.${ext}`
    this.resFiles[`Doc_0/Res/${mediaFile}`] = bytes
    const size = readImagePixelSize(bytes, format)
    const def: OfdMediaDef = {
      id,
      format: format === 'jpeg' ? 'JPG' : 'PNG',
      mediaFile,
      widthPx: size?.width,
      heightPx: size?.height,
    }
    this.medias.push(def)
    return def
  }

  async decodeImageOrSvg(
    rawSrc: string,
    baseUrl?: string,
  ): Promise<{ kind: 'image'; def: OfdMediaDef } | { kind: 'svg'; svgHtml: string } | null> {
    const key = rawSrc.trim()
    if (!key) return null
    if (this.mediaCache.has(key)) return this.mediaCache.get(key)!

    let result: { kind: 'image'; def: OfdMediaDef } | { kind: 'svg'; svgHtml: string } | null = null
    try {
      if (/^data:image\/svg\+xml/i.test(key)) {
        const comma = key.indexOf(',')
        if (comma >= 0) {
          const header = key.slice(0, comma)
          const body = key.slice(comma + 1)
          const svgHtml = /;base64/i.test(header)
            ? new TextDecoder().decode(decodeBase64(body))
            : decodeURIComponent(body)
          result = { kind: 'svg', svgHtml }
        }
      } else if (/^data:image\/(png|jpe?g)/i.test(key)) {
        const comma = key.indexOf(',')
        if (comma >= 0) {
          const header = key.slice(0, comma).toLowerCase()
          const bytes = decodeBase64(key.slice(comma + 1))
          const def = this.addImage(bytes, header.includes('png') ? 'png' : 'jpeg')
          result = { kind: 'image', def }
        }
      } else if (typeof fetch === 'function') {
        const url = resolveFontUrl(key, undefined, baseUrl)
        if (/^https?:\/\//i.test(url)) {
          const resp = await fetch(url)
          if (resp.ok) {
            const ct = (resp.headers.get('content-type') ?? '').toLowerCase()
            const buf = new Uint8Array(await resp.arrayBuffer())
            if (ct.includes('svg')) {
              result = { kind: 'svg', svgHtml: new TextDecoder().decode(buf) }
            } else if (ct.includes('png') || (buf[0] === 0x89 && buf[1] === 0x50)) {
              result = { kind: 'image', def: this.addImage(buf, 'png') }
            } else if (ct.includes('jpeg') || ct.includes('jpg') || (buf[0] === 0xff && buf[1] === 0xd8)) {
              result = { kind: 'image', def: this.addImage(buf, 'jpeg') }
            }
          }
        }
      }
    } catch {
      result = null
    }
    this.mediaCache.set(key, result)
    return result
  }

  resolveFontForDraw(
    rawFamily: string | undefined,
    text: string,
    ctx: { elementId?: string; pageIndex: number },
    options: OfdExportOptions,
    emitWarning: (w: OfdExportWarning) => void,
  ): number {
    const cleaned = (rawFamily ?? '').split(',')[0]?.replace(/^["']|["']$/g, '').trim() ?? ''
    const decl = resolveFontDeclaration(cleaned, this.declarations)
    const canonical = decl?.family ?? cleaned
    let entry = this.loadedByKey.get(normalizeFontQuery(canonical))
    if (!entry && this.defaultFamily) {
      // system-fallback：缺失字体优先回落到系统默认族，避免误用文档中其他已加载字体
      entry = this.loadedByKey.get(normalizeFontQuery(this.defaultFamily))
    }
    if (!entry) {
      // SVG <text font-family="monospace"> 兜底使用文档内已嵌入的首个声明字体（不虚构未声明字体）
      entry = this.loadedByKey.values().next().value
    }
    if (!entry) {
      throw new OfdFontValidationError([
        {
          code: 'FONT_UNDECLARED',
          severity: 'error',
          fontFamily: cleaned || undefined,
          elementId: ctx.elementId,
          pageIndex: ctx.pageIndex,
          message: `绘制 OFD 文本时未找到已声明且已嵌入的字体「${cleaned || '(未指定)'}」`,
        },
      ])
    }

    const missing = new Set<string>()
    if (options.fontGlyphChecker) {
      for (const ch of options.fontGlyphChecker(entry.def.familyName, text)) missing.add(ch)
    } else if (entry.supportedChars) {
      for (const ch of Array.from(text)) {
        if (!/\s/.test(ch) && !entry.supportedChars.has(ch)) missing.add(ch)
      }
    } else if (entry.cmapChecker) {
      for (const ch of Array.from(text)) {
        if (/\s/.test(ch)) continue
        const cp = ch.codePointAt(0)
        if (cp !== undefined && !entry.cmapChecker.hasCodePoint(cp)) missing.add(ch)
      }
    }

    if (missing.size > 0) {
      const list = [...missing]
      const msg = `字体「${entry.def.familyName}」缺少字形（${list.length} 个字符，如：${list.slice(0, 8).join('')}）`
      if (options.strictGlyphs) {
        throw new OfdFontValidationError([
          {
            code: 'FONT_GLYPH_MISSING',
            severity: 'error',
            fontFamily: entry.def.familyName,
            elementId: ctx.elementId,
            pageIndex: ctx.pageIndex,
            message: msg,
          },
        ])
      }
      const warnKey = `${entry.def.familyName}|${ctx.elementId ?? ''}|${list.join('')}`
      if (!this.warnedGlyphKeys.has(warnKey)) {
        this.warnedGlyphKeys.add(warnKey)
        emitWarning({
          code: 'MISSING_GLYPH',
          fontFamily: entry.def.familyName,
          missingChars: list,
          elementId: ctx.elementId,
          pageIndex: ctx.pageIndex,
          message: msg,
        })
      }
    }

    return entry.def.id
  }

  buildIframeFontFaceCss(): { css: string; revoke: () => void } {
    const rules: string[] = []
    const blobUrls: string[] = []
    const canBlob = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof Blob !== 'undefined'

    for (const entry of this.loadedByKey.values()) {
      let srcUrl: string
      if (canBlob) {
        const copy = new Uint8Array(entry.bytes.byteLength)
        copy.set(entry.bytes)
        const u = URL.createObjectURL(new Blob([copy], { type: 'font/ttf' }))
        blobUrls.push(u)
        srcUrl = u
      } else {
        srcUrl = `data:font/ttf;base64,${bytesToBase64(entry.bytes)}`
      }
      const safeFam = escapeCssString(entry.def.familyName)
      rules.push(`@font-face{font-family:"${safeFam}";src:url("${srcUrl}");font-display:block;}`)
    }

    return {
      css: rules.join('\n'),
      revoke: () => {
        for (const u of blobUrls) {
          try { URL.revokeObjectURL(u) } catch { /* ignore */ }
        }
      },
    }
  }
}

function combineHostPagesHtml(pages: ReadonlyArray<{ html?: string }>): string {
  const htmls = pages.map(p => p.html?.trim() ?? '').filter(Boolean)
  if (htmls.length === 0) return ''
  if (htmls.length === 1) {
    const one = htmls[0]!
    if (/<html\b|<!doctype\b/i.test(one)) return one
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>${one}</body></html>`
  }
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
  boundPages: Array<{ bound: PrintTemplateData; layouts: PageLayout[]; widthMm: number; heightMm: number }>
}

function renderViaCoreFallback(
  template: PrintTemplateData | MultiPageTemplateData,
  data: Record<string, unknown>,
  options: OfdExportOptions,
): CoreFallbackArtifact {
  const templates = normalizeTemplate(template)
  const htmlParts: string[] = []
  const pageSizesMm: Array<{ widthMm: number; heightMm: number }> = []
  const boundPages: CoreFallbackArtifact['boundPages'] = []

  for (const tpl of templates) {
    const bound = bindData(tpl, data, options.baseUrl, options.fontBaseUrl)
    const measured = new Map<string, { id: string; measuredHeight: number; measuredRowHeights?: number[]; repeatHeaderHeight?: number }>()
    for (const el of bound.elements ?? []) {
      const o = (el.options ?? {}) as Record<string, any>
      const renderRows = Array.isArray(o._renderRows) ? (o._renderRows as Array<{ height?: number }>) : undefined
      if (renderRows && renderRows.length > 0) {
        const measuredRowHeights = renderRows.map(r => Math.max(4, Number(r.height ?? 8)))
        const repeatStart = Number(o._repeatHeaderStart ?? 0)
        const repeatCount = Number(o._repeatHeaderCount ?? 0)
        measured.set(el.id, {
          id: el.id,
          measuredHeight: measuredRowHeights.reduce((s, h) => s + h, 0),
          measuredRowHeights,
          repeatHeaderHeight: measuredRowHeights
            .slice(repeatStart, repeatStart + repeatCount)
            .reduce((s, h) => s + h, 0),
        })
      } else {
        measured.set(el.id, { id: el.id, measuredHeight: Math.max(1, Number(o.height ?? 10)) })
      }
    }
    const layouts = paginate(bound, measured)
    const paper = getPaperDimensions(bound)
    const continuous = isContinuousPaper(bound)
    const pageHeightMm = continuous
      ? composeContinuousHeight(
          bound,
          bound.elements.reduce((m, el) => Math.max(m, Number((el.options as any)?.top ?? 0) + Number((el.options as any)?.height ?? 0)), 0),
        )
      : paper.height
    const html = generateHtml(bound, layouts, data, {
      codeRenderer: options.codeRenderer,
      pageHeightMm: continuous ? pageHeightMm : undefined,
      baseUrl: options.baseUrl,
    })
    htmlParts.push(html)
    for (let i = 0; i < layouts.length; i++) {
      pageSizesMm.push({ widthMm: paper.width, heightMm: pageHeightMm })
    }
    boundPages.push({ bound, layouts, widthMm: paper.width, heightMm: pageHeightMm })
  }

  return {
    html: combineHostPagesHtml(htmlParts.map(html => ({ html }))),
    pageSizesMm,
    boundPages,
  }
}

function buildNodeFallbackPages(
  artifact: CoreFallbackArtifact,
  options: OfdExportOptions,
  emitWarning: (w: OfdExportWarning) => void,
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

    const pushEl = (el: PrintTemplateElement, ox: number, oy: number, commands: DrawCommand[], pageIndex: number) => {
      const o = (el.options ?? {}) as Record<string, any>
      if (o.visible === false) return
      const type = String(el.type ?? (el as any).printElementType?.type ?? '')
      const xMm = ox + Number(o.left ?? 0)
      const yMm = oy + Number(o.top ?? 0)
      const wMm = Number(o.width ?? 0)
      const hMm = Number(o.height ?? 0)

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
            kind: 'svg', svgHtml: svg, xMm, yMm, widthMm: wMm, heightMm: hMm,
            fontFamily: typeof o.fontFamily === 'string' ? o.fontFamily : undefined,
            opacity: 1, elementId: el.id,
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
            message: t('export-ofd.warning.chartUnsupported', { id: el.id }),
          })
        }
        return
      }

      if (type === 'hline' || type === 'vline' || type === 'rect' || type === 'oval') {
        const bw = Number(o.borderWidth ?? o.lineWidth ?? (type === 'rect' || type === 'oval' ? 1 : 0.75))
        const bc = parseCssColor(o.borderColor) ?? { r: 51, g: 51, b: 51, a: 1 }
        const edge: ProbedBorderEdge = { widthPt: bw, style: String(o.borderStyle ?? 'solid'), color: bc }
        const borders: Partial<Record<'top' | 'right' | 'bottom' | 'left', ProbedBorderEdge>> =
          type === 'hline' ? { top: edge } : type === 'vline' ? { left: edge } : { top: edge, right: edge, bottom: edge, left: edge }
        commands.push({
          kind: 'rect', xMm, yMm,
          widthMm: type === 'vline' ? 0 : wMm,
          heightMm: type === 'hline' ? 0 : hMm,
          fillColor: parseCssColor(o.backgroundColor),
          borders, opacity: 1, elementId: el.id,
        })
        return
      }


      if (type === 'checkboxLabel') {
        const rawLabel = String(o.formatter ?? o.testData ?? '')
        const label = o.autoWidth === true ? normalizeAutoWidthLabel(rawLabel) : rawLabel
        const isEmpty = label.trim() === ''
        // 内容盒：内边距 + 元素边框落在元素框内（border-box，与 HTML 出纸同口径，§6.3）
        const padding = resolveContentPadding(o)
        const borderLeft = o.autoWidth === true ? elementBorderSideMm(o, 'left') : 0
        const borderRight = o.autoWidth === true ? elementBorderSideMm(o, 'right') : 0
        const borderTop = o.autoWidth === true ? elementBorderSideMm(o, 'top') : 0
        const borderBottom = o.autoWidth === true ? elementBorderSideMm(o, 'bottom') : 0
        const cx = xMm + borderLeft + padding.left
        const cy = yMm + borderTop + padding.top
        const cw = Math.max(0, wMm - borderLeft - borderRight - padding.left - padding.right)
        const ch = Math.max(0, hMm - borderTop - borderBottom - padding.top - padding.bottom)
        // 边长走 core 单点：显式 mm > 跟随字号 > 旧口径，三端一致
        const boxEdgeMm = resolveCheckboxBoxSizeFromOptions(isEmpty ? 'box' : 'label', o).edgeMm
        const layout = isEmpty ? undefined : resolveCheckboxLabelLayout({
          width: cw, height: ch, label,
          labelGap: typeof o.labelGap === 'number' ? o.labelGap : undefined,
          labelPosition: o.labelPosition === 'right' ? 'right' : 'left',
          boxEdgeMm,
        })
        // 纯方框未显式改尺寸时方框即内容盒；设了内边距就下沉到内容盒内
        const boxW = layout ? layout.boxSize : (isCheckboxSizeOverridden(o) ? boxEdgeMm : cw)
        const boxH = layout ? layout.boxSize : (isCheckboxSizeOverridden(o) ? boxEdgeMm : ch)
        const boxX = layout && layout.order[0] === 'label' ? cx + cw - boxW : cx
        const boxY = cy + (ch - boxH) / 2
        const bw = Number(o.boxBorderWidth ?? 0.75)
        const bc = parseCssColor(o.boxBorderColor) ?? { r: 51, g: 51, b: 51, a: 1 }
        const hasBorder = String(o.boxBorderStyle ?? 'solid') !== 'none' && Number.isFinite(bw) && bw > 0
        const edge: ProbedBorderEdge = { widthPt: bw, style: String(o.boxBorderStyle ?? 'solid'), color: bc }
        // 元素背景铺整个元素盒（与 HTML 出纸同口径）；方框背景只画在正方形上
        const elementFill = parseCssColor(o.backgroundColor)
        if (elementFill) {
          commands.push({
            kind: 'rect', xMm, yMm, widthMm: wMm, heightMm: hMm,
            fillColor: elementFill, opacity: 1, elementId: el.id,
          })
        }
        const boxFill = parseCssColor(o.boxBackgroundColor)
        if (hasBorder || boxFill) {
          commands.push({
            kind: 'rect', xMm: boxX, yMm: boxY, widthMm: boxW, heightMm: boxH,
            fillColor: boxFill,
            borders: hasBorder ? { top: edge, right: edge, bottom: edge, left: edge } : undefined,
            opacity: 1, elementId: el.id,
          })
        }
        const geometry = resolveCheckboxGeometry({
          variant: layout ? 'label' : 'box',
          width: cw, height: ch,
          // 标签模式方框恒为 core 解析出的正方形；纯方框模式仅显式改过尺寸时按边长收窄
          boxEdgeMm: layout ? layout.boxSize : (isCheckboxSizeOverridden(o) ? boxEdgeMm : undefined),
          checkedPadding: typeof o.checkedPadding === 'number' ? o.checkedPadding : 0.6,
          checkedLineWidth: typeof o.checkedLineWidth === 'number' ? o.checkedLineWidth : 0.6,
        })
        if (geometry.ok && isCheckedValue(o.checked)) {
          const spec = resolveCheckboxSvgSpec({
            checkedStyle: o.checkedStyle, checkedColor: o.checkedColor, strokeWidth: geometry.strokeWidth,
          })
          const inner = spec.kind === 'rect'
            ? `<rect x="0" y="0" width="100" height="100" fill="${spec.fill}"></rect>`
            : `<path d="${spec.d}" fill="none" stroke="${spec.stroke}" stroke-width="${spec.strokeWidth}" stroke-linecap="round"></path>`
          const svg = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" width="${geometry.sizeMm}" height="${geometry.sizeMm}">${inner}</svg>`
          commands.push({
            kind: 'svg', svgHtml: svg,
            xMm: boxX + (boxW - geometry.sizeMm) / 2,
            yMm: boxY + (boxH - geometry.sizeMm) / 2,
            widthMm: geometry.sizeMm, heightMm: geometry.sizeMm,
            opacity: 1, elementId: el.id,
          })
        }
        if (layout) {
          const weight = normalizeFontWeight(o.fontWeight)
          const visible = o.autoWidth === true
            ? truncateTextToWidthMm(label, layout.labelWidth, Number(o.fontSize ?? 12), {
                bold: weight >= 600,
                letterSpacingPt: typeof o.letterSpacing === 'number' && Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0,
              }).text
            : label
          commands.push({
            kind: 'textLine', text: visible,
            xMm: layout.order[0] === 'box' ? boxX + boxW + layout.gap : cx,
            yMm: cy, widthMm: layout.labelWidth, heightMm: ch,
            fontFamily: String(o.fontFamily ?? ''), fontSizePt: Number(o.fontSize ?? 12),
            fontWeight: weight,
            color: parseCssColor(o.color) ?? { r: 51, g: 51, b: 51, a: 1 },
            opacity: 1, elementId: el.id,
          })
        }
        return
      }

      if (type === 'image') {
        const src = String(o.src ?? o.formatter ?? o.testData ?? '').trim()
        if (src) commands.push({ kind: 'image', src, xMm, yMm, widthMm: wMm, heightMm: hMm, opacity: 1, elementId: el.id })
        return
      }

      if (type === 'barcode' || type === 'qrcode') {
        const val = String(o.formatter ?? o.testData ?? '').trim()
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
              kind: 'rect', xMm, yMm, widthMm: wMm, heightMm: hMm,
              fillColor: bg, opacity: 1, elementId: el.id,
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
            const truncated = truncateTextToWidthMm(val, codeW, fontSizePt).text
            const textW = estimateTextWidthMm(truncated, fontSizePt)
            commands.push({
              kind: 'textLine', text: truncated,
              xMm: codeX + Math.max(0, (codeW - textW) / 2),
              yMm: isBottom ? codeY + codeH - textH : codeY,
              widthMm: codeW, heightMm: textH,
              fontFamily: String(o.fontFamily ?? ''), fontSizePt, fontWeight: 400,
              color: parseCssColor(resolveQrForegroundColor(o.qrForegroundColor) ?? QR_FOREGROUND_COLOR_DEFAULT)
                ?? { r: 0, g: 0, b: 0, a: 1 },
              opacity: 1, elementId: el.id,
            })
            if (isBottom) codeH = Math.max(0, codeH - textH)
            else { codeY += textH; codeH = Math.max(0, codeH - textH) }
          }
        }
        if (val && options.codeRenderer) {
          try {
            const svg = options.codeRenderer.render(val, type, o as any)
            if (svg && svg.includes('<svg')) {
              // 二维码按正方形码面在码区内 contain 居中（与 img object-fit:contain 同口径）
              const size = isQr ? Math.min(codeW, codeH) : 0
              commands.push({
                kind: 'svg', svgHtml: svg,
                xMm: isQr ? codeX + (codeW - size) / 2 : xMm,
                yMm: isQr ? codeY + (codeH - size) / 2 : yMm,
                widthMm: isQr ? size : wMm, heightMm: isQr ? size : hMm,
                fontFamily: typeof o.fontFamily === 'string' ? o.fontFamily : undefined,
                opacity: 1, elementId: el.id,
              })
              return
            }
          } catch { /* fall through to text */ }
        }
        if (val) {
          commands.push({
            kind: 'textLine', text: val,
            xMm: isQr ? codeX : xMm, yMm: isQr ? codeY : yMm,
            widthMm: isQr ? codeW : wMm, heightMm: isQr ? codeH : hMm,
            fontFamily: String(o.fontFamily ?? ''), fontSizePt: Number(o.fontSize ?? 10),
            fontWeight: 400, color: parseCssColor(o.color) ?? { r: 51, g: 51, b: 51, a: 1 },
            opacity: 1, elementId: el.id,
          })
        }
        return
      }

      if (type === 'table') {
        const colWidths: number[] = Array.isArray(o.tableColWidths) ? o.tableColWidths : []
        const rows: any[] = Array.isArray(o._renderRows ?? o.tableRows) ? (o._renderRows ?? o.tableRows) : []
        const defFam = String(o.tableDefaultFontFamily ?? o.fontFamily ?? '')
        const defSize = Number(o.tableDefaultFontSize ?? o.fontSize ?? 10)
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
              const edge: ProbedBorderEdge = { widthPt: 0.75, style: 'solid', color: { r: 204, g: 204, b: 204, a: 1 } }
              commands.push({
                kind: 'rect', xMm: curX, yMm: curY, widthMm: cellW, heightMm: rh,
                fillColor: parseCssColor(cell.backgroundColor),
                borders: { top: edge, right: edge, bottom: edge, left: edge },
                opacity: 1, elementId: el.id,
              })
              const txt = String(cell.content ?? cell.formatter ?? '').trim()
              if (txt) {
                commands.push({
                  kind: 'textLine', text: txt, xMm: curX + defPad, yMm: curY + defPad,
                  widthMm: Math.max(0, cellW - defPad * 2), heightMm: Math.max(0, rh - defPad * 2),
                  fontFamily: String(cell.fontFamily ?? defFam),
                  fontSizePt: Number(cell.fittedFontSize ?? cell.fontSize ?? defSize),
                  fontWeight: cell.fontWeight === 'bold' ? 700 : 400,
                  color: parseCssColor(cell.color) ?? { r: 51, g: 51, b: 51, a: 1 },
                  opacity: 1, elementId: el.id,
                })
              }
            }
            curX += cw
          }
          curY += rh
        }
        return
      }

      const rawText = String(o.formatter ?? o.testData ?? o.title ?? '')
        .replace(/\{pageIndex\}/g, String(pageIndex + 1))
        .replace(/\{totalPages\}/g, String(layouts.length))
      const textAuto = type === 'text' && o.autoWidth === true
      // 自动模式：内容归一化为单行（空内容保持原多行分支）；非自动逐字不变（§6.3）
      const normalizedLabel = textAuto ? normalizeAutoWidthLabel(rawText) : rawText
      const lines = (textAuto && normalizedLabel ? [normalizedLabel] : rawText.split(/\r?\n/)).filter(l => l.trim().length > 0)
      const fontSizePt = Number(o._fitFontSize ?? o.fontSize ?? 12)
      const stepMm = ptToMm(fontSizePt) * 1.35
      // 文本内容内边距：只对支持该字段的 text/longText 生效，换行与行盒都在内容盒内起排
      const textPadding = type === 'text' || type === 'longText' ? resolveContentPadding(o) : undefined
      const bLeft = textAuto ? elementBorderSideMm(o, 'left') : 0
      const bRight = textAuto ? elementBorderSideMm(o, 'right') : 0
      const bTop = textAuto ? elementBorderSideMm(o, 'top') : 0
      const contentX = xMm + bLeft + (textPadding?.left ?? 0)
      const contentY = yMm + bTop + (textPadding?.top ?? 0)
      const contentWidth = Math.max(0, wMm - bLeft - bRight - (textPadding?.left ?? 0) - (textPadding?.right ?? 0))
      const weight = normalizeFontWeight(o.fontWeight)
      for (let li = 0; li < lines.length; li++) {
        const visible = textAuto
          ? truncateTextToWidthMm(lines[li]!, contentWidth, fontSizePt, {
              bold: weight >= 600,
              letterSpacingPt: typeof o.letterSpacing === 'number' && Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0,
            }).text
          : lines[li]!
        commands.push({
          kind: 'textLine', text: visible, xMm: contentX, yMm: contentY + li * stepMm,
          widthMm: contentWidth, heightMm: stepMm, fontFamily: String(o.fontFamily ?? ''),
          fontSizePt, fontWeight: weight,
          color: parseCssColor(o.color) ?? { r: 51, g: 51, b: 51, a: 1 },
          opacity: 1, elementId: el.id,
        })
      }
    }

    for (const layout of layouts) {
      const pageIndex = globalPageIndex++
      const commands: DrawCommand[] = []
      for (const hEl of bound.header?.elements ?? []) pushEl(hEl, margins.left, margins.top, commands, pageIndex)
      const contentTop = margins.top + headerH
      for (const sec of layout.sections) {
        const el = elMap.get(sec.elementId)
        if (!el) continue
        const topOffset = sec.renderTop !== undefined ? sec.renderTop - Number((el.options as any)?.top ?? 0) : 0
        pushEl(el, margins.left, contentTop + topOffset, commands, pageIndex)
      }
      const footerTop = heightMm - margins.bottom - footerH
      for (const fEl of bound.footer?.elements ?? []) pushEl(fEl, margins.left, footerTop, commands, pageIndex)
      out.push({ pageIndex, widthMm, heightMm, commands })
    }
  }

  return out
}

async function renderProbedPageToOfdObjects(
  page: ProbedPage,
  resCtx: OfdResourceContext,
  options: OfdExportOptions,
  emitWarning: (w: OfdExportWarning) => void,
): Promise<OfdPageObject[]> {
  const objects: OfdPageObject[] = []

  const borderDashPattern = (style: string, lineWidthMm: number): number[] | undefined => {
    const lw = Math.max(0.25, lineWidthMm)
    if (style === 'dashed') return [lw * 3, lw * 2]
    if (style === 'dotted') return [lw, lw * 1.6]
    return undefined
  }
  const toOfdAlpha = (opacity: number): number | undefined =>
    opacity < 0.999 ? Math.max(0, Math.min(255, Math.round(opacity * 255))) : undefined

  for (const cmd of page.commands) {
    const alpha = toOfdAlpha(cmd.opacity)
    if (cmd.kind === 'rect') {
      const rectPathData = buildRoundedRectAbbreviatedData(cmd.widthMm, cmd.heightMm, cmd.borderRadiusMm ?? 0)
      const rectCtm = cmd.rotationDeg ? buildCenterRotationCtm(cmd.rotationDeg, cmd.widthMm, cmd.heightMm) : undefined
      if (cmd.fillColor && cmd.widthMm > 0 && cmd.heightMm > 0) {
        objects.push({
          kind: 'path',
          id: resCtx.allocId(),
          boundary: [cmd.xMm, cmd.yMm, cmd.widthMm, cmd.heightMm],
          abbreviatedData: rectPathData,
          fill: true,
          stroke: false,
          fillColorRgb: [cmd.fillColor.r, cmd.fillColor.g, cmd.fillColor.b],
          ctm: rectCtm,
          alpha,
        })
      }
      if (cmd.borders) {
        const b = cmd.borders
        const uniformRect =
          cmd.widthMm > 0 &&
          cmd.heightMm > 0 &&
          b.top &&
          b.right &&
          b.bottom &&
          b.left &&
          b.top.style === b.right.style &&
          b.top.style === b.bottom.style &&
          b.top.style === b.left.style &&
          b.top.widthPt === b.right.widthPt &&
          b.top.widthPt === b.bottom.widthPt &&
          b.top.widthPt === b.left.widthPt &&
          b.top.color.r === b.right.color.r &&
          b.top.color.g === b.right.color.g &&
          b.top.color.b === b.right.color.b &&
          b.top.color.r === b.bottom.color.r &&
          b.top.color.g === b.bottom.color.g &&
          b.top.color.b === b.bottom.color.b &&
          b.top.color.r === b.left.color.r &&
          b.top.color.g === b.left.color.g &&
          b.top.color.b === b.left.color.b

        if (uniformRect) {
          const lwMm = ptToMm(b.top!.widthPt)
          objects.push({
            kind: 'path',
            id: resCtx.allocId(),
            boundary: [cmd.xMm, cmd.yMm, cmd.widthMm, cmd.heightMm],
            abbreviatedData: rectPathData,
            lineWidthMm: lwMm,
            dashPatternMm: borderDashPattern(b.top!.style, lwMm),
            stroke: true,
            fill: false,
            strokeColorRgb: [b.top!.color.r, b.top!.color.g, b.top!.color.b],
            ctm: rectCtm,
            alpha,
          })
        } else {
          const pushLine = (x1: number, y1: number, x2: number, y2: number, edge: ProbedBorderEdge) => {
            const minX = Math.min(x1, x2)
            const minY = Math.min(y1, y2)
            const bw = Math.max(0.1, Math.abs(x2 - x1))
            const bh = Math.max(0.1, Math.abs(y2 - y1))
            const lwMm = ptToMm(edge.widthPt)
            objects.push({
              kind: 'path',
              id: resCtx.allocId(),
              boundary: [minX, minY, bw, bh],
              abbreviatedData: `M ${fmtMm(x1 - minX)} ${fmtMm(y1 - minY)} L ${fmtMm(x2 - minX)} ${fmtMm(y2 - minY)}`,
              lineWidthMm: lwMm,
              dashPatternMm: borderDashPattern(edge.style, lwMm),
              stroke: true,
              fill: false,
              strokeColorRgb: [edge.color.r, edge.color.g, edge.color.b],
              alpha,
            })
          }
          if (b.top) pushLine(cmd.xMm, cmd.yMm, cmd.xMm + cmd.widthMm, cmd.yMm, b.top)
          if (b.bottom) pushLine(cmd.xMm, cmd.yMm + cmd.heightMm, cmd.xMm + cmd.widthMm, cmd.yMm + cmd.heightMm, b.bottom)
          if (b.left) pushLine(cmd.xMm, cmd.yMm, cmd.xMm, cmd.yMm + cmd.heightMm, b.left)
          if (b.right) pushLine(cmd.xMm + cmd.widthMm, cmd.yMm, cmd.xMm + cmd.widthMm, cmd.yMm + cmd.heightMm, b.right)
        }
      }
      continue
    }

    if (cmd.kind === 'textLine') {
      const fontId = resCtx.resolveFontForDraw(
        cmd.fontFamily,
        cmd.text,
        { elementId: cmd.elementId, pageIndex: page.pageIndex },
        options,
        emitWarning,
      )
      const sizeMm = ptToMm(cmd.fontSizePt)
      const bw = Math.max(cmd.widthMm, 1)
      const bh = Math.max(cmd.heightMm, sizeMm)
      const baselineMm = cmd.heightMm > 0 ? Math.min(cmd.heightMm * 0.82, sizeMm * 0.88) : sizeMm * 0.85
      const deltaX = cmd.charAdvancesMm && cmd.charAdvancesMm.length > 0
        ? cmd.charAdvancesMm
        : estimateCharAdvancesMm(cmd.text, sizeMm)
      objects.push({
        kind: 'text',
        id: resCtx.allocId(),
        boundary: [cmd.xMm, cmd.yMm, bw, bh],
        fontId,
        sizeMm,
        weight: cmd.fontWeight >= 600 ? cmd.fontWeight : undefined,
        fillColorRgb: [cmd.color.r, cmd.color.g, cmd.color.b],
        textX: 0,
        textY: baselineMm,
        text: cmd.text,
        deltaX,
        ctm: cmd.rotationDeg ? buildCenterRotationCtm(cmd.rotationDeg, bw, bh) : undefined,
        alpha,
      })
      continue
    }

    if (cmd.kind === 'svg') {
      const svgObjs = svgToOfdObjects(
        cmd.svgHtml,
        { xMm: cmd.xMm, yMm: cmd.yMm, widthMm: cmd.widthMm, heightMm: cmd.heightMm },
        () => resCtx.allocId(),
        (svgFam, text) => resCtx.resolveFontForDraw(svgFam || cmd.fontFamily, text, { elementId: cmd.elementId, pageIndex: page.pageIndex }, options, emitWarning),
      )
      objects.push(...svgObjs)
      continue
    }

    if (cmd.kind === 'image') {
      const media = await resCtx.decodeImageOrSvg(cmd.src, options.baseUrl)
      if (!media) {
        emitWarning({
          code: 'IMAGE_SKIPPED',
          elementId: cmd.elementId,
          pageIndex: page.pageIndex,
          message: `图片元素${cmd.elementId ? `（${cmd.elementId}）` : ''}无法解析为 PNG/JPEG/SVG，已跳过`,
        })
        continue
      }
      if (media.kind === 'svg') {
        const svgObjs = svgToOfdObjects(
          media.svgHtml,
          { xMm: cmd.xMm, yMm: cmd.yMm, widthMm: cmd.widthMm, heightMm: cmd.heightMm },
          () => resCtx.allocId(),
          (svgFam, text) => resCtx.resolveFontForDraw(svgFam || cmd.fontFamily, text, { elementId: cmd.elementId, pageIndex: page.pageIndex }, options, emitWarning),
        )
        objects.push(...svgObjs)
      } else {
        // 与浏览器打印的 object-fit / object-position 一致；OFD 无裁剪能力，溢出场景退化为 contain 并告警。
        const box = { boxWidth: cmd.widthMm, boxHeight: cmd.heightMm }
        const intrinsic = {
          imageWidth: pixelsToMm(media.def.widthPx ?? 0),
          imageHeight: pixelsToMm(media.def.heightPx ?? 0),
        }
        let fit = fitImageRect({
          ...box,
          ...intrinsic,
          fit: cmd.objectFit,
          objectPosition: cmd.objectPosition,
          scale: cmd.fitScale,
        })
        if (fit.clip) {
          emitWarning({
            code: 'IMAGE_FIT_APPROXIMATED',
            elementId: cmd.elementId,
            pageIndex: page.pageIndex,
            message: `图片元素${cmd.elementId ? `（${cmd.elementId}）` : ''}的 object-fit 需要裁剪，OFD 暂不支持，已按 contain 近似输出`,
          })
          fit = fitImageRect({ ...box, ...intrinsic, fit: 'contain' })
        }
        objects.push({
          kind: 'image',
          id: resCtx.allocId(),
          boundary: [cmd.xMm + fit.x, cmd.yMm + fit.y, fit.width, fit.height],
          resourceId: media.def.id,
          ctm: [fit.width, 0, 0, fit.height, 0, 0],
          alpha,
        })
      }
    }
  }

  // 出纸转子：对象已按设计稿坐标系探测，这里统一旋到出纸页面（与 export-pdf 的 rotorCtm 同口径）。
  if (page.rotor) {
    const { angle, designWidthMm, designHeightMm } = page.rotor
    for (const obj of objects) {
      const rotated = buildRotorObjectTransform(obj.boundary, angle, designWidthMm, designHeightMm)
      obj.boundary = rotated.boundary
      obj.ctm = obj.ctm ? composeOfdCtm(rotated.ctm, obj.ctm) : rotated.ctm
    }
  }

  return objects
}

/**
 * OFD（GB/T 33190）导出主入口（与 export-pdf 架构全面对齐）：
 * 1. 强校验字体声明（collectFontIssues → OfdFontValidationError）
 * 2. 优先复用宿主 input.pages[].html，浏览器缺省复用 core/browser renderHtmlPages，绝不二次渲染
 * 3. 加载并嵌入已声明的在线字体到 Doc_0/Res/，同源字节注入离屏 iframe 实测布局
 * 4. 输出标准 GB/T 33190 矢量 OFD 容器（支持整页位图回退与 SVG 条码/二维码矢量化）
 */
export async function exportToOfd(
  input: ExportInput,
  options: OfdExportOptions = {},
): Promise<OfdExportResult> {
  const warnings: OfdExportWarning[] = []
  const emitWarning = (w: OfdExportWarning) => {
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

  // 1. 严格字体声明校验（与 export-pdf 同口径）
  const fontIssues = collectFontIssues(template, {
    hostFonts: hostFontDecls,
    fontBaseUrl: effectiveFontBaseUrl,
    strictWeights: options.strictWeights,
    fontPolicy,
    availableSystemFonts: installedSystemFonts,
    defaultFontFamily: effectiveDefaultFontFamily,
  })
  const blocking = fontIssues.filter(isBlockingFontIssue)
  if (blocking.length > 0) {
    throw new OfdFontValidationError(blocking)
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

  const templates = normalizeTemplate(template)
  const hasDom = typeof document !== 'undefined' && Boolean(document.body)
  const hasHostHtml =
    Array.isArray(input.pages) &&
    input.pages.length > 0 &&
    input.pages.some(p => typeof p.html === 'string' && p.html.trim().length > 0)

  // 2. 优先复用宿主 HTML；浏览器缺省复用 core/browser renderHtmlPages；纯 Node 回退同构管线
  let html = ''
  let pageSizesMm: Array<{ widthMm: number; heightMm: number }> = []
  let fallbackArtifact: CoreFallbackArtifact | undefined

  if (hasHostHtml) {
    html = combineHostPagesHtml(input.pages)
    const defPaper = getPaperDimensions(templates[0]!)
    pageSizesMm = input.pages.map(p => ({
      widthMm: typeof p.widthMm === 'number' && p.widthMm > 0 ? p.widthMm : defPaper.width,
      heightMm: typeof p.heightMm === 'number' && p.heightMm > 0 ? p.heightMm : defPaper.height,
    }))
  } else if (hasDom) {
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
      fallbackArtifact = renderViaCoreFallback(template, (input.printData ?? {}) as Record<string, unknown>, options)
      html = fallbackArtifact.html
      pageSizesMm = fallbackArtifact.pageSizesMm
    }
  } else {
    fallbackArtifact = renderViaCoreFallback(template, (input.printData ?? {}) as Record<string, unknown>, options)
    html = fallbackArtifact.html
    pageSizesMm = fallbackArtifact.pageSizesMm
  }

  // 3. 加载并嵌入全部已声明字体
  const tplFonts = templates.length > 1 ? mergeFontDeclarations(templates) : (templates[0]?.fonts ?? [])
  const mergedDecls = mergeHostAndTemplateFonts(tplFonts, hostFontDecls)
  const resCtx = new OfdResourceContext(mergedDecls)

  const hostMap = new Map<string, OfdFontAsset>()
  for (const [k, v] of Object.entries(options.fonts ?? {})) {
    const key = normalizeFontQuery(k)
    if (key && v) hostMap.set(key, normalizeHostFontAsset(v))
  }

  const loadFailures: OfdFontIssue[] = []
  const systemFallback = fontPolicy === 'system-fallback'
  const provider = systemFallback ? options.systemFontProvider : undefined
  const installedFamilies = provider?.listFamilies ? await provider.listFamilies() : []
  const defaultFamily = systemFallback
    ? pickDefaultSystemFontFamily(installedFamilies, effectiveDefaultFontFamily)
    : undefined
  resCtx.setDefaultFamily(defaultFamily)
  const effectiveDecls: PrintFontDeclaration[] = [...mergedDecls]
  if (defaultFamily && !effectiveDecls.some(d => normalizeFontQuery(d.family) === normalizeFontQuery(defaultFamily))) {
    effectiveDecls.push({ family: defaultFamily })
  }
  for (const decl of effectiveDecls) {
    const normKey = normalizeFontQuery(decl.family)
    const hostAsset = hostMap.get(normKey)
    if (hostAsset) {
      resCtx.registerLoadedFont(decl.family, hostAsset)
      continue
    }
    const file = selectNearestFontFile(decl, 400, 'normal', effectiveFontBaseUrl)
    if (!file?.url?.trim()) {
      if (provider) {
        const match = await provider.load({ family: decl.family, weight: 400, style: 'normal' })
        if (match) {
          if (match.fsType !== undefined && !isSfntEmbeddingAllowed(match.fsType)) {
            loadFailures.push({
              code: 'FONT_EMBED_FORBIDDEN',
              severity: 'error',
              fontFamily: decl.family,
              message: t('export-ofd.warning.fontEmbedForbidden', {
                family: match.family,
                fsType: match.fsType,
              }),
            })
            continue
          }
          const format: 'ttf' | 'otf' = match.source && /\.otf$/i.test(match.source) ? 'otf' : 'ttf'
          resCtx.registerLoadedFont(decl.family, { bytes: match.bytes, format })
          if (normalizeFontQuery(match.family) !== normKey) {
            resCtx.registerLoadedFont(match.family, { bytes: match.bytes, format })
          }
          emitWarning({
            code: 'FONT_SYSTEM_FALLBACK',
            fontFamily: decl.family,
            message: t('export-ofd.warning.fontSystemFallback', {
              family: decl.family,
              match: match.family,
            }),
          })
        }
      }
      continue
    }
    const resolvedUrl = resolveFontUrl(file.url, options.fontBaseUrl, options.baseUrl)
    try {
      const raw = options.fontLoader
        ? await options.fontLoader(resolvedUrl, decl.family)
        : await defaultFetchFontBytes(resolvedUrl)
      if (!raw) throw new Error('返回空字节')
      const bytes = toUint8Array(raw)
      if (bytes.byteLength === 0) throw new Error('返回空字节')
      const format: 'ttf' | 'otf' = /\.otf(\?|$)/i.test(resolvedUrl) ? 'otf' : 'ttf'
      resCtx.registerLoadedFont(decl.family, { bytes, format })
    } catch (err) {
      loadFailures.push({
        code: 'FONT_LOAD_FAILED',
        severity: 'error',
        fontFamily: decl.family,
        message: `在线字体「${decl.family}」加载失败（${resolvedUrl}）：${err instanceof Error ? err.message : String(err)}`,
      })
    }
  }
  if (loadFailures.length > 0) {
    throw new OfdFontValidationError(loadFailures)
  }

  // 4. 整页位图模式 vs 矢量模式（DOM 实测 / Node 回退）
  const useBitmap = options.renderMode === 'bitmap' || options.fallbackToBitmap === true
  const ofdPages: OfdPageModel[] = []

  if (useBitmap) {
    for (let i = 0; i < pageSizesMm.length; i++) {
      const { widthMm, heightMm } = pageSizesMm[i]!
      const pageId = resCtx.allocId()
      const layerId = resCtx.allocId()
      const objects: OfdPageObject[] = []
      const payload = await options.renderPageToBitmap?.(
        input.pages?.[i] ?? { html, widthMm, heightMm },
        { pageIndex: i, widthMm, heightMm },
      )
      if (payload && payload.bytes.byteLength > 0) {
        const mediaDef = resCtx.addImage(payload.bytes, payload.format)
        objects.push({
          kind: 'image',
          id: resCtx.allocId(),
          boundary: [0, 0, widthMm, heightMm],
          resourceId: mediaDef.id,
          ctm: [widthMm, 0, 0, heightMm, 0, 0],
        })
        emitWarning({
          code: 'BITMAP_FALLBACK_USED',
          pageIndex: i,
          message: `第 ${i + 1} 页已使用整页位图回退模式`,
        })
      } else {
        emitWarning({
          code: 'BITMAP_RENDER_MISSING',
          pageIndex: i,
          message: `第 ${i + 1} 页开启了位图回退但未提供 renderPageToBitmap 回调或返回空图`,
        })
      }
      ofdPages.push({ id: pageId, index: i, widthMm, heightMm, layerId, objects })
    }
  } else {
    let probedPages: ProbedPage[] = []
    if (hasDom) {
      const { css: iframeFontCss, revoke } = resCtx.buildIframeFontFaceCss()
      const measureFontCss = [iframeFontCss, defaultFontRootCss(effectiveDefaultFontFamily)].filter(Boolean).join('\n')
      const maxW = pageSizesMm.length > 0 ? Math.max(...pageSizesMm.map(p => p.widthMm)) : 210
      let cleanupIframe: (() => void) | undefined
      try {
        const mounted = await mountHiddenIframe(html, maxW, measureFontCss)
        cleanupIframe = mounted.cleanup
        probedPages = probeDocument(mounted.doc, { pagePaperMm: pageSizesMm, emitWarning })
      } finally {
        cleanupIframe?.()
        revoke()
      }
    } else {
      const artifact = fallbackArtifact ?? renderViaCoreFallback(template, (input.printData ?? {}) as Record<string, unknown>, options)
      probedPages = buildNodeFallbackPages(artifact, options, emitWarning)
    }

    for (const p of probedPages) {
      const pageId = resCtx.allocId()
      const layerId = resCtx.allocId()
      const objects = await renderProbedPageToOfdObjects(p, resCtx, options, emitWarning)
      ofdPages.push({
        id: pageId,
        index: p.pageIndex,
        widthMm: p.widthMm,
        heightMm: p.heightMm,
        layerId,
        objects,
      })
    }
  }

  // 5. 打包标准 GB/T 33190 OFD ZIP 容器
  const includeSig = options.includeSignaturesManifest !== false
  const defWidthMm = ofdPages[0]?.widthMm ?? 210
  const defHeightMm = ofdPages[0]?.heightMm ?? 297
  const nowDate = new Date().toISOString().slice(0, 10)
  const docId = `worm-${Date.now().toString(16)}`

  const zipFiles: Zippable = {
    'OFD.xml': strToU8(buildOfdRootXml({
      docId,
      title: options.title ?? templates[0]?.name,
      author: options.author,
      creator: options.creator ?? 'worm-print-platform',
      creationDate: nowDate,
      hasSignatures: includeSig,
    })),
    'Doc_0/Document.xml': strToU8(buildDocumentXml(resCtx.maxUnitId, defWidthMm, defHeightMm, ofdPages)),
    'Doc_0/PublicRes.xml': strToU8(buildPublicResXml(resCtx.fonts)),
    'Doc_0/DocumentRes.xml': strToU8(buildDocumentResXml(resCtx.medias)),
  }
  if (includeSig) {
    zipFiles['Doc_0/Signs/Signatures.xml'] = strToU8(buildSignaturesXml())
  }
  for (const [path, bytes] of Object.entries(resCtx.resFiles)) {
    zipFiles[path] = bytes
  }
  for (const p of ofdPages) {
    zipFiles[`Doc_0/Pages/Page_${p.index}/Content.xml`] = strToU8(buildPageContentXml(p))
  }

  const zipped = zipSync(zipFiles, { level: 6 })
  const copy = new Uint8Array(zipped.byteLength)
  copy.set(zipped)

  return {
    filename: normalizeFilename(options.filename, templates[0]?.name),
    blob: new Blob([copy], { type: OFD_MIME }),
    pageCount: ofdPages.length,
    pageSizesMm: ofdPages.map(p => ({ widthMm: p.widthMm, heightMm: p.heightMm })),
    warnings,
  }
}
