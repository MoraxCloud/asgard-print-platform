// src/index.ts
import {
  defineExportPlugin,
  registerExportPlugin,
  registerPluginMessages
} from "@worm-print-platform/core";

// src/exporter.ts
import ExcelJS from "exceljs";
import { millimetersToInches, mmToPoints } from "@worm-print-platform/core";

// src/layout.ts
import {
  bindData,
  evaluateTemplate,
  getPaperDimensions,
  isMultiPageTemplate,
  paginate
} from "@worm-print-platform/core";
function isTableElement(el) {
  return el.type === "table" || el.printElementType?.type === "table";
}
function resolveSliceRows(element, section, pageIndex, totalPages, printData) {
  const allRows = Array.isArray(element.options?._renderRows) ? element.options._renderRows : [];
  if (allRows.length === 0) return [];
  const repeatHeaderCount = Number(element.options?._repeatHeaderCount ?? 0);
  const subtotalRows = Array.isArray(element.options?._subtotalTemplates) ? element.options._subtotalTemplates : [];
  const footerRows = Array.isArray(element.options?._footerRows) ? element.options._footerRows : [];
  const summaryRows = Array.isArray(element.options?._summaryRows) ? element.options._summaryRows : [];
  const start = section.startRow ?? 0;
  const end = section.endRow ?? allRows.length;
  const out = [];
  if (section.repeatHeader && repeatHeaderCount > 0) {
    out.push(...allRows.slice(0, repeatHeaderCount));
  }
  const bodySlice = allRows.slice(start, end);
  out.push(...bodySlice);
  const dataSourceKey = element.options?.dataSource;
  const sourceList = dataSourceKey && Array.isArray(printData[dataSourceKey]) ? printData[dataSourceKey] : [];
  const dataRowIndices = bodySlice.map((r, idx) => r.type === "data" ? start + idx - repeatHeaderCount : -1).filter((i) => i >= 0 && i < sourceList.length);
  const pageDataRecords = dataRowIndices.map((i) => sourceList[i]);
  const evalCtx = {
    ...printData,
    pageIndex,
    totalPages,
    rows: pageDataRecords,
    ...dataSourceKey ? { [dataSourceKey]: pageDataRecords, pageRows: pageDataRecords } : { pageRows: pageDataRecords }
  };
  const evalCells = (rows, usePageData) => rows.map((row) => ({
    ...row,
    cells: row.cells.map((cell) => {
      if (!cell.rawFormatter) return cell;
      try {
        const ctx = usePageData ? evalCtx : { ...printData, pageIndex, totalPages };
        const evaluated = evaluateTemplate(cell.rawFormatter, ctx);
        return { ...cell, content: evaluated };
      } catch {
        return cell;
      }
    })
  }));
  if (section.subtotal && subtotalRows.length > 0) {
    out.push(...evalCells(subtotalRows, true));
  }
  if (section.footer && footerRows.length > 0) {
    out.push(...evalCells(footerRows, false));
  }
  if (section.summary && summaryRows.length > 0) {
    out.push(...evalCells(summaryRows, false));
  }
  return out.map((row) => ({
    ...row,
    cells: row.cells.map((cell) => {
      if (!cell.rawFormatter || row.type === "subtotal" || row.type === "footer" || row.type === "summary") {
        return cell;
      }
      if (/pageIndex|totalPages/.test(cell.rawFormatter)) {
        try {
          return { ...cell, content: evaluateTemplate(cell.rawFormatter, { ...printData, pageIndex, totalPages }) };
        } catch {
          return cell;
        }
      }
      return cell;
    })
  }));
}
function buildDefaultMeasuredMap(boundTemplate) {
  const map = /* @__PURE__ */ new Map();
  for (const el of boundTemplate.elements) {
    const renderRows = Array.isArray(el.options?._renderRows) ? el.options._renderRows : void 0;
    if (renderRows && renderRows.length > 0) {
      const measuredRowHeights = renderRows.map((r) => Math.max(4, Number(r.height ?? 8)));
      const repeatHeaderCount = Number(el.options?._repeatHeaderCount ?? 0);
      const repeatHeaderHeight = measuredRowHeights.slice(0, repeatHeaderCount).reduce((s, h) => s + h, 0);
      const measuredHeight = measuredRowHeights.reduce((s, h) => s + h, 0);
      map.set(el.id, { id: el.id, measuredHeight, measuredRowHeights, repeatHeaderHeight });
    } else {
      map.set(el.id, { id: el.id, measuredHeight: Math.max(1, Number(el.options?.height ?? 10)) });
    }
  }
  return map;
}
function resolveLayoutsForTemplate(boundTemplate, providedLayouts) {
  if (providedLayouts && providedLayouts.length > 0) {
    return [...providedLayouts];
  }
  return paginate(boundTemplate, buildDefaultMeasuredMap(boundTemplate));
}
function getTemplatesList(template) {
  if (isMultiPageTemplate(template)) {
    return template.pages;
  }
  return [template];
}
function resolveExportPages(pages, template, printData) {
  const templates = getTemplatesList(template);
  const resolved = [];
  const providedLayouts = pages.map((p) => p.pageLayout).filter((l) => Boolean(l && Array.isArray(l.sections)));
  let globalPageCursor = 0;
  for (let tIdx = 0; tIdx < templates.length; tIdx++) {
    const rawTpl = templates[tIdx];
    const bound = bindData(rawTpl, printData);
    const dim = getPaperDimensions(bound);
    const layouts = templates.length === 1 && providedLayouts.length > 0 ? providedLayouts : resolveLayoutsForTemplate(bound);
    const elementMap = /* @__PURE__ */ new Map();
    for (const el of bound.elements) elementMap.set(el.id, el);
    for (let lIdx = 0; lIdx < layouts.length; lIdx++) {
      const layout = layouts[lIdx];
      const sourcePage = pages[globalPageCursor];
      const widthMm = typeof sourcePage?.widthMm === "number" && sourcePage.widthMm > 0 ? sourcePage.widthMm : dim.width;
      const heightMm = typeof sourcePage?.heightMm === "number" && sourcePage.heightMm > 0 ? sourcePage.heightMm : dim.height;
      resolved.push({
        pageIndex: globalPageCursor + 1,
        totalPages: 0,
        // 汇总后回填
        widthMm,
        heightMm,
        template: bound,
        sourcePage,
        tableSlices: [],
        nonTableElements: []
      });
      const target = resolved[resolved.length - 1];
      for (const hEl of bound.header?.elements ?? []) {
        if (!isTableElement(hEl)) target.nonTableElements.push(hEl);
      }
      const seenNonTable = /* @__PURE__ */ new Set();
      for (const section of layout.sections) {
        const el = elementMap.get(section.elementId);
        if (!el) continue;
        if (isTableElement(el)) {
          const colWidthsMm = Array.isArray(el.options?.tableColWidths) ? el.options.tableColWidths : [];
          const rows = resolveSliceRows(el, section, globalPageCursor + 1, layouts.length, printData);
          target.tableSlices.push({
            element: el,
            colWidthsMm,
            rows,
            isContinuation: Boolean(section.repeatHeader)
          });
        } else if (!seenNonTable.has(el.id)) {
          seenNonTable.add(el.id);
          target.nonTableElements.push(el);
        }
      }
      for (const fEl of bound.footer?.elements ?? []) {
        if (!isTableElement(fEl)) target.nonTableElements.push(fEl);
      }
      globalPageCursor++;
    }
  }
  const total = resolved.length;
  for (const page of resolved) {
    page.totalPages = total;
  }
  return resolved;
}

