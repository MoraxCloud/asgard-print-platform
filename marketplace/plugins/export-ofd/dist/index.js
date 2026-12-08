var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/index.ts
import {
  defineExportPlugin,
  registerExportPlugin,
  registerPluginMessages
} from "@worm-print-platform/core";

// src/exporter.ts
import { strToU8, zipSync } from "fflate";
import {
  bindData,
  composeContinuousHeight,
  evaluateTemplate,
  getPaperDimensions,
  isContinuousPaper,
  isMultiPageTemplate,
  pointsToMm as ptToMm,
  paginate
} from "@worm-print-platform/core";

// src/ofd-xml.ts
var OFD_NS = "http://www.ofdspec.org/2016";
function fmtMm(v) {
  const rounded = Math.round(v * 1e3) / 1e3;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}
function escapeXml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function parseCssColorToRgb(color) {
  if (!color) return void 0;
  const c = color.trim().toLowerCase();
  if (c === "none" || c === "transparent") return void 0;
  if (c === "black") return [0, 0, 0];
  if (c === "white") return [255, 255, 255];
  const hex = c.startsWith("#") ? c.slice(1) : "";
  if (/^[0-9a-f]{3}$/.test(hex)) {
    return [
      parseInt(hex[0] + hex[0], 16),
      parseInt(hex[1] + hex[1], 16),
      parseInt(hex[2] + hex[2], 16)
    ];
  }
  if (/^[0-9a-f]{6}$/.test(hex)) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16)
    ];
  }
  const rgbMatch = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }
  return void 0;
}
function buildOfdRootXml(meta) {
  const sigLine = meta.hasSignatures ? `
    <ofd:Signatures>Doc_0/Signs/Signatures.xml</ofd:Signatures>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:OFD xmlns:ofd="${OFD_NS}" Version="1.1" DocType="OFD">
  <ofd:DocBody>
    <ofd:DocInfo>
      <ofd:DocID>${escapeXml(meta.docId)}</ofd:DocID>
      <ofd:Title>${escapeXml(meta.title || "OFD Document")}</ofd:Title>
      <ofd:Author>${escapeXml(meta.author || "worm-print-platform")}</ofd:Author>
      <ofd:Creator>${escapeXml(meta.creator)}</ofd:Creator>
      <ofd:CreationDate>${escapeXml(meta.creationDate)}</ofd:CreationDate>
    </ofd:DocInfo>
    <ofd:DocRoot>Doc_0/Document.xml</ofd:DocRoot>${sigLine}
  </ofd:DocBody>
</ofd:OFD>
`;
}
function buildDocumentXml(maxUnitId, defaultWidthMm, defaultHeightMm, pages) {
  const pageAreaWidthMm = pages.reduce((max, page) => Math.max(max, page.widthMm), defaultWidthMm);
  const pageAreaHeightMm = pages.reduce((max, page) => Math.max(max, page.heightMm), defaultHeightMm);
  const pageLines = pages.map((p) => `    <ofd:Page ID="${p.id}" BaseLoc="Pages/Page_${p.index}/Content.xml"/>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Document xmlns:ofd="${OFD_NS}">
  <ofd:CommonData>
    <ofd:MaxUnitID>${maxUnitId}</ofd:MaxUnitID>
    <ofd:PageArea>
      <ofd:PhysicalBox>0 0 ${fmtMm(pageAreaWidthMm)} ${fmtMm(pageAreaHeightMm)}</ofd:PhysicalBox>
    </ofd:PageArea>
    <ofd:PublicRes>PublicRes.xml</ofd:PublicRes>
    <ofd:DocumentRes>DocumentRes.xml</ofd:DocumentRes>
  </ofd:CommonData>
  <ofd:Pages>
${pageLines}
  </ofd:Pages>
</ofd:Document>
`;
}
function buildPublicResXml(fonts) {
  const fontLines = fonts.map((f) => {
    const fileTag = f.fontFile ? `
      <ofd:FontFile>${escapeXml(f.fontFile)}</ofd:FontFile>
    ` : "";
    return `    <ofd:Font ID="${f.id}" FontName="${escapeXml(f.fontName)}" FamilyName="${escapeXml(f.familyName)}">${fileTag}</ofd:Font>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Res xmlns:ofd="${OFD_NS}" BaseLoc="Res">
  <ofd:Fonts>
${fontLines}
  </ofd:Fonts>
</ofd:Res>
`;
}
function buildDocumentResXml(medias) {
  const mediaLines = medias.map(
    (m) => `    <ofd:MultiMedia ID="${m.id}" Type="Image" Format="${m.format}">
      <ofd:MediaFile>${escapeXml(m.mediaFile)}</ofd:MediaFile>
    </ofd:MultiMedia>`
  ).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Res xmlns:ofd="${OFD_NS}" BaseLoc="Res">
  <ofd:MultiMedias>
${mediaLines}
  </ofd:MultiMedias>
</ofd:Res>
`;
}
function buildSignaturesXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Signatures xmlns:ofd="${OFD_NS}">
  <ofd:MaxSignId>0</ofd:MaxSignId>
</ofd:Signatures>
`;
}
function serializePageObject(obj) {
  const boundary = obj.boundary.map(fmtMm).join(" ");
  if (obj.kind === "text") {
    const weightAttr = obj.weight && obj.weight !== 400 ? ` Weight="${obj.weight}"` : "";
    const fillTag = obj.fillColorRgb ? `
        <ofd:FillColor Value="${obj.fillColorRgb.join(" ")}"/>` : "";
    return `      <ofd:TextObject ID="${obj.id}" Boundary="${boundary}" Font="${obj.fontId}" Size="${fmtMm(obj.sizeMm)}"${weightAttr}>${fillTag}
        <ofd:TextCode X="${fmtMm(obj.textX)}" Y="${fmtMm(obj.textY)}">${escapeXml(obj.text)}</ofd:TextCode>
      </ofd:TextObject>`;
  }
  if (obj.kind === "path") {
    const strokeAttr = obj.stroke !== void 0 ? ` Stroke="${obj.stroke ? "true" : "false"}"` : "";
    const fillAttr = obj.fill !== void 0 ? ` Fill="${obj.fill ? "true" : "false"}"` : "";
    const lwAttr = obj.lineWidthMm !== void 0 ? ` LineWidth="${fmtMm(obj.lineWidthMm)}"` : "";
    const strokeTag = obj.strokeColorRgb ? `
        <ofd:StrokeColor Value="${obj.strokeColorRgb.join(" ")}"/>` : "";
    const fillTag = obj.fillColorRgb ? `
        <ofd:FillColor Value="${obj.fillColorRgb.join(" ")}"/>` : "";
    return `      <ofd:PathObject ID="${obj.id}" Boundary="${boundary}"${strokeAttr}${fillAttr}${lwAttr}>${strokeTag}${fillTag}
        <ofd:AbbreviatedData>${escapeXml(obj.abbreviatedData)}</ofd:AbbreviatedData>
      </ofd:PathObject>`;
  }
  const ctmAttr = obj.ctm ? ` CTM="${obj.ctm.map(fmtMm).join(" ")}"` : "";
  return `      <ofd:ImageObject ID="${obj.id}" Boundary="${boundary}" ResourceID="${obj.resourceId}"${ctmAttr}/>`;
}
function buildPageContentXml(page) {
  const objectLines = page.objects.map(serializePageObject).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Page xmlns:ofd="${OFD_NS}">
  <ofd:Area>
    <ofd:PhysicalBox>0 0 ${fmtMm(page.widthMm)} ${fmtMm(page.heightMm)}</ofd:PhysicalBox>
  </ofd:Area>
  <ofd:Content>
    <ofd:Layer ID="${page.layerId}" Type="Body">
${objectLines}
    </ofd:Layer>
  </ofd:Content>
</ofd:Page>
`;
}

// src/exporter.ts
var OFD_MIME = "application/ofd";
var OfdResourceContext = class {
  constructor() {
    __publicField(this, "nextId", 1);
    __publicField(this, "fonts", []);
    __publicField(this, "medias", []);
    __publicField(this, "resFiles", {});
    __publicField(this, "fontMap", /* @__PURE__ */ new Map());
    __publicField(this, "warnedGlyphKeys", /* @__PURE__ */ new Set());
  }
  allocId() {
    return this.nextId++;
  }
  get maxUnitId() {
    return this.nextId - 1;
  }
  registerFont(family, asset) {
    const clean = family.trim() || "SimSun";
    const key = clean.toLowerCase();
    const existing = this.fontMap.get(key);
    if (existing) return existing;
    const id = this.allocId();
    let fontFile;
    if (asset?.bytes && asset.bytes.length > 0) {
      const ext = asset.format ?? "ttf";
      fontFile = `font_${id}.${ext}`;
      this.resFiles[`Doc_0/Res/${fontFile}`] = asset.bytes;
    }
    const def = {
      id,
      fontName: clean,
      familyName: clean,
      fontFile
    };
    this.fonts.push(def);
    const entry = {
      def,
      embedded: Boolean(fontFile),
      supportedChars: asset?.supportedChars
    };
    this.fontMap.set(key, entry);
    return entry;
  }
  addImage(bytes, format) {
    const id = this.allocId();
    const ext = format === "jpeg" ? "jpg" : "png";
    const mediaFile = `img_${id}.${ext}`;
    this.resFiles[`Doc_0/Res/${mediaFile}`] = bytes;
    const def = {
      id,
      format: format === "jpeg" ? "JPG" : "PNG",
      mediaFile
    };
    this.medias.push(def);
    return def;
  }
  /**
   * 校验字体嵌入与字形覆盖（与 Render 离线字体策略一致：不静默替换字形，缺字必须明确告警）。
   */
  resolveFontAndCheckGlyphs(family, text, context, options, emitWarning) {
    const targetFamily = family?.trim() || this.fonts[0]?.familyName || "SimSun";
    const entry = this.registerFont(targetFamily);
    const missingChars = /* @__PURE__ */ new Set();
    if (options.fontGlyphChecker) {
      for (const ch of options.fontGlyphChecker(targetFamily, text)) {
        missingChars.add(ch);
      }
    } else if (entry.supportedChars) {
      for (const ch of text) {
        if (!/\s/.test(ch) && !entry.supportedChars.has(ch)) {
          missingChars.add(ch);
        }
      }
    }
    if (missingChars.size > 0) {
      const list = [...missingChars];
      const warnKey = `glyph:${targetFamily}:${context.pageIndex}:${list.join("")}`;
      if (!this.warnedGlyphKeys.has(warnKey)) {
        this.warnedGlyphKeys.add(warnKey);
        emitWarning({
          code: "MISSING_GLYPH",
          fontFamily: targetFamily,
          missingChars: list,
          elementId: context.elementId,
          pageIndex: context.pageIndex,
          message: `\u5B57\u4F53\u300C${targetFamily}\u300D\u7F3A\u5C11\u5B57\u5F62\uFF08${list.slice(0, 12).join("")}\uFF09\uFF0C\u672A\u9759\u9ED8\u66FF\u6362\u5B57\u5F62`
        });
      }
    } else if (!entry.embedded && /[^\x20-\x7E\s]/.test(text)) {
      const warnKey = `unembedded:${targetFamily}:${context.pageIndex}`;
      if (!this.warnedGlyphKeys.has(warnKey)) {
        this.warnedGlyphKeys.add(warnKey);
        emitWarning({
          code: "FONT_NOT_EMBEDDED",
          fontFamily: targetFamily,
          elementId: context.elementId,
          pageIndex: context.pageIndex,
          message: `\u5B57\u4F53\u300C${targetFamily}\u300D\u672A\u5D4C\u5165\u5B57\u4F53\u6587\u4EF6\uFF0C\u8DE8\u7AEF OFD \u9605\u8BFB\u5668\u53EF\u80FD\u51FA\u73B0\u7F3A\u5B57\u6216\u5B57\u5F62\u6F02\u79FB`
        });
      }
    }
    return entry.def.id;
  }
};
function normalizeFontAsset(raw) {
  return raw instanceof Uint8Array ? { bytes: raw, format: "ttf" } : raw;
}
function decodeDataUrlImage(src) {
  if (!src || typeof src !== "string") return null;
  const match = src.match(/^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const format = match[1].toLowerCase().startsWith("jp") ? "jpeg" : "png";
  const b64 = match[2].replace(/\s+/g, "");
  const bytes = typeof Buffer !== "undefined" ? new Uint8Array(Buffer.from(b64, "base64")) : Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  return { bytes, format };
}
function svgRectsToOfdPath(svg, boxW, boxH) {
  if (!svg || !svg.includes("<svg")) return null;
  const svgTag = svg.match(/<svg\b[^>]*>/i)?.[0] ?? "";
  const vb = svgTag.match(/\bviewBox\s*=\s*["']([^"']*)["']/i)?.[1];
  let vbW = Number(svgTag.match(/\bwidth\s*=\s*["']([\d.]+)/i)?.[1] ?? 0);
  let vbH = Number(svgTag.match(/\bheight\s*=\s*["']([\d.]+)/i)?.[1] ?? 0);
  if (vb) {
    const parts = vb.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      vbW = parts[2];
      vbH = parts[3];
    }
  }
  if (vbW <= 0 || vbH <= 0) return null;
  const sx = boxW / vbW;
  const sy = boxH / vbH;
  const cmds = [];
  for (const m of svg.matchAll(/<rect\b[^>]*>/gi)) {
    const tag = m[0];
    const fill = tag.match(/\bfill\s*=\s*["']([^"']*)["']/i)?.[1]?.toLowerCase();
    if (fill === "none" || fill === "white" || fill === "#fff" || fill === "#ffffff") continue;
    const x = Number(tag.match(/\bx\s*=\s*["']([^"']*)["']/i)?.[1] ?? 0) * sx;
    const y = Number(tag.match(/\by\s*=\s*["']([^"']*)["']/i)?.[1] ?? 0) * sy;
    const w = Number(tag.match(/\bwidth\s*=\s*["']([^"']*)["']/i)?.[1] ?? 0) * sx;
    const h = Number(tag.match(/\bheight\s*=\s*["']([^"']*)["']/i)?.[1] ?? 0) * sy;
    if (w <= 0 || h <= 0) continue;
    cmds.push(`M ${fmtMm(x)} ${fmtMm(y)} L ${fmtMm(x + w)} ${fmtMm(y)} L ${fmtMm(x + w)} ${fmtMm(y + h)} L ${fmtMm(x)} ${fmtMm(y + h)} C`);
  }
  return cmds.length > 0 ? cmds.join(" ") : null;
}
function pushTextObject(objects, resCtx, text, box, style, context, options, emitWarning) {
  const clean = String(text ?? "");
  if (!clean) return;
  const fontId = resCtx.resolveFontAndCheckGlyphs(style.fontFamily, clean, context, options, emitWarning);
  const sizeMm = Math.max(1.5, ptToMm(Number(style.fontSizePt ?? 10)));
  const weight = style.fontWeight === "bold" || Number(style.fontWeight) >= 600 ? 700 : 400;
  const fillColorRgb = parseCssColorToRgb(style.color ?? "#000000") ?? [0, 0, 0];
  const lines = clean.split(/\r?\n/);
  const lineStepMm = sizeMm * 1.25;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const baselineY = Math.min(box.h, sizeMm + i * lineStepMm);
    objects.push({
      kind: "text",
      id: resCtx.allocId(),
      boundary: [box.x, box.y, box.w, box.h],
      fontId,
      sizeMm,
      weight,
      fillColorRgb,
      textX: 0.8,
      textY: baselineY,
      text: line
    });
  }
}
function appendElementObjects(objects, resCtx, el, originXMm, originYMm, pageVars, options, emitWarning) {
  const opts = el.options ?? {};
  const elType = el.type || el.printElementType?.type || "text";
  const x = originXMm + Number(opts.left ?? 0);
  const y = originYMm + Number(opts.top ?? 0);
  const w = Math.max(0.5, Number(opts.width ?? 40));
  const h = Math.max(0.5, Number(opts.height ?? 10));
  const bg = parseCssColorToRgb(opts.backgroundColor);
  const borderWidthMm = Math.max(0, ptToMm(Number(opts.borderWidth ?? 0)));
  const borderRgb = parseCssColorToRgb(opts.borderColor ?? "#333333");
  if (bg || borderWidthMm > 0) {
    objects.push({
      kind: "path",
      id: resCtx.allocId(),
      boundary: [x, y, w, h],
      abbreviatedData: `M 0 0 L ${fmtMm(w)} 0 L ${fmtMm(w)} ${fmtMm(h)} L 0 ${fmtMm(h)} C`,
      fill: Boolean(bg),
      fillColorRgb: bg,
      stroke: borderWidthMm > 0,
      strokeColorRgb: borderWidthMm > 0 ? borderRgb ?? [51, 51, 51] : void 0,
      lineWidthMm: borderWidthMm > 0 ? borderWidthMm : void 0
    });
  }
  if (elType === "hline" || elType === "line") {
    const strokeRgb = parseCssColorToRgb(opts.borderColor ?? opts.color ?? "#000000") ?? [0, 0, 0];
    objects.push({
      kind: "path",
      id: resCtx.allocId(),
      boundary: [x, y, w, h],
      abbreviatedData: `M 0 ${fmtMm(h / 2)} L ${fmtMm(w)} ${fmtMm(h / 2)}`,
      stroke: true,
      fill: false,
      strokeColorRgb: strokeRgb,
      lineWidthMm: Math.max(0.2, ptToMm(Number(opts.lineWidth ?? opts.borderWidth ?? 0.3)))
    });
    return;
  }
  if (elType === "vline") {
    const strokeRgb = parseCssColorToRgb(opts.borderColor ?? opts.color ?? "#000000") ?? [0, 0, 0];
    objects.push({
      kind: "path",
      id: resCtx.allocId(),
      boundary: [x, y, w, h],
      abbreviatedData: `M ${fmtMm(w / 2)} 0 L ${fmtMm(w / 2)} ${fmtMm(h)}`,
      stroke: true,
      fill: false,
      strokeColorRgb: strokeRgb,
      lineWidthMm: Math.max(0.2, ptToMm(Number(opts.lineWidth ?? opts.borderWidth ?? 0.3)))
    });
    return;
  }
  if (elType === "rect") return;
  if (elType === "barcode" || elType === "qrcode") {
    const rawVal = String(opts._renderedValue ?? opts.value ?? opts.formatter ?? "");
    const codeVal = rawVal.includes("{") ? evaluateTemplate(rawVal, { ...pageVars.printData, pageIndex: pageVars.pageIndex, totalPages: pageVars.totalPages }) : rawVal;
    if (options.codeRenderer && codeVal) {
      try {
        const svg = options.codeRenderer.render(codeVal, elType, {
          barcodeType: opts.barcodeType,
          qrCodeLevel: opts.qrCodeLevel,
          targetWidthMm: w,
          targetHeightMm: h
        });
        const pathData = svgRectsToOfdPath(svg, w, h);
        if (pathData) {
          objects.push({
            kind: "path",
            id: resCtx.allocId(),
            boundary: [x, y, w, h],
            abbreviatedData: pathData,
            fill: true,
            stroke: false,
            fillColorRgb: [0, 0, 0]
          });
          return;
        }
      } catch {
      }
    }
    pushTextObject(objects, resCtx, codeVal, { x, y, w, h }, { fontSizePt: 8 }, { elementId: el.id, pageIndex: pageVars.pageIndex }, options, emitWarning);
    return;
  }
  if (elType === "image") {
    const decoded = decodeDataUrlImage(opts.src);
    if (decoded) {
      const media = resCtx.addImage(decoded.bytes, decoded.format);
      objects.push({
        kind: "image",
        id: resCtx.allocId(),
        boundary: [x, y, w, h],
        resourceId: media.id,
        ctm: [w, 0, 0, h, 0, 0]
      });
    } else if (opts.src) {
      emitWarning({
        code: "IMAGE_SKIPPED",
        elementId: el.id,
        pageIndex: pageVars.pageIndex,
        message: `\u56FE\u7247\u5143\u7D20\uFF08${el.id}\uFF09\u975E\u5185\u8054 PNG/JPEG dataURL\uFF0C\u5DF2\u8DF3\u8FC7`
      });
    }
    return;
  }
  let text = String(opts._renderedText ?? opts.formatter ?? opts.text ?? opts.title ?? "");
  if (text.includes("{")) {
    try {
      text = evaluateTemplate(text, { ...pageVars.printData, pageIndex: pageVars.pageIndex, totalPages: pageVars.totalPages });
    } catch {
    }
  }
  pushTextObject(
    objects,
    resCtx,
    text,
    { x, y, w, h },
    {
      fontSizePt: opts.fontSize,
      fontFamily: opts.fontFamily,
      fontWeight: opts.fontWeight,
      color: opts.color
    },
    { elementId: el.id, pageIndex: pageVars.pageIndex },
    options,
    emitWarning
  );
}
function appendTableSliceObjects(objects, resCtx, el, section, originXMm, originYMm, pageVars, options, emitWarning) {
  const allRows = Array.isArray(el.options?._renderRows) ? el.options._renderRows : [];
  if (allRows.length === 0) return;
  const repeatHeaderCount = Number(el.options?._repeatHeaderCount ?? 0);
  const subtotalRows = Array.isArray(el.options?._subtotalTemplates) ? el.options._subtotalTemplates : [];
  const footerRows = Array.isArray(el.options?._footerRows) ? el.options._footerRows : [];
  const summaryRows = Array.isArray(el.options?._summaryRows) ? el.options._summaryRows : [];
  const start = section.startRow ?? 0;
  const end = section.endRow ?? allRows.length;
  const rawRows = [];
  if (section.repeatHeader && repeatHeaderCount > 0) rawRows.push(...allRows.slice(0, repeatHeaderCount));
  rawRows.push(...allRows.slice(start, end));
  if (section.subtotal) rawRows.push(...subtotalRows);
  if (section.footer) rawRows.push(...footerRows);
  if (section.summary) rawRows.push(...summaryRows);
  const ctx = { ...pageVars.printData, pageIndex: pageVars.pageIndex, totalPages: pageVars.totalPages };
  const rows = rawRows.map((r) => ({
    ...r,
    cells: r.cells.map((c) => {
      if (!c.rawFormatter) return c;
      try {
        return { ...c, content: evaluateTemplate(c.rawFormatter, ctx) };
      } catch {
        return c;
      }
    })
  }));
  if (rows.length === 0) return;
  const colWidthsMm = Array.isArray(el.options?.tableColWidths) && el.options.tableColWidths.length > 0 ? el.options.tableColWidths : Array.from({ length: rows[0].cells.length }, () => Number(el.options?.width ?? 180) / Math.max(1, rows[0].cells.length));
  const tableLeftMm = originXMm + Number(el.options?.left ?? 0);
  let accY = originYMm + (section.renderTop ?? Number(el.options?.top ?? 0));
  const rowTops = [];
  for (const r of rows) {
    rowTops.push(accY);
    accY += Math.max(4, Number(r.height ?? 8));
  }
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx];
    const y = rowTops[rIdx];
    let cellX = tableLeftMm;
    for (let cIdx = 0; cIdx < row.cells.length; cIdx++) {
      const cell = row.cells[cIdx];
      const colW = colWidthsMm[cIdx] ?? 20;
      if (cell.merged) {
        cellX += colW;
        continue;
      }
      const colspan = Math.max(1, cell.colspan || 1);
      const rowspan = Math.max(1, cell.rowspan || 1);
      let spanW = 0;
      for (let k = 0; k < colspan; k++) spanW += colWidthsMm[cIdx + k] ?? 20;
      let spanH = 0;
      for (let k = 0; k < rowspan && rIdx + k < rows.length; k++) {
        spanH += Math.max(4, Number(rows[rIdx + k].height ?? 8));
      }
      const bg = parseCssColorToRgb(cell.backgroundColor);
      const strokeRgb = parseCssColorToRgb(cell.borders?.bottom?.color ?? cell.borders?.top?.color ?? "#333333") ?? [51, 51, 51];
      const lineWidthMm = Math.max(0.18, ptToMm(Number(cell.borders?.bottom?.width ?? 0.5)));
      objects.push({
        kind: "path",
        id: resCtx.allocId(),
        boundary: [cellX, y, spanW, spanH],
        abbreviatedData: `M 0 0 L ${fmtMm(spanW)} 0 L ${fmtMm(spanW)} ${fmtMm(spanH)} L 0 ${fmtMm(spanH)} C`,
        stroke: true,
        fill: Boolean(bg),
        strokeColorRgb: strokeRgb,
        fillColorRgb: bg,
        lineWidthMm
      });
      if (cell.content) {
        pushTextObject(
          objects,
          resCtx,
          cell.content,
          { x: cellX, y, w: spanW, h: spanH },
          {
            fontSizePt: cell.fontSize ?? 9,
            fontFamily: cell.fontFamily,
            fontWeight: cell.fontWeight ?? (row.type === "header" ? "bold" : "normal"),
            color: cell.color ?? "#000000"
          },
          { elementId: el.id, pageIndex: pageVars.pageIndex },
          options,
          emitWarning
        );
      }
      cellX += colW;
    }
  }
}
function getTemplatesList(template) {
  if (isMultiPageTemplate(template)) {
    return template.pages;
  }
  return [template];
}
function resolveFilename(options, template) {
  const base = options.filename?.trim() || template.name?.trim() || "export";
  return base.toLowerCase().endsWith(".ofd") ? base : `${base}.ofd`;
}
async function exportToOfd(input, options = {}) {
  const warnings = [];
  const emitWarning = (w) => {
    warnings.push(w);
    options.onWarning?.(w);
  };
  const resCtx = new OfdResourceContext();
  const templates = getTemplatesList(input.template);
  const printData = input.printData ?? {};
  for (const [family, raw] of Object.entries(options.fonts ?? {})) {
    resCtx.registerFont(family, normalizeFontAsset(raw));
  }
  for (const decl of templates[0]?.fonts ?? []) {
    const family = decl.family?.trim();
    if (!family) continue;
    const fileUrl = decl.files?.find((f) => f?.url?.trim())?.url;
    let bytes;
    if (fileUrl && options.fontLoader) {
      const loaded = await options.fontLoader(fileUrl, family);
      if (loaded) bytes = loaded;
    } else if (fileUrl && typeof fetch === "function" && /^https?:\/\/|^data:/i.test(fileUrl)) {
      try {
        const resp = await fetch(fileUrl);
        if (resp.ok) bytes = new Uint8Array(await resp.arrayBuffer());
      } catch {
      }
    }
    resCtx.registerFont(family, bytes ? { bytes, format: fileUrl?.toLowerCase().endsWith(".otf") ? "otf" : "ttf" } : void 0);
  }
  if (resCtx.fonts.length === 0) {
    resCtx.registerFont("SimSun");
  }
  const providedLayouts = (input.pages ?? []).map((p) => p.pageLayout).filter((l) => Boolean(l && Array.isArray(l.sections)));
  const plannedPages = [];
  let cursor = 0;
  for (const rawTpl of templates) {
    const bound = bindData(rawTpl, printData);
    const dim = getPaperDimensions(bound);
    const measured = /* @__PURE__ */ new Map();
    for (const el of bound.elements) {
      const renderRows = Array.isArray(el.options?._renderRows) ? el.options._renderRows : void 0;
      if (renderRows && renderRows.length > 0) {
        const measuredRowHeights = renderRows.map((r) => Math.max(4, Number(r.height ?? 8)));
        const repeatCount = Number(el.options?._repeatHeaderCount ?? 0);
        measured.set(el.id, {
          id: el.id,
          measuredHeight: measuredRowHeights.reduce((s, h) => s + h, 0),
          measuredRowHeights,
          repeatHeaderHeight: measuredRowHeights.slice(0, repeatCount).reduce((s, h) => s + h, 0)
        });
      } else {
        measured.set(el.id, { id: el.id, measuredHeight: Math.max(1, Number(el.options?.height ?? 10)) });
      }
    }
    const layouts = templates.length === 1 && providedLayouts.length > 0 ? providedLayouts : paginate(bound, measured);
    for (const layout of layouts) {
      const sourcePage = input.pages?.[cursor];
      const widthMm = typeof sourcePage?.widthMm === "number" && sourcePage.widthMm > 0 ? sourcePage.widthMm : dim.width;
      let heightMm = typeof sourcePage?.heightMm === "number" && sourcePage.heightMm > 0 ? sourcePage.heightMm : dim.height;
      if (isContinuousPaper(bound) && !(typeof sourcePage?.heightMm === "number" && sourcePage.heightMm > 0)) {
        const contentBottom = bound.elements.reduce((max, el) => {
          return Math.max(max, Number(el.options?.top ?? 0) + Number(el.options?.height ?? 10));
        }, 20);
        heightMm = composeContinuousHeight(bound, contentBottom);
      }
      plannedPages.push({ bound, layout, widthMm, heightMm, sourcePage });
      cursor++;
    }
  }
  const totalPages = plannedPages.length;
  const useBitmapMode = options.renderMode === "bitmap" || options.fallbackToBitmap === true;
  const ofdPages = [];
  const pageSizesMm = [];
  for (let i = 0; i < plannedPages.length; i++) {
    const { bound, layout, widthMm, heightMm, sourcePage } = plannedPages[i];
    const pageIndex = i + 1;
    const pageId = resCtx.allocId();
    const layerId = resCtx.allocId();
    const objects = [];
    pageSizesMm.push({ widthMm, heightMm });
    let renderedAsBitmap = false;
    if (useBitmapMode) {
      const bitmap = options.renderPageToBitmap ? await options.renderPageToBitmap(
        sourcePage ?? { html: "", widthMm, heightMm },
        { pageIndex, widthMm, heightMm }
      ) : null;
      if (bitmap && bitmap.bytes.length > 0) {
        const media = resCtx.addImage(bitmap.bytes, bitmap.format);
        objects.push({
          kind: "image",
          id: resCtx.allocId(),
          boundary: [0, 0, widthMm, heightMm],
          resourceId: media.id,
          ctm: [widthMm, 0, 0, heightMm, 0, 0]
        });
        renderedAsBitmap = true;
        emitWarning({
          code: "BITMAP_FALLBACK_USED",
          pageIndex,
          message: `\u7B2C ${pageIndex} \u9875\u5DF2\u542F\u7528\u6574\u9875\u4F4D\u56FE\u56DE\u9000\u6A21\u5F0F\u8F93\u51FA`
        });
      } else {
        emitWarning({
          code: "BITMAP_RENDER_MISSING",
          pageIndex,
          message: `\u7B2C ${pageIndex} \u9875\u542F\u7528\u4E86\u6574\u9875\u4F4D\u56FE\u6A21\u5F0F\uFF0C\u4F46\u672A\u63D0\u4F9B\u6709\u6548\u4F4D\u56FE\u8F93\u51FA\uFF0C\u5DF2\u56DE\u9000\u77E2\u91CF\u6A21\u5F0F`
        });
      }
    }
    if (!renderedAsBitmap) {
      const margins = bound.margins ?? { top: 10, right: 10, bottom: 10, left: 10 };
      const headerHeightMm = Number(bound.header?.height ?? 0);
      const footerHeightMm = Number(bound.footer?.height ?? 0);
      const bodyOriginYMm = margins.top + headerHeightMm;
      const footerOriginYMm = heightMm - margins.bottom - footerHeightMm;
      const pageVars = { pageIndex, totalPages, printData };
      for (const hEl of bound.header?.elements ?? []) {
        appendElementObjects(objects, resCtx, hEl, margins.left, margins.top, pageVars, options, emitWarning);
      }
      const elMap = /* @__PURE__ */ new Map();
      for (const el of bound.elements) elMap.set(el.id, el);
      for (const section of layout.sections) {
        const el = elMap.get(section.elementId);
        if (!el) continue;
        const isTable = el.type === "table" || el.printElementType?.type === "table";
        if (isTable) {
          appendTableSliceObjects(objects, resCtx, el, section, margins.left, bodyOriginYMm, pageVars, options, emitWarning);
        } else {
          const override = section.renderTop !== void 0 ? { ...el, options: { ...el.options, top: section.renderTop } } : el;
          appendElementObjects(objects, resCtx, override, margins.left, bodyOriginYMm, pageVars, options, emitWarning);
        }
      }
      for (const fEl of bound.footer?.elements ?? []) {
        appendElementObjects(objects, resCtx, fEl, margins.left, footerOriginYMm, pageVars, options, emitWarning);
      }
    }
    ofdPages.push({
      id: pageId,
      index: i,
      widthMm,
      heightMm,
      layerId,
      objects
    });
  }
  const defaultW = ofdPages[0]?.widthMm ?? 210;
  const defaultH = ofdPages[0]?.heightMm ?? 297;
  const includeSigns = options.includeSignaturesManifest !== false;
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const docId = `worm-${Date.now().toString(16)}`;
  const zipEntries = {
    "OFD.xml": strToU8(buildOfdRootXml({
      docId,
      title: options.title ?? templates[0]?.name,
      author: options.author,
      creator: options.creator ?? "worm-print-platform/plugin-export-ofd",
      creationDate: today,
      hasSignatures: includeSigns
    })),
    "Doc_0/Document.xml": strToU8(buildDocumentXml(resCtx.maxUnitId, defaultW, defaultH, ofdPages)),
    "Doc_0/PublicRes.xml": strToU8(buildPublicResXml(resCtx.fonts)),
    "Doc_0/DocumentRes.xml": strToU8(buildDocumentResXml(resCtx.medias)),
    ...resCtx.resFiles
  };
  if (includeSigns) {
    zipEntries["Doc_0/Signs/Signatures.xml"] = strToU8(buildSignaturesXml());
  }
  for (const page of ofdPages) {
    zipEntries[`Doc_0/Pages/Page_${page.index}/Content.xml`] = strToU8(buildPageContentXml(page));
  }
  const zipped = zipSync(zipEntries, { level: 6 });
  const blob = new Blob([new Uint8Array(zipped)], { type: OFD_MIME });
  const filename = resolveFilename(options, templates[0]);
  return {
    filename,
    blob,
    pageCount: ofdPages.length,
    pageSizesMm,
    warnings
  };
}

// src/i18n/zh-CN.json
var zh_CN_default = {
  "export-ofd": {
    "export-ofd.name": "OFD \u7248\u5F0F\u6587\u6863\u5BFC\u51FA\u63D2\u4EF6",
    "export-ofd.description": "\u751F\u6210\u7B26\u5408 GB/T 33190 \u6807\u51C6\u7684 OFD \u7248\u5F0F\u6587\u6863\uFF0C\u4F18\u5148\u77E2\u91CF\u6587\u672C\u4E0E\u8DEF\u5F84\u5BF9\u8C61\uFF0C\u652F\u6301\u6574\u9875\u4F4D\u56FE\u56DE\u9000\u4E0E\u7F3A\u5B57\u544A\u8B66",
    "export-ofd.warning.missingGlyph": "\u5B57\u4F53\u300C{family}\u300D\u7F3A\u5C11\u5B57\u5F62\uFF08{chars}\uFF09\uFF0C\u672A\u9759\u9ED8\u66FF\u6362\u5B57\u5F62\uFF0C\u8BF7\u5D4C\u5165\u5BF9\u5E94\u5B57\u5E93",
    "export-ofd.warning.bitmapFallback": "\u7B2C {pageIndex} \u9875\u5DF2\u542F\u7528\u6574\u9875\u4F4D\u56FE\u6A21\u5F0F\u8F93\u51FA",
    "export-ofd.warning.bitmapMissing": "\u7B2C {pageIndex} \u9875\u542F\u7528\u4E86\u6574\u9875\u4F4D\u56FE\u6A21\u5F0F\uFF0C\u4F46\u672A\u63D0\u4F9B\u6709\u6548\u4F4D\u56FE\u6E32\u67D3\u7ED3\u679C\uFF0C\u5DF2\u56DE\u9000\u77E2\u91CF\u8F93\u51FA"
  }
};

// src/i18n/en-US.json
var en_US_default = {
  "export-ofd": {
    "export-ofd.name": "OFD Document Export Plugin",
    "export-ofd.description": "Generate GB/T 33190 OFD documents with vector text/paths, optional bitmap fallback, and missing glyph warnings",
    "export-ofd.warning.missingGlyph": 'Font "{family}" is missing glyphs ({chars}); glyphs were not silently substituted',
    "export-ofd.warning.bitmapFallback": "Page {pageIndex} exported in whole-page bitmap mode",
    "export-ofd.warning.bitmapMissing": "Page {pageIndex} requested bitmap mode without bitmap output; fell back to vector mode"
  }
};

// src/index.ts
var PLUGIN_ID = "export-ofd";
var PLUGIN_VERSION = "0.1.0";
registerPluginMessages("zh-CN", PLUGIN_ID, zh_CN_default[PLUGIN_ID]);
registerPluginMessages("en-US", PLUGIN_ID, en_US_default[PLUGIN_ID]);
var exportOfdPlugin = defineExportPlugin({
  id: PLUGIN_ID,
  version: PLUGIN_VERSION,
  formats: ["ofd"],
  export(input, options) {
    return exportToOfd(input, options);
  }
});
var disposeExportOfdPlugin = registerExportPlugin(exportOfdPlugin);
export {
  OFD_NS,
  PLUGIN_ID,
  PLUGIN_VERSION,
  buildDocumentResXml,
  buildDocumentXml,
  buildOfdRootXml,
  buildPageContentXml,
  buildPublicResXml,
  buildSignaturesXml,
  disposeExportOfdPlugin,
  escapeXml,
  exportOfdPlugin,
  exportToOfd,
  fmtMm,
  parseCssColorToRgb
};
