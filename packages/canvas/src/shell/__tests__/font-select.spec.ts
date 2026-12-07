// @vitest-environment happy-dom
// 字体候选列表验收：对照 Vue 3 轨 的 property/FontSelect.vue
// （类名 / aria / 行构成 / 键盘上下选择 + 回车确认 + Esc 关闭 / 展开态跨重绘保持 / 浮层放置档）。
import { describe, it, expect, vi } from 'vitest'
import { h, render } from '../../core/h'
import type { ShellState } from '../controls'
import { renderFontSelect } from '../font-select'

const FONTS = [
  { family: 'SimSun' }, { family: 'SimHei' }, { family: 'Microsoft YaHei' }, { family: 'KaiTi' },
]
const FAMILIES = FONTS.map(f => f.family)

// 提示行文案（cat.log-only：三语由 core 语义键提供，测试锁定 zh-CN 基线）
const notDeclared = (v: string) => `${v}（未随模板提供）`
const EMPTY_CATALOG = '模板未声明字体，将使用全局兜底字体栈；请由宿主或模板提供离线字体'
const NO_MATCH = '无匹配字体；仅可选择模板已声明的字体'

function makeState(): ShellState {
  return {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
}

interface MountArgs {
  state: ShellState
  value?: string
  placeholder?: string
  disabled?: boolean
  fonts?: readonly { family: string; label?: string }[]
}

/** 挂一次字体控件（等价于外壳的一帧重绘） */
function mount(args: MountArgs, id = 'prop-font') {
  const picked: (string | undefined)[] = []
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const node = render(h('div', { class: 'pd-field' }, [renderFontSelect({
    id,
    state: args.state,
    fonts: args.fonts ?? FONTS,
    value: args.value,
    placeholder: args.placeholder,
    disabled: args.disabled,
    onChange: v => picked.push(v),
  })]), host) as HTMLElement
  const input = node.querySelector<HTMLInputElement>('.font-select-input')!
  // Vue 3 轨的 `<ul v-if="open">`：收起态列表节点整体不存在，断言按「有无节点」而非 hidden
  const list = () => node.querySelector<HTMLElement>('.font-select-list')
  const rows = () => Array.from(list()?.querySelectorAll<HTMLElement>('.font-select-option') ?? [])
  return {
    host, input, list, rows, picked, state: args.state,
    labels: () => rows().map(li => li.textContent ?? ''),
    key: (k: string) => input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })),
    focus: () => input.dispatchEvent(new FocusEvent('focus')),
    blur: () => input.dispatchEvent(new FocusEvent('blur')),
    type: (v: string) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })) },
    clickRow: (i: number) => rows()[i]!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
  }
}