// src/exporter.ts
var MM_TO_EXCEL_COL_WIDTH = 0.48;
var XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
function mapPaperSize(paperSize) {
  switch (paperSize) {
    case "A3":
      return 8;
    case "A4":
      return 9;
    case "A5":
      return 11;
    case "Letter":
      return 1;
    case "Legal":
      return 5;
    default:
      return 9;
  }
}
function sanitizeSheetName(raw, usedNames) {
  const cleaned = (raw || "Sheet").replace(/[\\/?*[\]:]/g, "_").trim().slice(0, 31) || "Sheet";
  let candidate = cleaned;
  let suffix = 2;
  while (usedNames.has(candidate)) {
    const tag = `_${suffix++}`;
    candidate = `${cleaned.slice(0, 31 - tag.length)}${tag}`;
  }
  usedNames.add(candidate);
  return candidate;
}
function toArgb(color) {
  if (!color || typeof color !== "string") return void 0;
  const trimmed = color.trim();
  if (trimmed === "transparent") return void 0;
  const hex = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    const expanded = hex.split("").map((c) => c + c).join("");
    return `FF${expanded.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    return `FF${hex.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{8}$/.test(hex)) {
    return hex.toUpperCase();
  }
  return void 0;
}
function mapBorderStyle(border) {
  if (!border || border.style === "none" || border.width <= 0) return void 0;
  const style = border.style === "dashed" ? "dashed" : border.style === "dotted" ? "dotted" : border.style === "double" ? "double" : border.width >= 1.5 ? "medium" : "thin";
  const argb = toArgb(border.color) ?? "FF333333";
  return { style, color: { argb } };
}
function resolveCellValue(rawText, rowType) {
  const text = rawText ?? "";
  const trimmed = text.trim();
  if (!trimmed) return { value: "" };
  if (rowType === "subtotal" || rowType === "summary") {
    const currencyMatch = trimmed.match(/^([¥$€£])?\s*(-?\d{1,3}(?:,\d{3})*(?:\.\d+)?|-?\d+(?:\.\d+)?)\s*(%)?$/);
    if (currencyMatch) {
      const [, prefix, numStr, percent] = currencyMatch;
      const numeric = Number(numStr.replace(/,/g, ""));
      if (Number.isFinite(numeric)) {
        const decimals = numStr.includes(".") ? numStr.split(".")[1].length : 0;
        const decFmt = decimals > 0 ? `.${"0".repeat(decimals)}` : "";
        if (percent) {
          return { value: numeric / 100, numFmt: `0${decFmt}%` };
        }
        const thousand = numStr.includes(",") ? "#,##0" : "0";
        const fmt = prefix ? `"${prefix}"${thousand}${decFmt}` : `${thousand}${decFmt}`;
        return { value: numeric, numFmt: fmt };
      }
    }
    return { value: text };
  }
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/.test(trimmed)) {
    return { value: trimmed, numFmt: "@" };
  }
  if (/^0\d+$/.test(trimmed) || /^-?\d+$/.test(trimmed) && trimmed.replace("-", "").length >= 12) {
    return { value: trimmed, numFmt: "@" };
  }
  if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(trimmed)) {
    const numeric = Number(trimmed.replace(/,/g, ""));
    if (Number.isFinite(numeric)) {
      const decimals = trimmed.includes(".") ? trimmed.split(".")[1].length : 0;
      return { value: numeric, numFmt: decimals > 0 ? `#,##0.${"0".repeat(decimals)}` : "#,##0" };
    }
  }
  return { value: text };
}
function extractDataUrlImage(src) {
  if (!src || typeof src !== "string") return null;
  const match = src.match(/^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const ext = match[1].toLowerCase().startsWith("jp") ? "jpeg" : "png";
  return { data: match[2].replace(/\s+/g, ""), extension: ext };
}
function toBase64(data) {
  if (typeof data === "string") {
    const idx = data.indexOf("base64,");
    return idx >= 0 ? data.slice(idx + 7) : data;
  }
  if (typeof Buffer !== "undefined") {
    return Buffer.from(data).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < data.length; i++) {
    binary += String.fromCharCode(data[i]);
  }
  return btoa(binary);
}
function applyCellStyle(excelCell, cell, rowType) {
  const fontColor = toArgb(cell.color);
  excelCell.font = {
    name: cell.fontFamily || void 0,
    size: cell.fontSize ?? 10,
    bold: cell.fontWeight === "bold" || Number(cell.fontWeight) >= 600 || rowType === "header" || rowType === "subtotal" || rowType === "summary",
    color: fontColor ? { argb: fontColor } : void 0
  };
  const hAlign = cell.align === "center" || cell.align === "right" || cell.align === "left" ? cell.align : "left";
  const vAlign = cell.valign === "top" || cell.valign === "bottom" || cell.valign === "middle" ? cell.valign : "middle";
  excelCell.alignment = {
    horizontal: hAlign,
    vertical: vAlign,
    wrapText: cell.wordWrap !== false
  };
  const bgArgb = toArgb(cell.backgroundColor);
  if (bgArgb) {
    excelCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: bgArgb }
    };
  }
  if (cell.borders) {
    const border = {};
    const top = mapBorderStyle(cell.borders.top);
    const right = mapBorderStyle(cell.borders.right);
    const bottom = mapBorderStyle(cell.borders.bottom);
    const left = mapBorderStyle(cell.borders.left);
    if (top) border.top = top;
    if (right) border.right = right;
    if (bottom) border.bottom = bottom;
    if (left) border.left = left;
    if (Object.keys(border).length > 0) {
      excelCell.border = border;
    }
  }
}
function colNumberToLetter(col) {
  let n = Math.max(1, col);
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}
function applyPageSetup(worksheet, template, maxRow, maxCol) {
  const margins = template.margins ?? { top: 10, right: 10, bottom: 10, left: 10 };
  worksheet.pageSetup = {
    paperSize: mapPaperSize(template.paperSize),
    orientation: template.orientation === "landscape" ? "landscape" : "portrait",
    margins: {
      top: Number(millimetersToInches(margins.top).toFixed(3)),
      right: Number(millimetersToInches(margins.right).toFixed(3)),
      bottom: Number(millimetersToInches(margins.bottom).toFixed(3)),
      left: Number(millimetersToInches(margins.left).toFixed(3)),
      header: Number(millimetersToInches(template.header?.height ?? 0).toFixed(3)),
      footer: Number(millimetersToInches(template.footer?.height ?? 0).toFixed(3))
    },
    fitToPage: false,
    printArea: maxRow > 0 && maxCol > 0 ? `A1:${colNumberToLetter(maxCol)}${maxRow}` : void 0
  };
}
function overlapsExistingMerge(ranges, r1, c1, r2, c2) {
  return ranges.some((m) => !(r2 < m.r1 || r1 > m.r2 || c2 < m.c1 || c1 > m.c2));
}
function writeTableSliceToSheet(worksheet, slice, cursor, skipHeaderRows) {
  const rows = skipHeaderRows ? slice.rows.filter((r) => r.type !== "header") : slice.rows;
  if (rows.length === 0) return;
  slice.colWidthsMm.forEach((w, idx) => {
    if (typeof w === "number" && w > 0) {
      cursor.colWidthsMm[idx] = Math.max(cursor.colWidthsMm[idx] ?? 0, w);
    }
  });
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const renderRow = rows[rIdx];
    const excelRowNum = cursor.rowOffset + rIdx + 1;
    const excelRow = worksheet.getRow(excelRowNum);
    if (renderRow.height > 0) {
      excelRow.height = Number(mmToPoints(renderRow.height).toFixed(2));
    }
    const colCount = renderRow.cells.length;
    if (colCount > cursor.maxCol) cursor.maxCol = colCount;
    for (let cIdx = 0; cIdx < colCount; cIdx++) {
      const cell = renderRow.cells[cIdx];
      if (cell.merged) continue;
      const excelColNum = cIdx + 1;
      const excelCell = excelRow.getCell(excelColNum);
      const resolved = resolveCellValue(cell.content, renderRow.type);
      excelCell.value = resolved.value;
      if (resolved.numFmt) {
        excelCell.numFmt = resolved.numFmt;
      }
      applyCellStyle(excelCell, cell, renderRow.type);
      const rowspan = Math.max(1, cell.rowspan || 1);
      const colspan = Math.max(1, cell.colspan || 1);
      if (rowspan > 1 || colspan > 1) {
        const endRow = Math.min(cursor.rowOffset + rows.length, excelRowNum + rowspan - 1);
        const endCol = excelColNum + colspan - 1;
        if (endCol > cursor.maxCol) cursor.maxCol = endCol;
        if (!overlapsExistingMerge(cursor.mergedRanges, excelRowNum, excelColNum, endRow, endCol)) {
          worksheet.mergeCells(excelRowNum, excelColNum, endRow, endCol);
          cursor.mergedRanges.push({ r1: excelRowNum, c1: excelColNum, r2: endRow, c2: endCol });
        }
      }
    }
  }
  cursor.rowOffset += rows.length;
}
function estimateAnchorCell(el, colWidthsMm, fallbackRow) {
  const leftMm = Number(el.options?.left ?? 0);
  const topMm = Number(el.options?.top ?? 0);
  let col = 0;
  let accMm = 0;
  for (let i = 0; i < colWidthsMm.length; i++) {
    const w = colWidthsMm[i] || 20;
    if (leftMm < accMm + w) {
      col = i;
      break;
    }
    accMm += w;
    col = i + 1;
  }
  const row = Math.max(0, Math.min(fallbackRow, Math.floor(topMm / 8)));
  return { col, row };
}
async function handleNonTableElements(workbook, worksheet, elements, pageIndex, printData, cursor, options, emitWarning) {
  const strategy = options.nonTableStrategy ?? "embed";
  for (const el of elements) {
    const elType = el.type || el.printElementType?.type || "unknown";
    if (strategy === "warn") {
      emitWarning({
        code: "NON_TABLE_IGNORED",
        elementId: el.id,
        elementType: elType,
        pageIndex,
        message: `\u5DF2\u5FFD\u7565\u975E\u8868\u683C\u5143\u7D20\uFF08${elType}#${el.id}\uFF09\uFF0C\u672A\u5199\u5165\u5DE5\u4F5C\u8868`
      });
      continue;
    }
    let payload;
    if (options.renderElementToImage) {
      payload = await options.renderElementToImage(el, { pageIndex, printData });
    } else if (elType === "image") {
      payload = extractDataUrlImage(el.options?.src);
    }
    if (payload) {
      const imageId = workbook.addImage({
        base64: toBase64(payload.data),
        extension: payload.extension
      });
      const anchor = estimateAnchorCell(el, cursor.colWidthsMm, cursor.rowOffset);
      const widthPx = payload.widthPx ?? Math.max(24, Math.round(Number(el.options?.width ?? 30) * 3.78));
      const heightPx = payload.heightPx ?? Math.max(24, Math.round(Number(el.options?.height ?? 15) * 3.78));
      worksheet.addImage(imageId, {
        tl: { col: anchor.col, row: anchor.row },
        ext: { width: widthPx, height: heightPx }
      });
    } else {
      emitWarning({
        code: "NON_TABLE_EMBED_FALLBACK",
        elementId: el.id,
        elementType: elType,
        pageIndex,
        message: `\u975E\u8868\u683C\u5143\u7D20\uFF08${elType}#${el.id}\uFF09\u672A\u80FD\u751F\u6210\u53EF\u5D4C\u5165\u56FE\u7247\uFF0C\u5DF2\u8DF3\u8FC7\u5E76\u8BB0\u5F55\u544A\u8B66`
      });
    }
  }
}
function applyColumnWidths(worksheet, colWidthsMm) {
  colWidthsMm.forEach((wMm, idx) => {
    if (wMm > 0) {
      const width = Math.max(4, Math.min(80, Number((wMm * MM_TO_EXCEL_COL_WIDTH).toFixed(2))));
      worksheet.getColumn(idx + 1).width = width;
    }
  });
}
function resolveFilename(options, template) {
  const base = options.filename?.trim() || template.name?.trim() || "export";
  return base.toLowerCase().endsWith(".xlsx") ? base : `${base}.xlsx`;
}
function tableSignature(slice) {
  const cols = slice.colWidthsMm.length || (slice.rows[0]?.cells.length ?? 0);
  return `${slice.element.id}:${cols}`;
}
async function exportToXlsx(input, options = {}) {
  const warnings = [];
  const emitWarning = (w) => {
    warnings.push(w);
    options.onWarning?.(w);
  };
  const workbook = new ExcelJS.Workbook();
  workbook.creator = options.creator ?? "worm-print-platform";
  workbook.created = /* @__PURE__ */ new Date();
  const resolvedPages = resolveExportPages(input.pages ?? [], input.template, input.printData ?? {});
  const usedSheetNames = /* @__PURE__ */ new Set();
  const mode = options.multiPageMode ?? "sheet-per-page";
  if (resolvedPages.length === 0) {
    emitWarning({
      code: "EMPTY_PAGES",
      message: "\u672A\u68C0\u6D4B\u5230\u53EF\u5BFC\u51FA\u7684\u5206\u9875\u5185\u5BB9\uFF0C\u5DF2\u751F\u6210\u7A7A\u767D\u5DE5\u4F5C\u8868"
    });
    const sheet = workbook.addWorksheet(sanitizeSheetName("Sheet1", usedSheetNames));
    applyPageSetup(sheet, input.template, 1, 1);
  } else if (mode === "continuous") {
    const firstPage = resolvedPages[0];
    const rawName = typeof options.sheetName === "function" ? options.sheetName(1, firstPage.sourcePage ?? { html: "", widthMm: firstPage.widthMm, heightMm: firstPage.heightMm }) : options.sheetName || firstPage.template.name || "Sheet1";
    const sheet = workbook.addWorksheet(sanitizeSheetName(rawName, usedSheetNames));
    const cursor = { rowOffset: 0, maxCol: 0, colWidthsMm: [], mergedRanges: [] };
    const seenSignatures = /* @__PURE__ */ new Set();
    for (const page of resolvedPages) {
      for (const slice of page.tableSlices) {
        const sig = tableSignature(slice);
        const isDuplicateHeader = slice.isContinuation || seenSignatures.has(sig);
        writeTableSliceToSheet(sheet, slice, cursor, isDuplicateHeader);
        seenSignatures.add(sig);
      }
      await handleNonTableElements(
        workbook,
        sheet,
        page.nonTableElements,
        page.pageIndex,
        input.printData ?? {},
        cursor,
        options,
        emitWarning
      );
    }
    applyColumnWidths(sheet, cursor.colWidthsMm);
    applyPageSetup(sheet, firstPage.template, cursor.rowOffset, cursor.maxCol);
  } else {
    for (const page of resolvedPages) {
      const fallbackName = page.template.name ? `${page.template.name}_${page.pageIndex}` : `Page_${page.pageIndex}`;
      const rawName = typeof options.sheetName === "function" ? options.sheetName(page.pageIndex, page.sourcePage ?? { html: "", widthMm: page.widthMm, heightMm: page.heightMm }) : options.sheetName ? resolvedPages.length > 1 ? `${options.sheetName}_${page.pageIndex}` : options.sheetName : fallbackName;
      const sheet = workbook.addWorksheet(sanitizeSheetName(rawName, usedSheetNames));
      const cursor = { rowOffset: 0, maxCol: 0, colWidthsMm: [], mergedRanges: [] };
      for (const slice of page.tableSlices) {
        writeTableSliceToSheet(sheet, slice, cursor, false);
        if (page.tableSlices.length > 1) cursor.rowOffset += 1;
      }
      await handleNonTableElements(
        workbook,
        sheet,
        page.nonTableElements,
        page.pageIndex,
        input.printData ?? {},
        cursor,
        options,
        emitWarning
      );
      applyColumnWidths(sheet, cursor.colWidthsMm);
      applyPageSetup(sheet, page.template, cursor.rowOffset, cursor.maxCol);
    }
  }
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: XLSX_MIME });
  const filename = resolveFilename(options, input.template);
  return { filename, blob, warnings };
}

