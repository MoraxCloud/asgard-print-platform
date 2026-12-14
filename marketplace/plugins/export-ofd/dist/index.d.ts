import { RenderedPage, FontPolicy, SystemFontProvider, CodeRenderer, ExportResult, FontIssue, ExportInput, PrintExportPlugin } from '@worm-print-platform/core';
export { parseSvgVector } from '@worm-print-platform/core';

/** 渲染模式：默认矢量（TextObject + PathObject），可选整页位图回退 */
type OfdRenderMode = 'vector' | 'bitmap';
type OfdFontIssueCode = FontIssue['code'] | 'FONT_LOAD_FAILED' | 'FONT_GLYPH_MISSING' | 'FONT_EMBED_FORBIDDEN';
interface OfdFontIssue extends Omit<FontIssue, 'code'> {
    code: OfdFontIssueCode;
}
/** 字体声明校验失败或在线字体加载失败时抛出的结构化错误（与 export-pdf 同口径，阻断导出） */
declare class OfdFontValidationError extends Error {
    readonly code: "OFD_FONT_VALIDATION_ERROR";
    readonly issues: readonly OfdFontIssue[];
    constructor(issues: readonly OfdFontIssue[], message?: string);
}
interface OfdExportWarning {
    code: 'MISSING_GLYPH' | 'FONT_GLYPH_MISSING' | 'FONT_WEIGHT_MISSING' | 'FONT_ALIAS_CONFLICT' | 'FONT_NOT_EMBEDDED' | 'UNSUPPORTED_STYLE' | 'BITMAP_FALLBACK_USED' | 'BITMAP_RENDER_MISSING' | 'IMAGE_SKIPPED' | 'IMAGE_FIT_APPROXIMATED' | 'CHART_UNSUPPORTED' | 'FONT_SYSTEM_FALLBACK' | 'DELTA_X_FALLBACK';
    fontFamily?: string;
    missingChars?: string[];
    elementId?: string;
    elementType?: string;
    pageIndex?: number;
    message: string;
}
interface OfdFontAsset {
    /** 字体二进制（TTF/OTF） */
    bytes: Uint8Array;
    /** 文件扩展名，默认 'ttf' */
    format?: 'ttf' | 'otf';
    /** 可选字形覆盖集合（若提供，则精确校验每个字符是否缺字） */
    supportedChars?: ReadonlySet<string>;
}
interface PageBitmapPayload {
    bytes: Uint8Array;
    format: 'png' | 'jpeg';
}
type PageBitmapRenderer = (page: RenderedPage, context: {
    pageIndex: number;
    widthMm: number;
    heightMm: number;
}) => Promise<PageBitmapPayload | null | undefined> | PageBitmapPayload | null | undefined;
type FontGlyphChecker = (family: string, text: string) => string[];
interface OfdExportOptions {
    /** 输出文件名；缺省按模板名生成，自动补齐 .ofd */
    filename?: string;
    /** 渲染模式：'vector'（默认，矢量文字+路径）或 'bitmap'（整页位图回退） */
    renderMode?: OfdRenderMode;
    /** 整页位图回退开关（等价于 renderMode: 'bitmap'，用于复杂 CSS 场景） */
    fallbackToBitmap?: boolean;
    /** 整页位图渲染回调（在 bitmap 模式下将分页转为 PNG/JPEG） */
    renderPageToBitmap?: PageBitmapRenderer;
    /** 相对路径图片/资源基址 */
    baseUrl?: string;
    /** 相对路径字体基址；缺省回落 baseUrl */
    fontBaseUrl?: string;
    /** 嵌入字体资源映射（键为 fontFamily 名），用于写入 Doc_0/Res/ 并声明于 PublicRes.xml */
    fonts?: Record<string, Uint8Array | ArrayBuffer | OfdFontAsset>;
    /** 自定义字体 URL 加载器（缺省使用 fetch） */
    fontLoader?: (url: string, family: string) => Promise<Uint8Array | ArrayBuffer | null>;
    /** 自定义缺字检测器：返回该字体不支持的字符数组 */
    fontGlyphChecker?: FontGlyphChecker;
    /** 字重缺失时是否阻断导出（缺省 false 仅告警） */
    strictWeights?: boolean;
    /** 缺字时是否阻断导出（缺省 false 仅告警） */
    strictGlyphs?: boolean;
    /**
     * 字体解析策略：
     * - 'online-only'：仅使用模板声明的在线字体
     * - 'system-fallback'：缺少在线字体时使用渲染机已装字体
     */
    fontPolicy?: FontPolicy;
    /** 系统字体提供者；Node 端可用 createNodeSystemFontProvider() 注入 */
    systemFontProvider?: SystemFontProvider;
    /** fontFamily 留空时的默认族名；缺省按全局兜底栈挑选本机已装字体 */
    defaultFontFamily?: string;
    /** 条码/二维码 SVG 渲染器；提供后转为 OFD PathObject + TextObject 矢量对象 */
    codeRenderer?: CodeRenderer;
    /** 文档元数据 */
    title?: string;
    author?: string;
    creator?: string;
    /** 是否在包内生成标准签名目录占位 Doc_0/Signs/Signatures.xml，默认 true */
    includeSignaturesManifest?: boolean;
    /** 告警回调 */
    onWarning?: (warning: OfdExportWarning) => void;
}
interface OfdExportResult extends ExportResult {
    pageCount: number;
    pageSizesMm: Array<{
        widthMm: number;
        heightMm: number;
    }>;
    warnings: OfdExportWarning[];
}