describe('font-select 结构与 aria（对照 FontSelect.vue）', () => {
  it('.font-select > input.pd-input.font-select-input + ul.font-select-list[role=listbox]', () => {
    const m = mount({ state: makeState() })
    expect(m.host.querySelector('.font-select')).toBeTruthy()
    expect(m.input.className).toBe('pd-input font-select-input')
    expect(m.input.getAttribute('role')).toBe('combobox')
    expect(m.input.getAttribute('aria-autocomplete')).toBe('list')
    expect(m.input.autocomplete).toBe('off')
    // 未展开：列表不出图（Vue 3 轨 的 v-if="open"）
    expect(m.list()).toBe(null)
    expect(m.rows().length).toBe(0)
    expect(m.input.getAttribute('aria-expanded')).toBe('false')

    m.focus()
    expect(m.list()!.getAttribute('role')).toBe('listbox')
    expect(m.list()!.id).toBe('font-select-list-prop-font')
    expect(m.input.getAttribute('aria-controls')).toBe(m.list()!.id)
  })

  it('空值行文案 = placeholder；候选只有宿主清单，没有内置字体档', () => {
    const m = mount({ state: makeState(), placeholder: '继承默认' })
    m.focus()
    expect(m.labels()).toEqual(['继承默认', ...FAMILIES])
    expect(m.list()).toBeTruthy()
    expect(m.input.getAttribute('aria-expanded')).toBe('true')
    expect(m.rows().every(li => li.getAttribute('role') === 'option')).toBe(true)
  })

  it('裸字符串族名不入候选（与画布同判据：候选只来自字体声明条目）', () => {
    const m = mount({ state: makeState(), fonts: ['SimSun', 'SimHei'] as never })
    m.focus()
    // 只剩空值行 + 空态提示，不会凭空造出没有字体文件的两档
    expect(m.labels()).toEqual(['默认', EMPTY_CATALOG])
  })

  it('当前值不在清单内：保留原值 + 不可提交的「未随模板提供」提示（点击/Enter 都不提交）', () => {
    const m = mount({ state: makeState(), value: 'Zapfino' })
    m.focus()
    expect(m.labels()).toEqual(['默认', notDeclared('Zapfino'), ...FAMILIES])
    // 提示行置灰且声明 aria-disabled，不是可选项
    expect(m.rows()[1]!.classList.contains('is-muted')).toBe(true)
    expect(m.rows()[1]!.getAttribute('aria-disabled')).toBe('true')
    // 输入框继续显示原值，不静默清除
    expect(m.input.value).toBe('Zapfino')
    m.clickRow(1)
    m.key('Enter')
    expect(m.picked).toEqual([])
    expect(m.input.value).toBe('Zapfino')
  })

  it('宿主声明了展示名（label）：候选显示「名称（族名）」，提交值仍是族名', () => {
    const m = mount({
      state: makeState(),
      fonts: [{ family: 'Microsoft YaHei', label: '微软雅黑' }, { family: 'SimHei' }],
    })
    m.focus()
    expect(m.labels()).toEqual([
      '默认', '微软雅黑（Microsoft YaHei）', 'SimHei',
    ])
    m.clickRow(1)
    expect(m.picked).toEqual(['Microsoft YaHei'])
    expect(m.input.value).toBe('微软雅黑')
  })
})

