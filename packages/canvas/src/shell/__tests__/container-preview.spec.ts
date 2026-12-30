// @vitest-environment happy-dom
// 容器循环预览：默认展示第一条真实数据、切换预览项、模板模式与数据缺失回退。
import { beforeEach, describe, expect, it } from 'vitest'
import type { ElementType, PrintElementData } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { CONTAINER_PREVIEW_TEMPLATE } from '../controls'
import { renderDesignElement } from '../elements'
import { setLocale } from '@worm-print-platform/core/i18n'

beforeEach(() => setLocale('zh-CN'))

function ctxOf(store: DesignerStore, overrides: Partial<ShellCtx> = {}): ShellCtx {
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  return {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
    ...overrides,
  }
}

/** 一个绑定 {items} 的 div，子文本使用 {name}；宿主数据由 data 注入。 */
function setup(data: Array<Record<string, unknown>>) {
  const store = new DesignerStore()
  const div = store.addElement('div' as ElementType, {
    left: 0, top: 0, width: 100, height: 20, dataSource: '{items}',
    children: [{
      id: 'child-text', type: 'text',
      printElementType: { type: 'text', title: '文本' },
      options: { left: 0, top: 0, width: 80, height: 6, formatter: '{name}' },
    }],
  })
  const ctx = ctxOf(store)
  ctx.host.designData = data
  return { store, ctx, div }
}

function pathOf(divId: string) {
  return { rootId: divId, steps: [] as never[] }
}

/** 渲染整页画布中的 div 子树，返回文本内容。 */
function canvasText(store: DesignerStore, ctx: ShellCtx, divId: string): string {
  const div = store.elements.find(e => e.id === divId)!
  const host = document.createElement('div')
  render(renderDesignElement(ctx, div, false, pathOf(divId), '0') as any, host)
  return host.textContent ?? ''
}

const DATA = [{ items: [{ name: '牛' }, { name: '猪' }] }]

