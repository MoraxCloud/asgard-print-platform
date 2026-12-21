// @vitest-environment happy-dom
// 首层布局容器与作用域新增：素材拖入/点击/键盘三条入口共用同一守卫与几何。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setLocale } from '@worm-print-platform/core/i18n'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import type { DesignerStore } from '../core/store'
import { PrintDesignerElement, definePrintDesigner } from '../print-designer'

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

function frame() {
  return new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}

async function settle() { await frame(); await frame() }

async function mountDesigner() {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  const store = (el as unknown as { store: DesignerStore }).store
  await frame()
  return { el, root: el.shadowRoot!, store }
}

function dropEvent(data: { elementType?: string; fieldKey?: string; clientX: number; clientY: number }) {
  const ev = new Event('drop', { bubbles: true, cancelable: true })
  Object.defineProperties(ev, {
    dataTransfer: {
      value: {
        types: [data.elementType ? 'elementtype' : 'fieldkey'],
        getData: (type: string) => (type === 'elementType' ? data.elementType ?? '' : type === 'fieldKey' ? data.fieldKey ?? '' : ''),
        dropEffect: 'none',
      },
    },
    clientX: { value: data.clientX },
    clientY: { value: data.clientY },
    ctrlKey: { value: false },
    metaKey: { value: false },
  })
  return ev
}

function cellChildren(store: DesignerStore, tableId: string, row = 0, column = 0): RuntimeElement[] {
  const table = store.elements.find(el => el.id === tableId)!
  const cell = table.options.tableRows?.[row]?.cells?.[column] as { children?: RuntimeElement[] } | undefined
  return cell?.children ?? []
}

async function tableFixture() {
  const { el, root, store } = await mountDesigner()
  const table = store.addElement('table', { left: 5, top: 5 })
  store.selectOne(table.id)
  store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
  await settle()
  return { el, root, store, table }
}

beforeEach(() => { stubStorage(); setLocale('zh-CN') })
afterEach(() => document.body.replaceChildren())

