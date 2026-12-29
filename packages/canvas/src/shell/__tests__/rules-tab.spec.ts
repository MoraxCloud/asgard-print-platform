// @vitest-environment happy-dom
// 属性台页签收敛与「规则」页签：按页面元素分组全量展示、默认折叠、画布与规则面板双向同步、写回与锁定。
import { describe, expect, it } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { clear, render } from '../../core/h'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType } from '@worm-print-platform/core/designer'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'
import { tableCellGroup, tableRowGroup } from '../table-props'
import { searchProperties } from '@worm-print-platform/core/designer'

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
  scopePath?: ElementPath
  scopeRootPath?: ElementPath
  drillPath?: ElementPath
}

function mount(options: MountOptions = {}) {
  stubStorage()
  const store = new DesignerStore()
  const el = store.addElement((options.elementType ?? 'text') as ElementType, {
    left: 10, top: 10, width: 60, height: 20, formatter: '{amount}', ...options.options,
  } as never)
  store.selectOne(el.id)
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
    scopePath: options.scopePath, scopeRootPath: options.scopeRootPath, drillPath: options.drillPath,
  }
  render(renderPropertyPanel(ctx), host)
  const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('.prop-tabs .pd-tab-bar .pd-tab')]
  const pane = (key: string) => host.querySelector<HTMLElement>(`[data-pane="prop:${key}"]`)!
  const groups = () => [...pane('rules').querySelectorAll<HTMLElement>('.rule-group')]
  const group = (key: string) => pane('rules').querySelector<HTMLElement>(`.rule-group[data-rule-group-key="${key}"]`)
  return { store, el, state, host, ctx, tabs, pane, groups, group }
}

function makeTable(rows: Record<string, unknown>[], colWidths = [40, 40]) {
  const m = mount({ elementType: 'table', propTab: 'rules', options: { tableColWidths: colWidths, tableRows: rows } })
  return m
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
    expect(document.querySelectorAll('.prop-tabs .pd-tab-bar').length).toBe(1)
  })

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

  it('作用域内隐藏页面页签，规则页签常驻', () => {
    const store = new DesignerStore()
    const container = store.addElement('div', { left: 10, top: 10, width: 80, height: 40 })
    const child = store.addElement('text', { left: 1, top: 1, width: 20, height: 10, formatter: '{amount}' })
    container.options.children = [child]
    const scopePath = { rootId: container.id, steps: [] }
    store.setNestedSelection({ rootId: container.id, steps: [{ relation: 'children' as const, id: child.id }] })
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
    expect([...host.querySelectorAll('.prop-tabs .pd-tab')].map(b => b.textContent)).toEqual(['元素', '规则'])
    expect(host.querySelector('[data-pane="prop:rules"] [data-rule-groups]')).not.toBeNull()
    expect(host.querySelector('.rule-group-page')).toBeNull()
  })
})

