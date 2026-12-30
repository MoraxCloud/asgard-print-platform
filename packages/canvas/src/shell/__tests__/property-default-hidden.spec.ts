// @vitest-environment happy-dom
// 阶段 2：C 档「默认隐藏 / 非默认自动显示 / 搜索命中强制展开 / 分组内覆盖默认」统一机制专项验收。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { propertyDefault } from '@worm-print-platform/core/designer'
import type { ElementOptions } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { clear, h, render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { field } from '../controls'
import { group, pdForm } from '../prop-group'
import { renderPropertyPanel } from '../property-panel'
import {
  applyPropertySearch, defaultHiddenFields, factoryOptionDefault, gateItem,
  isDefaultValue, isNonDefaultVisible, isOverrideActive, isOverrideToggleVisible,
  registerDefaultHiddenFields, renderOverrideToggle, renderPropertySearch, setOverride,
} from '../property-search'
import type { DefaultHiddenField } from '../property-search'

/** happy-dom 需自行提供 Storage，分组展开态才可按 property-group-<key> 读写 */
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

const ROTATE_FIELD: DefaultHiddenField = {
  itemKey: 'ap-rotate',
  group: 'appearance',
  readValue: ctx => ctx.store.selectedElement?.options.rotate,
  factoryDefault: ctx => factoryOptionDefault(ctx, 'rotate'),
}

const MARGIN_FIELD: DefaultHiddenField = {
  itemKey: 'ps-margin-top',
  group: 'position-size',
  readValue: ctx => ctx.store.selectedElement?.options.marginTop,
  factoryDefault: () => propertyDefault('ps-margin-top')!.value,
}

let unregister: (() => void) | null = null

function registerFields(fields: readonly DefaultHiddenField[] = [ROTATE_FIELD, MARGIN_FIELD]) {
  unregister = registerDefaultHiddenFields(fields)
}

const visible = (el: HTMLElement | null) => !!el && el.style.display !== 'none'

function makeCtx(options: Partial<ElementOptions> = {}, propSearch = '') {
  const store = new DesignerStore()
  const el = store.addElement('text', {
    left: 10, top: 10, width: 40, height: 10, formatter: 'x', ...options,
  })
  store.selectOne(el.id)
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null, propSearch,
  }
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => { clear(host); render(renderPropertyPanel(ctx), host) },
    fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
  }
  render(renderPropertyPanel(ctx), host)
  return { host, ctx, el }
}

/** 单独绘制一个 C 档分组（含默认隐藏字段与「覆盖默认」逃生舱），验证 group(..., defaultHidden=true) */
function paintCGroup(ctx: ShellCtx, host: HTMLElement, groupKey = 'appearance') {
  clear(host)
  render(renderPropertySearch(ctx), host)
  render(group(ctx, groupKey, '旋转高级项', 'Setting', [
    pdForm([
      gateItem(ctx, 'ap-rotate', field('旋转', h('div', { class: 'pd-rotate-row' }, [
        h('input', { class: 'pd-input', type: 'number' }),
      ]))),
      renderOverrideToggle(ctx, groupKey, 'ap-rotate'),
    ]),
  ], true, [], true), host)
}

beforeEach(() => {
  document.body.replaceChildren()
  stubStorage()
})

afterEach(() => {
  unregister?.()
  unregister = null
  document.body.replaceChildren()
})

describe('C 档 0 与 undefined 严格比较', () => {
  it('出厂默认 undefined 时显式 0 判为非默认；默认 0 时 undefined 不误判为相等', () => {
    registerFields()
    const { ctx } = makeCtx()
    expect(factoryOptionDefault(ctx, 'rotate')).toBeUndefined()
    expect(propertyDefault('ps-margin-top')?.value).toBe(0)
    // 每条断言只覆盖一种状态，避免 ?? / || 把 0 与 undefined 归并
    expect(isDefaultValue(ctx, 'ap-rotate', 0)).toBe(false)
    expect(isDefaultValue(ctx, 'ap-rotate', undefined)).toBe(true)
    expect(isDefaultValue(ctx, 'ps-margin-top', 0)).toBe(true)
    expect(isDefaultValue(ctx, 'ps-margin-top', undefined)).toBe(false)
    expect(isNonDefaultVisible(ctx, 'ap-rotate', 0)).toBe(true)
    expect(isNonDefaultVisible(ctx, 'ps-margin-top', undefined)).toBe(true)
  })
})

