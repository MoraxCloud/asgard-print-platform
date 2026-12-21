import { ExportResult, ExportInput, PrintTemplateData, MultiPageTemplateData, PrintExportPlugin } from '@worm-print-platform/core';

type XlsxSheetMode = 'single-sheet' | 'sheet-per-table';
type XlsxWarningCode = 'EMPTY_EXPORT' | 'SHEET_NAME_TRUNCATED';
interface XlsxExportWarning {
    code: XlsxWarningCode;
    message: string;
}
interface XlsxExportOptions {
    /** 输出文件名（不含或含 .xlsx 后缀均可） */
    filename?: string;
    /** 默认工作表名称（single-sheet 模式生效，缺省取模板名或「导出数据」） */
    sheetName?: string;
    /** 工作表组织方式：single-sheet（默认，单表纵向排列）| sheet-per-table（单据摘要与每个表格分 Sheet） */
    sheetMode?: XlsxSheetMode;
    /** 是否导出单据头/尾等非表格文本字段（默认 true） */
    includeHeaderFields?: boolean;
    /** 是否将条码/二维码导出为原始编码值文本（默认 true） */
    includeCodesAsText?: boolean;
    /** 是否将可解析的纯数字/千分位数值写入 Excel 真实 number 类型（默认 true） */
    parseNumbers?: boolean;
    /** 文档创建者元数据 */
    creator?: string;
    /** 告警回调 */
    onWarning?: (warning: XlsxExportWarning) => void;
}
interface XlsxExportResult extends ExportResult {
    sheetCount: number;
    rowCount: number;
    warnings: XlsxExportWarning[];
}
type XlsxCellStyleIndex = 0 | 1 | 2 | 3;
interface XlsxCell {
    /** 单元格值：number 写入真实数值类型，string 写入内联文本 */
    value: string | number;
    /** 样式索引：0=默认文本，1=表头（加粗+浅灰底+细框），2=数据（细框），3=汇总（加粗+细框） */
    style: XlsxCellStyleIndex;
    colspan?: number;
    rowspan?: number;
}
interface XlsxRow {
    cells: Array<XlsxCell | null>;
}
interface XlsxSheetModel {
    name: string;
    rows: XlsxRow[];
}

/**
 * 纯数据同源 Excel（.xlsx）导出主入口：
 * - 复用 core.bindData，跳过分页，不插入重复表头与每页小计；
 * - 放弃视觉/尺寸强还原，专注数据完整、零合并冲突、开箱可筛选/排序/求和；
 * - 零 DOM 依赖，浏览器与 Node 环境均可直接运行。
 */
declare function exportToXlsx(input: ExportInput, options?: XlsxExportOptions): Promise<XlsxExportResult>;

interface ExtractedTextItem {
    top: number;
    left: number;
    text: string;
}
interface ExtractedTable {
    id: string;
    title: string;
    top: number;
    left: number;
    rows: XlsxRow[];
}
type ExtractedBlock = {
    kind: 'text';
    top: number;
    left: number;
    text: string;
} | {
    kind: 'table';
    top: number;
    left: number;
    table: ExtractedTable;
};
interface ExtractedDocumentData {
    /** 按 页眉 → 正文（按真实 top/left 混排）→ 页脚 严格排序的块流 */
    blocks: ExtractedBlock[];
    headerFields: ExtractedTextItem[];
    tables: ExtractedTable[];
    footerFields: ExtractedTextItem[];
}
/**
 * 将纯数字或千分位数值字符串安全转为 number；
 * 保留前导零编号（如 "00123"）及 ≥12 位纯数字编码（如 13 位 EAN 条码、身份证号、长单号），
 * 避免 Excel 自动转科学计数法造成精度丢失。
 */
declare function parseExcelCellValue(raw: string, parseNumbers?: boolean): string | number;
/** 将同一水平行（top 差 ≤ 3mm）的非表格文本归并成一行，保持单据头/尾紧凑清爽 */
declare function groupTextItemsToRows(items: readonly ExtractedTextItem[]): XlsxRow[];
/**
 * 复用 core.bindData（跳过 paginate）抽取完整同源业务数据。
 */
declare function extractDocumentData(template: PrintTemplateData | MultiPageTemplateData, printData: Record<string, unknown>, options?: XlsxExportOptions): ExtractedDocumentData;

/** 将 0-based 列下标转换为 Excel 列名（0 -> A, 25 -> Z, 26 -> AA） */
declare function colIndexToLetter(index: number): string;
/** 净化并去重工作表名称（遵循 Excel 规则：禁 : \ / ? * [ ]，长度 ≤ 31） */
declare function sanitizeSheetName(raw: string, usedNames: Set<string>): {
    name: string;
    changed: boolean;
};
/** 将结构化 Sheet 模型打包为标准 ECMA-376 .xlsx 字节流与 Blob */
declare function buildXlsxArchive(sheets: readonly XlsxSheetModel[], meta?: {
    creator?: string;
}): {
    bytes: Uint8Array;
    blob: Blob;
};

declare const PLUGIN_ID = "export-xlsx";
declare const PLUGIN_VERSION = "0.1.0";
declare const exportXlsxPlugin: PrintExportPlugin;
/** 模块加载时自动注册到 core 全局导出插件注册表 */
declare const disposeExportXlsxPlugin: () => void;

export { type ExtractedDocumentData, type ExtractedTable, type ExtractedTextItem, PLUGIN_ID, PLUGIN_VERSION, type XlsxCell, type XlsxExportOptions, type XlsxExportResult, type XlsxExportWarning, type XlsxRow, type XlsxSheetMode, type XlsxSheetModel, type XlsxWarningCode, buildXlsxArchive, colIndexToLetter, disposeExportXlsxPlugin, exportToXlsx, exportXlsxPlugin, extractDocumentData, groupTextItemsToRows, parseExcelCellValue, sanitizeSheetName };
