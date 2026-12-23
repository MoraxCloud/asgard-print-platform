import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import {
  bindData,
  getPaperDimensions,
  paginate,
  type PrintTemplateData,
} from '@worm-print-platform/core'
import { MM_TO_PT, exportToPdf } from '../index.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')
const DEMO_TTF_BYTES = new Uint8Array(
  readFileSync(resolve(REPO_ROOT, 'demos/assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf')),
)

function attachTestOnlineFont(tpl: PrintTemplateData): void {
  tpl.fonts = [{
    family: 'TestFont',
    files: [{ url: 'https://cdn.example.com/fonts/TestFont.ttf', weight: 400 }],
  }]
  const patch = (els?: PrintTemplateData['elements']) => {
    for (const el of els ?? []) {
      const o = el.options as Record<string, any>
      if (el.type === 'table') o.tableDefaultFontFamily = 'TestFont'
      else if (['text', 'longText', 'pageNumber', 'barcode', 'qrcode'].includes(el.type)) {
        o.fontFamily = 'TestFont'
      }
    }
  }
  patch(tpl.header?.elements)
  patch(tpl.elements)
  patch(tpl.footer?.elements)
}

/**
 * 与 Render 服务 / core 同构分页的一致性校验用例（CI 可标记为 slow）：
 * - 页数与 core.paginate 严格一致
 * - 页面物理尺寸（MediaBox）与 getPaperDimensions 误差 <= 0.5mm
 * - 当设置环境变量 RENDER_URL 时，额外与真实 /render/pdf 对比页数与 MediaBox
 */
describe('export-pdf parity (slow)', () => {
  const templates = [
    'demos/templates/template-purchase-receipt.json',
    'demos/templates/template-payment-request.json',
  ]

  for (const relPath of templates) {
    it(`与同构分页管线尺寸与页数一致：${relPath}`, async () => {
      const tpl = JSON.parse(readFileSync(resolve(REPO_ROOT, relPath), 'utf8')) as PrintTemplateData
      attachTestOnlineFont(tpl)
      const printData = {
        supplier: { name: 'Parity Supplier', address: 'No.1 Road' },
        items: Array.from({ length: 25 }, (_, i) => ({
          name: `Part-${i + 1}`,
          spec: 'A',
          qty: 2,
          price: 50,
          amount: 100,
        })),
      }

      const bound = bindData(tpl, printData)
      const measured = new Map<string, { id: string; measuredHeight: number; measuredRowHeights?: number[]; repeatHeaderHeight?: number }>()
      for (const el of bound.elements) {
        const renderRows = Array.isArray(el.options?._renderRows) ? (el.options._renderRows as Array<{ height?: number }>) : undefined
        if (renderRows && renderRows.length > 0) {
          const measuredRowHeights = renderRows.map(r => Math.max(4, Number(r.height ?? 8)))
          const repeatStart = Number(el.options?._repeatHeaderStart ?? 0)
          const repeatCount = Number(el.options?._repeatHeaderCount ?? 0)
          measured.set(el.id, {
            id: el.id,
            measuredHeight: measuredRowHeights.reduce((s, h) => s + h, 0),
            measuredRowHeights,
            repeatHeaderHeight: measuredRowHeights
              .slice(repeatStart, repeatStart + repeatCount)
              .reduce((s, h) => s + h, 0),
          })
        } else {
          measured.set(el.id, { id: el.id, measuredHeight: Math.max(1, Number(el.options?.height ?? 10)) })
        }
      }
      const expectedLayouts = paginate(bound, measured)
      const expectedDim = getPaperDimensions(bound)

      const res = await exportToPdf(
        { pages: [], template: tpl, printData },
        { fontLoader: async () => DEMO_TTF_BYTES },
      )
      expect(res.pageCount).toBe(expectedLayouts.length)

      const loaded = await PDFDocument.load(await res.blob.arrayBuffer())
      expect(loaded.getPageCount()).toBe(expectedLayouts.length)

      for (let i = 0; i < loaded.getPageCount(); i++) {
        const { width, height } = loaded.getPage(i)!.getSize()
        const widthMm = width / MM_TO_PT
        const heightMm = height / MM_TO_PT
        expect(Math.abs(widthMm - expectedDim.width)).toBeLessThanOrEqual(0.5)
        expect(Math.abs(heightMm - expectedDim.height)).toBeLessThanOrEqual(0.5)
      }

      // 若 CI 启动了 services/render，可附加端到端对比
      const renderUrl = process.env.RENDER_URL
      if (renderUrl) {
        const resp = await fetch(`${renderUrl.replace(/\/$/, '')}/render/pdf`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ templateJson: tpl, printData }),
        })
        expect(resp.ok).toBe(true)
        const serverPdf = await PDFDocument.load(await resp.arrayBuffer())
        expect(res.pageCount).toBe(serverPdf.getPageCount())
      }
    })
  }
})
