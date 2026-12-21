import { describe, expect, it } from 'vitest'
import { generateHtml, wrapHtmlDocument } from './html-generator.js'
import { ensurePrintCsp } from './security.js'

describe('打印文档无脚本 CSP', () => {
  it('core 文档外壳默认禁止脚本、连接、表单、对象与框架', () => {
    const html = wrapHtmlDocument('', '<section class="print-page"></section>')
    expect(html).toContain('data-worm-print-csp="true"')
    expect(html).toContain("script-src 'none'")
    expect(html).toContain("connect-src 'none'")
    expect(html).toContain("form-action 'none'")
    expect(html).toContain("object-src 'none'")
    expect(html).toContain("frame-src 'none'")
    expect(html).toContain('img-src data: blob: http: https: file:')
  })

  it('字体来源放行 blob：，测量 iframe 的 @font-face 由 createObjectURL 注入', () => {
    const html = wrapHtmlDocument('', '<section class="print-page"></section>')
    expect(html).toContain('font-src data: blob: http: https: file:')
  })

  it('测量趟文档同样禁止脚本', () => {
    const template = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] }, elements: [],
    } as never
    const html = generateHtml(template, [], {}, { isMeasurementPass: true })
    expect(html).toContain('data-worm-print-csp="true"')
    expect(html).toContain("script-src 'none'")
  })

  it('submitHtml 文档插入 head 且重复调用保持幂等', () => {
    const once = ensurePrintCsp('<html><head><title>x</title></head><body>x</body></html>')
    const twice = ensurePrintCsp(once)
    expect(once.indexOf('data-worm-print-csp')).toBeLessThan(once.indexOf('<title>'))
    expect(twice).toBe(once)
  })

  it('没有 head 的 HTML 在前置插入 CSP', () => {
    const html = ensurePrintCsp('<div>x</div>')
    expect(html.startsWith('<meta data-worm-print-csp="true"')).toBe(true)
    expect(html).toContain('<div>x</div>')
  })

  it('注释中的伪 head 不能阻止 CSP 前置注入', () => {
    const html = ensurePrintCsp('<!-- <head> --><html><head></head><body>x</body></html>')
    expect(html.startsWith('<meta data-worm-print-csp="true"')).toBe(true)
  })

  it('文档开头 doctype 后插入 CSP 并保留 doctype', () => {
    const html = ensurePrintCsp('<!doctype html><html><head></head><body>x</body></html>')
    expect(html.startsWith('<!doctype html><meta data-worm-print-csp="true"')).toBe(true)
  })

  it('注释里伪造 CSP 标记不能阻止注入', () => {
    const html = ensurePrintCsp('<!-- <meta data-worm-print-csp="true"> --><html><body>x</body></html>')
    expect(html).toContain('http-equiv="Content-Security-Policy"')
    expect(html).toContain("script-src 'none'")
  })

  it('正文里伪造 CSP 属性片段不能阻止注入', () => {
    const html = ensurePrintCsp('<div data-worm-print-csp="true">x</div>')
    expect(html).toContain('http-equiv="Content-Security-Policy"')
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<div'))
  })

  it('doctype 之后、真实 meta 之前伪造标记仍会注入真实 CSP', () => {
    const html = ensurePrintCsp(
      '<!doctype html><div data-worm-print-csp="true"></div><html><body>x</body></html>',
    )
    expect(html.startsWith('<!doctype html><meta data-worm-print-csp="true"')).toBe(true)
    expect(html).toContain("script-src 'none'")
  })

  it('伪造不完整 meta 标签不能阻止注入', () => {
    const html = ensurePrintCsp('<meta data-worm-print-csp="true"><script>alert(1)</script>')
    expect(html).toContain('http-equiv="Content-Security-Policy"')
  })

  it('只有本函数注入的完整 meta 才幂等', () => {
    const once = ensurePrintCsp('<div>x</div>')
    expect(ensurePrintCsp(once)).toBe(once)
    const doctype = ensurePrintCsp('<!doctype html><html><body>x</body></html>')
    expect(ensurePrintCsp(doctype)).toBe(doctype)
  })
})
