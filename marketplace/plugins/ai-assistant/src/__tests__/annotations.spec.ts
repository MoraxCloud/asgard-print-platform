import { describe, expect, it } from 'vitest'
import type { DesignerSnapshot } from '@worm-print-platform/canvas'
import {
  annotationPaperPoint,
  annotationViewportPoint,
  createAnnotation,
  hitTestElement,
} from '../annotations'
import type { CanvasAnnotation } from '../types'

function snapshot(): DesignerSnapshot {
  return {
    revision: '12345678',
    activePageIndex: 0,
    selectedElementIds: ['title'],
    paper: {
      width: 210,
      height: 297,
      scale: 1,
      viewport: { left: 10, top: 20, width: 210, height: 297 },
    },
    elements: [{
      id: 'title',
      type: 'text',
      zone: 'content',
      selected: true,
      locked: false,
      rect: { left: 15, top: 26, width: 40, height: 10 },
    }],
    template: {} as DesignerSnapshot['template'],
  }
}

describe('画布批注几何', () => {
  it('命中元素时保存元素锚点和相对偏移', () => {
    const annotation = createAnnotation(snapshot(), 30, 50, 'ann-1')
    expect(annotation).toEqual({
      id: 'ann-1',
      pageIndex: 0,
      anchor: { kind: 'element', elementId: 'title', offsetX: 5, offsetY: 4 },
      text: '',
      resolved: false,
      createdAt: 0,
    })
  })

  it('空白区域保存纸面坐标锚点', () => {
    const annotation = createAnnotation(snapshot(), 110, 120, 'ann-2')
    expect(annotation?.anchor).toEqual({ kind: 'point', x: 100, y: 100 })
  })

  it('纸张外的点击不创建批注', () => {
    expect(createAnnotation(snapshot(), 500, 500, 'ann-3')).toBeNull()
  })

  it('元素移动后批注保持相对位置', () => {
    const current = snapshot()
    current.elements[0]!.rect = { left: 25, top: 36, width: 40, height: 10 }
    const annotation: CanvasAnnotation = {
      id: 'ann-1',
      pageIndex: 0,
      anchor: { kind: 'element', elementId: 'title', offsetX: 5, offsetY: 4 },
      text: '改成蓝色',
      resolved: false,
      createdAt: 0,
    }

    expect(annotationPaperPoint(annotation, current)).toEqual({ x: 30, y: 40 })
    expect(annotationViewportPoint(annotation, current)).toEqual({ x: 40, y: 60 })
  })

  it('元素命中按绘制顺序选择最上层', () => {
    const current = snapshot()
    current.elements.push({
      id: 'cover',
      type: 'image',
      zone: 'content',
      selected: false,
      locked: false,
      rect: { left: 15, top: 26, width: 40, height: 10 },
    })
    expect(hitTestElement(current, 20, 30)?.id).toBe('cover')
  })
})
