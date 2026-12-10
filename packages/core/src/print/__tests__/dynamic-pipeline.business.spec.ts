import { describe, expect, it } from 'vitest'
import { prepareDocument } from '../pipeline.js'
import { createDomHostRuntime } from '../dom-host-runtime.js'
import { EXECUTOR, createFakeDriverFactory } from './fake-driver.js'
import type { TemplateData } from '../../render/types.js'

function page(id: string, dynamic: Record<string, string> = { visible: 'urgent' }): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{ id, type: 'text', options: {
      left: 0, top: 0, width: 30, height: 12, formatter: id.toUpperCase(), dynamic,
    } }],
  }
}

function runtimeOf(ids: string[]) {
  const fake = createFakeDriverFactory({
    measurements: ids.map(id => ({ id, heightPx: 45 })),
  })
  return { fake, runtime: createDomHostRuntime(fake.factory, EXECUTOR) }
}

describe('A 方案批量、多页与兼容', () => {
  it('批量每份独立求值', async () => {
    const { runtime } = runtimeOf(['badge'])
    const result = await prepareDocument({
      templateJson: page('badge'),
      printData: [{ urgent: false }, { urgent: true }],
    }, runtime)
    expect(result.copies).toBe(2)
    expect(result.pageCount).toBe(2)
    expect((result.html.match(/BADGE/g) ?? [])).toHaveLength(1)
  })

  it('多页面模板每页独立求值', async () => {
    const { runtime } = runtimeOf(['first', 'second'])
    const result = await prepareDocument({
      templateJson: {
        pages: [
          page('first', { visible: 'showFirst' }),
          page('second', { visible: 'showSecond' }),
        ],
      },
      printData: { showFirst: false, showSecond: true },
    }, runtime)
    expect(result.pageCount).toBe(2)
    expect(result.html).not.toContain('FIRST')
    expect(result.html).toContain('SECOND')
  })

  it('全部元素隐藏时仍保留一张空白页', async () => {
    const { runtime } = runtimeOf([])
    const result = await prepareDocument({
      templateJson: page('badge', { visible: 'false' }), printData: {},
    }, runtime)
    expect(result.pageCount).toBe(1)
    expect(result.html).not.toContain('BADGE')
    expect(result.html).toContain('data-page="1"')
  })

  it('空 dynamic 对象不改变存量 HTML', async () => {
    const withDynamic = runtimeOf(['badge'])
    const withoutDynamic = runtimeOf(['badge'])
    const a = await prepareDocument({ templateJson: page('badge', {}), printData: {} }, withDynamic.runtime)
    const plain = page('badge')
    delete plain.elements[0]!.options.dynamic
    const b = await prepareDocument({ templateJson: plain, printData: {} }, withoutDynamic.runtime)
    expect(a.html).toBe(b.html)
  })

  it('动态 formatter 与几何属性进入最终 HTML', async () => {
    const { runtime } = runtimeOf(['badge'])
    const tpl = page('badge', {
      formatter: "'{name}'", left: '5', top: '6', width: '70', height: '8',
      color: "'#d0021b'", fontSize: '18',
    })
    const result = await prepareDocument({ templateJson: tpl, printData: { name: '甲' } }, runtime)
    expect(result.html).toContain('left:5mm')
    expect(result.html).toContain('top:6mm')
    expect(result.html).toContain('width:70mm')
    expect(result.html).toContain('height:8mm')
    expect(result.html).toContain('color:#d0021b')
    expect(result.html).toContain('font-size:18pt')
    expect(result.html).toContain('>甲</div>')
  })

  it('页眉页脚动态显隐进入最终 HTML', async () => {
    const { runtime } = runtimeOf([])
    const tpl = page('badge', { visible: 'false' })
    tpl.header = { height: 10, elements: [{
      id: 'header', type: 'text', options: {
        left: 0, top: 0, width: 30, height: 8, formatter: 'HEADER', dynamic: { visible: 'showHeader' },
      },
    }] }
    tpl.footer = { height: 10, elements: [{
      id: 'footer', type: 'text', options: {
        left: 0, top: 0, width: 30, height: 8, formatter: 'FOOTER', dynamic: { visible: 'showFooter' },
      },
    }] }
    const result = await prepareDocument({
      templateJson: tpl, printData: { showHeader: false, showFooter: true },
    }, runtime)
    expect(result.html).not.toContain('HEADER')
    expect(result.html).toContain('FOOTER')
  })
})
