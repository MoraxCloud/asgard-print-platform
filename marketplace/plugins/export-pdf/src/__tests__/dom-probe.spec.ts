// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import type { PrintTemplateData } from '@worm-print-platform/core'
import { exportToPdf, probeDocument } from '../index.js'
import { extractTextLineBoxes, mountHiddenIframe } from '../dom-probe.js'
import type { PdfExportWarning } from '../types.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')
const DEMO_TTF_BYTES = new Uint8Array(
  readFileSync(resolve(REPO_ROOT, 'demos/assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf')),
)

/** 可控 Range 桩：backtrackIdx 起 left 回退行首、top 仅差 2px（窄 line-height 的软换行） */
function installWrapRange(doc: Document, length: number, backtrackIdx: number, charPx = 10) {
  const leftAt = (idx: number) => (idx >= backtrackIdx ? 10 + (idx - backtrackIdx) * charPx : 10 + idx * charPx)
  const topAt = (idx: number) => (idx >= backtrackIdx ? 102 : 100)
  doc.createRange = (() => {
    let start = 0
    let end = 0
    return {
      setStart: (_node: Node, offset: number) => { start = offset },
      setEnd: (_node: Node, offset: number) => { end = offset },
      selectNodeContents: () => { start = 0; end = length },
      getBoundingClientRect: () => {
        const left = leftAt(start)
        const top = topAt(start)
        const width = end > start ? Math.max(charPx, (end - start) * charPx) : 0
        return { left, top, width, height: 17, right: left + width, bottom: top + 17, x: left, y: top } as DOMRect
      },
    }
  }) as unknown as Document['createRange']
}

