// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { renderExpressionEditor } from '../expression-editor.js'
import type { ExpressionEditorTarget } from '../expression-editor.js'
import { render } from '../dom.js'

const fields = [
  { fieldKey: 'supplier', fieldLabel: '供应商信息', fieldType: 'string', sortOrder: 1 },
  { fieldKey: 'supplier.name', fieldLabel: '供应商名称', fieldType: 'string', sortOrder: 2 },
  { fieldKey: 'departments.orders', fieldLabel: '订单信息', fieldType: 'list', sortOrder: 3 },
  { fieldKey: 'departments.orders.no', fieldLabel: '订单号', fieldType: 'string', sortOrder: 4 },
  { fieldKey: 'departments.orders.items.name', fieldLabel: '明细名', fieldType: 'string', sortOrder: 5 },
]

function mount(target: ExpressionEditorTarget, value: string, caret?: number) {
  document.body.innerHTML = ''
  const host = document.createElement('div')
  document.body.appendChild(host)
  render(renderExpressionEditor({ fields, onClose: () => {}, onApply: () => {} }, { ...target, value }), host)
  const ta = host.querySelector<HTMLTextAreaElement>('.ee-textarea')!
  ta.value = value
  const pos = caret ?? value.length
  ta.selectionStart = ta.selectionEnd = pos
  return { host, ta }
}

function dblclickGroup(host: HTMLElement, label: string) {
  const group = [...host.querySelectorAll<HTMLElement>('.ee-field-group')]
    .find(el => (el.textContent ?? '').includes(label))
  expect(group).toBeTruthy()
  group!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
}

afterEach(() => { document.body.innerHTML = '' })

describe('表达式编辑器父节点双击', () => {
  it('普通模式：分组标题按光标插入，包含多级前缀并支持括号内去花括号', () => {
    const normal = mount({ elementId: 'e1', targetPath: 'options.formatter' }, '')
    dblclickGroup(normal.host, '供应商信息')
    expect(normal.ta.value).toBe('{supplier}')

    const nested = mount({ elementId: 'e1', targetPath: 'options.formatter' }, '')
    dblclickGroup(nested.host, '订单信息')
    expect(nested.ta.value).toBe('{departments.orders}')

    const inParens = mount({ elementId: 'e1', targetPath: 'options.formatter' }, 'IF()', 3)
    dblclickGroup(inParens.host, '订单信息')
    expect(inParens.ta.value).toBe('IF(departments.orders)')

    const leafField = mount({ elementId: 'e1', targetPath: 'options.formatter' }, '')
    const leaf = [...leafField.host.querySelectorAll<HTMLElement>('.ee-field-item')]
      .find(el => (el.textContent ?? '').includes('明细名'))!
    leaf.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
    // 叶子字段仍保持双击插入完整路径
    expect(leafField.ta.value).toBe('{departments.orders.items.name}')
  })

  it('fieldOnly：默认整体替换，括号内按光标插入裸路径', () => {
    const replaced = mount({ elementId: 'e1', targetPath: 'options.dataSource', fieldOnly: true }, '{trend}')
    dblclickGroup(replaced.host, '供应商信息')
    expect(replaced.ta.value).toBe('{supplier}')

    const nested = mount({ elementId: 'e1', targetPath: 'options.dataSource', fieldOnly: true }, '{trend}')
    dblclickGroup(nested.host, '订单信息')
    expect(nested.ta.value).toBe('{departments.orders}')

    const inParens = mount({ elementId: 'e1', targetPath: 'options.dataSource', fieldOnly: true }, 'IF()', 3)
    dblclickGroup(inParens.host, '供应商信息')
    expect(inParens.ta.value).toBe('IF(supplier)')
  })

  it('fieldOnly：字段叶子仍为单击整体替换、双击不触发插入', () => {
    const { host, ta } = mount({ elementId: 'e1', targetPath: 'options.dataSource', fieldOnly: true }, '{trend}')
    const leaf = [...host.querySelectorAll<HTMLElement>('.ee-field-item')]
      .find(el => (el.textContent ?? '').includes('供应商名称'))!
    leaf.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(ta.value).toBe('{supplier.name}')
    ta.value = '{trend}'
    leaf.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(ta.value).toBe('{trend}')
  })

  it('多级前缀标题与祖先保留：搜索只保留命中叶子的祖先标题', () => {
    document.body.innerHTML = ''
    const host = document.createElement('div')
    document.body.appendChild(host)
    render(renderExpressionEditor({ fields, onClose: () => {}, onApply: () => {} }, {
      elementId: 'e1', targetPath: 'options.formatter', value: '',
    }), host)
    const search = host.querySelector<HTMLInputElement>('.ee-content-search .pd-input')!
    search.value = '明细'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    const titles = [...host.querySelectorAll<HTMLElement>('.ee-field-group')].map(el => el.textContent ?? '')
    expect(titles.some(t => t.includes('订单信息'))).toBe(true)
  })
})
