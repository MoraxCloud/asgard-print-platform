import { PrintTemplateElement, RenderedPage, ExportResult, ExportInput, RenderRow, PrintTemplateData, MultiPageTemplateData, PrintExportPlugin } from '@worm-print-platform/core';

/** 非表格元素（文本、条码、二维码、图片、图表等）处理策略 */
type NonTableElementStrategy = 'embed' | 'warn';
/** 多页模板输出模式：分 sheet（每页一个工作表）或连续行（同构表格纵向拼接） */
type MultiPageMode = 'sheet-per-page' | 'continuous';
/** 导出过程中的结构化告警，绝不静默丢弃信息 */
interface XlsxExportWarning {
    code: 'NON_TABLE_IGNORED' | 'NON_TABLE_EMBED_FALLBACK' | 'EMPTY_PAGES';
    elementId?: string;
    elementType?: string;
    pageIndex?: number;
    message: string;
}
/** 非表格元素转图片回调（宿主/浏览器可注入 canvas 或离屏截图实现） */
interface EmbeddedImagePayload {
    /** Base64 字符串（可带 data:image/png;base64, 前缀）或二进制字节 */
    data: string | Uint8Array;
    extension: 'png' | 'jpeg';
    widthPx?: number;
    heightPx?: number;
}
type ElementImageRenderer = (element: PrintTemplateElement, context: {
    pageIndex: number;
    printData: Record<string, unknown>;
}) => Promise<EmbeddedImagePayload | null | undefined> | EmbeddedImagePayload | null | undefined;
interface XlsxExportOptions {
    /** 相对路径图片/资源基址 */
    baseUrl?: string;
    /** 输出文件名；缺省按模板名或默认名生成（自动补齐 .xlsx 后缀） */
    filename?: string;
    /** 多页输出模式，默认 'sheet-per-page' */
    multiPageMode?: MultiPageMode;
    /** 自定义工作表名（分 sheet 模式每页调用；连续行模式仅调用一次） */
    sheetName?: string | ((pageIndex: number, page: RenderedPage) => string);
    /** 非表格元素处理策略：默认 'embed'（作为图片嵌入锚点单元格附近），可选 'warn'（忽略并告警） */
    nonTableStrategy?: NonTableElementStrategy;
    /** 将非表格元素渲染为图片的自定义回调；未提供时对带 dataURL 的图片直接嵌入，其余发告警不静默丢弃 */
    renderElementToImage?: ElementImageRenderer;
    /** 告警回调，导出过程中每条告警都会同步通知 */
    onWarning?: (warning: XlsxExportWarning) => void;
    /** 是否在工作簿元数据中记录创建者 */
    creator?: string;
}
interface XlsxExportResult extends ExportResult {
    /** 导出过程中产生的全部告警 */
    warnings: XlsxExportWarning[];
}

/** 规范化 Excel 工作表名：剔除非法字符、截断 31 字符并避免重名 */
declare function sanitizeSheetName(raw: string, usedNames: Set<string>): string;
/**
 * 解析单元格值与数字格式：
 * - 小计/合计行强制输出求值后的数值（绝不写 Excel 公式），并保留原格式串
 * - 含前导零编码（如 00123）或超长数字（≥12 位，如单号/身份证）保持字符串避免精度丢失
 * - 日期/日期时间格式串保持原样文本，确保跨客户端显示一致
 */
declare function resolveCellValue(rawText: string, rowType: RenderRow['type']): {
    value: string | number;
    numFmt?: string;
};
declare function exportToXlsx(input: ExportInput, options?: XlsxExportOptions): Promise<XlsxExportResult>;

interface ResolvedTableSlice {
    element: PrintTemplateElement;
    colWidthsMm: number[];
    rows: RenderRow[];
    /** 本片在原表中的切片类型标记 */
    isContinuation: boolean;
}
interface ResolvedExportPage {
    pageIndex: number;
    totalPages: number;
    widthMm: number;
    heightMm: number;
    template: PrintTemplateData;
    sourcePage?: RenderedPage;
    tableSlices: ResolvedTableSlice[];
    nonTableElements: PrintTemplateElement[];
}
/**
 * 将 ExportInput 规范化为逐页结构化导出模型。
 * 复用 core 的 bindData + paginate，确保表头/表脚/小计/总计与渲染管线语义一致。
 */
declare function resolveExportPages(pages: readonly RenderedPage[], template: PrintTemplateData | MultiPageTemplateData, printData: Record<string, unknown>): ResolvedExportPage[];

/**
 * 直接从宿主已渲染的 HTML 提取分页表格与非表格元素，避免二次调用 core 分页/求值管线（与 export-pdf 同源）。
 * 仅在存在 DOMParser 的环境（浏览器 / happy-dom）中调用。
 */
declare function extractPagesFromHostHtml(pages: readonly RenderedPage[], template: PrintTemplateData | MultiPageTemplateData): ResolvedExportPage[];

declare const PLUGIN_ID = "export-xlsx";
declare const PLUGIN_VERSION = "0.1.0";
declare const exportXlsxPlugin: PrintExportPlugin;
/** 模块加载时自动注册到 core 全局导出插件注册表 */
declare const disposeExportXlsxPlugin: () => void;

export { type ElementImageRenderer, type EmbeddedImagePayload, type MultiPageMode, type NonTableElementStrategy, PLUGIN_ID, PLUGIN_VERSION, type XlsxExportOptions, type XlsxExportResult, type XlsxExportWarning, disposeExportXlsxPlugin, exportToXlsx, exportXlsxPlugin, extractPagesFromHostHtml, resolveCellValue, resolveExportPages, sanitizeSheetName };
