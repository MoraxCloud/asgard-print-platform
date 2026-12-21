// @vitest-environment happy-dom
// 表格整体缩放集成测试：挂载 <print-designer>，通过 8 向手柄派发 mousedown/mousemove/mouseup，
// 验证矩阵同步、live 定点 DOM 更新、西/北锚点、单步撤销、locked 守护与不跨区约束。
import { describe, it, expect, beforeEach } from 'vitest'
import { mmToPx } from '@worm-print-platform/core/designer'
import { PrintDesignerElement, definePrintDesigner } from '../print-designer'

function mountDesigner() {
  definePrintDesigner()
  document.body.innerHTML = ''
  const el = document.createElement('print-designer') as PrintDesignerElement
  document.body.appendChild(el)
  return el
}

function addAndSelectTable(designer: PrintDesignerElement) {
  const store = (designer as unknown as { store: any }).store
  store.addElement('table', { left: 20, top: 20 })
  const tbl = store.elements.find((e: any) => e.printElementType.type === 'table')
  store.selectElement(tbl.id)
  ;(designer as unknown as { paint: () => void }).paint()
  return { store, tbl }
}

function dragHandle(
  designer: PrintDesignerElement,
  point: string,
  dxMm: number,
  dyMm: number,
  onMidDrag?: () => void,
) {
  const handle = designer.shadowRoot!.querySelector<HTMLElement>(`.resize-handle.handle-${point}`)
  expect(handle, `未找到手柄 .resize-handle.handle-${point}`).not.toBeNull()
  const startX = 200
  const startY = 200
  handle!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: startX, clientY: startY }))
  window.dispatchEvent(new MouseEvent('mousemove', {
    buttons: 1,
    bubbles: true,
    clientX: startX + mmToPx(dxMm),
    clientY: startY + mmToPx(dyMm),
  }))
  onMidDrag?.()
  window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
}

describe('表格整体缩放集成测试（<print-designer>）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('se 手柄同时放大宽高：live 定点更新 colgroup/tr，提交后 width===列宽和 且 height===行高和；超区右界时精准钳制', () => {
    const designer = mountDesigner()
    const { store, tbl } = addAndSelectTable(designer)
    // 默认 A4 内容区宽 190mm，表格 left=20，宽 150 → 东向可用最大宽 170mm
    const origH = tbl.options.height // 32

    let liveColWidths: string[] = []
    let liveTrHeights: string[] = []
    dragHandle(designer, 'se', 30, 16, () => {
      const node = designer.shadowRoot!.querySelector<HTMLElement>(`[data-el-id="${tbl.id}"]`)!
      liveColWidths = Array.from(node.querySelectorAll<HTMLElement>('colgroup col')).map(c => c.style.width)
      liveTrHeights = Array.from(node.querySelectorAll<HTMLElement>('table tr')).map(tr => tr.style.height)
    })

    // live 阶段已同步更新 colgroup 与 tr（零跳变），且东向被精确钳制在 170mm（56.7+56.7+56.6=170）
    expect(liveColWidths).toEqual(['56.7mm', '56.7mm', '56.6mm'])
    expect(liveTrHeights).toEqual(['12mm', '12mm', '12mm', '12mm'])

    const after = store.elements.find((e: any) => e.id === tbl.id)!
    const colSum = Math.round(after.options.tableColWidths.reduce((s: number, w: number) => s + w, 0) * 10) / 10
    const rowSum = Math.round(after.options.tableRows.reduce((s: number, r: any) => s + r.height, 0) * 10) / 10
    expect(after.options.width).toBe(170)
    expect(after.options.width).toBe(colSum)
    expect(after.options.height).toBe(origH + 16)
    expect(after.options.height).toBe(rowSum)
    expect(after.options.tableColWidths).toEqual([56.7, 56.7, 56.6])
  })

  it('w / n 手柄锚点严格守恒：钳制触底时 right/bottom 边界不漂移', () => {
    const designer = mountDesigner()
    const { store, tbl } = addAndSelectTable(designer)
    const rightAnchor = tbl.options.left + tbl.options.width // 20 + 150 = 170
    const bottomAnchor = tbl.options.top + tbl.options.height // 20 + 32 = 52

    // 向右狂拉 w 手柄超过最小列宽和（触发 15mm 下限）
    dragHandle(designer, 'w', 200, 0)
    let after = store.elements.find((e: any) => e.id === tbl.id)!
    expect(after.options.width).toBe(15)
    expect(Math.round((after.options.left + after.options.width) * 10) / 10).toBe(rightAnchor)

    // 向下狂拉 n 手柄超过最小行高和（触发 12mm 下限）
    dragHandle(designer, 'n', 0, 100)
    after = store.elements.find((e: any) => e.id === tbl.id)!
    expect(after.options.height).toBe(12)
    expect(Math.round((after.options.top + after.options.height) * 10) / 10).toBe(bottomAnchor)
  })

  it('单步撤销同时原子恢复矩阵（tableColWidths/tableRows）与矩形几何', () => {
    const designer = mountDesigner()
    const { store, tbl } = addAndSelectTable(designer)
    const snapBefore = {
      left: tbl.options.left,
      top: tbl.options.top,
      width: tbl.options.width,
      height: tbl.options.height,
      cols: [...tbl.options.tableColWidths],
      rowHeights: tbl.options.tableRows.map((r: any) => r.height),
    }

    dragHandle(designer, 'se', -30, 8)
    expect(store.elements.find((e: any) => e.id === tbl.id)!.options.width).toBe(120)

    store.undo()
    const restored = store.elements.find((e: any) => e.id === tbl.id)!
    expect(restored.options.left).toBe(snapBefore.left)
    expect(restored.options.top).toBe(snapBefore.top)
    expect(restored.options.width).toBe(snapBefore.width)
    expect(restored.options.height).toBe(snapBefore.height)
    expect(restored.options.tableColWidths).toEqual(snapBefore.cols)
    expect(restored.options.tableRows.map((r: any) => r.height)).toEqual(snapBefore.rowHeights)
  })

  it('locked 表格拒绝启动整体缩放；n 手柄向上拖出内容区时钳在当前区且不改写 zone', () => {
    const designer = mountDesigner()
    const { store, tbl } = addAndSelectTable(designer)
    // 设置页眉高度 20mm，向上猛拉 n 手柄也不得跨入页眉区
    store.updateTemplateData({ header: { height: 20, elements: [] } })
    dragHandle(designer, 'n', 0, -80)
    const afterNorth = store.elements.find((e: any) => e.id === tbl.id)!
    expect(afterNorth.zone || 'content').toBe('content')
    expect(afterNorth.options.top).toBeGreaterThanOrEqual(0)

    // locked 守护
    const lockedWidth = afterNorth.options.width
    store.updateElement(tbl.id, { locked: true })
    ;(designer as unknown as { paint: () => void }).paint()
    const handle = designer.shadowRoot!.querySelector<HTMLElement>('.resize-handle.handle-se')
    if (handle) {
      handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 100, clientY: 100 }))
      window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, bubbles: true, clientX: 200, clientY: 200 }))
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    }
    expect(store.elements.find((e: any) => e.id === tbl.id)!.options.width).toBe(lockedWidth)
  })
})
