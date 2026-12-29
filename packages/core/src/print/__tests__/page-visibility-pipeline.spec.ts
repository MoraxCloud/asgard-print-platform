import { describe, expect, it } from 'vitest'
import { prepareDocument, renderPdf } from '../pipeline.js'
import { createDomHostRuntime } from '../dom-host-runtime.js'
import { EXECUTOR, createFakeDriverFactory } from './fake-driver.js'
import type { FakeDriverOptions } from './fake-driver.js'
import type { TemplateData } from '../../render/types.js'
import type { PrintJob } from '../types.js'

function baseTemplate(overrides: Partial<TemplateData> = {}): TemplateData {
  return {
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [{ id: 'a', type: 'text', options: { left: 0, top: 0, width: 50, height: 10, formatter: '{prescNo}' } }],
    ...overrides,
  } as TemplateData
}

function runtimeOf(options: FakeDriverOptions = {}) {
  const fake = createFakeDriverFactory(options)
  return { fake, runtime: createDomHostRuntime(fake.factory, EXECUTOR) }
}

const keyRule = {
  id: 'page-key-elements',
  when: {
    logic: 'and' as const,
    conditions: [
      { field: 'prescNo', op: 'empty' as const },
      { field: 'patientName', op: 'empty' as const },
    ],
  },
  set: { visible: false },
}

