// @vitest-environment happy-dom
// 作用域导航：入口、退出快照、逐层面包屑、键盘、适配缩放、页签门控与历史失效回退。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setLocale } from '@worm-print-platform/core/i18n'
import { elementPathKey, mmToPx } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType, RuntimeElement } from '@worm-print-platform/core/designer'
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
  const inner = makeElement('inner', 'text', { left: 2, top: 2, width: 20, height: 8, formatter: '内层' })
  const box = makeElement('box', 'div', {
    left: 5, top: 5, width: 60, height: 30, padding: 0, children: [inner],
  })
  const leaf = makeElement('leaf', 'text', {
    left: 75, top: 5, width: 20, height: 10, formatter: '叶子',
  })
  const outer = makeElement('outer', 'div', {
    left: 10, top: 10, width: 120, height: 60, padding: 0, children: [box, leaf],
  })
  const other = makeElement('other', 'text', { left: 200, top: 10, width: 30, height: 10, formatter: '其他' })
  return { inner, box, leaf, outer, other }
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
    scrollPos: { x: number; y: number }
    fire(action: string, arg?: unknown): void
    fitScopeStage(): void
  }
}

async function enterWithFixture() {
  const mounted = await mountDesigner()
  const tpl = fixtureTemplate()
  mounted.store.loadTemplate({ elements: [tpl.outer, tpl.other] } as never)
  await settle()
  const outerPath: ElementPath = { rootId: 'outer', steps: [] }
  const boxPath: ElementPath = { rootId: 'outer', steps: [{ relation: 'children', id: 'box' }] }
  const innerPath: ElementPath = {
    rootId: 'outer',
    steps: [{ relation: 'children', id: 'box' }, { relation: 'children', id: 'inner' }],
  }
  const leafPath: ElementPath = { rootId: 'outer', steps: [{ relation: 'children', id: 'leaf' }] }
  return { ...mounted, ...tpl, outerPath, boxPath, innerPath, leafPath }
}

function mouseDownOn(node: HTMLElement, timeStamp: number, x = 100, y = 100) {
  const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })
  Object.defineProperty(ev, 'timeStamp', { value: timeStamp })
  node.dispatchEvent(ev)
  const up = new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: x, clientY: y })
  Object.defineProperty(up, 'timeStamp', { value: timeStamp })
  window.dispatchEvent(up)
}

async function doubleClickNode(root: ShadowRoot, selector: string) {
  for (let i = 0; i < 2; i++) {
    await frame()
    const node = root.querySelector<HTMLElement>(selector)
    if (!node) throw new Error(`节点不存在: ${selector}`)
    mouseDownOn(node, 1000 + i * 50)
  }
  await settle()
}

async function clickChild(root: ShadowRoot, id: string) {
  const node = root.querySelector<HTMLElement>(`.scope-child-box[data-el-id="${id}"]`)
  if (!node) throw new Error(`直接子节点不存在: ${id}`)
  mouseDownOn(node, 3000)
  await settle()
}

function pressKey(key: string, init: KeyboardEventInit = {}) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }))
}

function currentScope(el: PrintDesignerElement): ElementPath | null {
  return internals(el).drillPath
}

function scopeKey(el: PrintDesignerElement): string | null {
  const path = currentScope(el)
  return path ? elementPathKey(path) : null
}

beforeEach(() => { stubStorage(); setLocale('zh-CN') })
afterEach(() => document.body.replaceChildren())

