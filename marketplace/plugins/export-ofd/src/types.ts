import type { CodeRenderer, ExportResult, RenderedPage } from '@worm-print-platform/core'

/** 渲染模式：默认矢量（TextObject + PathObject），可选整页位图回退 */
export type OfdRenderMode = 'vector' | 'bitmap'

export interface OfdExportWarning {
  code: 'MISSING_GLYPH' | 'FONT_NOT_EMBEDDED' | 'BITMAP_FALLBACK_USED' | 'BITMAP_RENDER_MISSING' | 'IMAGE_SKIPPED'
  fontFamily?: string
  missingChars?: string[]
  elementId?: string
  pageIndex?: number
  message: string
}

export interface OfdFontAsset {
  /** 字体二进制（TTF/OTF） */
  bytes: Uint8Array
  /** 文件扩展名，默认 'ttf' */
  format?: 'ttf' | 'otf'
  /** 可选字形覆盖集合（若提供，则精确校验每个字符是否缺字） */
  supportedChars?: ReadonlySet<string>
}

export interface PageBitmapPayload {
  bytes: Uint8Array
  format: 'png' | 'jpeg'
}

export type PageBitmapRenderer = (
  page: RenderedPage,
  context: { pageIndex: number; widthMm: number; heightMm: number },
) => Promise<PageBitmapPayload | null | undefined> | PageBitmapPayload | null | undefined

export type FontGlyphChecker = (family: string, text: string) => string[]

export interface OfdExportOptions {
  /** 输出文件名；缺省按模板名生成，自动补齐 .ofd */
  filename?: string
  /** 渲染模式：'vector'（默认，矢量文字+路径）或 'bitmap'（整页位图回退） */
  renderMode?: OfdRenderMode
  /** 整页位图回退开关（等价于 renderMode: 'bitmap'，用于复杂 CSS 场景） */
  fallbackToBitmap?: boolean
  /** 整页位图渲染回调（在 bitmap 模式下将分页转为 PNG/JPEG） */
  renderPageToBitmap?: PageBitmapRenderer
  /** 嵌入字体资源映射（键为 fontFamily 名），用于写入 Doc_0/Res/ 并声明于 PublicRes.xml */
  fonts?: Record<string, Uint8Array | OfdFontAsset>
  /** 自定义字体 URL 加载器（缺省使用 fetch） */
  fontLoader?: (url: string, family: string) => Promise<Uint8Array | null>
  /** 自定义缺字检测器：返回该字体不支持的字符数组 */
  fontGlyphChecker?: FontGlyphChecker
  /** 条码/二维码 SVG 渲染器；提供后转为 OFD PathObject 矢量路径 */
  codeRenderer?: CodeRenderer
  /** 文档元数据 */
  title?: string
  author?: string
  creator?: string
  /** 是否在包内生成标准签名目录占位 Doc_0/Signs/Signatures.xml，默认 true */
  includeSignaturesManifest?: boolean
  /** 告警回调 */
  onWarning?: (warning: OfdExportWarning) => void
}

export interface OfdExportResult extends ExportResult {
  pageCount: number
  pageSizesMm: Array<{ widthMm: number; heightMm: number }>
  warnings: OfdExportWarning[]
}
