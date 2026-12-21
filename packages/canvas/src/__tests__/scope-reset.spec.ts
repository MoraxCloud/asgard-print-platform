// @vitest-environment happy-dom
// 作用域「重置当前层布局」：基线快照、单向历史、跨层隔离、会话清理与边界回归。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setLocale } from '@worm-print-platform/core/i18n'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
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

async function settle() {
  await frame(); await frame()
}

function makeElement(id: string, type: string, options: Record<string, unknown>): RuntimeElement {
  return { id, type, options, printElementType: { type } } as unknown as RuntimeElement
}

function fixtureTemplate() {
  const x1 = makeElement('x1', 'text', { left: 2, top: 2, width: 10, height: 5, formatter: '内一' })
  const x2 = makeElement('x2', 'text', { left: 14, top: 2, width: 10, height: 5, formatter: '内二' })
  const b1 = makeElement('b1', 'text', { left: 2, top: 2, width: 20, height: 8, formatter: '子一' })
  const b2 = makeElement('b2', 'text', { left: 24, top: 2, width: 20, height: 8, formatter: '子二' })
  const b3 = makeElement('b3', 'text', { left: 2, top: 14, width: 20, height: 8, formatter: '子三' })
  const box = makeElement('box', 'div', {
    left: 50, top: 2, width: 40, height: 20, padding: 0,
    direction: 'row', gapX: 1, children: [x1, x2],
  })
  const outer = makeElement('outer', 'div', {
    left: 10, top: 10, width: 120, height: 60, padding: 0,
    direction: 'row', gapX: 1, gapY: 0, wrap: true, children: [b1, b2, b3, box],
  })
  return { outer, box, b1, b2, b3, x1, x2 }
}

async function mountDesigner() {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  const store = (el as unknown as { store: DesignerStore }).store
  await frame()
  return { el, root: el.shadowRoot!, store, host }
}

function internals(el: PrintDesignerElement) {
  return el as unknown as {
    drillPath: ElementPath | null
    fire(action: string, arg?: unknown): void
  }
}

function mouseDownOn(node: HTMLElement, timeStamp: number, x = 100, y = 100) {
  const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })
  Object.defineProperty(ev, 'timeStamp', { value: timeStamp })
  node.dispatchEvent(ev)
  const up = new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: x, clientY: y })
  Object.defineProperty(up, 'timeStamp', { value: timeStamp })
  window.dispatchEvent(up)
}

async function clickChild(root: ShadowRoot, id: string) {
  const node = root.querySelector<HTMLElement>(`.scope-child-box[data-el-id="${id}"]`)
  if (!node) throw new Error(`直接子节点不存在: ${id}`)
  mouseDownOn(node, 3000)
  await settle()
}

async function enterFixture() {
  const mounted = await mountDesigner()
  const tpl = fixtureTemplate()
  mounted.store.loadTemplate({ elements: [tpl.outer] } as never)
  await settle()
  const outerPath: ElementPath = { rootId: 'outer', steps: [] }
  const boxPath: ElementPath = { rootId: 'outer', steps: [{ relation: 'children', id: 'box' }] }
  internals(mounted.el).fire('drill-open', outerPath)
  await settle()
  return { ...mounted, ...tpl, outerPath, boxPath }
}

function resetButton(root: ShadowRoot): HTMLButtonElement {
  const btn = root.querySelector<HTMLButtonElement>('[data-scope-toolbar] [data-scope-reset]')
  if (!btn) throw new Error('重置按钮不存在')
  return btn
}

function scopeList(store: DesignerStore, path: ElementPath): RuntimeElement[] {
  return store.containerChildrenAt(path) as RuntimeElement[]
}

beforeEach(() => { stubStorage(); setLocale('zh-CN') })
afterEach(() => document.body.replaceChildren())