describe('作用域入口与普通单元格回归', () => {
  it('双击顶层 div 进入独立舞台，普通单元格双击仍打开表达式编辑器', async () => {
    const { root, store, el } = await mountDesigner()
    const tpl = fixtureTemplate()
    store.loadTemplate({ elements: [tpl.outer, tpl.other] } as never)
    await settle()
    await doubleClickNode(root, '[data-el-id="outer"]')
    expect(root.querySelector('.scope-stage')).not.toBeNull()
    expect(root.querySelector('.canvas-area .hiprint-printPaper')).toBeNull()
    expect(scopeKey(el)).toBe(elementPathKey({ rootId: 'outer', steps: [] }))
    expect(store.nestedSelection).toBeNull()
    expect(root.querySelectorAll('.scope-child-box').length).toBe(2)

    // 退出后回到整页
    root.querySelector<HTMLButtonElement>('[data-drill-exit]')!.click()
    await settle()
    expect(root.querySelector('.scope-stage')).toBeNull()
    expect(currentScope(el)).toBeNull()
    expect(root.querySelector('.canvas-area .hiprint-printPaper')).not.toBeNull()

    // 普通单元格双击：表达式编辑器，不进入作用域
    store.addElement('table' as ElementType, { left: 10, top: 10, width: 80, height: 30 })
    await settle()
    const cellNode = () => root.querySelector<HTMLElement>('td[data-element-path-key]')!
    for (let i = 0; i < 2; i++) {
      await frame()
      mouseDownOn(cellNode(), 5000 + i * 50, 20, 20)
    }
    await settle()
    expect(root.querySelector('.pd-dialog-overlay')).not.toBeNull()
    expect(root.querySelector('.ee-textarea')).not.toBeNull()
    expect(currentScope(el)).toBeNull()
    expect(root.querySelector('.scope-stage')).toBeNull()
  })

  it('含嵌套子元素的表格单元格双击进入该格作用域', async () => {
    const { root, store, el } = await mountDesigner()
    const table = store.addElement('table' as ElementType, { left: 10, top: 10, width: 100, height: 30 })
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    store.addNestedElement(cellPath, { type: 'text' as never })
    await settle()
    const cellNode = () => root.querySelector<HTMLElement>('td[data-element-path-key]')!
    for (let i = 0; i < 2; i++) {
      await frame()
      mouseDownOn(cellNode(), 7000 + i * 50, 20, 20)
    }
    await settle()
    expect(root.querySelector('.scope-stage')).not.toBeNull()
    expect(scopeKey(el)).toBe(elementPathKey(cellPath))
    expect(root.querySelectorAll('.scope-child-box').length).toBe(1)
  })

  it('拒绝跨层路径进入，保持当前作用域并显示提示', async () => {
    const { root, el, outerPath, innerPath } = await enterWithFixture()
    internals(el).fire('drill-open', outerPath)
    await settle()
    expect(scopeKey(el)).toBe(elementPathKey(outerPath))
    internals(el).fire('drill-open', innerPath)
    await settle()
    expect(scopeKey(el)).toBe(elementPathKey(outerPath))
    const notice = root.querySelector<HTMLElement>('[data-scope-notice]')
    expect(notice).not.toBeNull()
    expect(notice!.textContent).toContain('直接子节点')
  })
})

