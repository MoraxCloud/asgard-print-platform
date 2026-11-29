export const PRINT_CSP = [
  "default-src 'none'",
  "img-src data: blob: http: https: file:",
  "style-src 'unsafe-inline' data: http: https:",
  "font-src data: http: https: file:",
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

export function ensurePrintCsp(html: string): string {
  if (html.includes('data-worm-print-csp="true"')) return html
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)
  if (doctype) return html.slice(0, doctype.index + doctype[0].length) + CSP_META + html.slice(doctype.index + doctype[0].length)
  return CSP_META + html
}
