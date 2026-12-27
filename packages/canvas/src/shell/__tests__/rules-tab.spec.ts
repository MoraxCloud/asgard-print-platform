// @vitest-environment happy-dom
// 属性台页签收敛与独立「规则」页签：页签结构、目标解析与写回、空态、保留属性与搜索边界。
import { describe, expect, it } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { clear, render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'
import { tableCellGroup, tableRowGroup } from '../table-props'
import { searchProperties } from '@worm-print-platform/core/designer'
import type { ElementType } from '@worm-print-platform/core/designer'

function stubStorage() {
  const map = new Map<string, string>()
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => { map.set(k, String(v)) },
      removeItem: (k: string) => { map.delete(k) },
      clear: () => map.clear(),
    },
  })
}

interface MountOptions {
  elementType?: string
  options?: Record<string, unknown>
  propTab?: ShellState['propTab']
  props?: Record<string, unknown>
}

function mount(options: MountOptions = {}) {
  stubStorage()
  const store = new DesignerStore()
  const el = store.addElement((options.elementType ?? 'text') as ElementType, {
    left: 10, top: 10, width: 60, height: 20, formatter: '{amount}', ...options.options,
  } as never)
  store.selectOne(el.id)
  Object.assign(store.tableSelection ?? {}, {})
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: options.propTab ?? 'element',
    propCollapsed: false, openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => { clear(host); render(renderPropertyPanel(ctx), host) },
    fire: () => {}, showHelp: true, isEdit: false,
    host: { fonts: [], designData: [{ amount: -50, status: 'OVERDUE' }] },
  }
  render(renderPropertyPanel(ctx), host)
  const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('.prop-tabs .pd-tab-bar .pd-tab')]
  const pane = (key: string) => host.querySelector<HTMLElement>(`[data-pane="prop:${key}"]`)!
  return { store, el, state, host, ctx, tabs, pane, props: options.props }
}

function makeTable(rows: Record<string, unknown>[], colWidths = [40, 40]) {
  const store = new DesignerStore()
  const el = store.addElement('table', {
    left: 10, top: 10, width: 80, height: 40, tableColWidths: colWidths,
    tableRows: rows,
  } as never)
  store.selectOne(el.id)
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'rules', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => { clear(host); render(renderPropertyPanel(ctx), host) },
    fire: () => {}, showHelp: true, isEdit: false,
    host: { fonts: [], designData: [{ items: [{ amount: -10, urgent: true }] }] },
  }
  render(renderPropertyPanel(ctx), host)
  return { store, el, state, host, ctx, pane: (key: string) => host.querySelector<HTMLElement>(`[data-pane="prop:${key}"]`)! }
}

const FULL_NAMES = ['元素属性', '规则引擎', '页面属性']

