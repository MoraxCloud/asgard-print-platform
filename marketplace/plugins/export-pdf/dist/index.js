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
import { PDFDocument, rgb as rgb2 } from "pdf-lib";
import {
  bindData,
  composeContinuousHeight,
  evaluateTemplate,
  getPaperDimensions,
  isContinuousPaper,
  isMultiPageTemplate,
  mmToPoints,
  paginate
} from "@worm-print-platform/core";

// src/fonts.ts
import { StandardFonts } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
var WIN_ANSI_SAFE = /^[\x20-\x7E\xA0-\xFF\r\n\t]*$/;
function isWinAnsiSafe(text) {
  return WIN_ANSI_SAFE.test(text);
}
function toUint8Array(data) {
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}
async function defaultFetchFont(url) {
  if (typeof fetch !== "function") return null;
  if (!/^https?:\/\/|^data:/i.test(url)) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
}
async function prepareFontBank(pdfDoc, template, options, emitWarning) {
  pdfDoc.registerFontkit(fontkit);
  const defaultFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const customFonts = /* @__PURE__ */ new Map();
  for (const [family, rawBytes] of Object.entries(options.fonts ?? {})) {
    const key = family.trim().toLowerCase();
    if (!key) continue;
    try {
      const embedded = await pdfDoc.embedFont(toUint8Array(rawBytes), { subset: true });
      customFonts.set(key, embedded);
    } catch (err) {
      emitWarning({
        code: "FONT_LOAD_FAILED",
        fontFamily: family,
        message: `\u5D4C\u5165\u5B57\u4F53\u300C${family}\u300D\u5931\u8D25\uFF1A${err instanceof Error ? err.message : String(err)}`
      });
    }
  }
  const loader = options.fontLoader ?? ((url) => defaultFetchFont(url));
  for (const decl of template.fonts ?? []) {
    const family = decl.family?.trim();
    if (!family) continue;
    const key = family.toLowerCase();
    if (customFonts.has(key)) continue;
    const firstFile = decl.files?.find((f) => f?.url?.trim());
    if (!firstFile) continue;
    try {
      const loaded = await loader(firstFile.url, family);
      if (loaded) {
        const embedded = await pdfDoc.embedFont(toUint8Array(loaded), { subset: true });
        customFonts.set(key, embedded);
      }
    } catch (err) {
      emitWarning({
        code: "FONT_LOAD_FAILED",
        fontFamily: family,
        message: `\u52A0\u8F7D\u6A21\u677F\u5B57\u4F53\u300C${family}\u300D(${firstFile.url}) \u5931\u8D25\uFF1A${err instanceof Error ? err.message : String(err)}`
      });
    }
  }
  return {
    defaultFont,
    boldFont,
    customFonts,
    hasCustomFont: customFonts.size > 0
  };
}
function resolveFontForText(bank, text, fontFamily, isBold, context, emitWarning, warnedFonts) {
  const familyKey = fontFamily?.trim().toLowerCase();
  const exact = familyKey ? bank.customFonts.get(familyKey) : void 0;
  if (exact) {
    return { font: exact, safeText: text, hasMissingGlyphs: false };
  }
  if (!isWinAnsiSafe(text) && bank.hasCustomFont) {
    const firstCustom = bank.customFonts.values().next().value;
    return { font: firstCustom, safeText: text, hasMissingGlyphs: false };
  }
  const standard = isBold ? bank.boldFont : bank.defaultFont;
  if (isWinAnsiSafe(text)) {
    return { font: standard, safeText: text, hasMissingGlyphs: false };
  }
  const warnKey = `${familyKey || "default"}@${context.pageIndex}`;
  if (!warnedFonts.has(warnKey)) {
    warnedFonts.add(warnKey);
    emitWarning({
      code: "MISSING_FONT_GLYPHS",
      fontFamily: fontFamily || "default",
      elementId: context.elementId,
      pageIndex: context.pageIndex,
      message: `\u5B57\u4F53\u300C${fontFamily || "\u9ED8\u8BA4"}\u300D\u7F3A\u5C11\u53EF\u5D4C\u5165\u7684 Unicode \u5B57\u5E93\uFF0C\u975E ASCII \u6587\u672C\u65E0\u6CD5\u4EE5\u77E2\u91CF\u5B57\u5F62\u5B8C\u6574\u8F93\u51FA\uFF0C\u8BF7\u901A\u8FC7 template.fonts \u6216 options.fonts \u6CE8\u5165 TTF/OTF \u5B57\u4F53`
    });
  }
  const safeText = text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
  return { font: standard, safeText, hasMissingGlyphs: true };
}