describe('退出快照、逐层导航与面包屑', () => {
  it('退出恢复进入前缩放、滚动、选中与页；根作用域返回直接退出', async () => {
    const { root, store, el, outerPath, other } = await enterWithFixture()
    store.setScale(150)
    store.selectOne(other.id)
    internals(el).scrollPos = { x: 42, y: 64 }
    await settle()
    internals(el).fire('drill-open', outerPath)
    await settle()
    expect(root.querySelector('.scope-stage')).not.toBeNull()
    expect(store.scale).toBe(150)
    expect(store.nestedSelection).toBeNull()

    // 作用域内缩放快捷键与工具栏动作不修改 store.scale
    internals(el).fire('zoom', 1)
    internals(el).fire('fit-window')
    pressKey('1', { ctrlKey: true })
    await settle()
    expect(store.scale).toBe(150)

    // 根作用域「返回上级」直接退出
    root.querySelector<HTMLButtonElement>('[data-drill-up]')!.click()
    await settle()
    expect(currentScope(el)).toBeNull()
    expect(store.scale).toBe(150)
    expect([...store.selectedIds]).toEqual([other.id])
    expect(internals(el).scrollPos).toEqual({ x: 42, y: 64 })
    expect(root.querySelector('.scope-stage')).toBeNull()
  })

  it('双击直接子容器逐层进入，面包屑祖先跳转与页面项退出正确', async () => {
    const { root, el, store, outerPath, boxPath } = await enterWithFixture()
    internals(el).fire('drill-open', outerPath)
    await settle()
    await doubleClickNode(root, '.scope-child-box[data-el-id="box"]')
    expect(scopeKey(el)).toBe(elementPathKey(boxPath))
    expect(store.nestedSelection).toBeNull()
    const crumbs = Array.from(root.querySelectorAll<HTMLElement>('.scope-crumb'))
    expect(crumbs.map(c => c.dataset.drillCrumb)).toEqual(['page', 'crumb-1', 'current'])
    expect(root.querySelector('[data-drill-crumb="current"]')?.textContent).toBeTruthy()

    // 祖先面包屑跳回外层作用域，清空选中
    await clickChild(root, 'inner')
    expect(store.nestedSelection).not.toBeNull()
    root.querySelector<HTMLButtonElement>('[data-drill-crumb="crumb-1"]')!.click()
    await settle()
    expect(scopeKey(el)).toBe(elementPathKey(outerPath))
    expect(store.nestedSelection).toBeNull()
    expect(root.querySelector('.scope-stage-note')?.textContent).toContain('布局容器')

    // 页面面包屑退出整页
    root.querySelector<HTMLButtonElement>('[data-drill-crumb="page"]')!.click()
    await settle()
    expect(currentScope(el)).toBeNull()
    expect(store.nestedSelection).toBeNull()
  })

  it('返回上级在父作用域选中刚离开节点；Esc 先清选中再上行', async () => {
    const { root, el, store, outerPath, boxPath } = await enterWithFixture()
    internals(el).fire('drill-open', outerPath)
    await settle()
    await doubleClickNode(root, '.scope-child-box[data-el-id="box"]')
    expect(scopeKey(el)).toBe(elementPathKey(boxPath))
    pressKey('Escape')
    await settle()
    expect(scopeKey(el)).toBe(elementPathKey(outerPath))
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(boxPath))
    // 第二次 Esc 只清选中，仍在当前作用域
    pressKey('Escape')
    await settle()
    expect(store.nestedSelection).toBeNull()
    expect(scopeKey(el)).toBe(elementPathKey(outerPath))
    // 第三次 Esc 根作用域退出
    pressKey('Escape')
    await settle()
    expect(currentScope(el)).toBeNull()
    expect(root.querySelector('.scope-stage')).toBeNull()
  })

  it('返回上级后属性台与当前选中节点同步，不残留刚离开的子节点绑定', async () => {
    const { root, el, store, outerPath, boxPath, innerPath } = await enterWithFixture()
    store.resolvePath(boxPath)!.element.options.dataSource = 'box-source'
    store.resolvePath(innerPath)!.element.options.formatter = 'inner-source'
    internals(el).fire('drill-open', outerPath)
    await settle()
    internals(el).fire('drill-open', boxPath)
    await settle()
    store.setNestedSelection(innerPath)
    await settle()
    const dsInput = () => root.querySelector<HTMLInputElement>('.property-panel input[data-focus-key="bind:options.dataSource"]')
    const fmtInput = () => root.querySelector<HTMLInputElement>('.property-panel input[data-focus-key="bind:options.formatter"]')
    const wInput = () => Array.from(root.querySelectorAll<HTMLElement>('.property-panel .position-grid .pd-field'))
      .find(f => f.querySelector('.pd-label')?.textContent?.trim().startsWith('W'))!
      .querySelector<HTMLInputElement>('input')!
    expect(fmtInput()?.value ?? '').toContain('inner-source')
    const innerW = wInput().value
    root.querySelector<HTMLButtonElement>('[data-drill-up]')!.click()
    await settle()
    expect(scopeKey(el)).toBe(elementPathKey(outerPath))
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(boxPath))
    // 属性台整体切到刚返回后选中的容器，不得残留子节点的绑定与几何
    expect(dsInput()?.value ?? '').toContain('box-source')
    expect(fmtInput()).toBeNull()
    // 位置尺寸也随选中节点切换，且回显有效几何（至少一位小数）
    expect(wInput().value).toBe(store.resolveNestedDisplayBox(boxPath).width.toFixed(1))
    expect(wInput().value).not.toBe(innerW)
  })

  it('返回上级后选中无数据源的容器：数据源输入为空且提示静态内容', async () => {
    const { root, el, store } = await mountDesigner()
    const innerText = makeElement('inner-text', 'text', { left: 2, top: 2, width: 20, height: 8, formatter: '深层' })
    const deep = makeElement('deep', 'div', {
      left: 0, top: 0, width: 40, height: 20, padding: 0, dataSource: '{animalTypesRow1}', children: [innerText],
    })
    const plain = makeElement('plain', 'div', { left: 50, top: 0, width: 40, height: 20, padding: 0 })
    const outer = makeElement('outer', 'div', { left: 0, top: 0, width: 120, height: 40, padding: 0, children: [deep, plain] })
    store.loadTemplate({ elements: [outer] } as never)
    await settle()
    const outerPath: ElementPath = { rootId: 'outer', steps: [] }
    const deepPath: ElementPath = { rootId: 'outer', steps: [{ relation: 'children', id: 'deep' }] }
    const innerPath: ElementPath = {
      rootId: 'outer',
      steps: [{ relation: 'children', id: 'deep' }, { relation: 'children', id: 'inner-text' }],
    }
    internals(el).fire('drill-open', outerPath)
    await settle()
    internals(el).fire('drill-open', deepPath)
    await settle()
    store.setNestedSelection(innerPath)
    await settle()
    // 返回上级：外层作用域重新选中刚离开的 deep（数据源为 {animalTypesRow1}）
    root.querySelector<HTMLButtonElement>('[data-drill-up]')!.click()
    await settle()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(deepPath))
    // 单击无数据源的 plain 容器：不得残留 deep 的数据源绑定
    mouseDownOn(root.querySelector<HTMLElement>('.scope-child-box[data-el-id="plain"]')!, 5000)
    await settle()
    const dsInput = root.querySelector<HTMLInputElement>('.property-panel input[data-focus-key="bind:options.dataSource"]')
    expect(dsInput?.value ?? '').toBe('')
    const hints = Array.from(root.querySelectorAll('.property-panel .pd-hint')).map(n => n.textContent ?? '')
    expect(hints.some(text => text.includes('静态内容'))).toBe(true)
  })

  it('Enter 仅对可进入直接子节点生效，Tab 只在直接子节点间轮换', async () => {
    const { root, el, store, outerPath, boxPath } = await enterWithFixture()
    internals(el).fire('drill-open', outerPath)
    await settle()
    pressKey('Tab')
    await settle()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection))
      .toBe(elementPathKey({ rootId: 'outer', steps: [{ relation: 'children', id: 'box' }] }))
    pressKey('Tab')
    await settle()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection))
      .toBe(elementPathKey({ rootId: 'outer', steps: [{ relation: 'children', id: 'leaf' }] }))
    pressKey('Tab', { shiftKey: true })
    await settle()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection))
      .toBe(elementPathKey({ rootId: 'outer', steps: [{ relation: 'children', id: 'box' }] }))
    pressKey('Enter')
    await settle()
    expect(scopeKey(el)).toBe(elementPathKey(boxPath))

    // 回到外层选中叶子文本：Enter 不进入作用域
    pressKey('Escape')
    await settle()
    expect(scopeKey(el)).toBe(elementPathKey(outerPath))
    await clickChild(root, 'leaf')
    pressKey('Enter')
    await settle()
    expect(scopeKey(el)).toBe(elementPathKey(outerPath))
  })
})

