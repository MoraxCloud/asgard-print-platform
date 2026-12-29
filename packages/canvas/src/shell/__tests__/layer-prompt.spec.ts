// @vitest-environment happy-dom
// 图层面板选中行行内复制 AI 提示词：模板名称 + 图层 ID + 图层名，嵌套层附可读路径。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType, RuntimeElement } from '@worm-print-platform/core/designer'
import { definePrintDesigner } from '../../index.js'
import type { PrintDesignerElement } from '../../index.js'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { El } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { layersPane } from '../panels'

function frame() {
  return new Promise<void>(r => requestAnimationFrame(() => r()))
}

function el(id: string, type: ElementType, options: Record<string, unknown> = {}): RuntimeElement {
  return { id, printElementType: { type, title: type }, options } as unknown as RuntimeElement
}

function makeStore(name?: string): DesignerStore {
  const store = new DesignerStore()
  const nested = el('cb1', 'checkboxLabel', { title: '勾选框' })
  const cell = el('cell1', 'cell', { children: [nested] })
  const div = el('div1', 'div', { title: '布局容器', children: [cell] })
  store.loadTemplate({ elements: [div] } as never)
  store.templateData.name = name
  return store
}

/** 表格 table1：单元格 (0,1) 有嵌套文本，便于选中单元格中间节点。 */
function makeTableStore(name?: string): DesignerStore {
  const store = new DesignerStore()
  const nested = el('t-nested', 'text', { formatter: 'x' })
  const table = el('table1', 'table', {
    tableRows: [{ id: 'r0', type: 'data', height: 10, cells: [
      { id: 'c00', formatter: 'a' },
      { id: 'c01', formatter: 'b', children: [nested] },
    ] }],
    tableColWidths: [30, 30],
  })
  store.loadTemplate({ elements: [table] } as never)
  store.templateData.name = name
  return store
}

function makeState(expanded: string[] = []): ShellState {
  return {
    leftTab: 'layers', leftCollapsed: false, propTab: 'page', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
    expandedLayerPaths: new Set(expanded),
  }
}

function mount(store: DesignerStore, expanded: string[] = [], lang?: string) {
  const state = makeState(expanded)
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
    ...(lang ? { t: (key: string, params?: Record<string, string | number>) => {
      const table: Record<string, string> = {
        'panels.copyLayerPrompt': 'Copy AI prompt',
        'panels.layerPromptTemplate': 'Template name: {name}',
        'panels.layerPromptId': 'Layer ID: {id}',
        'panels.layerPromptName': 'Layer name: {name}',
        'panels.layerPromptPath': 'Layer path: {path}',
        'panels.layerPromptUntitled': 'Untitled template',
      }
      let text = table[key] ?? key
      for (const [k, v] of Object.entries(params ?? {})) text = text.replaceAll(`{${k}}`, String(v))
      return text
    } } : {}),
  }
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const draw = () => render(layersPane(ctx) as El, host)
  ctx.repaint = draw
  draw()
  return { host, ctx }
}

const nestedPath: ElementPath = {
  rootId: 'div1', steps: [{ relation: 'children', id: 'cell1' }, { relation: 'children', id: 'cb1' }],
}

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
let copied: string[]

beforeEach(() => {
  copied = []
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(async (text: string) => { copied.push(text) }) },
  })
})

afterEach(() => {
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard)
  else Reflect.deleteProperty(navigator, 'clipboard')
  document.body.replaceChildren()
  document.title = ''
})

async function flush(): Promise<void> {
  await new Promise<void>(resolve => setTimeout(resolve, 0))
}