// src/svg-vector.ts
import { rgb } from "pdf-lib";
function getAttr(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i");
  return tag.match(re)?.[1];
}
function parseHexRgb(color) {
  if (!color) return void 0;
  const c = color.trim().toLowerCase();
  if (c === "none" || c === "transparent") return void 0;
  if (c === "black") return { r: 0, g: 0, b: 0 };
  if (c === "white") return { r: 1, g: 1, b: 1 };
  const hex = c.startsWith("#") ? c.slice(1) : "";
  if (/^[0-9a-f]{3}$/.test(hex)) {
    return {
      r: parseInt(hex[0] + hex[0], 16) / 255,
      g: parseInt(hex[1] + hex[1], 16) / 255,
      b: parseInt(hex[2] + hex[2], 16) / 255
    };
  }
  if (/^[0-9a-f]{6}$/.test(hex)) {
    return {
      r: parseInt(hex.slice(0, 2), 16) / 255,
      g: parseInt(hex.slice(2, 4), 16) / 255,
      b: parseInt(hex.slice(4, 6), 16) / 255
    };
  }
  const rgbMatch = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return {
      r: Number(rgbMatch[1]) / 255,
      g: Number(rgbMatch[2]) / 255,
      b: Number(rgbMatch[3]) / 255
    };
  }
  return void 0;
}
function parseSvgVector(svg) {
  if (!svg || !svg.includes("<svg")) return null;
  const svgTag = svg.match(/<svg\b[^>]*>/i)?.[0] ?? "";
  const viewBox = getAttr(svgTag, "viewBox");
  let viewBoxWidth = Number(getAttr(svgTag, "width")?.replace(/[^\d.]/g, "") ?? 0);
  let viewBoxHeight = Number(getAttr(svgTag, "height")?.replace(/[^\d.]/g, "") ?? 0);
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      viewBoxWidth = parts[2];
      viewBoxHeight = parts[3];
    }
  }
  if (viewBoxWidth <= 0 || viewBoxHeight <= 0) return null;
  const rects = [];
  for (const match of svg.matchAll(/<rect\b[^>]*>/gi)) {
    const tag = match[0];
    const x = Number(getAttr(tag, "x") ?? 0);
    const y = Number(getAttr(tag, "y") ?? 0);
    const width = Number(getAttr(tag, "width") ?? 0);
    const height = Number(getAttr(tag, "height") ?? 0);
    const fill = getAttr(tag, "fill");
    if (width > 0 && height > 0) {
      rects.push({ x, y, width, height, fill });
    }
  }
  const paths = [];
  for (const match of svg.matchAll(/<path\b[^>]*>/gi)) {
    const tag = match[0];
    const d = getAttr(tag, "d");
    if (!d) continue;
    const fill = getAttr(tag, "fill");
    const stroke = getAttr(tag, "stroke");
    const sw = Number(getAttr(tag, "stroke-width") ?? 0);
    paths.push({ d, fill, stroke, strokeWidth: sw > 0 ? sw : void 0 });
  }
  return { viewBoxWidth, viewBoxHeight, rects, paths };
}
function drawSvgVectorOnPdfPage(page, svg, boxXPt, boxTopFromBottomPt, boxWidthPt, boxHeightPt) {
  const parsed = parseSvgVector(svg);
  if (!parsed || parsed.rects.length === 0 && parsed.paths.length === 0) return false;
  const scaleX = boxWidthPt / parsed.viewBoxWidth;
  const scaleY = boxHeightPt / parsed.viewBoxHeight;
  for (const rect of parsed.rects) {
    const color = parseHexRgb(rect.fill ?? "#000000");
    if (!color) continue;
    const x = boxXPt + rect.x * scaleX;
    const w = rect.width * scaleX;
    const h = rect.height * scaleY;
    const y = boxTopFromBottomPt - (rect.y + rect.height) * scaleY;
    page.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      color: rgb(color.r, color.g, color.b)
    });
  }
  for (const p of parsed.paths) {
    const fillColor = parseHexRgb(p.fill === void 0 ? "#000000" : p.fill);
    const strokeColor = parseHexRgb(p.stroke);
    if (!fillColor && !strokeColor) continue;
    const uniformScale = Math.min(scaleX, scaleY);
    page.drawSvgPath(p.d, {
      x: boxXPt,
      y: boxTopFromBottomPt,
      scale: uniformScale,
      color: fillColor ? rgb(fillColor.r, fillColor.g, fillColor.b) : void 0,
      borderColor: strokeColor ? rgb(strokeColor.r, strokeColor.g, strokeColor.b) : void 0,
      borderWidth: p.strokeWidth ? p.strokeWidth * uniformScale : void 0
    });
  }
  return true;
}

