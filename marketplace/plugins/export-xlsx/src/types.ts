import type { ExportResult } from '@worm-print-platform/core'

export type XlsxSheetMode = 'single-sheet' | 'sheet-per-table'

export type XlsxWarningCode = 'EMPTY_EXPORT' | 'SHEET_NAME_TRUNCATED'

export interface XlsxExportWarning {
  code: XlsxWarningCode
  message: string
}

export interface XlsxExportOptions {
  /** 输出文件名（不含或含 .xlsx 后缀均可） */
  filename?: string
  /** 默认工作表名称（single-sheet 模式生效，缺省取模板名或「导出数据」） */
  sheetName?: string
  /** 工作表组织方式：single-sheet（默认，单表纵向排列）| sheet-per-table（单据摘要与每个表格分 Sheet） */
  sheetMode?: XlsxSheetMode
  /** 是否导出单据头/尾等非表格文本字段（默认 true） */
  includeHeaderFields?: boolean
  /** 是否将条码/二维码导出为原始编码值文本（默认 true） */
  includeCodesAsText?: boolean
  /** 是否将可解析的纯数字/千分位数值写入 Excel 真实 number 类型（默认 true） */
  parseNumbers?: boolean
  /** 文档创建者元数据 */
  creator?: string
  /** 告警回调 */
  onWarning?: (warning: XlsxExportWarning) => void
}

export interface XlsxExportResult extends ExportResult {
  sheetCount: number
  rowCount: number
  warnings: XlsxExportWarning[]
}

export type XlsxCellStyleIndex = 0 | 1 | 2 | 3

export interface XlsxCell {
  /** 单元格值：number 写入真实数值类型，string 写入内联文本 */
  value: string | number
  /** 样式索引：0=默认文本，1=表头（加粗+浅灰底+细框），2=数据（细框），3=汇总（加粗+细框） */
  style: XlsxCellStyleIndex
  colspan?: number
  rowspan?: number
}

export interface XlsxRow {
  cells: Array<XlsxCell | null>
}

export interface XlsxSheetModel {
  name: string
  rows: XlsxRow[]
}
