import { PrintTemplateData, MultiPageTemplateData, FontPolicy, SystemFontProvider, CodeRenderer, ExportResult, FontIssue, mmToPoints, mmToPixels, pointsToMm, pixelsToMm, ExportInput, PrintExportPlugin } from '@worm-print-platform/core';
import { PDFPage, PDFFont } from 'pdf-lib';

/** 输出纸张模式：按模板纸张裁切 / 按 A4 拼版 */
type PdfLayoutMode = 'crop' | 'a4-tile';
/** 插件额外的字体问题码：核心只负责声明校验，加载/字形覆盖失败由导出阶段产生 */
type PdfFontIssueCode = FontIssue['code'] | 'FONT_LOAD_FAILED' | 'FONT_GLYPH_MISSING' | 'FONT_EMBED_FORBIDDEN';
interface PdfFontIssue extends Omit<FontIssue, 'code'> {
    code: PdfFontIssueCode;
}
/** 字体声明校验失败或在线字体加载失败时抛出的结构化错误（阻断导出，不产出半成品 PDF） */
declare class PdfFontValidationError extends Error {
    readonly code: "PDF_FONT_VALIDATION_ERROR";
    readonly issues: readonly PdfFontIssue[];
    constructor(issues: readonly PdfFontIssue[], message?: string);
}
interface PdfExportWarning {
    code: 'UNSUPPORTED_STYLE' | 'FONT_WEIGHT_MISSING' | 'FONT_ALIAS_CONFLICT' | 'FONT_GLYPH_MISSING' | 'FONT_SYSTEM_FALLBACK' | 'CODE_RENDER_FAILED' | 'IMAGE_UNSUPPORTED' | 'CHART_UNSUPPORTED' | 'TEMPLATE_EVAL_FAILED' | 'MIXED_PAGE_SIZES_TILED' | 'PAGE_EXCEEDS_A4';
    elementId?: string;
    elementType?: string;
    fontFamily?: string;
    pageIndex?: number;
    rawFormatter?: string;
    error?: string;
    message: string;
}
type FontBytesLoader = (url: string, family: string) => Promise<Uint8Array | ArrayBuffer | null>;
interface HtmlToPdfHookInput {
    html: string;
    pageSizesMm: Array<{
        widthMm: number;
        heightMm: number;
    }>;
    template: PrintTemplateData | MultiPageTemplateData;
}
interface PdfExportOptions {
    /** 输出文件名；缺省按模板名生成，自动补齐 .pdf */
    filename?: string;
    /** 输出模式：'crop'（按模板纸张裁切，默认）或 'a4-tile'（按 A4 210×297mm 拼版） */
    layoutMode?: PdfLayoutMode;
    /** A4 拼版时的网格间距（mm），默认 4mm */
    tileGapMm?: number;
    /** A4 拼版时是否绘制裁切角标，默认 true */
    showCropMarks?: boolean;
    /** 相对路径图片/资源基址 */
    baseUrl?: string;
    /** 相对路径字体基址；缺省回落 baseUrl */
    fontBaseUrl?: string;
    /** 直接注入字体二进制（键为 fontFamily 名），用于测试或宿主离线/鉴权加载 */
    fonts?: Record<string, Uint8Array | ArrayBuffer>;
    /** 自定义字体 URL 加载器（缺省使用 fetch） */
    fontLoader?: FontBytesLoader;
    /**
     * 字体解析策略：
     * - 'online-only'：仅使用模板声明的在线字体（严格三端一致，缺省）
     * - 'system-fallback'：缺少在线字体时使用渲染机已装字体
     */
    fontPolicy?: FontPolicy;
    /** 系统字体提供者；Node 端可用 createNodeSystemFontProvider() 注入 */
    systemFontProvider?: SystemFontProvider;
    /** fontFamily 留空时的默认族名；缺省按全局兜底栈挑选本机已装字体 */
    defaultFontFamily?: string;
    /** 条码/二维码 SVG 渲染器；提供后以矢量路径写入 PDF */
    codeRenderer?: CodeRenderer;
    /** 可选自定义 HTML→PDF 钩子（如 Electron/Playwright 引擎）；字体校验通过后直接接管出图 */
    htmlToPdf?: (input: HtmlToPdfHookInput) => Promise<Uint8Array | ArrayBuffer>;
    /** 字重缺失时是否阻断导出（缺省 false 仅告警并选最近字重） */
    strictWeights?: boolean;
    /** 缺字时是否阻断导出（缺省 false 仅告警） */
    strictGlyphs?: boolean;
    /** 连续计算的时间片预算（ms），超过即让出主线程，默认 16ms */
    chunkBudgetMs?: number;
    /** 告警回调 */
    onWarning?: (warning: PdfExportWarning) => void;
    /** 是否在 PDF 文档信息中写入标题与创建者 */
    title?: string;
    author?: string;
}
interface PdfExportResult extends ExportResult {
    pageCount: number;
    /** 每页物理尺寸（mm），供与 Render 服务做一致性校验 */
    pageSizesMm: Array<{
        widthMm: number;
        heightMm: number;
    }>;
    warnings: PdfExportWarning[];
}

