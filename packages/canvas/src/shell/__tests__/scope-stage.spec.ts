// @vitest-environment happy-dom
// 作用域舞台：编辑栏、真实内容盒换算、直接子节点与锁定预览。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setLocale } from '@worm-print-platform/core/i18n'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { render } from '../../core/h'
import { renderScopeStage } from '../scope-stage'
import { renderStatusBar } from '../panels'
import { scopeAddRejectionReason } from '../scope-reasons'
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

function makeElement(id: string, type: string, options: Record<string, unknown>): RuntimeElement {
  return { id, type, options, printElementType: { type } } as unknown as RuntimeElement
}

function stageStore() {
  const store = new DesignerStore()
  const deepText = makeElement('deep-text', 'text', { left: 2, top: 2, width: 20, height: 8, formatter: '深层文本' })
  const deep = makeElement('deep', 'div', {
    left: 5, top: 5, width: 80, height: 40, padding: 0,
    children: [deepText],
  })
  const plain = makeElement('plain', 'text', { left: 110, top: 10, width: 60, height: 20, formatter: '普通文本' })
  const locked = makeElement('locked', 'text', { left: 120, top: 60, width: 50, height: 20, locked: true, formatter: '锁定文本' })
  const box = makeElement('box', 'div', { title: 'box', left: 0, top: 0, width: 200, height: 100, padding: 0, children: [deep, plain, locked] })
  const root = makeElement('root', 'div', { left: 0, top: 0, width: 200, height: 100, padding: 0, children: [box] })
  store.templateData = { ...store.templateData, elements: [root] }
  return {
    store,
    root,
    box,
    boxPath: { rootId: 'root', steps: [{ relation: 'children', id: 'box' }] } as ElementPath,
    deepPath: { rootId: 'root', steps: [{ relation: 'children', id: 'box' }, { relation: 'children', id: 'deep' }] } as ElementPath,
    lockedPath: { rootId: 'root', steps: [{ relation: 'children', id: 'box' }, { relation: 'children', id: 'locked' }] } as ElementPath,
  }
}

function renderStage(
  store: DesignerStore,
  scope: ElementPath,
  fired: Array<{ type: string; detail: unknown }>,
  scopeRootPath?: ElementPath,
  extra: { scopeCanReset?: boolean } = {},
) {
  const ctx = {
    store,
    host: {},
    state: {},
    scopeRootPath: scopeRootPath ?? null,
    scopeCanReset: extra.scopeCanReset,
    fire: (type: string, detail?: unknown) => fired.push({ type, detail }),
  }
  const container = document.createElement('div')
  render(renderScopeStage(ctx as never, { scopePath: scope, drillPath: scope, drillZoomMode: 'always' } as never) as never, container)
  return container.firstElementChild as HTMLElement | null
}

beforeEach(() => {
  setLocale('zh-CN')
  stubStorage()
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1400 })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
})
afterEach(() => document.body.replaceChildren())

