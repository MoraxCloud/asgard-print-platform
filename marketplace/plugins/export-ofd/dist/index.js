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
  collectFontIssues,
  composeContinuousHeight,
  escapeCssString,
  FALLBACK_FONT_STACK,
  generateHtml,
  getElementPlugin,
  getPaperDimensions,
  isBlockingFontIssue,
  isCheckboxSizeOverridden,
  isCheckedValue,
  isContinuousPaper,
  isSfntEmbeddingAllowed,
  mergeFontDeclarations,
  mergeHostAndTemplateFonts,
  normalizeFontQuery,
  normalizeTemplate,
  paginate,
  pickDefaultSystemFontFamily,
  resolveCheckboxBoxSizeFromOptions,
  resolveCheckboxGeometry,
  resolveCheckboxLabelLayout,
  resolveCheckboxSvgSpec,
  resolveContentPadding,
  normalizeAutoWidthLabel,
  normalizeFontWeight,
  elementBorderSideMm,
  truncateTextToWidthMm,
  estimateTextWidthMm,
  QR_FOREGROUND_COLOR_DEFAULT,
  QR_TEXT_DEFAULT_FONT_SIZE_PT,
  resolveQrForegroundColor,
  resolveEmbeddableSystemFontFamily,
  resolveFontDeclaration,
  selectNearestFontFile
} from "@worm-print-platform/core";
import { t as t2 } from "@worm-print-platform/core/i18n";
import { fitImageRect, pixelsToMm as pixelsToMm2 } from "@worm-print-platform/core";

// src/dom-probe.ts
import { t } from "@worm-print-platform/core/i18n";
import { parseTransformScale, unscaleTransformedRect } from "@worm-print-platform/core";

// src/units.ts
import {
  mmToPixels,
  mmToPoints,
  pixelsToMm,
  pointsToMm
} from "@worm-print-platform/core";
var ptToMm = pointsToMm;
var pxToMm = pixelsToMm;
var mmToPx = mmToPixels;
function pxToPt(px) {
  return mmToPoints(pixelsToMm(px));
}

// src/dom-probe.ts
function parseCssColor(raw) {
  if (!raw) return void 0;
  const c = raw.trim().toLowerCase();
  if (!c || c === "transparent" || c === "none") return void 0;
  if (c === "black") return { r: 0, g: 0, b: 0, a: 1 };
  if (c === "white") return { r: 255, g: 255, b: 255, a: 1 };
  const rgbaMatch = c.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/
  );
  if (rgbaMatch) {
    const r = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[1]))));
    const g = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[2]))));
    const b = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[3]))));
    let a = 1;
    if (rgbaMatch[4] !== void 0) {
      a = rgbaMatch[4].endsWith("%") ? Number(rgbaMatch[4].slice(0, -1)) / 100 : Number(rgbaMatch[4]);
    }
    if (!Number.isFinite(a) || a <= 1e-3) return void 0;
    return { r, g, b, a: Math.min(1, a) };
  }
  if (c.startsWith("#")) {
    const hex = c.slice(1);
    if (/^[0-9a-f]{3}$/.test(hex)) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1
      };
    }
    if (/^[0-9a-f]{6}$/.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1
      };
    }
  }
  return void 0;
}
function parseCssPx(raw) {
  if (!raw) return 0;
  const m = raw.trim().match(/^(-?[\d.]+)(px|pt|mm)?$/i);
  if (!m) return 0;
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return 0;
  const unit = (m[2] ?? "px").toLowerCase();
  if (unit === "mm") return mmToPx(val);
  if (unit === "pt") return val * (96 / 72);
  return val;
}
function parseCssMm(raw) {
  if (!raw) return void 0;
  const m = raw.trim().match(/^(-?[\d.]+)(mm|px|pt)$/i);
  if (!m) return void 0;
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return void 0;
  const unit = m[2].toLowerCase();
  if (unit === "mm") return val;
  if (unit === "pt") return ptToMm(val);
  return pxToMm(val);
}
function parseFontWeight(raw) {
  if (!raw) return 400;
  const lower = raw.trim().toLowerCase();
  if (lower === "bold" || lower === "bolder") return 700;
  const n = Number(lower);
  return Number.isFinite(n) && n > 0 ? n : 400;
}
function getElementRectPx(el, pageOrigin) {
  const r = el.getBoundingClientRect();
  if (r && (r.width > 0 || r.height > 0)) {
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  const st = el.style;
  return {
    left: pageOrigin.left + mmToPx(parseCssMm(st?.left) ?? 0),
    top: pageOrigin.top + mmToPx(parseCssMm(st?.top) ?? 0),
    width: mmToPx(parseCssMm(st?.width) ?? 0),
    height: mmToPx(parseCssMm(st?.height) ?? 0)
  };
}
function extractBorders(cs) {
  const out = {};
  const sides = [
    ["top", cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor],
    ["right", cs.borderRightWidth, cs.borderRightStyle, cs.borderRightColor],
    ["bottom", cs.borderBottomWidth, cs.borderBottomStyle, cs.borderBottomColor],
    ["left", cs.borderLeftWidth, cs.borderLeftStyle, cs.borderLeftColor]
  ];
  let any = false;
  for (const [side, wRaw, sRaw, cRaw] of sides) {
    const style = (sRaw ?? "").trim().toLowerCase();
    if (!style || style === "none" || style === "hidden") continue;
    const widthPx = parseCssPx(wRaw);
    if (widthPx <= 0.05) continue;
    const color = parseCssColor(cRaw);
    if (!color) continue;
    out[side] = { widthPt: pxToPt(widthPx), style, color };
    any = true;
  }
  return any ? out : void 0;
}
function toCharAdvancesMm(charLeftsPx, fontSizePx, onFallback) {
  if (charLeftsPx.length < 2) return void 0;
  const steps = charLeftsPx.slice(1).map((left, i) => pxToMm(left - charLeftsPx[i]));
  const isPositive = (v) => Number.isFinite(v) && v > 0;
  const medianOf = (values) => {
    if (values.length === 0) return void 0;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const allPositive = steps.filter(isPositive);
  const fontStep = pxToMm(fontSizePx);
  let repaired = false;
  const advances = steps.map((step, i) => {
    if (isPositive(step)) return step;
    repaired = true;
    const neighbors = [steps[i - 1], steps[i + 1]].filter((v) => v !== void 0 && isPositive(v));
    return medianOf(neighbors) ?? medianOf(allPositive) ?? (fontStep > 0 ? fontStep : 1);
  });
  if (repaired) onFallback?.();
  return advances;
}
function firstBacktrackingChar(raw, charRectAt, start, end, tolLeft) {
  let prevIdx = start;
  for (let i = start + 1; i < end; ) {
    const prev = charRectAt(prevIdx);
    const cur = charRectAt(i);
    if (cur.height > 0 && prev.height > 0 && cur.left < prev.left - tolLeft) return i;
    prevIdx = i;
    const code = raw.charCodeAt(i);
    i += code >= 55296 && code <= 56319 && i + 1 < raw.length ? 2 : 1;
  }
  return void 0;
}
function extractTextLineBoxes(textNode, doc, parentRect) {
  const raw = textNode.nodeValue ?? "";
  if (!raw.trim()) return [];
  if (typeof doc.createRange === "function") {
    try {
      const fullRange = doc.createRange();
      fullRange.selectNodeContents(textNode);
      const fullRect = fullRange.getBoundingClientRect();
      if (fullRect && fullRect.width > 0 && fullRect.height > 0) {
        const lines = [];
        const len = raw.length;
        const rectCache = /* @__PURE__ */ new Map();
        const charRectAt = (idx) => {
          const cached = rectCache.get(idx);
          if (cached) return cached;
          const code = raw.charCodeAt(idx);
          const step = code >= 55296 && code <= 56319 && idx + 1 < len ? 2 : 1;
          const r = doc.createRange();
          r.setStart(textNode, idx);
          r.setEnd(textNode, Math.min(len, idx + step));
          const rect = r.getBoundingClientRect();
          rectCache.set(idx, rect);
          return rect;
        };
        const spanRect = (start, end) => {
          const r = doc.createRange();
          r.setStart(textNode, start);
          r.setEnd(textNode, end);
          return r.getBoundingClientRect();
        };
        let pos = 0;
        while (pos < len) {
          if (raw[pos] === "\n" || raw[pos] === "\r") {
            pos++;
            continue;
          }
          const startRect = charRectAt(pos);
          const lineTop = startRect.top;
          const tol = Math.max(2, startRect.height * 0.45);
          const nextNl = raw.indexOf("\n", pos);
          const segmentLimit = nextNl >= 0 ? nextNl : len;
          let end = pos + 1;
          if (segmentLimit - pos > 64) {
            let lo = pos + 1;
            let hi = segmentLimit;
            while (lo < hi) {
              const mid = lo + hi + 1 >> 1;
              const cr = charRectAt(mid - 1);
              if (cr.height === 0 || Math.abs(cr.top - lineTop) <= tol) lo = mid;
              else hi = mid - 1;
            }
            end = lo;
          } else {
            while (end < segmentLimit) {
              const cr = charRectAt(end);
              if (cr.height > 0 && Math.abs(cr.top - lineTop) > tol) break;
              end++;
            }
          }
          const backtrack = firstBacktrackingChar(raw, charRectAt, pos, end, Math.max(1, startRect.height * 0.5));
          if (backtrack !== void 0) end = backtrack;
          const lineText = raw.slice(pos, end).replace(/\r+$/g, "");
          if (lineText.trim().length > 0) {
            const box = spanRect(pos, end);
            if (box.width > 0 && box.height > 0) {
              const charLeftsPx = [];
              let cpCount = 0;
              for (let i = pos; i < end; ) {
                const code = raw.charCodeAt(i);
                const step = code >= 55296 && code <= 56319 && i + 1 < end ? 2 : 1;
                cpCount++;
                const cr = charRectAt(i);
                if (cr.width <= 0 && cr.height <= 0) break;
                charLeftsPx.push(cr.left);
                i += step;
              }
              lines.push({
                text: lineText,
                leftPx: box.left,
                topPx: box.top,
                widthPx: box.width,
                heightPx: box.height,
                charLeftsPx: charLeftsPx.length === cpCount ? charLeftsPx : void 0
              });
            }
          }
          pos = Math.max(end, pos + 1);
        }
        if (lines.length > 0) return lines;
      }
    } catch {
    }
  }
  const hardLines = raw.split(/\r?\n/).map((s) => s.trimEnd()).filter((s) => s.trim().length > 0);
  if (hardLines.length === 0) return [];
  const lineH = parentRect.height > 0 ? parentRect.height / hardLines.length : 16;
  return hardLines.map((text, idx) => ({
    text,
    leftPx: parentRect.left,
    topPx: parentRect.top + idx * lineH,
    widthPx: parentRect.width,
    heightPx: lineH
  }));
}
function probeDocument(doc, options) {
  const win = doc.defaultView;
  const getStyle = (el) => win && typeof win.getComputedStyle === "function" ? win.getComputedStyle(el) : el.style;
  const sheets = Array.from(doc.querySelectorAll(".print-sheet"));
  const roots = sheets.length > 0 ? sheets : Array.from(doc.querySelectorAll(".print-page"));
  const pages = [];
  const warnedStyleKeys = /* @__PURE__ */ new Set();
  const warnedChartIds = /* @__PURE__ */ new Set();
  const warnedDeltaKeys = /* @__PURE__ */ new Set();
  const warnDeltaFallback = (pageIndex, elementId) => {
    const key = `${pageIndex}|${elementId ?? ""}|deltaX`;
    if (warnedDeltaKeys.has(key)) return;
    warnedDeltaKeys.add(key);
    options?.emitWarning?.({
      code: "DELTA_X_FALLBACK",
      pageIndex,
      elementId,
      message: t("export-ofd.warning.deltaXFallback", { id: elementId ?? "-" })
    });
  };
  const warnChart = (pageIndex, elementId) => {
    const key = elementId ?? `page:${pageIndex}`;
    if (warnedChartIds.has(key)) return;
    warnedChartIds.add(key);
    options?.emitWarning?.({
      code: "CHART_UNSUPPORTED",
      pageIndex,
      elementId,
      message: t("export-ofd.warning.chartUnsupported", { id: elementId ?? "-" })
    });
  };
  const warnStyle = (pageIndex, elementId, prop) => {
    const key = `${pageIndex}|${elementId ?? ""}|${prop}`;
    if (warnedStyleKeys.has(key)) return;
    warnedStyleKeys.add(key);
    options?.emitWarning?.({
      code: "UNSUPPORTED_STYLE",
      pageIndex,
      elementId,
      message: `\u5143\u7D20${elementId ? `\u300C${elementId}\u300D` : ""}\u5305\u542B\u6682\u4E0D\u652F\u6301\u77E2\u91CF\u8FD8\u539F\u7684\u6837\u5F0F\u300C${prop}\u300D\uFF0C\u5DF2\u8DF3\u8FC7\u8BE5\u6548\u679C`
    });
  };
  for (let pageIndex = 0; pageIndex < roots.length; pageIndex++) {
    const root = roots[pageIndex];
    const rootRect = root.getBoundingClientRect();
    const rootStyle = getStyle(root);
    const fallbackPaper = options?.pagePaperMm?.[pageIndex];
    const widthMm = fallbackPaper?.widthMm ?? (rootRect.width > 0 ? pxToMm(rootRect.width) : parseCssMm(root.style?.width) ?? parseCssMm(rootStyle.width) ?? 210);
    const heightMm = fallbackPaper?.heightMm ?? (rootRect.height > 0 ? pxToMm(rootRect.height) : parseCssMm(root.style?.height) ?? parseCssMm(rootStyle.height) ?? 297);
    const pageOrigin = { left: rootRect.left || 0, top: rootRect.top || 0 };
    const commands = [];
    const parseRotationDeg = (transformRaw) => {
      if (!transformRaw || transformRaw === "none") return 0;
      const rotMatch = transformRaw.match(/rotate\(\s*(-?[\d.]+)deg\s*\)/i);
      if (rotMatch) {
        const deg = Number(rotMatch[1]);
        return Number.isFinite(deg) ? deg : 0;
      }
      const matMatch = transformRaw.match(/matrix\(\s*(-?[\d.eE+-]+)\s*,\s*(-?[\d.eE+-]+)\s*,/);
      if (matMatch) {
        const a = Number(matMatch[1]);
        const b = Number(matMatch[2]);
        if (Number.isFinite(a) && Number.isFinite(b)) {
          const deg = Math.atan2(b, a) * 180 / Math.PI;
          return Math.abs(deg) < 0.05 ? 0 : deg;
        }
      }
      return 0;
    };
    const rotorAngleOf = (el, cs) => {
      for (const angle of [90, 180, 270]) {
        if (el.classList?.contains(`print-page-rotor-${angle}`)) return angle;
      }
      const deg = parseRotationDeg(cs.transform || el.style?.transform);
      const normalized = (Math.round(deg / 90) * 90 % 360 + 360) % 360;
      return normalized === 90 || normalized === 180 || normalized === 270 ? normalized : void 0;
    };
    const walk = (node, inheritedElementId, inheritedOpacity, inheritedRotationDeg) => {
      if (node.nodeType !== 1) return;
      const el = node;
      const tag = el.tagName.toLowerCase();
      if (tag === "script" || tag === "style" || tag === "meta" || tag === "link") return;
      const cs = getStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return;
      const localOpacity = cs.opacity === "" || cs.opacity === void 0 ? 1 : Number(cs.opacity);
      const opacity = Number.isFinite(localOpacity) ? inheritedOpacity * localOpacity : inheritedOpacity;
      if (opacity <= 1e-3) return;
      const localRot = parseRotationDeg(cs.transform || el.style?.transform);
      const rotationDeg = inheritedRotationDeg + localRot;
      const normalizedRot = (rotationDeg % 360 + 360) % 360;
      const effectiveRot = normalizedRot < 0.05 || Math.abs(normalizedRot - 360) < 0.05 ? void 0 : normalizedRot;
      const elementId = el.getAttribute("data-element-id") || inheritedElementId;
      if (el.classList?.contains("echarts-canvas-element")) warnChart(pageIndex, elementId);
      const isPageRoot = el === root;
      if (!isPageRoot) {
        if (cs.boxShadow && cs.boxShadow !== "none") warnStyle(pageIndex, elementId, "box-shadow");
        if (cs.filter && cs.filter !== "none") warnStyle(pageIndex, elementId, "filter");
        if (cs.backgroundImage && /gradient\(/i.test(cs.backgroundImage)) warnStyle(pageIndex, elementId, "gradient");
      }
      const rect = getElementRectPx(el, pageOrigin);
      const xMm = pxToMm(rect.left - pageOrigin.left);
      const yMm = pxToMm(rect.top - pageOrigin.top);
      const wMm = pxToMm(rect.width);
      const hMm = pxToMm(rect.height);
      if (tag === "svg") {
        if (wMm > 0 && hMm > 0) {
          commands.push({ kind: "svg", svgHtml: el.outerHTML, xMm, yMm, widthMm: wMm, heightMm: hMm, fontFamily: cs.fontFamily || void 0, opacity, elementId });
        }
        return;
      }
      if (tag === "img") {
        const src = el.getAttribute("src") ?? "";
        const fitScale = parseTransformScale(cs.transform);
        const objectPosition = cs.objectPosition || void 0;
        const layout = unscaleTransformedRect(
          { x: xMm, y: yMm, width: wMm, height: hMm },
          fitScale,
          objectPosition
        );
        if (src && layout.width > 0 && layout.height > 0) {
          commands.push({ kind: "image", src, xMm: layout.x, yMm: layout.y, widthMm: layout.width, heightMm: layout.height, objectFit: cs.objectFit || "contain", objectPosition, fitScale, fontFamily: cs.fontFamily || void 0, rotationDeg: effectiveRot, opacity, elementId });
        }
        return;
      }
      if (!isPageRoot && (wMm > 0 || hMm > 0)) {
        const fillColor = parseCssColor(cs.backgroundColor);
        const borders = extractBorders(cs);
        const radiusPx = parseCssPx(cs.borderTopLeftRadius);
        const borderRadiusMm = radiusPx > 0.5 ? pxToMm(radiusPx) : void 0;
        if (fillColor || borders) {
          commands.push({ kind: "rect", xMm, yMm, widthMm: wMm, heightMm: hMm, fillColor, borders, borderRadiusMm, rotationDeg: effectiveRot, opacity, elementId });
        }
      }
      for (const child of Array.from(el.childNodes)) {
        if (child.nodeType === 3) {
          const textNode = child;
          if (!(textNode.nodeValue ?? "").trim()) continue;
          const lines = extractTextLineBoxes(textNode, doc, rect);
          const fontSizePx = parseCssPx(cs.fontSize) || 16;
          const fontSizePt = pxToPt(fontSizePx);
          const fontWeight = parseFontWeight(cs.fontWeight);
          const color = parseCssColor(cs.color) ?? { r: 51, g: 51, b: 51, a: 1 };
          for (const line of lines) {
            commands.push({
              kind: "textLine",
              text: line.text,
              xMm: pxToMm(line.leftPx - pageOrigin.left),
              yMm: pxToMm(line.topPx - pageOrigin.top),
              widthMm: pxToMm(line.widthPx),
              heightMm: pxToMm(line.heightPx),
              fontFamily: cs.fontFamily || "",
              fontSizePt,
              fontWeight,
              color,
              rotationDeg: effectiveRot,
              opacity,
              elementId,
              charAdvancesMm: line.charLeftsPx ? toCharAdvancesMm(line.charLeftsPx, fontSizePx, () => warnDeltaFallback(pageIndex, elementId)) : void 0
            });
          }
        } else {
          walk(child, elementId, opacity, rotationDeg);
        }
      }
    };
    const rotorEl = root.querySelector(".print-page-rotor");
    let rotor;
    let restoreRotorTransform;
    if (rotorEl) {
      const angle = rotorAngleOf(rotorEl, getStyle(rotorEl));
      if (angle) {
        const rotorHost = rotorEl;
        const previousTransform = rotorHost.style.transform;
        rotorHost.style.transform = "none";
        restoreRotorTransform = () => {
          rotorHost.style.transform = previousTransform;
        };
        const rotorRect = rotorEl.getBoundingClientRect();
        const designWidthMm = rotorRect.width > 0 ? pxToMm(rotorRect.width) : parseCssMm(rotorHost.style.width) ?? 0;
        const designHeightMm = rotorRect.height > 0 ? pxToMm(rotorRect.height) : parseCssMm(rotorHost.style.height) ?? 0;
        if (designWidthMm > 0 && designHeightMm > 0) {
          rotor = { angle, designWidthMm, designHeightMm };
        }
      }
    }
    try {
      walk(root, void 0, 1, 0);
    } finally {
      restoreRotorTransform?.();
    }
    pages.push({ pageIndex, widthMm, heightMm, commands, ...rotor ? { rotor } : {} });
  }
  return pages;
}
async function mountHiddenIframe(html, viewportWidthMm, fontFaceCss) {
  if (typeof document === "undefined" || !document.body) {
    throw new Error("\u5F53\u524D\u73AF\u5883\u4E0D\u5B58\u5728\u6D4F\u89C8\u5668 DOM\uFF0C\u65E0\u6CD5\u6302\u8F7D\u9690\u85CF iframe");
  }
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.left = "-10000mm";
  iframe.style.top = "0";
  iframe.style.width = `${Math.max(viewportWidthMm, 50)}mm`;
  iframe.style.height = "1000mm";
  iframe.style.visibility = "hidden";
  iframe.style.pointerEvents = "none";
  iframe.style.border = "0";
  const injectedStyle = fontFaceCss ? `<style data-worm-ofd-fonts="1">${fontFaceCss}</style>` : "";
  const patchedHtml = injectedStyle ? html.includes("</head>") ? html.replace("</head>", `${injectedStyle}</head>`) : `${injectedStyle}${html}` : html;
  const loaded = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("\u9690\u85CF iframe \u8F7D\u5165\u8D85\u65F6")), 15e3);
    iframe.onload = () => {
      if (iframe.contentDocument?.querySelector(".print-page, .print-sheet")) {
        clearTimeout(timer);
        resolve();
      }
    };
    iframe.onerror = () => {
      clearTimeout(timer);
      reject(new Error("\u9690\u85CF iframe \u8F7D\u5165\u5931\u8D25"));
    };
  });
  iframe.srcdoc = patchedHtml;
  document.body.appendChild(iframe);
  await loaded;
  const doc = iframe.contentDocument;
  if (!doc) {
    iframe.remove();
    throw new Error("\u65E0\u6CD5\u8BFB\u53D6\u9690\u85CF iframe \u7684 contentDocument");
  }
  try {
    if (doc.fonts && typeof doc.fonts.ready?.then === "function") {
      await Promise.race([doc.fonts.ready, new Promise((r) => setTimeout(r, 5e3))]);
    }
  } catch {
  }
  return { doc, cleanup: () => iframe.remove() };
}

