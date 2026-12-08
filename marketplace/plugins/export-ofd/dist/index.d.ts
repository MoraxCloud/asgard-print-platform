import { RenderedPage, CodeRenderer, ExportResult, ExportInput, PrintExportPlugin } from '@worm-print-platform/core';

/** 渲染模式：默认矢量（TextObject + PathObject），可选整页位图回退 */
type OfdRenderMode = 'vector' | 'bitmap';
interface OfdExportWarning {
    code: 'MISSING_GLYPH' | 'FONT_NOT_EMBEDDED' | 'BITMAP_FALLBACK_USED' | 'BITMAP_RENDER_MISSING' | 'IMAGE_SKIPPED';
    fontFamily?: string;
    missingChars?: string[];
    elementId?: string;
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
    /** 嵌入字体资源映射（键为 fontFamily 名），用于写入 Doc_0/Res/ 并声明于 PublicRes.xml */
    fonts?: Record<string, Uint8Array | OfdFontAsset>;
    /** 自定义字体 URL 加载器（缺省使用 fetch） */
    fontLoader?: (url: string, family: string) => Promise<Uint8Array | null>;
    /** 自定义缺字检测器：返回该字体不支持的字符数组 */
    fontGlyphChecker?: FontGlyphChecker;
    /** 条码/二维码 SVG 渲染器；提供后转为 OFD PathObject 矢量路径 */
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

declare function exportToOfd(input: ExportInput, options?: OfdExportOptions): Promise<OfdExportResult>;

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
}
interface OfdImageObject {
    kind: 'image';
    id: number;
    boundary: [number, number, number, number];
    resourceId: number;
    ctm?: [number, number, number, number, number, number];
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

declare const PLUGIN_ID = "export-ofd";
declare const PLUGIN_VERSION = "0.1.0";
declare const exportOfdPlugin: PrintExportPlugin;
/** 模块加载时自动注册到 core 全局导出插件注册表 */
declare const disposeExportOfdPlugin: () => void;

export { type FontGlyphChecker, OFD_NS, type OfdExportOptions, type OfdExportResult, type OfdExportWarning, type OfdFontAsset, type OfdRenderMode, PLUGIN_ID, PLUGIN_VERSION, type PageBitmapPayload, type PageBitmapRenderer, buildDocumentResXml, buildDocumentXml, buildOfdRootXml, buildPageContentXml, buildPublicResXml, buildSignaturesXml, disposeExportOfdPlugin, escapeXml, exportOfdPlugin, exportToOfd, fmtMm, parseCssColorToRgb };