// src/exporter.ts
import { PT_PER_MM } from "@worm-print-platform/core";
var A4_WIDTH_MM = 210;
var A4_HEIGHT_MM = 297;
var PDF_MIME = "application/pdf";
var TEMPLATE_EVAL_FAILED_MARKER = "\0worm-template-eval-failed\0";
var ChunkYielder = class {
  constructor(budgetMs) {
    __publicField(this, "budgetMs", budgetMs);
    __publicField(this, "lastYield", Date.now());
  }
  async maybeYield() {
    if (this.budgetMs <= 0) return;
    const now = Date.now();
    if (now - this.lastYield >= this.budgetMs) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      this.lastYield = Date.now();
    }
  }
};
var mmToPt = mmToPoints;
function evaluatePdfTemplate(rawFormatter, variables, context, emitWarning) {
  let errorMessage = "\u8868\u8FBE\u5F0F\u6C42\u503C\u5931\u8D25\uFF08\u5B57\u6BB5\u7F3A\u5931\u6216\u8BED\u6CD5\u9519\u8BEF\uFF09";
  let result;
  try {
    result = evaluateTemplate(rawFormatter, variables, TEMPLATE_EVAL_FAILED_MARKER);
  } catch (error) {
    result = TEMPLATE_EVAL_FAILED_MARKER;
    errorMessage = error instanceof Error ? error.message : String(error);
  }
  if (result !== TEMPLATE_EVAL_FAILED_MARKER) return result;
  emitWarning({
    code: "TEMPLATE_EVAL_FAILED",
    elementId: context.elementId,
    elementType: context.elementType,
    pageIndex: context.pageIndex,
    rawFormatter,
    error: errorMessage,
    message: `\u5143\u7D20\uFF08${context.elementType ?? "element"}#${context.elementId ?? "unknown"}\uFF09\u8868\u8FBE\u5F0F\u300C${rawFormatter}\u300D\u6C42\u503C\u5931\u8D25\uFF1A${errorMessage}\uFF1B\u5DF2\u8F93\u51FA\u7A7A\u6587\u672C`
  });
  return "";
}
function detectUnsupportedCssReason(el) {
  const opts = el.options ?? {};
  const bg = String(opts.backgroundColor ?? opts.background ?? "");
  if (/gradient\(/i.test(bg)) return "CSS gradient";
  if (opts.filter && String(opts.filter).trim() !== "none") return "CSS filter";
  if (opts.backdropFilter && String(opts.backdropFilter).trim() !== "none") return "CSS backdrop-filter";
  if (opts.boxShadow && String(opts.boxShadow).trim() !== "none") return "CSS box-shadow";
  return null;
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
function drawTextInBox(page, bank, text, box, style, pageHeightMm, context, emitWarning, warnedFonts) {
  const content = String(text ?? "");
  if (!content) return;
  const fontSize = Math.max(4, Number(style.fontSizePt ?? 10));
  const isBold = style.fontWeight === "bold" || Number(style.fontWeight) >= 600;
  const { font, safeText } = resolveFontForText(bank, content, style.fontFamily, isBold, context, emitWarning, warnedFonts);
  const colorVal = parseHexRgb(style.color ?? "#000000") ?? { r: 0, g: 0, b: 0 };
  const padPt = mmToPt(style.paddingMm ?? 0);
  const lines = safeText.split(/\r?\n/);
  const lineHeightPt = fontSize * 1.25;
  const totalTextHeightPt = lines.length * lineHeightPt;
  const boxHeightPt = mmToPt(box.heightMm);
  const boxWidthPt = mmToPt(box.widthMm);
  const boxXPt = mmToPt(box.xMm);
  const boxTopFromBottomPt = mmToPt(pageHeightMm - box.topMm);
  let startYOffsetPt = padPt + fontSize;
  if (style.valign === "middle") {
    startYOffsetPt = Math.max(fontSize, (boxHeightPt - totalTextHeightPt) / 2 + fontSize * 0.85);
  } else if (style.valign === "bottom") {
    startYOffsetPt = Math.max(fontSize, boxHeightPt - totalTextHeightPt - padPt + fontSize * 0.85);
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    let textWidthPt = 0;
    try {
      textWidthPt = font.widthOfTextAtSize(line, fontSize);
    } catch {
      textWidthPt = line.length * fontSize * 0.55;
    }
    let drawX = boxXPt + padPt;
    if (style.align === "center") {
      drawX = boxXPt + Math.max(padPt, (boxWidthPt - textWidthPt) / 2);
    } else if (style.align === "right") {
      drawX = boxXPt + Math.max(padPt, boxWidthPt - textWidthPt - padPt);
    }
    const drawY = boxTopFromBottomPt - startYOffsetPt - i * lineHeightPt;
    page.drawText(line, {
      x: drawX,
      y: drawY,
      size: fontSize,
      font,
      color: rgb2(colorVal.r, colorVal.g, colorVal.b)
    });
  }
}
async function drawElement(pdfDoc, page, bank, el, originXMm, originYMm, pageHeightMm, pageVars, options, emitWarning, warnedFonts) {
  const opts = el.options ?? {};
  const elType = el.type || el.printElementType?.type || "text";
  const xMm = originXMm + Number(opts.left ?? 0);
  const topMm = originYMm + Number(opts.top ?? 0);
  const widthMm = Number(opts.width ?? 40);
  const heightMm = Number(opts.height ?? 10);
  const xPt = mmToPt(xMm);
  const wPt = mmToPt(widthMm);
  const hPt = mmToPt(heightMm);
  const yBottomPt = mmToPt(pageHeightMm - topMm - heightMm);
  const yTopPt = mmToPt(pageHeightMm - topMm);
  const unsupportedReason = detectUnsupportedCssReason(el);
  if (unsupportedReason) {
    emitWarning({
      code: "RASTERIZED_ELEMENT",
      elementId: el.id,
      elementType: elType,
      pageIndex: pageVars.pageIndex,
      message: `\u5143\u7D20\uFF08${elType}#${el.id}\uFF09\u5305\u542B\u4E0D\u652F\u6301\u7684\u77E2\u91CF CSS \u7279\u6027\uFF08${unsupportedReason}\uFF09\uFF0C\u89E6\u53D1\u5C40\u90E8\u6805\u683C\u5316`
    });
    if (options.rasterizeElement) {
      const raster = await options.rasterizeElement(el, {
        pageIndex: pageVars.pageIndex,
        reason: unsupportedReason,
        widthMm,
        heightMm
      });
      if (raster) {
        const img = raster.format === "jpeg" ? await pdfDoc.embedJpg(raster.bytes) : await pdfDoc.embedPng(raster.bytes);
        page.drawImage(img, { x: xPt, y: yBottomPt, width: wPt, height: hPt });
        return;
      }
    }
  }
  const bg = parseHexRgb(opts.backgroundColor);
  const borderWidthPt = Number(opts.borderWidth ?? 0);
  const borderColor = parseHexRgb(opts.borderColor ?? "#333333");
  if (bg || borderWidthPt > 0) {
    page.drawRectangle({
      x: xPt,
      y: yBottomPt,
      width: wPt,
      height: hPt,
      color: bg ? rgb2(bg.r, bg.g, bg.b) : void 0,
      borderColor: borderWidthPt > 0 && borderColor ? rgb2(borderColor.r, borderColor.g, borderColor.b) : void 0,
      borderWidth: borderWidthPt > 0 ? borderWidthPt : void 0
    });
  }
  if (elType === "hline" || elType === "line") {
    const stroke = parseHexRgb(opts.borderColor ?? opts.color ?? "#000000") ?? { r: 0, g: 0, b: 0 };
    const midY = yBottomPt + hPt / 2;
    page.drawLine({
      start: { x: xPt, y: midY },
      end: { x: xPt + wPt, y: midY },
      thickness: Math.max(0.5, mmToPt(Number(opts.lineWidth ?? opts.borderWidth ?? 0.3))),
      color: rgb2(stroke.r, stroke.g, stroke.b)
    });
    return;
  }
  if (elType === "vline") {
    const stroke = parseHexRgb(opts.borderColor ?? opts.color ?? "#000000") ?? { r: 0, g: 0, b: 0 };
    const midX = xPt + wPt / 2;
    page.drawLine({
      start: { x: midX, y: yBottomPt },
      end: { x: midX, y: yTopPt },
      thickness: Math.max(0.5, mmToPt(Number(opts.lineWidth ?? opts.borderWidth ?? 0.3))),
      color: rgb2(stroke.r, stroke.g, stroke.b)
    });
    return;
  }
  if (elType === "rect") {
    return;
  }
  if (elType === "barcode" || elType === "qrcode") {
    const rawVal = String(opts._renderedValue ?? opts.value ?? opts.formatter ?? "");
    const codeVal = rawVal.includes("{") ? evaluatePdfTemplate(
      rawVal,
      { ...pageVars.printData, pageIndex: pageVars.pageIndex, totalPages: pageVars.totalPages },
      { elementId: el.id, elementType: elType, pageIndex: pageVars.pageIndex },
      emitWarning
    ) : rawVal;
    if (options.codeRenderer && codeVal) {
      try {
        const svg = options.codeRenderer.render(codeVal, elType, {
          barcodeType: opts.barcodeType,
          qrCodeLevel: opts.qrCodeLevel,
          targetWidthMm: widthMm,
          targetHeightMm: heightMm
        });
        if (drawSvgVectorOnPdfPage(page, svg, xPt, yTopPt, wPt, hPt)) {
          return;
        }
      } catch {
      }
    }
    drawTextInBox(
      page,
      bank,
      codeVal,
      { xMm, topMm, widthMm, heightMm },
      { fontSizePt: 8, align: "center", valign: "middle", color: "#000000" },
      pageHeightMm,
      { elementId: el.id, pageIndex: pageVars.pageIndex },
      emitWarning,
      warnedFonts
    );
    return;
  }
  if (elType === "image") {
    const decoded = decodeDataUrlImage(opts.src);
    if (decoded) {
      const img = decoded.format === "jpeg" ? await pdfDoc.embedJpg(decoded.bytes) : await pdfDoc.embedPng(decoded.bytes);
      page.drawImage(img, { x: xPt, y: yBottomPt, width: wPt, height: hPt });
    } else if (opts.src) {
      emitWarning({
        code: "IMAGE_UNSUPPORTED",
        elementId: el.id,
        elementType: elType,
        pageIndex: pageVars.pageIndex,
        message: `\u56FE\u7247\u5143\u7D20\uFF08${el.id}\uFF09\u975E\u5185\u8054 PNG/JPEG dataURL\uFF0C\u5DF2\u8DF3\u8FC7\u7ED8\u5236`
      });
    }
    return;
  }
  let text = String(opts._renderedText ?? opts.formatter ?? opts.text ?? opts.title ?? "");
  if (text.includes("{")) {
    text = evaluatePdfTemplate(
      text,
      {
        ...pageVars.printData,
        pageIndex: pageVars.pageIndex,
        totalPages: pageVars.totalPages
      },
      { elementId: el.id, elementType: elType, pageIndex: pageVars.pageIndex },
      emitWarning
    );
  }
  drawTextInBox(
    page,
    bank,
    text,
    { xMm, topMm, widthMm, heightMm },
    {
      fontSizePt: opts.fontSize,
      fontFamily: opts.fontFamily,
      fontWeight: opts.fontWeight,
      color: opts.color,
      align: opts.textAlign ?? opts.align,
      valign: opts.verticalAlign ?? opts.valign
    },
    pageHeightMm,
    { elementId: el.id, pageIndex: pageVars.pageIndex },
    emitWarning,
    warnedFonts
  );
}
function resolveTableRowsForSection(el, section, pageIndex, totalPages, printData, emitWarning) {
  const allRows = Array.isArray(el.options?._renderRows) ? el.options._renderRows : [];
  const repeatHeaderCount = Number(el.options?._repeatHeaderCount ?? 0);
  const subtotalRows = Array.isArray(el.options?._subtotalTemplates) ? el.options._subtotalTemplates : [];
  const footerRows = Array.isArray(el.options?._footerRows) ? el.options._footerRows : [];
  const summaryRows = Array.isArray(el.options?._summaryRows) ? el.options._summaryRows : [];
  const start = section.startRow ?? 0;
  const end = section.endRow ?? allRows.length;
  const out = [];
  if (section.repeatHeader && repeatHeaderCount > 0) {
    out.push(...allRows.slice(0, repeatHeaderCount));
  }
  out.push(...allRows.slice(start, end));
  if (section.subtotal) out.push(...subtotalRows);
  if (section.footer) out.push(...footerRows);
  if (section.summary) out.push(...summaryRows);
  const ctx = { ...printData, pageIndex, totalPages };
  return out.map((row) => ({
    ...row,
    cells: row.cells.map((c) => {
      if (!c.rawFormatter) return c;
      return {
        ...c,
        content: evaluatePdfTemplate(
          c.rawFormatter,
          ctx,
          { elementId: el.id, elementType: el.type || el.printElementType?.type, pageIndex },
          emitWarning
        )
      };
    })
  }));
}
async function drawTableSlice(page, bank, el, section, originXMm, originYMm, pageHeightMm, pageVars, yielder, emitWarning, warnedFonts) {
  const rows = resolveTableRowsForSection(
    el,
    section,
    pageVars.pageIndex,
    pageVars.totalPages,
    pageVars.printData,
    emitWarning
  );
  if (rows.length === 0) return;
  const colWidthsMm = Array.isArray(el.options?.tableColWidths) && el.options.tableColWidths.length > 0 ? el.options.tableColWidths : Array.from({ length: rows[0].cells.length }, () => Number(el.options?.width ?? 180) / Math.max(1, rows[0].cells.length));
  const tableLeftMm = originXMm + Number(el.options?.left ?? 0);
  let currentTopMm = originYMm + (section.renderTop ?? Number(el.options?.top ?? 0));
  const rowTopsMm = [];
  let accTop = currentTopMm;
  for (const r of rows) {
    rowTopsMm.push(accTop);
    accTop += Math.max(4, Number(r.height ?? 8));
  }
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    await yielder.maybeYield();
    const row = rows[rIdx];
    const rowTopMm = rowTopsMm[rIdx];
    let cellLeftMm = tableLeftMm;
    for (let cIdx = 0; cIdx < row.cells.length; cIdx++) {
      const cell = row.cells[cIdx];
      const colW = colWidthsMm[cIdx] ?? 20;
      if (cell.merged) {
        cellLeftMm += colW;
        continue;
      }
      const colspan = Math.max(1, cell.colspan || 1);
      const rowspan = Math.max(1, cell.rowspan || 1);
      let spanWidthMm = 0;
      for (let k = 0; k < colspan; k++) spanWidthMm += colWidthsMm[cIdx + k] ?? 20;
      let spanHeightMm = 0;
      for (let k = 0; k < rowspan && rIdx + k < rows.length; k++) {
        spanHeightMm += Math.max(4, Number(rows[rIdx + k].height ?? 8));
      }
      const xPt = mmToPt(cellLeftMm);
      const wPt = mmToPt(spanWidthMm);
      const hPt = mmToPt(spanHeightMm);
      const yBottomPt = mmToPt(pageHeightMm - rowTopMm - spanHeightMm);
      const bg = parseHexRgb(cell.backgroundColor);
      if (bg) {
        page.drawRectangle({
          x: xPt,
          y: yBottomPt,
          width: wPt,
          height: hPt,
          color: rgb2(bg.r, bg.g, bg.b)
        });
      }
      const drawBorderSide = (side, start, end) => {
        if (!side || side.style === "none" || !(side.width > 0)) return;
        const col = parseHexRgb(side.color ?? "#333333") ?? { r: 0.2, g: 0.2, b: 0.2 };
        page.drawLine({
          start,
          end,
          thickness: side.width,
          color: rgb2(col.r, col.g, col.b)
        });
      };
      if (cell.borders) {
        const yTopPt = yBottomPt + hPt;
        drawBorderSide(cell.borders.top, { x: xPt, y: yTopPt }, { x: xPt + wPt, y: yTopPt });
        drawBorderSide(cell.borders.right, { x: xPt + wPt, y: yBottomPt }, { x: xPt + wPt, y: yTopPt });
        drawBorderSide(cell.borders.bottom, { x: xPt, y: yBottomPt }, { x: xPt + wPt, y: yBottomPt });
        drawBorderSide(cell.borders.left, { x: xPt, y: yBottomPt }, { x: xPt, y: yTopPt });
      }
      if (cell.content) {
        drawTextInBox(
          page,
          bank,
          cell.content,
          { xMm: cellLeftMm, topMm: rowTopMm, widthMm: spanWidthMm, heightMm: spanHeightMm },
          {
            fontSizePt: cell.fontSize ?? 9,
            fontFamily: cell.fontFamily,
            fontWeight: cell.fontWeight ?? (row.type === "header" ? "bold" : "normal"),
            color: cell.color ?? "#000000",
            align: cell.align ?? "left",
            valign: cell.valign ?? "middle",
            paddingMm: cell.padding ?? 1
          },
          pageHeightMm,
          { elementId: el.id, pageIndex: pageVars.pageIndex },
          emitWarning,
          warnedFonts
        );
      }
      cellLeftMm += colW;
    }
  }
}
async function composeA4TiledDocument(sourceDoc, pageSizesMm, gapMm, showCropMarks) {
  const tiledDoc = await PDFDocument.create();
  const a4WPt = mmToPt(A4_WIDTH_MM);
  const a4HPt = mmToPt(A4_HEIGHT_MM);
  const marginMm = 8;
  const embeddedPages = await tiledDoc.embedPages(sourceDoc.getPages());
  const finalSizesMm = [];
  const firstSize = pageSizesMm[0] ?? { widthMm: A4_WIDTH_MM, heightMm: A4_HEIGHT_MM };
  const gridWidthMm = pageSizesMm.reduce((max, size) => Math.max(max, size.widthMm), firstSize.widthMm);
  const gridHeightMm = pageSizesMm.reduce((max, size) => Math.max(max, size.heightMm), firstSize.heightMm);
  const originXMm = Math.min(marginMm, Math.max(0, A4_WIDTH_MM - gridWidthMm));
  const originYMm = Math.min(marginMm, Math.max(0, A4_HEIGHT_MM - gridHeightMm));
  const cols = Math.max(1, Math.floor((A4_WIDTH_MM - originXMm * 2 + gapMm) / (gridWidthMm + gapMm)));
  const rows = Math.max(1, Math.floor((A4_HEIGHT_MM - originYMm * 2 + gapMm) / (gridHeightMm + gapMm)));
  const perSheet = cols * rows;
  for (let i = 0; i < embeddedPages.length; i += perSheet) {
    const sheet = tiledDoc.addPage([a4WPt, a4HPt]);
    finalSizesMm.push({ widthMm: A4_WIDTH_MM, heightMm: A4_HEIGHT_MM });
    const batch = embeddedPages.slice(i, i + perSheet);
    batch.forEach((emb, idx) => {
      const size = pageSizesMm[i + idx] ?? firstSize;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const xMm = originXMm + col * (gridWidthMm + gapMm);
      const topMm = originYMm + row * (gridHeightMm + gapMm);
      const xPt = mmToPt(xMm);
      const yBottomPt = mmToPt(A4_HEIGHT_MM - topMm - size.heightMm);
      const wPt = mmToPt(size.widthMm);
      const hPt = mmToPt(size.heightMm);
      sheet.drawPage(emb, { x: xPt, y: yBottomPt, width: wPt, height: hPt });
      if (showCropMarks) {
        const markLen = mmToPt(3);
        const markColor = rgb2(0.55, 0.55, 0.55);
        sheet.drawLine({ start: { x: xPt - markLen, y: yBottomPt }, end: { x: xPt, y: yBottomPt }, thickness: 0.4, color: markColor });
        sheet.drawLine({ start: { x: xPt, y: yBottomPt - markLen }, end: { x: xPt, y: yBottomPt }, thickness: 0.4, color: markColor });
        sheet.drawLine({ start: { x: xPt + wPt, y: yBottomPt + hPt }, end: { x: xPt + wPt + markLen, y: yBottomPt + hPt }, thickness: 0.4, color: markColor });
        sheet.drawLine({ start: { x: xPt + wPt, y: yBottomPt + hPt }, end: { x: xPt + wPt, y: yBottomPt + hPt + markLen }, thickness: 0.4, color: markColor });
      }
    });
  }
  return { doc: tiledDoc, finalSizesMm };
}
function getTemplatesList(template) {
  if (isMultiPageTemplate(template)) {
    return template.pages;
  }
  return [template];
}
function resolveFilename(options, template) {
  const base = options.filename?.trim() || template.name?.trim() || "export";
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}
async function exportToPdf(input, options = {}) {
  const warnings = [];
  const warnedFonts = /* @__PURE__ */ new Set();
  const emitWarning = (w) => {
    warnings.push(w);
    options.onWarning?.(w);
  };
  const yielder = new ChunkYielder(options.chunkBudgetMs ?? 16);
  const pdfDoc = await PDFDocument.create();
  if (options.title) pdfDoc.setTitle(options.title);
  pdfDoc.setCreator(options.author ?? "worm-print-platform");
  const templates = getTemplatesList(input.template);
  const printData = input.printData ?? {};
  const providedLayouts = (input.pages ?? []).map((p) => p.pageLayout).filter((l) => Boolean(l && Array.isArray(l.sections)));
  const bank = await prepareFontBank(pdfDoc, templates[0], options, emitWarning);
  const plannedPages = [];
  let pageCursor = 0;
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
      const sourcePage = input.pages?.[pageCursor];
      const widthMm = typeof sourcePage?.widthMm === "number" && sourcePage.widthMm > 0 ? sourcePage.widthMm : dim.width;
      let heightMm = typeof sourcePage?.heightMm === "number" && sourcePage.heightMm > 0 ? sourcePage.heightMm : dim.height;
      if (isContinuousPaper(bound) && !(typeof sourcePage?.heightMm === "number" && sourcePage.heightMm > 0)) {
        const contentBottom = bound.elements.reduce((max, el) => {
          const top = Number(el.options?.top ?? 0);
          const h = Number(el.options?.height ?? 10);
          return Math.max(max, top + h);
        }, 20);
        heightMm = composeContinuousHeight(bound, contentBottom);
      }
      plannedPages.push({ bound, layout, widthMm, heightMm });
      pageCursor++;
    }
  }
  const totalPages = plannedPages.length;
  const pageSizesMm = [];
  for (let idx = 0; idx < plannedPages.length; idx++) {
    await yielder.maybeYield();
    const { bound, layout, widthMm, heightMm } = plannedPages[idx];
    const pageIndex = idx + 1;
    const page = pdfDoc.addPage([mmToPt(widthMm), mmToPt(heightMm)]);
    pageSizesMm.push({ widthMm, heightMm });
    const pageBg = parseHexRgb(bound.pageBackground);
    if (pageBg) {
      page.drawRectangle({
        x: 0,
        y: 0,
        width: mmToPt(widthMm),
        height: mmToPt(heightMm),
        color: rgb2(pageBg.r, pageBg.g, pageBg.b)
      });
    }
    const margins = bound.margins ?? { top: 10, right: 10, bottom: 10, left: 10 };
    const headerHeightMm = Number(bound.header?.height ?? 0);
    const footerHeightMm = Number(bound.footer?.height ?? 0);
    const bodyOriginYMm = margins.top + headerHeightMm;
    const footerOriginYMm = heightMm - margins.bottom - footerHeightMm;
    const pageVars = { pageIndex, totalPages, printData };
    for (const hEl of bound.header?.elements ?? []) {
      await drawElement(pdfDoc, page, bank, hEl, margins.left, margins.top, heightMm, pageVars, options, emitWarning, warnedFonts);
    }
    const elMap = /* @__PURE__ */ new Map();
    for (const el of bound.elements) elMap.set(el.id, el);
    for (const section of layout.sections) {
      await yielder.maybeYield();
      const el = elMap.get(section.elementId);
      if (!el) continue;
      const isTable = el.type === "table" || el.printElementType?.type === "table";
      if (isTable) {
        await drawTableSlice(page, bank, el, section, margins.left, bodyOriginYMm, heightMm, pageVars, yielder, emitWarning, warnedFonts);
      } else {
        const renderTopOverride = section.renderTop !== void 0 ? { ...el, options: { ...el.options, top: section.renderTop } } : el;
        await drawElement(pdfDoc, page, bank, renderTopOverride, margins.left, bodyOriginYMm, heightMm, pageVars, options, emitWarning, warnedFonts);
      }
    }
    for (const fEl of bound.footer?.elements ?? []) {
      await drawElement(pdfDoc, page, bank, fEl, margins.left, footerOriginYMm, heightMm, pageVars, options, emitWarning, warnedFonts);
    }
  }
  let finalDoc = pdfDoc;
  let finalSizesMm = pageSizesMm;
  if (options.layoutMode === "a4-tile" && pdfDoc.getPageCount() > 0) {
    const tiled = await composeA4TiledDocument(
      pdfDoc,
      pageSizesMm,
      options.tileGapMm ?? 4,
      options.showCropMarks !== false
    );
    finalDoc = tiled.doc;
    finalSizesMm = tiled.finalSizesMm;
  }
  const pdfBytes = await finalDoc.save();
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: PDF_MIME });
  const filename = resolveFilename(options, templates[0]);
  return {
    filename,
    blob,
    pageCount: finalDoc.getPageCount(),
    pageSizesMm: finalSizesMm,
    warnings
  };
}

