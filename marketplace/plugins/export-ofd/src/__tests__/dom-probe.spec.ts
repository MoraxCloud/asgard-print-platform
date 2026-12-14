// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import type { PrintTemplateData } from '@worm-print-platform/core'
import { OfdFontValidationError, exportToOfd, probeDocument, parseSvgVector, toCharAdvancesMm } from '../index.js'
import { extractTextLineBoxes, mountHiddenIframe } from '../dom-probe.js'
import type { OfdExportWarning } from '../types.js'

const FAKE_TTF = new Uint8Array([0, 1, 0, 0, 1, 2, 3, 4])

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

describe('export-ofd DOM 探测与严格字体校验 (happy-dom)', () => {
  it('未声明字体时抛出 OfdFontValidationError(FONT_UNDECLARED) 阻断导出', async () => {
    const tpl: PrintTemplateData = {
      name: '缺字体模板',
      paperSize: 'A5',
      orientation: 'landscape',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [
        { id: 't1', type: 'text', options: { left: 10, top: 10, width: 50, height: 10, formatter: 'Hello', fontFamily: 'Undeclared' } },
      ],
    }
    await expect(exportToOfd({ pages: [], template: tpl, printData: {} })).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(OfdFontValidationError)
      return (err as OfdFontValidationError).issues.some(i => i.code === 'FONT_UNDECLARED')
    })
  })

  it('图表元素发 CHART_UNSUPPORTED 告警、保留 SVG 输出且同一元素只告警一次', () => {
    const page = `
      <section class="print-page" style="width:100mm;height:60mm;position:relative;">
        <div data-element-id="chart-1" style="position:absolute;left:5mm;top:5mm;width:40mm;height:20mm;">
          <div class="echarts-canvas-element" style="width:40mm;height:20mm;">
            <svg viewBox="0 0 40 20" style="width:40mm;height:20mm;"><path d="M0 0 L10 10" fill="#000"/></svg>
          </div>
        </div>
      </section>`
    const doc = new DOMParser().parseFromString(
      `<!DOCTYPE html><html><body>${page}${page}</body></html>`,
      'text/html',
    )

    const warnings: Array<{ code: string; elementId?: string }> = []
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

  it('parseSvgVector 继承 <g translate + fill> 并解析 <text> 实体', () => {
    const parsed = parseSvgVector(
      `<svg viewBox="0 0 120 40"><g transform="translate(8, 2)" fill="#112233"><rect x="0" y="0" width="4" height="20"/><text style="font: 10px &quot;TestFont&quot;" text-anchor="middle" x="50" y="34">A&amp;B</text></g></svg>`,
    )
    expect(parsed).not.toBeNull()
    expect(parsed!.rects[0]).toEqual({ x: 8, y: 2, width: 4, height: 20, fill: '#112233' })
    expect(parsed!.texts[0]).toMatchObject({ x: 58, y: 36, text: 'A&B', fontFamily: 'TestFont', fill: '#112233' })
  })

  it('直接复用宿主多页 HTML（pages[0].html + 各页尺寸）探测并生成标准矢量 OFD', async () => {
    const tpl: PrintTemplateData = {
      name: '宿主HTML直出OFD',
      paperSize: 'A5',
      orientation: 'landscape',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      fonts: [{ family: 'TestFont', files: [{ url: 'https://cdn.example.com/test.ttf', weight: 400 }] }],
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [
        { id: 't1', type: 'text', options: { left: 10, top: 10, width: 60, height: 10, fontFamily: 'TestFont', formatter: 'TEMPLATE' } },
      ],
    }

    const hostHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>
      <section class="print-page" style="width:210mm;height:148mm;position:relative;">
        <div data-element-id="t1" style="position:absolute;left:10mm;top:10mm;width:60mm;height:10mm;font-family:&quot;TestFont&quot;;font-size:12pt;box-shadow:0 2px 4px #000;">宿主第一页</div>
        <div data-element-id="bc1" style="position:absolute;left:10mm;top:30mm;width:50mm;height:15mm;font-family:&quot;TestFont&quot;;">
          <svg viewBox="0 0 100 30" style="width:50mm;height:15mm;"><g transform="translate(5, 0)" fill="#000000"><rect x="0" y="0" width="4" height="20"/><text style="font: 8px TestFont" text-anchor="middle" x="45" y="28">BAR-001</text></g></svg>
        </div>
      </section>
      <section class="print-page" style="width:210mm;height:148mm;position:relative;">
        <div data-element-id="t2" style="position:absolute;left:10mm;top:10mm;width:60mm;height:10mm;font-family:&quot;TestFont&quot;;font-size:12pt;">宿主第二页</div>
      </section>
    </body></html>`

    const res = await exportToOfd(
      {
        pages: [
          { html: hostHtml, widthMm: 210, heightMm: 148 },
          { html: '', widthMm: 210, heightMm: 148 },
        ],
        template: tpl,
        printData: {},
      },
      { fontLoader: async () => FAKE_TTF },
    )

    expect(res.pageCount).toBe(2)
    expect(res.warnings.some(w => w.code === 'UNSUPPORTED_STYLE')).toBe(true)

    const files = unzipSync(new Uint8Array(await res.blob.arrayBuffer()))
    const page0 = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    const page1 = strFromU8(files['Doc_0/Pages/Page_1/Content.xml']!)
    expect(page0).toContain('宿主第一页')
    expect(page0).toContain('BAR-001')
    expect(page0).toContain('<ofd:PathObject')
    expect(page1).toContain('宿主第二页')
    // 文字必须带 DeltaX：缺省时主流阅读器按零步进绘制，多字符会叠成一团
    const deltaMatch = page0.match(/<ofd:TextCode[^>]*DeltaX="([^"]+)"/)
    expect(deltaMatch).not.toBeNull()
    expect(deltaMatch![1]!.split(' ')).toHaveLength('宿主第一页'.length - 1)
    expect(strFromU8(files['Doc_0/PublicRes.xml']!)).toContain('TestFont')
  })

  it('出纸转子：在设计稿坐标系内探测并记录角度/尺寸，探测后恢复转子 transform', () => {
    const doc = new DOMParser().parseFromString(
      `<!DOCTYPE html><html><body>
        <section class="print-page" style="width:210mm;height:297mm;position:relative;">
          <div class="print-page-rotor print-page-rotor-90" style="position:absolute;top:0;left:0;width:297mm;height:210mm;padding:0;box-sizing:border-box;transform:translate(210mm, 0mm) rotate(90deg);transform-origin:0 0;">
            <div data-element-id="rot-cell" style="position:absolute;left:10mm;top:20mm;width:40mm;height:10mm;background-color:#eef2f7;">转子单元格</div>
          </div>
        </section>
      </body></html>`,
      'text/html',
    )

    const pages = probeDocument(doc, { pagePaperMm: [{ widthMm: 210, heightMm: 297 }] })
    expect(pages[0]!.rotor).toEqual({ angle: 90, designWidthMm: 297, designHeightMm: 210 })
    const rect = pages[0]!.commands.find(c => c.kind === 'rect')
    // 量测落在设计稿坐标（10,20），而非转子变换后的包围盒；且不再逐元素重复旋转
    expect(rect?.xMm).toBeCloseTo(10, 1)
    expect(rect?.yMm).toBeCloseTo(20, 1)
    expect(rect?.kind === 'rect' && rect.rotationDeg).toBeUndefined()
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

  it('probeDocument 优先按 .print-sheet 切页', () => {
    const doc = new DOMParser().parseFromString(
      `<!DOCTYPE html><html><body><div class="print-sheet" style="width:210mm;height:297mm;"><section class="print-page"><div data-element-id="a" style="width:20mm;height:10mm;">S1</div></section></div></body></html>`,
      'text/html',
    )
    const pages = probeDocument(doc)
    expect(pages).toHaveLength(1)
    expect(pages[0]!.widthMm).toBeCloseTo(210, 1)
  })

  it('probeDocument 用字符级 Range 测量输出逐字符步进，供文本 DeltaX 使用', () => {
    const doc = new DOMParser().parseFromString(
      `<!DOCTYPE html><html><body><section class="print-page" style="width:210mm;height:297mm;position:relative;"><div data-element-id="t1" style="font-size:12pt;">甲乙丙</div></section></body></html>`,
      'text/html',
    )
    // happy-dom 的 Range 恒返回零矩形，这里用「每个字符固定 10px 步进」替代真实排版
    const CHAR_PX = 10
    const installFakeRange = (target: Document) => {
      let start = 0
      let end = 0
      target.createRange = (() => ({
        setStart: (_node: Node, offset: number) => { start = offset },
        setEnd: (_node: Node, offset: number) => { end = offset },
        selectNodeContents: (node: Node) => { start = 0; end = (node.nodeValue ?? '').length },
        getBoundingClientRect: () => {
          const left = start * CHAR_PX
          const width = (end - start) * CHAR_PX
          return { left, top: 0, width, height: 16, right: left + width, bottom: 16, x: left, y: 0 } as DOMRect
        },
      })) as unknown as Document['createRange']
    }
    installFakeRange(doc)

    const pages = probeDocument(doc)
    const textLine = pages[0]!.commands.find(c => c.kind === 'textLine')
    expect(textLine?.kind).toBe('textLine')
    if (textLine?.kind !== 'textLine') throw new Error('未探测到文本行')
    expect(textLine.text).toBe('甲乙丙')
    // 10px = 2.6458mm，步进数为「字符数 - 1」
    expect(textLine.charAdvancesMm).toHaveLength(2)
    expect(textLine.charAdvancesMm![0]).toBeCloseTo(2.6458, 3)
    expect(textLine.charAdvancesMm![1]).toBeCloseTo(2.6458, 3)
  })

  it('软换行：left 回退且 top 只差 2px 时拆成两个 textLine，且所有步进为正（线性分支）', () => {
    const doc = new DOMParser().parseFromString(
      '<!DOCTYPE html><html><body><section class="print-page" style="width:210mm;height:297mm;position:relative;"><div data-element-id="t1" style="font-size:12pt;">ABCDEFGHIJKL</div></section></body></html>',
      'text/html',
    )
    const textNode = doc.querySelector('[data-element-id="t1"]')!.firstChild as Text
    installWrapRange(doc, textNode.nodeValue!.length, 8)

    const warnings: OfdExportWarning[] = []
    const pages = probeDocument(doc, { emitWarning: w => warnings.push(w) })
    const texts = pages[0]!.commands.filter(c => c.kind === 'textLine')
    expect(texts.map(c => (c.kind === 'textLine' ? c.text : ''))).toEqual(['ABCDEFGH', 'IJKL'])
    for (const cmd of texts) {
      if (cmd.kind !== 'textLine') continue
      expect(cmd.charAdvancesMm).toBeDefined()
      expect(cmd.charAdvancesMm!.every(step => step > 0)).toBe(true)
    }
    expect(warnings.some(w => w.code === 'DELTA_X_FALLBACK')).toBe(false)
  })

  it('软换行：长文本二分分支也按 left 回退截断', () => {
    const doc = new DOMParser().parseFromString(
      `<!DOCTYPE html><html><body><div id="t">${'A'.repeat(80)}</div></body></html>`,
      'text/html',
    )
    const textNode = doc.getElementById('t')!.firstChild as Text
    installWrapRange(doc, textNode.nodeValue!.length, 70)

    const lines = extractTextLineBoxes(textNode, doc, { left: 10, top: 100, width: 800, height: 17 })
    expect(lines.map(l => l.text.length)).toEqual([70, 10])
  })

  it('toCharAdvancesMm：非正步回退到相邻正步进中位数且发出一次告警', () => {
    let calls = 0
    const advances = toCharAdvancesMm([0, 10, 5, 15], 12, () => { calls++ })
    // 10px=2.6458mm，-5px 用相邻正步 10px 的中位数替换
    expect(advances).toHaveLength(3)
    expect(advances!.every(step => step > 0)).toBe(true)
    expect(advances![0]).toBeCloseTo(2.6458, 3)
    expect(advances![1]).toBeCloseTo(2.6458, 3)
    expect(calls).toBe(1)

    // 没有正步时按字号估计，绝不输出 0
    let fallbackCalls = 0
    const allBad = toCharAdvancesMm([0, 0, 0, 0], 12, () => { fallbackCalls++ })
    expect(allBad).toHaveLength(3)
    expect(allBad!.every(step => Math.abs(step - 3.175) < 1e-6)).toBe(true)
    expect(fallbackCalls).toBe(1)
  })
})
