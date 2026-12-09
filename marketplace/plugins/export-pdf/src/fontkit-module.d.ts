/**
 * fontkit 2 未发布类型声明；这里按 pdf-lib 的 `registerFontkit` 契约声明本项目实际用到的最小接口。
 * 仅类型用途，运行时仍由 fontkit 2 的 ESM 浏览器构建提供实现。
 */
declare module 'fontkit' {
  import type { PDFDocument } from 'pdf-lib'

  type PdfLibFontkit = Parameters<PDFDocument['registerFontkit']>[0]
  type PdfLibFont = ReturnType<PdfLibFontkit['create']>
  type PdfLibSubset = ReturnType<PdfLibFont['createSubset']>

  export interface FontkitSubset extends PdfLibSubset {
    /** fontkit 2 用同步编码替代 fontkit 1 的 encodeStream() */
    encode(): Uint8Array
  }

  export interface FontkitFont extends PdfLibFont {
    createSubset(): FontkitSubset
  }

  export function create(buffer: Uint8Array, postscriptName?: string): FontkitFont
}