// src/i18n/zh-CN.json
var zh_CN_default = {
  "export-pdf": {
    "export-pdf.name": "PDF \u5BFC\u51FA\u63D2\u4EF6",
    "export-pdf.description": "\u7EAF\u524D\u7AEF\u77E2\u91CF PDF \u5BFC\u51FA\uFF0C\u652F\u6301\u5B57\u4F53\u5B50\u96C6\u5D4C\u5165\u3001\u77E2\u91CF\u6761\u7801/\u4E8C\u7EF4\u7801\u3001\u88C1\u5207\u4E0E A4 \u62FC\u7248\u6A21\u5F0F",
    "export-pdf.warning.missingFont": "\u5B57\u4F53\u300C{family}\u300D\u672A\u63D0\u4F9B\u53EF\u5D4C\u5165\u5B57\u8282\uFF0C\u975E ASCII \u6587\u672C\u5DF2\u8BB0\u5F55\u7F3A\u5B57\u544A\u8B66",
    "export-pdf.warning.rasterized": "\u5143\u7D20\uFF08{type}#{id}\uFF09\u5305\u542B\u590D\u6742 CSS \u7279\u6027\uFF08{reason}\uFF09\uFF0C\u5DF2\u89E6\u53D1\u5C40\u90E8\u6805\u683C\u5316",
    "export-pdf.warning.imageUnsupported": "\u56FE\u7247\u5143\u7D20\uFF08{id}\uFF09\u65E0\u6CD5\u89E3\u6790\u4E3A PNG/JPEG\uFF0C\u5DF2\u8DF3\u8FC7"
  }
};