// src/i18n/zh-CN.json
var zh_CN_default = {
  "export-xlsx": {
    "export-xlsx.name": "Excel \u5BFC\u51FA\u63D2\u4EF6",
    "export-xlsx.description": "\u5C06\u6253\u5370\u6A21\u677F\u4E0E\u5206\u9875\u6570\u636E\u5BFC\u51FA\u4E3A .xlsx \u5DE5\u4F5C\u7C3F",
    "export-xlsx.warning.nonTableIgnored": "\u5DF2\u5FFD\u7565\u975E\u8868\u683C\u5143\u7D20\uFF08{type}#{id}\uFF09\uFF0C\u672A\u5199\u5165\u5DE5\u4F5C\u8868",
    "export-xlsx.warning.nonTableImageFallback": "\u975E\u8868\u683C\u5143\u7D20\uFF08{type}#{id}\uFF09\u672A\u80FD\u751F\u6210\u56FE\u7247\uFF0C\u5DF2\u964D\u7EA7\u4E3A\u544A\u8B66\u63D0\u793A",
    "export-xlsx.warning.emptyPages": "\u672A\u68C0\u6D4B\u5230\u53EF\u5BFC\u51FA\u7684\u5206\u9875\u5185\u5BB9\uFF0C\u5DF2\u751F\u6210\u7A7A\u767D\u5DE5\u4F5C\u8868"
  }
};

