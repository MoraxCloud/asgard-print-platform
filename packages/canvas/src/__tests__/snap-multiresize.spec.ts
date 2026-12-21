// @vitest-environment happy-dom
// Issue #IL1E8Z：拖拽辅助线清理、方向缩放吸附、多选联合拖拽吸附、多选画布缩放、键盘批量调尺寸、多选属性台批量改位置/尺寸
import { describe, it, expect, beforeEach } from 'vitest'
import { mmToPx } from '@worm-print-platform/core/designer'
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

async function mountDesigner(options: { left: number; top: number; width: number; height: number }[]) {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  const store = (el as unknown as { store: DesignerStore }).store
  for (const o of options) {
    store.addElement('text', o)
  }
  await frame()
  return { host, el, root: el.shadowRoot!, store }
}

beforeEach(() => stubStorage())

describe('动态对齐辅助线与缩放方向吸附（#IL1E8Z）', () => {
  it('拖拽离开吸附区时立即清除旧辅助线（修复残留 Bug）', async () => {
    const { root, store } = await mountDesigner([
      { left: 10, top: 10, width: 30, height: 10 },
      { left: 60, top: 80, width: 30, height: 10 },
    ])
    store.snapToGrid = true
    const id = store.elements[0]!.id
    const node = root.querySelector<HTMLElement>(`.print-element[data-el-id="${id}"]`)!
    const pxPerMm = mmToPx(1)

    node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 100, clientY: 100 }))
    // 移到 60.4mm：进入吸附区，应出现辅助线
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 100 + 50.4 * pxPerMm, clientY: 100 }))
    expect(root.querySelectorAll('.adsorb-guide').length).toBeGreaterThan(0)

    // 继续移到 110mm（远离所有元素）：mouseup 前旧辅助线必须立刻消失
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 100 + 100 * pxPerMm, clientY: 100 }))
    expect(root.querySelectorAll('.adsorb-guide').length).toBe(0)

    window.dispatchEvent(new MouseEvent('mouseup', {}))
    await frame()
  })

  it('拖拽右侧缩放手柄（e）时按方向吸附相邻元素右缘并绘制纸面坐标对齐辅助线', async () => {
    const { root, store } = await mountDesigner([
      { left: 10, top: 10, width: 40, height: 10 },
      { left: 20, top: 60, width: 60, height: 10 }, // right = 80
    ])
    // 默认即开启吸附，无需手动置 true
    expect(store.snapToGrid).toBe(true)
    const id = store.elements[0]!.id
    store.select(new Set([id]))
    await frame()

    const handle = root.querySelector<HTMLElement>(`.print-element[data-el-id="${id}"] .resize-handle.handle-e`)!
    expect(handle).toBeTruthy()
    const pxPerMm = mmToPx(1)

    handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 200, clientY: 100 }))
    // 原始 right=50，向右拉 29.5mm → right=79.5，距 80 为 0.5mm ≤ 1mm，应吸附到 right=80（width=70）
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 200 + 29.5 * pxPerMm, clientY: 100 }))
    const vGuides = Array.from(root.querySelectorAll<HTMLElement>('.adsorb-guide.guide-vertical'))
    expect(vGuides.length).toBeGreaterThan(0)
    // 纸面坐标 = zone.left(margins.left) + 80mm
    const expectedPaperLeft = store.templateData.margins.left + 80
    expect(vGuides.some(g => g.style.left === `${expectedPaperLeft}mm`)).toBe(true)
    expect(root.querySelectorAll('.adsorb-guide.guide-horizontal').length).toBe(0)

    window.dispatchEvent(new MouseEvent('mouseup', {}))
    await frame()
    expect(store.elements[0]!.options.left).toBeCloseTo(10, 2)
    expect(store.elements[0]!.options.width).toBeCloseTo(70, 2)
    expect(root.querySelectorAll('.adsorb-guide').length).toBe(0)
  })
})

