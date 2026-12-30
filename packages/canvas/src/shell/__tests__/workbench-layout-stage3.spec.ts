// @vitest-environment happy-dom
// 工作台布局重构阶段 3：B 档内边距行内折叠、C 档 rotate 落地与 UI-09 显式值修正专项验收。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { clear, render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { applyPropertySearch, defaultHiddenFields, isOverrideActive } from '../property-search'
import { renderPropertyPanel } from '../property-panel'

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

const visible = (el: HTMLElement | null) => !!el && el.style.display !== 'none'

function paintText(options: Record<string, unknown> = {}, propSearch = '') {
  const store = new DesignerStore()
  const el = store.addElement('text', {
    left: 10, top: 10, width: 60, height: 20, formatter: 'x', ...options,
  } as never)
  store.selectOne(el.id)
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set<string>(), renamingPage: null, propSearch,
  }
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => {
      clear(host)
      render(renderPropertyPanel(ctx), host)
      applyPropertySearch(host, ctx.state.propSearch, ctx)
    },
    fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
  }
  ctx.repaint()
  return { host, ctx, el }
}

function row(host: ParentNode, key: string): HTMLElement | null {
  return host.querySelector<HTMLElement>(`[data-prop-key="${key}"]`)
}

/** 找到字段行内的「恢复默认值」按钮 */
function resetOf(host: ParentNode, key: string): HTMLButtonElement {
  const btn = row(host, key)?.querySelector<HTMLButtonElement>('.pd-reset-btn')
  if (!btn) throw new Error(`未找到重置按钮：${key}`)
  return btn
}

/** 修改 number 步进框并模拟外壳重绘 */
function commitNumber(host: ParentNode, ctx: ShellCtx, key: string, value: string) {
  const input = row(host, key)!.querySelector<HTMLInputElement>('input.pd-step-input')!
  input.value = value
  input.dispatchEvent(new Event('change'))
  ctx.repaint()
}

/** 修改布尔开关并模拟外壳重绘 */
function commitSwitch(host: ParentNode, ctx: ShellCtx, key: string, checked: boolean) {
  const input = row(host, key)!.querySelector<HTMLInputElement>('input[type=checkbox]')!
  input.checked = checked
  input.dispatchEvent(new Event('change'))
  ctx.repaint()
}

function setSearch(host: HTMLElement, ctx: ShellCtx, text: string) {
  const input = host.querySelector<HTMLInputElement>('.property-search input')!
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
  ctx.state.propSearch = text
}

beforeEach(() => {
  document.body.replaceChildren()
  stubStorage()
})

afterEach(() => {
  document.body.replaceChildren()
})