describe('C 档字段门控与搜索逃生舱', () => {
  it('非默认值自动显示（非搜索态）', () => {
    registerFields()
    const { host } = makeCtx({ rotate: 15 })
    const row = host.querySelector<HTMLElement>('[data-prop-key="ap-rotate"]')
    expect(row).toBeTruthy()
    expect(visible(row)).toBe(true)
    expect(isOverrideActive(makeCtx().ctx, 'ap-rotate')).toBe(false)
  })

  it('默认值隐藏；搜索命中后隐藏行强制显示且可编辑（display 门控 + 节点常驻）', () => {
    registerFields()
    const { host, ctx } = makeCtx()
    const row = host.querySelector<HTMLElement>('[data-prop-key="ap-rotate"]')!
    expect(row).toBeTruthy()
    expect(visible(row)).toBe(false)

    const input = host.querySelector<HTMLInputElement>('.property-search input')!
    input.value = '旋转'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(visible(row)).toBe(true)
    expect(visible(host.querySelector<HTMLElement>('.c-fallback'))).toBe(false)
    const editor = row.querySelector<HTMLInputElement>('.pd-rotate-row input.pd-input')
    expect(editor).toBeTruthy()
    expect(editor!.disabled).toBe(false)
    expect(ctx.state.propSearch).toBe('旋转')

    // 重绘后与就地更新结论一致，节点仍常驻 DOM
    const rebuilt = makeCtx({}, '旋转')
    expect(visible(rebuilt.host.querySelector<HTMLElement>('[data-prop-key="ap-rotate"]'))).toBe(true)
    input.value = ''
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(visible(row)).toBe(false)
    expect(host.contains(row)).toBe(true)
  })

  it('覆盖默认开关：开启后默认值可见；重置回默认且未覆盖时重新隐藏', () => {
    registerFields([ROTATE_FIELD])
    const { host, ctx, el } = makeCtx()
    ctx.repaint = () => paintCGroup(ctx, host)
    paintCGroup(ctx, host)

    const toggle = () => host.querySelector<HTMLButtonElement>('.c-fallback button')!
    const fieldRow = () => host.querySelector<HTMLElement>('[data-prop-key="ap-rotate"]')
    expect(visible(fieldRow())).toBe(false)
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(toggle().getAttribute('aria-label')).toContain('覆盖默认')
    expect(toggle().dataset.tip).toContain('覆盖默认')

    toggle().click()
    expect(isOverrideActive(ctx, 'ap-rotate')).toBe(true)
    expect(visible(fieldRow())).toBe(true)
    expect(isOverrideToggleVisible(ctx, 'ap-rotate')).toBe(false)

    // 未覆盖时重置回默认 → 重新隐藏；覆盖态关闭后逃生舱再次出现
    setOverride(ctx, 'ap-rotate', false)
    ctx.store.updateElement(el.id, { rotate: 15 })
    ctx.repaint()
    expect(visible(fieldRow())).toBe(true)
    ctx.store.updateElement(el.id, { rotate: undefined })
    ctx.repaint()
    expect(visible(fieldRow())).toBe(false)
    expect(visible(host.querySelector<HTMLElement>('.c-fallback'))).toBe(true)
  })

  it('覆盖态随选中元素切换重置，整树重建不丢', () => {
    registerFields([ROTATE_FIELD])
    const { ctx } = makeCtx()
    setOverride(ctx, 'ap-rotate', true)
    expect(isOverrideActive(ctx, 'ap-rotate')).toBe(true)
    // 同一选中集整树重建后覆盖态保留
    ctx.repaint()
    expect(isOverrideActive(ctx, 'ap-rotate')).toBe(true)
    // 换选中元素后自动重置
    const other = ctx.store.addElement('text', { left: 1, top: 1, width: 10, height: 5 })
    ctx.store.selectOne(other.id)
    expect(isOverrideActive(ctx, 'ap-rotate')).toBe(false)
  })
})

