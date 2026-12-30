// @vitest-environment happy-dom
// 素材台元素页签两列栅格（对照 Vue 3 轨 的 LeftPanelTwoColumn.spec.ts）：
// 元素页签挂 material-grid、文本较长的素材带 material-card--wide 独占整行；字段/图层页签保持单列。
import { describe, it, expect, beforeEach } from 'vitest'
import type { DesignerStore } from '../core/store'
import { PrintDesignerElement, definePrintDesigner } from '../print-designer'
import { registerElementDefinition } from '../core/element-definitions'

/** happy-dom 该版本未实现 Storage：面板折叠态读写需要 localStorage */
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

/** repaint 走 requestAnimationFrame，断言前先等一帧 */
function frame() {
  return new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}

async function mountDesigner() {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  const store = (el as unknown as { store: DesignerStore }).store
  await frame() // paint() 走 rAF，等首帧画出来才能取到节点
  return { root: el.shadowRoot!, store }
}

beforeEach(() => stubStorage())

describe('print-designer 素材台两列栅格（对照 Vue 3 轨）', () => {
  it('只有元素页签挂两列栅格，字段与图层页签保持单列', async () => {
    const { root } = await mountDesigner()
    const panes = Array.from(root.querySelectorAll<HTMLElement>('.pd-tab-pane'))
      .filter(pane => pane.closest('.left-tabs'))
    expect(panes).toHaveLength(3)
    expect(panes[0]!.classList.contains('material-grid')).toBe(true)
    expect(panes[1]!.classList.contains('material-grid')).toBe(false)
    expect(panes[2]!.classList.contains('material-grid')).toBe(false)
  })

  it('内置素材里「流式列表」文本较长独占整行，改短名后的「复选框」回到半行', async () => {
    const { root } = await mountDesigner()
    const cards = Array.from(root.querySelectorAll<HTMLElement>('.material-card'))
    expect(cards).toHaveLength(14)
    const wide = cards
      .filter(card => card.classList.contains('material-card--wide'))
      .map(card => card.querySelector('.material-label')?.textContent)
    expect(wide).toEqual(['流式列表', '布局容器'])
    expect(root.querySelector('[data-test="material-flowList"]')!.classList.contains('material-card--wide')).toBe(true)
    expect(root.querySelector('[data-test="material-checkboxLabel"]')!.querySelector('.material-label')?.textContent).toBe('复选框')
    expect(root.querySelector('[data-test="material-checkboxLabel"]')!.classList.contains('material-card--wide')).toBe(false)
    expect(root.querySelector('[data-test="material-layoutContainer"]')).toBeNull()
    expect(root.querySelector('[data-test="material-loopContainer"]')).toBeNull()
  })

  it('素材按频度重排（文本/条形码/二维码/图片/表格前置），且不再提供 HTML 素材入口', async () => {
    const { root } = await mountDesigner()
    const labels = Array.from(root.querySelectorAll<HTMLElement>('.material-label')).map(node => node.textContent)
    expect(labels.slice(0, 5)).toEqual(['文本', '条形码', '二维码', '图片', '表格'])
    expect(labels.slice(labels.indexOf('表格'), labels.indexOf('表格') + 3)).toEqual(['表格', '横线', '竖线'])
    expect(labels.slice(-3)).toEqual(['流式列表', '布局容器', '区块'])
    expect(labels).not.toContain('HTML')
    expect(root.querySelector('[data-test="material-html"]')).toBeNull()
    expect(root.querySelector('[data-test="material-div"]')).not.toBeNull()
    expect(root.querySelector('[data-test="material-cell"]')).not.toBeNull()
    expect(root.querySelector('[data-test="material-htmlDiv"]')).toBeNull()
  })

  it('插件语言包未注册时不显示裸 key，回退到定义的 label', async () => {
    // barChart 在 ELEMENT_LABEL_KEYS 里映射到 echarts.series.typeNames.bar；
    // 本测试环境未注册 echarts 语言包，tr(key) 会返回 key 本身。
    const release = registerElementDefinition({
      type: 'barChart', label: '自定义柱状图', icon: 'ChartColumn', material: true,
      propertyGroup: 'general',
    })
    try {
      const { root } = await mountDesigner()
      const node = root.querySelector('[data-test="material-barChart"] .material-label')
      expect(node?.textContent).toBe('自定义柱状图')
    } finally {
      release()
    }
  })
})
