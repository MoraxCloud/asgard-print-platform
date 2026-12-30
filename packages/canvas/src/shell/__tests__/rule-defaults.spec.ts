// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { evaluateRuleCondition, type DynamicRule } from '@worm-print-platform/core/designer'
import { render } from '../../core/h'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { tableCellGroup, tableRowGroup } from '../table-props'
import { resolveDynamicDesignElement } from '../elements'
import { renderVisualRulesEditor } from '../dynamic-editor'
import { renderPropertyPanel } from '../property-panel'
import type { ShellCtx } from '../controls'
import {
  buildPageKeyElementsRule, defaultAction, pageKeyElementFields, pageKeyElementsPreview,
  parseComparison, parsePageKeyElementsRule, ruleFields, rulePresets, targetsFor,
  type RuleContext,
} from '../rule-defaults'

const data = { order: { code: '001', amount: -30 }, approved: true, status: 'PAID' }

function editor(context: RuleContext, initial: DynamicRule[] = []) {
  const panel = document.createElement('div')
  const ctx = { host: {}, state: {} } as ShellCtx
  let rules = initial
  function redraw() {
    panel.replaceChildren()
    render(renderVisualRulesEditor(ctx, {
      ...context, rules, onUpdateRules: next => { rules = next ?? []; redraw() },
    }), panel)
  }
  redraw()
  const get = (selector: string) => panel.querySelector<HTMLInputElement>(selector)!
  return {
    panel, get, rules: () => rules,
    change(selector: string, value: string) {
      const input = get(selector)
      input.value = value
      input.dispatchEvent(new Event('change', { bubbles: true }))
    },
  }
}