declare function resolveFontUrl(url: string, fontBaseUrl?: string, baseUrl?: string): string;
/**
 * OFD（GB/T 33190）导出主入口（与 export-pdf 架构全面对齐）：
 * 1. 强校验字体声明（collectFontIssues → OfdFontValidationError）
 * 2. 优先复用宿主 input.pages[].html，浏览器缺省复用 core/browser renderHtmlPages，绝不二次渲染
 * 3. 加载并嵌入已声明的在线字体到 Doc_0/Res/，同源字节注入离屏 iframe 实测布局
 * 4. 输出标准 GB/T 33190 矢量 OFD 容器（支持整页位图回退与 SVG 条码/二维码矢量化）
 */
declare function exportToOfd(input: ExportInput, options?: OfdExportOptions): Promise<OfdExportResult>;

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
    rotationDeg?: number;
    opacity: number;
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
    color: RgbaColor;
    rotationDeg?: number;
    opacity: number;
    elementId?: string;
    /**
     * 逐码点步进（mm，长度 = 码点数 - 1），写入 OFD TextCode 的 DeltaX。
     * OFD 规范里 DeltaX 可缺省，但主流阅读器（含 ofdrw 2.3.x）缺省时按零步进绘制，
     * 多字符会挤在同一位置糊成黑块，因此必须显式给出。
     */
    charAdvancesMm?: number[];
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
    rotationDeg?: number;
    opacity: number;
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
    elementId?: string;
};
interface ProbedPage {
    pageIndex: number;
    widthMm: number;
    heightMm: number;
    commands: DrawCommand[];
    /**
     * 出纸转子：整页内容旋转角度与设计稿尺寸（mm）。
     * 存在时 commands 已按设计稿坐标系探测，绘制端需把对象整体旋到出纸页面。
     */
    rotor?: {
        angle: 90 | 180 | 270;
        designWidthMm: number;
        designHeightMm: number;
    };
}
interface ProbeDocumentOptions {
    pagePaperMm?: ReadonlyArray<{
        widthMm: number;
        heightMm: number;
    }>;
    emitWarning?: (w: OfdExportWarning) => void;
}
declare function parseCssColor(raw?: string | null): RgbaColor | undefined;
/**
 * 把字符级横坐标（px）换算为相邻字符步进（mm），供 OFD TextCode 的 DeltaX 使用。
 * Range 量测在极窄行距/特殊字形下仍可能给出非正步，这里兜底为正值，禁止输出 0/负数。
 * @param fontSizePx 当前元素字号（px），所有正步都不可用时按一个码点宽度估计
 * @param onFallback 发生兜底时回调一次，供调用方发告警
 */
declare function toCharAdvancesMm(charLeftsPx: readonly number[], fontSizePx: number, onFallback?: () => void): number[] | undefined;
interface TextLineBox {
    text: string;
    leftPx: number;
    topPx: number;
    widthPx: number;
    heightPx: number;
    /**
     * 逐字符横坐标（px，含行首字符），用于推导 OFD TextCode 的 DeltaX。
     * 缺省表示当前环境拿不到字符级布局（如无 Range 布局能力），调用方不得虚构步进。
     */
    charLeftsPx?: number[];
}
declare function extractTextLineBoxes(textNode: Text, doc: Document, parentRect: {
    left: number;
    top: number;
    width: number;
    height: number;
}): TextLineBox[];
/** 探测宿主渲染的 HTML Document，提取逐页 OFD 矢量绘制指令（与 export-pdf 同口径） */
declare function probeDocument(doc: Document, options?: ProbeDocumentOptions): ProbedPage[];

