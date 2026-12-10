import type { PDFDocument, PDFFont } from 'pdf-lib'
import { createPdfLibFontkit } from './fontkit-adapter.js'
import {
  normalizeFontQuery,
  resolveFontDeclaration,
  selectNearestFontFile,
  type PrintFontDeclaration,
  type PrintFontFile,
} from '@worm-print-platform/core'
import {
  PdfFontValidationError,
  type FontBytesLoader,
  type PdfExportWarning,
  type PdfFontIssue,
} from './types.js'

export interface LoadedFontEntry {
  family: string
  weight: number
  style: 'normal' | 'italic'
  url?: string
  bytes: Uint8Array
  pdfFont: PDFFont
}

export interface FontUsageRequest {
  family: string
  weight?: number
  style?: 'normal' | 'italic'
}

export interface LoadFontsOptions {
  baseUrl?: string
  fontBaseUrl?: string
  fonts?: Record<string, Uint8Array | ArrayBuffer>
  fontLoader?: FontBytesLoader
  strictGlyphs?: boolean
}

/** 将相对字体 URL 解析为绝对地址 */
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

function toUint8Array(data: Uint8Array | ArrayBuffer): Uint8Array {
  return data instanceof Uint8Array ? data : new Uint8Array(data)
}

async function defaultFetchFontBytes(url: string): Promise<Uint8Array | null> {
  if (/^data:/i.test(url)) {
    const commaIdx = url.indexOf(',')
    if (commaIdx < 0) return null
    const header = url.slice(0, commaIdx)
    const body = url.slice(commaIdx + 1)
    if (/;base64/i.test(header)) {
      if (typeof Buffer !== 'undefined') {
        return new Uint8Array(Buffer.from(body, 'base64'))
      }
      const bin = atob(body)
      const out = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
      return out
    }
    return new TextEncoder().encode(decodeURIComponent(body))
  }
  if (typeof fetch !== 'function') return null
  const resp = await fetch(url)
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} ${resp.statusText || ''}`.trim())
  }
  return new Uint8Array(await resp.arrayBuffer())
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

/** 构造宿主 options.fonts 对应的虚拟 PrintFontDeclaration（仅用于校验合并，真实字节直接走内存） */
export function buildHostFontDeclarations(
  hostBytes?: Record<string, Uint8Array | ArrayBuffer>,
): PrintFontDeclaration[] {
  if (!hostBytes) return []
  const out: PrintFontDeclaration[] = []
  for (const [family, data] of Object.entries(hostBytes)) {
    const trimmed = family.trim()
    if (!trimmed || !data) continue
    const bytes = toUint8Array(data)
    if (bytes.byteLength === 0) continue
    out.push({
      family: trimmed,
      files: [{ url: 'data:font/ttf;base64,HOST_INJECTED', weight: 400, style: 'normal' }],
    })
  }
  return out
}

export class PdfFontRegistry {
  private readonly declarations: readonly PrintFontDeclaration[]
  private readonly entries: LoadedFontEntry[] = []
  private readonly strictGlyphs: boolean
  private readonly warnedGlyphKeys = new Set<string>()
  private readonly emitWarning: (w: PdfExportWarning) => void

  private constructor(
    declarations: readonly PrintFontDeclaration[],
    entries: LoadedFontEntry[],
    strictGlyphs: boolean,
    emitWarning: (w: PdfExportWarning) => void,
  ) {
    this.declarations = declarations
    this.entries = entries
    this.strictGlyphs = strictGlyphs
    this.emitWarning = emitWarning
  }

  static async load(
    pdfDoc: PDFDocument,
    declarations: readonly PrintFontDeclaration[],
    requestedFamilies: readonly FontUsageRequest[],
    options: LoadFontsOptions,
    emitWarning: (w: PdfExportWarning) => void,
  ): Promise<PdfFontRegistry> {
    pdfDoc.registerFontkit(createPdfLibFontkit())

    const hostMap = new Map<string, Uint8Array>()
    for (const [k, v] of Object.entries(options.fonts ?? {})) {
      const key = normalizeFontQuery(k)
      if (key && v) hostMap.set(key, toUint8Array(v))
    }

    const effectiveBase = options.fontBaseUrl ?? options.baseUrl
    const entries: LoadedFontEntry[] = []
    const loadedKeys = new Set<string>()
    const failedIssues: PdfFontIssue[] = []

    const targets: Array<{ decl: PrintFontDeclaration; file?: PrintFontFile; weight: number; style: 'normal' | 'italic' }> = []
    const seenTargetKeys = new Set<string>()

    const addTarget = (decl: PrintFontDeclaration, weight: number, style: 'normal' | 'italic') => {
      const file = selectNearestFontFile(decl, weight, style, effectiveBase)
      const actualWeight = Number.isFinite(file?.weight) ? Number(file!.weight) : weight
      const actualStyle: 'normal' | 'italic' = file?.style === 'italic' ? 'italic' : style
      const key = `${normalizeFontQuery(decl.family)}|${actualWeight}|${actualStyle}`
      if (seenTargetKeys.has(key)) return
      seenTargetKeys.add(key)
      targets.push({ decl, file, weight: actualWeight, style: actualStyle })
    }

    for (const req of requestedFamilies) {
      const decl = resolveFontDeclaration(req.family, declarations)
      if (!decl) continue
      addTarget(decl, req.weight ?? 400, req.style ?? 'normal')
    }

    // 若模板未显式列出元素级请求，也至少预载所有已声明字体的默认字重
    if (targets.length === 0) {
      for (const decl of declarations) {
        addTarget(decl, 400, 'normal')
      }
    }

    for (const target of targets) {
      const canonical = target.decl.family
      const normKey = normalizeFontQuery(canonical)
      const dedupKey = `${normKey}|${target.weight}|${target.style}`
      if (loadedKeys.has(dedupKey)) continue
      loadedKeys.add(dedupKey)

      let bytes: Uint8Array | null = hostMap.get(normKey) ?? null
      let resolvedUrl: string | undefined

      if (!bytes) {
        const rawUrl = target.file?.url?.trim()
        if (!rawUrl) {
          failedIssues.push({
            code: 'FONT_NO_ONLINE_URL',
            severity: 'error',
            fontFamily: canonical,
            message: `字体「${canonical}」缺少可加载的在线 URL`,
          })
          continue
        }
        resolvedUrl = resolveFontUrl(rawUrl, options.fontBaseUrl, options.baseUrl)
        try {
          const loaded = options.fontLoader
            ? await options.fontLoader(resolvedUrl, canonical)
            : await defaultFetchFontBytes(resolvedUrl)
          if (loaded) bytes = toUint8Array(loaded)
        } catch (err) {
          failedIssues.push({
            code: 'FONT_LOAD_FAILED',
            severity: 'error',
            fontFamily: canonical,
            message: `在线字体「${canonical}」加载失败（${resolvedUrl}）：${err instanceof Error ? err.message : String(err)}`,
          })
          continue
        }
      }

      if (!bytes || bytes.byteLength === 0) {
        failedIssues.push({
          code: 'FONT_LOAD_FAILED',
          severity: 'error',
          fontFamily: canonical,
          message: `在线字体「${canonical}」返回空字节（${resolvedUrl ?? 'host-bytes'}）`,
        })
        continue
      }

      try {
        const pdfFont = await pdfDoc.embedFont(bytes, { subset: true })
        entries.push({
          family: canonical,
          weight: target.weight,
          style: target.style,
          url: resolvedUrl,
          bytes,
          pdfFont,
        })
      } catch (err) {
        failedIssues.push({
          code: 'FONT_LOAD_FAILED',
          severity: 'error',
          fontFamily: canonical,
          message: `字体「${canonical}」嵌入 PDF 失败（可能为 CFF-OTF 或损坏文件）：${err instanceof Error ? err.message : String(err)}`,
        })
      }
    }

    if (failedIssues.length > 0) {
      throw new PdfFontValidationError(failedIssues)
    }

    return new PdfFontRegistry(declarations, entries, options.strictGlyphs === true, emitWarning)
  }

  /** 按 family（含 aliases）、weight、style 解析已嵌入字体；绝不借用其他家族字体 */
  resolveForDraw(
    family: string,
    weight = 400,
    style: 'normal' | 'italic' = 'normal',
  ): LoadedFontEntry {
    const cleaned = family.split(',')[0]?.replace(/^["']|["']$/g, '').trim() ?? ''
    const decl = resolveFontDeclaration(cleaned, this.declarations)
    const canonical = decl?.family ?? cleaned
    const key = normalizeFontQuery(canonical)

    const sameFamily = this.entries.filter(e => normalizeFontQuery(e.family) === key)
    if (sameFamily.length === 0) {
      throw new PdfFontValidationError([
        {
          code: 'FONT_UNDECLARED',
          severity: 'error',
          fontFamily: cleaned || undefined,
          message: `绘制文本时未找到已声明且已加载的字体「${cleaned || '(未指定)'}」`,
        },
      ])
    }

    let best = sameFamily[0]!
    let bestScore = Infinity
    for (const entry of sameFamily) {
      const stylePenalty = entry.style === style ? 0 : 1000
      const weightDiff = Math.abs(entry.weight - weight)
      const score = stylePenalty + weightDiff
      if (score < bestScore) {
        bestScore = score
        best = entry
      }
    }
    return best
  }

  /** 检查文本中的字符是否均在已嵌入字体字形表中；缺字时告警或（strictGlyphs）阻断 */
  checkGlyphCoverage(
    entry: LoadedFontEntry,
    text: string,
    ctx?: { elementId?: string; pageIndex?: number },
  ): void {
    if (!text) return
    const missing = new Set<string>()
    const embedder = (entry.pdfFont as unknown as {
      embedder?: { font?: { hasGlyphForCodePoint?: (cp: number) => boolean } }
    }).embedder

    for (const ch of text) {
      const cp = ch.codePointAt(0)
      if (cp === undefined || cp <= 0x20) continue
      if (typeof embedder?.font?.hasGlyphForCodePoint === 'function') {
        if (!embedder.font.hasGlyphForCodePoint(cp)) missing.add(ch)
        continue
      }
      try {
        entry.pdfFont.encodeText(ch)
      } catch {
        missing.add(ch)
      }
    }

    if (missing.size === 0) return
    const sample = Array.from(missing).slice(0, 8).join('')
    const msg = `字体「${entry.family}」缺少字形（${missing.size} 个字符，如：${sample}）`

    if (this.strictGlyphs) {
      throw new PdfFontValidationError([
        {
          code: 'FONT_GLYPH_MISSING',
          severity: 'error',
          fontFamily: entry.family,
          elementId: ctx?.elementId,
          pageIndex: ctx?.pageIndex,
          message: msg,
        },
      ])
    }

    const dedup = `${entry.family}|${ctx?.elementId ?? ''}`
    if (this.warnedGlyphKeys.has(dedup)) return
    this.warnedGlyphKeys.add(dedup)
    this.emitWarning({
      code: 'FONT_GLYPH_MISSING',
      fontFamily: entry.family,
      elementId: ctx?.elementId,
      pageIndex: ctx?.pageIndex,
      message: msg,
    })
  }

  /** 将已嵌入的同一份字体字节组装成 iframe @font-face CSS（测量与落盘同源） */
  buildIframeFontFaceCss(): { css: string; revoke: () => void } {
    const rules: string[] = []
    const blobUrls: string[] = []
    const canBlob = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof Blob !== 'undefined'

    for (const entry of this.entries) {
      let srcUrl: string
      if (canBlob) {
        const copy = new Uint8Array(entry.bytes.byteLength)
        copy.set(entry.bytes)
        const url = URL.createObjectURL(new Blob([copy], { type: 'font/ttf' }))
        blobUrls.push(url)
        srcUrl = url
      } else {
        srcUrl = `data:font/ttf;base64,${bytesToBase64(entry.bytes)}`
      }
      const safeFamily = entry.family.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
      rules.push(
        `@font-face{font-family:"${safeFamily}";src:url("${srcUrl}");font-weight:${entry.weight};font-style:${entry.style};font-display:block;}`,
      )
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

  getEntries(): readonly LoadedFontEntry[] {
    return this.entries
  }
}
