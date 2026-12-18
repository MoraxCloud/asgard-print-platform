// 端到端：cell / htmlDiv 经真实绑定 + 出纸管线，验证递归渲染链与三端共用逻辑。

import { describe, expect, it, afterEach } from 'vitest'
import { bindData } from './data-binder.js'
import { generateHtml } from './html-generator.js'
import {
  ensureBuiltinContainerPlugins,
  resetBuiltinContainerPlugins,
} from '../designer/plugins/builtin-containers.js'

// 真实管线（prepareSingleWithSession）在 bindData 前注册内置容器插件，测试需对齐同一步骤。
ensureBuiltinContainerPlugins()
afterEach(() => {
  // 每个用例后复位；下一次渲染 generateHtml 也会幂等重注册。
  resetBuiltinContainerPlugins()
  ensureBuiltinContainerPlugins()
})

const text = (id: string, formatter: string) => ({
  id, type: 'text',
  options: { left: 1, top: 1, width: 30, height: 6, formatter },
})

function render(elements: any[], data: Record<string, any> = {}): string {
  const tpl = {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements,
  }
  const bound = bindData(tpl as any, data as any)
  return generateHtml(bound, [], undefined, { isMeasurementPass: true })
}

describe('cell 端到端渲染', () => {
  it('静态 cell：多个子元素绑定后出图', () => {
    const html = render([{
      id: 'c1', type: 'cell',
      options: { left: 10, top: 10, width: 80, height: 20, direction: 'row', columns: 2, children: [text('t1', '{name}'), text('t2', '固定')] },
    }], { name: '甲' })
    expect(html).toContain('print-cell-layer')
    expect(html).toContain('甲')
    expect(html).toContain('固定')
  })

  it('静态 cell：子元素按自身 left/top 绝对定位，不被流式排布覆盖', () => {
    const html = render([{
      id: 'c4', type: 'cell',
      options: {
        left: 10, top: 10, width: 80, height: 20, direction: 'row', columns: 2, gapX: 1,
        children: [
          { id: 't1', type: 'text', options: { left: 5, top: 2, width: 30, height: 6, formatter: '甲' } },
          { id: 't2', type: 'text', options: { left: 20, top: 10, width: 30, height: 6, formatter: '乙' } },
        ],
      },
    }])
    expect(html).toContain('left:5mm;top:2mm;width:30mm;height:6mm;')
    expect(html).toContain('left:20mm;top:10mm;width:30mm;height:6mm;')
    expect(html).toContain('>甲<')
    expect(html).toContain('>乙<')
  })

  it('循环 cell：按列表逐项出图（横/纵由 direction 决定）', () => {
    const html = render([{
      id: 'c2', type: 'cell',
      options: {
        left: 10, top: 10, width: 80, height: 30,
        dataSource: 'items', direction: 'column',
        itemWidth: 40, itemHeight: 8, gapX: 1, gapY: 1, wrap: true,
        children: [text('t1', '{name}')],
      },
    }], { items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] })
    expect((html.match(/print-cell-item/g) ?? []).length).toBe(3)
    expect(html).toContain('>A<')
    expect(html).toContain('>B<')
    expect(html).toContain('>C<')
    // 项内子元素坐标相对本项，不叠加格位 left，避免第二项被裁掉
    const second = html.slice(html.indexOf('print-cell-item', html.indexOf('print-cell-item') + 1))
    expect(second).toContain('left:1mm;top:1mm;width:30mm;height:6mm;')
  })

  it('嵌套 cell：深度 2 的 cell 内 cell 递归出图', () => {
    const html = render([{
      id: 'outer', type: 'cell',
      options: {
        left: 10, top: 10, width: 80, height: 30, direction: 'column',
        children: [{
          id: 'inner', type: 'cell',
          options: { left: 0, top: 0, width: 40, height: 10, direction: 'row', columns: 1, children: [text('deep', '深层内容')] },
        }],
      },
    }])
    expect(html).toContain('深层内容')
    expect((html.match(/print-cell-layer/g) ?? []).length).toBeGreaterThanOrEqual(2)
  })

  it('无数据：固定列数×行数占位空项仍出图', () => {
    const html = render([{
      id: 'c3', type: 'cell',
      options: {
        left: 10, top: 10, width: 80, height: 30,
        dataSource: 'items', direction: 'row',
        itemWidth: 20, itemHeight: 8, gapX: 1, gapY: 1, wrap: true,
        fixedColumns: 3, fixedRows: 2, children: [text('t1', '{name}')],
      },
    }], { items: [] })
    expect((html.match(/print-cell-item/g) ?? []).length).toBe(6)
  })
})

describe('htmlDiv 端到端渲染', () => {
  it('HTML 盒子：formatter 求值后作为 div 内容原样注入', () => {
    const html = render([{
      id: 'h1', type: 'htmlDiv',
      options: { left: 10, top: 10, width: 60, height: 0, formatter: '<p>{name}</p>' },
    }], { name: '张三' })
    expect(html).toContain('print-html-div')
    expect(html).toContain('<p>张三</p>')
    expect(html).toContain('height:auto')
  })
})