describe('多选位置调节与等比缩放（参照 FastReport）', () => {
  it('多选拖拽保持选中集不丢失，并按联合包围盒吸附到其他元素', async () => {
    const { root, store } = await mountDesigner([
      { left: 10, top: 10, width: 20, height: 10 }, // A: [10..30]
      { left: 40, top: 30, width: 20, height: 10 }, // B: [40..60] → 联合包围盒 [10..60], w=50
      { left: 100, top: 80, width: 30, height: 10 }, // C: [100..130]
    ])
    store.snapToGrid = true
    const [a, b] = [store.elements[0]!.id, store.elements[1]!.id]
    store.select(new Set([a, b]))
    await frame()

    const nodeA = root.querySelector<HTMLElement>(`.print-element[data-el-id="${a}"]`)!
    const pxPerMm = mmToPx(1)
    nodeA.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 100, clientY: 100 }))
    // 联合右缘原为 60，向右拖 39.5mm → 联合右缘 99.5 距 C.left=100 为 0.5mm，应吸附到 100（整体 +40mm）
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 100 + 39.5 * pxPerMm, clientY: 100 }))
    window.dispatchEvent(new MouseEvent('mouseup', {}))
    await frame()

    expect(store.selectedIds.size).toBe(2)
    expect(store.elements[0]!.options.left).toBeCloseTo(50, 2)
    expect(store.elements[1]!.options.left).toBeCloseTo(80, 2)
  })

  it('多选时渲染统一包围盒与 8 方位缩放手柄，拖动 se 手柄等比缩放并合并为单条撤销记录', async () => {
    const { root, store } = await mountDesigner([
      { left: 10, top: 20, width: 40, height: 20 },
      { left: 60, top: 40, width: 50, height: 30 }, // 联合包围盒: left=10, top=20, w=100, h=50
    ])
    const [a, b] = [store.elements[0]!.id, store.elements[1]!.id]
    store.select(new Set([a, b]))
    await frame()

    const box = root.querySelector<HTMLElement>('.multi-select-box')
    expect(box).toBeTruthy()
    expect(box!.querySelectorAll('.resize-handle').length).toBe(8)
    // 多选态由统一包围盒承载手柄，单个元素自身不再重复渲染重叠手柄
    expect(root.querySelectorAll('.print-element .resize-handle').length).toBe(0)

    const handleSE = box!.querySelector<HTMLElement>('.resize-handle.handle-se')!
    const pxPerMm = mmToPx(1)
    handleSE.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 300, clientY: 200 }))
    // 联合宽 100→150 (1.5x)，高 50→75 (1.5x)
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 300 + 50 * pxPerMm, clientY: 200 + 25 * pxPerMm }))
    window.dispatchEvent(new MouseEvent('mouseup', {}))
    await frame()

    expect(store.elements[0]!.options.width).toBeCloseTo(60, 2)
    expect(store.elements[0]!.options.height).toBeCloseTo(30, 2)
    expect(store.elements[1]!.options.left).toBeCloseTo(85, 2)
    expect(store.elements[1]!.options.width).toBeCloseTo(75, 2)
    expect(store.elements[1]!.options.height).toBeCloseTo(45, 2)

    // 单次 undo 还原全部选中元素
    store.undo()
    expect(store.elements[0]!.options.width).toBeCloseTo(40, 2)
    expect(store.elements[1]!.options.width).toBeCloseTo(50, 2)
  })

  it('键盘 Alt+方向键批量调节尺寸，且保留 Shift+方向键 10mm 移动', async () => {
    const { el, store } = await mountDesigner([
      { left: 10, top: 10, width: 20, height: 10 },
      { left: 40, top: 10, width: 30, height: 10 },
    ])
    store.select(new Set(store.elements.map(e => e.id)))
    el.dispatchEvent(new Event('focusin'))
    await frame()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }))
    expect(store.elements[0]!.options.width).toBeCloseTo(21, 2)
    expect(store.elements[1]!.options.width).toBeCloseTo(31, 2)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }))
    expect(store.elements[0]!.options.left).toBeCloseTo(20, 2)
    expect(store.elements[1]!.options.left).toBeCloseTo(50, 2)

    // 仅调整高度（dw=0）时不强制修改原有小于 3.5mm 的宽度
    store.elements[0]!.options.width = 2
    store.resizeSelected(0, 2)
    expect(store.elements[0]!.options.width).toBe(2)
    expect(store.elements[0]!.options.height).toBeCloseTo(12, 2)
  })

  it('多选属性台显示公共值与多值占位，修改宽高批量写入全部选中元素（单条撤销）', async () => {
    const { root, store } = await mountDesigner([
      { left: 10, top: 20, width: 30, height: 12 },
      { left: 50, top: 20, width: 40, height: 12 },
    ])
    store.select(new Set(store.elements.map(e => e.id)))
    await frame()

    const panel = root.querySelector<HTMLElement>('.multi-select-panel')
    expect(panel).toBeTruthy()
    const inputs = Array.from(panel!.querySelectorAll<HTMLInputElement>('.position-grid input'))
    expect(inputs.length).toBe(4)
    // X: 10 vs 50 → 多值（空值 + placeholder）；Y: 20 vs 20 → 20；W: 30 vs 40 → 多值；H: 12 vs 12 → 12
    expect(inputs[0]!.value).toBe('')
    expect(inputs[0]!.placeholder.length).toBeGreaterThan(0)
    expect(inputs[1]!.value).toBe('20')
    expect(inputs[2]!.value).toBe('')
    expect(inputs[3]!.value).toBe('12')

    // 批量修改宽度为 45
    inputs[2]!.value = '45'
    inputs[2]!.dispatchEvent(new Event('change', { bubbles: true }))
    await frame()

    expect(store.elements[0]!.options.width).toBe(45)
    expect(store.elements[1]!.options.width).toBe(45)

    store.undo()
    expect(store.elements[0]!.options.width).toBe(30)
    expect(store.elements[1]!.options.width).toBe(40)
  })

  it('多选状态下单击未拖动某个已选元素，松手后收窄为仅选中该元素', async () => {
    const { root, store } = await mountDesigner([
      { left: 10, top: 10, width: 20, height: 10 },
      { left: 50, top: 10, width: 20, height: 10 },
    ])
    const [a, b] = [store.elements[0]!.id, store.elements[1]!.id]
    store.select(new Set([a, b]))
    await frame()

    const nodeA = root.querySelector<HTMLElement>(`.print-element[data-el-id="${a}"]`)!
    nodeA.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 100, clientY: 100 }))
    window.dispatchEvent(new MouseEvent('mouseup', {}))
    await frame()

    expect(Array.from(store.selectedIds)).toEqual([a])
  })

  it('updateElements 统一执行 3.5mm 最小尺寸钳制', async () => {
    const { store } = await mountDesigner([
      { left: 10, top: 10, width: 20, height: 10 },
      { left: 40, top: 10, width: 30, height: 15 },
    ])
    store.updateElements(store.elements.map(e => e.id), { width: 1, height: 2 })
    expect(store.elements[0]!.options.width).toBe(3.5)
    expect(store.elements[0]!.options.height).toBe(3.5)
    expect(store.elements[1]!.options.width).toBe(3.5)
    expect(store.elements[1]!.options.height).toBe(3.5)
  })

  it('多选包含表格时拖拽联合包围盒手柄：表格列宽与行高按比例同步，width === 列宽和', async () => {
    const { root, store } = await mountDesigner([
      { left: 10, top: 10, width: 30, height: 10 },
    ])
    store.addElement('table', { left: 10, top: 30 })
    const txt = store.elements[0]!
    const tbl = store.elements.find(e => e.printElementType.type === 'table')!
    store.select(new Set([txt.id, tbl.id]))
    await frame()

    // 联合包围盒宽 150mm（表格 150），向右拖 15mm → 缩放比 1.1 → 表格宽 165mm（3 列各 55mm）
    const handle = root.querySelector<HTMLElement>('.multi-select-box .resize-handle.handle-e')!
    expect(handle).not.toBeNull()
    handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 100, clientY: 100 }))
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 100 + mmToPx(15), clientY: 100 }))
    const liveCols = Array.from(root.querySelectorAll<HTMLElement>(`[data-el-id="${tbl.id}"] colgroup col`)).map(c => c.style.width)
    window.dispatchEvent(new MouseEvent('mouseup', {}))
    await frame()

    expect(liveCols).toEqual(['55mm', '55mm', '55mm'])
    const colSum = Math.round(tbl.options.tableColWidths!.reduce((s, w) => s + w, 0) * 10) / 10
    expect(tbl.options.width).toBe(165)
    expect(tbl.options.width).toBe(colSum)
    expect(tbl.options.tableColWidths).toEqual([55, 55, 55])
  })

  it('updateElements 与 resizeSelected 调节表格尺寸时同步按比例缩放矩阵并支持单步撤销', async () => {
    const { store } = await mountDesigner([
      { left: 10, top: 10, width: 30, height: 10 },
    ])
    store.addElement('table', { left: 10, top: 30 })
    const tbl = store.elements.find(e => e.printElementType.type === 'table')!
    store.select(new Set(store.elements.map(e => e.id)))

    // 属性台批量赋值宽 120mm、高 40mm
    store.updateElements(store.elements.map(e => e.id), { width: 120, height: 40 })
    expect(tbl.options.width).toBe(120)
    expect(tbl.options.tableColWidths).toEqual([40, 40, 40])
    expect(tbl.options.height).toBe(40)
    expect(tbl.options.tableRows!.map(r => r.height)).toEqual([10, 10, 10, 10])

    // 键盘 Alt+方向键增量 +30mm 宽
    store.resizeSelected(30, 0)
    expect(tbl.options.width).toBe(150)
    expect(tbl.options.tableColWidths).toEqual([50, 50, 50])

    // 撤销一步恢复到 120mm
    store.undo()
    const restored = store.elements.find(e => e.id === tbl.id)!
    expect(restored.options.width).toBe(120)
    expect(restored.options.tableColWidths).toEqual([40, 40, 40])
  })
})
