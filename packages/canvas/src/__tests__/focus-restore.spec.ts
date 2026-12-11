// @vitest-environment happy-dom
// 属性台焦点与选区跨重绘回归：外壳是「状态变更即整树重建」（paint 的 clear(shell)），
// 重建前不保存、重建后不恢复 activeElement/selection，表现为：
// · 打开下拉后第一次点输入框被下一帧重绘吞掉，需再点一次才落到位；
// · 文本中间编辑时，任何重绘都会把光标送回末尾或直接消失。
// 修复口径：paint 重建前记录焦点（显式 data-focus-key 或结构路径）与选区，渲染后按同一标识恢复。
import { describe, it, expect, beforeEach } from 'vitest'
import type { DesignerStore } from '../core/store'
import { PrintDesignerElement, definePrintDesigner } from '../print-designer'

/** happy-dom 该版本未实现 Storage：面板折叠态读写需要 localStorage */
function stubStorage() {
  const map = new Map<string, string>()
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => { map.set(k, String(v)) },
      removeItem: (k: string) => { map.delete(k) },
      clear: () => { map.clear() },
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
  store.addElement('text', { left: 10, top: 10, width: 40, height: 10, formatter: '打印内容' })
  const id = store.elements[0]!.id
  store.selectOne(id)
  await frame() // paint() 走 rAF，等首帧画出来才能取到节点
  return { el, root: el.shadowRoot!, store, id }
}

/** 元素属性页里的第一条文本输入（内容绑定组置顶，值足够放光标） */
function propertyTextInput(root: ShadowRoot): HTMLInputElement {
  const input = [...root.querySelectorAll<HTMLInputElement>('[data-pane="prop:element"] input.pd-input')]
    .find(i => i.type === 'text' && !i.disabled && i.value.length >= 3)
  if (!input) throw new Error('未找到属性台文本输入')
  return input
}

const sameInput = (root: ShadowRoot, ref: HTMLInputElement) =>
  [...root.querySelectorAll<HTMLInputElement>('input')]
    .find(i => i.placeholder === ref.placeholder && i.value === ref.value)

beforeEach(() => { stubStorage() })

describe('属性台焦点与选区跨重绘', () => {
  it('store 变更整树重建后，正在编辑的输入框焦点与中间选区不丢失', async () => {
    const { root, store, id } = await mountDesigner()
    const input = propertyTextInput(root)
    input.focus()
    input.setSelectionRange(2, 4)

    store.updateElement(id, { fontSize: 13 })
    await frame()

    const after = sameInput(root, input)!
    expect(after).not.toBe(input) // 整树重建确实换掉了节点
    expect(root.activeElement).toBe(after)
    expect(after.selectionStart).toBe(2)
    expect(after.selectionEnd).toBe(4)
  })

  it('打开下拉后第一次点属性台输入框：关闭下拉的重绘不会吞掉这一次焦点', async () => {
    const { root } = await mountDesigner()
    const trigger = root.querySelector<HTMLButtonElement>('[data-test="arrange-dd"]')!
    trigger.click()
    await frame() // 下拉展开

    const input = propertyTextInput(root)
    // 外点关闭下拉：pointerdown 先于默认的 focus/落点动作触发一次重绘
    input.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    input.focus()
    input.setSelectionRange(3, 3)
    await frame()

    const after = sameInput(root, input)!
    expect(after).not.toBe(input)
    expect(root.activeElement).toBe(after)
    expect(after.selectionStart).toBe(3)
  })

  it('数字步进框重绘后保持焦点', async () => {
    const { root, store } = await mountDesigner()
    const step = root.querySelector<HTMLInputElement>('[data-pane="prop:element"] .pd-step-input')!
    step.focus()

    store.emit(false)
    await frame()

    expect((root.activeElement as HTMLElement | null)?.classList.contains('pd-step-input')).toBe(true)
  })

  it('字体下拉展开时重绘：输入框焦点与中间选区按真实光标位置恢复', async () => {
    const { root, store } = await mountDesigner()
    const font = root.querySelector<HTMLInputElement>('.font-select-input')!
    font.focus()
    font.value = 'ab'
    font.dispatchEvent(new Event('input', { bubbles: true }))
    font.setSelectionRange(1, 1)

    store.emit(false)
    await frame()

    const after = root.querySelector<HTMLInputElement>('.font-select-input')!
    expect(after).not.toBe(font)
    expect(root.activeElement).toBe(after)
    expect(after.value).toBe('ab')
    expect(after.selectionStart).toBe(1)
  })
})
