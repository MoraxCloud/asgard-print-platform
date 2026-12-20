// @vitest-environment happy-dom
// 当前层作用域视图与命中隔离：进入作用域后深层静态预览（无交互路径键）、
// 作用域边界不可交互、深层命中钳到当前层、动态循环实例不挂路径标记。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setLocale } from '@worm-print-platform/core/i18n'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { PrintDesignerElement, definePrintDesigner } from '../../print-designer'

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

async function mountDesigner() {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  const store = (el as unknown as { store: DesignerStore }).store
  await frame()
  return { root: el.shadowRoot!, store, el }
}

function mouseDown(root: ShadowRoot, id: string, x = 100, y = 100) {
  const node = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${id}"]`)
  if (!node) throw new Error(`元素节点不存在: ${id}`)
  node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: x, clientY: y }))
  window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: x, clientY: y }))
}

async function doubleClick(root: ShadowRoot, id: string) {
  mouseDown(root, id)
  mouseDown(root, id)
  await frame()
  await frame()
}

beforeEach(() => { stubStorage(); setLocale('zh-CN') })
afterEach(() => document.body.replaceChildren())

describe('当前层作用域视图与命中隔离', () => {
  async function setupThree() {
    const { root, store } = await mountDesigner()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 120, height: 80 })
    const divPath: ElementPath = { rootId: div.id, steps: [] }
    const cell = store.addNestedElement(divPath, { type: 'cell' as never })!
    const cellPath: ElementPath = { rootId: div.id, steps: [{ relation: 'children', id: cell.id }] }
    const text = store.addNestedElement(cellPath, { type: 'text' })!
    const textPath: ElementPath = { rootId: div.id, steps: [{ relation: 'children', id: cell.id }, { relation: 'children', id: text.id }] }
    store.selectOne(div.id)
    store.emit()
    await frame()
    return { root, store, div, cell, text, divPath, cellPath, textPath }
  }

  it('进入作用域后：只渲染直接子节点，作用域节点不出外框，更深层只做静态预览', async () => {
    const { root, store, div, cell, text, cellPath, textPath } = await setupThree()
    await doubleClick(root, div.id)

    expect(root.querySelector('.scope-stage')).not.toBeNull()
    expect(root.querySelector('.canvas-area .hiprint-printPaper')).toBeNull()
    // 作用域节点自身不再作为可交互元素渲染外框
    expect(root.querySelector(`.canvas-area [data-el-id="${div.id}"]`)).toBeNull()

    // 当前层直接子节点：可交互命中框携带模板路径键
    const cellNode = root.querySelector<HTMLElement>(`.scope-child-box[data-el-id="${cell.id}"]`)!
    expect(cellNode).not.toBeNull()
    expect(cellNode.dataset.elementPathKey).toBe(elementPathKey(cellPath))

    // 更深层叶子：静态预览，无独立交互路径键
    const textNode = root.querySelector<HTMLElement>(`.scope-stage [data-el-id="${text.id}"]`)!
    expect(textNode).not.toBeNull()
    expect(root.querySelector(`[data-element-path-key="${elementPathKey(textPath)}"]`)).toBeNull()

    // 深层命中也只钳到当前层直接子节点
    store.setNestedSelection(cellPath)
    textNode.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
    await frame()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(cellPath))
  })

  it('命中更深层叶子时钳到当前层直接子，不选中叶子', async () => {
    const { root, store, div, text, cellPath } = await setupThree()
    await doubleClick(root, div.id)
    // 叶子已无路径键，其 mousedown 冒泡到最近的带键祖先 cell，钳到当前层
    mouseDown(root, text.id)
    await frame()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(cellPath))
  })

  it('动态循环实例（绑定数据预览副本）不挂路径键', async () => {
    const { root, store } = await mountDesigner()
    const div = store.addElement('div' as ElementType, {
      left: 10, top: 10, width: 120, height: 80, dataSource: 'goods',
    })
    const cell = store.addNestedElement({ rootId: div.id, steps: [] }, { type: 'cell' as never })!
    const text = store.addNestedElement({ rootId: div.id, steps: [{ relation: 'children', id: cell.id }] }, { type: 'text' })!
    text.options.formatter = '{name}'
    store.selectOne(div.id)
    store.emit()
    await frame()
    const select = [...root.querySelectorAll<HTMLSelectElement>('.property-panel select')]
      .find(item => item.querySelector('option[value="1"]'))!
    expect(select).toBeDefined()
    select.value = '1'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await frame()
    await frame()

    const previewCell = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${cell.id}"]`)
    expect(previewCell).not.toBeNull()
    expect(previewCell!.hasAttribute('data-element-path-key')).toBe(false)
  })

  it('未进入作用域时的顶层点击不因静态预览标记而误选深层节点', async () => {
    const { root, store, div, cell, text } = await setupThree()
    mouseDown(root, text.id)
    expect(store.nestedSelection).toBeNull()
    expect([...store.selectedIds]).toEqual([div.id])
    expect(cell.printElementType).toBeDefined()
  })
})