// src/ofd-xml.ts
var OFD_NS = "http://www.ofdspec.org/2016";
function fmtMm(v) {
  const rounded = Math.round(v * 1e3) / 1e3;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}
function escapeXml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function isFullWidthCharCode(code) {
  return code >= 4352 && code <= 4447 || code >= 11904 && code <= 42191 || code >= 44032 && code <= 55203 || code >= 63744 && code <= 64255 || code >= 65072 && code <= 65103 || code >= 65280 && code <= 65376 || code >= 65504 && code <= 65510;
}
function estimateCharAdvancesMm(text, sizeMm) {
  const codePoints = Array.from(text);
  if (codePoints.length < 2) return void 0;
  const advances = [];
  for (let i = 0; i < codePoints.length - 1; i++) {
    const cp = codePoints[i].codePointAt(0) ?? 0;
    advances.push(isFullWidthCharCode(cp) || cp > 65535 ? sizeMm : sizeMm * 0.5);
  }
  return advances;
}
function buildRoundedRectAbbreviatedData(w, h, radiusMm) {
  const r = Math.min(Math.max(0, radiusMm), w / 2, h / 2);
  if (r <= 0.05) {
    return `M 0 0 L ${fmtMm(w)} 0 L ${fmtMm(w)} ${fmtMm(h)} L 0 ${fmtMm(h)} C`;
  }
  const k = r * 0.55228475;
  return [
    `M ${fmtMm(r)} 0`,
    `L ${fmtMm(w - r)} 0`,
    `B ${fmtMm(w - r + k)} 0 ${fmtMm(w)} ${fmtMm(r - k)} ${fmtMm(w)} ${fmtMm(r)}`,
    `L ${fmtMm(w)} ${fmtMm(h - r)}`,
    `B ${fmtMm(w)} ${fmtMm(h - r + k)} ${fmtMm(w - r + k)} ${fmtMm(h)} ${fmtMm(w - r)} ${fmtMm(h)}`,
    `L ${fmtMm(r)} ${fmtMm(h)}`,
    `B ${fmtMm(r - k)} ${fmtMm(h)} 0 ${fmtMm(h - r + k)} 0 ${fmtMm(h - r)}`,
    `L 0 ${fmtMm(r)}`,
    `B 0 ${fmtMm(r - k)} ${fmtMm(r - k)} 0 ${fmtMm(r)} 0`,
    "C"
  ].join(" ");
}
function buildCenterRotationCtm(angleDeg, widthMm, heightMm) {
  const norm = (angleDeg % 360 + 360) % 360;
  if (norm < 0.01 || Math.abs(norm - 360) < 0.01) return void 0;
  const rad = norm * Math.PI / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = widthMm / 2;
  const cy = heightMm / 2;
  const e = cx - cos * cx + sin * cy;
  const f = cy - sin * cx - cos * cy;
  return [cos, sin, -sin, cos, e, f];
}
function buildRotorObjectTransform(boundary, angle, designWidthMm, designHeightMm) {
  const [x, y, w, h] = boundary;
  if (angle === 90) {
    return { boundary: [designHeightMm - y - h, x, h, w], ctm: [0, 1, -1, 0, h, 0] };
  }
  if (angle === 180) {
    return { boundary: [designWidthMm - x - w, designHeightMm - y - h, w, h], ctm: [-1, 0, 0, -1, w, h] };
  }
  return { boundary: [y, designWidthMm - x - w, h, w], ctm: [0, -1, 1, 0, 0, w] };
}
function composeOfdCtm(outer, inner) {
  const [a1, b1, c1, d1, e1, f1] = outer;
  const [a2, b2, c2, d2, e2, f2] = inner;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1
  ];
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
    return `    <ofd:Font ID="${f.id}" FontName="${escapeXml(f.fontName)}" FamilyName="${escapeXml(f.familyName)}" Charset="unicode">${fileTag}</ofd:Font>`;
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
  const alphaAttr = obj.alpha !== void 0 && obj.alpha >= 0 && obj.alpha < 255 ? ` Alpha="${Math.round(obj.alpha)}"` : "";
  const ctmAttr = obj.ctm ? ` CTM="${obj.ctm.map(fmtMm).join(" ")}"` : "";
  if (obj.kind === "text") {
    const weightAttr = obj.weight && obj.weight !== 400 ? ` Weight="${obj.weight}"` : "";
    const fillTag = obj.fillColorRgb ? `
        <ofd:FillColor Value="${obj.fillColorRgb.join(" ")}"/>` : "";
    const deltaAttr = obj.deltaX && obj.deltaX.length > 0 ? ` DeltaX="${obj.deltaX.map(fmtMm).join(" ")}"` : "";
    return `      <ofd:TextObject ID="${obj.id}" Boundary="${boundary}" Font="${obj.fontId}" Size="${fmtMm(obj.sizeMm)}"${weightAttr}${ctmAttr}${alphaAttr}>${fillTag}
        <ofd:TextCode X="${fmtMm(obj.textX)}" Y="${fmtMm(obj.textY)}"${deltaAttr}>${escapeXml(obj.text)}</ofd:TextCode>
      </ofd:TextObject>`;
  }
  if (obj.kind === "path") {
    const strokeAttr = obj.stroke !== void 0 ? ` Stroke="${obj.stroke ? "true" : "false"}"` : "";
    const fillAttr = obj.fill !== void 0 ? ` Fill="${obj.fill ? "true" : "false"}"` : "";
    const lwAttr = obj.lineWidthMm !== void 0 ? ` LineWidth="${fmtMm(obj.lineWidthMm)}"` : "";
    const dashAttr = obj.dashPatternMm && obj.dashPatternMm.length > 0 ? ` DashPattern="${obj.dashPatternMm.map(fmtMm).join(" ")}"` : "";
    const strokeTag = obj.strokeColorRgb ? `
        <ofd:StrokeColor Value="${obj.strokeColorRgb.join(" ")}"/>` : "";
    const fillTag = obj.fillColorRgb ? `
        <ofd:FillColor Value="${obj.fillColorRgb.join(" ")}"/>` : "";
    return `      <ofd:PathObject ID="${obj.id}" Boundary="${boundary}"${strokeAttr}${fillAttr}${lwAttr}${dashAttr}${ctmAttr}${alphaAttr}>${strokeTag}${fillTag}
        <ofd:AbbreviatedData>${escapeXml(obj.abbreviatedData)}</ofd:AbbreviatedData>
      </ofd:PathObject>`;
  }
  return `      <ofd:ImageObject ID="${obj.id}" Boundary="${boundary}" ResourceID="${obj.resourceId}"${ctmAttr}${alphaAttr}/>`;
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

