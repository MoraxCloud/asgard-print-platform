// src/index.ts
import {
  defineExportPlugin,
  registerExportPlugin,
  registerPluginMessages
} from "@worm-print-platform/core";

// src/extract.ts
import {
  bindData,
  normalizeTemplate
} from "@worm-print-platform/core";
var DECORATIVE_TYPES = /* @__PURE__ */ new Set(["hline", "vline", "rect", "oval", "image"]);
var CODE_TYPES = /* @__PURE__ */ new Set(["barcode", "qrcode"]);
function parseExcelCellValue(raw, parseNumbers = true) {
  const trimmed = raw.trim();
  if (!parseNumbers || !trimmed) return trimmed;
  if (/^-?0\d+$/.test(trimmed)) return trimmed;
  const normalized = trimmed.replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return trimmed;
  const intPart = normalized.replace(/^-/, "").split(".")[0] ?? "";
  if (intPart.length >= 12) return trimmed;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : trimmed;
}
function stripHtmlTags(raw) {
  return raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
function isPurePageNumberPlaceholder(text) {
  if (!/\{(?:pageIndex|totalPages)\b|\b(?:pageIndex|totalPages)\b/.test(text)) return false;
  const stripped = text.replace(/\{[^}]*\}/g, "").replace(/[第页共/／\s()（）\-—:：]/g, "");
  return stripped.length === 0;
}
function extractElementText(el, includeCodesAsText) {
  const o = el.options ?? {};
  if (o.visible === false) return "";
  const type = String(el.type ?? el.printElementType?.type ?? "");
  if (DECORATIVE_TYPES.has(type)) return "";
  if (CODE_TYPES.has(type)) {
    if (!includeCodesAsText) return "";
    return String(o.formatter ?? o.testData ?? "").trim();
  }
  if (type === "div") {
    const items = Array.isArray(o._divItems) ? o._divItems : void 0;
    if (items) {
      return items.filter((it) => !it.isPlaceholder).flatMap((it) => (it.elements ?? []).map((c) => extractElementText(c, includeCodesAsText))).filter(Boolean).join(" ");
    }
    const children = Array.isArray(o.children) ? o.children : [];
    return children.map((c) => extractElementText(c, includeCodesAsText)).filter(Boolean).join(" ");
  }
  if (type === "cell") {
    const children = Array.isArray(o._cellChildren) ? o._cellChildren : Array.isArray(o.children) ? o.children : [];
    return children.map((c) => extractElementText(c, includeCodesAsText)).filter(Boolean).join(" ");
  }
  if (type === "html") {
    return stripHtmlTags(String(o.html ?? o.formatter ?? o.testData ?? ""));
  }
  if (type === "checkboxLabel" || type === "checkbox") {
    const label = String(o.label ?? o.formatter ?? o.testData ?? "").trim();
    const checked = o.checked === true || o.checked === "true" || o.value === true || o.value === "true";
    return label ? `${checked ? "\u2611" : "\u2610"} ${label}` : checked ? "\u2611" : "\u2610";
  }
  const text = String(o.formatter ?? o.text ?? o.testData ?? "").trim();
  return isPurePageNumberPlaceholder(text) ? "" : text;
}
function extractTableRows(el, parseNumbers) {
  const o = el.options ?? {};
  const rawRows = Array.isArray(o._renderRows) ? o._renderRows : o.tableRows;
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];
  const out = [];
  for (const row of rawRows) {
    if (!row) continue;
    if (row.type === "subtotal") continue;
    if (row.visible === false) continue;
    const isHeader = row.type === "header";
    const isSummary = row.type === "summary" || row.type === "footer";
    const style = isHeader ? 1 : isSummary ? 3 : 2;
    const cells = [];
    for (const cell of row.cells ?? []) {
      if (!cell || cell.merged) {
        cells.push(null);
        continue;
      }
      let text = String(cell.content ?? cell.formatter ?? "").trim();
      if (!text && Array.isArray(cell.children) && cell.children.length > 0) {
        text = cell.children.map((child) => extractElementText(child, true)).filter(Boolean).join(" ");
      }
      const value = isHeader ? text : parseExcelCellValue(text, parseNumbers);
      cells.push({
        value,
        style,
        // 仅保留表头自身的多级合并，数据区零冗余合并以保障筛选/排序
        colspan: isHeader ? Math.max(1, cell.colspan ?? 1) : 1,
        rowspan: isHeader ? Math.max(1, cell.rowspan ?? 1) : 1
      });
    }
    if (cells.some((c) => c !== null)) {
      out.push({ cells });
    }
  }
  return out;
}
function resolveDivItemOffsets(o) {
  const offsets = /* @__PURE__ */ new Map();
  const rows = Array.isArray(o._divRows) ? o._divRows : void 0;
  if (rows) {
    for (const row of rows) {
      for (const item of row.items ?? []) {
        if (item.index === void 0) continue;
        offsets.set(item.index, { top: Number(row.top ?? 0), left: Number(item.left ?? 0) });
      }
    }
  }
  return offsets;
}
function collectElementsRecursive(elements, offsetTop, offsetLeft, targetBlocks, targetTexts, targetTables, options) {
  for (const el of elements ?? []) {
    const o = el.options ?? {};
    if (o.visible === false) continue;
    const type = String(el.type ?? el.printElementType?.type ?? "");
    const top = offsetTop + Number(o.top ?? 0);
    const left = offsetLeft + Number(o.left ?? 0);
    if (type === "table") {
      const rows = extractTableRows(el, options.parseNumbers);
      if (rows.length > 0) {
        const table = {
          id: el.id,
          title: String(o.title ?? o.tableTitle ?? "").trim() || `\u6570\u636E\u8868${targetTables.length + 1}`,
          top,
          left,
          rows
        };
        targetTables.push(table);
        targetBlocks.push({ kind: "table", top, left, table });
      }
      continue;
    }
    if (type === "div" && Array.isArray(o._divItems)) {
      const items = o._divItems;
      const offsets = resolveDivItemOffsets(o);
      items.forEach((item, position) => {
        if (item.isPlaceholder || !Array.isArray(item.elements)) return;
        const index = item.index ?? position;
        const pos = offsets.get(index) ?? { top: position * 1e3, left: 0 };
        collectElementsRecursive(
          item.elements,
          top + pos.top,
          left + pos.left,
          targetBlocks,
          targetTexts,
          targetTables,
          options
        );
      });
      continue;
    }
    const children = type === "cell" && Array.isArray(o._cellChildren) ? o._cellChildren : el.children ?? (Array.isArray(o.children) ? o.children : void 0);
    if (Array.isArray(children) && children.length > 0) {
      collectElementsRecursive(children, top, left, targetBlocks, targetTexts, targetTables, options);
      continue;
    }
    const text = extractElementText(el, options.includeCodesAsText);
    if (text) {
      targetTexts.push({ top, left, text });
      targetBlocks.push({ kind: "text", top, left, text });
    }
  }
}
function groupTextItemsToRows(items) {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => a.top - b.top || a.left - b.left);
  const groups = [];
  for (const item of sorted) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(item.top - last[0].top) <= 3) {
      last.push(item);
    } else {
      groups.push([item]);
    }
  }
  return groups.map((group) => {
    group.sort((a, b) => a.left - b.left);
    return {
      cells: group.map((item) => ({ value: item.text, style: 0 }))
    };
  });
}
function extractDocumentData(template, printData, options = {}) {
  const includeCodesAsText = options.includeCodesAsText !== false;
  const parseNumbers = options.parseNumbers !== false;
  const templates = normalizeTemplate(template);
  const blocks = [];
  const headerFields = [];
  const tables = [];
  const footerFields = [];
  let pageOffsetTop = 0;
  for (const tpl of templates) {
    const bound = bindData(tpl, printData);
    collectElementsRecursive(bound.header?.elements, pageOffsetTop, 0, blocks, headerFields, tables, { includeCodesAsText, parseNumbers });
    const bodyBaseTop = pageOffsetTop + Number(bound.header?.height ?? 0) + 100;
    collectElementsRecursive(bound.elements, bodyBaseTop, 0, blocks, headerFields, tables, { includeCodesAsText, parseNumbers });
    const footerBaseTop = bodyBaseTop + 1e4;
    collectElementsRecursive(bound.footer?.elements, footerBaseTop, 0, blocks, footerFields, tables, { includeCodesAsText, parseNumbers });
    pageOffsetTop += 2e4;
  }
  blocks.sort((a, b) => a.top - b.top || a.left - b.left);
  return { blocks, headerFields, tables, footerFields };
}