/**
 * GB/T 33190-2016 OFD XML 构建器。
 * OFD 天然以毫米（mm）为坐标与尺寸单位，与设计器纸型/元素坐标 1:1 映射。
 */
declare const OFD_NS = "http://www.ofdspec.org/2016";
interface OfdFontDef {
    id: number;
    fontName: string;
    familyName: string;
    fontFile?: string;
}
interface OfdMediaDef {
    id: number;
    format: 'PNG' | 'JPG';
    mediaFile: string;
    /** 图片像素尺寸（读不出时为 undefined，绘制时退化为铺满）。 */
    widthPx?: number;
    heightPx?: number;
}
interface OfdTextObject {
    kind: 'text';
    id: number;
    boundary: [number, number, number, number];
    fontId: number;
    sizeMm: number;
    weight?: number;
    fillColorRgb?: [number, number, number];
    textX: number;
    textY: number;
    text: string;
    /** 相邻码点的横向步进（mm，长度 = 码点数 - 1）；缺省时阅读器按零步进绘制会字符重叠 */
    deltaX?: number[];
    /** 2D 仿射变换矩阵 [a, b, c, d, e, f]（支持旋转） */
    ctm?: [number, number, number, number, number, number];
    /** 不透明度 0~255（缺省 255） */
    alpha?: number;
}
interface OfdPathObject {
    kind: 'path';
    id: number;
    boundary: [number, number, number, number];
    abbreviatedData: string;
    lineWidthMm?: number;
    stroke?: boolean;
    fill?: boolean;
    strokeColorRgb?: [number, number, number];
    fillColorRgb?: [number, number, number];
    /** 虚线模式（mm） */
    dashPatternMm?: number[];
    /** 2D 仿射变换矩阵 [a, b, c, d, e, f] */
    ctm?: [number, number, number, number, number, number];
    /** 不透明度 0~255（缺省 255） */
    alpha?: number;
}
interface OfdImageObject {
    kind: 'image';
    id: number;
    boundary: [number, number, number, number];
    resourceId: number;
    ctm?: [number, number, number, number, number, number];
    /** 不透明度 0~255（缺省 255） */
    alpha?: number;
}
type OfdPageObject = OfdTextObject | OfdPathObject | OfdImageObject;
interface OfdPageModel {
    id: number;
    index: number;
    widthMm: number;
    heightMm: number;
    layerId: number;
    objects: OfdPageObject[];
}
declare function fmtMm(v: number): string;
declare function escapeXml(str: string): string;
declare function parseCssColorToRgb(color?: string): [number, number, number] | undefined;
declare function buildOfdRootXml(meta: {
    docId: string;
    title?: string;
    author?: string;
    creator: string;
    creationDate: string;
    hasSignatures: boolean;
}): string;
declare function buildDocumentXml(maxUnitId: number, defaultWidthMm: number, defaultHeightMm: number, pages: readonly OfdPageModel[]): string;
declare function buildPublicResXml(fonts: readonly OfdFontDef[]): string;
declare function buildDocumentResXml(medias: readonly OfdMediaDef[]): string;
declare function buildSignaturesXml(): string;
declare function buildPageContentXml(page: OfdPageModel): string;

declare function svgToOfdObjects(svg: string, box: {
    xMm: number;
    yMm: number;
    widthMm: number;
    heightMm: number;
}, allocId: () => number, resolveTextFontId?: (fontFamily: string | undefined, text: string) => number): OfdPageObject[];

declare const PLUGIN_ID = "export-ofd";
declare const PLUGIN_VERSION = "0.2.0";
declare const exportOfdPlugin: PrintExportPlugin;
/** 模块加载时自动注册到 core 全局导出插件注册表 */
declare const disposeExportOfdPlugin: () => void;

export { type DrawCommand, type FontGlyphChecker, OFD_NS, type OfdExportOptions, type OfdExportResult, type OfdExportWarning, type OfdFontAsset, OfdFontValidationError, type OfdRenderMode, PLUGIN_ID, PLUGIN_VERSION, type PageBitmapPayload, type PageBitmapRenderer, type ProbedPage, buildDocumentResXml, buildDocumentXml, buildOfdRootXml, buildPageContentXml, buildPublicResXml, buildSignaturesXml, disposeExportOfdPlugin, escapeXml, exportOfdPlugin, exportToOfd, extractTextLineBoxes, fmtMm, parseCssColor, parseCssColorToRgb, probeDocument, resolveFontUrl, svgToOfdObjects, toCharAdvancesMm };