// src/svg-vector.ts
import { parseSvgVector } from "@worm-print-platform/core";
var PATH_PARAM_COUNT = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0
};
function tokenizeSvgPath(d) {
  const tokens = [];
  const re = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
  let command = "";
  let params = [];
  for (const match of d.matchAll(re)) {
    const letter = match[1];
    if (letter) {
      if (command) tokens.push({ command, params });
      command = letter;
      params = [];
      continue;
    }
    if (!command) continue;
    params.push(Number(match[2]));
  }
  if (command) tokens.push({ command, params });
  return tokens;
}
function arcToCubics(x1, y1, rx, ry, rotationDeg, largeArc, sweep, x2, y2) {
  if (!(rx > 0) || !(ry > 0)) return [[x1, y1, x2, y2, x2, y2]];
  const phi = rotationDeg * Math.PI / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;
  let radiusX = Math.abs(rx);
  let radiusY = Math.abs(ry);
  const lambda = x1p * x1p / (radiusX * radiusX) + y1p * y1p / (radiusY * radiusY);
  if (lambda > 1) {
    const scale = Math.sqrt(lambda);
    radiusX *= scale;
    radiusY *= scale;
  }
  const numerator = radiusX * radiusX * radiusY * radiusY - radiusX * radiusX * y1p * y1p - radiusY * radiusY * x1p * x1p;
  const denominator = radiusX * radiusX * y1p * y1p + radiusY * radiusY * x1p * x1p;
  const coefficient = (largeArc === sweep ? -1 : 1) * Math.sqrt(Math.max(0, numerator / denominator));
  const cxp = coefficient * radiusX * y1p / radiusY;
  const cyp = -coefficient * radiusY * x1p / radiusX;
  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;
  const angle = (ux, uy, vx, vy) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const value = Math.acos(Math.min(1, Math.max(-1, dot / len)));
    return ux * vy - uy * vx < 0 ? -value : value;
  };
  const startUx = (x1p - cxp) / radiusX;
  const startUy = (y1p - cyp) / radiusY;
  const endUx = (-x1p - cxp) / radiusX;
  const endUy = (-y1p - cyp) / radiusY;
  const theta1 = angle(1, 0, startUx, startUy);
  let delta = angle(startUx, startUy, endUx, endUy);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const segments = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2)));
  const step = delta / segments;
  const point = (ang) => [
    cx + radiusX * Math.cos(ang) * cosPhi - radiusY * Math.sin(ang) * sinPhi,
    cy + radiusX * Math.cos(ang) * sinPhi + radiusY * Math.sin(ang) * cosPhi
  ];
  const derivative = (ang) => [
    -radiusX * Math.sin(ang) * cosPhi - radiusY * Math.cos(ang) * sinPhi,
    -radiusX * Math.sin(ang) * sinPhi + radiusY * Math.cos(ang) * cosPhi
  ];
  const out = [];
  let currentAngle = theta1;
  let [px, py] = point(currentAngle);
  let [dx, dy] = derivative(currentAngle);
  for (let index = 0; index < segments; index += 1) {
    const nextAngle = currentAngle + step;
    const [qx, qy] = point(nextAngle);
    const [ex, ey] = derivative(nextAngle);
    const alpha = 4 / 3 * Math.tan(step / 4);
    out.push([px + alpha * dx, py + alpha * dy, qx - alpha * ex, qy - alpha * ey, qx, qy]);
    currentAngle = nextAngle;
    px = qx;
    py = qy;
    dx = ex;
    dy = ey;
  }
  return out;
}
function flattenSvgPath(d) {
  const out = [];
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;
  let cubicCtrl;
  let quadCtrl;
  for (const { command, params } of tokenizeSvgPath(d)) {
    const upper = command.toUpperCase();
    const relative = command !== upper;
    const count = PATH_PARAM_COUNT[upper];
    if (count === void 0) continue;
    if (count === 0) {
      out.push({ cmd: "Z", values: [] });
      cx = startX;
      cy = startY;
      cubicCtrl = void 0;
      quadCtrl = void 0;
      continue;
    }
    let cursor = 0;
    let first = true;
    while (cursor + count <= params.length) {
      const chunk = params.slice(cursor, cursor + count);
      cursor += count;
      const requested = upper === "M" && !first ? "L" : upper;
      first = false;
      const absPoint = (x, y) => relative ? [cx + x, cy + y] : [x, y];
      switch (requested) {
        case "M": {
          const [x, y] = absPoint(chunk[0], chunk[1]);
          cx = x;
          cy = y;
          startX = x;
          startY = y;
          out.push({ cmd: "M", values: [x, y] });
          break;
        }
        case "L": {
          const [x, y] = absPoint(chunk[0], chunk[1]);
          cx = x;
          cy = y;
          out.push({ cmd: "L", values: [x, y] });
          break;
        }
        case "H": {
          const x = relative ? cx + chunk[0] : chunk[0];
          cx = x;
          out.push({ cmd: "L", values: [x, cy] });
          break;
        }
        case "V": {
          const y = relative ? cy + chunk[0] : chunk[0];
          cy = y;
          out.push({ cmd: "L", values: [cx, y] });
          break;
        }
        case "C": {
          const [x1, y1] = absPoint(chunk[0], chunk[1]);
          const [x2, y2] = absPoint(chunk[2], chunk[3]);
          const [x, y] = absPoint(chunk[4], chunk[5]);
          out.push({ cmd: "C", values: [x1, y1, x2, y2, x, y] });
          cx = x;
          cy = y;
          cubicCtrl = [x2, y2];
          break;
        }
        case "S": {
          const [x2, y2] = absPoint(chunk[0], chunk[1]);
          const [x, y] = absPoint(chunk[2], chunk[3]);
          const x1 = cubicCtrl ? 2 * cx - cubicCtrl[0] : cx;
          const y1 = cubicCtrl ? 2 * cy - cubicCtrl[1] : cy;
          out.push({ cmd: "C", values: [x1, y1, x2, y2, x, y] });
          cx = x;
          cy = y;
          cubicCtrl = [x2, y2];
          break;
        }
        case "Q": {
          const [x1, y1] = absPoint(chunk[0], chunk[1]);
          const [x, y] = absPoint(chunk[2], chunk[3]);
          out.push({ cmd: "Q", values: [x1, y1, x, y] });
          cx = x;
          cy = y;
          quadCtrl = [x1, y1];
          break;
        }
        case "T": {
          const [x, y] = absPoint(chunk[0], chunk[1]);
          const x1 = quadCtrl ? 2 * cx - quadCtrl[0] : cx;
          const y1 = quadCtrl ? 2 * cy - quadCtrl[1] : cy;
          out.push({ cmd: "Q", values: [x1, y1, x, y] });
          cx = x;
          cy = y;
          quadCtrl = [x1, y1];
          break;
        }
        case "A": {
          const [x, y] = absPoint(chunk[5], chunk[6]);
          for (const cubic of arcToCubics(cx, cy, chunk[0], chunk[1], chunk[2], chunk[3] !== 0, chunk[4] !== 0, x, y)) {
            out.push({ cmd: "C", values: cubic });
          }
          cx = x;
          cy = y;
          break;
        }
        default:
          break;
      }
      if (requested !== "C" && requested !== "S") cubicCtrl = void 0;
      if (requested !== "Q" && requested !== "T") quadCtrl = void 0;
    }
  }
  return out;
}
function resolveSvgPaint(raw) {
  if (raw === void 0) return [0, 0, 0];
  const normalized = raw.trim().toLowerCase();
  if (!normalized || normalized === "none" || normalized === "transparent") return void 0;
  return parseCssColorToRgb(raw) ?? void 0;
}
function svgToOfdObjects(svg, box, allocId, resolveTextFontId) {
  const parsed = parseSvgVector(svg);
  if (!parsed) return [];
  const scaleX = box.widthMm / parsed.viewBoxWidth;
  const scaleY = box.heightMm / parsed.viewBoxHeight;
  const out = [];
  const bounds = (area) => area ? [box.xMm + area.x * scaleX, box.yMm + area.y * scaleY, area.width * scaleX, area.height * scaleY] : [box.xMm, box.yMm, box.widthMm, box.heightMm];
  const alpha = (value) => value === void 0 ? void 0 : Math.round(value * 255);
  const rects = parsed.rects.map((r) => ({
    ...r,
    scale: 1,
    translateX: r.x,
    translateY: r.y,
    d: `M0 0 L${r.width} 0 L${r.width} ${r.height} L0 ${r.height} Z`
  }));
  const pathByStyle = /* @__PURE__ */ new Map();
  const shapes = [...rects, ...parsed.paths];
  for (const p of shapes.flatMap((shape) => {
    if (shape.stroke && shape.fill !== "none" && shape.fillOpacity !== shape.strokeOpacity) {
      return [{ ...shape, stroke: void 0 }, { ...shape, fill: "none" }];
    }
    return [shape];
  })) {
    const fillRgb = resolveSvgPaint(p.fill);
    const strokeRgb = resolveSvgPaint(p.stroke === void 0 ? "none" : p.stroke);
    if (!fillRgb && !strokeRgb) continue;
    const segments = flattenSvgPath(p.d);
    if (segments.length === 0) continue;
    const scale = p.scale ?? 1;
    const lineWidthMm = strokeRgb && p.strokeWidth !== void 0 ? p.strokeWidth * scale * Math.min(scaleX, scaleY) : void 0;
    const opacity = alpha(fillRgb ? p.fillOpacity : p.strokeOpacity);
    const key = `${opacity}|${JSON.stringify(p.clip)}|${fillRgb?.join(",") ?? "none"}|${strokeRgb?.join(",") ?? "none"}|${lineWidthMm ?? ""}`;
    let bucket = pathByStyle.get(key);
    if (!bucket) {
      bucket = { alpha: opacity, clip: p.clip, fill: fillRgb, stroke: strokeRgb, lineWidthMm, segs: [] };
      pathByStyle.set(key, bucket);
    }
    const translateX = (p.translateX ?? 0) - (p.clip?.x ?? 0);
    const translateY = (p.translateY ?? 0) - (p.clip?.y ?? 0);
    const mapX = (value) => (value * scale + translateX) * scaleX;
    const mapY = (value) => (value * scale + translateY) * scaleY;
    for (const segment of segments) {
      if (segment.cmd === "Z") {
        bucket.segs.push("C");
        continue;
      }
      if (segment.cmd === "M" || segment.cmd === "L") {
        bucket.segs.push(`${segment.cmd} ${fmtMm(mapX(segment.values[0]))} ${fmtMm(mapY(segment.values[1]))}`);
        continue;
      }
      if (segment.cmd === "Q") {
        bucket.segs.push(
          `Q ${fmtMm(mapX(segment.values[0]))} ${fmtMm(mapY(segment.values[1]))} ${fmtMm(mapX(segment.values[2]))} ${fmtMm(mapY(segment.values[3]))}`
        );
        continue;
      }
      bucket.segs.push(
        `B ${fmtMm(mapX(segment.values[0]))} ${fmtMm(mapY(segment.values[1]))} ${fmtMm(mapX(segment.values[2]))} ${fmtMm(mapY(segment.values[3]))} ${fmtMm(mapX(segment.values[4]))} ${fmtMm(mapY(segment.values[5]))}`
      );
    }
  }
  for (const bucket of pathByStyle.values()) {
    out.push({
      kind: "path",
      id: allocId(),
      boundary: bounds(bucket.clip),
      alpha: bucket.alpha,
      abbreviatedData: bucket.segs.join(" "),
      fill: bucket.fill !== void 0,
      stroke: bucket.stroke !== void 0,
      lineWidthMm: bucket.lineWidthMm,
      fillColorRgb: bucket.fill,
      strokeColorRgb: bucket.stroke
    });
  }
  for (const t3 of parsed.texts) {
    if (!resolveTextFontId) continue;
    const rgb = parseCssColorToRgb(t3.fill ?? "#000000") ?? [0, 0, 0];
    const sizeMm = Math.max(0.5, t3.fontSize * scaleY);
    const fontId = resolveTextFontId(t3.fontFamily, t3.text);
    const approxTextW = t3.text.length * sizeMm * 0.55;
    let textX = t3.x * scaleX;
    if (t3.textAnchor === "middle") textX = Math.max(0, textX - approxTextW / 2);
    else if (t3.textAnchor === "end") textX = Math.max(0, textX - approxTextW);
    const textY = t3.y * scaleY;
    out.push({
      kind: "text",
      id: allocId(),
      boundary: bounds(t3.clip),
      alpha: alpha(t3.fillOpacity),
      fontId,
      sizeMm,
      fillColorRgb: rgb,
      textX: textX - (t3.clip?.x ?? 0) * scaleX,
      textY: textY - (t3.clip?.y ?? 0) * scaleY,
      text: t3.text,
      deltaX: estimateCharAdvancesMm(t3.text, sizeMm)
    });
  }
  return out;
}