describe('font-select 键盘与选择口径', () => {
  it('展开时高亮落在当前值所在行（避免误按 Enter 改掉字体）', () => {
    const m = mount({ state: makeState(), value: 'SimHei' })
    m.focus()
    expect(m.rows()[2]!.classList.contains('is-active')).toBe(true)
    expect(m.input.getAttribute('aria-activedescendant')).toBe('font-select-list-prop-font-2')
  })

  it('向下键 + 回车：提交高亮行的族名', () => {
    const m = mount({ state: makeState() })
    m.focus()            // 高亮 = 空值行(0)
    m.key('ArrowDown')   // → SimSun(1)
    m.key('ArrowDown')   // → SimHei(2)
    m.key('Enter')
    expect(m.picked).toEqual(['SimHei'])
    expect(m.list()).toBe(null)
    expect(m.input.value).toBe('SimHei')
  })

  it('点空值行 = 清空字体（提交 undefined）', () => {
    const m = mount({ state: makeState(), value: 'SimSun' })
    m.focus()
    expect(m.rows()[0]!.textContent).toBe('默认')
    m.clickRow(0)
    expect(m.picked).toEqual([undefined])
    expect(m.input.value).toBe('')
  })

  it('输入过滤：命中项按模糊档位排序；一条都没命中时只给不可提交提示', () => {
    const m = mount({ state: makeState() })
    // 'hei' 子串命中宿主 SimHei 与 Microsoft YaHei，同档保持清单原序
    m.type('hei')
    expect(m.labels()).toEqual(['SimHei', 'Microsoft YaHei'])
    m.type('Zap')
    expect(m.labels()).toEqual([NO_MATCH])
    expect(m.rows()[0]!.classList.contains('is-muted')).toBe(true)
    expect(m.rows()[0]!.getAttribute('aria-disabled')).toBe('true')
    // 无匹配时不高亮任何行，Enter 既不提交也不改写输入框
    expect(m.input.getAttribute('aria-activedescendant')).toBe('')
    m.key('Enter')
    expect(m.picked).toEqual([])
    expect(m.input.value).toBe('Zap')
    expect(m.list()).toBeTruthy()
  })

  it('catalog 为空：只剩清除行 + 空态提示，输入任意值都无法提交', () => {
    const m = mount({ state: makeState(), fonts: [] })
    m.focus()
    expect(m.labels()).toEqual(['默认', EMPTY_CATALOG])
    const emptyRow = m.rows()[1]!
    expect(emptyRow.classList.contains('is-muted')).toBe(true)
    expect(emptyRow.getAttribute('aria-disabled')).toBe('true')
    m.type('BrandScript')
    expect(m.labels()).toEqual([EMPTY_CATALOG])
    m.key('Enter')
    m.clickRow(0)
    expect(m.picked).toEqual([])
    expect(m.input.value).toBe('BrandScript')
  })

  it('上下键跳过不可提交提示行，只在字体行/清除行上提交', () => {
    const m = mount({ state: makeState(), value: 'Zapfino' })
    m.focus()
    // 当前值不在清单：不高亮任何行
    expect(m.input.getAttribute('aria-activedescendant')).toBe('')
    m.key('ArrowDown')       // → 清除行(0)，跳过提示行(1)
    expect(m.rows()[0]!.classList.contains('is-active')).toBe(true)
    expect(m.input.getAttribute('aria-activedescendant')).toBe('font-select-list-prop-font-0')
    m.key('ArrowDown')       // → SimSun(2)，跳过提示行(1)
    expect(m.rows()[2]!.classList.contains('is-active')).toBe(true)
    expect(m.rows()[1]!.classList.contains('is-active')).toBe(false)
    expect(m.input.getAttribute('aria-activedescendant')).toBe('font-select-list-prop-font-2')
    m.key('Enter')
    expect(m.picked).toEqual(['SimSun'])
    expect(m.input.value).toBe('SimSun')
  })

  it('高亮停在清除行时 Enter 仍是清空字体（保留既有清除口径）', () => {
    const m = mount({ state: makeState(), value: 'KaiTi' })
    m.focus()
    m.key('ArrowUp')         // KaiTi(4) → SimHei(3) → ... 逐行上移
    m.key('ArrowUp')
    m.key('ArrowUp')
    m.key('ArrowUp')         // → 清除行(0)
    expect(m.rows()[0]!.classList.contains('is-active')).toBe(true)
    m.key('ArrowUp')         // 已在首行：不回绕
    expect(m.rows()[0]!.classList.contains('is-active')).toBe(true)
    m.key('Enter')
    expect(m.picked).toEqual([undefined])
  })

  it('Esc 关闭且不提交，输入框回到当前生效值（Vue 3 轨 的 onCancel）', () => {
    const m = mount({ state: makeState(), value: 'KaiTi' })
    m.focus()
    m.type('Sim')
    m.key('Escape')
    expect(m.list()).toBe(null)
    expect(m.picked).toEqual([])
    expect(m.input.value).toBe('KaiTi')
    expect(m.state.fontOpen).toBe(null)
  })

  it('失焦同样取消；点击候选项由 mousedown 抢先提交，不被 blur 吃掉', () => {
    const m = mount({ state: makeState() })
    m.focus()
    m.clickRow(1)
    expect(m.picked).toEqual(['SimSun'])
    m.blur()
    expect(m.picked).toEqual(['SimSun'])
  })

  it('禁用态不展开（格式栏无可用目标时置灰）', () => {
    const m = mount({ state: makeState(), disabled: true })
    m.focus()
    expect(m.list()).toBe(null)
    expect(m.input.disabled).toBe(true)
  })
})