describe('单元格首个布局容器入口', () => {
  it('拖到空单元格：写 0 继承几何并忽略落点', async () => {
    const { root, store, table } = await tableFixture()
    const td = root.querySelector<HTMLElement>(`[data-el-id="${table.id}"] td`)!
    td.dispatchEvent(dropEvent({ elementType: 'div', clientX: 180, clientY: 120 }))
    await settle()
    const children = cellChildren(store, table.id)
    expect(children).toHaveLength(1)
    expect(children[0]!.options).toMatchObject({ left: 0, top: 0, width: 0, height: 0, padding: 0 })
  })

  it('拖到已有 div 的单元格：不新增、历史不变、不回落整页', async () => {
    const { root, store, table } = await tableFixture()
    const cellPath = store.selectedTableCellPath()!
    store.addLayoutContainerToCell(cellPath)
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    await settle()
    const before = cellChildren(store, table.id).length
    const topBefore = store.elements.length
    root.querySelector<HTMLElement>(`[data-el-id="${table.id}"] td`)!
      .dispatchEvent(dropEvent({ elementType: 'div', clientX: 60, clientY: 40 }))
    await settle()
    expect(cellChildren(store, table.id)).toHaveLength(before)
    expect(store.elements.length).toBe(topBefore)
  })

  it('拖到单元格内已有文本子元素上：仍在该单元格创建首层 div 并保留文本', async () => {
    const { root, store, table } = await tableFixture()
    const cellPath = store.selectedTableCellPath()!
    const text = store.addNestedElement(cellPath, { type: 'text' })!
    await settle()
    const textNode = root.querySelector<HTMLElement>(`[data-element-path-key*="${text.id}"]`)
    textNode!.dispatchEvent(dropEvent({ elementType: 'div', clientX: 80, clientY: 60 }))
    await settle()
    const children = cellChildren(store, table.id)
    expect(children.map(child => child.printElementType?.type)).toEqual(['text', 'div'])
    expect(children[1]!.options).toMatchObject({ left: 0, top: 0, width: 0, height: 0 })
  })

  it('锁定表格与合并从属格：拖入不写模板', async () => {
    const { root, store, table } = await tableFixture()
    table.options.locked = true
    await settle()
    root.querySelector<HTMLElement>(`[data-el-id="${table.id}"] td`)!
      .dispatchEvent(dropEvent({ elementType: 'div', clientX: 60, clientY: 40 }))
    await settle()
    expect(cellChildren(store, table.id)).toHaveLength(0)

    table.options.locked = false
    ;(table.options.tableRows![0]!.cells[0] as unknown as Record<string, unknown>).merged = true
    await settle()
    root.querySelector<HTMLElement>(`[data-el-id="${table.id}"] td`)!
      .dispatchEvent(dropEvent({ elementType: 'div', clientX: 60, clientY: 40 }))
    await settle()
    expect(cellChildren(store, table.id)).toHaveLength(0)
  })

  it('素材卡点击与 Enter/Space 键盘激活：选中单元格时创建首层容器', async () => {
    const { root, store, table } = await tableFixture()
    const card = root.querySelector<HTMLElement>('[data-test="material-div"]')!
    expect(card.getAttribute('role')).toBe('button')
    expect(card.tabIndex).toBe(0)
    card.click()
    await settle()
    expect(cellChildren(store, table.id)).toHaveLength(1)

    store.setTableSelection({ elementId: table.id, r1: 0, c1: 1, r2: 0, c2: 1 })
    await settle()
    root.querySelector<HTMLElement>('[data-test="material-div"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await settle()
    expect(cellChildren(store, table.id, 0, 1)).toHaveLength(1)

    store.setTableSelection({ elementId: table.id, r1: 0, c1: 2, r2: 0, c2: 2 })
    await settle()
    root.querySelector<HTMLElement>('[data-test="material-div"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    await settle()
    expect(cellChildren(store, table.id, 0, 2)).toHaveLength(1)
  })

  it('无目标点击素材卡：派发 scope-notice 且模板不变', async () => {
    const { root, store } = await mountDesigner()
    store.clearSelection()
    store.setTableSelection(null)
    await settle()
    const before = JSON.stringify(store.getTemplateJson())
    root.querySelector<HTMLElement>('[data-test="material-text"]')!.click()
    await settle()
    expect(root.querySelector('.status-scope-notice')?.textContent).toContain('请先在画布中选择一个单元格')
    expect(JSON.stringify(store.getTemplateJson())).toBe(before)
  })

  it('空作用域拖入 div：写 0 几何并留在作用域；同一层可继续添加区块', async () => {
    const { root, store, table } = await tableFixture()
    root.querySelector<HTMLButtonElement>('[data-scope-enter-cell]')!.click()
    await settle()
    expect(root.querySelector('.scope-stage')).not.toBeNull()
    root.querySelector<HTMLElement>('.scope-stage-paper')!
      .dispatchEvent(dropEvent({ elementType: 'div', clientX: 80, clientY: 60 }))
    await settle()
    const children = cellChildren(store, table.id)
    expect(children).toHaveLength(1)
    expect(children[0]!.options).toMatchObject({ left: 0, top: 0, width: 0, height: 0 })
    expect(root.querySelector('.scope-stage')).not.toBeNull()

    // 舞台内拖到已有直接子节点（首层 div）上：目标解析把它路由进该 div，单元格层不再叠放
    root.querySelector<HTMLElement>('[data-scope-child]')!
      .dispatchEvent(dropEvent({ elementType: 'cell', clientX: 50, clientY: 30 }))
    await settle()
    const after = cellChildren(store, table.id)
    expect(after).toHaveLength(1)
    expect((after[0]!.options as unknown as { children?: RuntimeElement[] }).children).toHaveLength(1)
    expect(root.querySelector('.scope-stage')).not.toBeNull()
  })

  it('空布局容器首次添加无表达式叶子：进入新区块并选中叶子', async () => {
    const { root, store, table } = await tableFixture()
    const cellPath = { rootId: table.id, steps: [{ relation: 'cell' as const, row: 0, column: 0 }] }
    store.addLayoutContainerToCell(cellPath)
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    await settle()
    root.querySelector<HTMLElement>('[data-scope-enter-cell]')!.click()
    await settle()
    const box = root.querySelector<HTMLElement>('.scope-child-box')!
    box.click()
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await settle()
    expect(root.querySelector('.scope-edit-current')?.textContent).toBeTruthy()

    root.querySelector<HTMLElement>('[data-scope-toolbar] [data-scope-content-type="hline"]')!.click()
    await settle()
    const selected = root.querySelector<HTMLElement>('.scope-child-box.is-selected')
    expect(selected?.dataset.type).toBe('hline')
    expect(store.nestedSelection).not.toBeNull()
    expect(root.querySelector('.pd-dialog-overlay')).toBeNull()
  })

  it('非首次添加内容：留在本层、选中新区块，提示带内联「编辑内容」并打开表达式', async () => {
    const { root, store, table } = await tableFixture()
    const cellPath = { rootId: table.id, steps: [{ relation: 'cell' as const, row: 0, column: 0 }] }
    store.addLayoutContainerToCell(cellPath)
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    await settle()
    root.querySelector<HTMLElement>('[data-scope-enter-cell]')!.click()
    await settle()
    const box = root.querySelector<HTMLElement>('.scope-child-box')!
    box.click()
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await settle()
    const scopeTitle = root.querySelector('.scope-edit-current')?.textContent

    root.querySelector<HTMLElement>('[data-scope-toolbar] [data-scope-action="cell"]')!.click()
    await settle()
    root.querySelector<HTMLElement>('[data-scope-toolbar] [data-scope-content-type="checkboxLabel"]')!.click()
    await settle()
    expect(root.querySelector('.scope-edit-current')?.textContent).toBe(scopeTitle)
    expect(root.querySelector('[data-scope-notice]')?.textContent).toContain('已放入')
    const next = root.querySelector<HTMLElement>('[data-scope-notice-action]')!
    expect(next.textContent).toContain('编辑内容')
    next.click()
    await settle()
    expect(root.querySelector('.pd-dialog-overlay')).not.toBeNull()
  })

  it('属性台主按钮端到端：点击后创建首个 div', async () => {    const { root, store, table } = await tableFixture()
    const add = root.querySelector<HTMLButtonElement>('[data-add-cell-layout]')!
    expect(add.getAttribute('aria-disabled')).toBe('false')
    add.click()
    await settle()
    expect(cellChildren(store, table.id)).toHaveLength(1)
    expect(cellChildren(store, table.id)[0]!.options).toMatchObject({ left: 0, top: 0, width: 0, height: 0 })
  })

  it('单元格右键菜单：主项在前带 badge，点击创建；键盘可移动并触发次项进入作用域', async () => {
    const { root, store, table } = await tableFixture()
    const td = root.querySelector<HTMLElement>(`[data-el-id="${table.id}"] td`)!
    td.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 }))
    await settle()
    const menu = root.querySelector<HTMLElement>('.table-ctx-menu')!
    expect(menu).not.toBeNull()
    const add = menu.querySelector<HTMLElement>('[data-cell-menu="add-layout"]')!
    const enter = menu.querySelector<HTMLElement>('[data-cell-menu="enter-layout"]')!
    expect(add.compareDocumentPosition(enter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(add.querySelector('.menu-item-badge')?.textContent).toBe('主入口')
    add.click()
    await settle()
    expect(cellChildren(store, table.id)).toHaveLength(1)

    // 重新打开菜单，用键盘移到次项并 Enter 进入作用域
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    await settle()
    root.querySelector<HTMLElement>(`[data-el-id="${table.id}"] td`)!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 }))
    await settle()
    const menu2 = root.querySelector<HTMLElement>('.table-ctx-menu')!
    menu2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    menu2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await settle()
    expect(root.querySelector('.scope-stage')).not.toBeNull()
  })
})