// src/ttf-cmap.ts
function findInRanges(ranges, cp) {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = lo + hi >> 1;
    const r = ranges[mid];
    if (cp < r.start) hi = mid - 1;
    else if (cp > r.end) lo = mid + 1;
    else return true;
  }
  return false;
}
function parseFormat12(view, tableOffset) {
  if (tableOffset + 16 > view.byteLength) return null;
  const numGroups = view.getUint32(tableOffset + 12, false);
  if (tableOffset + 16 + numGroups * 12 > view.byteLength) return null;
  const ranges = [];
  let pos = tableOffset + 16;
  for (let i = 0; i < numGroups; i++) {
    const startCharCode = view.getUint32(pos, false);
    const endCharCode = view.getUint32(pos + 4, false);
    const startGlyphId = view.getUint32(pos + 8, false);
    pos += 12;
    if (startGlyphId !== 0 || endCharCode > startCharCode) {
      ranges.push({ start: startCharCode, end: endCharCode });
    }
  }
  ranges.sort((a, b) => a.start - b.start);
  return { hasCodePoint: (cp) => findInRanges(ranges, cp) };
}
function parseFormat4(view, tableOffset) {
  if (tableOffset + 14 > view.byteLength) return null;
  const segCountX2 = view.getUint16(tableOffset + 6, false);
  const segCount = segCountX2 >> 1;
  const endCodeOffset = tableOffset + 14;
  const startCodeOffset = endCodeOffset + segCountX2 + 2;
  const idDeltaOffset = startCodeOffset + segCountX2;
  const idRangeOffsetBase = idDeltaOffset + segCountX2;
  if (idRangeOffsetBase + segCountX2 > view.byteLength) return null;
  const segments = [];
  for (let i = 0; i < segCount; i++) {
    const end = view.getUint16(endCodeOffset + i * 2, false);
    const start = view.getUint16(startCodeOffset + i * 2, false);
    if (start === 65535 && end === 65535) continue;
    const delta = view.getInt16(idDeltaOffset + i * 2, false);
    const rangeOffsetPos = idRangeOffsetBase + i * 2;
    const rangeOffset = view.getUint16(rangeOffsetPos, false);
    segments.push({ start, end, delta, rangeOffset, rangeOffsetPos });
  }
  return {
    hasCodePoint(cp) {
      if (cp < 0 || cp > 65535) return false;
      let lo = 0;
      let hi = segments.length - 1;
      while (lo <= hi) {
        const mid = lo + hi >> 1;
        const seg = segments[mid];
        if (cp < seg.start) hi = mid - 1;
        else if (cp > seg.end) lo = mid + 1;
        else {
          if (seg.rangeOffset === 0) {
            return (cp + seg.delta & 65535) !== 0;
          }
          const glyphAddr = seg.rangeOffsetPos + seg.rangeOffset + (cp - seg.start) * 2;
          if (glyphAddr + 2 > view.byteLength) return false;
          const glyphIndex = view.getUint16(glyphAddr, false);
          if (glyphIndex === 0) return false;
          return (glyphIndex + seg.delta & 65535) !== 0;
        }
      }
      return false;
    }
  };
}
function parseTtfCmap(bytes) {
  if (!bytes || bytes.byteLength < 12) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sfntVersion = view.getUint32(0, false);
  if (sfntVersion !== 65536 && sfntVersion !== 1330926671 && sfntVersion !== 1953658213) {
    return null;
  }
  const numTables = view.getUint16(4, false);
  if (12 + numTables * 16 > bytes.byteLength) return null;
  let cmapOffset = 0;
  for (let i = 0; i < numTables; i++) {
    const entry = 12 + i * 16;
    const tag = view.getUint32(entry, false);
    if (tag === 1668112752) {
      cmapOffset = view.getUint32(entry + 8, false);
      break;
    }
  }
  if (!cmapOffset || cmapOffset + 4 > bytes.byteLength) return null;
  const numSubtables = view.getUint16(cmapOffset + 2, false);
  if (cmapOffset + 4 + numSubtables * 8 > bytes.byteLength) return null;
  let format12Offset = 0;
  let format4Offset = 0;
  for (let i = 0; i < numSubtables; i++) {
    const rec = cmapOffset + 4 + i * 8;
    const platformId = view.getUint16(rec, false);
    const encodingId = view.getUint16(rec + 2, false);
    const subOffset = cmapOffset + view.getUint32(rec + 4, false);
    if (subOffset + 2 > bytes.byteLength) continue;
    const format = view.getUint16(subOffset, false);
    const isUnicode = platformId === 0 || platformId === 3 && (encodingId === 1 || encodingId === 10);
    if (!isUnicode) continue;
    if (format === 12 && !format12Offset) format12Offset = subOffset;
    else if (format === 4 && !format4Offset) format4Offset = subOffset;
  }
  if (format12Offset) {
    const checker = parseFormat12(view, format12Offset);
    if (checker) return checker;
  }
  if (format4Offset) {
    return parseFormat4(view, format4Offset);
  }
  return null;
}

// src/types.ts
var OfdFontValidationError = class extends Error {
  constructor(issues, message) {
    super(
      message ?? `OFD \u5BFC\u51FA\u5B57\u4F53\u6821\u9A8C\u5931\u8D25\uFF08${issues.length} \u9879\uFF09\uFF1A${issues.map((i) => `[${i.code}] ${i.message}`).join("\uFF1B")}`
    );
    __publicField(this, "code", "OFD_FONT_VALIDATION_ERROR");
    __publicField(this, "issues");
    this.name = "OfdFontValidationError";
    this.issues = issues;
  }
};

// src/image-size.ts
var PNG_SIGNATURE = [137, 80, 78, 71];
var JPEG_SOF_MARKERS = /* @__PURE__ */ new Set([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207]);
function readImagePixelSize(bytes, format) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (format === "png") {
    if (bytes.length < 24 || !PNG_SIGNATURE.every((v, i) => bytes[i] === v)) return void 0;
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216) return void 0;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 255) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 255) {
      offset += 1;
      continue;
    }
    if (marker === 216 || marker === 217 || marker >= 208 && marker <= 215 || marker === 1) {
      offset += 2;
      continue;
    }
    const segmentLength = view.getUint16(offset + 2);
    if (segmentLength < 2) return void 0;
    if (JPEG_SOF_MARKERS.has(marker)) {
      if (offset + 9 > bytes.length) return void 0;
      return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
    }
    offset += 2 + segmentLength;
  }
  return void 0;
}

