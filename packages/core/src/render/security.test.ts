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
})
