import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { PrintTemplateData, SystemFontProvider } from '@worm-print-platform/core'
import { PdfFontValidationError, exportToPdf } from '../index.js'

const DEMO_TTF_BYTES = new Uint8Array(
  readFileSync(resolve(import.meta.dirname, '../../../../..', 'demos/assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf')),
)

const SYSTEM_PROVIDER: SystemFontProvider = {
  listFamilies: async () => ['PingFang SC', 'Arial'],
  load: async query =>
    query.family === 'PingFang SC'
      ? { family: 'PingFang SC', weight: 400, style: 'normal', bytes: DEMO_TTF_BYTES, fsType: 0, source: '/fonts/PingFang.ttc' }
      : null,
}

function makeTemplate(overrides?: Partial<PrintTemplateData>): PrintTemplateData {
  return {
    name: '系统字体回退',
    paperSize: 'A5',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [
      {
        id: 'txt-cn',
        type: 'text',
        options: { left: 10, top: 10, width: 60, height: 10, testData: '中文测试', fontSize: 12 },
      },
    ],
    ...overrides,
  }
}

describe('PDF 导出系统字体回退', () => {
  it('未声明字体时按 system-fallback 使用本机字体并告警', async () => {
    const result = await exportToPdf(
      { pages: [], template: makeTemplate(), printData: {} },
      { fontPolicy: 'system-fallback', systemFontProvider: SYSTEM_PROVIDER },
    )
    expect(result.pageCount).toBe(1)
    expect(result.warnings.some(w => w.code === 'FONT_SYSTEM_FALLBACK' && w.fontFamily === 'PingFang SC')).toBe(true)
    expect(new Uint8Array(await result.blob.arrayBuffer()).byteLength).toBeGreaterThan(1000)
  })

  it('声明系统字体但无在线 URL 时使用本机字节', async () => {
    const template = makeTemplate({
      fonts: [{ family: 'PingFang SC', files: [] }],
      elements: [
        {
          id: 'txt-cn',
          type: 'text',
          options: { left: 10, top: 10, width: 60, height: 10, fontFamily: 'PingFang SC', testData: '中文测试', fontSize: 12 },
        },
      ],
    })
    const result = await exportToPdf(
      { pages: [], template, printData: {} },
      { fontPolicy: 'system-fallback', systemFontProvider: SYSTEM_PROVIDER },
    )
    expect(result.warnings.some(w => w.code === 'FONT_SYSTEM_FALLBACK')).toBe(true)
  })

  it('声明字体本机未安装时回落到系统默认字体并告警，导出成功', async () => {
    const template = makeTemplate({
      fonts: [{ family: 'MissingFont', files: [] }],
      elements: [
        {
          id: 'txt-missing',
          type: 'text',
          options: { left: 10, top: 10, width: 60, height: 10, fontFamily: 'MissingFont', testData: '中文测试', fontSize: 12 },
        },
      ],
    })
    const result = await exportToPdf(
      { pages: [], template, printData: {} },
      { fontPolicy: 'system-fallback', systemFontProvider: SYSTEM_PROVIDER },
    )
    expect(result.pageCount).toBe(1)
    expect(result.warnings.some(w => w.code === 'FONT_SYSTEM_FALLBACK' && w.fontFamily === 'PingFang SC')).toBe(true)
    expect(new Uint8Array(await result.blob.arrayBuffer()).byteLength).toBeGreaterThan(1000)
  })

  it('缺字体且无系统解析器时给出可操作错误', async () => {
    await expect(
      exportToPdf(
        { pages: [], template: makeTemplate(), printData: {} },
        { fontPolicy: 'system-fallback' },
      ),
    ).rejects.toMatchObject({ code: 'PDF_FONT_VALIDATION_ERROR' })
  })

  it('默认 online-only 仍阻断未声明字体', async () => {
    await expect(
      exportToPdf(
        { pages: [], template: makeTemplate(), printData: {} },
        { systemFontProvider: SYSTEM_PROVIDER },
      ),
    ).rejects.toBeInstanceOf(PdfFontValidationError)
  })

  it('系统字体禁止嵌入时阻断并说明原因', async () => {
    const denied: SystemFontProvider = {
      listFamilies: async () => ['PingFang SC'],
      load: async () => ({ family: 'PingFang SC', bytes: DEMO_TTF_BYTES, fsType: 0x0002 }),
    }
    await expect(
      exportToPdf(
        { pages: [], template: makeTemplate(), printData: {} },
        { fontPolicy: 'system-fallback', systemFontProvider: denied },
      ),
    ).rejects.toMatchObject({ code: 'PDF_FONT_VALIDATION_ERROR' })
  })
})