// src/exporter.ts
var OFD_MIME = "application/ofd";
var CHART_OPTION_KEYS = [
  "chartOption",
  "chartDataSource",
  "chartCategoryField",
  "chartValueFields",
  "chartSeriesField",
  "chartBubble"
];
function isChartElement(type, options) {
  if (type.endsWith("Chart")) return true;
  return CHART_OPTION_KEYS.some((key) => key in options);
}
function normalizeFilename(raw, templateName) {
  const base = (raw?.trim() || templateName?.trim() || "document").replace(/[\\/:*?"<>|]/g, "_");
  return base.toLowerCase().endsWith(".ofd") ? base : `${base}.ofd`;
}
function firstTemplateFontFamily(template) {
  const items = Array.isArray(template) ? template : [template];
  for (const item of items) {
    const pages = Array.isArray(item?.pages) && item.pages.length > 0 ? item.pages : [item];
    for (const page of pages) {
      const family = page?.fonts?.find((font) => typeof font?.family === "string" && font.family.trim())?.family;
      if (family) return family.trim();
    }
  }
  return void 0;
}
function defaultFontRootCss(family) {
  if (!family) return "";
  const escaped = escapeCssString(family);
  return `.print-page, .print-sheet { font-family: "${escaped}", ${FALLBACK_FONT_STACK.join(", ")}; }`;
}
function toUint8Array(data) {
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}
function decodeBase64(b64) {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToBase64(bytes) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
  }
  let bin = "";
  const chunk = 32768;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
function resolveFontUrl(url, fontBaseUrl, baseUrl) {
  const trimmed = url.trim();
  if (/^https?:\/\/|^data:|^blob:/i.test(trimmed)) return trimmed;
  const base = (fontBaseUrl ?? baseUrl ?? "").trim();
  if (!base) return trimmed;
  try {
    return new URL(trimmed, base.endsWith("/") ? base : `${base}/`).toString();
  } catch {
    return trimmed;
  }
}
async function defaultFetchFontBytes(url) {
  if (/^data:/i.test(url)) {
    const comma = url.indexOf(",");
    if (comma < 0) return null;
    const header = url.slice(0, comma);
    const body = url.slice(comma + 1);
    return /;base64/i.test(header) ? decodeBase64(body) : new TextEncoder().encode(decodeURIComponent(body));
  }
  if (typeof fetch !== "function") return null;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} ${resp.statusText || ""}`.trim());
  return new Uint8Array(await resp.arrayBuffer());
}
function normalizeHostFontAsset(raw) {
  if (raw instanceof Uint8Array || raw instanceof ArrayBuffer) {
    return { bytes: toUint8Array(raw), format: "ttf" };
  }
  return { ...raw, bytes: toUint8Array(raw.bytes) };
}
function buildHostFontDeclarations(hostFonts) {
  if (!hostFonts) return [];
  const out = [];
  for (const [family, raw] of Object.entries(hostFonts)) {
    const trimmed = family.trim();
    if (!trimmed || !raw) continue;
    const asset = normalizeHostFontAsset(raw);
    if (asset.bytes.byteLength === 0) continue;
    out.push({
      family: trimmed,
      files: [{ url: "data:font/ttf;base64,HOST_INJECTED", weight: 400, style: "normal" }]
    });
  }
  return out;
}
var OfdResourceContext = class {
  constructor(declarations) {
    __publicField(this, "nextId", 1);
    __publicField(this, "fonts", []);
    __publicField(this, "medias", []);
    __publicField(this, "resFiles", {});
    __publicField(this, "loadedByKey", /* @__PURE__ */ new Map());
    __publicField(this, "declarations");
    __publicField(this, "warnedGlyphKeys", /* @__PURE__ */ new Set());
    __publicField(this, "mediaCache", /* @__PURE__ */ new Map());
    /** system-fallback 下缺失字体优先回落的默认族 */
    __publicField(this, "defaultFamily");
    this.declarations = declarations;
  }
  /** 指定缺失字体优先回落的系统默认族（需已注册到 loadedByKey 才生效） */
  setDefaultFamily(family) {
    this.defaultFamily = family;
  }
  allocId() {
    return this.nextId++;
  }
  get maxUnitId() {
    return this.nextId - 1;
  }
  registerLoadedFont(family, asset) {
    const key = normalizeFontQuery(family);
    const existing = this.loadedByKey.get(key);
    if (existing) return existing;
    const id = this.allocId();
    const ext = asset.format ?? "ttf";
    const fontFile = `font_${id}.${ext}`;
    this.resFiles[`Doc_0/Res/${fontFile}`] = asset.bytes;
    const def = { id, fontName: family, familyName: family, fontFile };
    this.fonts.push(def);
    const cmapChecker = asset.supportedChars ? null : parseTtfCmap(asset.bytes);
    const entry = { def, bytes: asset.bytes, supportedChars: asset.supportedChars, cmapChecker };
    this.loadedByKey.set(key, entry);
    return entry;
  }
  addImage(bytes, format) {
    const id = this.allocId();
    const ext = format === "jpeg" ? "jpg" : "png";
    const mediaFile = `img_${id}.${ext}`;
    this.resFiles[`Doc_0/Res/${mediaFile}`] = bytes;
    const size = readImagePixelSize(bytes, format);
    const def = {
      id,
      format: format === "jpeg" ? "JPG" : "PNG",
      mediaFile,
      widthPx: size?.width,
      heightPx: size?.height
    };
    this.medias.push(def);
    return def;
  }
  async decodeImageOrSvg(rawSrc, baseUrl) {
    const key = rawSrc.trim();
    if (!key) return null;
    if (this.mediaCache.has(key)) return this.mediaCache.get(key);
    let result = null;
    try {
      if (/^data:image\/svg\+xml/i.test(key)) {
        const comma = key.indexOf(",");
        if (comma >= 0) {
          const header = key.slice(0, comma);
          const body = key.slice(comma + 1);
          const svgHtml = /;base64/i.test(header) ? new TextDecoder().decode(decodeBase64(body)) : decodeURIComponent(body);
          result = { kind: "svg", svgHtml };
        }
      } else if (/^data:image\/(png|jpe?g)/i.test(key)) {
        const comma = key.indexOf(",");
        if (comma >= 0) {
          const header = key.slice(0, comma).toLowerCase();
          const bytes = decodeBase64(key.slice(comma + 1));
          const def = this.addImage(bytes, header.includes("png") ? "png" : "jpeg");
          result = { kind: "image", def };
        }
      } else if (typeof fetch === "function") {
        const url = resolveFontUrl(key, void 0, baseUrl);
        if (/^https?:\/\//i.test(url)) {
          const resp = await fetch(url);
          if (resp.ok) {
            const ct = (resp.headers.get("content-type") ?? "").toLowerCase();
            const buf = new Uint8Array(await resp.arrayBuffer());
            if (ct.includes("svg")) {
              result = { kind: "svg", svgHtml: new TextDecoder().decode(buf) };
            } else if (ct.includes("png") || buf[0] === 137 && buf[1] === 80) {
              result = { kind: "image", def: this.addImage(buf, "png") };
            } else if (ct.includes("jpeg") || ct.includes("jpg") || buf[0] === 255 && buf[1] === 216) {
              result = { kind: "image", def: this.addImage(buf, "jpeg") };
            }
          }
        }
      }
    } catch {
      result = null;
    }
    this.mediaCache.set(key, result);
    return result;
  }
  resolveFontForDraw(rawFamily, text, ctx, options, emitWarning) {
    const cleaned = (rawFamily ?? "").split(",")[0]?.replace(/^["']|["']$/g, "").trim() ?? "";
    const decl = resolveFontDeclaration(cleaned, this.declarations);
    const canonical = decl?.family ?? cleaned;
    let entry = this.loadedByKey.get(normalizeFontQuery(canonical));
    if (!entry && this.defaultFamily) {
      entry = this.loadedByKey.get(normalizeFontQuery(this.defaultFamily));
    }
    if (!entry) {
      entry = this.loadedByKey.values().next().value;
    }
    if (!entry) {
      throw new OfdFontValidationError([
        {
          code: "FONT_UNDECLARED",
          severity: "error",
          fontFamily: cleaned || void 0,
          elementId: ctx.elementId,
          pageIndex: ctx.pageIndex,
          message: `\u7ED8\u5236 OFD \u6587\u672C\u65F6\u672A\u627E\u5230\u5DF2\u58F0\u660E\u4E14\u5DF2\u5D4C\u5165\u7684\u5B57\u4F53\u300C${cleaned || "(\u672A\u6307\u5B9A)"}\u300D`
        }
      ]);
    }
    const missing = /* @__PURE__ */ new Set();
    if (options.fontGlyphChecker) {
      for (const ch of options.fontGlyphChecker(entry.def.familyName, text)) missing.add(ch);
    } else if (entry.supportedChars) {
      for (const ch of Array.from(text)) {
        if (!/\s/.test(ch) && !entry.supportedChars.has(ch)) missing.add(ch);
      }
    } else if (entry.cmapChecker) {
      for (const ch of Array.from(text)) {
        if (/\s/.test(ch)) continue;
        const cp = ch.codePointAt(0);
        if (cp !== void 0 && !entry.cmapChecker.hasCodePoint(cp)) missing.add(ch);
      }
    }
    if (missing.size > 0) {
      const list = [...missing];
      const msg = `\u5B57\u4F53\u300C${entry.def.familyName}\u300D\u7F3A\u5C11\u5B57\u5F62\uFF08${list.length} \u4E2A\u5B57\u7B26\uFF0C\u5982\uFF1A${list.slice(0, 8).join("")}\uFF09`;
      if (options.strictGlyphs) {
        throw new OfdFontValidationError([
          {
            code: "FONT_GLYPH_MISSING",
            severity: "error",
            fontFamily: entry.def.familyName,
            elementId: ctx.elementId,
            pageIndex: ctx.pageIndex,
            message: msg
          }
        ]);
      }
      const warnKey = `${entry.def.familyName}|${ctx.elementId ?? ""}|${list.join("")}`;
      if (!this.warnedGlyphKeys.has(warnKey)) {
        this.warnedGlyphKeys.add(warnKey);
        emitWarning({
          code: "MISSING_GLYPH",
          fontFamily: entry.def.familyName,
          missingChars: list,
          elementId: ctx.elementId,
          pageIndex: ctx.pageIndex,
          message: msg
        });
      }
    }
    return entry.def.id;
  }
  buildIframeFontFaceCss() {
    const rules = [];
    const blobUrls = [];
    const canBlob = typeof URL !== "undefined" && typeof URL.createObjectURL === "function" && typeof Blob !== "undefined";
    for (const entry of this.loadedByKey.values()) {
      let srcUrl;
      if (canBlob) {
        const copy = new Uint8Array(entry.bytes.byteLength);
        copy.set(entry.bytes);
        const u = URL.createObjectURL(new Blob([copy], { type: "font/ttf" }));
        blobUrls.push(u);
        srcUrl = u;
      } else {
        srcUrl = `data:font/ttf;base64,${bytesToBase64(entry.bytes)}`;
      }
      const safeFam = escapeCssString(entry.def.familyName);
      rules.push(`@font-face{font-family:"${safeFam}";src:url("${srcUrl}");font-display:block;}`);
    }
    return {
      css: rules.join("\n"),
      revoke: () => {
        for (const u of blobUrls) {
          try {
            URL.revokeObjectURL(u);
          } catch {
          }
        }
      }
    };
  }
};
function combineHostPagesHtml(pages) {
  const htmls = pages.map((p) => p.html?.trim() ?? "").filter(Boolean);
  if (htmls.length === 0) return "";
  if (htmls.length === 1) {
    const one = htmls[0];
    if (/<html\b|<!doctype\b/i.test(one)) return one;
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>${one}</body></html>`;
  }
  const firstHeadMatch = htmls[0].match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  const headInner = firstHeadMatch ? firstHeadMatch[1] : '<meta charset="UTF-8">';
  const bodies = htmls.map((h) => {
    const m = h.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
    return m ? m[1] : h;
  });
  return `<!DOCTYPE html><html><head>${headInner}</head><body>${bodies.join("\n")}</body></html>`;
}
function renderViaCoreFallback(template, data, options) {
  const templates = normalizeTemplate(template);
  const htmlParts = [];
  const pageSizesMm = [];
  const boundPages = [];
  for (const tpl of templates) {
    const bound = bindData(tpl, data, options.baseUrl, options.fontBaseUrl);
    const measured = /* @__PURE__ */ new Map();
    for (const el of bound.elements ?? []) {
      const o = el.options ?? {};
      const renderRows = Array.isArray(o._renderRows) ? o._renderRows : void 0;
      if (renderRows && renderRows.length > 0) {
        const measuredRowHeights = renderRows.map((r) => Math.max(4, Number(r.height ?? 8)));
        const repeatStart = Number(o._repeatHeaderStart ?? 0);
        const repeatCount = Number(o._repeatHeaderCount ?? 0);
        measured.set(el.id, {
          id: el.id,
          measuredHeight: measuredRowHeights.reduce((s, h) => s + h, 0),
          measuredRowHeights,
          repeatHeaderHeight: measuredRowHeights.slice(repeatStart, repeatStart + repeatCount).reduce((s, h) => s + h, 0)
        });
      } else {
        measured.set(el.id, { id: el.id, measuredHeight: Math.max(1, Number(o.height ?? 10)) });
      }
    }
    const layouts = paginate(bound, measured);
    const paper = getPaperDimensions(bound);
    const continuous = isContinuousPaper(bound);
    const pageHeightMm = continuous ? composeContinuousHeight(
      bound,
      bound.elements.reduce((m, el) => Math.max(m, Number(el.options?.top ?? 0) + Number(el.options?.height ?? 0)), 0)
    ) : paper.height;
    const html = generateHtml(bound, layouts, data, {
      codeRenderer: options.codeRenderer,
      pageHeightMm: continuous ? pageHeightMm : void 0,
      baseUrl: options.baseUrl
    });
    htmlParts.push(html);
    for (let i = 0; i < layouts.length; i++) {
      pageSizesMm.push({ widthMm: paper.width, heightMm: pageHeightMm });
    }
    boundPages.push({ bound, layouts, widthMm: paper.width, heightMm: pageHeightMm });
  }
  return {
    html: combineHostPagesHtml(htmlParts.map((html) => ({ html }))),
    pageSizesMm,
    boundPages
  };
}
function buildNodeFallbackPages(artifact, options, emitWarning) {
  const out = [];
  let globalPageIndex = 0;
  const warnedChartIds = /* @__PURE__ */ new Set();
  for (const item of artifact.boundPages) {
    const { bound, layouts, widthMm, heightMm } = item;
    const margins = bound.margins ?? { top: 0, right: 0, bottom: 0, left: 0 };
    const headerH = bound.header?.height ?? 0;
    const footerH = bound.footer?.height ?? 0;
    const elMap = /* @__PURE__ */ new Map();
    for (const el of bound.elements ?? []) elMap.set(el.id, el);
    const pushEl = (el, ox, oy, commands, pageIndex) => {
      const o = el.options ?? {};
      if (o.visible === false) return;
      const type = String(el.type ?? el.printElementType?.type ?? "");
      const xMm = ox + Number(o.left ?? 0);
      const yMm = oy + Number(o.top ?? 0);
      const wMm = Number(o.width ?? 0);
      const hMm = Number(o.height ?? 0);
      if (isChartElement(type, o)) {
        let svg;
        try {
          const markup = getElementPlugin(type)?.render?.html?.({
            type,
            ...o,
            widthMm: wMm,
            heightMm: hMm,
            fontFamily: o.fontFamily,
            key: `node-fallback:${el.id}`
          });
          svg = typeof markup === "string" ? /<svg[\s\S]*?<\/svg>/i.exec(markup)?.[0] : void 0;
        } catch {
          svg = void 0;
        }
        if (svg) {
          commands.push({
            kind: "svg",
            svgHtml: svg,
            xMm,
            yMm,
            widthMm: wMm,
            heightMm: hMm,
            fontFamily: typeof o.fontFamily === "string" ? o.fontFamily : void 0,
            opacity: 1,
            elementId: el.id
          });
          return;
        }
        if (!warnedChartIds.has(el.id)) {
          warnedChartIds.add(el.id);
          emitWarning({
            code: "CHART_UNSUPPORTED",
            elementId: el.id,
            elementType: type,
            pageIndex,
            message: t2("export-ofd.warning.chartUnsupported", { id: el.id })
          });
        }
        return;
      }
      if (type === "hline" || type === "vline" || type === "rect" || type === "oval") {
        const bw = Number(o.borderWidth ?? o.lineWidth ?? (type === "rect" || type === "oval" ? 1 : 0.75));
        const bc = parseCssColor(o.borderColor) ?? { r: 51, g: 51, b: 51, a: 1 };
        const edge = { widthPt: bw, style: String(o.borderStyle ?? "solid"), color: bc };
        const borders = type === "hline" ? { top: edge } : type === "vline" ? { left: edge } : { top: edge, right: edge, bottom: edge, left: edge };
        commands.push({
          kind: "rect",
          xMm,
          yMm,
          widthMm: type === "vline" ? 0 : wMm,
          heightMm: type === "hline" ? 0 : hMm,
          fillColor: parseCssColor(o.backgroundColor),
          borders,
          opacity: 1,
          elementId: el.id
        });
        return;
      }
      if (type === "checkboxLabel") {
        const rawLabel = String(o.formatter ?? o.testData ?? "");
        const label = o.autoWidth === true ? normalizeAutoWidthLabel(rawLabel) : rawLabel;
        const isEmpty = label.trim() === "";
        const padding = resolveContentPadding(o);
        const borderLeft = o.autoWidth === true ? elementBorderSideMm(o, "left") : 0;
        const borderRight = o.autoWidth === true ? elementBorderSideMm(o, "right") : 0;
        const borderTop = o.autoWidth === true ? elementBorderSideMm(o, "top") : 0;
        const borderBottom = o.autoWidth === true ? elementBorderSideMm(o, "bottom") : 0;
        const cx = xMm + borderLeft + padding.left;
        const cy = yMm + borderTop + padding.top;
        const cw = Math.max(0, wMm - borderLeft - borderRight - padding.left - padding.right);
        const ch = Math.max(0, hMm - borderTop - borderBottom - padding.top - padding.bottom);
        const boxEdgeMm = resolveCheckboxBoxSizeFromOptions(isEmpty ? "box" : "label", o).edgeMm;
        const layout = isEmpty ? void 0 : resolveCheckboxLabelLayout({
          width: cw,
          height: ch,
          label,
          labelGap: typeof o.labelGap === "number" ? o.labelGap : void 0,
          labelPosition: o.labelPosition === "right" ? "right" : "left",
          boxEdgeMm
        });
        const boxW = layout ? layout.boxSize : isCheckboxSizeOverridden(o) ? boxEdgeMm : cw;
        const boxH = layout ? layout.boxSize : isCheckboxSizeOverridden(o) ? boxEdgeMm : ch;
        const boxX = layout && layout.order[0] === "label" ? cx + cw - boxW : cx;
        const boxY = cy + (ch - boxH) / 2;
        const bw = Number(o.boxBorderWidth ?? 0.75);
        const bc = parseCssColor(o.boxBorderColor) ?? { r: 51, g: 51, b: 51, a: 1 };
        const hasBorder = String(o.boxBorderStyle ?? "solid") !== "none" && Number.isFinite(bw) && bw > 0;
        const edge = { widthPt: bw, style: String(o.boxBorderStyle ?? "solid"), color: bc };
        const elementFill = parseCssColor(o.backgroundColor);
        if (elementFill) {
          commands.push({
            kind: "rect",
            xMm,
            yMm,
            widthMm: wMm,
            heightMm: hMm,
            fillColor: elementFill,
            opacity: 1,
            elementId: el.id
          });
        }
        const boxFill = parseCssColor(o.boxBackgroundColor);
        if (hasBorder || boxFill) {
          commands.push({
            kind: "rect",
            xMm: boxX,
            yMm: boxY,
            widthMm: boxW,
            heightMm: boxH,
            fillColor: boxFill,
            borders: hasBorder ? { top: edge, right: edge, bottom: edge, left: edge } : void 0,
            opacity: 1,
            elementId: el.id
          });
        }
        const geometry = resolveCheckboxGeometry({
          variant: layout ? "label" : "box",
          width: cw,
          height: ch,
          // 标签模式方框恒为 core 解析出的正方形；纯方框模式仅显式改过尺寸时按边长收窄
          boxEdgeMm: layout ? layout.boxSize : isCheckboxSizeOverridden(o) ? boxEdgeMm : void 0,
          checkedPadding: typeof o.checkedPadding === "number" ? o.checkedPadding : 0.6,
          checkedLineWidth: typeof o.checkedLineWidth === "number" ? o.checkedLineWidth : 0.6
        });
        if (geometry.ok && isCheckedValue(o.checked)) {
          const spec = resolveCheckboxSvgSpec({
            checkedStyle: o.checkedStyle,
            checkedColor: o.checkedColor,
            strokeWidth: geometry.strokeWidth
          });
          const inner = spec.kind === "rect" ? `<rect x="0" y="0" width="100" height="100" fill="${spec.fill}"></rect>` : `<path d="${spec.d}" fill="none" stroke="${spec.stroke}" stroke-width="${spec.strokeWidth}" stroke-linecap="round"></path>`;
          const svg = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" width="${geometry.sizeMm}" height="${geometry.sizeMm}">${inner}</svg>`;
          commands.push({
            kind: "svg",
            svgHtml: svg,
            xMm: boxX + (boxW - geometry.sizeMm) / 2,
            yMm: boxY + (boxH - geometry.sizeMm) / 2,
            widthMm: geometry.sizeMm,
            heightMm: geometry.sizeMm,
            opacity: 1,
            elementId: el.id
          });
        }
        if (layout) {
          const weight2 = normalizeFontWeight(o.fontWeight);
          const visible = o.autoWidth === true ? truncateTextToWidthMm(label, layout.labelWidth, Number(o.fontSize ?? 12), {
            bold: weight2 >= 600,
            letterSpacingPt: typeof o.letterSpacing === "number" && Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0
          }).text : label;
          commands.push({
            kind: "textLine",
            text: visible,
            xMm: layout.order[0] === "box" ? boxX + boxW + layout.gap : cx,
            yMm: cy,
            widthMm: layout.labelWidth,
            heightMm: ch,
            fontFamily: String(o.fontFamily ?? ""),
            fontSizePt: Number(o.fontSize ?? 12),
            fontWeight: weight2,
            color: parseCssColor(o.color) ?? { r: 51, g: 51, b: 51, a: 1 },
            opacity: 1,
            elementId: el.id
          });
        }
        return;
      }
      if (type === "image") {
        const src = String(o.src ?? o.formatter ?? o.testData ?? "").trim();
        if (src) commands.push({ kind: "image", src, xMm, yMm, widthMm: wMm, heightMm: hMm, opacity: 1, elementId: el.id });
        return;
      }
      if (type === "barcode" || type === "qrcode") {
        const val = String(o.formatter ?? o.testData ?? "").trim();
        const isQr = type === "qrcode";
        let codeX = xMm;
        let codeY = yMm;
        let codeW = wMm;
        let codeH = hMm;
        if (isQr) {
          const bg = parseCssColor(o.backgroundColor);
          if (bg) {
            commands.push({
              kind: "rect",
              xMm,
              yMm,
              widthMm: wMm,
              heightMm: hMm,
              fillColor: bg,
              opacity: 1,
              elementId: el.id
            });
          }
          const pad = resolveContentPadding(o);
          codeX = xMm + pad.left;
          codeY = yMm + pad.top;
          codeW = Math.max(0, wMm - pad.left - pad.right);
          codeH = Math.max(0, hMm - pad.top - pad.bottom);
          if (o.qrShowText === true) {
            const fontSizePt2 = typeof o.fontSize === "number" ? o.fontSize : QR_TEXT_DEFAULT_FONT_SIZE_PT;
            const textH = Math.min(codeH, ptToMm(fontSizePt2) * 1.2);
            const isBottom = o.qrTextPosition === "bottom";
            const truncated = truncateTextToWidthMm(val, codeW, fontSizePt2).text;
            const textW = estimateTextWidthMm(truncated, fontSizePt2);
            commands.push({
              kind: "textLine",
              text: truncated,
              xMm: codeX + Math.max(0, (codeW - textW) / 2),
              yMm: isBottom ? codeY + codeH - textH : codeY,
              widthMm: codeW,
              heightMm: textH,
              fontFamily: String(o.fontFamily ?? ""),
              fontSizePt: fontSizePt2,
              fontWeight: 400,
              color: parseCssColor(resolveQrForegroundColor(o.qrForegroundColor) ?? QR_FOREGROUND_COLOR_DEFAULT) ?? { r: 0, g: 0, b: 0, a: 1 },
              opacity: 1,
              elementId: el.id
            });
            if (isBottom) codeH = Math.max(0, codeH - textH);
            else {
              codeY += textH;
              codeH = Math.max(0, codeH - textH);
            }
          }
        }
        if (val && options.codeRenderer) {
          try {
            const svg = options.codeRenderer.render(val, type, o);
            if (svg && svg.includes("<svg")) {
              const size = isQr ? Math.min(codeW, codeH) : 0;
              commands.push({
                kind: "svg",
                svgHtml: svg,
                xMm: isQr ? codeX + (codeW - size) / 2 : xMm,
                yMm: isQr ? codeY + (codeH - size) / 2 : yMm,
                widthMm: isQr ? size : wMm,
                heightMm: isQr ? size : hMm,
                fontFamily: typeof o.fontFamily === "string" ? o.fontFamily : void 0,
                opacity: 1,
                elementId: el.id
              });
              return;
            }
          } catch {
          }
        }
        if (val) {
          commands.push({
            kind: "textLine",
            text: val,
            xMm: isQr ? codeX : xMm,
            yMm: isQr ? codeY : yMm,
            widthMm: isQr ? codeW : wMm,
            heightMm: isQr ? codeH : hMm,
            fontFamily: String(o.fontFamily ?? ""),
            fontSizePt: Number(o.fontSize ?? 10),
            fontWeight: 400,
            color: parseCssColor(o.color) ?? { r: 51, g: 51, b: 51, a: 1 },
            opacity: 1,
            elementId: el.id
          });
        }
        return;
      }
      if (type === "table") {
        const colWidths = Array.isArray(o.tableColWidths) ? o.tableColWidths : [];
        const rows = Array.isArray(o._renderRows ?? o.tableRows) ? o._renderRows ?? o.tableRows : [];
        const defFam = String(o.tableDefaultFontFamily ?? o.fontFamily ?? "");
        const defSize = Number(o.tableDefaultFontSize ?? o.fontSize ?? 10);
        const defPad = Number(o.tableDefaultPadding ?? 1);
        let curY = yMm;
        for (const row of rows) {
          const rh = Number(row?.height ?? 8);
          let curX = xMm;
          const cells = Array.isArray(row?.cells) ? row.cells : [];
          for (let ci = 0; ci < cells.length; ci++) {
            const cw = Number(colWidths[ci] ?? 20);
            const cell = cells[ci];
            if (cell && !cell.merged) {
              const spanCols = Math.max(1, Number(cell.colspan ?? 1));
              const cellW = colWidths.slice(ci, ci + spanCols).reduce((s, v) => s + Number(v || 0), 0) || cw;
              const edge = { widthPt: 0.75, style: "solid", color: { r: 204, g: 204, b: 204, a: 1 } };
              commands.push({
                kind: "rect",
                xMm: curX,
                yMm: curY,
                widthMm: cellW,
                heightMm: rh,
                fillColor: parseCssColor(cell.backgroundColor),
                borders: { top: edge, right: edge, bottom: edge, left: edge },
                opacity: 1,
                elementId: el.id
              });
              const txt = String(cell.content ?? cell.formatter ?? "").trim();
              if (txt) {
                commands.push({
                  kind: "textLine",
                  text: txt,
                  xMm: curX + defPad,
                  yMm: curY + defPad,
                  widthMm: Math.max(0, cellW - defPad * 2),
                  heightMm: Math.max(0, rh - defPad * 2),
                  fontFamily: String(cell.fontFamily ?? defFam),
                  fontSizePt: Number(cell.fittedFontSize ?? cell.fontSize ?? defSize),
                  fontWeight: cell.fontWeight === "bold" ? 700 : 400,
                  color: parseCssColor(cell.color) ?? { r: 51, g: 51, b: 51, a: 1 },
                  opacity: 1,
                  elementId: el.id
                });
              }
            }
            curX += cw;
          }
          curY += rh;
        }
        return;
      }
      const rawText = String(o.formatter ?? o.testData ?? o.title ?? "").replace(/\{pageIndex\}/g, String(pageIndex + 1)).replace(/\{totalPages\}/g, String(layouts.length));
      const textAuto = type === "text" && o.autoWidth === true;
      const normalizedLabel = textAuto ? normalizeAutoWidthLabel(rawText) : rawText;
      const lines = (textAuto && normalizedLabel ? [normalizedLabel] : rawText.split(/\r?\n/)).filter((l) => l.trim().length > 0);
      const fontSizePt = Number(o._fitFontSize ?? o.fontSize ?? 12);
      const stepMm = ptToMm(fontSizePt) * 1.35;
      const textPadding = type === "text" || type === "longText" ? resolveContentPadding(o) : void 0;
      const bLeft = textAuto ? elementBorderSideMm(o, "left") : 0;
      const bRight = textAuto ? elementBorderSideMm(o, "right") : 0;
      const bTop = textAuto ? elementBorderSideMm(o, "top") : 0;
      const contentX = xMm + bLeft + (textPadding?.left ?? 0);
      const contentY = yMm + bTop + (textPadding?.top ?? 0);
      const contentWidth = Math.max(0, wMm - bLeft - bRight - (textPadding?.left ?? 0) - (textPadding?.right ?? 0));
      const weight = normalizeFontWeight(o.fontWeight);
      for (let li = 0; li < lines.length; li++) {
        const visible = textAuto ? truncateTextToWidthMm(lines[li], contentWidth, fontSizePt, {
          bold: weight >= 600,
          letterSpacingPt: typeof o.letterSpacing === "number" && Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0
        }).text : lines[li];
        commands.push({
          kind: "textLine",
          text: visible,
          xMm: contentX,
          yMm: contentY + li * stepMm,
          widthMm: contentWidth,
          heightMm: stepMm,
          fontFamily: String(o.fontFamily ?? ""),
          fontSizePt,
          fontWeight: weight,
          color: parseCssColor(o.color) ?? { r: 51, g: 51, b: 51, a: 1 },
          opacity: 1,
          elementId: el.id
        });
      }
    };
    for (const layout of layouts) {
      const pageIndex = globalPageIndex++;
      const commands = [];
      for (const hEl of bound.header?.elements ?? []) pushEl(hEl, margins.left, margins.top, commands, pageIndex);
      const contentTop = margins.top + headerH;
      for (const sec of layout.sections) {
        const el = elMap.get(sec.elementId);
        if (!el) continue;
        const topOffset = sec.renderTop !== void 0 ? sec.renderTop - Number(el.options?.top ?? 0) : 0;
        pushEl(el, margins.left, contentTop + topOffset, commands, pageIndex);
      }
      const footerTop = heightMm - margins.bottom - footerH;
      for (const fEl of bound.footer?.elements ?? []) pushEl(fEl, margins.left, footerTop, commands, pageIndex);
      out.push({ pageIndex, widthMm, heightMm, commands });
    }
  }
  return out;
}
async function renderProbedPageToOfdObjects(page, resCtx, options, emitWarning) {
  const objects = [];
  const borderDashPattern = (style, lineWidthMm) => {
    const lw = Math.max(0.25, lineWidthMm);
    if (style === "dashed") return [lw * 3, lw * 2];
    if (style === "dotted") return [lw, lw * 1.6];
    return void 0;
  };
  const toOfdAlpha = (opacity) => opacity < 0.999 ? Math.max(0, Math.min(255, Math.round(opacity * 255))) : void 0;
  for (const cmd of page.commands) {
    const alpha = toOfdAlpha(cmd.opacity);
    if (cmd.kind === "rect") {
      const rectPathData = buildRoundedRectAbbreviatedData(cmd.widthMm, cmd.heightMm, cmd.borderRadiusMm ?? 0);
      const rectCtm = cmd.rotationDeg ? buildCenterRotationCtm(cmd.rotationDeg, cmd.widthMm, cmd.heightMm) : void 0;
      if (cmd.fillColor && cmd.widthMm > 0 && cmd.heightMm > 0) {
        objects.push({
          kind: "path",
          id: resCtx.allocId(),
          boundary: [cmd.xMm, cmd.yMm, cmd.widthMm, cmd.heightMm],
          abbreviatedData: rectPathData,
          fill: true,
          stroke: false,
          fillColorRgb: [cmd.fillColor.r, cmd.fillColor.g, cmd.fillColor.b],
          ctm: rectCtm,
          alpha
        });
      }
      if (cmd.borders) {
        const b = cmd.borders;
        const uniformRect = cmd.widthMm > 0 && cmd.heightMm > 0 && b.top && b.right && b.bottom && b.left && b.top.style === b.right.style && b.top.style === b.bottom.style && b.top.style === b.left.style && b.top.widthPt === b.right.widthPt && b.top.widthPt === b.bottom.widthPt && b.top.widthPt === b.left.widthPt && b.top.color.r === b.right.color.r && b.top.color.g === b.right.color.g && b.top.color.b === b.right.color.b && b.top.color.r === b.bottom.color.r && b.top.color.g === b.bottom.color.g && b.top.color.b === b.bottom.color.b && b.top.color.r === b.left.color.r && b.top.color.g === b.left.color.g && b.top.color.b === b.left.color.b;
        if (uniformRect) {
          const lwMm = ptToMm(b.top.widthPt);
          objects.push({
            kind: "path",
            id: resCtx.allocId(),
            boundary: [cmd.xMm, cmd.yMm, cmd.widthMm, cmd.heightMm],
            abbreviatedData: rectPathData,
            lineWidthMm: lwMm,
            dashPatternMm: borderDashPattern(b.top.style, lwMm),
            stroke: true,
            fill: false,
            strokeColorRgb: [b.top.color.r, b.top.color.g, b.top.color.b],
            ctm: rectCtm,
            alpha
          });
        } else {
          const pushLine = (x1, y1, x2, y2, edge) => {
            const minX = Math.min(x1, x2);
            const minY = Math.min(y1, y2);
            const bw = Math.max(0.1, Math.abs(x2 - x1));
            const bh = Math.max(0.1, Math.abs(y2 - y1));
            const lwMm = ptToMm(edge.widthPt);
            objects.push({
              kind: "path",
              id: resCtx.allocId(),
              boundary: [minX, minY, bw, bh],
              abbreviatedData: `M ${fmtMm(x1 - minX)} ${fmtMm(y1 - minY)} L ${fmtMm(x2 - minX)} ${fmtMm(y2 - minY)}`,
              lineWidthMm: lwMm,
              dashPatternMm: borderDashPattern(edge.style, lwMm),
              stroke: true,
              fill: false,
              strokeColorRgb: [edge.color.r, edge.color.g, edge.color.b],
              alpha
            });
          };
          if (b.top) pushLine(cmd.xMm, cmd.yMm, cmd.xMm + cmd.widthMm, cmd.yMm, b.top);
          if (b.bottom) pushLine(cmd.xMm, cmd.yMm + cmd.heightMm, cmd.xMm + cmd.widthMm, cmd.yMm + cmd.heightMm, b.bottom);
          if (b.left) pushLine(cmd.xMm, cmd.yMm, cmd.xMm, cmd.yMm + cmd.heightMm, b.left);
          if (b.right) pushLine(cmd.xMm + cmd.widthMm, cmd.yMm, cmd.xMm + cmd.widthMm, cmd.yMm + cmd.heightMm, b.right);
        }
      }
      continue;
    }
    if (cmd.kind === "textLine") {
      const fontId = resCtx.resolveFontForDraw(
        cmd.fontFamily,
        cmd.text,
        { elementId: cmd.elementId, pageIndex: page.pageIndex },
        options,
        emitWarning
      );
      const sizeMm = ptToMm(cmd.fontSizePt);
      const bw = Math.max(cmd.widthMm, 1);
      const bh = Math.max(cmd.heightMm, sizeMm);
      const baselineMm = cmd.heightMm > 0 ? Math.min(cmd.heightMm * 0.82, sizeMm * 0.88) : sizeMm * 0.85;
      const deltaX = cmd.charAdvancesMm && cmd.charAdvancesMm.length > 0 ? cmd.charAdvancesMm : estimateCharAdvancesMm(cmd.text, sizeMm);
      objects.push({
        kind: "text",
        id: resCtx.allocId(),
        boundary: [cmd.xMm, cmd.yMm, bw, bh],
        fontId,
        sizeMm,
        weight: cmd.fontWeight >= 600 ? cmd.fontWeight : void 0,
        fillColorRgb: [cmd.color.r, cmd.color.g, cmd.color.b],
        textX: 0,
        textY: baselineMm,
        text: cmd.text,
        deltaX,
        ctm: cmd.rotationDeg ? buildCenterRotationCtm(cmd.rotationDeg, bw, bh) : void 0,
        alpha
      });
      continue;
    }
    if (cmd.kind === "svg") {
      const svgObjs = svgToOfdObjects(
        cmd.svgHtml,
        { xMm: cmd.xMm, yMm: cmd.yMm, widthMm: cmd.widthMm, heightMm: cmd.heightMm },
        () => resCtx.allocId(),
        (svgFam, text) => resCtx.resolveFontForDraw(svgFam || cmd.fontFamily, text, { elementId: cmd.elementId, pageIndex: page.pageIndex }, options, emitWarning)
      );
      objects.push(...svgObjs);
      continue;
    }
    if (cmd.kind === "image") {
      const media = await resCtx.decodeImageOrSvg(cmd.src, options.baseUrl);
      if (!media) {
        emitWarning({
          code: "IMAGE_SKIPPED",
          elementId: cmd.elementId,
          pageIndex: page.pageIndex,
          message: `\u56FE\u7247\u5143\u7D20${cmd.elementId ? `\uFF08${cmd.elementId}\uFF09` : ""}\u65E0\u6CD5\u89E3\u6790\u4E3A PNG/JPEG/SVG\uFF0C\u5DF2\u8DF3\u8FC7`
        });
        continue;
      }
      if (media.kind === "svg") {
        const svgObjs = svgToOfdObjects(
          media.svgHtml,
          { xMm: cmd.xMm, yMm: cmd.yMm, widthMm: cmd.widthMm, heightMm: cmd.heightMm },
          () => resCtx.allocId(),
          (svgFam, text) => resCtx.resolveFontForDraw(svgFam || cmd.fontFamily, text, { elementId: cmd.elementId, pageIndex: page.pageIndex }, options, emitWarning)
        );
        objects.push(...svgObjs);
      } else {
        const box = { boxWidth: cmd.widthMm, boxHeight: cmd.heightMm };
        const intrinsic = {
          imageWidth: pixelsToMm2(media.def.widthPx ?? 0),
          imageHeight: pixelsToMm2(media.def.heightPx ?? 0)
        };
        let fit = fitImageRect({
          ...box,
          ...intrinsic,
          fit: cmd.objectFit,
          objectPosition: cmd.objectPosition,
          scale: cmd.fitScale
        });
        if (fit.clip) {
          emitWarning({
            code: "IMAGE_FIT_APPROXIMATED",
            elementId: cmd.elementId,
            pageIndex: page.pageIndex,
            message: `\u56FE\u7247\u5143\u7D20${cmd.elementId ? `\uFF08${cmd.elementId}\uFF09` : ""}\u7684 object-fit \u9700\u8981\u88C1\u526A\uFF0COFD \u6682\u4E0D\u652F\u6301\uFF0C\u5DF2\u6309 contain \u8FD1\u4F3C\u8F93\u51FA`
          });
          fit = fitImageRect({ ...box, ...intrinsic, fit: "contain" });
        }
        objects.push({
          kind: "image",
          id: resCtx.allocId(),
          boundary: [cmd.xMm + fit.x, cmd.yMm + fit.y, fit.width, fit.height],
          resourceId: media.def.id,
          ctm: [fit.width, 0, 0, fit.height, 0, 0],
          alpha
        });
      }
    }
  }
  if (page.rotor) {
    const { angle, designWidthMm, designHeightMm } = page.rotor;
    for (const obj of objects) {
      const rotated = buildRotorObjectTransform(obj.boundary, angle, designWidthMm, designHeightMm);
      obj.boundary = rotated.boundary;
      obj.ctm = obj.ctm ? composeOfdCtm(rotated.ctm, obj.ctm) : rotated.ctm;
    }
  }
  return objects;
}
async function exportToOfd(input, options = {}) {
  const warnings = [];
  const emitWarning = (w) => {
    warnings.push(w);
    options.onWarning?.(w);
  };
  const template = input.template;
  const effectiveFontBaseUrl = options.fontBaseUrl ?? options.baseUrl;
  const hostFontDecls = buildHostFontDeclarations(options.fonts);
  const fontPolicy = options.fontPolicy ?? "online-only";
  const defaultFontFamily = options.defaultFontFamily ?? (fontPolicy === "system-fallback" ? firstTemplateFontFamily(template) : void 0);
  const installedSystemFonts = fontPolicy === "system-fallback" && options.systemFontProvider?.listFamilies ? await options.systemFontProvider.listFamilies() : void 0;
  const embeddableDefault = fontPolicy === "system-fallback" ? await resolveEmbeddableSystemFontFamily(options.systemFontProvider, installedSystemFonts ?? [], defaultFontFamily) : void 0;
  const effectiveDefaultFontFamily = embeddableDefault?.family ?? defaultFontFamily;
  const fontIssues = collectFontIssues(template, {
    hostFonts: hostFontDecls,
    fontBaseUrl: effectiveFontBaseUrl,
    strictWeights: options.strictWeights,
    fontPolicy,
    availableSystemFonts: installedSystemFonts,
    defaultFontFamily: effectiveDefaultFontFamily
  });
  const blocking = fontIssues.filter(isBlockingFontIssue);
  if (blocking.length > 0) {
    throw new OfdFontValidationError(blocking);
  }
  for (const issue of fontIssues) {
    if (issue.code === "FONT_WEIGHT_MISSING" || issue.code === "FONT_ALIAS_CONFLICT" || issue.code === "FONT_SYSTEM_FALLBACK") {
      emitWarning({
        code: issue.code,
        fontFamily: issue.fontFamily,
        elementId: issue.elementId,
        pageIndex: issue.pageIndex,
        message: issue.message
      });
    }
  }
  const templates = normalizeTemplate(template);
  const hasDom = typeof document !== "undefined" && Boolean(document.body);
  const hasHostHtml = Array.isArray(input.pages) && input.pages.length > 0 && input.pages.some((p) => typeof p.html === "string" && p.html.trim().length > 0);
  let html = "";
  let pageSizesMm = [];
  let fallbackArtifact;
  if (hasHostHtml) {
    html = combineHostPagesHtml(input.pages);
    const defPaper = getPaperDimensions(templates[0]);
    pageSizesMm = input.pages.map((p) => ({
      widthMm: typeof p.widthMm === "number" && p.widthMm > 0 ? p.widthMm : defPaper.width,
      heightMm: typeof p.heightMm === "number" && p.heightMm > 0 ? p.heightMm : defPaper.height
    }));
  } else if (hasDom) {
    try {
      const browserCore = await import("@worm-print-platform/core/browser");
      const rendered = await browserCore.renderHtmlPages(
        template,
        input.printData ?? {},
        options.baseUrl,
        options.codeRenderer ?? browserCore.browserCodeRenderer,
        { fontBaseUrl: options.fontBaseUrl, fontPolicy, installedFontFamilies: installedSystemFonts }
      );
      html = rendered.html;
      pageSizesMm = Array.from({ length: rendered.pageCount }, (_, idx) => {
        const paper = rendered.pagePaperMm?.[idx] ?? rendered.paperMm;
        return { widthMm: paper.width, heightMm: paper.height };
      });
    } catch {
      fallbackArtifact = renderViaCoreFallback(template, input.printData ?? {}, options);
      html = fallbackArtifact.html;
      pageSizesMm = fallbackArtifact.pageSizesMm;
    }
  } else {
    fallbackArtifact = renderViaCoreFallback(template, input.printData ?? {}, options);
    html = fallbackArtifact.html;
    pageSizesMm = fallbackArtifact.pageSizesMm;
  }
  const tplFonts = templates.length > 1 ? mergeFontDeclarations(templates) : templates[0]?.fonts ?? [];
  const mergedDecls = mergeHostAndTemplateFonts(tplFonts, hostFontDecls);
  const resCtx = new OfdResourceContext(mergedDecls);
  const hostMap = /* @__PURE__ */ new Map();
  for (const [k, v] of Object.entries(options.fonts ?? {})) {
    const key = normalizeFontQuery(k);
    if (key && v) hostMap.set(key, normalizeHostFontAsset(v));
  }
  const loadFailures = [];
  const systemFallback = fontPolicy === "system-fallback";
  const provider = systemFallback ? options.systemFontProvider : void 0;
  const installedFamilies = provider?.listFamilies ? await provider.listFamilies() : [];
  const defaultFamily = systemFallback ? pickDefaultSystemFontFamily(installedFamilies, effectiveDefaultFontFamily) : void 0;
  resCtx.setDefaultFamily(defaultFamily);
  const effectiveDecls = [...mergedDecls];
  if (defaultFamily && !effectiveDecls.some((d) => normalizeFontQuery(d.family) === normalizeFontQuery(defaultFamily))) {
    effectiveDecls.push({ family: defaultFamily });
  }
  for (const decl of effectiveDecls) {
    const normKey = normalizeFontQuery(decl.family);
    const hostAsset = hostMap.get(normKey);
    if (hostAsset) {
      resCtx.registerLoadedFont(decl.family, hostAsset);
      continue;
    }
    const file = selectNearestFontFile(decl, 400, "normal", effectiveFontBaseUrl);
    if (!file?.url?.trim()) {
      if (provider) {
        const match = await provider.load({ family: decl.family, weight: 400, style: "normal" });
        if (match) {
          if (match.fsType !== void 0 && !isSfntEmbeddingAllowed(match.fsType)) {
            loadFailures.push({
              code: "FONT_EMBED_FORBIDDEN",
              severity: "error",
              fontFamily: decl.family,
              message: t2("export-ofd.warning.fontEmbedForbidden", {
                family: match.family,
                fsType: match.fsType
              })
            });
            continue;
          }
          const format = match.source && /\.otf$/i.test(match.source) ? "otf" : "ttf";
          resCtx.registerLoadedFont(decl.family, { bytes: match.bytes, format });
          if (normalizeFontQuery(match.family) !== normKey) {
            resCtx.registerLoadedFont(match.family, { bytes: match.bytes, format });
          }
          emitWarning({
            code: "FONT_SYSTEM_FALLBACK",
            fontFamily: decl.family,
            message: t2("export-ofd.warning.fontSystemFallback", {
              family: decl.family,
              match: match.family
            })
          });
        }
      }
      continue;
    }
    const resolvedUrl = resolveFontUrl(file.url, options.fontBaseUrl, options.baseUrl);
    try {
      const raw = options.fontLoader ? await options.fontLoader(resolvedUrl, decl.family) : await defaultFetchFontBytes(resolvedUrl);
      if (!raw) throw new Error("\u8FD4\u56DE\u7A7A\u5B57\u8282");
      const bytes = toUint8Array(raw);
      if (bytes.byteLength === 0) throw new Error("\u8FD4\u56DE\u7A7A\u5B57\u8282");
      const format = /\.otf(\?|$)/i.test(resolvedUrl) ? "otf" : "ttf";
      resCtx.registerLoadedFont(decl.family, { bytes, format });
    } catch (err) {
      loadFailures.push({
        code: "FONT_LOAD_FAILED",
        severity: "error",
        fontFamily: decl.family,
        message: `\u5728\u7EBF\u5B57\u4F53\u300C${decl.family}\u300D\u52A0\u8F7D\u5931\u8D25\uFF08${resolvedUrl}\uFF09\uFF1A${err instanceof Error ? err.message : String(err)}`
      });
    }
  }
  if (loadFailures.length > 0) {
    throw new OfdFontValidationError(loadFailures);
  }
  const useBitmap = options.renderMode === "bitmap" || options.fallbackToBitmap === true;
  const ofdPages = [];
  if (useBitmap) {
    for (let i = 0; i < pageSizesMm.length; i++) {
      const { widthMm, heightMm } = pageSizesMm[i];
      const pageId = resCtx.allocId();
      const layerId = resCtx.allocId();
      const objects = [];
      const payload = await options.renderPageToBitmap?.(
        input.pages?.[i] ?? { html, widthMm, heightMm },
        { pageIndex: i, widthMm, heightMm }
      );
      if (payload && payload.bytes.byteLength > 0) {
        const mediaDef = resCtx.addImage(payload.bytes, payload.format);
        objects.push({
          kind: "image",
          id: resCtx.allocId(),
          boundary: [0, 0, widthMm, heightMm],
          resourceId: mediaDef.id,
          ctm: [widthMm, 0, 0, heightMm, 0, 0]
        });
        emitWarning({
          code: "BITMAP_FALLBACK_USED",
          pageIndex: i,
          message: `\u7B2C ${i + 1} \u9875\u5DF2\u4F7F\u7528\u6574\u9875\u4F4D\u56FE\u56DE\u9000\u6A21\u5F0F`
        });
      } else {
        emitWarning({
          code: "BITMAP_RENDER_MISSING",
          pageIndex: i,
          message: `\u7B2C ${i + 1} \u9875\u5F00\u542F\u4E86\u4F4D\u56FE\u56DE\u9000\u4F46\u672A\u63D0\u4F9B renderPageToBitmap \u56DE\u8C03\u6216\u8FD4\u56DE\u7A7A\u56FE`
        });
      }
      ofdPages.push({ id: pageId, index: i, widthMm, heightMm, layerId, objects });
    }
  } else {
    let probedPages = [];
    if (hasDom) {
      const { css: iframeFontCss, revoke } = resCtx.buildIframeFontFaceCss();
      const measureFontCss = [iframeFontCss, defaultFontRootCss(effectiveDefaultFontFamily)].filter(Boolean).join("\n");
      const maxW = pageSizesMm.length > 0 ? Math.max(...pageSizesMm.map((p) => p.widthMm)) : 210;
      let cleanupIframe;
      try {
        const mounted = await mountHiddenIframe(html, maxW, measureFontCss);
        cleanupIframe = mounted.cleanup;
        probedPages = probeDocument(mounted.doc, { pagePaperMm: pageSizesMm, emitWarning });
      } finally {
        cleanupIframe?.();
        revoke();
      }
    } else {
      const artifact = fallbackArtifact ?? renderViaCoreFallback(template, input.printData ?? {}, options);
      probedPages = buildNodeFallbackPages(artifact, options, emitWarning);
    }
    for (const p of probedPages) {
      const pageId = resCtx.allocId();
      const layerId = resCtx.allocId();
      const objects = await renderProbedPageToOfdObjects(p, resCtx, options, emitWarning);
      ofdPages.push({
        id: pageId,
        index: p.pageIndex,
        widthMm: p.widthMm,
        heightMm: p.heightMm,
        layerId,
        objects
      });
    }
  }
  const includeSig = options.includeSignaturesManifest !== false;
  const defWidthMm = ofdPages[0]?.widthMm ?? 210;
  const defHeightMm = ofdPages[0]?.heightMm ?? 297;
  const nowDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const docId = `worm-${Date.now().toString(16)}`;
  const zipFiles = {
    "OFD.xml": strToU8(buildOfdRootXml({
      docId,
      title: options.title ?? templates[0]?.name,
      author: options.author,
      creator: options.creator ?? "worm-print-platform",
      creationDate: nowDate,
      hasSignatures: includeSig
    })),
    "Doc_0/Document.xml": strToU8(buildDocumentXml(resCtx.maxUnitId, defWidthMm, defHeightMm, ofdPages)),
    "Doc_0/PublicRes.xml": strToU8(buildPublicResXml(resCtx.fonts)),
    "Doc_0/DocumentRes.xml": strToU8(buildDocumentResXml(resCtx.medias))
  };
  if (includeSig) {
    zipFiles["Doc_0/Signs/Signatures.xml"] = strToU8(buildSignaturesXml());
  }
  for (const [path, bytes] of Object.entries(resCtx.resFiles)) {
    zipFiles[path] = bytes;
  }
  for (const p of ofdPages) {
    zipFiles[`Doc_0/Pages/Page_${p.index}/Content.xml`] = strToU8(buildPageContentXml(p));
  }
  const zipped = zipSync(zipFiles, { level: 6 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  return {
    filename: normalizeFilename(options.filename, templates[0]?.name),
    blob: new Blob([copy], { type: OFD_MIME }),
    pageCount: ofdPages.length,
    pageSizesMm: ofdPages.map((p) => ({ widthMm: p.widthMm, heightMm: p.heightMm })),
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
    "export-ofd.warning.bitmapMissing": "\u7B2C {pageIndex} \u9875\u542F\u7528\u4E86\u6574\u9875\u4F4D\u56FE\u6A21\u5F0F\uFF0C\u4F46\u672A\u63D0\u4F9B\u6709\u6548\u4F4D\u56FE\u6E32\u67D3\u7ED3\u679C\uFF0C\u5DF2\u56DE\u9000\u77E2\u91CF\u8F93\u51FA",
    "export-ofd.warning.chartUnsupported": "\u56FE\u8868\u5143\u7D20\uFF08{id}\uFF09\u6682\u4E0D\u652F\u6301\u5BFC\u51FA\uFF0C\u5DF2\u4FDD\u7559\u53EF\u8FD8\u539F\u7684\u90E8\u5206\u5185\u5BB9",
    "export-ofd.warning.fontSystemFallback": "\u5B57\u4F53\u300C{family}\u300D\u672A\u63D0\u4F9B\u5728\u7EBF\u6587\u4EF6\uFF0C\u5DF2\u4F7F\u7528\u672C\u673A\u7CFB\u7EDF\u5B57\u4F53\u300C{match}\u300D",
    "export-ofd.warning.fontEmbedForbidden": "\u7CFB\u7EDF\u5B57\u4F53\u300C{family}\u300D\u7684\u5D4C\u5165\u8BB8\u53EF\u7981\u6B62\u5D4C\u5165 OFD\uFF08fsType={fsType}\uFF09\uFF0C\u8BF7\u6539\u7528\u53EF\u5D4C\u5165\u7684\u5728\u7EBF\u5B57\u4F53",
    "export-ofd.warning.deltaXFallback": "\u5143\u7D20\u300C{id}\u300D\u7684\u5B57\u7B26\u6B65\u8FDB\u91CF\u6D4B\u51FA\u73B0\u975E\u6B63\u503C\uFF0C\u5DF2\u56DE\u9000\u4E3A\u6B63\u6B65\u8FDB\uFF0C\u8BF7\u68C0\u67E5\u8BE5\u6587\u672C\u7684\u884C\u8DDD\u4E0E\u6362\u884C\u8BBE\u7F6E"
  }
};

// src/i18n/en-US.json
var en_US_default = {
  "export-ofd": {
    "export-ofd.name": "OFD Document Export Plugin",
    "export-ofd.description": "Generate GB/T 33190 OFD documents with vector text/paths, optional bitmap fallback, and missing glyph warnings",
    "export-ofd.warning.missingGlyph": 'Font "{family}" is missing glyphs ({chars}); glyphs were not silently substituted',
    "export-ofd.warning.bitmapFallback": "Page {pageIndex} exported in whole-page bitmap mode",
    "export-ofd.warning.bitmapMissing": "Page {pageIndex} requested bitmap mode without bitmap output; fell back to vector mode",
    "export-ofd.warning.chartUnsupported": "Chart element ({id}) is not supported for export yet; any recoverable content was kept",
    "export-ofd.warning.fontSystemFallback": 'Font "{family}" has no online file; using local system font "{match}"',
    "export-ofd.warning.fontEmbedForbidden": 'System font "{family}" cannot be embedded in OFD due to its fsType permission ({fsType}); use an embeddable online font',
    "export-ofd.warning.deltaXFallback": 'Element "{id}" had a non-positive measured character advance; a positive fallback was used. Check its line height and wrapping settings'
  }
};

// src/index.ts
var PLUGIN_ID = "export-ofd";
var PLUGIN_VERSION = "0.2.0";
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
  OfdFontValidationError,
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
  extractTextLineBoxes,
  fmtMm,
  parseCssColor,
  parseCssColorToRgb,
  parseSvgVector,
  probeDocument,
  resolveFontUrl,
  svgToOfdObjects,
  toCharAdvancesMm
};