describe('属性台页签结构与可访问性', () => {
  it('内置元素：可见两字短名、顺序与完整 title/aria-label 一一对应', () => {
    const { tabs } = mount()
    expect(tabs().map(b => b.textContent)).toEqual(['元素', '规则', '页面'])
    expect(tabs().map(b => b.title)).toEqual(FULL_NAMES)
    expect(tabs().map(b => b.getAttribute('aria-label'))).toEqual(FULL_NAMES)
    expect(tabs().map(b => b.getAttribute('role'))).toEqual(['tab', 'tab', 'tab'])
    expect(tabs().map(b => b.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false'])
    expect(tabs().map(b => b.getAttribute('aria-controls'))).toEqual([
      'pd-prop-pane-element', 'pd-prop-pane-rules', 'pd-prop-pane-page',
    ])
    expect(hostTabBarCount()).toBe(1)
  })

  function hostTabBarCount() {
    return document.querySelectorAll('.prop-tabs .pd-tab-bar').length
  }

  it('点击规则页签切换 aria-selected 与 active，pane 常驻并仅切 display', () => {
    const { tabs, pane, state } = mount()
    expect(pane('rules').style.display).toBe('none')
    tabs()[1]!.click()
    expect(state.propTab).toBe('rules')
    expect(tabs()[1]!.classList.contains('active')).toBe(true)
    expect(tabs()[1]!.getAttribute('aria-selected')).toBe('true')
    expect(tabs()[0]!.getAttribute('aria-selected')).toBe('false')
    expect(pane('element').style.display).toBe('none')
    expect(pane('rules').style.display).toBe('')
    expect(pane('page').style.display).toBe('none')
    expect(document.querySelectorAll('.prop-tabs .pd-tab-bar').length).toBe(1)
  })

  it('无选区时规则页签保持空态，不被无选区回落覆盖', () => {
    const { store, tabs, pane, state, ctx } = mount({ propTab: 'page' })
    store.resetSelection()
    ctx.repaint()
    expect(state.propTab).toBe('page')
    expect(tabs().map(b => b.textContent)).toEqual(['元素', '规则', '页面'])
    tabs()[1]!.click()
    expect(state.propTab).toBe('rules')
    store.emit(false)
    ctx.repaint()
    expect(state.propTab).toBe('rules')
    expect(pane('rules').querySelector('[data-rule-empty]')).not.toBeNull()
    expect(pane('rules').querySelector('.pd-rule-add')).toBeNull()
  })

  it('折叠再展开保留 st.propTab === "rules"', () => {
    const { tabs, host, state, ctx } = mount()
    tabs()[1]!.click()
    expect(state.propTab).toBe('rules')
    host.querySelector<HTMLButtonElement>('.collapse-btn')!.click()
    expect(state.propCollapsed).toBe(true)
    expect(state.propTab).toBe('rules')
    host.querySelector<HTMLButtonElement>('.pc-btn')!.click()
    expect(state.propCollapsed).toBe(false)
    expect(state.propTab).toBe('rules')
    expect(tabs()[1]!.classList.contains('active')).toBe(true)
    expect(ctx).toBeTruthy()
  })

  it('作用域作用域内隐藏页面页签，规则页签常驻', () => {
    const store = new DesignerStore()
    const container = store.addElement('div', { left: 10, top: 10, width: 80, height: 40 })
    const child = store.addElement('text', { left: 1, top: 1, width: 20, height: 10, formatter: '{amount}' })
    container.options.children = [child]
    store.setNestedSelection({ rootId: container.id, steps: [] })
    const state: ShellState = {
      leftTab: 'elements', leftCollapsed: false, propTab: 'rules', propCollapsed: false,
      openDd: null, collapsedGroups: new Set(), renamingPage: null,
    }
    const host = document.createElement('div')
    document.body.replaceChildren(host)
    const ctx: ShellCtx = {
      store, format: new FormatToolbar(store), state, repaint: () => {},
      fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
      scopePath: { rootId: container.id, steps: [] },
    }
    render(renderPropertyPanel(ctx), host)
    expect([...host.querySelectorAll('.prop-tabs .pd-tab')].map(b => b.textContent)).toEqual(['元素', '规则'])
    expect(host.querySelector('[data-pane="prop:rules"] [data-rule-empty]')).not.toBeNull()
  })
})

describe('规则页签目标解析与写回', () => {
  it('普通元素规则在规则页签写回 options.rules 并可撤销', () => {
    const { store, el, tabs, pane, state } = mount({ propTab: 'rules' })
    const rulesPane = pane('rules')
    expect(rulesPane.querySelector('[data-rule-target]')).not.toBeNull()
    expect(rulesPane.querySelector<HTMLButtonElement>('.pd-rule-add')).not.toBeNull()
    rulesPane.querySelector<HTMLButtonElement>('.pd-rule-add')!.click()
    expect(el.options.rules).toHaveLength(1)
    expect(el.options.rules![0]!.when).toBeDefined()
    expect(Object.keys(el.options.rules![0]!.set).length).toBeGreaterThan(0)
    store.undo()
    expect(store.elements[0]!.options.rules).toBeUndefined()
    // 元素页签不再出现规则入口
    expect(pane('element').querySelector('.pd-visual-rules')).toBeNull()
    expect(pane('element').querySelector('[data-prop-key="ad-logic"]')).toBeNull()
    // 切回元素再切规则时摘要与规则内容同步刷新
    tabs()[0]!.click()
    expect(state.propTab).toBe('element')
    tabs()[1]!.click()
    expect(pane('rules').querySelector('.pd-rule-card')).toBeNull()
  })

  it('整表（无单元格选区）在规则页签写回表格 options.rules', () => {
    const { store, el, pane } = makeTable([{
      type: 'data', id: 'r0', height: 10,
      cells: [{ id: 'c0', formatter: '{amount}' }, { id: 'c1', formatter: '{status}' }],
    }])
    expect(pane('rules').querySelector('[data-rule-target] .rule-target-code')?.textContent).toBe('options.rules')
    pane('rules').querySelector<HTMLButtonElement>('.pd-rule-add')!.click()
    expect(el.options.rules).toHaveLength(1)
    store.undo()
    expect(store.elements[0]!.options.rules).toBeUndefined()
  })

  it('单格选区写回 cell.rules；合并格按主格解析，并可撤销', () => {
    const { store, el, pane, ctx } = makeTable([
      { type: 'data', id: 'r0', height: 10, cells: [
        { id: 'c0', rowspan: 2, formatter: '{amount}' }, { id: 'c1', formatter: '{status}' },
      ] },
      { type: 'data', id: 'r1', height: 10, cells: [{ id: 'c1m', merged: true }] },
    ])
    store.setTableSelection({ elementId: el.id, r1: 1, c1: 0, r2: 1, c2: 0 })
    ctx.repaint()
    expect(pane('rules').querySelector('[data-rule-target] .rule-target-code')?.textContent).toBe('cell.rules')
    expect(pane('rules').querySelector('[data-rule-target] .rule-target-name')?.textContent).toContain('(1,1)')
    pane('rules').querySelector<HTMLButtonElement>('.pd-rule-add')!.click()
    expect(el.options.tableRows?.[0]?.cells[0]?.rules).toHaveLength(1)
    expect(el.options.tableRows?.[1]?.cells[0]?.rules).toBeUndefined()
    store.undo()
    expect(store.elements[0]!.options.tableRows?.[0]?.cells[0]?.rules).toBeUndefined()
  })

  it('整行选区写回 tableRows[i].rules；表格行/单元格旧位置不再有规则编辑器', () => {
    const { store, el, pane, ctx } = makeTable([{
      type: 'data', id: 'r0', height: 10,
      cells: [{ id: 'c0', formatter: '{amount}' }, { id: 'c1', formatter: '{status}' }],
    }])
    store.setTableSelection({ elementId: el.id, r1: 0, c1: 0, r2: 0, c2: 1 })
    ctx.repaint()
    expect(pane('rules').querySelector('[data-rule-target] .rule-target-code')?.textContent).toBe('tableRows[i].rules')
    pane('rules').querySelector<HTMLButtonElement>('.pd-rule-add')!.click()
    expect(el.options.tableRows?.[0]?.rules).toHaveLength(1)
    store.undo()
    expect(store.elements[0]!.options.tableRows?.[0]?.rules).toBeUndefined()

    const legacy = document.createElement('div')
    render(tableRowGroup(ctx as never, el), legacy)
    expect(legacy.querySelector('.pd-rule-add')).toBeNull()
    render(tableCellGroup(ctx as never, el), legacy)
    expect(legacy.querySelector('.pd-rule-add')).toBeNull()
  })
})

describe('规则页签不可写空态', () => {
  function expectNoWritableControls(rulesPane: HTMLElement) {
    expect(rulesPane.querySelector('[data-rule-empty]')).not.toBeNull()
    expect(rulesPane.querySelector('[data-rule-target]')).toBeNull()
    expect(rulesPane.querySelector('.pd-visual-rules')).toBeNull()
    expect(rulesPane.querySelector('.pd-rule-add')).toBeNull()
    expect(rulesPane.querySelector('.pd-rule-preset')).toBeNull()
    expect(rulesPane.querySelectorAll('input,select,textarea,button').length).toBe(0)
  }

  it('多选元素为空态且不渲染可写控件', () => {
    const { store, ctx, state } = mount({ propTab: 'rules' })
    const second = store.addElement('text', { left: 30, top: 10, width: 20, height: 10 })
    store.selectOne(store.elements[0]!.id)
    store.selectOne(second.id, true)
    ctx.repaint()
    expect(state.propTab).toBe('rules')
    expectNoWritableControls(document.querySelector('[data-pane="prop:rules"]')!)
  })

  it('跨行跨列多选单元格为空态', () => {
    const { store, el, pane, ctx } = makeTable([
      { type: 'data', id: 'r0', height: 10, cells: [{ id: 'a' }, { id: 'b' }] },
      { type: 'data', id: 'r1', height: 10, cells: [{ id: 'c' }, { id: 'd' }] },
    ])
    store.setTableSelection({ elementId: el.id, r1: 0, c1: 0, r2: 1, c2: 1 })
    ctx.repaint()
    expectNoWritableControls(pane('rules'))
  })

  it('网格行选区为空态', () => {
    const { store, el, pane, ctx } = makeTable([
      { type: 'grid', id: 'g', height: 10, cells: [{ id: 'g0' }, { id: 'g1' }] },
    ], [40, 40])
    store.setTableSelection({ elementId: el.id, r1: 0, c1: 0, r2: 0, c2: 1 })
    ctx.repaint()
    expectNoWritableControls(pane('rules'))
  })

  it('作用域内锁定直接子元素：规则页签展示锁定原因且无可写控件、不写回', () => {
    stubStorage()
    const store = new DesignerStore()
    const container = store.addElement('div', { left: 10, top: 10, width: 80, height: 40 })
    const child = store.addElement('text', {
      left: 1, top: 1, width: 20, height: 10, formatter: '{amount}', locked: true,
    })
    container.options.children = [child]
    const scopePath = { rootId: container.id, steps: [] }
    const directPath = { rootId: container.id, steps: [{ relation: 'children' as const, id: child.id }] }
    store.setNestedSelection(directPath)
    expect(store.scopeActionRejection(directPath)).toBe('locked')
    const state: ShellState = {
      leftTab: 'elements', leftCollapsed: false, propTab: 'rules', propCollapsed: false,
      openDd: null, collapsedGroups: new Set(), renamingPage: null,
    }
    const host = document.createElement('div')
    document.body.replaceChildren(host)
    const ctx: ShellCtx = {
      store, format: new FormatToolbar(store), state, repaint: () => {},
      fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
      scopePath, scopeRootPath: scopePath, drillPath: scopePath,
    }
    render(renderPropertyPanel(ctx), host)
    const rulesPane = host.querySelector<HTMLElement>('[data-pane="prop:rules"]')!
    expect(rulesPane.querySelector('[data-locked-hint]')?.textContent).toContain('锁定')
    expect(rulesPane.querySelector('[data-rule-content]')?.getAttribute('aria-disabled')).toBe('true')
    expect(rulesPane.querySelector('.scope-child-locked')).not.toBeNull()
    const controls = [...rulesPane.querySelectorAll('input,select,textarea,button')]
    expect(controls.length).toBeGreaterThan(0)
    for (const control of controls) {
      if (control instanceof HTMLButtonElement) expect(control.getAttribute('aria-disabled')).toBe('true')
      else expect((control as HTMLInputElement).disabled).toBe(true)
    }
    rulesPane.querySelector<HTMLButtonElement>('.pd-rule-add')!.click()
    expect(child.options.rules).toBeUndefined()
  })
})

describe('原属性位置与搜索保留', () => {
  it('dynamic JSON、6 个 fx、printOn 与基础分组留在元素页签', () => {
    const { pane, store, el } = mount({
      options: { dynamic: { visible: 'urgent' }, repeatOnEveryPage: true, printOn: 'firstPage' },
    })
    const elementPane = pane('element')
    expect(elementPane.querySelector<HTMLTextAreaElement>('[data-prop-key="ad-bindings"] textarea')?.value)
      .toBe('{\n  "visible": "urgent"\n}')
    for (const key of ['color', 'backgroundColor', 'fontSize', 'fontWeight', 'opacity', 'borderRadius']) {
      expect(elementPane.querySelector(`input[data-fx-input="${key}"]`)).not.toBeNull()
    }
    expect(elementPane.querySelector('[data-prop-key="ad-print-on"]')).not.toBeNull()
    expect(elementPane.querySelector<HTMLSelectElement>('[data-prop-key="ad-print-on"] select')?.value).toBe('firstPage')
    for (const title of ['位置与尺寸', '样式', '边框与背景', '分页配置', '高级设置']) {
      expect([...elementPane.querySelectorAll('.group-title')].some(n => n.textContent === title)).toBe(true)
    }
    expect(el.options.printOn).toBe('firstPage')
    expect(store.elements).toHaveLength(1)
  })

  it('内容绑定按 BindingDescriptor：文本 1 个、流式列表 2 个独立入口', () => {
    const text = mount({ elementType: 'text' })
    const textBindings = text.pane('element').querySelectorAll('.pd-expression-picker')
    expect(textBindings).toHaveLength(1)

    const flow = mount({ elementType: 'flowList', options: { dataSource: '{items}', formatter: '{items.name}' } })
    const flowBindings = [...flow.pane('element').querySelectorAll('.pd-expression-picker input')]
      .map(input => input.getAttribute('data-focus-key'))
    expect(flowBindings).toEqual(['bind:options.dataSource', 'bind:options.formatter'])
  })

  it('页面页签保留纸张/边距/页眉页脚/水印等页面设置', () => {
    const { pane } = mount()
    const pagePane = pane('page')
    expect(pagePane.textContent).toContain('纸张尺寸')
    expect(pagePane.textContent).toContain('页边距')
    expect(pagePane.textContent).toContain('水印')
    expect(pagePane.querySelector('.pd-visual-rules')).toBeNull()
  })

  it('属性搜索不再登记 ad-logic，ad-bindings 仍可命中', () => {
    const all = searchProperties('')
    expect(all.itemKeys.has('ad-logic')).toBe(false)
    expect(searchProperties('条件规则').itemKeys.has('ad-logic')).toBe(false)
    expect(searchProperties('动态绑定').itemKeys.has('ad-bindings')).toBe(true)
    expect(searchProperties('dynamic').itemKeys.has('ad-bindings')).toBe(true)
  })
})

describe('真实 <print-designer> 默认落点与规则页签保持', () => {
  function frame() {
    return new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  }
  async function mountDesigner() {
    stubStorage()
    const { definePrintDesigner } = await import('../../print-designer')
    definePrintDesigner()
    const host = document.createElement('div')
    document.body.replaceChildren(host)
    const el = document.createElement('print-designer')
    el.setAttribute('is-edit', 'true')
    host.appendChild(el)
    const internal = el as unknown as { store: DesignerStore; state: { propCollapsed: boolean; propTab: string } }
    await frame()
    return { el, root: el.shadowRoot!, store: internal.store, internal }
  }
  const tabsOf = (root: ShadowRoot) =>
    [...root.querySelectorAll<HTMLButtonElement>('.prop-tabs .pd-tab')]
  const tabByTitle = (root: ShadowRoot, title: string) =>
    tabsOf(root).find(b => b.title === title)!

  it('无选区默认页面、选中普通元素默认元素；主动切规则后清空/多选仍停规则', async () => {
    const { root, store } = await mountDesigner()
    expect(tabByTitle(root, '页面属性').getAttribute('aria-selected')).toBe('true')

    const first = store.addElement('text', { left: 10, top: 10, width: 40, height: 10, formatter: '{amount}' })
    store.selectOne(first.id)
    await frame()
    expect(tabByTitle(root, '元素属性').getAttribute('aria-selected')).toBe('true')

    tabByTitle(root, '规则引擎').click()
    await frame()
    expect(tabByTitle(root, '规则引擎').getAttribute('aria-selected')).toBe('true')
    expect(root.querySelector('[data-pane="prop:rules"] [data-rule-target]')).not.toBeNull()

    // 清空选区：paintInternal 的无选区回落不得覆盖用户主动选择的规则页签
    store.resetSelection()
    store.emit(false)
    await frame()
    expect(tabByTitle(root, '规则引擎').getAttribute('aria-selected')).toBe('true')
    expect(root.querySelector('[data-pane="prop:rules"] [data-rule-empty]')).not.toBeNull()

    // 多选同样停留在规则空态
    const second = store.addElement('text', { left: 50, top: 10, width: 40, height: 10 })
    store.selectOne(first.id)
    store.selectOne(second.id, true)
    store.emit(false)
    await frame()
    expect(tabByTitle(root, '规则引擎').getAttribute('aria-selected')).toBe('true')
    expect(root.querySelector('[data-pane="prop:rules"] [data-rule-empty]')).not.toBeNull()
  })

  it('真实设计器内切选区后规则页签不残留上一目标内容，折叠展开保留规则页签', async () => {
    const { root, store, internal } = await mountDesigner()
    const first = store.addElement('text', { left: 10, top: 10, width: 40, height: 10, formatter: '{amount}' })
    const second = store.addElement('text', { left: 50, top: 10, width: 40, height: 10, formatter: '{status}' })
    store.selectOne(first.id)
    await frame()
    tabByTitle(root, '规则引擎').click()
    await frame()
    const add = root.querySelector<HTMLButtonElement>('[data-pane="prop:rules"] .pd-rule-add')!
    add.click()
    await frame()
    expect(first.options.rules).toHaveLength(1)
    expect(second.options.rules).toBeUndefined()

    store.selectOne(second.id)
    await frame()
    expect(tabByTitle(root, '规则引擎').getAttribute('aria-selected')).toBe('true')
    expect(root.querySelector('[data-pane="prop:rules"] .pd-rule-card')).toBeNull()
    expect(second.options.rules).toBeUndefined()

    const st = internal.state
    expect(st.propTab).toBe('rules')
    root.querySelector<HTMLButtonElement>('.prop-head .collapse-btn')!.click()
    await frame()
    expect(st.propCollapsed).toBe(true)
    root.querySelector<HTMLButtonElement>('.prop-collapsed .pc-btn')!.click()
    await frame()
    expect(st.propTab).toBe('rules')
    expect(tabByTitle(root, '规则引擎').getAttribute('aria-selected')).toBe('true')
  })
})
