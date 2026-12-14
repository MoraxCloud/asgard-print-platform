import type {
  CodeRenderer,
  ExportResult,
  FontIssue,
  FontPolicy,
  MultiPageTemplateData,
  PrintTemplateData,
  SystemFontProvider,
} from '@worm-print-platform/core'

/** 输出纸张模式：按模板纸张裁切 / 按 A4 拼版 */
export type PdfLayoutMode = 'crop' | 'a4-tile'

/** 插件额外的字体问题码：核心只负责声明校验，加载/字形覆盖失败由导出阶段产生 */
export type PdfFontIssueCode = FontIssue['code'] | 'FONT_LOAD_FAILED' | 'FONT_GLYPH_MISSING' | 'FONT_EMBED_FORBIDDEN'

export interface PdfFontIssue extends Omit<FontIssue, 'code'> {
  code: PdfFontIssueCode
}

/** 字体声明校验失败或在线字体加载失败时抛出的结构化错误（阻断导出，不产出半成品 PDF） */
export class PdfFontValidationError extends Error {
  readonly code = 'PDF_FONT_VALIDATION_ERROR' as const
  readonly issues: readonly PdfFontIssue[]

  constructor(issues: readonly PdfFontIssue[], message?: string) {
    super(
      message ??
        `PDF 导出字体校验失败（${issues.length} 项）：${issues.map(i => `[${i.code}] ${i.message}`).join('；')}`,
    )
    this.name = 'PdfFontValidationError'
    this.issues = issues
  }
}

export interface PdfExportWarning {
  code:
    | 'UNSUPPORTED_STYLE'
    | 'FONT_WEIGHT_MISSING'
    | 'FONT_ALIAS_CONFLICT'
    | 'FONT_GLYPH_MISSING'
    | 'FONT_SYSTEM_FALLBACK'
    | 'CODE_RENDER_FAILED'
    | 'IMAGE_UNSUPPORTED'
    | 'CHART_UNSUPPORTED'
    | 'TEMPLATE_EVAL_FAILED'
    | 'MIXED_PAGE_SIZES_TILED'
    | 'PAGE_EXCEEDS_A4'
  elementId?: string
  elementType?: string
  fontFamily?: string
  pageIndex?: number
  rawFormatter?: string
  error?: string
  message: string
}

export type FontBytesLoader = (url: string, family: string) => Promise<Uint8Array | ArrayBuffer | null>

export interface HtmlToPdfHookInput {
  html: string
  pageSizesMm: Array<{ widthMm: number; heightMm: number }>
  template: PrintTemplateData | MultiPageTemplateData
}

export interface PdfExportOptions {
  /** 输出文件名；缺省按模板名生成，自动补齐 .pdf */
  filename?: string
  /** 输出模式：'crop'（按模板纸张裁切，默认）或 'a4-tile'（按 A4 210×297mm 拼版） */
  layoutMode?: PdfLayoutMode
  /** A4 拼版时的网格间距（mm），默认 4mm */
  tileGapMm?: number
  /** A4 拼版时是否绘制裁切角标，默认 true */
  showCropMarks?: boolean
  /** 相对路径图片/资源基址 */
  baseUrl?: string
  /** 相对路径字体基址；缺省回落 baseUrl */
  fontBaseUrl?: string
  /** 直接注入字体二进制（键为 fontFamily 名），用于测试或宿主离线/鉴权加载 */
  fonts?: Record<string, Uint8Array | ArrayBuffer>
  /** 自定义字体 URL 加载器（缺省使用 fetch） */
  fontLoader?: FontBytesLoader
  /**
   * 字体解析策略：
   * - 'online-only'：仅使用模板声明的在线字体（严格三端一致，缺省）
   * - 'system-fallback'：缺少在线字体时使用渲染机已装字体
   */
  fontPolicy?: FontPolicy
  /** 系统字体提供者；Node 端可用 createNodeSystemFontProvider() 注入 */
  systemFontProvider?: SystemFontProvider
  /** fontFamily 留空时的默认族名；缺省按全局兜底栈挑选本机已装字体 */
  defaultFontFamily?: string
  /** 条码/二维码 SVG 渲染器；提供后以矢量路径写入 PDF */
  codeRenderer?: CodeRenderer
  /** 可选自定义 HTML→PDF 钩子（如 Electron/Playwright 引擎）；字体校验通过后直接接管出图 */
  htmlToPdf?: (input: HtmlToPdfHookInput) => Promise<Uint8Array | ArrayBuffer>
  /** 字重缺失时是否阻断导出（缺省 false 仅告警并选最近字重） */
  strictWeights?: boolean
  /** 缺字时是否阻断导出（缺省 false 仅告警） */
  strictGlyphs?: boolean
  /** 连续计算的时间片预算（ms），超过即让出主线程，默认 16ms */
  chunkBudgetMs?: number
  /** 告警回调 */
  onWarning?: (warning: PdfExportWarning) => void
  /** 是否在 PDF 文档信息中写入标题与创建者 */
  title?: string
  author?: string
}

export interface PdfExportResult extends ExportResult {
  pageCount: number
  /** 每页物理尺寸（mm），供与 Render 服务做一致性校验 */
  pageSizesMm: Array<{ widthMm: number; heightMm: number }>
  warnings: PdfExportWarning[]
}