describe('规则页签按页面元素分组折叠展示', () => {
  it('按页面全部元素分组展示（含无规则元素），默认仅画布选中元素分组展开并高亮', () => {
    const { store, el, groups, group, pane, ctx } = mount({ propTab: 'rules' })
    const second = store.addElement('text', {
      left: 30, top: 10, width: 40, height: 10, formatter: '{status}',
      rules: [{ id: 'r1', when: 'true', set: { visible: false }, stopOnMatch: false }],
    } as never)
    store.selectOne(el.id)
    ctx.repaint()
    expect(groups()).toHaveLength(3)
    expect(pane('rules').querySelector('[data-rule-groups]')).not.toBeNull()
    expect(pane('rules').querySelector('.rule-group-page')).not.toBeNull()
    const firstGroup = group(`${el.id}`)!
    const secondGroup = group(`${second.id}`)!
    expect(firstGroup.classList.contains('is-active')).toBe(true)
    expect(firstGroup.classList.contains('is-open')).toBe(true)
    expect(firstGroup.querySelector('.rule-group-body')).not.toBeNull()
    expect(firstGroup.querySelector('.rule-group-head')!.getAttribute('aria-expanded')).toBe('true')
    expect(firstGroup.querySelector('.rule-group-count')!.textContent).toBe('0')
    expect(secondGroup.classList.contains('is-active')).toBe(false)
    expect(secondGroup.classList.contains('is-open')).toBe(false)
    expect(secondGroup.querySelector('.rule-group-body')).toBeNull()
    expect(secondGroup.querySelector('.rule-group-head')!.getAttribute('aria-expanded')).toBe('false')
    expect(secondGroup.querySelector('.rule-group-count')!.textContent).toBe('1')
  })

  it('点击分组头可手动展开/折叠，且不改变画布选区', () => {
    const { store, el, group, ctx } = mount({ propTab: 'rules' })
    const second = store.addElement('text', { left: 30, top: 10, width: 40, height: 10, formatter: '{status}' })
    store.selectOne(el.id)
    ctx.repaint()
    const key = `${second.id}`
    expect(group(key)!.classList.contains('is-open')).toBe(false)
    group(key)!.querySelector<HTMLButtonElement>('.rule-group-head')!.click()
    expect(group(key)!.classList.contains('is-open')).toBe(true)
    expect(group(key)!.querySelector('.rule-group-body')).not.toBeNull()
    expect(store.selectedIds.has(second.id)).toBe(false)
    group(key)!.querySelector<HTMLButtonElement>('.rule-group-head')!.click()
    expect(group(key)!.querySelector('.rule-group-body')).toBeNull()
  })

  it('画布选中元素时自动高亮并展开该元素对应规则，原分组自动折叠', () => {
    const { store, el, group, ctx } = mount({ propTab: 'rules' })
    const second = store.addElement('text', {
      left: 30, top: 10, width: 40, height: 10, formatter: '{status}',
      rules: [{ id: 'r1', when: 'true', set: { visible: false }, stopOnMatch: false }],
    } as never)
    store.selectOne(el.id)
    ctx.repaint()
    expect(group(`${el.id}`)!.classList.contains('is-open')).toBe(true)
    expect(group(`${second.id}`)!.classList.contains('is-open')).toBe(false)
    store.selectOne(second.id)
    ctx.repaint()
    expect(group(`${second.id}`)!.classList.contains('is-active')).toBe(true)
    expect(group(`${second.id}`)!.classList.contains('is-open')).toBe(true)
    expect(group(`${el.id}`)!.classList.contains('is-open')).toBe(false)
    expect(group(`${second.id}`)!.querySelector('.pd-rule-card.is-selected')).not.toBeNull()
    expect(group(`${second.id}`)!.querySelector('[data-rule-select]')!.getAttribute('aria-pressed')).toBe('true')
  })

  it('点击规则列表中某条规则 → 画布自动选中该规则对应的元素', () => {
    const { store, el, group, ctx } = mount({ propTab: 'rules' })
    const second = store.addElement('text', {
      left: 30, top: 10, width: 40, height: 10, formatter: '{status}',
      rules: [{ id: 'r-second', when: 'true', set: { visible: false }, stopOnMatch: false }],
    } as never)
    store.selectOne(el.id)
    ctx.repaint()
    const secondKey = `${second.id}`
    group(secondKey)!.querySelector<HTMLButtonElement>('.rule-group-head')!.click()
    expect(store.selectedIds.has(el.id)).toBe(true)
    const selectBtn = group(secondKey)!.querySelector<HTMLButtonElement>('[data-rule-select]')!
    selectBtn.click()
    expect([...store.selectedIds]).toEqual([second.id])
    expect(group(secondKey)!.classList.contains('is-active')).toBe(true)
    expect(group(secondKey)!.querySelector('.pd-rule-card.is-selected')).not.toBeNull()
    expect(ctx.state.selectedRule?.groupKey).toBe(secondKey)
  })

  it('表格行/单元格规则归属表格分组，点击规则同步画布行/格选区', () => {
    const { store, el, group, pane, ctx } = makeTable([
      { type: 'data', id: 'r0', height: 10,
        rules: [{ id: 'row-rule', when: 'true', set: { visible: true }, stopOnMatch: false }],
        cells: [
          { id: 'c0', formatter: '{amount}', rules: [{ id: 'cell-rule', when: 'true', set: { visible: false }, stopOnMatch: false }] },
          { id: 'c1', formatter: '{status}' },
        ] },
    ])
    const key = `${el.id}`
    expect(group(key)!.classList.contains('is-open')).toBe(true)
    expect(group(key)!.querySelector('.rule-group-count')!.textContent).toBe('2')
    const rowSub = group(key)!.querySelector<HTMLElement>('[data-rule-sub-target="row:0"]')!
    const cellSub = group(key)!.querySelector<HTMLElement>('[data-rule-sub-target="cell:0:0"]')!
    expect(rowSub).not.toBeNull()
    expect(cellSub).not.toBeNull()
    cellSub.querySelector<HTMLButtonElement>('[data-rule-select]')!.click()
    expect([...store.selectedIds]).toEqual([el.id])
    expect(store.tableSelection).toMatchObject({ elementId: el.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    expect(ctx.state.selectedRule?.targetKey).toBe('cell:0:0')
    rowSub.querySelector<HTMLButtonElement>('[data-rule-select]')!.click()
    expect(store.tableSelection).toMatchObject({ elementId: el.id, r1: 0, c1: 0, r2: 0, c2: 1 })
    // 选中的行规则置顶，整表规则编辑器仍保留在同一元素分组内
    expect(pane('rules').querySelector('.rule-target-code')?.textContent).toBe('tableRows[i].rules')
    expect([...pane('rules').querySelectorAll('.rule-target-code')].map(n => n.textContent))
      .toContain('options.rules')
  })

  it('作用域内嵌套子元素规则分组与画布 nestedSelection 双向同步', () => {
    const store = new DesignerStore()
    const container = store.addElement('div', { left: 10, top: 10, width: 80, height: 40 })
    const child = store.addElement('text', {
      left: 1, top: 1, width: 20, height: 10, formatter: '{amount}',
      rules: [{ id: 'child-rule', when: 'true', set: { visible: false }, stopOnMatch: false }],
    })
    container.options.children = [child]
    const scopePath = { rootId: container.id, steps: [] }
    store.setNestedSelection(null)
    const state: ShellState = {
      leftTab: 'elements', leftCollapsed: false, propTab: 'rules', propCollapsed: false,
      openDd: null, collapsedGroups: new Set(), renamingPage: null,
    }
    const host = document.createElement('div')
    document.body.replaceChildren(host)
    const ctx: ShellCtx = {
      store, format: new FormatToolbar(store), state,
      repaint: () => { clear(host); render(renderPropertyPanel(ctx), host) },
      fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
      scopePath, scopeRootPath: scopePath, drillPath: scopePath,
    }
    render(renderPropertyPanel(ctx), host)
    const key = `${container.id}/children:${child.id}`
    const g = host.querySelector<HTMLElement>(`.rule-group[data-rule-group-key="${key}"]`)!
    expect(g).not.toBeNull()
    expect(host.querySelector('.rule-group-page')).toBeNull()
    g.querySelector<HTMLButtonElement>('.rule-group-head')!.click()
    ctx.repaint()
    host.querySelector<HTMLElement>(`.rule-group[data-rule-group-key="${key}"]`)!
      .querySelector<HTMLButtonElement>('[data-rule-select]')!.click()
    expect(store.nestedSelection).toEqual({ rootId: container.id, steps: [{ relation: 'children', id: child.id }] })
    expect(host.querySelector<HTMLElement>(`.rule-group[data-rule-group-key="${key}"]`)!.classList.contains('is-active')).toBe(true)
  })
})

describe('规则写回路径、撤销与锁定', () => {
  it('元素分组内新增规则写回对应 options.rules 并可撤销，不影响其他元素', () => {
    const { store, el, group, ctx } = mount({ propTab: 'rules' })
    const second = store.addElement('text', { left: 30, top: 10, width: 40, height: 10, formatter: '{status}' })
    store.selectOne(el.id)
    ctx.repaint()
    group(`${second.id}`)!.querySelector<HTMLButtonElement>('.rule-group-head')!.click()
    group(`${second.id}`)!.querySelector<HTMLButtonElement>('.pd-rule-add')!.click()
    expect(second.options.rules).toHaveLength(1)
    expect(el.options.rules).toBeUndefined()
    store.undo()
    expect(store.elements.find(e => e.id === second.id)!.options.rules).toBeUndefined()
    expect(group(`${el.id}`)!.querySelector('.pd-rule-add')).not.toBeNull()
    expect(group(`${el.id}`)!.querySelector('[data-prop-key="ad-logic"]')).toBeNull()
  })

  it('表格整表、单元格与行子目标写回对应 rules 并可撤销', () => {
    const { store, el, group, ctx } = makeTable([{
      type: 'data', id: 'r0', height: 10,
      cells: [
        { id: 'c0', rowspan: 2, formatter: '{amount}' }, { id: 'c1', formatter: '{status}' },
      ],
    }, { type: 'data', id: 'r1', height: 10, cells: [{ id: 'c1m', merged: true }] }])
    const key = `${el.id}`
    group(key)!.querySelector<HTMLButtonElement>('.pd-rule-add')!.click()
    expect(el.options.rules).toHaveLength(1)
    store.undo()
    expect(store.elements[0]!.options.rules).toBeUndefined()
    // 为子目标先写入初始规则，再在面板中追加第二条，验证写回落点
    const rows = store.elements[0]!.options.tableRows!
    rows[0]!.cells[0]!.rules = [{ id: 'seed', when: 'true', set: { visible: false }, stopOnMatch: false }]
    store.selectOne(el.id)
    ctx.repaint()
    const cellEditor = group(key)!.querySelector<HTMLElement>('[data-rule-sub-target="cell:0:0"] .pd-visual-rules')!
    expect(cellEditor.dataset.ruleTargetKey).toBe('cell:0:0')
    expect(cellEditor.querySelectorAll('.pd-rule-card')).toHaveLength(1)
    cellEditor.querySelector<HTMLButtonElement>('.pd-rule-add')!.click()
    expect(store.elements[0]!.options.tableRows?.[0]?.cells[0]?.rules).toHaveLength(2)
    expect(store.elements[0]!.options.tableRows?.[1]?.cells[0]?.rules).toBeUndefined()
    store.undo()
    expect(store.elements[0]!.options.tableRows?.[0]?.cells[0]?.rules).toHaveLength(1)
  })

  it('表格行/单元格旧位置不再渲染规则编辑器', () => {
    const { el, ctx } = makeTable([{
      type: 'data', id: 'r0', height: 10,
      cells: [{ id: 'c0', formatter: '{amount}' }, { id: 'c1', formatter: '{status}' }],
    }])
    const legacy = document.createElement('div')
    render(tableRowGroup(ctx as never, el), legacy)
    expect(legacy.querySelector('.pd-rule-add')).toBeNull()
    render(tableCellGroup(ctx as never, el), legacy)
    expect(legacy.querySelector('.pd-rule-add')).toBeNull()
  })

  it('作用域内锁定直接子元素：分组展示锁定原因且控件禁用、不写回', () => {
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
    const controls = [...rulesPane.querySelectorAll('.rule-group-body input,.rule-group-body select,.rule-group-body textarea,.rule-group-body button')]
    expect(controls.length).toBeGreaterThan(0)
    for (const control of controls) {
      if (control instanceof HTMLButtonElement) expect(control.getAttribute('aria-disabled')).toBe('true')
      else expect((control as HTMLInputElement).disabled).toBe(true)
    }
    rulesPane.querySelector<HTMLButtonElement>('.pd-rule-add')!.click()
    expect(child.options.rules).toBeUndefined()
  })
})

describe('页面级规则分组', () => {
  it('位于规则页签顶部、默认折叠，展开后可新增规则写回 templateData.rules 并可撤销', () => {
    const { store, pane, ctx } = mount({ propTab: 'rules' })
    ctx.host.designData = [{ amount: -50, status: 'OVERDUE', urgent: true }]
    const first = pane('rules').querySelector<HTMLElement>('.rule-group')!
    expect(first.classList.contains('rule-group-page')).toBe(true)
    expect(first.classList.contains('is-open')).toBe(false)
    expect(first.querySelector('.rule-group-name')!.textContent).toBe('页面规则')
    expect(first.querySelector('.rule-group-head')!.getAttribute('aria-expanded')).toBe('false')
    first.querySelector<HTMLButtonElement>('.rule-group-head')!.click()
    const opened = pane('rules').querySelector<HTMLElement>('.rule-group-page')!
    expect(opened.classList.contains('is-open')).toBe(true)
    expect(opened.querySelector('.rule-target-code')!.textContent).toBe('rules')
    expect(opened.querySelector('.pd-visual-rules')!.getAttribute('data-rule-scope')).toBe('page')
    expect([...opened.querySelectorAll<HTMLOptionElement>('.pd-rule-preset option')].map(o => o.value))
      .toEqual(['', 'pageBg', 'watermark', 'hidePage'])
    opened.querySelector<HTMLButtonElement>('.pd-rule-add')!.click()
    ctx.repaint()
    const afterAdd = pane('rules').querySelector<HTMLElement>('.rule-group-page')!
    expect(store.templateData.rules).toHaveLength(1)
    expect(store.templateData.rules![0]!.set).toEqual({ pageBackground: '#fef3c7' })
    const targetValues = [...afterAdd.querySelectorAll<HTMLOptionElement>('.pd-rule-target option')].map(o => o.value)
    expect(targetValues).toEqual(['visible', 'pageBackground', 'watermark.color', 'watermark.text', 'watermark.visible', 'watermark.opacity'])
    store.undo()
    expect(store.templateData.rules).toBeUndefined()
  })

  it('点击页面规则卡片仅高亮规则，不改动画布选区', () => {
    const { store, el, pane, ctx } = mount({ propTab: 'rules' })
    store.updateTemplateData({
      rules: [{ id: 'pr1', when: 'true', set: { 'watermark.text': '水印' }, stopOnMatch: false }],
    })
    ctx.repaint()
    pane('rules').querySelector<HTMLButtonElement>('.rule-group-page .rule-group-head')!.click()
    ctx.repaint()
    const pageGroup = pane('rules').querySelector<HTMLElement>('.rule-group-page')!
    expect(pageGroup.querySelector('.pd-rule-card.is-selected')).toBeNull()
    pageGroup.querySelector<HTMLButtonElement>('[data-rule-select]')!.click()
    expect([...store.selectedIds]).toEqual([el.id])
    expect(store.tableSelection).toBeFalsy()
    expect(ctx.state.selectedRule).toMatchObject({ groupKey: 'page', targetKey: 'page', index: 0, ruleId: 'pr1' })
    expect(pane('rules').querySelector('.rule-group-page .pd-rule-card.is-selected')).not.toBeNull()
  })

  it('多页模板页面规则额外开放整页 visible 与隐藏整页预设，且只写回当前页', () => {
    const { store, pane, ctx } = mount({ propTab: 'rules' })
    ctx.host.designData = [{ amount: -50, status: 'OVERDUE', urgent: true }]
    store.addPage()
    ctx.repaint()
    pane('rules').querySelector<HTMLButtonElement>('.rule-group-page .rule-group-head')!.click()
    ctx.repaint()
    const pageGroup = pane('rules').querySelector<HTMLElement>('.rule-group-page')!
    expect(pageGroup.querySelector('.rule-target-code')!.textContent).toBe('pages[i].rules')
    expect([...pageGroup.querySelectorAll<HTMLOptionElement>('.pd-rule-preset option')].map(o => o.value))
      .toEqual(['', 'pageBg', 'watermark', 'hidePage'])
    pageGroup.querySelector<HTMLButtonElement>('.pd-rule-add')!.click()
    ctx.repaint()
    const updated = pane('rules').querySelector<HTMLElement>('.rule-group-page')!
    const values = [...updated.querySelectorAll<HTMLOptionElement>('.pd-rule-target option')].map(o => o.value)
    expect(values[0]).toBe('visible')
    expect(store.templateData.rules).toHaveLength(1)
    expect(store.pages[0]!.rules).toBeUndefined()
    // 页码条件在页面级仍可设置页面背景/水印（不套用元素分页后视觉白名单）
    store.updateTemplateData({
      rules: [{ id: 'pr-page', when: 'pageIndex === 1', set: { pageBackground: '#fef3c7' }, stopOnMatch: false }],
    })
    ctx.repaint()
    const pageRule = pane('rules').querySelector<HTMLElement>('.rule-group-page')!
    const pageValues = [...pageRule.querySelectorAll<HTMLOptionElement>('.pd-rule-target option')].map(o => o.value)
    expect(pageValues).toContain('pageBackground')
    expect(pageValues).toContain('watermark.visible')
  })

  it('关键元素区块：多选字段、组合模式与示例预览实时更新，写入不覆盖手工规则且可撤销', () => {
    const { store, pane, ctx } = mount({ propTab: 'rules' })
    ctx.host.designData = [{ amount: -50, prescNo: '', patientName: '' }]
    store.updateTemplateData({
      rules: [{ id: 'manual', when: 'true', set: { pageBackground: '#fef3c7' } }],
    })
    ctx.repaint()
    pane('rules').querySelector<HTMLButtonElement>('.rule-group-page .rule-group-head')!.click()
    ctx.repaint()
    const section = () => pane('rules').querySelector<HTMLElement>('.rule-group-page [data-page-key-elements]')!
    expect(section().querySelector('[data-page-key-state]')!.getAttribute('data-page-key-state')).toBe('noFields')
    expect(section().querySelector<HTMLButtonElement>('.pd-page-key-write')!.disabled).toBe(true)
    expect([...section().querySelectorAll<HTMLInputElement>('.pd-key-element-check')].map(c => c.value))
      .toEqual(expect.arrayContaining(['amount', 'prescNo', 'patientName']))

    const toggle = (key: string) => {
      const input = section().querySelector<HTMLInputElement>(`.pd-key-element-check[value="${key}"]`)!
      input.checked = !input.checked
      input.dispatchEvent(new Event('change', { bubbles: true }))
      ctx.repaint()
    }
    toggle('amount')
    toggle('prescNo')
    expect(section().querySelector('[data-page-key-state]')!.getAttribute('data-page-key-state')).toBe('kept')
    expect(section().querySelector('[data-page-key-json]')!.textContent).toContain('"logic": "and"')

    const mode = section().querySelector<HTMLSelectElement>('.pd-page-key-mode')!
    mode.value = 'any-missing'
    mode.dispatchEvent(new Event('change', { bubbles: true }))
    ctx.repaint()
    expect(section().querySelector('[data-page-key-state]')!.getAttribute('data-page-key-state')).toBe('hidden')
    expect(section().querySelector('[data-page-key-json]')!.textContent).toContain('"logic": "or"')

    const write = section().querySelector<HTMLButtonElement>('.pd-page-key-write')!
    expect(write.disabled).toBe(false)
    write.click()
    ctx.repaint()
    expect(store.templateData.rules).toHaveLength(2)
    expect(store.templateData.rules![0]).toEqual({ id: 'manual', when: 'true', set: { pageBackground: '#fef3c7' } })
    expect(store.templateData.rules![1]).toMatchObject({
      id: 'page-key-elements',
      name: '关键元素缺失隐藏页面',
      enabled: true,
      when: {
        logic: 'or',
        conditions: [
          { field: 'amount', op: 'empty' },
          { field: 'prescNo', op: 'empty' },
        ],
      },
      set: { visible: false },
      stopOnMatch: false,
    })
    expect(store.templateData.rules![1]!.set).toEqual({ visible: false })

    // 再次写入仅替换同 id 规则，不重复也不覆盖手工规则
    section().querySelector<HTMLSelectElement>('.pd-page-key-mode')!.value = 'all-missing'
    section().querySelector<HTMLSelectElement>('.pd-page-key-mode')!.dispatchEvent(new Event('change', { bubbles: true }))
    ctx.repaint()
    section().querySelector<HTMLButtonElement>('.pd-page-key-write')!.click()
    ctx.repaint()
    expect(store.templateData.rules).toHaveLength(2)
    expect(store.templateData.rules![0]!.id).toBe('manual')
    expect(store.templateData.rules![1]!.when).toMatchObject({ logic: 'and' })
    // 写第二次后的撤销回到第一次写入；再撤销回到手工规则
    section().querySelector<HTMLButtonElement>('.pd-page-key-undo')!.click()
    ctx.repaint()
    expect(store.templateData.rules).toHaveLength(2)
    expect(store.templateData.rules![1]!.when).toMatchObject({ logic: 'or' })
    section().querySelector<HTMLButtonElement>('.pd-page-key-undo')!.click()
    ctx.repaint()
    expect(store.templateData.rules).toEqual([{ id: 'manual', when: 'true', set: { pageBackground: '#fef3c7' } }])
  })

  it('多页模板关键元素区块面板可选页面，只写当前页规则，切页按各自页面规则回填草稿', () => {
    const { store, pane, ctx } = mount({ propTab: 'rules' })
    ctx.host.designData = [{ amount: -50 }]
    store.addPage()
    ctx.repaint()
    pane('rules').querySelector<HTMLButtonElement>('.rule-group-page .rule-group-head')!.click()
    ctx.repaint()
    const section = () => pane('rules').querySelector<HTMLElement>('.rule-group-page [data-page-key-elements]')!
    const pageSelect = section().querySelector<HTMLSelectElement>('.pd-page-key-page')!
    expect([...pageSelect.options].map(o => o.value)).toEqual(['0', '1'])
    expect(store.activePageIndex).toBe(1)

    pageSelect.value = '0'
    pageSelect.dispatchEvent(new Event('change', { bubbles: true }))
    ctx.repaint()
    expect(store.activePageIndex).toBe(0)
    const input = section().querySelector<HTMLInputElement>('.pd-key-element-check[value="amount"]')!
    input.checked = true
    input.dispatchEvent(new Event('change', { bubbles: true }))
    ctx.repaint()
    section().querySelector<HTMLButtonElement>('.pd-page-key-write')!.click()
    ctx.repaint()
    expect(store.pages[0]!.rules).toHaveLength(1)
    expect(store.pages[0]!.rules![0]).toMatchObject({ id: 'page-key-elements', set: { visible: false } })
    expect(store.pages[1]!.rules).toBeUndefined()

    // 切到第 2 页：草稿清空，不显示第 1 页的已有勾选
    let select = section().querySelector<HTMLSelectElement>('.pd-page-key-page')!
    select.value = '1'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    ctx.repaint()
    expect(store.activePageIndex).toBe(1)
    expect(section().querySelector<HTMLInputElement>('.pd-key-element-check[value="amount"]')!.checked).toBe(false)
    // 切回第 1 页：按当前页已有规则回填字段与判定模式
    select = section().querySelector<HTMLSelectElement>('.pd-page-key-page')!
    select.value = '0'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    ctx.repaint()
    expect(section().querySelector<HTMLInputElement>('.pd-key-element-check[value="amount"]')!.checked).toBe(true)
    expect(section().querySelector<HTMLSelectElement>('.pd-page-key-mode')!.value).toBe('all-missing')
  })
})

describe('原属性位置与搜索保留', () => {
  it('dynamic JSON 与 fx 已隐藏，printOn 与基础分组留在元素页签', () => {
    const { pane, el } = mount({
      options: { dynamic: { visible: 'urgent' }, repeatOnEveryPage: true, printOn: 'firstPage' },
    })
    const elementPane = pane('element')
    expect(elementPane.querySelector('[data-prop-key="ad-bindings"]')).toBeNull()
    for (const key of ['color', 'backgroundColor', 'fontSize', 'fontWeight', 'opacity', 'borderRadius']) {
      expect(elementPane.querySelector(`input[data-fx-input="${key}"]`)).toBeNull()
      expect(elementPane.querySelector(`button[data-fx-prop="${key}"]`)).toBeNull()
    }
    expect(elementPane.querySelector('[data-prop-key="ad-print-on"]')).not.toBeNull()
    expect(elementPane.querySelector<HTMLSelectElement>('[data-prop-key="ad-print-on"] select')?.value).toBe('firstPage')
    for (const title of ['位置与尺寸', '样式', '边框与背景', '分页配置', '高级设置']) {
      expect([...elementPane.querySelectorAll('.group-title')].some(n => n.textContent === title)).toBe(true)
    }
    expect(el.options.printOn).toBe('firstPage')
  })

  it('内容绑定按 BindingDescriptor：文本 1 个、流式列表 2 个独立入口', () => {
    const text = mount({ elementType: 'text' })
    expect(text.pane('element').querySelectorAll('.pd-expression-picker')).toHaveLength(1)
    const flow = mount({ elementType: 'flowList', options: { dataSource: '{items}', formatter: '{items.name}' } })
    expect([...flow.pane('element').querySelectorAll('.pd-expression-picker input')]
      .map(input => input.getAttribute('data-focus-key'))).toEqual(['bind:options.dataSource', 'bind:options.formatter'])
  })

  it('页面页签保留纸张/边距/页眉页脚/水印等页面设置', () => {
    const { pane } = mount()
    const pagePane = pane('page')
    expect(pagePane.textContent).toContain('纸张尺寸')
    expect(pagePane.textContent).toContain('页边距')
    expect(pagePane.textContent).toContain('水印')
    expect(pagePane.querySelector('.pd-visual-rules')).toBeNull()
  })

  it('属性搜索不再登记 ad-logic 与 ad-bindings', () => {
    const all = searchProperties('')
    expect(all.itemKeys.has('ad-logic')).toBe(false)
    expect(all.itemKeys.has('ad-bindings')).toBe(false)
    for (const word of ['条件规则', '场景', 'logic', 'rules', 'condition']) {
      expect(searchProperties(word).itemKeys.has('ad-logic')).toBe(false)
    }
    for (const word of ['动态绑定', 'dynamic', '表达式', 'json', 'fx']) {
      expect(searchProperties(word).itemKeys.has('ad-bindings')).toBe(false)
    }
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
  const tabsOf = (root: ShadowRoot) => [...root.querySelectorAll<HTMLButtonElement>('.prop-tabs .pd-tab')]
  const tabByTitle = (root: ShadowRoot, title: string) => tabsOf(root).find(b => b.title === title)!

  it('无选区默认页面、选中普通元素默认元素；主动切规则后清空/多选仍停规则且显示全部分组', async () => {
    const { root, store } = await mountDesigner()
    expect(tabByTitle(root, '页面属性').getAttribute('aria-selected')).toBe('true')

    const first = store.addElement('text', { left: 10, top: 10, width: 40, height: 10, formatter: '{amount}' })
    store.selectOne(first.id)
    await frame()
    expect(tabByTitle(root, '元素属性').getAttribute('aria-selected')).toBe('true')

    tabByTitle(root, '规则引擎').click()
    await frame()
    expect(tabByTitle(root, '规则引擎').getAttribute('aria-selected')).toBe('true')
    expect(root.querySelector('[data-pane="prop:rules"] .rule-group.is-active')).not.toBeNull()

    store.resetSelection()
    store.emit(false)
    await frame()
    expect(tabByTitle(root, '规则引擎').getAttribute('aria-selected')).toBe('true')
    expect(root.querySelector('[data-pane="prop:rules"] [data-rule-groups]')).not.toBeNull()
    expect(root.querySelector('[data-pane="prop:rules"] .rule-group.is-active')).toBeNull()

    const second = store.addElement('text', { left: 50, top: 10, width: 40, height: 10 })
    store.selectOne(first.id)
    store.selectOne(second.id, true)
    store.emit(false)
    await frame()
    expect(tabByTitle(root, '规则引擎').getAttribute('aria-selected')).toBe('true')
    expect(root.querySelectorAll('[data-pane="prop:rules"] .rule-group')).toHaveLength(3)
  })

  it('真实设计器内切选区后规则分组高亮同步且不残留旧写回，折叠展开保留规则页签', async () => {
    const { root, store, internal } = await mountDesigner()
    const first = store.addElement('text', { left: 10, top: 10, width: 40, height: 10, formatter: '{amount}' })
    const second = store.addElement('text', { left: 50, top: 10, width: 40, height: 10, formatter: '{status}' })
    store.selectOne(first.id)
    await frame()
    tabByTitle(root, '规则引擎').click()
    await frame()
    root.querySelector<HTMLButtonElement>(`[data-pane="prop:rules"] .rule-group[data-rule-group-key="${first.id}"] .pd-rule-add`)!.click()
    await frame()
    expect(first.options.rules).toHaveLength(1)
    expect(second.options.rules).toBeUndefined()

    store.selectOne(second.id)
    await frame()
    expect(tabByTitle(root, '规则引擎').getAttribute('aria-selected')).toBe('true')
    expect(root.querySelector(`[data-pane="prop:rules"] .rule-group[data-rule-group-key="${second.id}"]`)!.classList.contains('is-active')).toBe(true)
    expect(root.querySelector(`[data-pane="prop:rules"] .rule-group[data-rule-group-key="${first.id}"]`)!.classList.contains('is-open')).toBe(false)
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