describe('dom-probe (happy-dom)', () => {
  it('探测 .print-page 内的文本、矩形背景边框、SVG、图片与 UNSUPPORTED_STYLE 告警', () => {
    const parser = new DOMParser()
    const doc = parser.parseFromString(
      `<!DOCTYPE html><html><body>
        <section class="print-page" style="width:100mm;height:60mm;position:relative;">
          <div data-element-id="el-text" style="position:absolute;left:5mm;top:5mm;width:40mm;height:10mm;font-family:&quot;TestFont&quot;;font-size:12pt;color:#112233;background-color:#eeeeee;box-shadow:0 2px 4px rgba(0,0,0,0.2);">Hello DOM</div>
          <div data-element-id="el-svg" style="position:absolute;left:5mm;top:20mm;width:30mm;height:15mm;">
            <svg viewBox="0 0 30 15" style="width:30mm;height:15mm;"><rect x="0" y="0" width="10" height="15" fill="#000"/></svg>
          </div>
          <img data-element-id="el-img" src="data:image/png;base64,iVBORw0KGgo=" style="position:absolute;left:50mm;top:5mm;width:20mm;height:20mm;" />
        </section>
      </body></html>`,
      'text/html',
    )

    const warnings: PdfExportWarning[] = []
    const pages = probeDocument(doc, {
      pagePaperMm: [{ widthMm: 100, heightMm: 60 }],
      emitWarning: w => warnings.push(w),
    })

    expect(pages).toHaveLength(1)
    const cmds = pages[0]!.commands
    expect(cmds.some(c => c.kind === 'rect' && c.elementId === 'el-text')).toBe(true)
    expect(cmds.some(c => c.kind === 'textLine' && c.elementId === 'el-text' && c.text === 'Hello DOM')).toBe(true)
    expect(cmds.some(c => c.kind === 'svg' && c.elementId === 'el-svg')).toBe(true)
    expect(cmds.some(c => c.kind === 'image' && c.elementId === 'el-img')).toBe(true)
    expect(warnings.some(w => w.code === 'UNSUPPORTED_STYLE' && w.elementId === 'el-text')).toBe(true)
  })

  it('图表元素发 CHART_UNSUPPORTED 告警、保留 SVG 输出且同一元素只告警一次', () => {
    const parser = new DOMParser()
    const page = `
      <section class="print-page" style="width:100mm;height:60mm;position:relative;">
        <div data-element-id="chart-1" style="position:absolute;left:5mm;top:5mm;width:40mm;height:20mm;">
          <div class="echarts-canvas-element" style="width:40mm;height:20mm;">
            <svg viewBox="0 0 40 20" style="width:40mm;height:20mm;"><path d="M0 0 L10 10" fill="#000"/></svg>
          </div>
        </div>
      </section>`
    const doc = parser.parseFromString(
      `<!DOCTYPE html><html><body>${page}${page}</body></html>`,
      'text/html',
    )

    const warnings: PdfExportWarning[] = []
    const pages = probeDocument(doc, {
      pagePaperMm: [
        { widthMm: 100, heightMm: 60 },
        { widthMm: 100, heightMm: 60 },
      ],
      emitWarning: w => warnings.push(w),
    })

    expect(pages).toHaveLength(2)
    const chartWarnings = warnings.filter(w => w.code === 'CHART_UNSUPPORTED')
    expect(chartWarnings).toHaveLength(1)
    expect(chartWarnings[0]).toMatchObject({ elementId: 'chart-1' })
    expect(pages[0]!.commands.some(c => c.kind === 'svg' && c.elementId === 'chart-1')).toBe(true)
  })

  it('出纸转子：在设计稿坐标系内探测，并记录角度与设计尺寸', () => {
    const parser = new DOMParser()
    const doc = parser.parseFromString(
      `<!DOCTYPE html><html><body>
        <section class="print-page" style="width:210mm;height:297mm;position:relative;">
          <div class="print-page-rotor print-page-rotor-90" style="position:absolute;top:0;left:0;width:297mm;height:210mm;padding:0;box-sizing:border-box;transform:translate(210mm, 0mm) rotate(90deg);transform-origin:0 0;">
            <div data-element-id="rot-text" style="position:absolute;left:10mm;top:20mm;width:40mm;height:10mm;font-family:TestFont;font-size:12pt;">转子文本</div>
          </div>
        </section>
      </body></html>`,
      'text/html',
    )

    const pages = probeDocument(doc, { pagePaperMm: [{ widthMm: 210, heightMm: 297 }] })

    expect(pages[0]!.rotor).toEqual({ angle: 90, designWidthMm: 297, designHeightMm: 210 })
    const text = pages[0]!.commands.find(c => c.kind === 'textLine')
    // 设计稿坐标（10,20），不是转子变换后的坐标
    expect(text?.xMm).toBeCloseTo(10, 1)
    expect(text?.yMm).toBeCloseTo(20, 1)
    // 探测结束后恢复转子自身的 transform，不改动输入文档
    expect((doc.querySelector('.print-page-rotor') as HTMLElement).style.transform).toBe(
      'translate(210mm, 0mm) rotate(90deg)',
    )
  })

  it('挂载隐藏 iframe 时先写入 srcdoc 再插入 DOM，避免首次 load 命中 about:blank', async () => {
    const original = document.body.appendChild.bind(document.body)
    let srcdocAtAppend = ''
    document.body.appendChild = ((node: Node) => {
      if (node instanceof HTMLIFrameElement) srcdocAtAppend = node.srcdoc
      return original(node)
    }) as typeof document.body.appendChild

    try {
      const { doc, cleanup } = await mountHiddenIframe(
        '<!DOCTYPE html><html><body><section class="print-page">SRCDOC-READY</section></body></html>',
        80,
        '',
      )
      expect(srcdocAtAppend).toContain('print-page')
      expect(doc.querySelector('.print-page')?.textContent).toBe('SRCDOC-READY')
      cleanup()
    } finally {
      document.body.appendChild = original
    }
  })

  it('拼版文档存在 .print-sheet 时优先按 .print-sheet 切页而非 .print-page', () => {
    const parser = new DOMParser()
    const doc = parser.parseFromString(
      `<!DOCTYPE html><html><body>
        <div class="print-sheet" style="width:210mm;height:297mm;">
          <section class="print-page" style="width:80mm;height:60mm;">
            <div data-element-id="lbl-1" style="position:absolute;left:2mm;top:2mm;width:40mm;height:10mm;font-family:TestFont;">Label 1</div>
          </section>
          <section class="print-page" style="width:80mm;height:60mm;">
            <div data-element-id="lbl-2" style="position:absolute;left:2mm;top:2mm;width:40mm;height:10mm;font-family:TestFont;">Label 2</div>
          </section>
        </div>
      </body></html>`,
      'text/html',
    )

    const pages = probeDocument(doc)
    expect(pages).toHaveLength(1)
    expect(pages[0]!.widthMm).toBeCloseTo(210, 1)
    expect(pages[0]!.heightMm).toBeCloseTo(297, 1)
    const texts = pages[0]!.commands
      .filter(c => c.kind === 'textLine')
      .map(c => (c.kind === 'textLine' ? c.text : ''))
    expect(texts).toEqual(['Label 1', 'Label 2'])
  })

  it('happy-dom 环境下直接消费宿主 input.pages[].html 走离屏 iframe 探测并输出矢量 PDF', async () => {
    const tpl: PrintTemplateData = {
      name: '宿主HTML直出',
      paperSize: 'LABEL_80X60',
      orientation: 'portrait',
      margins: { top: 4, right: 4, bottom: 4, left: 4 },
      fonts: [{ family: 'TestFont', files: [{ url: 'https://cdn.example.com/test.ttf', weight: 400 }] }],
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [
        {
          id: 't1',
          type: 'text',
          options: { left: 4, top: 4, width: 50, height: 10, fontFamily: 'TestFont', formatter: '宿主直出' },
        },
      ],
    }

    const hostHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>
      <section class="print-page" style="width:80mm;height:60mm;position:relative;">
        <div data-element-id="t1" style="position:absolute;left:4mm;top:4mm;width:50mm;height:10mm;font-family:&quot;TestFont&quot;;font-size:12pt;color:#000000;">宿主直出</div>
      </section>
    </body></html>`

    const res = await exportToPdf(
      {
        pages: [{ html: hostHtml, widthMm: 80, heightMm: 60 }],
        template: tpl,
        printData: {},
      },
      { fontLoader: async () => DEMO_TTF_BYTES },
    )

    expect(res.pageCount).toBe(1)
    expect(res.pageSizesMm).toEqual([{ widthMm: 80, heightMm: 60 }])
    const loaded = await PDFDocument.load(await res.blob.arrayBuffer())
    expect(loaded.getPageCount()).toBe(1)
  })

  it('直接复用宿主单文档多页 HTML（pages[0].html + 各页尺寸）且不重复渲染', async () => {
    const tpl: PrintTemplateData = {
      name: '宿主多页复用',
      paperSize: 'A4',
      orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      fonts: [{ family: 'TestFont', files: [{ url: 'https://cdn.example.com/test.ttf', weight: 400 }] }],
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [
        {
          id: 't1',
          type: 'text',
          options: { left: 10, top: 10, width: 80, height: 10, fontFamily: 'TestFont', formatter: 'TEMPLATE-FALLBACK' },
        },
      ],
    }

    const multiPageHostHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>
      <section class="print-page" style="width:210mm;height:297mm;position:relative;">
        <div data-element-id="p1" style="position:absolute;left:10mm;top:10mm;width:80mm;height:10mm;font-family:&quot;TestFont&quot;;font-size:12pt;">HOST-PAGE-1</div>
      </section>
      <section class="print-page" style="width:297mm;height:210mm;position:relative;">
        <div data-element-id="p2" style="position:absolute;left:10mm;top:10mm;width:80mm;height:10mm;font-family:&quot;TestFont&quot;;font-size:12pt;">HOST-PAGE-2</div>
      </section>
    </body></html>`

    const res = await exportToPdf(
      {
        pages: [
          { html: multiPageHostHtml, widthMm: 210, heightMm: 297 },
          { html: '', widthMm: 297, heightMm: 210 },
        ],
        template: tpl,
        printData: {},
      },
      { fontLoader: async () => DEMO_TTF_BYTES },
    )

    expect(res.pageCount).toBe(2)
    expect(res.pageSizesMm).toEqual([
      { widthMm: 210, heightMm: 297 },
      { widthMm: 297, heightMm: 210 },
    ])
    const loaded = await PDFDocument.load(await res.blob.arrayBuffer())
    expect(loaded.getPageCount()).toBe(2)
  })

  it('软换行：left 回退且 top 只差 2px 时也拆成两个 textLine（线性分支）', () => {
    const doc = new DOMParser().parseFromString(
      '<!DOCTYPE html><html><body><div id="t">ABCDEFGHIJKL</div></body></html>',
      'text/html',
    )
    const textNode = doc.getElementById('t')!.firstChild as Text
    installWrapRange(doc, textNode.nodeValue!.length, 8)

    const lines = extractTextLineBoxes(textNode, doc, { left: 10, top: 100, width: 120, height: 17 })
    expect(lines.map(l => l.text)).toEqual(['ABCDEFGH', 'IJKL'])
  })

  it('软换行：长文本二分分支也要按 left 回退截断', () => {
    const doc = new DOMParser().parseFromString(
      `<!DOCTYPE html><html><body><div id="t">${'A'.repeat(80)}</div></body></html>`,
      'text/html',
    )
    const textNode = doc.getElementById('t')!.firstChild as Text
    installWrapRange(doc, textNode.nodeValue!.length, 70)

    const lines = extractTextLineBoxes(textNode, doc, { left: 10, top: 100, width: 800, height: 17 })
    expect(lines.map(l => l.text.length)).toEqual([70, 10])
  })
})
