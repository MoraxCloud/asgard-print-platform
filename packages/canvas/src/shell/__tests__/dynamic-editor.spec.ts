// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'
import { resolveDynamicDesignElement } from '../elements'
import { renderTable } from '../table'
import { parseDynamicRules, stringifyDynamicRules } from '../dynamic-editor.js'

describe('动态规则编辑器解析', () => {
  it('合法 JSON 写回规则对象', () => {
    expect(parseDynamicRules('{"visible":"urgent","color":"\'#f00\'"}'))
      .toEqual({ visible: 'urgent', color: "'#f00'" })
  })

  it('非法 JSON 抛出可读错误', () => {
    expect(() => parseDynamicRules('{visible: urgent}')).toThrow(/JSON/)
  })

  it('未知目标键被拒绝', () => {
    expect(() => parseDynamicRules('{"tableRows":"[]"}')).toThrow(/tableRows/)
  })

  it('非字符串表达式被拒绝', () => {
    expect(() => parseDynamicRules('{"fontSize":18}')).toThrow(/fontSize/)
  })

  it('序列化保持稳定缩进', () => {
    expect(stringifyDynamicRules({ visible: 'urgent' })).toBe('{\n  "visible": "urgent"\n}')
  })
})

describe('属性台动态编辑入口', () => {
  it('只渲染动态规则编辑器并拒绝非法目标键', () => {
    const store = new DesignerStore()
    store.addElement('text', { dynamic: { visible: 'urgent' } })
    const element = store.elements[0]!
    store.selectOne(element.id)
    const state: ShellState = {
      leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
      openDd: null, collapsedGroups: new Set(), renamingPage: null,
    }
    const ctx: ShellCtx = {
      store, format: new FormatToolbar(store), state, repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
    } as ShellCtx
    const host = document.createElement('div')
    render(renderPropertyPanel(ctx), host)
    const editors = host.querySelectorAll<HTMLTextAreaElement>('textarea.pd-input')
    expect(editors).toHaveLength(1)
    expect(editors[0]!.value).toBe(stringifyDynamicRules({ visible: 'urgent' }))
    editors[0]!.value = '{"tableRows":"[]"}'
    editors[0]!.dispatchEvent(new Event('change', { bubbles: true }))
    expect(element.options.dynamic).toEqual({ visible: 'urgent' })
    expect(host.querySelector('.dynamic-editor-error')?.textContent).toContain('tableRows')
    editors[0]!.value = '{"color":"\'#f00\'"}'
    editors[0]!.dispatchEvent(new Event('change', { bubbles: true }))
    expect(element.options.dynamic).toEqual({ color: "'#f00'" })
  })

  it('支持点号路径解析、颜色 fx 快捷绑定与可视化条件规则增删改', () => {
    expect(parseDynamicRules('{"borders.bottom.color":"\'#dc2626\'"}')).toEqual({
      'borders.bottom.color': "'#dc2626'",
    })

    const store = new DesignerStore()
    store.addElement('text', { color: '#333333' })
    const element = store.elements[0]!
    store.selectOne(element.id)
    const state: ShellState = {
      leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
      openDd: null, collapsedGroups: new Set(), renamingPage: null,
    }
    const ctx: ShellCtx = {
      store, format: new FormatToolbar(store), state, repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false,
      host: { fonts: [], designData: [{ amount: -50, status: 'OVERDUE' }] },
    } as ShellCtx
    const host = document.createElement('div')
    render(renderPropertyPanel(ctx), host)

    // 1. 颜色旁路 fx 绑定（#IKYBKH）
    const fxInput = host.querySelector<HTMLInputElement>('input[data-fx-input="color"]')
    expect(fxInput).not.toBeNull()
    fxInput!.value = "amount < 0 ? '#dc2626' : '#333333'"
    fxInput!.dispatchEvent(new Event('change', { bubbles: true }))
    expect(element.options.dynamic?.color).toBe("amount < 0 ? '#dc2626' : '#333333'")

    // 元素页签不再渲染可视化条件规则，只保留 dynamic JSON 与 6 个 fx 快捷绑定
    const elementPane = host.querySelector<HTMLElement>('[data-pane="prop:element"]')!
    expect(elementPane.querySelector('.pd-visual-rules')).toBeNull()
    expect(elementPane.querySelector('[data-prop-key="ad-logic"]')).toBeNull()
    expect(elementPane.querySelector('[data-prop-key="ad-bindings"] textarea.pd-input')).not.toBeNull()
    for (const key of ['color', 'backgroundColor', 'fontSize', 'fontWeight', 'opacity', 'borderRadius']) {
      expect(elementPane.querySelector(`input[data-fx-input="${key}"]`)).not.toBeNull()
    }

    // 2. 切换到规则页签添加条件规则（复用既有编辑器）
    state.propTab = 'rules'
    const hostRules = document.createElement('div')
    render(renderPropertyPanel(ctx), hostRules)
    const rulesPane = hostRules.querySelector<HTMLElement>('[data-pane="prop:rules"]')!
    const addBtn = rulesPane.querySelector<HTMLButtonElement>('.pd-rule-add')
    expect(addBtn).not.toBeNull()
    addBtn!.click()
    expect(element.options.rules).toHaveLength(1)

    // 3. 画布预览消费 options.rules + 点号路径与隐藏占位
    element.options.rules = [
      {
        when: { field: 'status', op: 'eq', value: 'OVERDUE' },
        set: { color: '#dc2626', opacity: 0.8, 'borders.bottom.color': '#dc2626' },
      },
    ]
    const resolved = resolveDynamicDesignElement(element, { amount: -50, status: 'OVERDUE' })
    expect(resolved.hidden).toBe(false)
    expect(resolved.el.options.color).toBe('#dc2626')
    expect(resolved.el.options.opacity).toBe(0.8)
    expect(resolved.el.options.borders?.bottom?.color).toBe('#dc2626')

    // 4. 多条件 AND/OR、多属性动作与 stopOnMatch
    const host2 = document.createElement('div')
    render(renderPropertyPanel(ctx), host2)
    const rulesPane2 = host2.querySelector<HTMLElement>('[data-pane="prop:rules"]')!
    rulesPane2.querySelector<HTMLButtonElement>('.pd-rule-add-cond')!.click()
    expect((element.options.rules![0]!.when as any).logic).toBe('and')
    expect((element.options.rules![0]!.when as any).conditions).toHaveLength(2)

    rulesPane2.querySelector<HTMLButtonElement>('.pd-rule-add-action')!.click()
    expect(Object.keys(element.options.rules![0]!.set).length).toBeGreaterThanOrEqual(2)

    const stopCb = rulesPane2.querySelector<HTMLInputElement>('.pd-rule-stop')!
    stopCb.checked = true
    stopCb.dispatchEvent(new Event('change', { bubbles: true }))
    expect(element.options.rules![0]!.stopOnMatch).toBe(true)

    // 6. 表格行级/单元格级规则在画布设计态实时预览
    const tblStore = new DesignerStore()
    tblStore.addElement('table', {
      dataSource: 'items',
      tableColWidths: [60],
      tableRows: [
        {
          id: 'r0',
          type: 'data',
          height: 8,
          rules: [{ when: { field: 'urgent', op: 'eq', value: true }, set: { backgroundColor: '#fef2f2' } }],
          cells: [
            {
              id: 'c0',
              formatter: '{name}',
              rules: [{ when: { field: 'amount', op: 'lt', value: 0 }, set: { color: '#dc2626', fontWeight: 'bold' } }],
            },
          ],
        },
      ],
    })
    const tblHost = document.createElement('div')
    render(renderTable(tblStore.elements[0]!, tblStore, () => {}, [{ items: [{ name: '退款', urgent: true, amount: -10 }] }]), tblHost)
    const td = tblHost.querySelector('td') as HTMLTableCellElement | null
    expect(td).not.toBeNull()
    expect(td!.style.color).toMatch(/#dc2626|rgb\(220,\s*38,\s*38\)/i)
    expect(td!.style.backgroundColor).toMatch(/#fef2f2|rgb\(254,\s*242,\s*242\)/i)
    expect(td!.style.fontWeight).toBe('bold')
  })
})