/** 1mm 对应的 PDF pt（来源于 @worm-print-platform/core 唯一单位真源） */
declare const MM_TO_PT: number;
declare const mmToPt: typeof mmToPoints;
declare const ptToMm: typeof pointsToMm;
declare const pxToMm: typeof pixelsToMm;
declare const mmToPx: typeof mmToPixels;
/** CSS px → PDF pt（经由 core 单位真源换算，96dpi px → mm → 72dpi pt） */
declare function pxToPt(px: number): number;

/**
 * 纯前端矢量 PDF 导出主入口：
 * 1. 执行严格字体声明校验（缺声明/无在线 URL/字体栈一律抛 PdfFontValidationError，不产出半成品 PDF）
 * 2. 优先复用宿主传入的 input.pages[].html，仅当 pages 为空时回退 core 渲染（绝不重复渲染）
 * 3. 若宿主提供 options.htmlToPdf，在字体校验通过后直接接管 HTML→PDF
 * 4. 拉取并子集嵌入已声明的在线字体，将同一份字节以 @font-face 注入离屏 iframe 实测布局，再矢量落盘
 */
declare function exportToPdf(input: ExportInput, options?: PdfExportOptions): Promise<PdfExportResult>;

interface RgbaColor {
    r: number;
    g: number;
    b: number;
    a: number;
}
interface ProbedBorderEdge {
    widthPt: number;
    style: string;
    color: RgbaColor;
}
type DrawCommand = {
    kind: 'rect';
    xMm: number;
    yMm: number;
    widthMm: number;
    heightMm: number;
    fillColor?: RgbaColor;
    borders?: Partial<Record<'top' | 'right' | 'bottom' | 'left', ProbedBorderEdge>>;
    borderRadiusMm?: number;
    opacity: number;
    rotationDeg?: number;
    elementId?: string;
} | {
    kind: 'textLine';
    text: string;
    xMm: number;
    yMm: number;
    widthMm: number;
    heightMm: number;
    fontFamily: string;
    fontSizePt: number;
    fontWeight: number;
    fontStyle: 'normal' | 'italic';
    color: RgbaColor;
    letterSpacingPt?: number;
    textDecoration?: string;
    textAlign?: string;
    opacity: number;
    rotationDeg?: number;
    elementId?: string;
} | {
    kind: 'image';
    src: string;
    xMm: number;
    yMm: number;
    widthMm: number;
    heightMm: number;
    objectFit?: string;
    objectPosition?: string;
    /** 剪裁剪裁档的 transform 放大系数（100% 为 1） */
    fitScale?: number;
    fontFamily?: string;
    opacity: number;
    rotationDeg?: number;
    elementId?: string;
} | {
    kind: 'svg';
    svgHtml: string;
    xMm: number;
    yMm: number;
    widthMm: number;
    heightMm: number;
    fontFamily?: string;
    opacity: number;
    rotationDeg?: number;
    elementId?: string;
};
interface ProbedPage {
    pageIndex: number;
    widthMm: number;
    heightMm: number;
    commands: DrawCommand[];
}
interface ProbeDocumentOptions {
    /** 每页物理尺寸（mm），由宿主或 core 分页结果给出；缺省从 DOM 实测 */
    pagePaperMm?: ReadonlyArray<{
        widthMm: number;
        heightMm: number;
    }>;
    emitWarning?: (w: PdfExportWarning) => void;
}
/** 解析 CSS 颜色字符串（rgb/rgba/#hex/关键字）为 0..1 的 RGBA；透明或无效返回 undefined */
declare function parseCssColor(raw?: string | null): RgbaColor | undefined;
interface TextLineBox {
    text: string;
    leftPx: number;
    topPx: number;
    widthPx: number;
    heightPx: number;
}
/**
 * 通过 Range.getBoundingClientRect() 逐行切分文本节点（支持软换行与硬换行）。
 * 长文本（> 64 字符）使用二分查找行尾偏移，将探测复杂度控制在 O(L log N)；
 * 在无真实排版引擎的测试环境（如 happy-dom）中自动回退到父元素矩形。
 */
