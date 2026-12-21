import { describe, expect, it } from 'vitest'
import { generateHtml } from './html-generator.js'
import { bindData } from './data-binder.js'
import type { PageLayout, TemplateData } from './types.js'

function checkboxTemplate(options: Record<string, unknown>): TemplateData {
  return {
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [{
      id: 'cb-1',
      type: 'checkboxLabel',
      options: { left: 0, top: 0, width: 3.5, height: 3.5, ...options },
    }],
  } as unknown as TemplateData
}

const layout: PageLayout[] = [{
  pageIndex: 0,
  sections: [{ elementId: 'cb-1', type: 'element', renderTop: 0 }],
}]

function html(options: Record<string, unknown>): string {
  return generateHtml(checkboxTemplate(options), layout, {})
}

/** 取带 class 的起始标签，便于断言“边框落在哪一层” */
function openingTag(out: string, className: string): string {
  const match = out.match(new RegExp(`<div class="${className}"[^>]*>`))
  if (!match) throw new Error(`没有 .${className}`)
  return match[0]
}

describe('复选框出纸：checked 表达式绑定', () => {
  it('表达式在绑定阶段按当前行数据求值，缺字段按假', () => {
    const tpl = checkboxTemplate({ checked: '{isVaccinated}' })
    const bound = bindData(tpl, { isVaccinated: 'Y' })
    expect((bound.elements![0]!.options as Record<string, unknown>).checked).toBe('Y')
    expect(generateHtml(bound, layout, { isVaccinated: 'Y' })).toContain('<path')

    const missing = bindData(tpl, {})
    expect((missing.elements![0]!.options as Record<string, unknown>).checked).toBe('')
    expect(generateHtml(missing, layout, {})).not.toContain('<svg')
  })
})

