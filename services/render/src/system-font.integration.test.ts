
import { describe, it, expect } from 'vitest'
import { renderPdf } from './pdf-render.js'
import type { RenderRequest } from '@worm-print-platform/core'

/**
 * 只声明族名、**不传 files**：契约口径为「用渲染机已装的同名离线字体，
 * 装了就是真字形，没装就按兜底字体栈渲染」。
 * 请求体走 JSON 往返，模拟宿主真实 POST /render/pdf 的载荷。
 */
function request(family: string): RenderRequest {
  return JSON.parse(JSON.stringify({
    templateJson: {
      paperSize: 'A4',
      orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      fonts: [{ family }],
      elements: [{
        id: 't1', type: 'text',
        options: {
          left: 0, top: 0, width: 120, height: 20, fontSize: 24,
          fontFamily: family, formatter: '黑体楷体字体测试 ABC abc 123',
        },
      }],
    },
    printData: {},
  })) as RenderRequest
}

/** 抽 PDF 内嵌字体名（Chromium 的 6 位子集前缀去掉后即 PostScript 名） */
function embeddedFontNames(pdf: Buffer): string[] {
  const raw = pdf.toString('latin1')
  return [...raw.matchAll(/\/BaseFont\s*\/([^\s\/\]]+)/g)].map(m => m[1]!.replace(/^[A-Z]{6}\+/, ''))
}

describe('离线字体：模板只声明族名、不传 files', () => {
  it('黑体 STHeiti 渲染为真实字形，PDF 内嵌的是黑体而不是兜底字体', async () => {
    const pdf = Buffer.from(await renderPdf(request('STHeiti')))
    expect(pdf.subarray(0, 4).toString('latin1')).toBe('%PDF')
    expect(embeddedFontNames(pdf).some(n => /Heiti/i.test(n))).toBe(true)
  }, 60000)

  it('楷体 STKaiti 渲染为真实字形，PDF 内嵌的是楷体而不是兜底字体', async () => {
    const pdf = Buffer.from(await renderPdf(request('STKaiti')))
    expect(embeddedFontNames(pdf).some(n => /Kaiti/i.test(n))).toBe(true)
  }, 60000)

  it('本机没有该字体时按兜底字体栈渲染，不报错、不阻塞出图', async () => {
    const pdf = Buffer.from(await renderPdf(request('NotInstalledFontXYZ')))
    expect(pdf.subarray(0, 4).toString('latin1')).toBe('%PDF')
    expect(pdf.length).toBeGreaterThan(1000)
    // 兜底路径不嵌客户字体（Chromium 为保证「所见即所得」改画 Type3 字形）
    expect(embeddedFontNames(pdf).some(n => /NotInstalled/i.test(n))).toBe(false)
  }, 60000)
})
