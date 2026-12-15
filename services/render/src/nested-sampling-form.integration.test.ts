// 端到端：采样登记表（容器嵌套）→ 真实 Chromium 出 PDF → 需求 PDF 的每个字段都必须出现在文本层。
// PDF 字体子集会把部分汉字映射成康熙部首码位（如「人→⼈、日→⽇」），断言统一 NFKC 归一化后比对。
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { renderPdf } from './pdf-render.js'

const here = dirname(fileURLToPath(import.meta.url))
const template = JSON.parse(readFileSync(resolve(here, '../../../demos/templates/template-sampling-form-nested.json'), 'utf8'))
const data = JSON.parse(readFileSync(resolve(here, '../../../testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json'), 'utf8'))
const requirements = JSON.parse(readFileSync(resolve(here, '../../../docs/print-template-requirements/sample-registration-form.requirements.json'), 'utf8'))

/** 归一化：康熙部首→统一汉字、去空白与标点（数字日期在 PDF 里会丢点号） */
const norm = (s: string): string => s.normalize('NFKC').replace(/[\s.,:：，。、]/g, '')

async function readPdf(bytes: Uint8Array): Promise<{ pages: number; widthPt: number; heightPt: number; text: string }> {
  const doc = await getDocument({ data: bytes, useSystemFonts: true }).promise
  let text = ''
  let widthPt = 0
  let heightPt = 0
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const vp = page.getViewport({ scale: 1 })
    widthPt = vp.width
    heightPt = vp.height
    const tc = await page.getTextContent()
    text += tc.items.map((i: { str?: string }) => i.str ?? '').join('')
  }
  return { pages: doc.numPages, widthPt, heightPt, text }
}

describe('需求清单 fixture', () => {
  it('无重复且覆盖全部分区', () => {
    const labels = requirements.sections.map((s: { label: string }) => s.label)
    expect(new Set(labels).size).toBe(labels.length)
    expect(labels).toEqual(expect.arrayContaining(['动物类别', '样品类型', '场点类别', '采自动物', '免疫情况']))
    expect(requirements.table).toEqual({ pairs: 3, rows: 40 })
  })
})

describe('采样登记表嵌套模板出 PDF（真实 Chromium）', () => {
  it('需求字段全部进入文本层，单页 A4，无内容被裁', async () => {
    const pdf = await renderPdf({
      templateJson: template,
      printData: data,
      baseUrl: 'http://localhost:9331/',
      fontBaseUrl: '',
    } as never)
    const { pages, widthPt, heightPt, text } = await readPdf(new Uint8Array(pdf))

    expect(pages).toBe(1)
    // A4：210×297mm（Chromium 出纸有亚毫米取整）
    expect(Math.abs(widthPt / 72 * 25.4 - 210)).toBeLessThan(0.5)
    expect(Math.abs(heightPt / 72 * 25.4 - 297)).toBeLessThan(0.5)

    const n = norm(text)
    for (const token of [
      '采样登记表', '委托单位', '联系人', '采样地址', '联系电话',
      '动物类别', '样品类型', '场点类别', '采自动物', '群体总数', '调运总数', '样品总数',
      '样品信息', '免疫情况', '临床症状', '采样单位', '采样人', '接种日期', '20260618',
      '环境样', '组织样', '散养户', '屠宰场', '市场', '其他', '未接种', '家畜需填写耳标号', '表号',
    ]) {
      expect(n, token).toContain(norm(token))
    }
    // 40 条样品明细一条不能少
    for (let i = 1; i <= 40; i++) {
      expect(text).toContain(`E${1000 + i}`)
      expect(text).toContain(`S${String(i).padStart(3, '0')}`)
    }
  }, 120_000)
})