describe('复选框出纸：纯方框模式（标签为空）', () => {
  it('空标签时方框铺满元素盒：边框、圆角、背景与勾都在最外层', () => {
    const out = html({
      checked: true, formatter: '', width: 6, height: 3.5,
      boxBorderWidth: 0.75, boxBorderColor: '#333', checkboxRadius: 1, backgroundColor: '#ff0000',
      checkedPadding: 0.6, checkedLineWidth: 0.6,
    })
    const outer = openingTag(out, 'print-element')
    expect(outer).toContain('border:0.75pt solid #333')
    expect(outer).toContain('border-radius:1mm')
    expect(outer).toContain('background-color:#ff0000')
    expect(out).not.toContain('print-checkbox-box')
    expect(out).toContain('<path d="M 20 55 L 42 76 L 80 26"')
    expect(out).toContain('stroke="#333333"')
    expect(out).toMatch(/stroke-width="[\d.]+"/)
    expect(out).toContain('stroke-linecap="round"')
    expect(out).not.toContain('<polyline')
    expect(out).not.toContain('<line')
  })

  it('纯空白也算空标签，走纯方框模式', () => {
    const out = html({ checked: true, formatter: '   ' })
    expect(openingTag(out, 'print-element')).toContain('border:0.75pt solid #333')
    expect(out).not.toContain('print-checkbox-box')
  })

  it('未勾选时仍有方框，但不输出 SVG', () => {
    const out = html({ checked: false, formatter: '' })
    expect(openingTag(out, 'print-element')).toContain('border:0.75pt solid #333')
    expect(out).not.toContain('<svg')
  })

  it('cross 与 fill 分别输出叉点集和实心 rect', () => {
    const cross = html({ checked: true, formatter: '', checkedStyle: 'cross' })
    expect(cross).toContain('<path d="M 25 25 L 75 75 M 75 25 L 25 75"')
    const fill = html({ checked: true, formatter: '', checkedStyle: 'fill', checkedColor: '#ff0000' })
    expect(fill).toContain('<rect x="0" y="0" width="100" height="100" fill="#ff0000"')
    expect(fill).not.toContain('<path')
  })

  it('boxBorderStyle none 不输出 border，但背景色仍由本分支输出', () => {
    const out = html({ checked: true, formatter: '', boxBorderStyle: 'none', boxBorderWidth: 0.75, backgroundColor: '#00ff00' })
    expect(out).not.toMatch(/[;"]border:/)
    expect(out).toContain('background-color:#00ff00')
    expect(out).toContain('<path')
  })

  it('内边距吃掉整格时只画框不画勾', () => {
    const out = html({ checked: true, formatter: '', width: 1, height: 1, checkedPadding: 0.6 })
    expect(openingTag(out, 'print-element')).toContain('border:0.75pt solid #333')
    expect(out).not.toContain('<svg')
  })
})

describe('复选框出纸：复合模式（标签非空）', () => {
  it('标签非空时边框只在内层方框，外层只铺背景', () => {
    const out = html({
      checked: true, formatter: '签名', width: 20, height: 3.5,
      backgroundColor: '#eeeeee', boxBorderColor: '#123456',
    })
    expect(openingTag(out, 'print-element')).not.toContain('border:')
    expect(openingTag(out, 'print-element')).toContain('background-color:#eeeeee')
    expect(openingTag(out, 'print-checkbox-box')).toContain('border:0.75pt solid #123456')
  })

  it('标签与方框按 labelGap 留间距', () => {
    const out = html({ checked: true, formatter: '签名', width: 20, labelGap: 1.5 })
    expect(out).toContain('margin-left:1.5mm')
    expect(out).toContain('签名')
  })

  it('labelPosition right 时标签在前、方框在后', () => {
    const out = html({ checked: true, formatter: '签名', width: 20, labelPosition: 'right' })
    expect(out.indexOf('签名')).toBeLessThan(out.indexOf('<svg'))
    expect(out).toContain('margin-right:1.5mm')
  })
})

describe('复选框出纸：方框尺寸策略', () => {
  it('不写新字段时沿用容器高度，存量模板逐字不变', () => {
    const out = html({ checked: true, formatter: '签名', width: 20, height: 8 })
    expect(openingTag(out, 'print-checkbox-box')).toContain('width:8mm;height:8mm')
  })

  it('跟随字号时边长按 pt 换算，且垂直居中由外层 flex 承担', () => {
    const out = html({
      checked: true, formatter: '签名', width: 20, height: 8,
      checkboxSizeMode: 'fontSize', fontSize: 10,
    })
    expect(openingTag(out, 'print-checkbox-box')).toContain('width:3.528mm;height:3.528mm')
    expect(openingTag(out, 'print-element')).toContain('align-items:center')
  })

  it('显式 mm 优先于跟随字号，并扣进标签可用宽度', () => {
    const out = html({
      checked: true, formatter: '签名', width: 20, height: 8,
      checkboxSizeMode: 'fontSize', fontSize: 10, checkboxSize: 5, labelGap: 1.5,
    })
    expect(openingTag(out, 'print-checkbox-box')).toContain('width:5mm;height:5mm')
    expect(out).toContain('flex:1;min-width:0;')
  })

  it('显式边长超过容器高度时收窄到高度，不溢出纸面', () => {
    const out = html({ checked: true, formatter: '签名', width: 20, height: 8, checkboxSize: 30 })
    expect(openingTag(out, 'print-checkbox-box')).toContain('width:8mm;height:8mm')
  })

  it('容器高而窄时边长按高度放行（上限是高度，不是短边）', () => {
    const out = html({ checked: true, formatter: '签名', width: 5, height: 12, checkboxSize: 10 })
    expect(openingTag(out, 'print-checkbox-box')).toContain('width:10mm;height:10mm')
  })

  it('纯方框模式填了显式边长才下沉一层正方形，边框跟着方框走', () => {
    const out = html({
      checked: true, formatter: '', width: 12, height: 6,
      checkboxSize: 4, boxBorderWidth: 0.75, boxBorderColor: '#333', backgroundColor: '#ff0000',
    })
    const outer = openingTag(out, 'print-element')
    expect(outer).toContain('background-color:#ff0000')
    expect(outer).not.toContain('border:0.75pt')
    expect(out).toMatch(/<div style="width:4mm;height:4mm[^"]*border:0\.75pt solid #333/)
  })

  it('纯方框模式未改尺寸时仍是元素盒铺满，不新增包装层', () => {
    const out = html({ checked: true, formatter: '', width: 12, height: 6, boxBorderWidth: 0.75 })
    expect(openingTag(out, 'print-element')).toContain('border:0.75pt solid #333')
    expect(out.match(/<div style=/g)).toBeNull()
  })

  it('标签落字体：字号/字重/颜色进标签样式，勾选框同步按字号取边长', () => {
    const out = html({
      checked: true, formatter: '签名', width: 20, height: 12,
      checkboxSizeMode: 'fontSize', fontSize: 14, fontWeight: 'bold', color: '#00aa00',
    })
    expect(out).toContain('font-size:14pt')
    expect(out).toContain('font-weight:bold')
    expect(out).toContain('color:#00aa00')
    expect(openingTag(out, 'print-checkbox-box')).toContain('width:4.939mm;height:4.939mm')
  })
})

describe('复选框出纸：存量边框迁移后外观不变', () => {
  it('bindData 把旧 borderWidth/borderStyle/borderColor 迁到 boxBorder*，纯方框出纸逐字同旧口径', () => {
    const tpl = checkboxTemplate({
      checked: true, formatter: '', width: 6, height: 3.5,
      borderWidth: 1, borderStyle: 'dashed', borderColor: '#ff0000', checkboxRadius: 1,
    })
    const bound = bindData(tpl, {})
    const opts = bound.elements![0]!.options as Record<string, unknown>
    expect(opts).toMatchObject({ boxBorderWidth: 1, boxBorderStyle: 'dashed', boxBorderColor: '#ff0000' })
    expect(opts).not.toHaveProperty('borderWidth')
    const outer = openingTag(generateHtml(bound, layout, {}), 'print-element')
    expect(outer).toContain('border:1pt dashed #ff0000')
    expect(outer).toContain('border-radius:1mm')
  })

  it('迁移幂等：绑定两次结果一致', () => {
    const tpl = checkboxTemplate({ formatter: '', borderWidth: 0.75, borderColor: '#333' })
    const once = bindData(tpl, {})
    const twice = bindData(once, {})
    expect(twice.elements![0]!.options).toEqual(once.elements![0]!.options)
  })
})

describe('复选框出纸：元素边框与文本同口径', () => {
  it('复合模式 borderWidth 画在外层元素盒，方框仍走默认方框边框', () => {
    const out = html({ checked: true, formatter: '签名', width: 20, borderWidth: 1, borderColor: '#0000ff' })
    expect(openingTag(out, 'print-element')).toContain('border:1pt solid #0000ff')
    expect(openingTag(out, 'print-checkbox-box')).toContain('border:0.75pt solid #333')
  })

  it('纯方框模式带元素边框时下沉内层正方形，两圈边框各归其位', () => {
    const out = html({ checked: true, formatter: '', width: 12, height: 6, borderWidth: 1 })
    const outer = openingTag(out, 'print-element')
    expect(outer).toContain('border:1pt solid #000')
    expect(out).toMatch(/<div style="width:6mm;height:6mm[^"]*border:0\.75pt solid #333/)
  })

  it('分边 borders 落外层，与文本同一判据', () => {
    const out = html({
      checked: true, formatter: '签名', width: 20,
      borders: { bottom: { width: 0.5, style: 'dashed', color: '#f00' } },
    })
    expect(openingTag(out, 'print-element')).toContain('border-bottom:0.5pt dashed #f00')
  })

  it('boxBackgroundColor 画方框背景，backgroundColor 画元素背景，标签不铺背景', () => {
    const out = html({
      checked: true, formatter: '签名', width: 20,
      boxBackgroundColor: '#00ff00', backgroundColor: '#eeeeee',
    })
    expect(openingTag(out, 'print-element')).toContain('background-color:#eeeeee')
    expect(openingTag(out, 'print-checkbox-box')).toContain('background-color:#00ff00')
    expect(openingTag(out, 'print-checkbox-label-text')).not.toContain('background-color')
  })
})

describe('复选框出纸：标签文本属性与文本同口径', () => {
  it('未写 verticalAlign 时标签缺省垂直居中（存量外观）', () => {
    const out = html({ checked: true, formatter: '签名', width: 20 })
    expect(openingTag(out, 'print-checkbox-label-text')).toContain('align-items:center')
  })

  it('textAlign/verticalAlign 显式配置生效', () => {
    const out = html({ checked: true, formatter: '签名', width: 20, textAlign: 'right', verticalAlign: 'bottom' })
    const label = openingTag(out, 'print-checkbox-label-text')
    expect(label).toContain('text-align:right')
    expect(label).toContain('align-items:flex-end')
    expect(label).toContain('justify-content:flex-end')
  })

  it('wordWrap:false 单行截断，keepLineBreaks 保留换行', () => {
    const nowrap = html({ checked: true, formatter: '签名', width: 20, wordWrap: false })
    expect(openingTag(nowrap, 'print-checkbox-label-text')).toContain('white-space:nowrap')
    const pre = html({ checked: true, formatter: '签名', width: 20, keepLineBreaks: true })
    expect(openingTag(pre, 'print-checkbox-label-text')).toContain('white-space:pre-wrap')
  })

  it('textFit shrink 标记落在标签 div 而非外层 flex 容器', () => {
    const out = html({ checked: true, formatter: '签名', width: 20, textFit: 'shrink', fontSize: 10 })
    expect(openingTag(out, 'print-checkbox-label-text')).toContain('data-fit="shrink" data-fit-key="cb-1"')
    expect(openingTag(out, 'print-element')).not.toContain('data-fit=')
  })

  it('textFit autoHeight 被定高档降为 clip：不放开裁剪、高度仍写死', () => {
    const out = html({ checked: true, formatter: '签名', width: 20, height: 8, textFit: 'autoHeight' })
    expect(out).not.toContain('overflow:visible')
    expect(out).not.toContain('data-fit=')
    expect(openingTag(out, 'print-element')).toContain('height:8mm')
  })
})
