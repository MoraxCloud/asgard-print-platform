// @vitest-environment happy-dom
// 容器嵌套的属性台作用域与内置 div/cell 属性组：
// ① 嵌套选中时属性台按 resolveSelection 的元素出组，而不是恒显示根元素；
// ② 布局容器（div）与区块（cell）内置属性组齐全。
import { describe, expect, it } from 'vitest'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'

function ctxOf(store: DesignerStore): ShellCtx {
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  return {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
  }
}

function paint(ctx: ShellCtx): HTMLElement {
  const host = document.createElement('div')
  render(renderPropertyPanel(ctx), host)
  return host
}

function paintDiv(options: Record<string, unknown> = {}): HTMLElement {
  const store = new DesignerStore()
  const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 40, ...options })
  store.selectOne(div.id)
  return paint(ctxOf(store))
}

function layoutFields(host: HTMLElement): Map<string, HTMLElement> {
  const group = [...host.querySelectorAll<HTMLElement>('.property-group')]
    .find(el => el.querySelector('.group-title')?.textContent?.trim() === '布局容器设置')
  if (!group) throw new Error('未找到布局容器设置分组')
  const fields = new Map<string, HTMLElement>()
  for (const field of group.querySelectorAll<HTMLElement>('.pd-field')) {
    const label = field.querySelector('.pd-label-t')?.textContent?.trim() ?? ''
    if (label) fields.set(label, field)
  }
  return fields
}

function addCellWithText(store: DesignerStore) {
  const layout = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
  const rootPath: ElementPath = { rootId: layout.id, steps: [] }
  const text = store.addNestedElement(rootPath, { type: 'text', dropPoint: { x: 10, y: 10 } })!
  text.options.formatter = 'NESTED'
  const childPath: ElementPath = { rootId: layout.id, steps: [{ relation: 'children', id: text.id }] }
  store.setNestedSelection(childPath)
  return { layout, text, childPath }
}

describe('容器嵌套属性台（内置 div / cell）', () => {
  it('嵌套选中：属性台按嵌套元素解析内容绑定', () => {
    const store = new DesignerStore()
    addCellWithText(store)
    const host = paint(ctxOf(store))
    const input = host.querySelector<HTMLInputElement>('[data-focus-key="bind:options.formatter"]')
    expect(input, '嵌套 text 的内容绑定应出现在属性台').not.toBeNull()
    expect(input!.value).toBe('NESTED')
  })

  it('布局容器（div）：内置属性组渲染分页模式、排列方向、数据源、固定占位与溢出', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    store.selectOne(div.id)
    const host = paint(ctxOf(store))
    const text = host.textContent ?? ''
    for (const label of ['布局容器设置', '分页模式', '排列方向', '数据源', '固定占位列数', '固定占位行数', '溢出处理']) {
      expect(text, `缺少 ${label}`).toContain(label)
    }
  })

  it('区块（cell）：内置属性组渲染块内排布、自适应宽度与内边距', () => {
    const store = new DesignerStore()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 60, height: 20 })
    store.selectOne(cell.id)
    const host = paint(ctxOf(store))
    const text = host.textContent ?? ''
    for (const label of ['区块设置', '块内排布', '自适应宽度', '内边距 (mm)']) {
      expect(text, `缺少 ${label}`).toContain(label)
    }
  })

  it('布局容器设置：每种条件组合下的每个字段都带帮助图标与文案', () => {
    const cases: Array<{ name: string; options: Record<string, unknown>; labels: string[] }> = [
      {
        name: '固定外框、横向流式',
        options: {},
        labels: [
          '分页模式', '排列方向', '列数（0=流式）', '横向间距 (mm)', '纵向间距 (mm)', '垂直对齐', '水平对齐',
          '自动换行', '固定占位列数', '固定占位行数', '内边距 (mm)', '溢出处理',
        ],
      },
      {
        name: '固定列位、未开启跨列',
        options: { columns: 3 },
        labels: [
          '分页模式', '排列方向', '列数（0=流式）', '横向间距 (mm)', '纵向间距 (mm)', '垂直对齐', '水平对齐',
          '内容超宽跨列', '固定占位列数', '固定占位行数', '内边距 (mm)', '溢出处理',
        ],
      },
      {
        name: '固定列位、开启跨列',
        options: { columns: 3, autoSpan: true, maxSpan: 3 },
        labels: [
          '分页模式', '排列方向', '列数（0=流式）', '横向间距 (mm)', '纵向间距 (mm)', '垂直对齐', '水平对齐',
          '内容超宽跨列', '最大跨列', '固定占位列数', '固定占位行数', '内边距 (mm)', '溢出处理',
        ],
      },
      {
        name: '动态分页、横向流式',
        options: { paginationMode: 'dynamic' },
        labels: [
          '分页模式', '排列方向', '列数（0=流式）', '横向间距 (mm)', '纵向间距 (mm)', '垂直对齐', '水平对齐',
          '自动换行', '内边距 (mm)', '溢出处理',
        ],
      },
      {
        name: '固定外框、纵向',
        options: { direction: 'column' },
        labels: [
          '分页模式', '排列方向', '横向间距 (mm)', '纵向间距 (mm)', '垂直对齐', '水平对齐',
          '固定占位列数', '固定占位行数', '内边距 (mm)', '溢出处理',
        ],
      },
    ]
    const allLabels = new Set<string>()
    for (const testCase of cases) {
      const fields = layoutFields(paintDiv(testCase.options))
      expect([...fields.keys()], testCase.name).toEqual(testCase.labels)
      for (const [label, field] of fields) {
        const helps = field.querySelectorAll<HTMLElement>('.pd-help[data-tip]')
        expect(helps.length, `${testCase.name}：${label} 应只有一个帮助图标`).toBe(1)
        expect(helps[0]!.dataset.tip?.trim(), `${testCase.name}：${label} 缺少说明`).toBeTruthy()
        allLabels.add(label)
      }
    }
    expect(allLabels.size).toBe(14)
    const tips = new Map<string, string>([...layoutFields(paintDiv({ columns: 3, autoSpan: true, maxSpan: 3 }))]
      .map(([label, field]): [string, string] => [
        label,
        field.querySelector<HTMLElement>('.pd-help[data-tip]')?.dataset.tip ?? '',
      ]))
    expect(tips.get('分页模式')).toContain('只在页面顶层生效')
    expect(tips.get('横向间距 (mm)')).toContain('相邻子项之间的水平留白')
    expect(tips.get('固定占位列数')).toContain('不会改变实际排布列数')
    expect(tips.get('溢出处理')).toContain('裁剪')
  })
})
