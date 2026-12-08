import { StandardFonts, type PDFDocument, type PDFFont } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import type { PrintTemplateData } from '@worm-print-platform/core'
import type { PdfExportOptions, PdfExportWarning } from './types.js'

export interface ResolvedFontBank {
  defaultFont: PDFFont
  boldFont: PDFFont
  customFonts: Map<string, PDFFont>
  hasCustomFont: boolean
}

const WIN_ANSI_SAFE = /^[\x20-\x7E\xA0-\xFF\r\n\t]*$/

export function isWinAnsiSafe(text: string): boolean {
  return WIN_ANSI_SAFE.test(text)
}

function toUint8Array(data: Uint8Array | ArrayBuffer): Uint8Array {
  return data instanceof Uint8Array ? data : new Uint8Array(data)
}

async function defaultFetchFont(url: string): Promise<Uint8Array | null> {
  if (typeof fetch !== 'function') return null
  if (!/^https?:\/\/|^data:/i.test(url)) return null
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    return new Uint8Array(await res.arrayBuffer())
  } catch {
    return null
  }
}

/**
 * 加载并嵌入字体（支持模板级 template.fonts 与 options.fonts）。
 * 嵌入自定义 TTF/OTF 时开启 subset: true 实现子集嵌入，减小 PDF 体积。
 */
export async function prepareFontBank(
  pdfDoc: PDFDocument,
  template: PrintTemplateData,
  options: PdfExportOptions,
  emitWarning: (w: PdfExportWarning) => void,
): Promise<ResolvedFontBank> {
  pdfDoc.registerFontkit(fontkit)

  const defaultFont = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  const customFonts = new Map<string, PDFFont>()

  // 1. 优先嵌入 options.fonts 中直接传入的字体二进制
  for (const [family, rawBytes] of Object.entries(options.fonts ?? {})) {
    const key = family.trim().toLowerCase()
    if (!key) continue
    try {
      const embedded = await pdfDoc.embedFont(toUint8Array(rawBytes), { subset: true })
      customFonts.set(key, embedded)
    } catch (err) {
      emitWarning({
        code: 'FONT_LOAD_FAILED',
        fontFamily: family,
        message: `嵌入字体「${family}」失败：${err instanceof Error ? err.message : String(err)}`,
      })
    }
  }

  // 2. 复用模板级字体声明（template.fonts，与 print-designer 的 fonts prop 同口径）
  const loader = options.fontLoader ?? ((url: string) => defaultFetchFont(url))
  for (const decl of template.fonts ?? []) {
    const family = decl.family?.trim()
    if (!family) continue
    const key = family.toLowerCase()
    if (customFonts.has(key)) continue
    const firstFile = decl.files?.find(f => f?.url?.trim())
    if (!firstFile) continue
    try {
      const loaded = await loader(firstFile.url, family)
      if (loaded) {
        const embedded = await pdfDoc.embedFont(toUint8Array(loaded), { subset: true })
        customFonts.set(key, embedded)
      }
    } catch (err) {
      emitWarning({
        code: 'FONT_LOAD_FAILED',
        fontFamily: family,
        message: `加载模板字体「${family}」(${firstFile.url}) 失败：${err instanceof Error ? err.message : String(err)}`,
      })
    }
  }

  return {
    defaultFont,
    boldFont,
    customFonts,
    hasCustomFont: customFonts.size > 0,
  }
}

/**
 * 为指定文本选择合适的已嵌入字体；当文本包含非 WinAnsi 字符（如中文）但无对应嵌入式字体时，
 * 发出明确缺字告警并返回可安全编码的回退文本，绝不静默丢弃或崩溃。
 */
export function resolveFontForText(
  bank: ResolvedFontBank,
  text: string,
  fontFamily: string | undefined,
  isBold: boolean,
  context: { elementId?: string; pageIndex: number },
  emitWarning: (w: PdfExportWarning) => void,
  warnedFonts: Set<string>,
): { font: PDFFont; safeText: string; hasMissingGlyphs: boolean } {
  const familyKey = fontFamily?.trim().toLowerCase()
  const exact = familyKey ? bank.customFonts.get(familyKey) : undefined
  if (exact) {
    return { font: exact, safeText: text, hasMissingGlyphs: false }
  }

  // 未命中指定族名但存在任意已嵌入 Unicode 字体时，作为中文/Unicode 回退
  if (!isWinAnsiSafe(text) && bank.hasCustomFont) {
    const firstCustom = bank.customFonts.values().next().value!
    return { font: firstCustom, safeText: text, hasMissingGlyphs: false }
  }

  const standard = isBold ? bank.boldFont : bank.defaultFont
  if (isWinAnsiSafe(text)) {
    return { font: standard, safeText: text, hasMissingGlyphs: false }
  }

  // 无可用 Unicode 字体：必须明确告警，避免 pdf-lib 抛 WinAnsi 编码异常
  const warnKey = `${familyKey || 'default'}@${context.pageIndex}`
  if (!warnedFonts.has(warnKey)) {
    warnedFonts.add(warnKey)
    emitWarning({
      code: 'MISSING_FONT_GLYPHS',
      fontFamily: fontFamily || 'default',
      elementId: context.elementId,
      pageIndex: context.pageIndex,
      message: `字体「${fontFamily || '默认'}」缺少可嵌入的 Unicode 字库，非 ASCII 文本无法以矢量字形完整输出，请通过 template.fonts 或 options.fonts 注入 TTF/OTF 字体`,
    })
  }
  const safeText = text.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
  return { font: standard, safeText, hasMissingGlyphs: true }
}
