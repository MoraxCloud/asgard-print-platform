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
import { PDFDocument } from "pdf-lib";
import {
  bindData,
  collectFontIssues,
  escapeCssString as escapeCssString2,
  FALLBACK_FONT_STACK,
  generateHtml,
  getElementPlugin,
  getPaperDimensions,
  isBlockingFontIssue,
  mergeFontDeclarations,
  mergeHostAndTemplateFonts,
  normalizeTemplate,
  paginate,
  resolveContentPadding,
  truncateTextToWidthMm,
  estimateTextWidthMm,
  QR_FOREGROUND_COLOR_DEFAULT,
  QR_TEXT_DEFAULT_FONT_SIZE_PT,
  resolveQrForegroundColor,
  resolveEmbeddableSystemFontFamily
} from "@worm-print-platform/core";
import { t as t3 } from "@worm-print-platform/core/i18n";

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
var MM_TO_PT = mmToPoints(1);
var mmToPt = mmToPoints;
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
  if (c === "white") return { r: 1, g: 1, b: 1, a: 1 };
  const rgbaMatch = c.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/
  );
  if (rgbaMatch) {
    const r = Math.min(255, Math.max(0, Number(rgbaMatch[1]))) / 255;
    const g = Math.min(255, Math.max(0, Number(rgbaMatch[2]))) / 255;
    const b = Math.min(255, Math.max(0, Number(rgbaMatch[3]))) / 255;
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
        r: parseInt(hex[0] + hex[0], 16) / 255,
        g: parseInt(hex[1] + hex[1], 16) / 255,
        b: parseInt(hex[2] + hex[2], 16) / 255,
        a: 1
      };
    }
    if (/^[0-9a-f]{6}$/.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16) / 255,
        g: parseInt(hex.slice(2, 4), 16) / 255,
        b: parseInt(hex.slice(4, 6), 16) / 255,
        a: 1
      };
    }
    if (/^[0-9a-f]{8}$/.test(hex)) {
      const a = parseInt(hex.slice(6, 8), 16) / 255;
      if (a <= 1e-3) return void 0;
      return {
        r: parseInt(hex.slice(0, 2), 16) / 255,
        g: parseInt(hex.slice(2, 4), 16) / 255,
        b: parseInt(hex.slice(4, 6), 16) / 255,
        a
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
  if (lower === "normal") return 400;
  const n = Number(lower);
  return Number.isFinite(n) && n > 0 ? n : 400;
}
function parseRotationDeg(transform, rotateProp) {
  if (rotateProp && rotateProp !== "none") {
    const m = rotateProp.trim().match(/^(-?[\d.]+)deg$/i);
    if (m) {
      const deg = Number(m[1]);
      if (Number.isFinite(deg) && Math.abs(deg) > 0.01) return deg;
    }
  }
  if (!transform || transform === "none") return void 0;
  const rot = transform.match(/rotate\(\s*(-?[\d.]+)deg\s*\)/i);
  if (rot) {
    const deg = Number(rot[1]);
    if (Number.isFinite(deg) && Math.abs(deg) > 0.01) return deg;
  }
  const mat = transform.match(/matrix\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/i);
  if (mat) {
    const a = Number(mat[1]);
    const b = Number(mat[2]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      const deg = Math.atan2(b, a) * 180 / Math.PI;
      if (Math.abs(deg) > 0.01) return deg;
    }
  }
  return void 0;
}
function rotorAngleOf(el, cs) {
  for (const angle of [90, 180, 270]) {
    if (el.classList?.contains(`print-page-rotor-${angle}`)) return angle;
  }
  const deg = parseRotationDeg(cs.transform, cs.rotate);
  if (deg === void 0) return void 0;
  const normalized = (Math.round(deg / 90) * 90 % 360 + 360) % 360;
  return normalized === 90 || normalized === 180 || normalized === 270 ? normalized : void 0;
}
function firstBacktrackingChar(raw, charRectAt, start, end, tolLeft) {
  let prevIdx = start;
  for (let i = start + 1; i < end; i++) {
    const prev = charRectAt(prevIdx);
    const cur = charRectAt(i);
    if (cur.height > 0 && prev.height > 0 && cur.left < prev.left - tolLeft) return i;
    prevIdx = i;
  }
  return void 0;
}
function extractTextLineBoxes(textNode, doc, parentRect) {
  const raw = textNode.nodeValue ?? "";
  if (!raw.trim()) return [];
  const canRange = typeof doc.createRange === "function";
  if (canRange) {
    try {
      const fullRange = doc.createRange();
      fullRange.selectNodeContents(textNode);
      const fullRect = fullRange.getBoundingClientRect();
      if (fullRect && fullRect.width > 0 && fullRect.height > 0) {
        const lines = [];
        const len = raw.length;
        const charRectAt = (idx) => {
          const r = doc.createRange();
          r.setStart(textNode, idx);
          r.setEnd(textNode, Math.min(len, idx + 1));
          return r.getBoundingClientRect();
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
          let end = pos + 1;
          const nextNl = raw.indexOf("\n", pos);
          const segmentLimit = nextNl >= 0 ? nextNl : len;
          if (segmentLimit - pos > 64) {
            let lo = pos + 1;
            let hi = segmentLimit;
            while (lo < hi) {
              const mid = lo + hi + 1 >> 1;
              const cr = charRectAt(mid - 1);
              if (cr.height === 0 || Math.abs(cr.top - lineTop) <= tol) {
                lo = mid;
              } else {
                hi = mid - 1;
              }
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
              lines.push({
                text: lineText,
                leftPx: box.left,
                topPx: box.top,
                widthPx: box.width,
                heightPx: box.height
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
function getElementRectPx(el, pageOrigin) {
  const r = el.getBoundingClientRect();
  if (r && (r.width > 0 || r.height > 0)) {
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  const hEl = el;
  const st = hEl.style;
  const leftMm = parseCssMm(st?.left) ?? 0;
  const topMm = parseCssMm(st?.top) ?? 0;
  const widthMm = parseCssMm(st?.width) ?? 0;
  const heightMm = parseCssMm(st?.height) ?? 0;
  return {
    left: pageOrigin.left + mmToPx(leftMm),
    top: pageOrigin.top + mmToPx(topMm),
    width: mmToPx(widthMm),
    height: mmToPx(heightMm)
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
function probeDocument(doc, options) {
  const win = doc.defaultView;
  const getStyle = (el) => {
    if (win && typeof win.getComputedStyle === "function") {
      return win.getComputedStyle(el);
    }
    return el.style;
  };
  const sheets = Array.from(doc.querySelectorAll(".print-sheet"));
  const roots = sheets.length > 0 ? sheets : Array.from(doc.querySelectorAll(".print-page"));
  const pages = [];
  const warnedStyleKeys = /* @__PURE__ */ new Set();
  const warnedChartIds = /* @__PURE__ */ new Set();
  const warnChart = (pageIndex, elementId) => {
    const key = elementId ?? `page:${pageIndex}`;
    if (warnedChartIds.has(key)) return;
    warnedChartIds.add(key);
    options?.emitWarning?.({
      code: "CHART_UNSUPPORTED",
      pageIndex,
      elementId,
      message: t("export-pdf.warning.chartUnsupported", { id: elementId ?? "-" })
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
    const walk = (node, inheritedElementId, inheritedOpacity) => {
      if (node.nodeType === 1) {
        const el = node;
        const tag = el.tagName.toLowerCase();
        if (tag === "script" || tag === "style" || tag === "meta" || tag === "link") return;
        const cs = getStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") return;
        const localOpacity = cs.opacity === "" || cs.opacity === void 0 ? 1 : Number(cs.opacity);
        const opacity = Number.isFinite(localOpacity) ? inheritedOpacity * localOpacity : inheritedOpacity;
        if (opacity <= 1e-3) return;
        const elementId = el.getAttribute("data-element-id") || inheritedElementId;
        if (el.classList?.contains("echarts-canvas-element")) warnChart(pageIndex, elementId);
        const isPageRoot = el === root;
        if (!isPageRoot) {
          if (cs.boxShadow && cs.boxShadow !== "none") warnStyle(pageIndex, elementId, "box-shadow");
          if (cs.filter && cs.filter !== "none") warnStyle(pageIndex, elementId, "filter");
          const backdrop = cs.backdropFilter;
          if (backdrop && backdrop !== "none") warnStyle(pageIndex, elementId, "backdrop-filter");
          if (cs.backgroundImage && /gradient\(/i.test(cs.backgroundImage)) {
            warnStyle(pageIndex, elementId, "gradient");
          }
        }
        const rect = getElementRectPx(el, pageOrigin);
        const xMm = pxToMm(rect.left - pageOrigin.left);
        const yMm = pxToMm(rect.top - pageOrigin.top);
        const wMm = pxToMm(rect.width);
        const hMm = pxToMm(rect.height);
        const rotationDeg = parseRotationDeg(
          cs.transform,
          cs.rotate
        );
        if (tag === "svg") {
          if (wMm > 0 && hMm > 0) {
            commands.push({
              kind: "svg",
              svgHtml: el.outerHTML,
              xMm,
              yMm,
              widthMm: wMm,
              heightMm: hMm,
              fontFamily: cs.fontFamily || void 0,
              opacity,
              rotationDeg,
              elementId
            });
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
            commands.push({
              kind: "image",
              src,
              xMm: layout.x,
              yMm: layout.y,
              widthMm: layout.width,
              heightMm: layout.height,
              objectFit: cs.objectFit || "contain",
              objectPosition,
              fitScale,
              fontFamily: cs.fontFamily || void 0,
              opacity,
              rotationDeg,
              elementId
            });
          }
          return;
        }
        if (!isPageRoot && (wMm > 0 || hMm > 0)) {
          const fillColor = parseCssColor(cs.backgroundColor);
          const borders = extractBorders(cs);
          const radiusPx = parseCssPx(cs.borderTopLeftRadius);
          if (fillColor || borders) {
            commands.push({
              kind: "rect",
              xMm,
              yMm,
              widthMm: wMm,
              heightMm: hMm,
              fillColor,
              borders,
              borderRadiusMm: radiusPx > 0 ? pxToMm(radiusPx) : void 0,
              opacity,
              rotationDeg,
              elementId
            });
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
            const fontStyle = cs.fontStyle === "italic" || cs.fontStyle === "oblique" ? "italic" : "normal";
            const color = parseCssColor(cs.color) ?? { r: 0.2, g: 0.2, b: 0.2, a: 1 };
            const letterSpacingPx = parseCssPx(cs.letterSpacing);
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
                fontStyle,
                color,
                letterSpacingPt: letterSpacingPx !== 0 ? pxToPt(letterSpacingPx) : void 0,
                textDecoration: cs.textDecorationLine || cs.textDecoration || void 0,
                textAlign: cs.textAlign || void 0,
                opacity,
                rotationDeg,
                elementId
              });
            }
          } else {
            walk(child, elementId, opacity);
          }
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
      walk(root, void 0, 1);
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
  const injectedStyle = fontFaceCss ? `<style data-worm-pdf-fonts="1">${fontFaceCss}</style>` : "";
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
      await Promise.race([
        doc.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 5e3))
      ]);
    }
  } catch {
  }
  const imgs = Array.from(doc.querySelectorAll("img"));
  if (imgs.length > 0) {
    await Promise.all(
      imgs.map(
        (img) => new Promise((resolve) => {
          if (img.complete) return resolve();
          const done = () => resolve();
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
          setTimeout(done, 3e3);
        })
      )
    );
  }
  return {
    doc,
    cleanup: () => {
      iframe.remove();
    }
  };
}

// src/draw-pdf.ts
import {
  StandardFonts,
  clip as clip2,
  concatTransformationMatrix,
  degrees,
  endPath as endPath2,
  popGraphicsState as popGraphicsState2,
  pushGraphicsState as pushGraphicsState2,
  rectangle as rectangle2,
  rgb as rgb2
} from "pdf-lib";
import { fitImageRect } from "@worm-print-platform/core";

// src/svg-vector.ts
import { parseSvgVector } from "@worm-print-platform/core";
import { clip, rectangle, endPath, pushGraphicsState, popGraphicsState, rgb } from "pdf-lib";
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
function drawSvgVectorOnPdfPage(page, svg, boxXPt, boxTopFromBottomPt, boxWidthPt, boxHeightPt, options) {
  const parsed = parseSvgVector(svg);
  if (!parsed || parsed.rects.length === 0 && parsed.paths.length === 0 && parsed.texts.length === 0) {
    return false;
  }
  const scaleX = boxWidthPt / parsed.viewBoxWidth;
  const scaleY = boxHeightPt / parsed.viewBoxHeight;
  const clipped = (area, draw) => {
    if (!area) return draw();
    page.pushOperators(pushGraphicsState(), rectangle(
      boxXPt + area.x * scaleX,
      boxTopFromBottomPt - (area.y + area.height) * scaleY,
      area.width * scaleX,
      area.height * scaleY
    ), clip(), endPath());
    try {
      draw();
    } finally {
      page.pushOperators(popGraphicsState());
    }
  };
  for (const rect of parsed.rects) {
    const color = parseHexRgb(rect.fill ?? "#000000");
    const stroke = parseHexRgb(rect.stroke);
    if (!color && !stroke) continue;
    const x = boxXPt + rect.x * scaleX;
    const w = rect.width * scaleX;
    const h = rect.height * scaleY;
    const y = boxTopFromBottomPt - (rect.y + rect.height) * scaleY;
    clipped(rect.clip, () => page.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      color: color ? rgb(color.r, color.g, color.b) : void 0,
      opacity: rect.fillOpacity,
      borderColor: stroke ? rgb(stroke.r, stroke.g, stroke.b) : void 0,
      borderWidth: stroke ? (rect.strokeWidth ?? 1) * Math.min(scaleX, scaleY) : 0,
      borderOpacity: rect.strokeOpacity
    }));
  }
  for (const p of parsed.paths) {
    const fillColor = parseHexRgb(p.fill === void 0 ? "#000000" : p.fill);
    const strokeColor = parseHexRgb(p.stroke);
    if (!fillColor && !strokeColor) continue;
    const uniformScale = Math.min(scaleX, scaleY);
    clipped(p.clip, () => page.drawSvgPath(p.d, {
      x: boxXPt + (p.translateX ?? 0) * uniformScale,
      y: boxTopFromBottomPt - (p.translateY ?? 0) * uniformScale,
      scale: uniformScale * (p.scale ?? 1),
      color: fillColor ? rgb(fillColor.r, fillColor.g, fillColor.b) : void 0,
      borderColor: strokeColor ? rgb(strokeColor.r, strokeColor.g, strokeColor.b) : void 0,
      // pdf-lib 已对整条路径应用 scale，线宽保留 SVG 用户坐标。
      borderWidth: strokeColor ? p.strokeWidth ?? 1 : 0,
      opacity: fillColor ? p.fillOpacity : 0,
      borderOpacity: p.strokeOpacity
    }));
  }
  for (const t4 of parsed.texts) {
    const color = parseHexRgb(t4.fill ?? "#000000");
    if (!color) continue;
    const font = options?.resolveTextFont?.(t4.fontFamily, t4.text);
    if (!font) continue;
    const fontSizePt = Math.max(1, t4.fontSize * scaleY);
    let xPt = boxXPt + t4.x * scaleX;
    if (t4.textAnchor === "middle" || t4.textAnchor === "end") {
      try {
        const tw = font.widthOfTextAtSize(t4.text, fontSizePt);
        xPt -= t4.textAnchor === "middle" ? tw / 2 : tw;
      } catch {
      }
    }
    const yBaselinePt = boxTopFromBottomPt - t4.y * scaleY;
    clipped(t4.clip, () => page.drawText(t4.text, {
      x: xPt,
      y: yBaselinePt,
      size: fontSizePt,
      font,
      opacity: t4.fillOpacity,
      color: rgb(color.r, color.g, color.b)
    }));
  }
  return true;
}

// src/draw-pdf.ts
var A4_WIDTH_MM = 210;
var A4_HEIGHT_MM = 297;
var CSS_GENERIC_FAMILIES = /* @__PURE__ */ new Set([
  "monospace",
  "sans-serif",
  "serif",
  "cursive",
  "fantasy",
  "system-ui"
]);
var WINANSI_ASCII_RE = /^[\x20-\x7E]*$/;
function toPdfRgb(c) {
  return rgb2(c.r, c.g, c.b);
}
function maybeYield(lastYield, budgetMs) {
  const now = Date.now();
  if (now - lastYield.t < budgetMs) return;
  lastYield.t = now;
  return new Promise((resolve) => setTimeout(resolve, 0));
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
function resolveMediaUrl(src, baseUrl) {
  const trimmed = src.trim();
  if (/^https?:\/\/|^data:|^blob:/i.test(trimmed)) return trimmed;
  if (!baseUrl?.trim()) return trimmed;
  try {
    return new URL(trimmed, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
  } catch {
    return trimmed;
  }
}
async function decodeImageOrSvg(pdfDoc, rawSrc, baseUrl, cache) {
  const key = rawSrc.trim();
  if (!key) return null;
  if (cache.has(key)) return cache.get(key);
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
        const image = header.includes("png") ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
        result = { kind: "pdf-image", image };
      }
    } else if (typeof fetch === "function") {
      const url = resolveMediaUrl(key, baseUrl);
      if (/^https?:\/\//i.test(url)) {
        const resp = await fetch(url);
        if (resp.ok) {
          const ct = (resp.headers.get("content-type") ?? "").toLowerCase();
          const buf = new Uint8Array(await resp.arrayBuffer());
          if (ct.includes("svg")) {
            result = { kind: "svg", svgHtml: new TextDecoder().decode(buf) };
          } else if (ct.includes("png") || buf[0] === 137 && buf[1] === 80) {
            result = { kind: "pdf-image", image: await pdfDoc.embedPng(buf) };
          } else if (ct.includes("jpeg") || ct.includes("jpg") || buf[0] === 255 && buf[1] === 216) {
            result = { kind: "pdf-image", image: await pdfDoc.embedJpg(buf) };
          }
        }
      }
    }
  } catch {
    result = null;
  }
  cache.set(key, result);
  return result;
}
function drawCropMarks(pdfPage, xPt, yBottomPt, wPt, hPt) {
  const len = mmToPt(3);
  const gap = mmToPt(1);
  const color = rgb2(0.35, 0.35, 0.35);
  const thickness = 0.5;
  const x2 = xPt + wPt;
  const yTop = yBottomPt + hPt;
  const segs = [
    // 左上
    [xPt - gap - len, yTop, xPt - gap, yTop],
    [xPt, yTop + gap, xPt, yTop + gap + len],
    // 右上
    [x2 + gap, yTop, x2 + gap + len, yTop],
    [x2, yTop + gap, x2, yTop + gap + len],
    // 左下
    [xPt - gap - len, yBottomPt, xPt - gap, yBottomPt],
    [xPt, yBottomPt - gap - len, xPt, yBottomPt - gap],
    // 右下
    [x2 + gap, yBottomPt, x2 + gap + len, yBottomPt],
    [x2, yBottomPt - gap - len, x2, yBottomPt - gap]
  ];
  for (const [x1, y1, tx, ty] of segs) {
    pdfPage.drawLine({
      start: { x: x1, y: y1 },
      end: { x: tx, y: ty },
      thickness,
      color
    });
  }
}
function rotorCtm(rotor, originXPt, originTopPt, scale) {
  const wPt = mmToPt(rotor.designWidthMm) * scale;
  const hPt = mmToPt(rotor.designHeightMm) * scale;
  if (rotor.angle === 90) {
    return [0, -1, 1, 0, originXPt + hPt - originTopPt, originTopPt + originXPt];
  }
  if (rotor.angle === 180) {
    return [-1, 0, 0, -1, 2 * originXPt + wPt, 2 * originTopPt - hPt];
  }
  return [0, 1, -1, 0, originXPt + originTopPt, originTopPt - originXPt - wPt];
}
async function drawCommandsOntoRect(pdfDoc, pdfPage, commands, pageIndex, originXPt, originTopPt, scale, rotor, fontRegistry, mediaCache, courierCache, opts, lastYield) {
  const toX = (xMm) => originXPt + mmToPt(xMm) * scale;
  const toYTop = (yMm) => originTopPt - mmToPt(yMm) * scale;
  const ensureCourier = async () => {
    if (!courierCache.font) {
      courierCache.font = await pdfDoc.embedFont(StandardFonts.Courier);
    }
    return courierCache.font;
  };
  const makeSvgTextFontResolver = async (svgHtml, elementFamily, elementId) => {
    if (!/<text\b/i.test(svgHtml)) return void 0;
    const courier = await ensureCourier();
    return (svgFontFamily, text) => {
      const candidates = [svgFontFamily, elementFamily].map((f) => f?.split(",")[0]?.replace(/^["']|["']$/g, "").trim()).filter((f) => Boolean(f) && !CSS_GENERIC_FAMILIES.has(f.toLowerCase()));
      for (const fam of candidates) {
        try {
          const entry = fontRegistry.resolveForDraw(fam, 400, "normal");
          fontRegistry.checkGlyphCoverage(entry, text, { elementId, pageIndex });
          return entry.pdfFont;
        } catch {
        }
      }
      if (WINANSI_ASCII_RE.test(text)) {
        return courier;
      }
      const firstEntry = fontRegistry.getEntries()[0];
      if (firstEntry) {
        fontRegistry.checkGlyphCoverage(firstEntry, text, { elementId, pageIndex });
        return firstEntry.pdfFont;
      }
      return courier;
    };
  };
  const ctm = rotor ? rotorCtm(rotor, originXPt, originTopPt, scale) : void 0;
  if (ctm) pdfPage.pushOperators(pushGraphicsState2(), concatTransformationMatrix(...ctm));
  for (const cmd of commands) {
    const p = maybeYield(lastYield, opts.chunkBudgetMs);
    if (p) await p;
    if (cmd.kind === "rect") {
      const x = toX(cmd.xMm);
      const w = mmToPt(cmd.widthMm) * scale;
      const h = mmToPt(cmd.heightMm) * scale;
      const yBottom = toYTop(cmd.yMm) - h;
      if (cmd.fillColor && w > 0 && h > 0) {
        pdfPage.drawRectangle({
          x,
          y: yBottom,
          width: w,
          height: h,
          color: toPdfRgb(cmd.fillColor),
          opacity: cmd.fillColor.a * cmd.opacity
        });
      }
      if (cmd.borders) {
        const yTop = yBottom + h;
        const drawEdge = (side, x1, y1, x2, y2) => {
          const edge = cmd.borders?.[side];
          if (!edge || edge.widthPt <= 0) return;
          const dashArray = edge.style === "dashed" ? [4 * scale, 3 * scale] : edge.style === "dotted" ? [1.5 * scale, 2 * scale] : void 0;
          pdfPage.drawLine({
            start: { x: x1, y: y1 },
            end: { x: x2, y: y2 },
            thickness: edge.widthPt * scale,
            color: toPdfRgb(edge.color),
            opacity: edge.color.a * cmd.opacity,
            dashArray
          });
        };
        drawEdge("top", x, yTop, x + w, yTop);
        drawEdge("bottom", x, yBottom, x + w, yBottom);
        drawEdge("left", x, yBottom, x, yTop);
        drawEdge("right", x + w, yBottom, x + w, yTop);
      }
      continue;
    }
    if (cmd.kind === "textLine") {
      if (!cmd.text) continue;
      const entry = fontRegistry.resolveForDraw(cmd.fontFamily, cmd.fontWeight, cmd.fontStyle);
      fontRegistry.checkGlyphCoverage(entry, cmd.text, {
        elementId: cmd.elementId,
        pageIndex
      });
      const fontSize = Math.max(1, cmd.fontSizePt * scale);
      const x = toX(cmd.xMm);
      const boxH = mmToPt(cmd.heightMm) * scale;
      const baselineOffset = boxH > 0 ? Math.min(boxH * 0.82, fontSize * 0.88) : fontSize * 0.85;
      const yBaseline = toYTop(cmd.yMm) - baselineOffset;
      pdfPage.drawText(cmd.text, {
        x,
        y: yBaseline,
        size: fontSize,
        font: entry.pdfFont,
        color: toPdfRgb(cmd.color),
        opacity: cmd.color.a * cmd.opacity,
        rotate: cmd.rotationDeg ? degrees(-cmd.rotationDeg) : void 0
      });
      if (cmd.textDecoration && /underline|line-through/i.test(cmd.textDecoration)) {
        let textW = mmToPt(cmd.widthMm) * scale;
        if (textW <= 0) {
          try {
            textW = entry.pdfFont.widthOfTextAtSize(cmd.text, fontSize);
          } catch {
            textW = fontSize * cmd.text.length * 0.5;
          }
        }
        if (cmd.textDecoration.includes("underline")) {
          pdfPage.drawLine({
            start: { x, y: yBaseline - fontSize * 0.12 },
            end: { x: x + textW, y: yBaseline - fontSize * 0.12 },
            thickness: Math.max(0.5, fontSize * 0.06),
            color: toPdfRgb(cmd.color),
            opacity: cmd.color.a * cmd.opacity
          });
        }
        if (cmd.textDecoration.includes("line-through")) {
          pdfPage.drawLine({
            start: { x, y: yBaseline + fontSize * 0.3 },
            end: { x: x + textW, y: yBaseline + fontSize * 0.3 },
            thickness: Math.max(0.5, fontSize * 0.06),
            color: toPdfRgb(cmd.color),
            opacity: cmd.color.a * cmd.opacity
          });
        }
      }
      continue;
    }
    if (cmd.kind === "svg") {
      const w = mmToPt(cmd.widthMm) * scale;
      const h = mmToPt(cmd.heightMm) * scale;
      const x = toX(cmd.xMm);
      const yTop = toYTop(cmd.yMm);
      const resolveTextFont = await makeSvgTextFontResolver(cmd.svgHtml, cmd.fontFamily, cmd.elementId);
      drawSvgVectorOnPdfPage(pdfPage, cmd.svgHtml, x, yTop, w, h, resolveTextFont ? { resolveTextFont } : void 0);
      continue;
    }
    if (cmd.kind === "image") {
      const media = await decodeImageOrSvg(pdfDoc, cmd.src, opts.baseUrl, mediaCache);
      if (!media) {
        opts.emitWarning({
          code: "IMAGE_UNSUPPORTED",
          elementId: cmd.elementId,
          pageIndex,
          message: `\u56FE\u7247\u5143\u7D20${cmd.elementId ? `\uFF08${cmd.elementId}\uFF09` : ""}\u65E0\u6CD5\u89E3\u6790\u4E3A PNG/JPEG/SVG\uFF0C\u5DF2\u8DF3\u8FC7`
        });
        continue;
      }
      const w = mmToPt(cmd.widthMm) * scale;
      const h = mmToPt(cmd.heightMm) * scale;
      const x = toX(cmd.xMm);
      const yTop = toYTop(cmd.yMm);
      if (media.kind === "svg") {
        const resolveTextFont = await makeSvgTextFontResolver(media.svgHtml, cmd.fontFamily, cmd.elementId);
        drawSvgVectorOnPdfPage(pdfPage, media.svgHtml, x, yTop, w, h, resolveTextFont ? { resolveTextFont } : void 0);
      } else {
        const fit = fitImageRect({
          boxWidth: w,
          boxHeight: h,
          imageWidth: pxToPt(media.image.width),
          imageHeight: pxToPt(media.image.height),
          fit: cmd.objectFit,
          objectPosition: cmd.objectPosition,
          scale: cmd.fitScale
        });
        if (fit.clip) {
          pdfPage.pushOperators(
            pushGraphicsState2(),
            rectangle2(x, yTop - h, w, h),
            clip2(),
            endPath2()
          );
        }
        pdfPage.drawImage(media.image, {
          x: x + fit.x,
          y: yTop - fit.y - fit.height,
          width: fit.width,
          height: fit.height,
          opacity: cmd.opacity
        });
        if (fit.clip) pdfPage.pushOperators(popGraphicsState2());
      }
    }
  }
  if (ctm) pdfPage.pushOperators(popGraphicsState2());
}
async function drawProbedPages(pdfDoc, pages, fontRegistry, opts) {
  const mediaCache = /* @__PURE__ */ new Map();
  const courierCache = {};
  const lastYield = { t: Date.now() };
  const outPageSizesMm = [];
  if (pages.length === 0) return outPageSizesMm;
  if (opts.layoutMode === "crop") {
    for (const page of pages) {
      const wPt = mmToPt(page.widthMm);
      const hPt = mmToPt(page.heightMm);
      const pdfPage = pdfDoc.addPage([wPt, hPt]);
      outPageSizesMm.push({ widthMm: page.widthMm, heightMm: page.heightMm });
      await drawCommandsOntoRect(
        pdfDoc,
        pdfPage,
        page.commands,
        page.pageIndex,
        0,
        hPt,
        1,
        page.rotor,
        fontRegistry,
        mediaCache,
        courierCache,
        opts,
        lastYield
      );
    }
    return outPageSizesMm;
  }
  const firstW = pages[0].widthMm;
  const firstH = pages[0].heightMm;
  const hasMixed = pages.some(
    (p) => Math.abs(p.widthMm - firstW) > 0.5 || Math.abs(p.heightMm - firstH) > 0.5
  );
  if (hasMixed) {
    opts.emitWarning({
      code: "MIXED_PAGE_SIZES_TILED",
      message: "a4-tile \u62FC\u7248\u9047\u5230\u4E0D\u540C\u5C3A\u5BF8\u9875\u9762\uFF0C\u5C06\u6309\u5404\u9875\u6700\u5927\u5C3A\u5BF8\u7EDF\u4E00\u6392\u5E03"
    });
  }
  const maxCellW = Math.max(...pages.map((p) => p.widthMm));
  const maxCellH = Math.max(...pages.map((p) => p.heightMm));
  const marginMm = 10;
  const usableW = A4_WIDTH_MM - marginMm * 2;
  const usableH = A4_HEIGHT_MM - marginMm * 2;
  const gapMm = Math.max(0, opts.tileGapMm);
  let scale = 1;
  if (maxCellW > usableW || maxCellH > usableH) {
    scale = Math.min(usableW / maxCellW, usableH / maxCellH);
    opts.emitWarning({
      code: "PAGE_EXCEEDS_A4",
      message: `\u5355\u9875\u5C3A\u5BF8\uFF08${maxCellW.toFixed(1)}\xD7${maxCellH.toFixed(1)}mm\uFF09\u8D85\u51FA A4 \u53EF\u7528\u533A\uFF0C\u5DF2\u6309 ${(scale * 100).toFixed(1)}% \u7B49\u6BD4\u7F29\u653E`
    });
  }
  const cellW = maxCellW * scale;
  const cellH = maxCellH * scale;
  const cols = Math.max(1, Math.floor((usableW + gapMm) / (cellW + gapMm)));
  const rows = Math.max(1, Math.floor((usableH + gapMm) / (cellH + gapMm)));
  const perSheet = cols * rows;
  const a4WPt = mmToPt(A4_WIDTH_MM);
  const a4HPt = mmToPt(A4_HEIGHT_MM);
  for (let start = 0; start < pages.length; start += perSheet) {
    const slice = pages.slice(start, start + perSheet);
    const pdfPage = pdfDoc.addPage([a4WPt, a4HPt]);
    outPageSizesMm.push({ widthMm: A4_WIDTH_MM, heightMm: A4_HEIGHT_MM });
    for (let idx = 0; idx < slice.length; idx++) {
      const page = slice[idx];
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const tileXMm = marginMm + col * (cellW + gapMm);
      const tileYMm = marginMm + row * (cellH + gapMm);
      const originXPt = mmToPt(tileXMm);
      const originTopPt = a4HPt - mmToPt(tileYMm);
      const tileWPt = mmToPt(page.widthMm * scale);
      const tileHPt = mmToPt(page.heightMm * scale);
      await drawCommandsOntoRect(
        pdfDoc,
        pdfPage,
        page.commands,
        page.pageIndex,
        originXPt,
        originTopPt,
        scale,
        page.rotor,
        fontRegistry,
        mediaCache,
        courierCache,
        opts,
        lastYield
      );
      if (opts.showCropMarks) {
        drawCropMarks(pdfPage, originXPt, originTopPt - tileHPt, tileWPt, tileHPt);
      }
    }
  }
  return outPageSizesMm;
}

// src/fontkit-adapter.ts
import { create as createFontkitFont } from "fontkit";
function createSubsetStream(bytes) {
  const handlers = {
    data: [],
    end: [],
    error: []
  };
  const stream = {
    on(eventType, callback) {
      const list = handlers[eventType];
      if (list) list.push(callback);
      return stream;
    }
  };
  queueMicrotask(() => {
    for (const handler of handlers.data) handler(bytes);
    for (const handler of handlers.end) handler(bytes);
  });
  return stream;
}
function createPdfLibFontkit() {
  return {
    create(buffer, postscriptName) {
      const font = createFontkitFont(buffer, postscriptName);
      const subsetFactory = font.createSubset.bind(font);
      font.createSubset = () => {
        const subset = subsetFactory();
        if (typeof subset.encodeStream !== "function") {
          subset.encodeStream = () => createSubsetStream(subset.encode());
        }
        return subset;
      };
      return font;
    }
  };
}

// src/fonts.ts
import {
  escapeCssString,
  isSfntEmbeddingAllowed,
  normalizeFontQuery,
  parseFontStack,
  pickDefaultSystemFontFamily,
  resolveFontDeclaration,
  selectNearestFontFile
} from "@worm-print-platform/core";
import { t as t2 } from "@worm-print-platform/core/i18n";

// src/types.ts
var PdfFontValidationError = class extends Error {
  constructor(issues, message) {
    super(
      message ?? `PDF \u5BFC\u51FA\u5B57\u4F53\u6821\u9A8C\u5931\u8D25\uFF08${issues.length} \u9879\uFF09\uFF1A${issues.map((i) => `[${i.code}] ${i.message}`).join("\uFF1B")}`
    );
    __publicField(this, "code", "PDF_FONT_VALIDATION_ERROR");
    __publicField(this, "issues");
    this.name = "PdfFontValidationError";
    this.issues = issues;
  }
};

// src/fonts.ts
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
function toUint8Array(data) {
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}
async function defaultFetchFontBytes(url) {
  if (/^data:/i.test(url)) {
    const commaIdx = url.indexOf(",");
    if (commaIdx < 0) return null;
    const header = url.slice(0, commaIdx);
    const body = url.slice(commaIdx + 1);
    if (/;base64/i.test(header)) {
      if (typeof Buffer !== "undefined") {
        return new Uint8Array(Buffer.from(body, "base64"));
      }
      const bin = atob(body);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new TextEncoder().encode(decodeURIComponent(body));
  }
  if (typeof fetch !== "function") return null;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} ${resp.statusText || ""}`.trim());
  }
  return new Uint8Array(await resp.arrayBuffer());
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
function buildHostFontDeclarations(hostBytes) {
  if (!hostBytes) return [];
  const out = [];
  for (const [family, data] of Object.entries(hostBytes)) {
    const trimmed = family.trim();
    if (!trimmed || !data) continue;
    const bytes = toUint8Array(data);
    if (bytes.byteLength === 0) continue;
    out.push({
      family: trimmed,
      files: [{ url: "data:font/ttf;base64,HOST_INJECTED", weight: 400, style: "normal" }]
    });
  }
  return out;
}
var PdfFontRegistry = class _PdfFontRegistry {
  constructor(declarations, entries, strictGlyphs, emitWarning, defaultFamily) {
    __publicField(this, "declarations");
    __publicField(this, "entries", []);
    __publicField(this, "strictGlyphs");
    __publicField(this, "warnedGlyphKeys", /* @__PURE__ */ new Set());
    __publicField(this, "emitWarning");
    /** system-fallback 下用于空 fontFamily 的默认族 */
    __publicField(this, "defaultFamily");
    this.declarations = declarations;
    this.entries = entries;
    this.strictGlyphs = strictGlyphs;
    this.emitWarning = emitWarning;
    this.defaultFamily = defaultFamily;
  }
  static async load(pdfDoc, declarations, requestedFamilies, options, emitWarning) {
    pdfDoc.registerFontkit(createPdfLibFontkit());
    const hostMap = /* @__PURE__ */ new Map();
    for (const [k, v] of Object.entries(options.fonts ?? {})) {
      const key = normalizeFontQuery(k);
      if (key && v) hostMap.set(key, toUint8Array(v));
    }
    const effectiveBase = options.fontBaseUrl ?? options.baseUrl;
    const entries = [];
    const loadedKeys = /* @__PURE__ */ new Set();
    const failedIssues = [];
    const systemFallback = options.fontPolicy === "system-fallback";
    const provider = systemFallback ? options.systemFontProvider : void 0;
    const installedFamilies = provider?.listFamilies ? await provider.listFamilies() : [];
    const defaultFamily = systemFallback ? pickDefaultSystemFontFamily(installedFamilies, options.defaultFontFamily) : void 0;
    const targets = [];
    const seenTargetKeys = /* @__PURE__ */ new Set();
    const addTarget = (decl, weight, style) => {
      const file = selectNearestFontFile(decl, weight, style, effectiveBase);
      const actualWeight = Number.isFinite(file?.weight) ? Number(file.weight) : weight;
      const actualStyle = file?.style === "italic" ? "italic" : style;
      const key = `${normalizeFontQuery(decl.family)}|${actualWeight}|${actualStyle}`;
      if (seenTargetKeys.has(key)) return;
      seenTargetKeys.add(key);
      targets.push({ decl, file, weight: actualWeight, style: actualStyle });
    };
    for (const req of requestedFamilies) {
      const decl = resolveFontDeclaration(req.family, declarations);
      if (!decl) continue;
      addTarget(decl, req.weight ?? 400, req.style ?? "normal");
    }
    if (targets.length === 0) {
      for (const decl of declarations) {
        addTarget(decl, 400, "normal");
      }
    }
    if (defaultFamily) {
      const defaultKey = normalizeFontQuery(defaultFamily);
      const covered = targets.some((t4) => normalizeFontQuery(t4.decl.family) === defaultKey);
      if (!covered) {
        const decl = declarations.find((d) => normalizeFontQuery(d.family) === defaultKey);
        addTarget(decl ?? { family: defaultFamily }, 400, "normal");
      }
    }
    for (const target of targets) {
      const canonical = target.decl.family;
      const normKey = normalizeFontQuery(canonical);
      const dedupKey = `${normKey}|${target.weight}|${target.style}`;
      if (loadedKeys.has(dedupKey)) continue;
      loadedKeys.add(dedupKey);
      let bytes = hostMap.get(normKey) ?? null;
      let resolvedUrl;
      if (!bytes) {
        const rawUrl = target.file?.url?.trim();
        if (!rawUrl) {
          if (provider) {
            const match = await provider.load({ family: canonical, weight: target.weight, style: target.style });
            if (match) {
              if (match.fsType !== void 0 && !isSfntEmbeddingAllowed(match.fsType)) {
                failedIssues.push({
                  code: "FONT_EMBED_FORBIDDEN",
                  severity: "error",
                  fontFamily: canonical,
                  message: t2("export-pdf.warning.fontEmbedForbidden", {
                    family: match.family,
                    fsType: match.fsType
                  })
                });
                continue;
              }
              bytes = match.bytes;
              resolvedUrl = `system:${match.source ?? match.family}`;
              emitWarning({
                code: "FONT_SYSTEM_FALLBACK",
                fontFamily: canonical,
                message: t2("export-pdf.warning.fontSystemFallback", {
                  family: canonical,
                  match: match.family
                })
              });
            }
          }
          if (!bytes) {
            if (defaultFamily && normKey !== normalizeFontQuery(defaultFamily)) {
              emitWarning({
                code: "FONT_SYSTEM_FALLBACK",
                fontFamily: defaultFamily,
                message: t2("export-pdf.warning.fontFallbackDefault", {
                  family: canonical,
                  fallback: defaultFamily
                })
              });
              continue;
            }
            failedIssues.push({
              code: "FONT_NO_ONLINE_URL",
              severity: "error",
              fontFamily: canonical,
              message: provider ? t2("export-pdf.warning.fontNoOnlineWithProvider", { family: canonical }) : t2("export-pdf.warning.fontNoOnlineWithoutProvider", { family: canonical })
            });
            continue;
          }
        } else {
          resolvedUrl = resolveFontUrl(rawUrl, options.fontBaseUrl, options.baseUrl);
          try {
            const loaded = options.fontLoader ? await options.fontLoader(resolvedUrl, canonical) : await defaultFetchFontBytes(resolvedUrl);
            if (loaded) bytes = toUint8Array(loaded);
          } catch (err) {
            failedIssues.push({
              code: "FONT_LOAD_FAILED",
              severity: "error",
              fontFamily: canonical,
              message: `\u5728\u7EBF\u5B57\u4F53\u300C${canonical}\u300D\u52A0\u8F7D\u5931\u8D25\uFF08${resolvedUrl}\uFF09\uFF1A${err instanceof Error ? err.message : String(err)}`
            });
            continue;
          }
        }
      }
      if (!bytes || bytes.byteLength === 0) {
        failedIssues.push({
          code: "FONT_LOAD_FAILED",
          severity: "error",
          fontFamily: canonical,
          message: `\u5728\u7EBF\u5B57\u4F53\u300C${canonical}\u300D\u8FD4\u56DE\u7A7A\u5B57\u8282\uFF08${resolvedUrl ?? "host-bytes"}\uFF09`
        });
        continue;
      }
      try {
        const pdfFont = await pdfDoc.embedFont(bytes, { subset: true });
        entries.push({
          family: canonical,
          weight: target.weight,
          style: target.style,
          url: resolvedUrl,
          bytes,
          pdfFont
        });
      } catch (err) {
        failedIssues.push({
          code: "FONT_LOAD_FAILED",
          severity: "error",
          fontFamily: canonical,
          message: `\u5B57\u4F53\u300C${canonical}\u300D\u5D4C\u5165 PDF \u5931\u8D25\uFF08\u53EF\u80FD\u4E3A CFF-OTF \u6216\u635F\u574F\u6587\u4EF6\uFF09\uFF1A${err instanceof Error ? err.message : String(err)}`
        });
      }
    }
    if (failedIssues.length > 0) {
      throw new PdfFontValidationError(failedIssues);
    }
    return new _PdfFontRegistry(declarations, entries, options.strictGlyphs === true, emitWarning, defaultFamily);
  }
  /** 按 family（含 aliases）、weight、style 解析已嵌入字体；绝不借用其他家族字体 */
  resolveForDraw(family, weight = 400, style = "normal") {
    const parts = parseFontStack(family);
    const cleaned = parts[0] ?? "";
    let sameFamily = [];
    for (const name of parts) {
      const decl = resolveFontDeclaration(name, this.declarations);
      const canonical = normalizeFontQuery(decl?.family ?? name);
      sameFamily = this.entries.filter((e) => normalizeFontQuery(e.family) === canonical);
      if (sameFamily.length > 0) break;
    }
    if (sameFamily.length === 0 && this.defaultFamily) {
      const defaultKey = normalizeFontQuery(this.defaultFamily);
      sameFamily = this.entries.filter((e) => normalizeFontQuery(e.family) === defaultKey);
    }
    if (sameFamily.length === 0) {
      throw new PdfFontValidationError([
        {
          code: "FONT_UNDECLARED",
          severity: "error",
          fontFamily: cleaned || void 0,
          message: `\u7ED8\u5236\u6587\u672C\u65F6\u672A\u627E\u5230\u5DF2\u58F0\u660E\u4E14\u5DF2\u52A0\u8F7D\u7684\u5B57\u4F53\u300C${cleaned || "(\u672A\u6307\u5B9A)"}\u300D`
        }
      ]);
    }
    let best = sameFamily[0];
    let bestScore = Infinity;
    for (const entry of sameFamily) {
      const stylePenalty = entry.style === style ? 0 : 1e3;
      const weightDiff = Math.abs(entry.weight - weight);
      const score = stylePenalty + weightDiff;
      if (score < bestScore) {
        bestScore = score;
        best = entry;
      }
    }
    return best;
  }
  /** 检查文本中的字符是否均在已嵌入字体字形表中；缺字时告警或（strictGlyphs）阻断 */
  checkGlyphCoverage(entry, text, ctx) {
    if (!text) return;
    const missing = /* @__PURE__ */ new Set();
    const embedder = entry.pdfFont.embedder;
    for (const ch of text) {
      const cp = ch.codePointAt(0);
      if (cp === void 0 || cp <= 32) continue;
      if (typeof embedder?.font?.hasGlyphForCodePoint === "function") {
        if (!embedder.font.hasGlyphForCodePoint(cp)) missing.add(ch);
        continue;
      }
      try {
        entry.pdfFont.encodeText(ch);
      } catch {
        missing.add(ch);
      }
    }
    if (missing.size === 0) return;
    const sample = Array.from(missing).slice(0, 8).join("");
    const msg = `\u5B57\u4F53\u300C${entry.family}\u300D\u7F3A\u5C11\u5B57\u5F62\uFF08${missing.size} \u4E2A\u5B57\u7B26\uFF0C\u5982\uFF1A${sample}\uFF09`;
    if (this.strictGlyphs) {
      throw new PdfFontValidationError([
        {
          code: "FONT_GLYPH_MISSING",
          severity: "error",
          fontFamily: entry.family,
          elementId: ctx?.elementId,
          pageIndex: ctx?.pageIndex,
          message: msg
        }
      ]);
    }
    const dedup = `${entry.family}|${ctx?.elementId ?? ""}`;
    if (this.warnedGlyphKeys.has(dedup)) return;
    this.warnedGlyphKeys.add(dedup);
    this.emitWarning({
      code: "FONT_GLYPH_MISSING",
      fontFamily: entry.family,
      elementId: ctx?.elementId,
      pageIndex: ctx?.pageIndex,
      message: msg
    });
  }
  /** 将已嵌入的同一份字体字节组装成 iframe @font-face CSS（测量与落盘同源） */
  buildIframeFontFaceCss() {
    const rules = [];
    const blobUrls = [];
    const canBlob = typeof URL !== "undefined" && typeof URL.createObjectURL === "function" && typeof Blob !== "undefined";
    for (const entry of this.entries) {
      let srcUrl;
      if (canBlob) {
        const copy = new Uint8Array(entry.bytes.byteLength);
        copy.set(entry.bytes);
        const url = URL.createObjectURL(new Blob([copy], { type: "font/ttf" }));
        blobUrls.push(url);
        srcUrl = url;
      } else {
        srcUrl = `data:font/ttf;base64,${bytesToBase64(entry.bytes)}`;
      }
      const safeFamily = escapeCssString(entry.family);
      rules.push(
        `@font-face{font-family:"${safeFamily}";src:url("${srcUrl}");font-weight:${entry.weight};font-style:${entry.style};font-display:block;}`
      );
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
  getEntries() {
    return this.entries;
  }
};

// src/exporter.ts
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
  const base = (raw?.trim() || templateName?.trim() || "print-document").replace(/[\\/:*?"<>|]/g, "_");
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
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
  const escaped = escapeCssString2(family);
  return `.print-page, .print-sheet { font-family: "${escaped}", ${FALLBACK_FONT_STACK.join(", ")}; }`;
}
function parseWeightNum(raw) {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const l = raw.trim().toLowerCase();
    if (l === "bold" || l === "bolder") return 700;
    const n = Number(l);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 400;
}
function collectRequestedFonts(pages) {
  const out = [];
  const push = (family, weight, style) => {
    if (typeof family !== "string" || !family.trim()) return;
    const s = style === "italic" || style === "oblique" ? "italic" : "normal";
    out.push({ family: family.trim(), weight: parseWeightNum(weight), style: s });
  };
  const scanElements = (els) => {
    for (const el of els ?? []) {
      const o = el.options ?? {};
      if (o.visible === false) continue;
      const type = String(el.type ?? el.printElementType?.type ?? "");
      if (type === "table") {
        const defFam = o.tableDefaultFontFamily ?? o.fontFamily;
        push(defFam, o.fontWeight, o.fontStyle);
        for (const row of o.tableRows ?? []) {
          for (const cell of row?.cells ?? []) {
            if (!cell || cell.merged) continue;
            push(cell.fontFamily ?? defFam, cell.fontWeight ?? o.fontWeight, cell.fontStyle ?? o.fontStyle);
          }
        }
      } else {
        push(o.fontFamily, o.fontWeight, o.fontStyle);
      }
    }
  };
  for (const page of pages) {
    scanElements(page.header?.elements);
    scanElements(page.elements);
    scanElements(page.footer?.elements);
  }
  return out;
}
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
      const opts = el.options ?? {};
      const renderRows = Array.isArray(opts._renderRows) ? opts._renderRows : void 0;
      if (renderRows && renderRows.length > 0) {
        const measuredRowHeights = renderRows.map((r) => Math.max(4, Number(r.height ?? 8)));
        const repeatStart = Number(opts._repeatHeaderStart ?? 0);
        const repeatCount = Number(opts._repeatHeaderCount ?? 0);
        measured.set(el.id, {
          id: el.id,
          measuredHeight: measuredRowHeights.reduce((s, h) => s + h, 0),
          measuredRowHeights,
          repeatHeaderHeight: measuredRowHeights.slice(repeatStart, repeatStart + repeatCount).reduce((s, h) => s + h, 0)
        });
      } else {
        measured.set(el.id, { id: el.id, measuredHeight: Math.max(1, Number(opts.height ?? 10)) });
      }
    }
    const layouts = paginate(bound, measured);
    const paper = getPaperDimensions(bound);
    const html = generateHtml(bound, layouts, data, {
      codeRenderer: options.codeRenderer,
      baseUrl: options.baseUrl
    });
    htmlParts.push(html);
    for (let i = 0; i < layouts.length; i++) {
      pageSizesMm.push({ widthMm: paper.width, heightMm: paper.height });
    }
    boundPages.push({ bound, layouts, widthMm: paper.width, heightMm: paper.height });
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
    const pushElementCommands = (el, offsetXMm, offsetYMm, commands, pageIndex) => {
      const o = el.options ?? {};
      if (o.visible === false) return;
      const type = String(el.type ?? el.printElementType?.type ?? "");
      const xMm = offsetXMm + Number(o.left ?? 0);
      const yMm = offsetYMm + Number(o.top ?? 0);
      const wMm = Number(o.width ?? 0);
      const hMm = Number(o.height ?? 0);
      const opacity = typeof o.opacity === "number" ? o.opacity : 1;
      const rotationDeg = typeof o.rotation === "number" ? o.rotation : void 0;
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
            opacity,
            rotationDeg,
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
            message: t3("export-pdf.warning.chartUnsupported", { id: el.id })
          });
        }
        return;
      }
      if (type === "hline" || type === "vline" || type === "rect" || type === "oval") {
        const bw = Number(o.borderWidth ?? (type === "rect" || type === "oval" ? 1 : 0.75));
        const bs = String(o.borderStyle ?? "solid");
        const bc = parseCssColor(o.borderColor) ?? { r: 0.2, g: 0.2, b: 0.2, a: 1 };
        const edge = { widthPt: bw, style: bs, color: bc };
        const borders = type === "hline" ? { top: edge } : type === "vline" ? { left: edge } : { top: edge, right: edge, bottom: edge, left: edge };
        commands.push({
          kind: "rect",
          xMm,
          yMm,
          widthMm: type === "vline" ? 0 : wMm,
          heightMm: type === "hline" ? 0 : hMm,
          fillColor: parseCssColor(o.backgroundColor),
          borders,
          opacity,
          rotationDeg,
          elementId: el.id
        });
        return;
      }
      if (type === "image") {
        const src = String(o.src ?? o.formatter ?? o.testData ?? "").trim();
        if (src) {
          commands.push({
            kind: "image",
            src,
            xMm,
            yMm,
            widthMm: wMm,
            heightMm: hMm,
            objectFit: "contain",
            opacity,
            rotationDeg,
            elementId: el.id
          });
        }
        return;
      }
      if (type === "barcode" || type === "qrcode") {
        const value = String(o.formatter ?? o.testData ?? "").trim();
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
              opacity,
              rotationDeg,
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
            const truncated = truncateTextToWidthMm(value, codeW, fontSizePt2).text;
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
              fontStyle: "normal",
              color: parseCssColor(resolveQrForegroundColor(o.qrForegroundColor) ?? QR_FOREGROUND_COLOR_DEFAULT) ?? { r: 0, g: 0, b: 0, a: 1 },
              opacity,
              rotationDeg,
              elementId: el.id
            });
            if (isBottom) codeH = Math.max(0, codeH - textH);
            else {
              codeY += textH;
              codeH = Math.max(0, codeH - textH);
            }
          }
        }
        if (value && options.codeRenderer) {
          try {
            const svg = options.codeRenderer.render(value, type, o);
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
                opacity,
                rotationDeg,
                elementId: el.id
              });
              return;
            }
          } catch (err) {
            emitWarning({
              code: "CODE_RENDER_FAILED",
              elementId: el.id,
              elementType: type,
              pageIndex,
              error: err instanceof Error ? err.message : String(err),
              message: `\u7801\u503C\u5143\u7D20\uFF08${el.id}\uFF09\u6E32\u67D3\u5931\u8D25\uFF1A${err instanceof Error ? err.message : String(err)}`
            });
          }
        }
        if (value) {
          commands.push({
            kind: "textLine",
            text: value,
            xMm: isQr ? codeX : xMm,
            yMm: isQr ? codeY : yMm,
            widthMm: isQr ? codeW : wMm,
            heightMm: isQr ? codeH : hMm,
            fontFamily: String(o.fontFamily ?? ""),
            fontSizePt: Number(o.fontSize ?? 10),
            fontWeight: parseWeightNum(o.fontWeight),
            fontStyle: o.fontStyle === "italic" ? "italic" : "normal",
            color: parseCssColor(o.color) ?? { r: 0.2, g: 0.2, b: 0.2, a: 1 },
            opacity,
            rotationDeg,
            elementId: el.id
          });
        }
        return;
      }
      if (type === "table") {
        const colWidths = Array.isArray(o.tableColWidths) ? o.tableColWidths : [];
        const rows = Array.isArray(o.tableRows) ? o.tableRows : [];
        const defFam = String(o.tableDefaultFontFamily ?? o.fontFamily ?? "");
        const defSize = Number(o.tableDefaultFontSize ?? o.fontSize ?? 10);
        const defColor = parseCssColor(o.tableDefaultColor ?? o.color) ?? { r: 0.2, g: 0.2, b: 0.2, a: 1 };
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
              const edge = {
                widthPt: 0.75,
                style: "solid",
                color: { r: 0.8, g: 0.8, b: 0.8, a: 1 }
              };
              commands.push({
                kind: "rect",
                xMm: curX,
                yMm: curY,
                widthMm: cellW,
                heightMm: rh,
                fillColor: parseCssColor(cell.backgroundColor),
                borders: { top: edge, right: edge, bottom: edge, left: edge },
                opacity,
                elementId: el.id
              });
              const txt = String(cell.formatter ?? cell.content ?? "").trim();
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
                  fontWeight: parseWeightNum(cell.fontWeight ?? o.fontWeight),
                  fontStyle: cell.fontStyle === "italic" ? "italic" : "normal",
                  color: parseCssColor(cell.color) ?? defColor,
                  opacity,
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
      const fill = parseCssColor(o.backgroundColor);
      if (fill) {
        commands.push({
          kind: "rect",
          xMm,
          yMm,
          widthMm: wMm,
          heightMm: hMm,
          fillColor: fill,
          opacity,
          rotationDeg,
          elementId: el.id
        });
      }
      const rawText = String(o.formatter ?? o.testData ?? o.title ?? "").replace(/\{pageIndex\}/g, String(pageIndex + 1)).replace(/\{totalPages\}/g, String(layouts.length));
      const lines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const fontSizePt = Number(o._fitFontSize ?? o.fontSize ?? 12);
      const lineStepMm = Number(o.lineHeight ? ptToMm(o.lineHeight) : ptToMm(fontSizePt) * 1.35);
      for (let li = 0; li < lines.length; li++) {
        commands.push({
          kind: "textLine",
          text: lines[li],
          xMm,
          yMm: yMm + li * lineStepMm,
          widthMm: wMm,
          heightMm: lineStepMm,
          fontFamily: String(o.fontFamily ?? ""),
          fontSizePt,
          fontWeight: parseWeightNum(o.fontWeight),
          fontStyle: o.fontStyle === "italic" ? "italic" : "normal",
          color: parseCssColor(o.color) ?? { r: 0.2, g: 0.2, b: 0.2, a: 1 },
          textDecoration: typeof o.textDecoration === "string" ? o.textDecoration : void 0,
          opacity,
          rotationDeg,
          elementId: el.id
        });
      }
    };
    for (const layout of layouts) {
      const pageIndex = globalPageIndex++;
      const commands = [];
      for (const hEl of bound.header?.elements ?? []) {
        pushElementCommands(hEl, margins.left, margins.top, commands, pageIndex);
      }
      const contentTopMm = margins.top + headerH;
      for (const sec of layout.sections) {
        const el = elMap.get(sec.elementId);
        if (!el) continue;
        const topOverride = sec.renderTop !== void 0 ? sec.renderTop - Number(el.options?.top ?? 0) : 0;
        pushElementCommands(el, margins.left, contentTopMm + topOverride, commands, pageIndex);
      }
      const footerTopMm = heightMm - margins.bottom - footerH;
      for (const fEl of bound.footer?.elements ?? []) {
        pushElementCommands(fEl, margins.left, footerTopMm, commands, pageIndex);
      }
      out.push({ pageIndex, widthMm, heightMm, commands });
    }
  }
  return out;
}
async function exportToPdf(input, options = {}) {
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
  const blockingIssues = fontIssues.filter(isBlockingFontIssue);
  if (blockingIssues.length > 0) {
    throw new PdfFontValidationError(blockingIssues);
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
  const hasHostHtml = Array.isArray(input.pages) && input.pages.length > 0 && input.pages.some((p) => typeof p.html === "string" && p.html.trim().length > 0);
  let html = "";
  let pageSizesMm = [];
  let fallbackArtifact;
  const hasDom = typeof document !== "undefined" && Boolean(document.body);
  if (hasHostHtml) {
    html = combineHostPagesHtml(input.pages);
    const defaultPaper = getPaperDimensions(templates[0]);
    pageSizesMm = input.pages.map((p) => ({
      widthMm: typeof p.widthMm === "number" && p.widthMm > 0 ? p.widthMm : defaultPaper.width,
      heightMm: typeof p.heightMm === "number" && p.heightMm > 0 ? p.heightMm : defaultPaper.height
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
      fallbackArtifact = renderViaCoreFallback(
        template,
        input.printData ?? {},
        options
      );
      html = fallbackArtifact.html;
      pageSizesMm = fallbackArtifact.pageSizesMm;
    }
  } else {
    fallbackArtifact = renderViaCoreFallback(
      template,
      input.printData ?? {},
      options
    );
    html = fallbackArtifact.html;
    pageSizesMm = fallbackArtifact.pageSizesMm;
  }
  const filename = normalizeFilename(options.filename, templates[0]?.name);
  if (typeof options.htmlToPdf === "function") {
    const raw = await options.htmlToPdf({ html, pageSizesMm, template });
    const bytes2 = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    const copy2 = new Uint8Array(bytes2.byteLength);
    copy2.set(bytes2);
    return {
      filename,
      blob: new Blob([copy2], { type: "application/pdf" }),
      pageCount: pageSizesMm.length,
      pageSizesMm,
      warnings
    };
  }
  const pdfDoc = await PDFDocument.create();
  if (options.title) pdfDoc.setTitle(options.title);
  if (options.author) pdfDoc.setAuthor(options.author);
  const tplFonts = templates.length > 1 ? mergeFontDeclarations(templates) : templates[0]?.fonts ?? [];
  const mergedDeclarations = mergeHostAndTemplateFonts(tplFonts, hostFontDecls);
  const requestedFonts = collectRequestedFonts(templates);
  const fontRegistry = await PdfFontRegistry.load(
    pdfDoc,
    mergedDeclarations,
    requestedFonts,
    {
      baseUrl: options.baseUrl,
      fontBaseUrl: options.fontBaseUrl,
      fonts: options.fonts,
      fontLoader: options.fontLoader,
      strictGlyphs: options.strictGlyphs,
      fontPolicy,
      systemFontProvider: options.systemFontProvider,
      defaultFontFamily: effectiveDefaultFontFamily
    },
    emitWarning
  );
  let probedPages = [];
  if (hasDom) {
    const { css: iframeFontCss, revoke } = fontRegistry.buildIframeFontFaceCss();
    const measureFontCss = [iframeFontCss, defaultFontRootCss(effectiveDefaultFontFamily)].filter(Boolean).join("\n");
    const maxWidthMm = pageSizesMm.length > 0 ? Math.max(...pageSizesMm.map((p) => p.widthMm)) : 210;
    let cleanupIframe;
    try {
      const mounted = await mountHiddenIframe(html, maxWidthMm, measureFontCss);
      cleanupIframe = mounted.cleanup;
      probedPages = probeDocument(mounted.doc, {
        pagePaperMm: pageSizesMm,
        emitWarning
      });
    } finally {
      cleanupIframe?.();
      revoke();
    }
  } else {
    const artifact = fallbackArtifact ?? renderViaCoreFallback(template, input.printData ?? {}, options);
    probedPages = buildNodeFallbackPages(artifact, options, emitWarning);
  }
  const outPageSizesMm = await drawProbedPages(pdfDoc, probedPages, fontRegistry, {
    layoutMode: options.layoutMode ?? "crop",
    tileGapMm: options.tileGapMm ?? 4,
    showCropMarks: options.showCropMarks !== false,
    chunkBudgetMs: options.chunkBudgetMs ?? 16,
    baseUrl: options.baseUrl,
    emitWarning
  });
  const bytes = await pdfDoc.save({ useObjectStreams: false });
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return {
    filename,
    blob: new Blob([copy], { type: "application/pdf" }),
    pageCount: outPageSizesMm.length,
    pageSizesMm: outPageSizesMm,
    warnings
  };
}

// src/i18n/zh-CN.json
var zh_CN_default = {
  "export-pdf": {
    "export-pdf.name": "PDF \u5BFC\u51FA\u63D2\u4EF6",
    "export-pdf.description": "\u57FA\u4E8E\u5BBF\u4E3B HTML \u5B9E\u6D4B\u5E03\u5C40\u4E0E\u5728\u7EBF\u5B57\u4F53\u5F3A\u6821\u9A8C\u7684\u7EAF\u524D\u7AEF\u77E2\u91CF PDF \u5BFC\u51FA\u63D2\u4EF6\uFF0C\u652F\u6301\u5B57\u4F53\u5B50\u96C6\u5D4C\u5165\u3001\u77E2\u91CF\u6761\u7801/\u4E8C\u7EF4\u7801\u3001\u88C1\u5207\u4E0E A4 \u62FC\u7248\u6A21\u5F0F",
    "export-pdf.warning.unsupportedStyle": "\u5143\u7D20\uFF08{id}\uFF09\u5305\u542B\u6682\u4E0D\u652F\u6301\u77E2\u91CF\u8FD8\u539F\u7684\u6837\u5F0F\uFF08{reason}\uFF09\uFF0C\u5DF2\u8DF3\u8FC7\u8BE5\u6548\u679C",
    "export-pdf.warning.fontWeightMissing": "\u5B57\u4F53\u300C{family}\u300D\u7F3A\u5C11\u76EE\u6807\u5B57\u91CD\uFF0C\u5DF2\u56DE\u843D\u81F3\u6700\u8FD1\u5DF2\u58F0\u660E\u5B57\u91CD",
    "export-pdf.warning.fontAliasConflict": "\u5B57\u4F53\u522B\u540D\u5B58\u5728\u58F0\u660E\u51B2\u7A81\uFF0C\u6309\u58F0\u660E\u987A\u5E8F\u53D6\u5148\u58F0\u660E\u9879",
    "export-pdf.warning.fontGlyphMissing": "\u5B57\u4F53\u300C{family}\u300D\u7F3A\u5C11\u90E8\u5206\u5B57\u7B26\u5B57\u5F62",
    "export-pdf.warning.imageUnsupported": "\u56FE\u7247\u5143\u7D20\uFF08{id}\uFF09\u65E0\u6CD5\u89E3\u6790\u4E3A PNG/JPEG/SVG\uFF0C\u5DF2\u8DF3\u8FC7",
    "export-pdf.warning.chartUnsupported": "\u56FE\u8868\u5143\u7D20\uFF08{id}\uFF09\u6682\u4E0D\u652F\u6301\u5BFC\u51FA\uFF0C\u5DF2\u4FDD\u7559\u53EF\u8FD8\u539F\u7684\u90E8\u5206\u5185\u5BB9",
    "export-pdf.warning.fontSystemFallback": "\u5B57\u4F53\u300C{family}\u300D\u672A\u63D0\u4F9B\u5728\u7EBF\u6587\u4EF6\uFF0C\u5DF2\u4F7F\u7528\u672C\u673A\u7CFB\u7EDF\u5B57\u4F53\u300C{match}\u300D",
    "export-pdf.warning.fontFallbackDefault": "\u5B57\u4F53\u300C{family}\u300D\u7F3A\u5C11\u5728\u7EBF URL \u4E14\u672C\u673A\u672A\u5B89\u88C5\uFF0C\u5DF2\u56DE\u9000\u5230\u7CFB\u7EDF\u9ED8\u8BA4\u5B57\u4F53\u300C{fallback}\u300D",
    "export-pdf.warning.fontEmbedForbidden": "\u7CFB\u7EDF\u5B57\u4F53\u300C{family}\u300D\u7684\u5D4C\u5165\u8BB8\u53EF\u7981\u6B62\u5D4C\u5165 PDF\uFF08fsType={fsType}\uFF09\uFF0C\u8BF7\u6539\u7528\u53EF\u5D4C\u5165\u7684\u5728\u7EBF\u5B57\u4F53",
    "export-pdf.warning.fontNoOnlineWithProvider": "\u5B57\u4F53\u300C{family}\u300D\u7F3A\u5C11\u5728\u7EBF URL\uFF0C\u4E14\u672C\u673A\u672A\u627E\u5230\u540C\u540D\u7CFB\u7EDF\u5B57\u4F53\uFF1B\u8BF7\u5B89\u88C5\u8BE5\u5B57\u4F53\u3001\u7ED1\u5B9A\u5DF2\u5B89\u88C5\u65CF\u540D\u6216\u8865\u5145\u5728\u7EBF\u5B57\u4F53",
    "export-pdf.warning.fontNoOnlineWithoutProvider": "\u5B57\u4F53\u300C{family}\u300D\u7F3A\u5C11\u53EF\u52A0\u8F7D\u7684\u5728\u7EBF URL\uFF1B\u5982\u9700\u4F7F\u7528\u672C\u673A\u5B57\u4F53\uFF0C\u8BF7\u542F\u7528 fontPolicy: 'system-fallback' \u5E76\u63D0\u4F9B systemFontProvider"
  }
};

// src/i18n/en-US.json
var en_US_default = {
  "export-pdf": {
    "export-pdf.name": "PDF Export Plugin",
    "export-pdf.description": "Pure frontend vector PDF export using host HTML DOM layout probing and strict online font declaration validation, with font subsetting, vector barcodes/QR codes, crop and A4 tiling modes",
    "export-pdf.warning.unsupportedStyle": "Element ({id}) uses unsupported CSS ({reason}); skipped",
    "export-pdf.warning.fontWeightMissing": 'Font "{family}" is missing the requested weight; fell back to nearest declared weight',
    "export-pdf.warning.fontAliasConflict": "Conflicting font alias declarations detected; first declaration wins",
    "export-pdf.warning.fontGlyphMissing": 'Font "{family}" is missing glyphs for some characters',
    "export-pdf.warning.imageUnsupported": "Image element ({id}) could not be decoded as PNG/JPEG/SVG and was skipped",
    "export-pdf.warning.chartUnsupported": "Chart element ({id}) is not supported for export yet; any recoverable content was kept",
    "export-pdf.warning.fontSystemFallback": 'Font "{family}" has no online file; using local system font "{match}"',
    "export-pdf.warning.fontFallbackDefault": 'Font "{family}" has no online URL and is not installed locally; fell back to system default font "{fallback}"',
    "export-pdf.warning.fontEmbedForbidden": 'System font "{family}" cannot be embedded in PDF due to its fsType permission ({fsType}); use an embeddable online font',
    "export-pdf.warning.fontNoOnlineWithProvider": 'Font "{family}" has no online URL and no same-name local system font was found; install the font, bind an installed family name, or provide an online font',
    "export-pdf.warning.fontNoOnlineWithoutProvider": `Font "{family}" has no loadable online URL; to use local fonts, enable fontPolicy: 'system-fallback' and provide systemFontProvider`
  }
};

// src/index.ts
var PLUGIN_ID = "export-pdf";
var PLUGIN_VERSION = "0.2.0";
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
  MM_TO_PT,
  PLUGIN_ID,
  PLUGIN_VERSION,
  PdfFontValidationError,
  disposeExportPdfPlugin,
  drawSvgVectorOnPdfPage,
  exportPdfPlugin,
  exportToPdf,
  extractTextLineBoxes,
  mmToPt,
  mmToPx,
  parseCssColor,
  parseHexRgb,
  parseSvgVector,
  probeDocument,
  ptToMm,
  pxToMm,
  pxToPt
};