describe('舞台缩放与页签门控', () => {
  it('舞台使用独立适配缩放，不修改 store.scale，随视口重算', async () => {
    const { root, store, el, outerPath } = await enterWithFixture()
    store.setScale(120)
    await settle()
    internals(el).fire('drill-open', outerPath)
    await settle()
    expect(store.scale).toBe(120)
    const first = store.scopeFitScale
    expect(first).toBeGreaterThan(0)
    expect(root.querySelector('.scope-stage-paper')?.getAttribute('style') ?? '').toContain(String(first))
    expect(root.querySelector<HTMLElement>('.scope-stage')?.style.getPropertyValue('--scope-inv-scale'))
      .toBe(String(Number((1 / first).toFixed(4))))
    const beforeFit = Array.from(root.querySelectorAll<HTMLElement>('.scope-child-box'))
      .map(b => b.dataset.compactLabel ?? null)

    const area = root.querySelector<HTMLElement>('.canvas-area')!
    Object.defineProperty(area, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ left: 0, top: 0, width: 400, height: 240, right: 400, bottom: 240, x: 0, y: 0, toJSON: () => ({}) }),
    })
    internals(el).fitScopeStage()
    await settle()
    expect(store.scopeFitScale).not.toBe(first)
    expect(store.scale).toBe(120)
    expect(root.querySelector<HTMLElement>('.scope-stage')?.style.getPropertyValue('--scope-inv-scale'))
      .toBe(String(Number((1 / store.scopeFitScale).toFixed(4))))
    expect(root.querySelector('.tb-drill-zoom')).toBeNull()
    const zoomButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-unit="zoom"] button'))
    expect(zoomButtons.length).toBeGreaterThan(0)
    expect(zoomButtons.every(b => b.hasAttribute('disabled'))).toBe(true)

    // 适配倍率变化后，小盒子降级标记按新屏幕像素同步刷新
    const stageBoxes = Array.from(root.querySelectorAll<HTMLElement>('.scope-child-box'))
    expect(stageBoxes.length).toBeGreaterThan(0)
    expect(stageBoxes.some((b, i) => (b.dataset.compactLabel ?? null) !== beforeFit[i])).toBe(true)
    for (const b of stageBoxes) {
      const w = Number(b.dataset.boxW)
      const h = Number(b.dataset.boxH)
      const s = store.scopeFitScale
      expect(b.dataset.compactName ?? null).toBe(mmToPx(w) * s < 160 ? 'true' : null)
      expect(b.dataset.compactLabel ?? null).toBe(mmToPx(w) * s < 90 || mmToPx(h) * s < 14 ? 'true' : null)
      expect(b.dataset.compactHandles ?? null).toBe(mmToPx(h) * s < 22 ? 'true' : null)
    }
  })

  it('画布可用区放大或缩小后自动重算舞台倍率与 frame，不写 store.scale 与模板几何', async () => {
    const observers: FakeResizeObserver[] = []
    class FakeResizeObserver {
      targets = new Set<Element>()
      constructor(readonly cb: ResizeObserverCallback) { observers.push(this) }
      observe(target: Element) { this.targets.add(target) }
      unobserve(target: Element) { this.targets.delete(target) }
      disconnect() { this.targets.clear() }
    }
    const original = globalThis.ResizeObserver
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver
    try {
      const { root, store, el, outerPath } = await enterWithFixture()
      store.setScale(120)
      await settle()
      internals(el).fire('drill-open', outerPath)
      await settle()

      const area = root.querySelector<HTMLElement>('.canvas-area')!
      const stage = root.querySelector<HTMLElement>('.scope-stage')!
      const frameEl = root.querySelector<HTMLElement>('.scope-stage-frame')!
      const geometryBefore = JSON.stringify(store.pages)

      // 模拟画布可用区尺寸，并像真实 RO 一样回调（回调必须挂在当前画布区节点上）
      const setArea = (width: number, height: number) => {
        Object.defineProperty(area, 'getBoundingClientRect', {
          configurable: true,
          value: () => ({ left: 0, top: 0, width, height, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}) }),
        })
        const live = observers.filter(o => o.targets.has(area))
        expect(live.length).toBeGreaterThan(0)
        for (const o of live) o.cb([], o as unknown as ResizeObserver)
      }

      // 1000×700 视口对应的可用区
      setArea(1000, 700)
      await settle()
      const small = store.scopeFitScale
      const smallFrame = {
        width: parseFloat(frameEl.style.width),
        height: parseFloat(frameEl.style.height),
      }
      expect(small).toBeGreaterThan(0)

      // 放大到 1440×1000 视口对应的可用区：倍率与 frame 必须同步变大
      setArea(1440, 1000)
      await settle()
      const big = store.scopeFitScale
      expect(big).toBeGreaterThan(small)
      expect(parseFloat(frameEl.style.width)).toBeGreaterThan(smallFrame.width)
      expect(parseFloat(frameEl.style.height)).toBeGreaterThan(smallFrame.height)
      expect(stage.style.getPropertyValue('--scope-fit-scale')).toBe(String(big))
      expect(stage.style.getPropertyValue('--scope-inv-scale'))
        .toBe(String(Number((1 / big).toFixed(4))))
      expect(root.querySelector('.tb-zoom')?.textContent).toBe(`${Math.round(big * 100)}%`)

      // 缩回：倍率与 frame 回到小视口的实测值
      setArea(1000, 700)
      await settle()
      expect(store.scopeFitScale).toBeCloseTo(small, 3)
      expect(parseFloat(frameEl.style.width)).toBeCloseTo(smallFrame.width, 1)
      expect(parseFloat(frameEl.style.height)).toBeCloseTo(smallFrame.height, 1)

      // 适配缩放不得改写整页缩放与模板几何
      expect(store.scale).toBe(120)
      expect(JSON.stringify(store.pages)).toBe(geometryBefore)

      // 退出作用域后旧监听被摘除，残留回调也不再重算
      pressKey('Escape')
      await settle()
      expect(internals(el).drillPath).toBeNull()
      const afterExit = store.scopeFitScale
      expect(observers.some(o => o.targets.has(area))).toBe(false)
      for (const o of observers) o.cb([], o as unknown as ResizeObserver)
      expect(store.scopeFitScale).toBe(afterExit)
    } finally {
      globalThis.ResizeObserver = original
    }
  })

  it('作用域内禁止切页、增删复制页面与移动页面', async () => {
    const { root, store, el, outerPath } = await enterWithFixture()
    store.addPage()
    store.switchPage(0)
    await settle()
    expect(store.pages.length).toBe(2)
    const pageBefore = JSON.stringify(store.pages[0]!.elements)
    internals(el).fire('drill-open', outerPath)
    await settle()
    const tabs = root.querySelectorAll<HTMLButtonElement>('.page-tab')
    expect(tabs.length).toBe(2)
    tabs[1]!.click()
    await settle()
    expect(store.activePageIndex).toBe(0)
    internals(el).fire('add-page')
    internals(el).fire('duplicate-page')
    internals(el).fire('delete-page')
    internals(el).fire('move-page', 1)
    await settle()
    expect(store.pages.length).toBe(2)
    expect(store.activePageIndex).toBe(0)
    expect(JSON.stringify(store.pages[0]!.elements)).toBe(pageBefore)
  })
})