describe('作用域舞台', () => {
  it('按真实内容盒尺寸与比例渲染，不再固定 72/5 缩放', () => {
    const { store, boxPath } = stageStore()
    const fired: Array<{ type: string; detail: unknown }> = []
    const stage = renderStage(store, boxPath, fired)!
    expect(stage).not.toBeNull()
    const paper = stage.querySelector<HTMLElement>('.scope-stage-paper')!
    expect(paper).not.toBeNull()
    expect(paper.style.width).toBe('200mm')
    expect(paper.style.height).toBe('100mm')
    // 可用舞台 1040×800，200mm×100mm 换算基准像素 755.9×377.95 → scale = min(1040/755.9, 800/377.95) = 1.376
    expect(paper.style.transform).toContain('scale(var(--scope-fit-scale, 1.376))')
    expect(paper.style.transform).not.toContain('14.4')
    // 覆盖层反向倍率 = 1 / 舞台倍率
    expect(stage.style.getPropertyValue('--scope-inv-scale')).toBe('0.7267')
    expect(stage.querySelector('.canvas-drill-bar')).toBeNull()
    expect(stage.querySelector('.page-header')).toBeNull()
    expect(stage.querySelector('.page-footer')).toBeNull()
  })

  it('显示编辑栏、面包屑、尺寸提示与"仅可调整本层直接子节点"说明', () => {
    const { store, boxPath } = stageStore()
    const fired: Array<{ type: string; detail: unknown }> = []
    const stage = renderStage(store, boxPath, fired)!
    expect(stage.querySelector('.scope-edit-bar')).not.toBeNull()
    expect(stage.querySelectorAll('.scope-crumb').length).toBe(3) // 页面 / root / box
    const note = stage.querySelector<HTMLElement>('[data-scope-note]')!
    expect(note.textContent).toContain('box')
    expect(note.textContent).toContain('200.0 × 100.0 mm')
    expect(note.textContent).toContain('仅可调整本层直接子节点')
  })

  it('只渲染当前作用域直接子节点；深层内容锁定展示且带 chip，不显示当前层之外元素', () => {
    const { store, boxPath, deepPath, lockedPath } = stageStore()
    const fired: Array<{ type: string; detail: unknown }> = []
    const stage = renderStage(store, boxPath, fired)!
    const children = Array.from(stage.querySelectorAll<HTMLElement>('[data-scope-child]'))
    expect(children.map(c => c.dataset.elementPathKey)).toEqual([
      elementPathKey({ rootId: 'root', steps: [{ relation: 'children', id: 'box' }, { relation: 'children', id: 'deep' }] }),
      elementPathKey({ rootId: 'root', steps: [{ relation: 'children', id: 'box' }, { relation: 'children', id: 'plain' }] }),
      elementPathKey({ rootId: 'root', steps: [{ relation: 'children', id: 'box' }, { relation: 'children', id: 'locked' }] }),
    ])
    const deepBox = stage.querySelector<HTMLElement>(`[data-element-path-key="${elementPathKey(deepPath)}"]`)!
    expect(deepBox.dataset.scopeChild).toBe('true')
    // 有更深层内容只表示需要进入后编辑，不等于直接子节点自身被锁定
    expect(deepBox.dataset.locked).toBe('false')
    expect(deepBox.dataset.hasDescendants).toBe('true')
    // 盒子类型语言的数据契约：data-type 来自元素类型（div=布局容器、cell=区块、其余=叶元素）
    expect(deepBox.dataset.type).toBe('div')
    expect(children[1]!.dataset.type).toBe('text')
    const chip = deepBox.querySelector<HTMLElement>('[data-scope-lock-chip]')!
    expect(chip.textContent).toContain('下一层 1 项')
    expect(chip.textContent).toContain('进入后编辑')
    // 真正 options.locked 的节点才是锁定态
    const lockedBox = stage.querySelector<HTMLElement>(`[data-element-path-key="${elementPathKey(lockedPath)}"]`)!
    expect(lockedBox.dataset.locked).toBe('true')
    expect(lockedBox.dataset.hasDescendants).toBe('false')
    // 深层文本不产生可交互节点/独立路径键
    expect(stage.querySelector(`[data-element-path-key="${elementPathKey({ rootId: 'root', steps: [{ relation: 'children', id: 'box' }, { relation: 'children', id: 'deep' }, { relation: 'children', id: 'deep-text' }] })}"]`)).toBeNull()
  })

  it('小盒子降级标记按屏幕像素判断：布局尺寸很小但舞台放大后仍保留手柄与标签', () => {
    const store = new DesignerStore()
    const tiny = makeElement('tiny', 'div', { left: 0, top: 0, width: 4, height: 2, padding: 0, children: [] })
    const root = makeElement('root', 'div', { left: 0, top: 0, width: 200, height: 100, padding: 0, children: [tiny] })
    store.templateData = { ...store.templateData, elements: [root] }
    const rootPath: ElementPath = { rootId: 'root', steps: [] }
    const boxOf = (stage: HTMLElement) => stage.querySelector<HTMLElement>('[data-scope-child]')!
    // 100% 倍率：4mm×2mm ≈ 15.1×7.6px，三级降级全部生效
    store.scopeFitScale = 1
    const small = boxOf(renderStage(store, rootPath, [])!)
    expect(small.dataset.compactName).toBe('true')
    expect(small.dataset.compactLabel).toBe('true')
    expect(small.dataset.compactHandles).toBe('true')
    // 舞台放大 20 倍后同一盒子约 302×151px：不再降级（旧 @container 只看未缩放的布局尺寸会误判）
    store.scopeFitScale = 20
    const large = boxOf(renderStage(store, rootPath, [])!)
    expect(large.dataset.compactName).toBeUndefined()
    expect(large.dataset.compactLabel).toBeUndefined()
    expect(large.dataset.compactHandles).toBeUndefined()
  })

  it('返回上级 / 退出编辑 / 面包屑触发对应下钻事件', () => {
    const { store, boxPath, root } = stageStore()
    const fired: Array<{ type: string; detail: unknown }> = []
    const stage = renderStage(store, boxPath, fired)!
    document.body.appendChild(stage)
    stage.querySelector<HTMLButtonElement>('[data-drill-up]')!.click()
    stage.querySelector<HTMLButtonElement>('[data-drill-exit]')!.click()
    stage.querySelector<HTMLButtonElement>('[data-drill-crumb="page"]')!.click()
    expect(fired.map(f => f.type)).toEqual(['drill-up', 'drill-close', 'drill-open'])
    expect((fired[0]!.detail as { path: ElementPath }).path).toEqual({
      rootId: 'root', steps: [{ relation: 'children', id: 'box' }].slice(0, 0),
    })
    expect((fired[1]!.detail as { path: null }).path).toBeNull()
    expect((fired[2]!.detail as { path: null }).path).toBeNull()
    expect(root.id).toBe('root')
  })

  it('根作用域返回按钮表达返回表格/退出到整页，非根作用域才是返回上级', () => {
    const { store, boxPath, deepPath } = stageStore()
    // 根作用域是顶层容器：返回到整页
    const rootStage = renderStage(store, boxPath, [], boxPath)!
    expect(rootStage.querySelector('[data-drill-up]')!.textContent).toBe('退出到整页')
    expect(rootStage.querySelector('[data-drill-exit]')!.textContent).toBe('退出编辑')
    // 再下钻一层：返回上级
    const childStage = renderStage(store, deepPath, [], boxPath)!
    expect(childStage.querySelector('[data-drill-up]')!.textContent).toBe('返回上级')
    // 根作用域是表格单元格：返回表格
    const tableStore = new DesignerStore()
    const table = tableStore.addElement('table' as never, { left: 10, top: 10, width: 100, height: 20 })
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    const cellStage = renderStage(tableStore, cellPath, [], cellPath)!
    expect(cellStage.querySelector('[data-drill-up]')!.textContent).toBe('返回表格')
  })

  it('双击普通表格单元格仍打开表达式编辑器，双击含嵌套子元素的单元格进入作用域舞台并保留两侧面板', async () => {
    definePrintDesigner()
    const host = document.createElement('div')
    document.body.replaceChildren(host)
    const el = document.createElement('print-designer') as PrintDesignerElement
    host.appendChild(el)
    const store = (el as unknown as { store: DesignerStore }).store
    await frame()
    const table = store.addElement('table' as never, { left: 10, top: 10, width: 120, height: 30 })
    await frame()
    const root = el.shadowRoot!
    const options = table.options as { tableRows?: Array<{ cells: Array<{ id: string; children?: RuntimeElement[] }> }> }
    const cell = options.tableRows![0]!.cells[0]!
    const cellNode = () => root.querySelector<HTMLElement>(`td[data-element-path-key]`)!
    const opts = { bubbles: true, cancelable: true, button: 0, clientX: 20, clientY: 20 }
    const dbl = async () => {
      for (let i = 0; i < 2; i++) {
        await frame()
        const ev = new MouseEvent('mousedown', opts)
        Object.defineProperty(ev, 'timeStamp', { value: 1000 + i * 50 })
        cellNode().dispatchEvent(ev)
        const up = new MouseEvent('mouseup', opts)
        Object.defineProperty(up, 'timeStamp', { value: 1000 + i * 50 })
        window.dispatchEvent(up)
      }
      await frame(); await frame()
    }
    await dbl()
    expect(root.querySelector('.pd-dialog-overlay')).not.toBeNull()
    expect(root.querySelector('.ee-textarea')).not.toBeNull()
    // 取消后给单元格插入嵌套元素，再双击进入作用域
    const cancel = Array.from(root.querySelectorAll<HTMLElement>('.pd-dialog-footer .pd-button'))
      .find(b => b.textContent === '取消')!
    cancel.click()
    await frame(); await frame()
    store.addNestedElement({ rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }, { type: 'text' as never })
    await frame(); await frame()
    expect(cell.children?.length).toBe(1)
    await dbl()
    expect(root.querySelector('.scope-stage')).not.toBeNull()
    const left = root.querySelector<HTMLElement>('.left-panel')!
    const right = root.querySelector<HTMLElement>('.property-panel')!
    expect(left.classList.contains('is-scope-hidden')).toBe(false)
    expect(right.classList.contains('is-scope-hidden')).toBe(false)
    expect(root.querySelector('.canvas-drill-bar')).toBeNull()
  })

  it('流式容器舞台按真实槽位展开直接子节点，并显示方案 A 的类型与名称标识', () => {
    const store = new DesignerStore()
    const row = (id: string, title: string): RuntimeElement => ({
      id,
      type: 'div',
      options: {
        title,
        width: 73.87,
        height: 0,
        direction: 'row',
        gapX: 0,
        gapY: 0,
        children: [makeElement(`${id}-cell`, 'cell', { width: 14.37, height: 5 })],
      },
      printElementType: { type: 'div' },
    } as unknown as RuntimeElement)
    const group = {
      id: 'group',
      type: 'div',
      options: {
        title: '动物类别分组',
        width: 75.47,
        height: 0,
        direction: 'column',
        columns: 0,
        gapX: 0,
        gapY: 0.5,
        padding: 0.8,
        children: [row('row-1', '第一行'), row('row-2', '第二行')],
      },
      printElementType: { type: 'div' },
    } as unknown as RuntimeElement
    store.templateData = { ...store.templateData, elements: [group] }

    const fired: Array<{ type: string; detail: unknown }> = []
    const stage = renderStage(store, { rootId: 'group', steps: [] }, fired)!
    const boxes = Array.from(stage.querySelectorAll<HTMLElement>('.scope-child-box'))
    expect(boxes).toHaveLength(2)
    expect(boxes.map(box => box.style.top)).toEqual(['0mm', '5.5mm'])
    expect(boxes.every(box => box.style.width === '73.87mm' && box.style.height === '5mm')).toBe(true)

    const labels = boxes.map(box => box.querySelector<HTMLElement>('.scope-child-label'))
    expect(labels.map(label => label?.textContent)).toEqual([
      expect.stringContaining('布局容器'),
      expect.stringContaining('布局容器'),
    ])
    expect(labels[0]?.textContent).toContain('第一行')
    expect(labels[1]?.textContent).toContain('第二行')
  })

  it('列向流式容器只显示有效的上下缩放手柄，不展示无效的左右手柄', () => {
    const store = new DesignerStore()
    const row = (id: string): RuntimeElement => ({
      id,
      type: 'div',
      options: { width: 73.87, height: 0, padding: 0, children: [] },
      printElementType: { type: 'div' },
    } as unknown as RuntimeElement)
    const group = {
      id: 'group',
      type: 'div',
      options: {
        width: 75.47,
        height: 0,
        direction: 'column',
        gapX: 0,
        gapY: 0.5,
        padding: 0.8,
        children: [row('row-1'), row('row-2')],
      },
      printElementType: { type: 'div' },
    } as unknown as RuntimeElement
    store.templateData = { ...store.templateData, elements: [group] }
    store.setNestedSelection({ rootId: 'group', steps: [{ relation: 'children', id: 'row-1' }] })

    const stage = renderStage(store, { rootId: 'group', steps: [] }, [])!
    const points = Array.from(stage.querySelectorAll<HTMLElement>('.scope-child-handle'))
      .map(handle => handle.dataset.point)
    expect(points).toEqual(['n', 's'])
  })

  it('横向自由流式展示全部手柄，固定列数只保留上下手柄', () => {
    const store = new DesignerStore()
    const row = (id: string): RuntimeElement => makeElement(id, 'div', { width: 40, height: 5, padding: 0, children: [] })
    const group = makeElement('group', 'div', {
      width: 100, height: 0, direction: 'row', columns: 0, gapX: 1, gapY: 0, padding: 0,
      children: [row('row-1'), row('row-2')],
    })
    store.templateData = { ...store.templateData, elements: [group] }
    store.setNestedSelection({ rootId: 'group', steps: [{ relation: 'children', id: 'row-1' }] })
    const scope: ElementPath = { rootId: 'group', steps: [] }
    const points = () => Array.from(renderStage(store, scope, [])!.querySelectorAll<HTMLElement>('.scope-child-handle'))
      .map(handle => handle.dataset.point)
    // 横向自由流式：宽度与高度都由子项自身决定，八个方向都有效
    expect(new Set(points())).toEqual(new Set(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']))
    // 固定列数：宽度由父内容宽度分配，只剩上下手柄
    ;(group.options as unknown as Record<string, unknown>).columns = 2
    expect(points()).toEqual(['n', 's'])
  })

  it('空单元格作用域：空态标题、说明与工具条动作；点击派发同一事件', () => {
    const store = new DesignerStore()
    const table = store.addElement('table', { left: 5, top: 5 })
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    const fired: Array<{ type: string; detail: unknown }> = []
    const stage = renderStage(store, cellPath, fired)!

    const empty = stage.querySelector<HTMLElement>('[data-scope-empty]')!
    expect(empty).not.toBeNull()
    expect(empty.querySelector('.scope-empty-title')?.textContent).toBe('当前单元格暂无子元素')
    expect(empty.querySelector('.scope-empty-hint')?.textContent).toContain('可使用工具条')
    // 旧空态三按钮已删除，统一由本层工具条承担
    expect(empty.querySelector('[data-scope-quick-add]')).toBeNull()
    expect(stage.querySelector('.scope-empty-actions')).toBeNull()

    const toolbar = stage.querySelector<HTMLElement>('[data-scope-toolbar]')!
    expect(toolbar).not.toBeNull()
    const actions = Array.from(toolbar.querySelectorAll<HTMLElement>('[data-scope-action]'))
    expect(actions.map(button => button.dataset.scopeAction)).toEqual(['div', 'cell'])
    expect(actions.every(button => button.getAttribute('aria-disabled') === 'false')).toBe(true)
    expect(toolbar.querySelector('[data-scope-content-toggle]')).not.toBeNull()

    actions[0]!.click()
    expect(fired.at(-1)).toEqual({ type: 'scope-quick-add', detail: { type: 'div' } })
  })

  it('工具条固定提供「重置当前层布局」：禁用态说明原因，可重置时派发事件', () => {
    const { store, boxPath } = stageStore()
    const fired: Array<{ type: string; detail: unknown }> = []
    const disabledStage = renderStage(store, boxPath, fired)!
    const reset = disabledStage.querySelector<HTMLButtonElement>('[data-scope-toolbar] [data-scope-reset]')!
    expect(reset).not.toBeNull()
    expect(reset.disabled).toBe(true)
    expect(reset.getAttribute('aria-disabled')).toBe('true')
    expect(reset.title).toBe('当前层已是初始布局')
    reset.click()
    expect(fired).toHaveLength(0)

    const enabledStage = renderStage(store, boxPath, fired, undefined, { scopeCanReset: true })!
    const enabledReset = enabledStage.querySelector<HTMLButtonElement>('[data-scope-toolbar] [data-scope-reset]')!
    expect(enabledReset.disabled).toBe(false)
    expect(enabledReset.getAttribute('aria-disabled')).toBe('false')
    expect(enabledReset.title).toBe('重置当前层布局')
    enabledReset.click()
    expect(fired).toEqual([{ type: 'scope-reset-layout', detail: undefined }])
  })

  it('单元格已有 div：不再显示空态，工具条不再提供「添加布局容器」', () => {
    const store = new DesignerStore()
    const table = store.addElement('table', { left: 5, top: 5 })
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    store.addLayoutContainerToCell(cellPath)
    const fired: Array<{ type: string; detail: unknown }> = []
    const stage = renderStage(store, cellPath, fired)!
    expect(stage.querySelector('[data-scope-empty]')).toBeNull()
    expect(stage.querySelectorAll('[data-scope-child]')).toHaveLength(1)
    expect(store.scopeAddRejection(cellPath, 'div')).toBe('has-div')
    expect(scopeAddRejectionReason('has-div', 'tableCell').key).toBe('canvas.scopeMaxTableCellDiv')
    const toolbar = stage.querySelector<HTMLElement>('[data-scope-toolbar]')!
    expect(toolbar.querySelector('[data-scope-action="div"]')).toBeNull()
    expect(toolbar.querySelector('[data-scope-action="cell"]')).not.toBeNull()
  })

  it('div 与区块宿主：工具条动作按容器规则露出', () => {
    const store = new DesignerStore()
    const emptyBox = makeElement('emptyBox', 'div', { width: 200, height: 100, padding: 0, children: [] })
    const emptyBlock = makeElement('emptyBlock', 'cell', { width: 100, height: 50, padding: 0, children: [] })
    store.templateData = { ...store.templateData, elements: [emptyBox, emptyBlock] }
    const divStage = renderStage(store, { rootId: 'emptyBox', steps: [] }, [])!
    // 布局容器加叶子由「添加内容」自动补区块，不再直接拒绝
    expect(divStage.querySelector<HTMLElement>('[data-scope-content-type="text"]')!.getAttribute('aria-disabled')).toBe('false')
    expect(divStage.querySelector<HTMLElement>('[data-scope-action="cell"]')!.getAttribute('aria-disabled')).toBe('false')
    // 第一层布局容器可再加第二层
    expect(divStage.querySelector<HTMLElement>('[data-scope-action="div"]')).not.toBeNull()

    const cellStage = renderStage(store, { rootId: 'emptyBlock', steps: [] }, [])!
    expect(cellStage.querySelector<HTMLElement>('[data-scope-content-type="text"]')!.getAttribute('aria-disabled')).toBe('false')
    expect(cellStage.querySelector('[data-scope-action="div"]')).toBeNull()
    expect(cellStage.querySelector('[data-scope-action="cell"]')).toBeNull()
  })

  it('编辑栏显示“嵌套容器编辑区域”，状态栏显示作用域路径', () => {
    const { store, boxPath } = stageStore()
    const stage = renderStage(store, boxPath, [])!
    expect(stage.querySelector<HTMLElement>('[data-scope-region]')?.textContent).toBe('嵌套容器编辑区域')

    const container = document.createElement('div')
    render(renderStatusBar({
      store,
      scopePath: boxPath,
      state: {},
      host: {},
      fire: () => undefined,
    } as never), container)
    expect(container.querySelector<HTMLElement>('[data-status-scope]')?.textContent).toContain('嵌套容器编辑区域')
  })
})
