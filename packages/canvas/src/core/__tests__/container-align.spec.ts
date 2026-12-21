// 画布设计态：容器内容整体对齐后，槽位、继承盒与 store 查询与出纸同口径。
import { describe, expect, it } from 'vitest'
import type { ElementPath } from '@worm-print-platform/core'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store.js'
import { computeDesignSlotsFor, measureDesignItemSize, resolveDesignContainerAlignOffset } from '../nested-box.js'

function text(id: string, width: number, height: number): RuntimeElement {
  return {
    id, type: 'text',
    options: { left: 0, top: 0, width, height, formatter: id },
    printElementType: { type: 'text' },
  } as unknown as RuntimeElement
}

function div(id: string, options: Record<string, unknown>, children: RuntimeElement[] = []): RuntimeElement {
  return {
    id, type: 'div',
    options: { left: 0, top: 0, width: 0, height: 0, padding: 0, children, ...options },
    printElementType: { type: 'div' },
  } as unknown as RuntimeElement
}

function cell(id: string, options: Record<string, unknown>, children: RuntimeElement[] = []): RuntimeElement {
  return {
    id, type: 'cell',
    options: { left: 0, top: 0, width: 80, height: 30, padding: 0, children, ...options },
    printElementType: { type: 'cell' },
  } as unknown as RuntimeElement
}

describe('computeDesignSlotsFor 对齐偏移', () => {
  it('div 流式：居中 / 垂直居中按包围盒平移', () => {
    const container = div('d1', {
      width: 100, height: 40, direction: 'row', gapX: 2, wrap: true,
      verticalAlign: 'middle', textAlign: 'center',
    }, [text('a', 40, 8), text('b', 40, 8)])
    const slots = computeDesignSlotsFor(container, container.options.children as RuntimeElement[])
    // 包围盒 82 × 8，内容盒 100 × 40 → x = 9，y = 16
    expect(slots[0]).toMatchObject({ left: 9, top: 16, width: 40, height: 8 })
    expect(slots[1]).toMatchObject({ left: 51, top: 16 })
  })

  it('cell flow：居中后首子项左移剩余空间的一半', () => {
    const container = cell('c1', {
      childLayout: 'flow', direction: 'row', gapX: 2, textAlign: 'center',
    }, [text('a', 20, 8), text('b', 20, 8), text('c', 20, 8)])
    const slots = computeDesignSlotsFor(container, container.options.children as RuntimeElement[])
    // 包围盒 64，内容盒 80 → x = 8
    expect(slots.map(s => s.left)).toEqual([8, 30, 52])
  })

  it('cell absolute：对齐配置不参与，保留作者坐标', () => {
    const container = cell('c1', {
      childLayout: 'absolute', textAlign: 'center', verticalAlign: 'middle',
    }, [{ ...text('a', 20, 8), options: { left: 5, top: 7, width: 20, height: 8 } }])
    const slots = computeDesignSlotsFor(container, container.options.children as RuntimeElement[])
    expect(slots[0]).toMatchObject({ left: 5, top: 7 })
    expect(resolveDesignContainerAlignOffset(container, container.options.children as RuntimeElement[]))
      .toEqual({ x: 0, y: 0 })
  })

  it('div 固定列位：不产生水平偏移，垂直偏移仍生效', () => {
    const container = div('d1', {
      width: 100, height: 40, direction: 'row', columns: 2, gapX: 2,
      verticalAlign: 'middle', textAlign: 'center',
    }, [text('a', 40, 8), text('b', 40, 8)])
    const slots = computeDesignSlotsFor(container, container.options.children as RuntimeElement[])
    expect(slots.every(s => s.left === 0 || s.left === 51)).toBe(true)
    expect(slots[0]!.top).toBe(16)
  })

  it('未配置对齐时槽位与无对齐配置一致', () => {
    const children = [text('a', 40, 8), text('b', 40, 8)]
    const plain = computeDesignSlotsFor(div('d1', { width: 100, height: 40, direction: 'row', gapX: 2 }, children), children)
    const aligned = computeDesignSlotsFor(div('d1', {
      width: 100, height: 40, direction: 'row', gapX: 2, verticalAlign: 'top', textAlign: 'left',
    }, children), children)
    expect(aligned.map(s => ({ left: s.left, top: s.top })))
      .toEqual(plain.map(s => ({ left: s.left, top: s.top })))
  })

  it('自然高度测量不受垂直偏移影响', () => {
    const container = div('d1', {
      width: 100, height: 0, direction: 'row', verticalAlign: 'middle',
    }, [text('a', 40, 8)])
    // 即使传了父内容高（槽位会下移），自然测量仍以未对齐内容高为准。
    const slots = computeDesignSlotsFor(container, container.options.children as RuntimeElement[], 100, 40)
    expect(slots[0]!.top).toBe(16)
    expect(measureDesignItemSize(container, 100).height).toBe(8)
  })
})

describe('store 继承盒与对齐查询', () => {
  function tableStore(children: RuntimeElement[]) {
    const store = new DesignerStore()
    const table = {
      id: 't1', type: 'table',
      options: {
        left: 0, top: 0, width: 100,
        tableColWidths: [100], tableDefaultPadding: 0.6,
        tableRows: [{ id: 'r0', type: 'header', height: 26.7, cells: [{ id: 'c0', padding: 0.6, children }] }],
      },
      printElementType: { type: 'table' },
    } as unknown as RuntimeElement
    store.templateData = { ...store.templateData, elements: [table] }
    return store
  }

  it('单元格首层 div 继承内容盒，子项槽位带垂直居中偏移', () => {
    const inner = text('inner', 10, 5)
    const container = div('nested-div', { verticalAlign: 'middle', children: [inner] })
    const store = tableStore([container])
    const divPath: ElementPath = {
      rootId: 't1',
      steps: [{ relation: 'cell', row: 0, column: 0 }, { relation: 'children', id: 'nested-div' }],
    }
    const textPath: ElementPath = {
      rootId: 't1',
      steps: [...divPath.steps, { relation: 'children', id: 'inner' }],
    }
    expect(store.resolveNestedDisplayBox(divPath)).toMatchObject({
      left: 0.6, top: 0.6, width: 98.8, height: 25.5,
    })
    // 内容盒高 25.5，内容高 5 → y = 10.25
    expect(store.resolveNestedDisplayBox(textPath).top).toBeCloseTo(10.25, 5)
    expect(store.containerAlignOffsetAtPath(divPath)).toEqual({ x: 0, y: 10.25 })
  })

  it('非容器路径的对齐偏移为 0', () => {
    const store = tableStore([text('a', 10, 5)])
    const cellPath: ElementPath = { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 0 }] }
    expect(store.containerAlignOffsetAtPath(cellPath)).toEqual({ x: 0, y: 0 })
  })
})
