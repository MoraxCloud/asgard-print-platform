import type { DesignerSnapshot } from '@worm-print-platform/canvas'
import type { CanvasAnnotation } from './types'

export function hitTestElement(snapshot: DesignerSnapshot, x: number, y: number) {
  for (let index = snapshot.elements.length - 1; index >= 0; index -= 1) {
    const element = snapshot.elements[index]!
    const { rect } = element
    if (x >= rect.left && x <= rect.left + rect.width && y >= rect.top && y <= rect.top + rect.height) {
      return element
    }
  }
  return null
}

export function clientToPaper(snapshot: DesignerSnapshot, clientX: number, clientY: number) {
  const viewport = snapshot.paper.viewport
  if (!viewport || viewport.width <= 0 || viewport.height <= 0) return null
  return {
    x: (clientX - viewport.left) / viewport.width * snapshot.paper.width,
    y: (clientY - viewport.top) / viewport.height * snapshot.paper.height,
  }
}

export function createAnnotation(
  snapshot: DesignerSnapshot,
  clientX: number,
  clientY: number,
  id: string,
  createdAt = 0,
): CanvasAnnotation | null {
  const point = clientToPaper(snapshot, clientX, clientY)
  if (!point || point.x < 0 || point.y < 0 || point.x > snapshot.paper.width || point.y > snapshot.paper.height) return null
  const element = hitTestElement(snapshot, point.x, point.y)
  return {
    id,
    pageIndex: snapshot.activePageIndex,
    anchor: element
      ? { kind: 'element', elementId: element.id, offsetX: point.x - element.rect.left, offsetY: point.y - element.rect.top }
      : { kind: 'point', x: point.x, y: point.y },
    text: '',
    resolved: false,
    createdAt,
  }
}

export function annotationPaperPoint(annotation: CanvasAnnotation, snapshot: DesignerSnapshot) {
  if (annotation.pageIndex !== snapshot.activePageIndex) return null
  const anchor = annotation.anchor
  if (anchor.kind === 'point') return { x: anchor.x, y: anchor.y }
  const element = snapshot.elements.find(item => item.id === anchor.elementId)
  if (!element) return null
  return {
    x: element.rect.left + anchor.offsetX,
    y: element.rect.top + anchor.offsetY,
  }
}

export function annotationViewportPoint(annotation: CanvasAnnotation, snapshot: DesignerSnapshot) {
  const point = annotationPaperPoint(annotation, snapshot)
  const viewport = snapshot.paper.viewport
  if (!point || !viewport || viewport.width <= 0 || viewport.height <= 0) return null
  return {
    x: viewport.left + point.x / snapshot.paper.width * viewport.width,
    y: viewport.top + point.y / snapshot.paper.height * viewport.height,
  }
}