// src/i18n/en-US.json
var en_US_default = {
  "export-pdf": {
    "export-pdf.name": "PDF Export Plugin",
    "export-pdf.description": "Pure frontend vector PDF export with font subsetting, vector barcodes/QR codes, crop and A4 tiling modes",
    "export-pdf.warning.missingFont": 'Font "{family}" has no embeddable bytes; non-ASCII text recorded as missing glyph warning',
    "export-pdf.warning.rasterized": "Element ({type}#{id}) uses unsupported CSS ({reason}); locally rasterized",
    "export-pdf.warning.imageUnsupported": "Image element ({id}) could not be decoded as PNG/JPEG and was skipped"
  }
};

// src/index.ts
var PLUGIN_ID = "export-pdf";
var PLUGIN_VERSION = "0.1.0";
registerPluginMessages("zh-CN", PLUGIN_ID, zh_CN_default[PLUGIN_ID]);
registerPluginMessages("en-US", PLUGIN_ID, en_US_default[PLUGIN_ID]);
var exportPdfPlugin = defineExportPlugin({
  id: PLUGIN_ID,
  version: PLUGIN_VERSION,
  formats: ["pdf"],
  export(input, options) {
    return exportToPdf(input, options);
  }
});
var disposeExportPdfPlugin = registerExportPlugin(exportPdfPlugin);
export {
  PT_PER_MM as MM_TO_PT,
  PLUGIN_ID,
  PLUGIN_VERSION,
  detectUnsupportedCssReason,
  disposeExportPdfPlugin,
  drawSvgVectorOnPdfPage,
  exportPdfPlugin,
  exportToPdf,
  isWinAnsiSafe,
  parseHexRgb,
  parseSvgVector
};
