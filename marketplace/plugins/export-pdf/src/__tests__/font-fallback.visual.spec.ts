// @vitest-environment happy-dom
// 系统字体回退 PDF 导出的视觉验证用例（PDCA 检查阶段）：
// fontFamily 留空 + fontPolicy: 'system-fallback'，用本机已装中文字体走 exportToPdf 全链路，
// 落盘 /tmp/font-fallback.pdf 供 scripts/visual-verify-font-fallback.mjs 做像素级目检。
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { PrintTemplateData, SystemFontProvider } from '@worm-print-platform/core'
import { exportToPdf } from '../index.js'

const SYSTEM_CJK_TTF = '/Library/Fonts/Arial Unicode.ttf'
const SYSTEM_CJK_FAMILY = 'Arial Unicode MS'

const provider: SystemFontProvider = {
  listFamilies: async () => [SYSTEM_CJK_FAMILY],
  load: async query =>
    query.family === SYSTEM_CJK_FAMILY
      ? { family: SYSTEM_CJK_FAMILY, weight: 400, style: 'normal', bytes: new Uint8Array(readFileSync(SYSTEM_CJK_TTF)), fsType: 0, source: SYSTEM_CJK_TTF }
      : null,
}

function fontTemplate(): PrintTemplateData {
  return {
    name: '系统字体回退视觉验证',
    paperSize: 'A5',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [
      {
        id: 'txt-cn',
        type: 'text',
        options: { left: 20, top: 30, width: 100, height: 20, testData: '中文测试系统字体 ABC', fontSize: 16 },
      },
    ],
  }
}

describe('系统字体回退 PDF 导出视觉验证', () => {
  it('fontFamily 留空也能嵌入本机中文字体并产出可目检 PDF', async () => {
    if (!existsSync(SYSTEM_CJK_TTF)) {
      console.warn(`跳过：本机缺少 ${SYSTEM_CJK_TTF}`)
      return
    }
    const res = await exportToPdf(
      { pages: [], template: fontTemplate(), printData: {} },
      { fontPolicy: 'system-fallback', systemFontProvider: provider, showCropMarks: false },
    )
    const bytes = new Uint8Array(await res.blob.arrayBuffer())
    writeFileSync('/tmp/font-fallback.pdf', bytes)
    console.log('warnings:', res.warnings.map(w => `${w.code}:${w.fontFamily ?? ''}`).join(', ') || '(none)')
    expect(res.pageCount).toBe(1)
    expect(res.warnings.some(w => w.code === 'FONT_SYSTEM_FALLBACK')).toBe(true)
    expect(bytes.byteLength).toBeGreaterThan(1000)
  })

  it('声明字体本机未安装时仍出纸：回落到系统默认字体并产出可目检 PDF', async () => {
    if (!existsSync(SYSTEM_CJK_TTF)) {
      console.warn(`跳过：本机缺少 ${SYSTEM_CJK_TTF}`)
      return
    }
    const template: PrintTemplateData = {
      ...fontTemplate(),
      fonts: [{ family: 'MissingFont', files: [] }],
      elements: [
        {
          id: 'txt-cn',
          type: 'text',
          options: { left: 20, top: 30, width: 100, height: 20, fontFamily: 'MissingFont', testData: '中文测试系统字体 ABC', fontSize: 16 },
        },
      ],
    }
    const res = await exportToPdf(
      { pages: [], template, printData: {} },
      { fontPolicy: 'system-fallback', systemFontProvider: provider, showCropMarks: false },
    )
    const bytes = new Uint8Array(await res.blob.arrayBuffer())
    writeFileSync('/tmp/font-fallback-missing.pdf', bytes)
    console.log('warnings:', res.warnings.map(w => `${w.code}:${w.fontFamily ?? ''}`).join(', ') || '(none)')
    expect(res.pageCount).toBe(1)
    expect(res.warnings.some(w => w.code === 'FONT_SYSTEM_FALLBACK' && w.fontFamily === SYSTEM_CJK_FAMILY)).toBe(true)
    expect(bytes.byteLength).toBeGreaterThan(1000)
  })
})
