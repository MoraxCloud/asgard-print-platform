// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'
import { resolveDynamicDesignElement } from '../elements'
import { renderTable } from '../table'

function makeCtx(store: DesignerStore, designData?: Record<string, unknown>[]): ShellCtx {
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  return {
    store, format: new FormatToolbar(store), state, repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false,
    host: { fonts: [], designData },
  } as ShellCtx
}

describe('属性台动态属性入口已隐藏', () => {
  it('不渲染 dynamic JSON、fx 快捷绑定与 ad-bindings，存量 dynamic 仍参与设计态求值', () => {
    const store = new DesignerStore()
    store.addElement('text', { dynamic: { visible: 'urgent' } })
    const element = store.elements[0]!
    store.selectOne(element.id)
    const host = document.createElement('div')
    render(renderPropertyPanel(makeCtx(store, [{ urgent: false }])), host)
    const elementPane = host.querySelector<HTMLElement>('[data-pane="prop:element"]')!
    expect(elementPane.querySelector('[data-prop-key="ad-bindings"]')).toBeNull()
    expect(elementPane.querySelector('.dynamic-editor-error')).toBeNull()
    expect(elementPane.querySelectorAll('textarea.pd-input')).toHaveLength(0)
    for (const key of ['color', 'backgroundColor', 'fontSize', 'fontWeight', 'opacity', 'borderRadius']) {
      expect(elementPane.querySelector(`input[data-fx-input="${key}"]`)).toBeNull()
      expect(elementPane.querySelector(`button[data-fx-prop="${key}"]`)).toBeNull()
    }
    expect(elementPane.querySelector('.pd-visual-rules')).toBeNull()
    expect(element.options.dynamic).toEqual({ visible: 'urgent' })
    expect(resolveDynamicDesignElement(element, { urgent: false }).hidden).toBe(true)
  })

  it('规则引擎可替代动态属性：始终生效的条件 + 表达式动作值', () => {
    const store = new DesignerStore()
    store.addElement('text', { color: '#333333' })
    const element = store.elements[0]!
    store.selectOne(element.id)
    const ctx = makeCtx(store, [{ amount: -50, status: 'OVERDUE' }])
    const host = document.createElement('div')
    render(renderPropertyPanel(ctx), host)
    const elementPane = host.querySelector<HTMLElement>('[data-pane="prop:element"]')!
    expect(elementPane.querySelector('[data-prop-key="ad-bindings"]')).toBeNull()

    // 切换到规则页签添加条件规则（复用既有编辑器）
    ctx.state.propTab = 'rules'
    const hostRules = document.createElement('div')
    render(renderPropertyPanel(ctx), hostRules)
    const rulesPane = hostRules.querySelector<HTMLElement>('[data-pane="prop:rules"]')!
    const addBtn = rulesPane.querySelector<HTMLButtonElement>('.pd-rule-add')
    expect(addBtn).not.toBeNull()
    addBtn!.click()
    expect(element.options.rules).toHaveLength(1)

    // 以 when: 'true' + '=表达式' 覆盖原有 dynamic 的单属性表达式能力
    element.options.rules = [
      { when: 'true', set: { color: "=amount < 0 ? '#dc2626' : '#333333'" } },
    ]
    const resolved = resolveDynamicDesignElement(element, { amount: -50, status: 'OVERDUE' })
    expect(resolved.el.options.color).toBe('#dc2626')

    // 画布预览消费 options.rules + 点号路径与隐藏占位
    element.options.rules = [
      {
        when: { field: 'status', op: 'eq', value: 'OVERDUE' },
        set: { color: '#dc2626', opacity: 0.8, 'borders.bottom.color': '#dc2626' },
      },
    ]
    const resolved2 = resolveDynamicDesignElement(element, { amount: -50, status: 'OVERDUE' })
    expect(resolved2.hidden).toBe(false)
    expect(resolved2.el.options.color).toBe('#dc2626')
    expect(resolved2.el.options.opacity).toBe(0.8)
    expect(resolved2.el.options.borders?.bottom?.color).toBe('#dc2626')

    // 多条件 AND/OR、多属性动作与 stopOnMatch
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

    // 表格行级/单元格级规则在画布设计态实时预览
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