describe('修正点 2：rotate 显式 0 与 C 档门控', () => {
  it('C 档登记 ap-rotate 指向 appearance 与 core 出厂默认', () => {
    const field = defaultHiddenFields().find(f => f.itemKey === 'ap-rotate')
    expect(field).toBeDefined()
    expect(field!.group).toBe('appearance')
    const { ctx } = paintText()
    expect(field!.factoryDefault(ctx)).toBeUndefined()
    expect(field!.readValue(ctx)).toBeUndefined()
    ctx.store.updateElement(ctx.store.elements[0]!.id, { rotate: 0 })
    expect(field!.readValue(ctx)).toBe(0)
  })

  it('默认（未设）隐藏旋转字段并出现覆盖默认逃生舱；点击后显示字段', () => {
    const { host, ctx, el } = paintText()
    expect(el.options.rotate).toBeUndefined()
    expect(visible(row(host, 'ap-rotate'))).toBe(false)
    const fallback = host.querySelector<HTMLElement>('.c-fallback')!
    expect(visible(fallback)).toBe(true)
    expect(fallback.querySelector('button')?.textContent).toBe('覆盖默认')
    fallback.querySelector<HTMLButtonElement>('button')!.click()
    expect(isOverrideActive(ctx, 'ap-rotate')).toBe(true)
    expect(visible(row(host, 'ap-rotate'))).toBe(true)
    expect(visible(host.querySelector<HTMLElement>('.c-fallback'))).toBe(false)
  })

  it('显式 0 写回保留键（不删键）、回显 0 且自动显示（无需覆盖默认）', () => {
    const { host, ctx, el } = paintText()
    setSearch(host, ctx, '旋转')
    const input = row(host, 'ap-rotate')!.querySelector<HTMLInputElement>('input.pd-step-input')!
    expect(input.value).toBe('')
    input.value = '0'
    input.dispatchEvent(new Event('change'))
    expect(el.options.rotate).toBe(0)
    expect('rotate' in el.options).toBe(true)
    setSearch(host, ctx, '')
    expect(isOverrideActive(ctx, 'ap-rotate')).toBe(false)
    expect(visible(row(host, 'ap-rotate'))).toBe(true)
    expect(row(host, 'ap-rotate')!.querySelector<HTMLInputElement>('input.pd-step-input')!.value).toBe('0')
    expect(visible(host.querySelector<HTMLElement>('.c-fallback'))).toBe(false)
  })

  it('搜索命中强制显示可编辑；清空搜索后按选中值状态收起', () => {
    const { host, ctx } = paintText()
    setSearch(host, ctx, '旋转')
    expect(visible(row(host, 'ap-rotate'))).toBe(true)
    expect(row(host, 'ap-rotate')!.querySelector<HTMLInputElement>('input.pd-step-input')!.disabled).toBe(false)
    expect(visible(host.querySelector<HTMLElement>('.c-fallback'))).toBe(false)
    setSearch(host, ctx, '')
    expect(visible(row(host, 'ap-rotate'))).toBe(false)
    expect(visible(host.querySelector<HTMLElement>('.c-fallback'))).toBe(true)
  })

  it('重置按钮回到出厂默认后收起并重新出现覆盖默认入口', () => {
    const { host, ctx, el } = paintText({ rotate: 45 })
    expect(visible(row(host, 'ap-rotate'))).toBe(true)
    resetOf(host, 'ap-rotate').click()
    ctx.repaint()
    expect(el.options.rotate).toBeUndefined()
    expect(visible(row(host, 'ap-rotate'))).toBe(false)
    expect(visible(host.querySelector<HTMLElement>('.c-fallback'))).toBe(true)
  })

  it('保持 90° 步进与自由角度门禁（文本可自由输入，90° 步进不变）', () => {
    const { host, ctx, el } = paintText()
    host.querySelector<HTMLButtonElement>('.c-fallback button')!.click()
    expect(row(host, 'ap-rotate')!.querySelector<HTMLInputElement>('input.pd-step-input')!.disabled).toBe(false)
    row(host, 'ap-rotate')!.querySelectorAll<HTMLButtonElement>('.pd-rotate-btn')[1]!.click()
    expect(el.options.rotate).toBe(90)
    ctx.repaint()
    row(host, 'ap-rotate')!.querySelectorAll<HTMLButtonElement>('.pd-rotate-btn')[0]!.click()
    expect(ctx.store.elements[0]!.options.rotate).toBe(0)
  })
})

describe('修正点 1：margin 显式 0 与未设/重置区分', () => {
  it('四向显式 0 保留写回且不删键，与 undefined 严格区分', () => {
    const { host, ctx, el } = paintText()
    for (const [key, option, label] of [
      ['ps-margin-top', 'marginTop', '上'],
      ['ps-margin-right', 'marginRight', '右'],
      ['ps-margin-bottom', 'marginBottom', '下'],
      ['ps-margin-left', 'marginLeft', '左'],
    ] as const) {
      expect(row(host, key)?.querySelector('.pd-label')?.textContent).toContain(label)
      commitNumber(host, ctx, key, '0')
      expect(Reflect.get(el.options, option), `${option} 应保留显式 0`).toBe(0)
      expect(option in el.options).toBe(true)
      expect(row(host, key)!.querySelector<HTMLInputElement>('input.pd-step-input')!.value).toBe('0')
    }
    expect(ctx.store.elements[0]!.options.marginTop).toBe(0)
  })

  it('重置写回出厂默认（undefined），JSON 序列化后删键', () => {
    const { host, ctx, el } = paintText({ marginTop: 3, marginLeft: 0 })
    expect(el.options.marginTop).toBe(3)
    resetOf(host, 'ps-margin-top').click()
    ctx.repaint()
    expect(el.options.marginTop).toBeUndefined()
    expect(JSON.stringify(el.options)).not.toContain('"marginTop"')
    expect(el.options.marginLeft).toBe(0)
  })
})