describe('重置当前层布局', () => {
  it('恢复布局属性、直接子节点顺序与几何，一次历史可撤销/重做，且不改选中', async () => {
    const { root, store, el, outerPath, b1 } = await enterFixture()
    expect(internals(el).drillPath && elementPathKey(internals(el).drillPath!)).toBe(elementPathKey(outerPath))
    expect(resetButton(root).disabled).toBe(true)
    expect(resetButton(root).getAttribute('aria-disabled')).toBe('true')
    expect(resetButton(root).title).toBe('当前层已是初始布局')

    // 未选中直接子节点时工具条重置按钮可见：改动本层的布局、顺序与几何
    const b1Before = { ...scopeList(store, outerPath)[0]!.options }
    const outer = store.resolvePath(outerPath)!.element
    Object.assign(outer.options, { direction: 'column', gapX: 3 })
    const list = scopeList(store, outerPath)
    Object.assign(list[0]!.options, { left: 9, top: 9, width: 30, height: 12 })
    const [first] = list.splice(0, 1)
    list.push(first!)
    store.emit()
    await settle()
    expect(resetButton(root).disabled).toBe(false)
    expect(resetButton(root).getAttribute('aria-disabled')).toBe('false')
    expect(resetButton(root).title).toBe('重置当前层布局')

    resetButton(root).click()
    await settle()
    const restored = store.resolvePath(outerPath)!.element
    expect(restored.options.direction).toBe('row')
    expect(restored.options.gapX).toBe(1)
    expect(scopeList(store, outerPath).map(c => c.id)).toEqual(['b1', 'b2', 'b3', 'box'])
    expect(scopeList(store, outerPath)[0]!.options).toMatchObject({
      left: b1Before.left, top: b1Before.top, width: b1Before.width, height: b1Before.height,
    })
    expect(resetButton(root).disabled).toBe(true)

    // 撤销回到重置前，重做再次应用
    store.undo()
    await settle()
    expect(store.resolvePath(outerPath)!.element.options.direction).toBe('column')
    expect(scopeList(store, outerPath).map(c => c.id)).toEqual(['b2', 'b3', 'box', 'b1'])
    store.redo()
    await settle()
    expect(store.resolvePath(outerPath)!.element.options.direction).toBe('row')
    expect(scopeList(store, outerPath).map(c => c.id)).toEqual(['b1', 'b2', 'b3', 'box'])
    expect(b1.options.left).toBe(2)
  })

  it('重置不修改预览选择：选中直接子节点时动作仍只恢复当前层', async () => {
    const { root, store, el, outerPath } = await enterFixture()
    await clickChild(root, 'b1')
    const selectedKey = store.nestedSelection ? elementPathKey(store.nestedSelection) : null
    expect(selectedKey).toBe(elementPathKey({ rootId: 'outer', steps: [{ relation: 'children', id: 'b1' }] }))
    const b2 = scopeList(store, outerPath).find(c => c.id === 'b2')!
    const b2Before = { ...b2.options }
    Object.assign(b2.options, { left: 33, top: 33 })
    store.emit()
    await settle()

    internals(el).fire('scope-reset-layout')
    await settle()
    expect(scopeList(store, outerPath).find(c => c.id === 'b2')!.options).toMatchObject({ left: b2Before.left, top: b2Before.top })
    expect(store.nestedSelection ? elementPathKey(store.nestedSelection) : null).toBe(selectedKey)
  })

  it('返回上级再进入同一层，基线不丢失', async () => {
    const { root, store, el, outerPath, boxPath } = await enterFixture()
    internals(el).fire('drill-open', boxPath)
    await settle()
    const box = store.resolvePath(boxPath)!.element
    Object.assign(box.options, { gapX: 5 })
    const x1 = scopeList(store, boxPath).find(c => c.id === 'x1')!
    const x1Before = { ...x1.options }
    Object.assign(x1.options, { left: 7, top: 7 })

    internals(el).fire('drill-up', null)
    await settle()
    expect(internals(el).drillPath && elementPathKey(internals(el).drillPath!)).toBe(elementPathKey(outerPath))
    internals(el).fire('drill-open', boxPath)
    await settle()

    expect(resetButton(root).disabled).toBe(false)
    resetButton(root).click()
    await settle()
    expect(store.resolvePath(boxPath)!.element.options.gapX).toBe(1)
    expect(scopeList(store, boxPath).find(c => c.id === 'x1')!.options).toMatchObject({
      left: x1Before.left, top: x1Before.top,
    })
  })

  it('退出整个作用域会话后清理基线：重新进入的基线是当前状态', async () => {
    const { root, store, el, outerPath, boxPath } = await enterFixture()
    internals(el).fire('drill-open', boxPath)
    await settle()
    Object.assign(store.resolvePath(boxPath)!.element.options, { gapX: 5 })
    store.emit()
    await settle()
    expect(resetButton(root).disabled).toBe(false)

    internals(el).fire('drill-close', null)
    await settle()
    expect(internals(el).drillPath).toBeNull()
    internals(el).fire('drill-open', outerPath)
    await settle()
    internals(el).fire('drill-open', boxPath)
    await settle()
    // 新会话的基线取自进入时状态，因此刚进入就是「无改动」
    expect(resetButton(root).disabled).toBe(true)
    expect(store.resolvePath(boxPath)!.element.options.gapX).toBe(5)
  })

  it('不同层基线互不串状态：重置只影响当前层', async () => {
    const { root, store, el, outerPath, boxPath } = await enterFixture()
    Object.assign(store.resolvePath(outerPath)!.element.options, { direction: 'column' })
    store.emit()
    await settle()
    internals(el).fire('drill-open', boxPath)
    await settle()
    Object.assign(store.resolvePath(boxPath)!.element.options, { gapX: 5 })
    const x1 = scopeList(store, boxPath).find(c => c.id === 'x1')!
    const x1TopBefore = x1.options.top
    Object.assign(x1.options, { top: 9 })
    store.emit()
    await settle()

    resetButton(root).click()
    await settle()
    expect(store.resolvePath(boxPath)!.element.options.gapX).toBe(1)
    expect(scopeList(store, boxPath).find(c => c.id === 'x1')!.options.top).toBe(x1TopBefore)
    // 父层改动保留
    expect(store.resolvePath(outerPath)!.element.options.direction).toBe('column')

    internals(el).fire('drill-up', null)
    await settle()
    // 返回上级后刚离开的节点被选中；直接用同一动作验证当前层语义
    internals(el).fire('scope-reset-layout')
    await settle()
    expect(store.resolvePath(outerPath)!.element.options.direction).toBe('row')
  })

  it('作用域路径失效或节点锁定时重置不修改模型', async () => {
    const { store, el, outerPath, b1 } = await enterFixture()
    Object.assign(b1.options, { left: 9 })
    store.emit()
    await settle()
    const raw = el as unknown as { drillPath: ElementPath | null }
    const original = raw.drillPath

    raw.drillPath = { rootId: 'missing', steps: [] }
    const beforeInvalid = JSON.stringify(store.templateData.elements)
    internals(el).fire('scope-reset-layout')
    expect(JSON.stringify(store.templateData.elements)).toBe(beforeInvalid)

    raw.drillPath = original
    Object.assign(store.resolvePath(outerPath)!.element.options, { locked: true })
    const beforeLocked = JSON.stringify(store.templateData.elements)
    internals(el).fire('scope-reset-layout')
    expect(JSON.stringify(store.templateData.elements)).toBe(beforeLocked)
    delete store.resolvePath(outerPath)!.element.options.locked
  })

  it('基线后新增子节点：重置不删除，恢复基线成员并把新增节点留在末尾，几何不动', async () => {
    const { root, store, outerPath } = await enterFixture()
    const b1Baseline = { ...scopeList(store, outerPath).find(c => c.id === 'b1')!.options }
    const added = makeElement('b4', 'text', { left: 70, top: 2, width: 10, height: 5, formatter: '新增' })
    const list = scopeList(store, outerPath)
    list.push(added)
    // 把新增节点挪到最前，同时改基线成员几何与本层间距
    list.splice(0, 0, list.pop()!)
    Object.assign(scopeList(store, outerPath).find(c => c.id === 'b1')!.options, { left: 9 })
    Object.assign(store.resolvePath(outerPath)!.element.options, { gapX: 4 })
    store.emit()
    await settle()
    expect(resetButton(root).disabled).toBe(false)

    resetButton(root).click()
    await settle()
    expect(scopeList(store, outerPath).map(c => c.id)).toEqual(['b1', 'b2', 'b3', 'box', 'b4'])
    expect(scopeList(store, outerPath).find(c => c.id === 'b4')!.options).toMatchObject({
      left: 70, top: 2, width: 10, height: 5,
    })
    expect(scopeList(store, outerPath).find(c => c.id === 'b1')!.options).toMatchObject({
      left: b1Baseline.left, top: b1Baseline.top, width: b1Baseline.width, height: b1Baseline.height,
    })
    expect(store.resolvePath(outerPath)!.element.options.gapX).toBe(1)

    // 一次重置只记一条历史：撤销一步即回到重置前
    store.undo()
    await settle()
    expect(scopeList(store, outerPath).map(c => c.id)).toEqual(['b4', 'b1', 'b2', 'b3', 'box'])
    expect(store.resolvePath(outerPath)!.element.options.gapX).toBe(4)
    store.redo()
    await settle()
    expect(scopeList(store, outerPath).map(c => c.id)).toEqual(['b1', 'b2', 'b3', 'box', 'b4'])
  })

  it('基线子节点被移出：重置不重建，无其他差异时按钮禁用且不写空历史', async () => {
    const { root, store, outerPath } = await enterFixture()
    scopeList(store, outerPath).splice(2, 1)
    store.emit()
    await settle()
    // 先撤销一步制造 redo 记录：no-op 重置若写历史会清空 redo
    store.undo()
    await settle()
    expect(store.canRedo).toBe(true)
    expect(resetButton(root).disabled).toBe(true)
    internals((document.querySelector('print-designer') as PrintDesignerElement)).fire('scope-reset-layout')
    await settle()
    expect(store.canRedo).toBe(true)
  })

  it('仅成员变化（新增在末尾）时按钮禁用；新增节点自身几何变化也不算可重置', async () => {
    const { root, store, outerPath } = await enterFixture()
    const added = makeElement('b4', 'text', { left: 70, top: 2, width: 10, height: 5, formatter: '新增' })
    scopeList(store, outerPath).push(added)
    store.emit()
    await settle()
    expect(resetButton(root).disabled).toBe(true)
    Object.assign(added.options, { left: 99 })
    store.emit()
    await settle()
    expect(resetButton(root).disabled).toBe(true)
  })

  it('成员变化叠加间距差异：一次重置一条历史，撤销/重做精确往返', async () => {
    const { root, store, outerPath } = await enterFixture()
    scopeList(store, outerPath).push(makeElement('b4', 'text', { left: 70, top: 2, width: 10, height: 5, formatter: '新增' }))
    Object.assign(store.resolvePath(outerPath)!.element.options, { gapX: 6 })
    store.emit()
    await settle()
    resetButton(root).click()
    await settle()
    expect(scopeList(store, outerPath).map(c => c.id)).toEqual(['b1', 'b2', 'b3', 'box', 'b4'])
    expect(store.resolvePath(outerPath)!.element.options.gapX).toBe(1)

    store.undo()
    await settle()
    expect(store.resolvePath(outerPath)!.element.options.gapX).toBe(6)
    expect(scopeList(store, outerPath).map(c => c.id)).toEqual(['b1', 'b2', 'b3', 'box', 'b4'])
    store.redo()
    await settle()
    expect(store.resolvePath(outerPath)!.element.options.gapX).toBe(1)
  })

  it('流式层内拖到舞台外只重排本层，不跨到页面或兄弟容器', async () => {
    const { root, store, el, outerPath } = await enterFixture()
    const ids = scopeList(store, outerPath).map(c => c.id)
    const node = root.querySelector<HTMLElement>('.scope-child-box[data-el-id="b1"]')!
    node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 100, clientY: 100 }))
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 10000, clientY: 10000 }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 10000, clientY: 10000 }))
    await settle()
    // 仍在同一作用域与同一容器：只可能换顺序，不新增/丢失节点
    expect(internals(el).drillPath && elementPathKey(internals(el).drillPath!)).toBe(elementPathKey(outerPath))
    expect(scopeList(store, outerPath).map(c => c.id).sort()).toEqual([...ids].sort())
    expect(store.templateData.elements.length).toBe(1)
  })
})