describe('group(..., defaultHidden=true) 分组内容门控', () => {
  it('标题常驻可见、内容默认隐藏；搜索命中/覆盖/非默认时展开', () => {
    registerFields([ROTATE_FIELD])
    const { host, ctx, el } = makeCtx()
    ctx.repaint = () => paintCGroup(ctx, host)
    paintCGroup(ctx, host)

    const g = () => host.querySelector<HTMLElement>('.property-group')!
    const content = () => g().querySelector<HTMLElement>('.group-content')!
    expect(visible(g())).toBe(true)
    expect(g().querySelector('.group-title')?.textContent).toBe('旋转高级项')
    expect(g().classList.contains('is-expanded')).toBe(false)
    expect(visible(content())).toBe(false)
    expect(g().dataset.defaultHiddenGroup).toBe('appearance')

    // 非默认值自动展开
    ctx.store.updateElement(el.id, { rotate: 90 })
    ctx.repaint()
    expect(g().classList.contains('is-expanded')).toBe(true)
    expect(visible(content())).toBe(true)

    // 重置回默认后收起
    ctx.store.updateElement(el.id, { rotate: undefined })
    ctx.repaint()
    expect(g().classList.contains('is-expanded')).toBe(false)
    expect(visible(content())).toBe(false)

    // 覆盖默认开关展开
    host.querySelector<HTMLButtonElement>('.c-fallback button')!.click()
    expect(g().classList.contains('is-expanded')).toBe(true)
    setOverride(ctx, 'ap-rotate', false)
    ctx.repaint()
    expect(g().classList.contains('is-expanded')).toBe(false)

    // 搜索命中强制展开
    const input = host.querySelector<HTMLInputElement>('.property-search input')!
    input.value = '旋转'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(g().classList.contains('is-expanded')).toBe(true)
    expect(visible(content())).toBe(true)
    expect(visible(host.querySelector<HTMLElement>('[data-prop-key="ap-rotate"]'))).toBe(true)
  })

  it('与既有 defaultExpanded 语义不冲突，折叠态持久化仍按 property-group-<key>', () => {
    registerFields([ROTATE_FIELD])
    const { host, ctx } = makeCtx()
    ctx.repaint = () => paintCGroup(ctx, host)
    paintCGroup(ctx, host)
    // 用户手动展开后写入 localStorage，清除搜索与覆盖仍保持展开
    ctx.repaint = () => paintCGroup(ctx, host)
    window.localStorage.setItem('property-group-appearance', 'true')
    applyPropertySearch(host, '', ctx)
    expect(host.querySelector('.property-group')!.classList.contains('is-expanded')).toBe(true)
    expect(window.localStorage.getItem('property-group-appearance')).toBe('true')
  })
})

describe('阶段 3 接线 rotate C 档后其余字段行为不变', () => {
  it('默认只登记 ap-rotate，其余现有字段保持可见并提供覆盖默认逃生舱', () => {
    expect(defaultHiddenFields().map(f => f.itemKey)).toEqual(['ap-rotate'])
    const { host } = makeCtx()
    const keys = Array.from(host.querySelectorAll<HTMLElement>('[data-prop-key]'))
      .filter(el => el.closest('.property-group') !== null)
      .filter(visible)
      .map(el => el.dataset.propKey ?? '')
    for (const key of ['ps-margin-top', 'cp-top', 'ap-font-size', 'bb-border-width']) {
      expect(keys, `字段 ${key} 应保持可见`).toContain(key)
    }
    expect(keys).not.toContain('ap-rotate')
    expect(visible(host.querySelector<HTMLElement>('.c-fallback'))).toBe(true)
  })
})
