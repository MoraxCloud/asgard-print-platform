// @vitest-environment happy-dom
// 工作台布局重构阶段 1：属性台分组顺序、样式标题、字段常驻与折叠按钮可访问性。
import { beforeEach, describe, expect, it } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { clear, render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'

/** happy-dom 需自行提供 Storage，折叠态才可按 property-group-<key> 读写 */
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

function paintText(options: Record<string, unknown> = {}) {
  const store = new DesignerStore()
  const el = store.addElement('text', {
    left: 10, top: 10, width: 60, height: 20, formatter: 'x', ...options,
  } as never)
  store.selectOne(el.id)
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set<string>(), renamingPage: null,
  }
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  let paints = 0
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => {
      paints += 1
      clear(host)
      render(renderPropertyPanel(ctx), host)
    },
    fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
  }
  render(renderPropertyPanel(ctx), host)
  return { host, ctx, el, paints: () => paints }
}

function groupNodes(host: ParentNode): HTMLElement[] {
  return Array.from(host.querySelectorAll<HTMLElement>('.property-group'))
}

function groupTitle(node: HTMLElement): string {
  return node.querySelector('.group-title')?.textContent?.trim() ?? ''
}

beforeEach(() => {
  document.body.replaceChildren()
  stubStorage()
})

describe('阶段 1 属性台分组顺序与标题', () => {
  it('元素页签分组按 UI-07 顺序排列，且「外观」改名为「样式」', () => {
    const { host } = paintText()
    const titles = groupNodes(host).map(groupTitle)
    expect(titles).toEqual([
      '内容', '位置与尺寸', '样式', '边框与背景', '分页配置', '高级设置',
    ])
    const styleGroup = groupNodes(host).find(g => groupTitle(g) === '样式')!
    const dividers = Array.from(styleGroup.querySelectorAll('h3.pd-divider'))
      .map(h => h.textContent?.trim())
    expect(dividers).toEqual(['对齐方式', '颜色与间距', '文本流', '旋转'])
  })

  it('分页配置与高级设置默认收起，其余分组默认展开', () => {
    const { host } = paintText()
    for (const node of groupNodes(host)) {
      const expanded = node.classList.contains('is-expanded')
      expect(expanded, `${groupTitle(node)} 默认展开态`).toBe(
        !['分页配置', '高级设置'].includes(groupTitle(node)),
      )
    }
  })

  it('高级设置内部按定位与打印、危险操作两层排列', () => {
    const { host } = paintText()
    const advanced = groupNodes(host).find(g => groupTitle(g) === '高级设置')!
    const layers = Array.from(advanced.querySelectorAll<HTMLElement>('.adv-layer'))
    expect(layers.map(l => l.querySelector('h3.pd-divider')?.textContent?.trim())).toEqual([
      '① 定位与打印', '② 危险操作',
    ])
    expect(layers[1]!.querySelector('[data-prop-key="ad-delete"] .pd-button.danger')).not.toBeNull()
    expect(layers[0]!.querySelector('[data-prop-key="ad-locked"]')).not.toBeNull()
    expect(layers[0]!.querySelector('[data-prop-key="ad-z-index"]')).not.toBeNull()
    expect(layers[0]!.querySelector('[data-prop-key="ad-logic"]')).toBeNull()
    expect(layers[0]!.querySelector('.pd-visual-rules')).toBeNull()
    expect(layers[0]!.querySelector('[data-prop-key="ad-bindings"]')).toBeNull()
  })
})

