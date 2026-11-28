import { getPaperDimensions, getZoneRects } from '@worm-print-platform/core/designer'
import type {
  ElementZone, MultiPageTemplateData, RuntimeElement, TemplateData,
} from '@worm-print-platform/core/designer'
import type { DesignerSnapshot, DesignerSnapshotRect } from './host-contract'

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonicalize((value as Record<string, unknown>)[key])
    }
    return out
  }
  return value
}

export function templateRevision(template: TemplateData | MultiPageTemplateData): string {
  const text = JSON.stringify(canonicalize(template))
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

export function isTemplateInput(value: unknown): value is TemplateData | MultiPageTemplateData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const multi = value as MultiPageTemplateData
  const pages = Array.isArray(multi.pages) ? multi.pages : [value as TemplateData]
  return pages.length > 0 && pages.every(page =>
    !!page && typeof page === 'object'
    && typeof page.paperSize === 'string'
    && !!page.margins && typeof page.margins === 'object'
    && Array.isArray(page.elements))
}

interface SnapshotInput {
  template: TemplateData | MultiPageTemplateData
  page: TemplateData
  activePageIndex: number
  elements: RuntimeElement[]
  selectedIds: ReadonlySet<string>
  scale: number
  paperElement: HTMLElement | null
}

export function createDesignerSnapshot(input: SnapshotInput): DesignerSnapshot {
  const paper = getPaperDimensions(input.page)
  const zones = getZoneRects(input.page)
  const bounds = input.paperElement?.getBoundingClientRect()
  const viewport: DesignerSnapshotRect | null = bounds
    ? { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }
    : null

  return {
    revision: templateRevision(input.template),
    template: input.template,
    activePageIndex: input.activePageIndex,
    selectedElementIds: [...input.selectedIds],
    paper: {
      width: paper.width,
      height: paper.height,
      scale: input.scale,
      viewport,
    },
    elements: input.elements.map(element => {
      const zone: ElementZone = element.zone || 'content'
      const origin = zones[zone]
      return {
        id: element.id,
        type: element.printElementType.type,
        zone,
        selected: input.selectedIds.has(element.id),
        locked: element.options.locked === true,
        rect: {
          left: origin.left + element.options.left,
          top: origin.top + element.options.top,
          width: element.options.width,
          height: element.options.height,
        },
      }
    }),
  }
}