declare function extractTextLineBoxes(textNode: Text, doc: Document, parentRect: {
    left: number;
    top: number;
    width: number;
    height: number;
}): TextLineBox[];
/**
 * 探测已排版完成的 HTML Document，提取逐页矢量绘制指令（DrawCommand[]）。
 * - 拼版优先识别 `.print-sheet`，否则识别 `.print-page`。
 * - 遇到 box-shadow / filter / backdrop-filter / 渐变背景时发出 UNSUPPORTED_STYLE 告警。
 */
declare function probeDocument(doc: Document, options?: ProbeDocumentOptions): ProbedPage[];

interface ParsedSvgRect {
    x: number;
    y: number;
    width: number;
    height: number;
    fill?: string;
}
interface ParsedSvgPath {
    d: string;
    fill?: string;
    stroke?: string;
    strokeWidth?: number;
    /** 父级 <g transform> 累积的平移（SVG 用户坐标） */
    translateX?: number;
    translateY?: number;
}
interface ParsedSvgText {
    x: number;
    y: number;
    text: string;
    fontSize: number;
    fontFamily?: string;
    textAnchor?: 'start' | 'middle' | 'end';
    fill?: string;
}
interface ParsedSvgVector {
    viewBoxWidth: number;
    viewBoxHeight: number;
    rects: ParsedSvgRect[];
    paths: ParsedSvgPath[];
    texts: ParsedSvgText[];
}
interface DrawSvgVectorOptions {
    /** 解析 SVG <text> 所用的 PDF 字体（已嵌入的声明字体优先，否则回落 PDF 标准等宽 Courier） */
    resolveTextFont?: (fontFamily: string | undefined, text: string) => PDFFont | undefined;
}
declare function parseHexRgb(color?: string): {
    r: number;
    g: number;
    b: number;
} | undefined;
/**
 * 轻量解析条码/二维码产出的 SVG 子集（<g> / <rect> / <path> / <polygon> / <polyline> / <text>），避免引入 DOM 依赖，支持 Worker 运行。
 * 逐标签扫描并维护 <g> 栈，继承 <g transform="translate"> 偏移与 <g fill> 颜色（方案 A+，由 core 契约测试锁定）。
 */
declare function parseSvgVector(svg: string): ParsedSvgVector | null;
/** 将解析出的 SVG 矢量绘制到指定 PDF 矩形框（PDF 左下角坐标系） */
declare function drawSvgVectorOnPdfPage(page: PDFPage, svg: string, boxXPt: number, boxTopFromBottomPt: number, boxWidthPt: number, boxHeightPt: number, options?: DrawSvgVectorOptions): boolean;

declare const PLUGIN_ID = "export-pdf";
declare const PLUGIN_VERSION = "0.2.0";
declare const exportPdfPlugin: PrintExportPlugin;
/** 模块加载时自动注册到 core 全局导出插件注册表 */
declare const disposeExportPdfPlugin: () => void;

export { type DrawCommand, type FontBytesLoader, type HtmlToPdfHookInput, MM_TO_PT, PLUGIN_ID, PLUGIN_VERSION, type PdfExportOptions, type PdfExportResult, type PdfExportWarning, type PdfFontIssue, type PdfFontIssueCode, PdfFontValidationError, type PdfLayoutMode, type ProbedBorderEdge, type ProbedPage, type RgbaColor, disposeExportPdfPlugin, drawSvgVectorOnPdfPage, exportPdfPlugin, exportToPdf, extractTextLineBoxes, mmToPt, mmToPx, parseCssColor, parseHexRgb, parseSvgVector, probeDocument, ptToMm, pxToMm, pxToPt };
