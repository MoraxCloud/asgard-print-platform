import { getRotatedAabb, resolveElementRotation } from './rotation.js'
import type { DynamicLayoutMeta, MeasuredElement, TemplateData } from './types.js'

type LayoutBox = DynamicLayoutMeta['originals'][string]

interface LayoutDelta {
  id: string
  x0: number
  x1: number
  bottom: number
  delta: number
}

function settlement(box: LayoutBox, height: number) {
  const rotate = resolveElementRotation(box.type ?? 'text', {
    rotate: box.rotate,
    printerDpi: box.printerDpi,
  })
  const aabb = getRotatedAabb({
    left: box.left + (box.marginLeft ?? 0),
    top: box.top + (box.marginTop ?? 0),
    width: box.width,
    height,
  }, height, rotate ?? 0)
  return {
    x0: aabb.left,
    x1: aabb.left + aabb.width,
    outerTop: aabb.top - (box.marginTop ?? 0),
    outerBottom: aabb.top + aabb.height + (box.marginBottom ?? 0),
    outerHeight: Math.max(0, (box.marginTop ?? 0) + aabb.height + (box.marginBottom ?? 0)),
  }
}

export function compactDynamicLayout(
  template: TemplateData,
  measured: ReadonlyMap<string, MeasuredElement>,
): void {
  const meta = template._dynamicLayout
  if (!meta) return
  const hidden = new Set(meta.hiddenIds)
  const events: LayoutDelta[] = []
  for (const [id, box] of Object.entries(meta.originals)) {
    if (box.fixed || box.repeat) continue
    const original = settlement(box, box.height)
    const measuredHeight = hidden.has(id) ? 0 : (measured.get(id)?.measuredHeight ?? box.height)
    const current = settlement(box, measuredHeight)
    const delta = (hidden.has(id) ? 0 : current.outerHeight) - original.outerHeight
    if (Math.abs(delta) < 1e-9) continue
    events.push({
      id,
      x0: original.x0,
      x1: original.x1,
      bottom: original.outerBottom,
      delta,
    })
  }
  if (events.length === 0) return
  for (const element of template.elements) {
    const box = meta.originals[element.id]
    if (!box || box.fixed || box.repeat) continue
    const current = settlement(box, measured.get(element.id)?.measuredHeight ?? box.height)
    let delta = 0
    for (const event of events) {
      if (event.id === element.id || event.bottom > current.outerTop + 1e-9) continue
      if (event.x0 < current.x1 && event.x1 > current.x0) delta += event.delta
    }
    if (Math.abs(delta) >= 1e-9) element.options.top = (element.options.top ?? box.top) + delta
  }
}