// src/i18n/en-US.json
var en_US_default = {
  "export-xlsx": {
    "export-xlsx.name": "Excel Export Plugin",
    "export-xlsx.description": "Export print templates and paginated data into .xlsx workbooks",
    "export-xlsx.warning.nonTableIgnored": "Ignored non-table element ({type}#{id})",
    "export-xlsx.warning.nonTableImageFallback": "Failed to embed non-table element ({type}#{id}) as image",
    "export-xlsx.warning.emptyPages": "No paginated content found; generated an empty worksheet"
  }
};

// src/index.ts
var PLUGIN_ID = "export-xlsx";
var PLUGIN_VERSION = "0.1.0";
registerPluginMessages("zh-CN", PLUGIN_ID, zh_CN_default[PLUGIN_ID]);
registerPluginMessages("en-US", PLUGIN_ID, en_US_default[PLUGIN_ID]);
var exportXlsxPlugin = defineExportPlugin({
  id: PLUGIN_ID,
  version: PLUGIN_VERSION,
  formats: ["xlsx"],
  export(input, options) {
    return exportToXlsx(input, options);
  }
});
var disposeExportXlsxPlugin = registerExportPlugin(exportXlsxPlugin);
export {
  PLUGIN_ID,
  PLUGIN_VERSION,
  disposeExportXlsxPlugin,
  exportToXlsx,
  exportXlsxPlugin,
  resolveCellValue,
  resolveExportPages,
  sanitizeSheetName
};