describe('font-select 展开态跨重绘（外壳整体重绘模型）', () => {
  it('重绘后仍保持展开、过滤词与高亮行（不因 repaint 闪断）', () => {
    const state = makeState()
    const first = mount({ state })
    first.type('sim')          // 命中 SimSun / SimHei
    first.key('ArrowDown')     // 高亮 0 → 1
    expect(state.fontOpen).toEqual({ id: 'prop-font', query: 'sim', highlighted: 1 })

    const second = mount({ state })
    expect(second.list()).toBeTruthy()
    expect(second.input.value).toBe('sim')
    expect(second.rows()[1]!.classList.contains('is-active')).toBe(true)
    expect(second.labels()).toEqual(['SimSun', 'SimHei'])
  })

  it('展开态互斥：一个实例开着，另一个实例重绘时保持收起', () => {
    const state = makeState()
    const a = mount({ state }, 'prop-font')
    a.focus()
    expect(state.fontOpen?.id).toBe('prop-font')
    expect(mount({ state }, 'cell-font').list()).toBe(null)
    // 用户改点单元格字体：先 blur 掉前者（Vue 3 轨 同口径），再展开后者
    a.blur()
    expect(state.fontOpen).toBe(null)
    const b = mount({ state }, 'cell-font')
    b.focus()
    expect(state.fontOpen?.id).toBe('cell-font')
    expect(mount({ state }, 'cell-font').list()).toBeTruthy()
    expect(mount({ state }, 'prop-font').list()).toBe(null)
  })
})

/**
 * 浮层放置档（对照 Vue 3 轨 的 FontSelect.spec.ts，Gitee #IKP3MU）：
 * 可用区取最近裁剪祖先与视口的交集；下方装不下 200px 且上方更宽时挂 is-up。
 */
describe('font-select 浮层放置', () => {
  const rectOf = (top: number, height: number) => ({
    x: 0, y: top, left: 0, top, width: 150, height, right: 150, bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect)
  const LIST_HEIGHT = 200

  function mountInPane(inputTop: number, paneTop: number, paneBottom: number, clipped = true) {
    const rects = new WeakMap<Element, DOMRect>()
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const hit = rects.get(this)
      if (hit) return hit
      if (this.classList?.contains('font-select-list')) return rectOf(0, LIST_HEIGHT)
      return rectOf(0, 0)
    })
    const pane = document.createElement('div')
    if (clipped) pane.style.overflowY = 'auto'
    rects.set(pane, rectOf(paneTop, paneBottom - paneTop))
    document.body.replaceChildren(pane)
    const node = render(h('div', { class: 'pd-field' }, [renderFontSelect({
      id: 'prop-font',
      state: makeState(),
      fonts: FONTS,
      value: 'SimSun',
      onChange: () => {},
    })]), pane) as HTMLElement
    const input = node.querySelector<HTMLInputElement>('.font-select-input')!
    rects.set(input, rectOf(inputTop, 26))
    return {
      input,
      list: () => node.querySelector<HTMLElement>('.font-select-list'),
      restore: () => { spy.mockRestore(); pane.remove() },
    }
  }

  it('下方装不下且上方更宽时列表挂 is-up', () => {
    // 可用区 0..500；输入框 470..496 → 下方 0，上方 466
    const t = mountInPane(470, 0, 500)
    t.input.dispatchEvent(new FocusEvent('focus'))
    expect(t.list()!.className).toContain('is-up')
    t.restore()
  })

  it('下方够用 200px 时不挂 is-up', () => {
    // 可用区 0..500；输入框 100..126 → 下方 370
    const t = mountInPane(100, 0, 500)
    t.input.dispatchEvent(new FocusEvent('focus'))
    expect(t.list()!.className).not.toContain('is-up')
    t.restore()
  })

  it('无裁剪祖先时按视口下沿判定', () => {
    const spy = vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(768)
    // 视口 768：输入框 700..726 → 下方 38 装不下 200，上方 696
    const t = mountInPane(700, 0, 768, false)
    t.input.dispatchEvent(new FocusEvent('focus'))
    expect(t.list()!.className).toContain('is-up')
    t.restore()
    spy.mockRestore()
  })
})
