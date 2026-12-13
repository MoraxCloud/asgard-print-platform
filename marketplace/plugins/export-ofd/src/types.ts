import type { CodeRenderer, ExportResult, FontIssue, FontPolicy, RenderedPage, SystemFontProvider } from '@worm-print-platform/core'

/** 渲染模式：默认矢量（TextObject + PathObject），可选整页位图回退 */
export type OfdRenderMode = 'vector' | 'bitmap'

export type OfdFontIssueCode = FontIssue['code'] | 'FONT_LOAD_FAILED' | 'FONT_GLYPH_MISSING' | 'FONT_EMBED_FORBIDDEN'

export interface OfdFontIssue extends Omit<FontIssue, 'code'> {
  code: OfdFontIssueCode
}

/** 字体声明校验失败或在线字体加载失败时抛出的结构化错误（与 export-pdf 同口径，阻断导出） */
export class OfdFontValidationError extends Error {
  readonly code = 'OFD_FONT_VALIDATION_ERROR' as const
  readonly issues: readonly OfdFontIssue[]

  constructor(issues: readonly OfdFontIssue[], message?: string) {
    super(
      message ??
        `OFD 导出字体校验失败（${issues.length} 项）：${issues.map(i => `[${i.code}] ${i.message}`).join('；')}`,
    )
    this.name = 'OfdFontValidationError'
    this.issues = issues
  }
}

export interface OfdExportWarning {
  code:
    | 'MISSING_GLYPH'
    | 'FONT_GLYPH_MISSING'
    | 'FONT_WEIGHT_MISSING'
    | 'FONT_ALIAS_CONFLICT'
    | 'FONT_NOT_EMBEDDED'
    | 'UNSUPPORTED_STYLE'
    | 'BITMAP_FALLBACK_USED'
    | 'BITMAP_RENDER_MISSING'
    | 'IMAGE_SKIPPED'
    | 'IMAGE_FIT_APPROXIMATED'
    | 'CHART_UNSUPPORTED'
    | 'FONT_SYSTEM_FALLBACK'
    | 'DELTA_X_FALLBACK'
  fontFamily?: string
  missingChars?: string[]
  elementId?: string
  elementType?: string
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
  /** 相对路径图片/资源基址 */
  baseUrl?: string
  /** 相对路径字体基址；缺省回落 baseUrl */
  fontBaseUrl?: string
  /** 嵌入字体资源映射（键为 fontFamily 名），用于写入 Doc_0/Res/ 并声明于 PublicRes.xml */
  fonts?: Record<string, Uint8Array | ArrayBuffer | OfdFontAsset>
  /** 自定义字体 URL 加载器（缺省使用 fetch） */
  fontLoader?: (url: string, family: string) => Promise<Uint8Array | ArrayBuffer | null>
  /** 自定义缺字检测器：返回该字体不支持的字符数组 */
  fontGlyphChecker?: FontGlyphChecker
  /** 字重缺失时是否阻断导出（缺省 false 仅告警） */
  strictWeights?: boolean
  /** 缺字时是否阻断导出（缺省 false 仅告警） */
  strictGlyphs?: boolean
  /**
   * 字体解析策略：
   * - 'online-only'：仅使用模板声明的在线字体
   * - 'system-fallback'：缺少在线字体时使用渲染机已装字体
   */
  fontPolicy?: FontPolicy
  /** 系统字体提供者；Node 端可用 createNodeSystemFontProvider() 注入 */
  systemFontProvider?: SystemFontProvider
  /** fontFamily 留空时的默认族名；缺省按全局兜底栈挑选本机已装字体 */
  defaultFontFamily?: string
  /** 条码/二维码 SVG 渲染器；提供后转为 OFD PathObject + TextObject 矢量对象 */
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