describe('页面关键元素规则：单模板与流式物理页', () => {
  it('关键元素全部缺失时整页隐藏且不测量；全部有值正常出纸', async () => {
    const hidden = runtimeOf()
    await expect(prepareDocument(
      { templateJson: baseTemplate({ rules: [keyRule] }), printData: { prescNo: '', patientName: '' } },
      hidden.runtime,
    )).rejects.toMatchObject({ code: 'NO_PRINTABLE_PAGE' })
    expect(hidden.fake.calls).not.toContain('evaluate:readMeasurements')

    const visible = runtimeOf({ measurements: [{ id: 'a', heightPx: 38 }] })
    const result = await prepareDocument(
      { templateJson: baseTemplate({ rules: [keyRule] }), printData: { prescNo: 'P-001', patientName: '' } },
      visible.runtime,
    )
    expect(result.pageCount).toBe(1)
    expect(result.html).toContain('P-001')
  })

  it('renderPdf 同一规则：全隐藏时不生成 PDF，有值时正常返回字节', async () => {
    const hidden = runtimeOf()
    await expect(renderPdf(
      { templateJson: baseTemplate({ rules: [keyRule] }), printData: {} },
      hidden.runtime,
    )).rejects.toMatchObject({ code: 'NO_PRINTABLE_PAGE' })
    expect(hidden.fake.calls).not.toContain('pdf')

    const visible = runtimeOf({ measurements: [{ id: 'a', heightPx: 38 }], pdfBytes: new Uint8Array([9, 8]) })
    const result = await renderPdf(
      { templateJson: baseTemplate({ rules: [keyRule] }), printData: { patientName: '张三' } },
      visible.runtime,
    )
    expect(Array.from(result.pdf)).toEqual([9, 8])
    expect(result.prepared.pageCount).toBe(1)
  })

  it('流式多物理页按 pageIndex 隐藏后重排页码，页眉页脚只随可见页输出', async () => {
    const elements = ['E1', 'E2', 'E3', 'E4', 'E5'].map((label, i) => ({
      id: `e${i + 1}`,
      type: 'text' as const,
      options: { left: 0, top: i * 110, width: 50, height: 100, formatter: label },
    }))
    const footer = {
      height: 8,
      elements: [{ id: 'pg', type: 'pageNumber' as const, options: { left: 0, top: 0, width: 50, height: 6, testData: '{pageIndex}/{totalPages}' } }],
    }
    const header = {
      height: 8,
      elements: [{ id: 'hd', type: 'text' as const, options: { left: 0, top: 0, width: 50, height: 6, formatter: 'HEADER' } }],
    }
    const { runtime } = runtimeOf({ measurements: elements.map(el => ({ id: el.id, heightPx: 378 })) })
    const tpl = baseTemplate({
      elements,
      header,
      footer,
      rules: [{ when: { field: 'pageIndex', op: 'eq', value: 2 }, set: { visible: false } }],
    })
    const result = await prepareDocument({ templateJson: tpl, printData: {} }, runtime)
    expect(result.pageCount).toBe(2)
    expect(result.pageLayouts.map(p => p.pageIndex)).toEqual([0, 1])
    expect(result.html.match(/<section class="print-page/g)).toHaveLength(2)
    expect(result.html.match(/HEADER/g)).toHaveLength(2)
    expect(result.html).toContain('>1/2</div>')
    expect(result.html).toContain('>2/2</div>')
    expect(result.html).not.toContain('>1/3</div>')
    expect(result.html).not.toContain('>2/3</div>')
    expect(result.html).not.toContain('data-page="3"')
  })
})

describe('批量、拼版与多页面零页语义', () => {
  it('批量单模板跳过无可见页的份，仅保留有效份；全部隐藏抛错', async () => {
    const { runtime } = runtimeOf({ measurements: [{ id: 'a', heightPx: 38 }] })
    const result = await prepareDocument({
      templateJson: baseTemplate({ rules: [keyRule] }),
      printData: [
        { prescNo: '', patientName: '' },
        { prescNo: 'P-2', patientName: '李四' },
        { prescNo: '', patientName: '' },
      ],
    }, runtime)
    expect(result.copies).toBe(1)
    expect(result.pageCount).toBe(1)
    expect(result.copyPaperMm).toHaveLength(1)
    expect(result.html).toContain('P-2')
    expect(result.html.match(/class="print-copy"/g)).toHaveLength(1)

    await expect(prepareDocument({
      templateJson: baseTemplate({ rules: [keyRule] }),
      printData: [{}, { prescNo: '', patientName: '' }],
    }, runtimeOf().runtime)).rejects.toMatchObject({ code: 'NO_PRINTABLE_PAGE' })
  })

  it('拼版跳过无可见页的份，剩余标签按实际张数出纸', async () => {
    const tiling = {
      enabled: true,
      columns: 2,
      gapX: 2,
      gapY: 2,
      sheetPaperSize: 'A4' as const,
      sheetMargin: { top: 10, right: 10, bottom: 10, left: 10 },
    }
    const template = baseTemplate({
      paperSize: 'CUSTOM',
      customWidth: 70,
      customHeight: 40,
      margins: { top: 3, right: 3, bottom: 3, left: 3 },
      tiling,
      elements: [{ id: 'a', type: 'text', options: { left: 0, top: 0, width: 50, height: 10, formatter: '{title}' } }],
      rules: [{ when: { field: 'skip', op: 'eq', value: true }, set: { visible: false } }],
    } as Partial<TemplateData>)
    const { runtime } = runtimeOf({ measurements: [{ id: 'a', heightPx: 10 }] })
    const result = await prepareDocument({
      templateJson: template,
      printData: [{ title: 'A', skip: true }, { title: 'B', skip: false }],
    }, runtime)
    expect(result.copies).toBe(1)
    expect(result.pageCount).toBe(1)
    expect(result.html).toContain('B')
    expect(result.html).not.toContain('>A<')

    await expect(prepareDocument({
      templateJson: template,
      printData: [{ title: 'A', skip: true }],
    }, runtimeOf({ measurements: [{ id: 'a', heightPx: 10 }] }).runtime)).rejects.toMatchObject({ code: 'NO_PRINTABLE_PAGE' })
  })

  it('批量多页面模板跳过全隐藏份，多页脚注与总数按可见页计算', async () => {
    const makePage = (name: string, text: string, extra: Partial<TemplateData> = {}): TemplateData => baseTemplate({
      name,
      elements: [{ id: text, type: 'text', options: { left: 0, top: 0, width: 50, height: 10, formatter: text } }],
      footer: {
        height: 8,
        elements: [{ id: 'pg', type: 'pageNumber', options: { left: 0, top: 0, width: 50, height: 6, testData: '{pageIndex}/{totalPages}' } }],
      },
      ...extra,
    })
    const pages = [
      makePage('封面', 'COVER', { rules: [{ when: { field: 'showCover', op: 'eq', value: false }, set: { visible: false } }] }),
      makePage('内容', 'BODY', { rules: [{ when: { field: 'hideBody', op: 'eq', value: true }, set: { visible: false } }] }),
    ]
    const { runtime } = runtimeOf({ measurements: [{ id: 'COVER', heightPx: 38 }, { id: 'BODY', heightPx: 38 }] })
    const result = await prepareDocument({
      templateJson: { version: 1 as const, pages },
      printData: [{ showCover: false, hideBody: true }, { showCover: true, hideBody: false }],
    }, runtime)
    expect(result.copies).toBe(1)
    expect(result.pageCount).toBe(2)
    expect(result.pageLayouts).toHaveLength(2)
    expect(result.html.match(/data-element-id="COVER"/g)).toHaveLength(1)
    expect(result.html).toContain('BODY')
    expect(result.html).toContain('>1/2</div>')
    expect(result.html).toContain('>2/2</div>')
    expect(result.html).toContain('.mt-1.print-page {')

    await expect(prepareDocument({
      templateJson: { version: 1 as const, pages },
      printData: [{ showCover: false, hideBody: true }],
    }, runtimeOf({ measurements: [{ id: 'COVER', heightPx: 38 }, { id: 'BODY', heightPx: 38 }] }).runtime))
      .rejects.toMatchObject({ code: 'NO_PRINTABLE_PAGE' })
  })

  it('多页面模板存在页码依赖规则时按候选物理页总数求值', async () => {
    const makePage = (name: string, id: string, extra: Partial<TemplateData> = {}): TemplateData => baseTemplate({
      name,
      elements: [{ id, type: 'text', options: { left: 0, top: 0, width: 50, height: 10, formatter: id } }],
      ...extra,
    })
    const pages = [
      makePage('第一页', 'P1'),
      makePage('第二页', 'P2', { rules: [{ when: { field: 'pageIndex', op: 'eq', value: 2 }, set: { visible: false } }] }),
      makePage('第三页', 'P3'),
    ]
    const { runtime } = runtimeOf({ measurements: [{ id: 'P1', heightPx: 38 }, { id: 'P2', heightPx: 38 }, { id: 'P3', heightPx: 38 }] })
    const result = await prepareDocument({ templateJson: { version: 1 as const, pages }, printData: {} }, runtime)
    expect(result.pageCount).toBe(2)
    expect(result.html).toContain('P1')
    expect(result.html).not.toContain('P2')
    expect(result.html).toContain('P3')
    expect(result.html).toContain('data-page="2"')
  })

  it('表格续页切片按物理页过滤：保留其余切片与 repeatHeader，不重新分页', async () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ name: `R${i + 1}` }))
    const rowHeightsPx = Array.from({ length: 13 }, () => 50 * 3.7795275591)
    const tblTemplate = baseTemplate({
      elements: [{
        id: 'tbl',
        type: 'table',
        tablePagination: { enabled: true },
        options: {
          left: 0, top: 0, width: 100, height: 450,
          tableColWidths: [100], tableMode: 'dynamic',
          fields: [{ text: 'items', dataSource: 'items' }],
          tableRows: [
            { id: 'rh', type: 'header', height: 50, repeatOnPage: true, cells: [{ id: 'h1', formatter: 'HDR' }] },
            { id: 'rd', type: 'data', height: 50, cells: [{ id: 'c1', formatter: '{name}' }] },
          ],
        },
      } as any],
      rules: [{ when: { field: 'pageIndex', op: 'eq', value: 2 }, set: { visible: false } }],
    })
    const fake = createFakeDriverFactory({
      measurements: [{ id: 'tbl', heightPx: rowHeightsPx.reduce((a, b) => a + b, 0), rowHeightsPx }],
    })
    const result = await prepareDocument({
      templateJson: tblTemplate,
      printData: { items },
    }, createDomHostRuntime(fake.factory, EXECUTOR))
    const fullFake = createFakeDriverFactory({
      measurements: [{ id: 'tbl', heightPx: rowHeightsPx.reduce((a, b) => a + b, 0), rowHeightsPx }],
    })
    const fullTpl = baseTemplate({ elements: tblTemplate.elements })
    const full = await prepareDocument({
      templateJson: fullTpl,
      printData: { items },
    }, createDomHostRuntime(fullFake.factory, EXECUTOR))
    expect(full.pageCount).toBeGreaterThanOrEqual(3)
    expect(result.pageCount).toBe(full.pageCount - 1)
    const slices = result.pageLayouts.map(p => p.sections.find(s => s.type === 'table-slice')!)
    expect(slices[0]).toMatchObject({ startRow: 0 })
    expect(slices[1]!.startRow).toBeGreaterThan(slices[0]!.startRow)
    expect(slices[1]!.repeatHeader).toBe(true)
    expect(result.html).toContain('HDR')
    // 被隐藏的是中间物理页（R5–R8）：这些行整页丢弃，其余切片与续页表头保留
    expect(result.html).not.toContain('>R5<')
    expect(result.html).not.toContain('>R8<')
    expect(result.html).toContain('>R9<')
    expect(result.html).toContain('>R12<')
  })

  it('无页面规则与空规则数组输出一致，元素级全隐藏仍保留空白页', async () => {
    const tpl = baseTemplate()
    const a = await prepareDocument({ templateJson: tpl }, runtimeOf({ measurements: [{ id: 'a', heightPx: 38 }] }).runtime)
    const b = await prepareDocument({ templateJson: { ...tpl, rules: [] } }, runtimeOf({ measurements: [{ id: 'a', heightPx: 38 }] }).runtime)
    expect(b.html).toBe(a.html)

    const elementHidden = baseTemplate({
      elements: [{ id: 'a', type: 'text', options: {
        left: 0, top: 0, width: 50, height: 10, formatter: 'HIDDEN', dynamic: { visible: 'false' },
      } }],
    })
    const result = await prepareDocument({ templateJson: elementHidden }, runtimeOf().runtime)
    expect(result.pageCount).toBe(1)
    expect(result.html).not.toContain('HIDDEN')
    expect(result.html).toContain('data-page="1"')
  })
})
