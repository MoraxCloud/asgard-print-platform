export const PRINT_CSP = [
  "default-src 'none'",
  "img-src data: blob: http: https: file:",
  "style-src 'unsafe-inline' data: http: https:",
  "font-src data: blob: http: https: file:",
  "media-src data: blob: http: https: file:",
  "script-src 'none'",
  "connect-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ')

const CSP_META = `<meta data-worm-print-csp="true" http-equiv="Content-Security-Policy" content="${PRINT_CSP}">`

/**
 * 仅当文档开头已有「本函数注入的完整 CSP meta」时才视为已注入，保证幂等。
 * 不能用属性片段（data-worm-print-csp="true"）判断：HTML 正文/注释里伪造该片段
 * 会让注入被跳过，打印窗口将无 CSP 保护。
 */
function hasInjectedCsp(html: string): boolean {
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)
  const start = doctype ? doctype.index + doctype[0].length : 0
  return html.startsWith(CSP_META, start)
}

export function ensurePrintCsp(html: string): string {
  if (hasInjectedCsp(html)) return html
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)
  if (doctype) return html.slice(0, doctype.index + doctype[0].length) + CSP_META + html.slice(doctype.index + doctype[0].length)
  return CSP_META + html
}
