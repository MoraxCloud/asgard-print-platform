import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { PrintTemplateData, SystemFontProvider } from '@worm-print-platform/core'
import { OfdFontValidationError, exportToOfd } from '../index.js'

const DEMO_TTF_BYTES = new Uint8Array(
  readFileSync(resolve(import.meta.dirname, '../../../../..', 'demos/assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf')),
)
const ALT_TTF_BYTES = new Uint8Array(
  readFileSync(resolve(import.meta.dirname, '../../../../..', 'demos/assets/fonts/ZCOOLKuaiLe-Regular.ttf')),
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

const MULTI_FONT_PROVIDER: SystemFontProvider = {
  listFamilies: async () => ['Arial', 'PingFang SC'],
  load: async query => {
    if (query.family === 'Arial') {
      return { family: 'Arial', weight: 400, style: 'normal', bytes: ALT_TTF_BYTES, fsType: 0, source: '/fonts/Arial.ttf' }
    }
    if (query.family === 'PingFang SC') {
      return { family: 'PingFang SC', weight: 400, style: 'normal', bytes: DEMO_TTF_BYTES, fsType: 0, source: '/fonts/PingFang.ttc' }
    }
    return null
  },
}

/** 取文档中第一个文本对象实际引用的字体族名，验证绘制阶段用的是哪个字体 */
function resolveTextObjectFontName(files: Record<string, Uint8Array>): string | undefined {
  const contentBytes = files['Doc_0/Pages/Page_0/Content.xml']
  const publicResBytes = files['Doc_0/PublicRes.xml']
  if (!contentBytes || !publicResBytes) return undefined
  const content = strFromU8(contentBytes)
  const publicRes = strFromU8(publicResBytes)
  const fontId = content.match(/<ofd:TextObject[^>]*\bFont="(\d+)"/)?.[1]
  if (!fontId) return undefined
  return publicRes.match(new RegExp(`<ofd:Font ID="${fontId}"[^>]*FamilyName="([^"]*)"`))?.[1]
}

describe('OFD 导出系统字体回退', () => {
  it('未声明字体时按 system-fallback 使用本机字体并告警', async () => {
    const result = await exportToOfd(
      { pages: [], template: makeTemplate(), printData: {} },
      { fontPolicy: 'system-fallback', systemFontProvider: SYSTEM_PROVIDER },
    )
    expect(result.pageCount).toBe(1)
    expect(result.warnings.some(w => w.code === 'FONT_SYSTEM_FALLBACK' && w.fontFamily === 'PingFang SC')).toBe(true)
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
    const result = await exportToOfd(
      { pages: [], template, printData: {} },
      { fontPolicy: 'system-fallback', systemFontProvider: SYSTEM_PROVIDER },
    )
    expect(result.pageCount).toBe(1)
    expect(result.warnings.some(w => w.code === 'FONT_SYSTEM_FALLBACK' && w.fontFamily === 'PingFang SC')).toBe(true)
  })

  it('缺失字体回落到系统默认族，而不是首个已加载的其他字体', async () => {
    const template = makeTemplate({
      fonts: [{ family: 'MissingFont', files: [] }, { family: 'Arial', files: [] }],
      elements: [
        {
          id: 'txt-missing',
          type: 'text',
          options: { left: 10, top: 10, width: 60, height: 10, fontFamily: 'MissingFont', testData: '中文测试', fontSize: 12 },
        },
      ],
    })
    const result = await exportToOfd(
      { pages: [], template, printData: {} },
      { fontPolicy: 'system-fallback', systemFontProvider: MULTI_FONT_PROVIDER },
    )
    const files = unzipSync(new Uint8Array(await result.blob.arrayBuffer()))
    expect(resolveTextObjectFontName(files)).toBe('PingFang SC')
  })

  it('缺字体且无系统解析器时给出可操作错误', async () => {
    await expect(
      exportToOfd(
        { pages: [], template: makeTemplate(), printData: {} },
        { fontPolicy: 'system-fallback' },
      ),
    ).rejects.toMatchObject({ code: 'OFD_FONT_VALIDATION_ERROR' })
  })

  it('默认 online-only 仍阻断未声明字体', async () => {
    await expect(
      exportToOfd(
        { pages: [], template: makeTemplate(), printData: {} },
        { systemFontProvider: SYSTEM_PROVIDER },
      ),
    ).rejects.toBeInstanceOf(OfdFontValidationError)
  })

  it('系统字体禁止嵌入时阻断并说明原因', async () => {
    const denied: SystemFontProvider = {
      listFamilies: async () => ['PingFang SC'],
      load: async () => ({ family: 'PingFang SC', bytes: DEMO_TTF_BYTES, fsType: 0x0002 }),
    }
    await expect(
      exportToOfd(
        { pages: [], template: makeTemplate(), printData: {} },
        { fontPolicy: 'system-fallback', systemFontProvider: denied },
      ),
    ).rejects.toMatchObject({ code: 'OFD_FONT_VALIDATION_ERROR' })
  })
})