// src/xlsx-builder.ts
import { strToU8, zipSync } from "fflate";
var XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
function escapeXml(raw) {
  return String(raw).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function colIndexToLetter(index) {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}
function sanitizeSheetName(raw, usedNames) {
  const cleaned = (raw || "Sheet").replace(/[:\\/?*\[\]]/g, "_").replace(/^'+|'+$/g, "").trim() || "Sheet";
  let base = cleaned.slice(0, 31);
  let candidate = base;
  let seq = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = `_${seq++}`;
    candidate = base.slice(0, Math.max(1, 31 - suffix.length)) + suffix;
  }
  usedNames.add(candidate.toLowerCase());
  return { name: candidate, changed: candidate !== raw };
}
function estimateDisplayWidth(val) {
  const s = String(val);
  const lines = s.split(/\r?\n/);
  let maxLen = 0;
  for (const line of lines) {
    let w = 0;
    for (const ch of Array.from(line)) {
      const cp = ch.codePointAt(0) ?? 0;
      w += cp > 11903 ? 2 : 1;
    }
    if (w > maxLen) maxLen = w;
  }
  return maxLen;
}
function buildStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><name val="Arial"/></font>
    <font><b/><sz val="10"/><name val="Arial"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF0F3F8"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD0D7DE"/></left>
      <right style="thin"><color rgb="FFD0D7DE"/></right>
      <top style="thin"><color rgb="FFD0D7DE"/></top>
      <bottom style="thin"><color rgb="FFD0D7DE"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;
}
function buildWorksheetXml(sheet) {
  const occupied = /* @__PURE__ */ new Set();
  const merges = [];
  const colWidths = /* @__PURE__ */ new Map();
  const rowXmls = [];
  for (let r = 0; r < sheet.rows.length; r++) {
    const row = sheet.rows[r];
    const rowNum = r + 1;
    const cellXmls = [];
    for (let c = 0; c < row.cells.length; c++) {
      const cell = row.cells[c];
      if (!cell) continue;
      const key = `${r}:${c}`;
      if (occupied.has(key)) continue;
      const colspan = Math.max(1, Math.floor(cell.colspan ?? 1));
      const rowspan = Math.max(1, Math.floor(cell.rowspan ?? 1));
      let safeColspan = colspan;
      let safeRowspan = rowspan;
      if (colspan > 1 || rowspan > 1) {
        let conflict = false;
        for (let dr = 0; dr < rowspan && !conflict; dr++) {
          for (let dc = 0; dc < colspan; dc++) {
            if (occupied.has(`${r + dr}:${c + dc}`)) {
              conflict = true;
              break;
            }
          }
        }
        if (conflict) {
          safeColspan = 1;
          safeRowspan = 1;
        } else {
          for (let dr = 0; dr < safeRowspan; dr++) {
            for (let dc = 0; dc < safeColspan; dc++) {
              occupied.add(`${r + dr}:${c + dc}`);
            }
          }
          const startRef = `${colIndexToLetter(c)}${rowNum}`;
          const endRef = `${colIndexToLetter(c + safeColspan - 1)}${rowNum + safeRowspan - 1}`;
          merges.push(`<mergeCell ref="${startRef}:${endRef}"/>`);
        }
      } else {
        occupied.add(key);
      }
      if (safeColspan === 1) {
        const w = Math.min(50, Math.max(8, estimateDisplayWidth(cell.value) + 3));
        colWidths.set(c, Math.max(colWidths.get(c) ?? 8, w));
      }
      const ref = `${colIndexToLetter(c)}${rowNum}`;
      if (typeof cell.value === "number" && Number.isFinite(cell.value)) {
        cellXmls.push(`<c r="${ref}" s="${cell.style}" t="n"><v>${cell.value}</v></c>`);
      } else {
        const str = String(cell.value ?? "");
        cellXmls.push(`<c r="${ref}" s="${cell.style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(str)}</t></is></c>`);
      }
    }
    if (cellXmls.length > 0) {
      rowXmls.push(`    <row r="${rowNum}">${cellXmls.join("")}</row>`);
    }
  }
  let colsXml = "";
  if (colWidths.size > 0) {
    const sorted = [...colWidths.entries()].sort((a, b) => a[0] - b[0]);
    const items = sorted.map(([idx, w]) => `    <col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`).join("\n");
    colsXml = `
  <cols>
${items}
  </cols>`;
  }
  const mergeXml = merges.length > 0 ? `
  <mergeCells count="${merges.length}">
    ${merges.join("\n    ")}
  </mergeCells>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${colsXml}
  <sheetData>
${rowXmls.join("\n")}
  </sheetData>${mergeXml}
</worksheet>`;
}
function buildXlsxArchive(sheets, meta = {}) {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: "Sheet1", rows: [] }];
  const files = {};
  const sheetOverrides = safeSheets.map((_, i) => `  <Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("\n");
  files["[Content_Types].xml"] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
${sheetOverrides}
</Types>`);
  files["_rels/.rels"] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  files["docProps/core.xml"] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:creator>${escapeXml(meta.creator || "worm-print-platform")}</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