describe('容器循环预览', () => {
  it('未设置预览项时默认绑定第一条数据，不显示 {name} 占位', () => {
    const { store, ctx, div } = setup(DATA)
    expect(ctx.state.containerPreviewIndex?.has(div.id) ?? false).toBe(false)
    expect(canvasText(store, ctx, div.id)).toContain('牛')
    expect(canvasText(store, ctx, div.id)).not.toContain('{name}')
  })

  it('切换预览项后画布绑定对应条目，显式模板模式回退占位', () => {
    const { store, ctx, div } = setup(DATA)
    ctx.state.containerPreviewIndex = new Map([[div.id, 1]])
    expect(canvasText(store, ctx, div.id)).toContain('猪')
    ctx.state.containerPreviewIndex.set(div.id, CONTAINER_PREVIEW_TEMPLATE)
    expect(canvasText(store, ctx, div.id)).toContain('{name}')
  })

  it('空数组、字段缺失或非数组时回退原文占位', () => {
    for (const data of [[{ items: [] }], [{}], [{ items: '牛' }]]) {
      const { store, ctx, div } = setup(data)
      expect(canvasText(store, ctx, div.id)).toContain('{name}')
    }
  })

  it('预览绑定只作用于渲染克隆，不改写模板 JSON', () => {
    const { store, ctx, div } = setup(DATA)
    ctx.state.containerPreviewIndex = new Map([[div.id, 1]])
    expect(canvasText(store, ctx, div.id)).toContain('猪')
    const stored = store.elements.find(e => e.id === div.id)!
    expect(stored.options.dataSource).toBe('{items}')
    expect((stored.options.children as Array<{ options: { formatter: string } }>)[0].options.formatter).toBe('{name}')
  })

  it('重排容器顺序后预览项仍按元素 id 保持，不跟随位置串值', () => {
    const store = new DesignerStore()
    const child = (id: string, top: number): PrintElementData => ({
      id, type: 'div' as ElementType,
      printElementType: { type: 'div', title: '布局容器' },
      options: {
        left: 0, top, width: 100, height: 20, dataSource: '{items}',
        children: [{
          id: `${id}-text`, type: 'text' as ElementType,
          printElementType: { type: 'text', title: '文本' },
          options: { left: 0, top: 0, width: 80, height: 6, formatter: '{name}' },
        }],
      },
    })
    const parent = store.addElement('div' as ElementType, {
      left: 0, top: 0, width: 100, height: 60,
      children: [child('preview-a', 0), child('preview-b', 25)],
    })
    const ctx = ctxOf(store)
    ctx.host.designData = DATA
    ctx.state.containerPreviewIndex = new Map([['preview-a', 1], ['preview-b', 0]])
    expect(canvasText(store, ctx, parent.id)).toContain('猪牛')
    // 同列表重排：把 B 移到 A 前面
    const moved = store.moveElementTo(
      { rootId: parent.id, steps: [{ relation: 'children', id: 'preview-b' }] },
      { rootId: parent.id, steps: [] },
      0,
    )
    expect(moved).not.toBeNull()
    expect(canvasText(store, ctx, parent.id)).toContain('牛猪')
    expect(ctx.state.containerPreviewIndex!.get('preview-a')).toBe(1)
    expect(ctx.state.containerPreviewIndex!.get('preview-b')).toBe(0)
  })

  it('循环预览含嵌套表格时只展示当前预览组的一张表格，切换预览项后换组', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, {
      left: 0, top: 0, width: 160, height: 60, dataSource: '{groups}',
      children: [{
        id: 'nested-table', type: 'table' as ElementType,
        printElementType: { type: 'table', title: '表格' },
        options: {
          left: 0, top: 0, width: 70, height: 20,
          tableColWidths: [40, 30],
          tableRows: [
            { id: 'h', type: 'header', height: 6, cells: [{ id: 'h0', formatter: '名称' }, { id: 'h1', formatter: '数量' }] },
            { id: 'd', type: 'data', height: 6, cells: [{ id: 'd0', formatter: '{title}' }, { id: 'd1', formatter: '{code}' }] },
          ],
        },
      }],
    })
    const ctx = ctxOf(store)
    ctx.host.designData = [{ groups: [
      { title: '第一组', code: 'A1' },
      { title: '第二组', code: 'B1' },
    ] }]
    const host = document.createElement('div')
    render(renderDesignElement(ctx, div, false, pathOf(div.id), '0') as any, host)
    let tables = [...host.querySelectorAll<HTMLElement>('[data-el-id="nested-table"]')]
    expect(tables).toHaveLength(1)
    expect(tables[0]!.textContent).toContain('第一组')
    expect(tables[0]!.textContent).not.toContain('第二组')
    expect(tables[0]!.querySelector('[data-element-path-key]')).not.toBeNull()

    // 切到第 2 组时仍只展示一张表，内容换成对应组
    ctx.state.containerPreviewIndex = new Map([[div.id, 1]])
    const host2 = document.createElement('div')
    render(renderDesignElement(ctx, div, false, pathOf(div.id), '0') as any, host2)
    tables = [...host2.querySelectorAll<HTMLElement>('[data-el-id="nested-table"]')]
    expect(tables).toHaveLength(1)
    expect(tables[0]!.textContent).toContain('第二组')
    expect(tables[0]!.textContent).not.toContain('第一组')
    expect(tables[0]!.querySelector('[data-element-path-key]')).not.toBeNull()
  })

  function setupNestedTablePreview() {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, {
      left: 0, top: 0, width: 160, height: 80, dataSource: '{groups}',
      children: [{
        id: 'nested-table', type: 'table' as ElementType,
        printElementType: { type: 'table', title: '表格' },
        options: {
          left: 0, top: 0, width: 140, height: 40,
          dataSource: '{lines}',
          tableColWidths: [40, 30, 60],
          tableRows: [
            { id: 'h', type: 'header', height: 6, cells: [{ id: 'h0', formatter: '名称' }, { id: 'h1', formatter: '数量' }, { id: 'h2', formatter: '路径引用' }] },
            { id: 'd', type: 'data', height: 6, cells: [
              { id: 'd0', formatter: '{name}' },
              { id: 'd1', formatter: '{qty}' },
              { id: 'd2', formatter: '', children: [{ id: 'in-text', type: 'text', printElementType: { type: 'text', title: '文本' }, options: { left: 0, top: 0, width: 50, height: 5, formatter: '{lines.name}' } }] },
            ] },
            { id: 's', type: 'subtotal', height: 6, cells: [{ id: 's0', formatter: '小计 {SUM(qty)}', colspan: 3 }] },
          ],
        },
      }],
    })
    const ctx = ctxOf(store)
    ctx.host.designData = [{ groups: [
      { name: '外层组名甲', qty: 999, lines: [{ name: '苹果', qty: 2 }, { name: '香蕉', qty: 3 }] },
      { name: '外层组名乙', qty: 888, lines: [{ name: '橙子', qty: 5 }] },
    ] }]
    return { store, ctx, div }
  }

  it('循环预览只渲染预览组的嵌套表格，明细行按自身 dataSource 首条样例绑定且不展开行数', () => {
    const { ctx, div } = setupNestedTablePreview()
    const host = document.createElement('div')
    render(renderDesignElement(ctx, div, false, pathOf(div.id), '0') as any, host)
    const tables = [...host.querySelectorAll<HTMLElement>('[data-el-id="nested-table"]')]
    expect(tables).toHaveLength(1)
    // 保持单行 data 模板结构，不按明细数组展开多行
    expect(tables[0]!.querySelectorAll('tbody tr')).toHaveLength(3)

    const firstText = tables[0]!.textContent ?? ''
    expect(firstText).toContain('苹果')
    expect(firstText).not.toContain('外层组名甲')
    expect(firstText).not.toContain('{name}')
    expect(firstText).not.toContain('{qty}')
    expect(firstText).not.toContain('香蕉')
    expect(firstText).toContain('小计 5')

    // 切换到第 2 组后仍只有一张表，明细上下文跟随预览组变化
    ctx.state.containerPreviewIndex = new Map([[div.id, 1]])
    const secondHost = document.createElement('div')
    render(renderDesignElement(ctx, div, false, pathOf(div.id), '0') as any, secondHost)
    const secondTables = [...secondHost.querySelectorAll<HTMLElement>('[data-el-id="nested-table"]')]
    expect(secondTables).toHaveLength(1)
    const secondText = secondTables[0]!.textContent ?? ''
    expect(secondText).toContain('橙子')
    expect(secondText).not.toContain('苹果')
    expect(secondText).not.toContain('香蕉')
    expect(secondText).toContain('小计 5')
  })

  it('循环预览中明细数据源为空时保留占位原文不崩溃，模板预览模式不插值', () => {
    const { ctx, div } = setupNestedTablePreview()
    ctx.host.designData = [{ groups: [{ name: '空组', lines: [] }] }]
    const host = document.createElement('div')
    render(renderDesignElement(ctx, div, false, pathOf(div.id), '0') as any, host)
    const tables = host.querySelectorAll<HTMLElement>('[data-el-id="nested-table"]')
    expect(tables.length).toBe(1)
    expect(tables[0]!.querySelectorAll('tbody tr')).toHaveLength(3)
    expect(tables[0]!.textContent).toContain('{name}')

    ctx.state.containerPreviewIndex = new Map([[div.id, CONTAINER_PREVIEW_TEMPLATE]])
    const tplHost = document.createElement('div')
    render(renderDesignElement(ctx, div, false, pathOf(div.id), '0') as any, tplHost)
    const tplTable = tplHost.querySelector<HTMLElement>('[data-el-id="nested-table"]')
    expect(tplTable).not.toBeNull()
    expect(tplTable!.textContent).toContain('{name}')
    expect(tplTable!.textContent).not.toContain('苹果')
  })
})