describe('修正点 3~5：wordWrap / keepLineBreaks / autoWidth 显式布尔', () => {
  it('wordWrap 区分显式 false、显式 true 与未设，重置回出厂默认', () => {
    const { host, ctx, el } = paintText()
    commitSwitch(host, ctx, 'ap-word-wrap', false)
    expect(el.options.wordWrap).toBe(false)
    expect(row(host, 'ap-word-wrap')!.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(false)
    commitSwitch(host, ctx, 'ap-word-wrap', true)
    expect(el.options.wordWrap).toBe(true)
    resetOf(host, 'ap-word-wrap').click()
    ctx.repaint()
    expect(el.options.wordWrap).toBeUndefined()
    expect(visible(row(host, 'ap-word-wrap'))).toBe(true)
    expect(row(host, 'ap-word-wrap')!.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(true)
  })

  it('keepLineBreaks 区分显式 false、显式 true 与未设，重置回出厂默认', () => {
    const { host, ctx, el } = paintText({ keepLineBreaks: true })
    expect(row(host, 'ap-keep-line-breaks')!.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(true)
    commitSwitch(host, ctx, 'ap-keep-line-breaks', false)
    expect(el.options.keepLineBreaks).toBe(false)
    expect(JSON.stringify(el.options)).toContain('"keepLineBreaks":false')
    expect(row(host, 'ap-keep-line-breaks')!.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(false)
    resetOf(host, 'ap-keep-line-breaks').click()
    ctx.repaint()
    expect(el.options.keepLineBreaks).toBeUndefined()
    expect(row(host, 'ap-keep-line-breaks')!.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(false)
  })

  it('autoWidth 未设与显式 false 分开，显式 true 与重置回出厂默认', () => {
    const { host, ctx, el } = paintText()
    expect(el.options.autoWidth === undefined).toBe(true)
    expect(row(host, 'cb-auto-width')!.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(false)
    commitSwitch(host, ctx, 'cb-auto-width', true)
    expect(el.options.autoWidth).toBe(true)
    commitSwitch(host, ctx, 'cb-auto-width', false)
    expect(el.options.autoWidth).toBe(false)
    expect(JSON.stringify(el.options)).toContain('"autoWidth":false')
    resetOf(host, 'cb-auto-width').click()
    ctx.repaint()
    expect(el.options.autoWidth).toBeUndefined()
    expect(ctx.store.elements[0]!.options.autoWidth).toBeUndefined()
  })
})

describe('B 档内容内边距行内折叠', () => {
  it('默认收起：字段节点仍在 DOM，共用 pd-divider 与右侧 collapse-toggle，无独立卡片区块', () => {
    const { host } = paintText()
    const fold = host.querySelector<HTMLElement>('[data-fold-key="content-padding"]')!
    expect(fold).toBeTruthy()
    expect(fold.classList.contains('property-group')).toBe(false)
    const divider = fold.querySelector<HTMLElement>(':scope > .fold-head > h3.pd-divider')!
    expect(divider.textContent?.trim()).toBe('内边距 (mm)')
    const toggle = fold.querySelector<HTMLButtonElement>(':scope > .fold-head .collapse-toggle')!
    expect(toggle.tagName).toBe('BUTTON')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(toggle.getAttribute('aria-label')).toContain('展开「内边距 (mm)」')
    expect(toggle.dataset.tip).toBe('展开「内边距 (mm)」：点击展开，查看并编辑组内字段')
    const body = fold.querySelector<HTMLElement>(':scope > .fold-body')!
    expect(visible(body)).toBe(false)
    expect(body.querySelector('.margin-grid')).toBeTruthy()
    expect(body.querySelectorAll('.margin-grid > [data-prop-key]')).toHaveLength(4)
    for (const key of ['cp-top', 'cp-right', 'cp-bottom', 'cp-left']) {
      expect(row(host, key)).toBeTruthy()
    }
    expect(body.textContent).toContain('内边距作用于边框内的内容盒')
  })

  it('点击折叠按钮可展开/收起，aria 与 tip 随状态切换', () => {
    const { host } = paintText()
    const toggle = () => host.querySelector<HTMLButtonElement>('[data-fold-key="content-padding"] > .fold-head .collapse-toggle')!
    const body = () => host.querySelector<HTMLElement>('[data-fold-key="content-padding"] > .fold-body')!
    expect(visible(body())).toBe(false)
    toggle().click()
    expect(visible(body())).toBe(true)
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(toggle().dataset.tip).toBe('收起「内边距 (mm)」：点击折叠，隐藏组内字段')
    toggle().click()
    expect(visible(body())).toBe(false)
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
  })

  it('非默认值（任一 contentPadding > 0）自动展开；显式 0 不触发自动展开', () => {
    const auto = paintText({ contentPaddingBottom: 2 })
    expect(visible(auto.host.querySelector<HTMLElement>('[data-fold-key="content-padding"] > .fold-body'))).toBe(true)
    expect(auto.host.querySelector('.fold-head .collapse-toggle')!.getAttribute('aria-expanded')).toBe('true')
    const zero = paintText({ contentPaddingTop: 0 })
    expect(visible(zero.host.querySelector<HTMLElement>('[data-fold-key="content-padding"] > .fold-body'))).toBe(false)
  })

  it('搜索命中「内边距」或字段时展开并随搜索清空恢复', () => {
    const { host, ctx } = paintText()
    const body = () => host.querySelector<HTMLElement>('[data-fold-key="content-padding"] > .fold-body')!
    expect(visible(body())).toBe(false)
    setSearch(host, ctx, '内边距')
    expect(visible(body())).toBe(true)
    expect(visible(row(host, 'cp-top'))).toBe(true)
    setSearch(host, ctx, 'contentPaddingLeft')
    expect(visible(body())).toBe(true)
    expect(visible(row(host, 'cp-left'))).toBe(true)
    setSearch(host, ctx, '')
    expect(visible(body())).toBe(false)
  })
})

describe('历史模板加载-保存往返守恒', () => {
  it('不新增默认键、不删除显式键、不静默改写既有显式值', () => {
    const store = new DesignerStore()
    const legacy = {
      paperSize: 'A4', orientation: 'portrait',
      elements: [{
        id: 'legacy-1', type: 'text',
        options: {
          left: 12, top: 8, width: 90, height: 12, formatter: 'abc',
          rotate: 0, marginTop: 0, marginLeft: 2,
          wordWrap: false, keepLineBreaks: false, autoWidth: false,
          contentPaddingRight: 2, contentPaddingLeft: 0,
        },
      }],
    }
    store.loadTemplate(legacy as never)
    const el = store.elements[0]!
    const before = JSON.parse(JSON.stringify(el.options)) as Record<string, unknown>
    const state: ShellState = {
      leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
      openDd: null, collapsedGroups: new Set(), renamingPage: null,
    }
    const host = document.createElement('div')
    document.body.replaceChildren(host)
    const ctx: ShellCtx = {
      store, format: new FormatToolbar(store), state,
      repaint: () => { clear(host); render(renderPropertyPanel(ctx), host) },
      fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
    }
    ctx.repaint()
    const json = JSON.parse(store.getTemplateJson()) as { elements: { options: Record<string, unknown> }[] }
    expect(json.elements[0]!.options).toEqual(before)
    expect(json.elements[0]!.options.rotate).toBe(0)
    expect(json.elements[0]!.options.marginTop).toBe(0)
    expect(json.elements[0]!.options.wordWrap).toBe(false)
    expect(json.elements[0]!.options.keepLineBreaks).toBe(false)
    expect(json.elements[0]!.options.autoWidth).toBe(false)
  })
})