</cp:coreProperties>`);
  const sheetTags = safeSheets.map((s, i) => `    <sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("\n");
  files["xl/workbook.xml"] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${sheetTags}
  </sheets>
</workbook>`);
  const wbRels = safeSheets.map((_, i) => `  <Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("\n");
  files["xl/_rels/workbook.xml.rels"] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${wbRels}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);
  files["xl/styles.xml"] = strToU8(buildStylesXml());
  for (let i = 0; i < safeSheets.length; i++) {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(buildWorksheetXml(safeSheets[i]));
  }
  const bytes = zipSync(files, { level: 6 });
  const blob = new Blob([bytes.buffer], { type: XLSX_MIME });
  return { bytes, blob };
}

// src/exporter.ts
function normalizeFilename(raw, templateName) {
  const base = (raw?.trim() || templateName?.trim() || "print-data").replace(/[\\/:*?"<>|]/g, "_");
  return base.toLowerCase().endsWith(".xlsx") ? base : `${base}.xlsx`;
}
function resolveTemplateName(template) {
  if ("pages" in template && Array.isArray(template.pages)) {
    return template.pages[0]?.name;
  }
  return template.name;
}
async function exportToXlsx(input, options = {}) {
  const warnings = [];
  const emitWarning = (w) => {
    warnings.push(w);
    options.onWarning?.(w);
  };
  const template = input.template;
  const printData = input.printData ?? {};
  const templateName = resolveTemplateName(template);
  const filename = normalizeFilename(options.filename, templateName);
  const sheetMode = options.sheetMode ?? "single-sheet";
  const includeHeaderFields = options.includeHeaderFields !== false;
  const extracted = extractDocumentData(template, printData, options);
  const usedNames = /* @__PURE__ */ new Set();
  const makeSafeName = (raw) => {
    const res = sanitizeSheetName(raw, usedNames);
    if (res.changed) {
      emitWarning({
        code: "SHEET_NAME_TRUNCATED",
        message: `\u5DE5\u4F5C\u8868\u540D\u79F0\u300C${raw}\u300D\u5DF2\u89C4\u8303\u5316\u4E3A\u300C${res.name}\u300D`
      });
    }
    return res.name;
  };
  const sheets = [];
  const headerRows = includeHeaderFields ? groupTextItemsToRows(extracted.headerFields) : [];
  const footerRows = includeHeaderFields ? groupTextItemsToRows(extracted.footerFields) : [];
  if (sheetMode === "sheet-per-table") {
    const summaryRows = [...headerRows, ...footerRows];
    if (summaryRows.length > 0) {
      sheets.push({ name: makeSafeName("\u5355\u636E\u4FE1\u606F"), rows: summaryRows });
    }
    for (const table of extracted.tables) {
      sheets.push({ name: makeSafeName(table.title), rows: table.rows });
    }
  } else {
    const rows = [];
    let pendingTexts = [];
    const flushTexts = () => {
      if (pendingTexts.length === 0) return;
      if (rows.length > 0) rows.push({ cells: [] });
      rows.push(...groupTextItemsToRows(pendingTexts));
      pendingTexts = [];
    };
    for (const block of extracted.blocks) {
      if (block.kind === "text") {
        if (!includeHeaderFields) continue;
        pendingTexts.push({ top: block.top, left: block.left, text: block.text });
      } else {
        flushTexts();
        if (rows.length > 0) rows.push({ cells: [] });
        rows.push(...block.table.rows);
      }
    }
    flushTexts();
    if (rows.length > 0) {
      sheets.push({
        name: makeSafeName(options.sheetName?.trim() || templateName?.trim() || "\u5BFC\u51FA\u6570\u636E"),
        rows
      });
    }
  }
  if (sheets.length === 0) {
    emitWarning({
      code: "EMPTY_EXPORT",
      message: "\u6A21\u677F\u672A\u5305\u542B\u53EF\u5BFC\u51FA\u7684\u6587\u672C\u6216\u8868\u683C\u6570\u636E\uFF0C\u5DF2\u751F\u6210\u7A7A\u767D\u5DE5\u4F5C\u8868"
    });
    sheets.push({ name: makeSafeName(options.sheetName?.trim() || "Sheet1"), rows: [] });
  }
  const { blob } = buildXlsxArchive(sheets, { creator: options.creator });
  const rowCount = sheets.reduce((sum, s) => sum + s.rows.filter((r) => r.cells.some((c) => c !== null)).length, 0);
  return {
    filename,
    blob,
    sheetCount: sheets.length,
    rowCount,
    warnings
  };
}

// src/i18n/zh-CN.json
var zh_CN_default = {
  "export-xlsx": {
    "export-xlsx.name": "Excel \u6570\u636E\u5BFC\u51FA\u63D2\u4EF6",
    "export-xlsx.description": "\u7EAF\u6570\u636E\u540C\u6E90 Excel\uFF08.xlsx\uFF09\u5BFC\u51FA\u63D2\u4EF6\uFF1A\u590D\u7528 core.bindData \u8DF3\u8FC7\u5206\u9875\uFF0C\u4FDD\u7559\u5B8C\u6574\u4E1A\u52A1\u6570\u636E\u3001\u6570\u503C\u7C7B\u578B\u4E0E\u6761\u7801\u7F16\u7801\u503C\uFF0C\u96F6\u591A\u4F59\u5408\u5E76\u4E0E DOM \u4F9D\u8D56",
    "export-xlsx.warning.emptyExport": "\u6A21\u677F\u672A\u5305\u542B\u53EF\u5BFC\u51FA\u7684\u6587\u672C\u6216\u8868\u683C\u6570\u636E\uFF0C\u5DF2\u751F\u6210\u7A7A\u767D\u5DE5\u4F5C\u8868",
    "export-xlsx.warning.sheetNameTruncated": "\u5DE5\u4F5C\u8868\u540D\u79F0\u300C{raw}\u300D\u5DF2\u89C4\u8303\u5316\u4E3A\u300C{normalized}\u300D"
  }
};

// src/i18n/en-US.json
var en_US_default = {
  "export-xlsx": {
    "export-xlsx.name": "Excel Data Export Plugin",
    "export-xlsx.description": "Data-first Excel (.xlsx) export plugin reusing core.bindData without pagination: clean tables, numeric values, barcode text values, zero DOM dependency",
    "export-xlsx.warning.emptyExport": "No exportable text or table data found; generated an empty worksheet",
    "export-xlsx.warning.sheetNameTruncated": 'Worksheet name "{raw}" normalized to "{normalized}"'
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
  buildXlsxArchive,
  colIndexToLetter,
  disposeExportXlsxPlugin,
  exportToXlsx,
  exportXlsxPlugin,
  extractDocumentData,
  groupTextItemsToRows,
  parseExcelCellValue,
  sanitizeSheetName
};
