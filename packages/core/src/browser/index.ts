// @worm-print-platform/core/browser
// 渲染管线的浏览器侧适配器：隐藏 iframe 两遍渲染分页 + jsbarcode/qrcode 码制渲染。
// 仅可在浏览器环境使用（依赖 document / DOM 测量）。

export { renderHtmlPages } from './browser-pagination.js'
export type { BrowserRenderResult, BrowserRenderOptions } from './browser-pagination.js'
export { browserCodeRenderer } from './browser-code-renderer.js'
export { createBrowserPrintRuntime } from './browser-runtime.js'
export { createIframeDriverFactory } from './driver-iframe.js'
export {
  domExecutor,
  EXECUTOR_VERSION,
  waitReady,
  readMeasurements,
  readContentBottom,
  renderCodes,
} from './dom-executor.js'
/** 自动缩小：applyTextFit 处理整个文档；fitTextNode 处理单个节点（设计器画布复用） */
export { applyTextFit, fitTextNode } from './text-fit-dom.js'
/** 本机字体探测：浏览器设计器与 Electron 隐藏窗口共用 */
export { detectInstalledFontFamilies } from './font-detection.js'
export type { FontDetectionOptions } from './font-detection.js'
/** 系统字体提供者（Local Font Access API）：导出插件 system-fallback 策略使用 */
export { createBrowserSystemFontProvider, isLocalFontAccessSupported } from './system-fonts.js'
export type { BrowserLocalFontData, BrowserSystemFontProviderOptions } from './system-fonts.js'