describe('逻辑引擎场景与默认值', () => {
  it('优先绑定字段，补充宿主声明并过滤原型链路径和明细数组', () => {
    const fields = ruleFields({ scope: 'text', binding: '{order.amount}', designData: { ...data, items: [] } }, [
      { fieldKey: 'weight', fieldType: 'number', fieldLabel: '重量', sortOrder: 1 },
      { fieldKey: 'a.constructor', fieldType: 'string', fieldLabel: '错误', sortOrder: 2 },
    ])
    expect(fields[0]).toEqual({ key: 'order.amount', kind: 'number', sample: -30 })
    expect(fields.map(f => f.key)).toEqual(['order.amount', 'order.code', 'approved', 'status', 'weight'])
    expect(fields.at(-1)?.kind).toBe('number')
  })

  it('明细行、单元格、图片和固定元素只给出适用的选项', () => {
    const names = (opts: RuleContext) => rulePresets(opts, ruleFields(opts)).map(p => p.key)
    expect(names({ scope: 'row', dataRow: true })).toContain('stripe')
    expect(names({ scope: 'row' })).not.toContain('stripe')
    expect(names({ scope: 'image', designData: data })).not.toContain('negative')
    expect(names({ scope: 'text', nonFlow: true })).toContain('lastPage')
    expect(names({ scope: 'text' })).not.toContain('lastPage')
    expect(targetsFor('cell').map(t => t.value)).not.toContain('height')
    expect(targetsFor('row').map(t => t.value)).not.toContain('width')
    expect(targetsFor('image').map(t => t.value)).not.toContain('color')
  })

  it('集合写回强类型数组，保留编号，拒绝无效数字', () => {
    expect(parseComparison('001，002,001', { key: 'code', kind: 'string' }, 'in')).toEqual(['001', '002'])
    expect(parseComparison('1, -2.5', { key: 'amount', kind: 'number' }, 'notIn')).toEqual([1, -2.5])
    expect(parseComparison('2, x', { key: 'amount', kind: 'number' }, 'in')).toBeUndefined()
    expect(parseComparison('false', { key: 'active', kind: 'boolean' }, 'eq')).toBe(false)
    expect(defaultAction('width', { width: 0 })).toBe(0)
  })

  it('切换动作使用属性自身默认值，允许零值并避免覆盖已有动作', () => {
    const ui = editor({ scope: 'text', binding: '{order.amount}', designData: data, values: { fontSize: 16 } })
    ui.change('.pd-rule-preset', 'negative')
    expect(ui.get('.pd-rule-state').classList.contains('matched')).toBe(true)
    expect(ui.rules()[0].set).toEqual({ color: '#dc2626' })
    ui.change('.pd-rule-target', 'fontSize')
    expect(ui.rules()[0].set).toEqual({ fontSize: 16 })
    ui.change('.pd-rule-target', 'opacity')
    expect(ui.get('.pd-rule-target-val').value).toBe('0.5')
    ui.change('.pd-rule-target-val', '0')
    ui.get('.pd-rule-add-action').click()
    expect(ui.rules()[0].set).toEqual({ opacity: 0, color: '#dc2626' })
    expect(ui.get('.pd-rule-target option[value="color"]').disabled).toBe(true)
    ui.change('.pd-rule-target', 'fontWeight')
    expect(ui.get('.pd-rule-target-val').tagName).toBe('SELECT')
    expect(ui.rules()[0].set.fontWeight).toBe('bold')
  })

  it('支持布尔条件、显隐开关、空值和列表之间切换', () => {
    const ui = editor({ scope: 'checkbox', designData: data })
    ui.change('.pd-rule-preset', 'check')
    expect(ui.get('.pd-rule-val').tagName).toBe('SELECT')
    ui.change('.pd-rule-val', 'false')
    expect(ui.get('.pd-rule-state').classList.contains('missed')).toBe(true)
    ui.change('.pd-rule-target', 'visible')
    expect(ui.rules()[0].set.visible).toBe(false)
    ui.change('.pd-rule-field', 'order.code')
    ui.change('.pd-rule-op', 'in')
    ui.change('.pd-rule-val', '001，002')
    expect(evaluateRuleCondition(ui.rules()[0].when, data)).toBe(true)
    ui.change('.pd-rule-op', 'empty')
    expect(ui.get('.pd-rule-val')).toBeNull()
    expect(ui.rules()[0].when).toEqual({ field: 'order.code', op: 'empty' })
  })

  it('表达式和条件子组原位保留，排序、停用和移除互不影响', () => {
    const expr = '$rowIndex % 2 === 1'
    const nested = { logic: 'or' as const, conditions: ['approved', 'urgent'] }
    const ui = editor({ scope: 'row', dataRow: true, designData: { ...data, $rowIndex: 1 } }, [
      { when: { logic: 'and', conditions: [expr, nested] }, set: { color: '#dc2626' } },
    ])
    ui.get('.pd-rule-add-cond').click()
    expect(ui.rules()[0].when).toMatchObject({ conditions: [expr, nested, expect.any(Object)] })
    ui.change('.pd-rule-preset', 'stripe')
    ui.get('.pd-rule-enable').checked = false
    ui.get('.pd-rule-enable').dispatchEvent(new Event('change'))
    ui.get('.pd-rule-down').click()
    expect(ui.rules()[0].when).toBe(expr)
    expect(ui.rules()[1].enabled).toBe(false)
    ui.get('.pd-rule-del').click()
    expect(ui.rules()).toHaveLength(1)
    expect(ui.get('.pd-rule-state').classList.contains('disabled')).toBe(true)
  })

  it('没有数据时占位字段不隐藏内容，固定元素的页码条件不误报错误', () => {
    const ui = editor({ scope: 'text', nonFlow: true })
    ui.change('.pd-rule-preset', 'empty')
    expect(ui.rules()[0].enabled).toBe(false)
    ui.change('.pd-rule-preset', 'lastPage')
    const store = new DesignerStore()
    store.addElement('text', { fixed: true, rules: ui.rules() })
    expect(resolveDynamicDesignElement(store.elements[0], {}).errors).toEqual([])
    expect(ui.get('.afterPage')).not.toBeNull()
  })

  it('整行选区在规则页签写回行规则，不覆盖单元格规则且可一步撤销', () => {
    const store = new DesignerStore()
    store.addElement('table', {
      tableColWidths: [40, 40],
      tableRows: [{ type: 'data', id: 'r', height: 10, cells: [
        { id: 'a', rules: [{ when: 'urgent', set: { color: '#dc2626' } }] },
        { id: 'b', rules: [{ when: 'late', set: { fontWeight: 'bold' } }] },
      ] }],
    })
    const el = store.elements[0]
    store.selectOne(el.id)
    store.tableSelection = { elementId: el.id, r1: 0, c1: 0, r2: 0, c2: 1 }
    const state = {
      leftTab: 'elements', leftCollapsed: false, propTab: 'rules', propCollapsed: false,
      openDd: null, collapsedGroups: new Set<string>(), renamingPage: null,
    }
    const ctx = { store, format: new FormatToolbar(store), host: {}, state } as ShellCtx
    const host = document.createElement('div')
    render(tableCellGroup(ctx, el), host)
    expect(host.querySelector('.pd-rule-add')).toBeNull()
    render(tableRowGroup(ctx, el), host)
    expect(host.querySelector('.pd-rule-add')).toBeNull()
    // 旧位置没有规则编辑器，规则集中在规则页签
    render(renderPropertyPanel(ctx), host)
    const rulesPane = host.querySelector<HTMLElement>('[data-pane="prop:rules"]')!
    expect(rulesPane.querySelector('.pd-rule-preset')).not.toBeNull()
    const select = rulesPane.querySelector<HTMLSelectElement>('.pd-rule-preset')!
    select.value = 'stripe'
    select.dispatchEvent(new Event('change'))
    expect(el.options.tableRows?.[0].rules?.[0].when).toBe('$rowIndex % 2 === 1')
    expect(el.options.tableRows?.[0].cells.map(c => c.rules?.[0].when)).toEqual(['urgent', 'late'])
    store.undo()
    expect(store.elements[0].options.tableRows?.[0].rules).toBeUndefined()
  })

  it('R4-BUG-01：表格作用域「自定义」预设默认保持可见，不隐式隐藏整表', () => {
    const presets = rulePresets({ scope: 'table', designData: data }, ruleFields({ scope: 'table', designData: data }))
    const custom = presets.find(p => p.key === 'custom')
    expect(custom).toBeDefined()
    expect(custom!.set.visible).not.toBe(false)
    expect(custom!.set).toEqual({ visible: true })
  })

  it('页面作用域单页同样开放整页 visible 与隐藏整页预设', () => {
    expect(targetsFor('page').map(t => t.value)).toEqual([
      'visible', 'pageBackground', 'watermark.color', 'watermark.text', 'watermark.visible', 'watermark.opacity',
    ])
    expect(targetsFor('page', { multiPage: true }).map(t => t.value)).toEqual([
      'visible', 'pageBackground', 'watermark.color', 'watermark.text', 'watermark.visible', 'watermark.opacity',
    ])
    const presets = rulePresets({ scope: 'page', designData: data }, ruleFields({ scope: 'page', designData: data }))
    expect(presets.map(p => p.key)).toContain('hidePage')
    expect(presets.find(p => p.key === 'hidePage')!.set).toEqual({ visible: false })
  })

  it('页面关键元素候选：提取三区/嵌套/表格纯 {path} 绑定，过滤系统字段与原型链，合并示例与宿主字段', () => {
    const template = {
      elements: [
        { id: 'a', type: 'text', options: { formatter: '{prescNo}' } },
        { id: 'b', type: 'text', options: { formatter: '总计：{ignored}' } },
        {
          id: 'div', type: 'div', options: {
            children: [{ id: 'c', type: 'text', options: { formatter: '{inner.value}' } }],
          },
        },
        {
          id: 'tbl', type: 'table', options: {
            dataSource: '{items}',
            tableRows: [{ cells: [
              { formatter: '{patient.name}' },
              { formatter: '{__proto__.x}' },
              { formatter: '{items[0].name}' },
            ] }],
          },
        },
        { id: 'img', type: 'image', options: { src: '{logo}' } },
        { id: 'chk', type: 'checkboxLabel', options: { checked: '{approved}' } },
        { id: 'bad', type: 'text', options: { formatter: '{constructor.name}' } },
      ],
      header: { elements: [{ id: 'hd', options: { formatter: '{pageIndex}' } }] },
      footer: { elements: [{ id: 'ft', options: { formatter: '{printDate}' } }] },
    }
    const fields = pageKeyElementFields(
      template,
      { prescNo: 'P-1', amount: 12, order: { code: '001' } },
      [{ fieldKey: 'weight', fieldType: 'number', fieldLabel: '重量', sortOrder: 1 }],
    )
    expect(fields.map(f => f.key)).toEqual([
      'prescNo', 'inner.value', 'items', 'patient.name', 'logo', 'approved',
      'amount', 'order.code', 'weight',
    ])
    expect(fields.find(f => f.key === 'prescNo')).toMatchObject({ kind: 'string', sample: 'P-1' })
    expect(fields.find(f => f.key === 'weight')).toMatchObject({ label: '重量', kind: 'number' })
  })

  it('页面关键元素规则生成/解析与组合语义预览', () => {
    const all = buildPageKeyElementsRule(['prescNo', 'patientName'], 'all-missing')
    expect(all).toEqual({
      id: 'page-key-elements',
      enabled: true,
      when: {
        logic: 'and',
        conditions: [
          { field: 'prescNo', op: 'empty' },
          { field: 'patientName', op: 'empty' },
        ],
      },
      set: { visible: false },
      stopOnMatch: false,
    })
    const any = buildPageKeyElementsRule(['prescNo', 'patientName'], 'any-missing', '关键元素缺失隐藏页面')
    expect(any.when).toEqual({
      logic: 'or',
      conditions: [
        { field: 'prescNo', op: 'empty' },
        { field: 'patientName', op: 'empty' },
      ],
    })
    expect(any.name).toBe('关键元素缺失隐藏页面')

    expect(parsePageKeyElementsRule([{ when: 'true', set: { pageBackground: '#fff' } }, all]))
      .toEqual({ fields: ['prescNo', 'patientName'], mode: 'all-missing' })
    expect(parsePageKeyElementsRule([any])).toEqual({ fields: ['prescNo', 'patientName'], mode: 'any-missing' })
    expect(parsePageKeyElementsRule([{ id: 'page-key-elements', when: { field: 'prescNo', op: 'notEmpty' }, set: { visible: false } }]))
      .toBeUndefined()

    expect(pageKeyElementsPreview([], 'all-missing', { prescNo: '' })).toBe('noFields')
    expect(pageKeyElementsPreview(['prescNo'], 'all-missing', undefined)).toBe('noSample')
    expect(pageKeyElementsPreview(['prescNo', 'patientName'], 'all-missing', { prescNo: '', patientName: '' })).toBe('hidden')
    expect(pageKeyElementsPreview(['prescNo', 'patientName'], 'all-missing', { prescNo: 'P1', patientName: '' })).toBe('kept')
    expect(pageKeyElementsPreview(['prescNo', 'patientName'], 'any-missing', { prescNo: 'P1', patientName: '' })).toBe('hidden')
    expect(pageKeyElementsPreview(['prescNo', 'patientName'], 'any-missing', { prescNo: 'P1', patientName: '张三' })).toBe('kept')
  })
})