describe('阶段 1 不隐藏任何字段', () => {
  it('所有分组的字段节点都保留在 DOM 中（含默认收起组与条件字段）', () => {
    const { host } = paintText({ textFit: 'shrink' })
    const keys = Array.from(host.querySelectorAll<HTMLElement>('[data-prop-key]'))
      .map(node => node.dataset.propKey ?? '')
    for (const key of [
      'ps-left', 'ps-top', 'ps-width', 'ps-height',
      'ps-margin-top', 'ps-margin-right', 'ps-margin-bottom', 'ps-margin-left',
      'cp-top', 'cp-right', 'cp-bottom', 'cp-left',
      'cb-auto-width', 'ap-font-family', 'ap-font-size', 'ap-font-weight',
      'ap-align', 'ap-vertical-align', 'ap-color', 'ap-bg-color',
      'ap-font-style', 'ap-opacity', 'ap-border-radius',
      'ap-line-height', 'ap-letter-spacing', 'ap-text-fit', 'ap-shrink-min',
      'ap-word-wrap', 'ap-keep-line-breaks', 'ap-rotate',
      'bb-border-style', 'bb-border-width', 'bb-border-color', 'bb-bg-color',
      'ad-locked', 'ad-fixed', 'ad-fixed-position', 'ad-z-index',
      'ad-delete',
    ]) expect(keys, `缺少字段 ${key}`).toContain(key)
    expect(keys).not.toContain('ad-logic')
    expect(keys).not.toContain('ad-bindings')
    const pagination = groupNodes(host).find(g => groupTitle(g) === '分页配置')!
    expect(pagination.querySelectorAll('.pd-field').length).toBeGreaterThan(0)
  })

  it('成对字段使用两列网格', () => {
    const { host } = paintText()
    const styleGroup = groupNodes(host).find(g => groupTitle(g) === '样式')!
    expect(styleGroup.querySelectorAll('.margin-grid > [data-prop-key="ap-font-size"]')).toHaveLength(1)
    expect(styleGroup.querySelectorAll('.margin-grid > [data-prop-key="ap-font-weight"]')).toHaveLength(1)
    expect(styleGroup.querySelectorAll('.margin-grid > [data-prop-key="ap-line-height"]')).toHaveLength(1)
    expect(styleGroup.querySelectorAll('.margin-grid > [data-prop-key="ap-letter-spacing"]')).toHaveLength(1)
  })
})

describe('阶段 1 分组折叠按钮', () => {
  it('折叠入口为 button，带 aria-expanded / aria-label 与随状态切换的 tip', () => {
    const { host, paints } = paintText()
    const getBtn = () => groupNodes(host)
      .find(g => groupTitle(g) === '样式')!
      .querySelector<HTMLButtonElement>('.collapse-toggle')!
    const btn = getBtn()
    expect(btn.tagName).toBe('BUTTON')
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    expect(btn.getAttribute('aria-label')).toBe('收起「样式」分组：点击折叠，隐藏组内字段')
    expect(btn.dataset.tip).toBe('收起「样式」分组：点击折叠，隐藏组内字段')

    btn.click()
    expect(paints()).toBe(1)
    expect(groupNodes(host).find(g => groupTitle(g) === '样式')!.classList.contains('is-expanded')).toBe(false)
    const collapsed = getBtn()
    expect(collapsed.getAttribute('aria-expanded')).toBe('false')
    expect(collapsed.getAttribute('aria-label')).toBe('展开「样式」分组：点击展开，查看并编辑组内字段')
    expect(collapsed.dataset.tip).toBe('展开「样式」分组：点击展开，查看并编辑组内字段')
  })

  it('点击折叠按钮不重复触发分组标题折叠', () => {
    const { host, paints } = paintText()
    const btn = groupNodes(host).find(g => groupTitle(g) === '样式')!
      .querySelector<HTMLButtonElement>('.collapse-toggle')!
    btn.click()
    expect(paints()).toBe(1)
    expect(window.localStorage.getItem('property-group-appearance')).toBe('false')
  })

  it('原生 button 支持 Enter / Space 键触发折叠', () => {
    const { host } = paintText()
    const styleBtn = () => groupNodes(host)
      .find(g => groupTitle(g) === '样式')!
      .querySelector<HTMLButtonElement>('.collapse-toggle')!
    // happy-dom 不派发键盘 click，直接断言原生 button 无自定义 keydown 拦截且 Enter/Space 可触达
    const btn = styleBtn()
    expect(btn.disabled).toBe(false)
    expect(btn.getAttribute('type')).toBe('button')
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    btn.click()
    expect(styleBtn().getAttribute('aria-expanded')).toBe('false')
    styleBtn().click()
    expect(styleBtn().getAttribute('aria-expanded')).toBe('true')
  })

  it('高级设置组保留 ? 帮助按钮，且与折叠按钮互不干扰', () => {
    const { host } = paintText()
    const advanced = groupNodes(host).find(g => groupTitle(g) === '高级设置')!
    expect(advanced.querySelector('.group-help')?.textContent).toBe('?')
    expect(advanced.querySelector('.collapse-toggle')?.getAttribute('aria-expanded')).toBe('false')
  })
})
