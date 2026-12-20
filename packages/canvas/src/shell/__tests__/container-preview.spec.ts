// @vitest-environment happy-dom
// 容器循环预览：默认展示第一条真实数据、切换预览项、模板模式与数据缺失回退。
import { beforeEach, describe, expect, it } from 'vitest'
import type { ElementType, PrintElementData } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { CONTAINER_PREVIEW_TEMPLATE } from '../controls'
import { containerDataGroup } from '../container-props'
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

function panelOf(ctx: ShellCtx, divId: string) {
  const div = ctx.store.elements.find(e => e.id === divId)!
  const host = document.createElement('div')
  render(containerDataGroup(ctx, { kind: 'div', path: pathOf(divId), element: div }) as any, host)
  return host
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

  it('属性台默认选中第 1 条，切换后 current value 与画布同步', () => {
    const { store, ctx, div } = setup(DATA)
    const select = () => panelOf(ctx, div.id).querySelector<HTMLSelectElement>('select.pd-select')!
    const currentName = () => panelOf(ctx, div.id)
      .querySelector('.container-field-row[data-field-key="name"] .container-field-value')?.textContent

    expect([...select().options].map(o => [o.value, o.hasAttribute('selected')])).toEqual([['all', false], ['0', true], ['1', false]])
    expect(currentName()).toBe('牛')

    // 注意：每次 select() 都是重新渲染的新节点，赋值与派发必须在同一个实例上。
    const second = select()
    second.value = '1'
    second.dispatchEvent(new Event('change'))
    expect(ctx.state.containerPreviewIndex?.get(div.id)).toBe(1)
    expect(currentName()).toBe('猪')
    expect(canvasText(store, ctx, div.id)).toContain('猪')

    const templateOption = select()
    templateOption.value = 'all'
    templateOption.dispatchEvent(new Event('change'))
    expect(ctx.state.containerPreviewIndex?.get(div.id)).toBe(CONTAINER_PREVIEW_TEMPLATE)
    expect(select().querySelector('option[value="all"]')!.hasAttribute('selected')).toBe(true)
    expect(canvasText(store, ctx, div.id)).toContain('{name}')
  })

  it('预览项按元素分别保存：切换选中其他容器再返回不串值', () => {
    const { store, ctx, div } = setup(DATA)
    const other = store.addElement('div' as ElementType, {
      left: 0, top: 40, width: 100, height: 20, dataSource: '{items}',
      children: [{
        id: 'other-text', type: 'text',
        printElementType: { type: 'text', title: '文本' },
        options: { left: 0, top: 0, width: 80, height: 6, formatter: '{name}' },
      }],
    })
    ctx.state.containerPreviewIndex = new Map([[div.id, 1]])
    // 另一个容器保持默认第 1 条（happy-dom 不更新 selectedIndex，这里断言 selected 属性）
    const selectedValue = (host: HTMLElement) =>
      [...host.querySelectorAll('option')].find(o => o.hasAttribute('selected'))?.value
    const otherSelect = () => panelOf(ctx, other.id).querySelector<HTMLSelectElement>('select.pd-select')!
    expect(selectedValue(otherSelect())).toBe('0')
    expect(canvasText(store, ctx, other.id)).toContain('牛')
    // 返回原容器：仍是第 2 条
    const back = panelOf(ctx, div.id).querySelector<HTMLSelectElement>('select.pd-select')!
    expect(selectedValue(back)).toBe('1')
    expect(canvasText(store, ctx, div.id)).toContain('猪')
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
})