describe('历史一致性与动态直接子节点', () => {
  it('删除直接子节点保留作用域，撤销不自动选中；删除作用域节点逐级回退或退出', async () => {
    const { root, store, el, outerPath, boxPath, leafPath } = await enterWithFixture()
    internals(el).fire('drill-open', outerPath)
    await settle()
    await clickChild(root, 'leaf')
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(leafPath))
    pressKey('Delete')
    await settle()
    expect(store.scopeDirectChildren(outerPath).map(c => c.id)).toEqual(['box'])
    expect(scopeKey(el)).toBe(elementPathKey(outerPath))
    expect(store.nestedSelection).toBeNull()

    pressKey('z', { ctrlKey: true })
    await settle()
    expect(store.scopeDirectChildren(outerPath).map(c => c.id)).toEqual(['box', 'leaf'])
    expect(scopeKey(el)).toBe(elementPathKey(outerPath))
    expect(store.nestedSelection).toBeNull()

    // 进入 box 作用域后删除 box（其父作用域节点）：回退到合法祖先 outer
    await doubleClickNode(root, '.scope-child-box[data-el-id="box"]')
    expect(scopeKey(el)).toBe(elementPathKey(boxPath))
    expect(store.removeElementAtPath(boxPath)).toBe(true)
    await settle()
    expect(scopeKey(el)).toBe(elementPathKey(outerPath))
    expect(root.querySelector('.scope-stage')).not.toBeNull()

    // 删除当前根作用域节点：无合法祖先，退出整页
    store.templateData.elements = [store.elements.find(e => e.id === 'other')!]
    store.emit()
    await settle()
    expect(currentScope(el)).toBeNull()
    expect(root.querySelector('.scope-stage')).toBeNull()
    expect(root.querySelector('.canvas-area .hiprint-printPaper')).not.toBeNull()
  })

  it('动态/循环直接子节点在舞台中可选中，预览副本不带交互路径键', async () => {
    const { root, store, el, outerPath } = await enterWithFixture()
    internals(el).fire('drill-open', outerPath)
    await settle()
    // 外层命中框只覆盖当前层直接子节点；深层 inner 无交互路径键
    const keys = Array.from(root.querySelectorAll<HTMLElement>('.scope-stage [data-element-path-key]'))
      .map(n => n.dataset.elementPathKey)
    expect(keys).toEqual([
      elementPathKey({ rootId: 'outer', steps: [{ relation: 'children', id: 'box' }] }),
      elementPathKey({ rootId: 'outer', steps: [{ relation: 'children', id: 'leaf' }] }),
    ])
    await clickChild(root, 'box')
    expect(store.nestedSelection && elementPathKey(store.nestedSelection))
      .toBe(elementPathKey({ rootId: 'outer', steps: [{ relation: 'children', id: 'box' }] }))
  })

  it('六子项单元格：舞台数量与几何、选中、拖动写回 mm 并钳制，一次撤销恢复', async () => {
    const { root, store, el } = await mountDesigner()
    const table = store.addElement('table' as ElementType, { left: 10, top: 10, width: 120, height: 40 })
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    await settle()
    const items = Array.from({ length: 6 }, () => store.addNestedElement(cellPath, { type: 'text' as never })!)
    items.forEach((item, i) => Object.assign(item.options, {
      left: (i % 2) * 30, top: i < 4 ? Math.floor(i / 2) * 8 : 15, width: 28, height: 6, formatter: `子项${i + 1}`,
    }))
    // 单元格合并 3 行：可见内容盒高于单行声明行高，钳制必须按内容盒
    table.options.tableRows!.push({ cells: [], height: 8 } as never, { cells: [], height: 8 } as never)
    table.options.tableRows![0]!.cells![0]!.rowspan = 3
    await settle()
    internals(el).fire('drill-open', cellPath)
    await settle()
    const boxes = Array.from(root.querySelectorAll<HTMLElement>('.scope-child-box'))
    expect(boxes.map(b => b.dataset.elId)).toEqual(items.map(i => i.id))
    // 几何来自模型 mm，原样写进舞台槽位样式
    expect([boxes[2]!.style.left, boxes[2]!.style.top, boxes[2]!.style.width, boxes[2]!.style.height])
      .toEqual(['0mm', '8mm', '28mm', '6mm'])
    expect([boxes[5]!.style.left, boxes[5]!.style.top]).toEqual(['30mm', '15mm'])

    await clickChild(root, items[2]!.id)
    const itemPath: ElementPath = { rootId: table.id, steps: [...cellPath.steps, { relation: 'children', id: items[2]!.id }] }
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey(itemPath))
    const box = () => root.querySelector<HTMLElement>(`.scope-child-box[data-el-id="${items[2]!.id}"]`)!
    const content = store.scopeContentBox(cellPath)!
    const rowHeight = table.options.tableRows![0]!.height!
    // 回归：钳制用单元格可见内容盒（含合并行），不能用单行声明行高
    expect(content.height).toBeGreaterThan(rowHeight)
    const maxLeft = content.width - 28
    const maxTop = content.height - 6

    // 拖动 10px/5px：按舞台实际倍率（拖动态上的 pxPerMm）换算回 mm 写回模型
    box().dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 100, clientY: 100 }))
    const dragPxPerMm = (root.host as unknown as { drag: { pxPerMm?: number } | null }).drag!.pxPerMm!
    // 使用舞台放大后的倍率而不是 100% 画布倍率
    expect(dragPxPerMm).toBeGreaterThan(mmToPx(1))
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 110, clientY: 105 }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 110, clientY: 105 }))
    await settle()
    const moved = store.resolvePath(itemPath)!.element.options
    expect(moved.left).toBeCloseTo(Math.min(10 / dragPxPerMm, maxLeft), 5)
    expect(moved.top).toBeCloseTo(Math.min(8 + 5 / dragPxPerMm, maxTop), 5)
    // 已越过声明行高，仍留在可见内容盒内
    expect(moved.top).toBeGreaterThan(rowHeight - 6)
    // 一次手势一条历史：撤销一次就回到原坐标
    store.undo()
    expect(store.resolvePath(itemPath)!.element.options.left).toBe(0)
    expect(store.resolvePath(itemPath)!.element.options.top).toBe(8)
    store.redo()
    await settle()

    // 越界拖动：钳制在父单元格内容盒内
    box().dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 400, clientY: 300 }))
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 10000, clientY: 10000 }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 10000, clientY: 10000 }))
    await settle()
    const clamped = store.resolvePath(itemPath)!.element.options
    expect(clamped.left).toBeCloseTo(maxLeft, 1)
    expect(clamped.top).toBeCloseTo(maxTop, 1)
  })
})