describe('图层 AI 提示词复制', () => {
  it('选中带编号的图层时提示词与面包屑使用相同编号，英文实例走英文译文', async () => {
    const { setLocale } = await import('@worm-print-platform/core/i18n')
    const store = new DesignerStore({
      initialTemplate: { elements: [el('t1', 'text'), el('t2', 'text')] } as never,
    })
    store.templateData.name = '销售出库单'
    store.selectOne('t2')
    const { host } = mount(store)
    host.querySelector<HTMLElement>('[data-test="copy-layer-prompt"]')!.click()
    await flush()
    expect(copied).toEqual(['模板名称：销售出库单\n图层 ID：t2\n图层名称：文本 2'])

    setLocale('en')
    try {
      const enHost = mount(store).host
      expect(Array.from(enHost.querySelectorAll('.layer-name')).map(n => n.textContent))
        .toEqual(['Text 1', 'Text 2'])
      enHost.querySelector<HTMLElement>('[data-test="copy-layer-prompt"]')!.click()
      await flush()
      expect(copied[1]).toContain('Layer name: Text 2')
    } finally {
      setLocale('zh')
    }
  })

  it('仅在选中行显示复制按钮，点击复制模板名称、图层 ID 与图层名', async () => {
    const store = makeStore('销售出库单')
    store.selectOne('div1')
    const { host } = mount(store)
    const buttons = Array.from(host.querySelectorAll<HTMLElement>('[data-test="copy-layer-prompt"]'))
    expect(buttons.length).toBe(1)
    expect(buttons[0]!.closest('.layer-item')?.classList.contains('active')).toBe(true)
    buttons[0]!.click()
    await flush()
    expect(copied).toEqual(['模板名称：销售出库单\n图层 ID：div1\n图层名称：布局容器'])
  })

  it('未选中图层时不显示复制按钮', () => {
    const { host } = mount(makeStore('销售出库单'))
    expect(host.querySelector('[data-test="copy-layer-prompt"]')).toBeNull()
  })

  it('嵌套图层额外附带可读路径', async () => {
    const store = makeStore('销售出库单')
    store.setNestedSelection(nestedPath)
    const { host } = mount(store, [
      'div1', 'div1/children:cell1',
    ])
    const active = host.querySelector<HTMLElement>('.layer-child.active')
    const button = active?.querySelector<HTMLElement>('[data-test="copy-layer-prompt"]')
    expect(button).toBeTruthy()
    button!.click()
    await flush()
    const text = copied[0] ?? ''
    expect(text).toContain('图层 ID：cb1')
    expect(text).toContain('图层路径：')
    expect(text).toContain('布局容器')
    expect(text).toContain('勾选框')
  })

  it('复制成功后行内短暂显示「已复制」', async () => {
    const store = makeStore('销售出库单')
    store.selectOne('div1')
    const { host, ctx } = mount(store)
    host.querySelector<HTMLElement>('[data-test="copy-layer-prompt"]')!.click()
    await flush()
    expect(ctx.state.copiedLayerKey).toBe('div1')
    expect(host.querySelector('.active .copy-hint')?.textContent).toBe('已复制')
  })

  it('页面名为空时回退 document.title，再为空时用未命名模板', async () => {
    document.title = '宿主页面标题'
    const store = makeStore(undefined)
    store.selectOne('div1')
    mount(store).host.querySelector<HTMLElement>('[data-test="copy-layer-prompt"]')!.click()
    await flush()
    expect(copied[0]).toContain('模板名称：宿主页面标题')

    copied.length = 0
    document.title = ''
    const store2 = makeStore('  ')
    store2.selectOne('div1')
    mount(store2).host.querySelector<HTMLElement>('[data-test="copy-layer-prompt"]')!.click()
    await flush()
    expect(copied[0]).toContain('模板名称：未命名模板')
  })

  it('英文实例下按钮与提示词标签均为英文', async () => {
    const store = makeStore('Sales order')
    store.selectOne('div1')
    const { host } = mount(store, [], 'en-US')
    const button = host.querySelector<HTMLElement>('[data-test="copy-layer-prompt"]')!
    expect(button.getAttribute('data-tip')).toBe('Copy AI prompt\nTemplate name: Sales order\nLayer ID: div1\nLayer name: 布局容器')
    button.click()
    await flush()
    expect(copied[0]).toBe('Template name: Sales order\nLayer ID: div1\nLayer name: 布局容器')
  })

  it('表格单元格选中行也能复制：图层 ID 取单元格 id，名称与路径标明行列', async () => {
    const store = makeTableStore('销售出库单')
    const cellPath: ElementPath = { rootId: 'table1', steps: [{ relation: 'cell', row: 0, column: 1 }] }
    store.setNestedSelection(cellPath)
    const { host } = mount(store, [
      elementPathKey({ rootId: 'table1', steps: [] }),
      elementPathKey(cellPath),
    ])
    const active = host.querySelector<HTMLElement>('[data-layer-type="table-cell"].active')
    expect(active).toBeTruthy()
    const button = active!.querySelector<HTMLElement>('[data-test="copy-layer-prompt"]')
    expect(button).toBeTruthy()
    button!.click()
    await flush()
    expect(copied[0]).toContain('模板名称：销售出库单')
    expect(copied[0]).toContain('图层 ID：c01')
    expect(copied[0]).toContain('图层名称：单元格 (1,2)')
    expect(copied[0]).toContain('图层路径：表格 1 › 单元格(1,2)')
  })

  it('复制按钮的悬停提示走 data-tip，带出提示词内容且不残留原生 title', () => {
    const store = makeStore('销售出库单')
    store.selectOne('div1')
    const { host } = mount(store)
    const button = host.querySelector<HTMLElement>('[data-test="copy-layer-prompt"]')!
    expect(button.getAttribute('data-tip')).toBe(
      '复制 AI 提示词\n模板名称：销售出库单\n图层 ID：div1\n图层名称：布局容器',
    )
    expect(button.getAttribute('title')).toBeNull()
  })

  it('图层面板的提示由 JS 浮层显示（fixed 提示挂到 shadow root）', async () => {
    definePrintDesigner()
    const host = document.createElement('div')
    document.body.replaceChildren(host)
    const designer = document.createElement('print-designer') as PrintDesignerElement
    host.appendChild(designer)
    await frame()
    const store = (designer as unknown as { store: DesignerStore }).store
    store.addElement('div', { left: 10, top: 10, width: 40, height: 10 } as never)
    store.selectOne(store.elements[0]!.id)
    ;(designer as unknown as { state: { leftTab: string } }).state.leftTab = 'layers'
    ;(designer as unknown as { repaint(): void }).repaint()
    await frame()
    const shadow = designer.shadowRoot!
    const button = shadow.querySelector<HTMLElement>('[data-test="copy-layer-prompt"]')!
    expect(button).toBeTruthy()
    button.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await new Promise(r => setTimeout(r, 320))
    const tip = shadow.querySelector('.pd-hover-tip')
    expect(tip?.textContent).toBe(button.dataset.tip)
    expect(tip?.textContent).toContain('图层 ID：')
  })
})
