import { describe, expect, it, vi } from 'vitest'
import type { TemplateData } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../core/store'
import { PrintDesignerElement, definePrintDesigner } from '../print-designer'

definePrintDesigner()

interface DesignerBridge {
  getDesignerSnapshot(): {
    revision: string
    template: TemplateData
    activePageIndex: number
    selectedElementIds: string[]
    paper: { width: number; height: number; scale: number }
    elements: Array<{
      id: string
      type: string
      zone: string
      selected: boolean
      locked: boolean
      rect: { left: number; top: number; width: number; height: number }
    }>
  }
  subscribeDesignerState(listener: (snapshot: unknown) => void): () => void
  applyTemplate(
    input: unknown,
    options?: { baseRevision?: string },
  ): { ok: true; revision: string } | { ok: false; reason: 'conflict' | 'invalid'; message: string }
}

function templateWithText(title: string): TemplateData {
  return {
    paperSize: 'A4',
    orientation: 'portrait',
    unit: 'mm',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 10, elements: [] },
    footer: { height: 10, elements: [] },
    elements: [{
      id: 'title',
      type: 'text',
      options: { left: 5, top: 6, width: 40, height: 10, title },
      printElementType: { type: 'text' },
    }],
    watermark: {},
  }
}

function create(): { el: PrintDesignerElement; bridge: DesignerBridge; store: DesignerStore } {
  const el = document.createElement('print-designer') as PrintDesignerElement
  document.body.appendChild(el)
  return {
    el,
    bridge: el as unknown as DesignerBridge,
    store: (el as unknown as { store: DesignerStore }).store,
  }
}

function nextFrame(): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => resolve()))
}

describe('设计器 AI 桥接', () => {
  it('快照返回模板、选中元素和纸面毫米几何', () => {
    const { el, bridge, store } = create()
    try {
      el.loadTemplate(templateWithText('原始标题'))
      store.selectOne('title')
      const snapshot = bridge.getDesignerSnapshot()

      expect(snapshot.revision).toMatch(/^[a-f0-9]{8}$/)
      expect(snapshot.activePageIndex).toBe(0)
      expect(snapshot.selectedElementIds).toEqual(['title'])
      expect(snapshot.paper).toMatchObject({ width: 210, height: 297, scale: 1 })
      expect(snapshot.elements).toEqual([{
        id: 'title',
        type: 'text',
        zone: 'content',
        selected: true,
        locked: false,
        rect: { left: 15, top: 26, width: 40, height: 10 },
      }])
      expect(snapshot.template.elements?.[0]?.options.title).toBe('原始标题')

      store.select(new Set())
      expect(bridge.getDesignerSnapshot().revision).toBe(snapshot.revision)
    } finally {
      el.remove()
    }
  })

  it('状态订阅立即推送快照，并在模板变化后推送新快照', async () => {
    const { el, bridge, store } = create()
    try {
      el.loadTemplate(templateWithText('原始标题'))
      const listener = vi.fn()
      const unsubscribe = bridge.subscribeDesignerState(listener)
      expect(listener).toHaveBeenCalledTimes(1)

      store.updateElement('title', { title: '新标题' })
      await nextFrame()

      expect(listener).toHaveBeenCalledTimes(2)
      expect(listener.mock.calls[1]?.[0].template.elements[0].options.title).toBe('新标题')

      unsubscribe()
      store.updateElement('title', { title: '第三个标题' })
      await nextFrame()
      expect(listener).toHaveBeenCalledTimes(2)
    } finally {
      el.remove()
    }
  })

  it('带 revision 的整份写回只记一条历史，可一次撤销', () => {
    const { el, bridge, store } = create()
    try {
      el.loadTemplate(templateWithText('写回前'))
      const snapshot = bridge.getDesignerSnapshot()
      const result = bridge.applyTemplate(templateWithText('写回后'), { baseRevision: snapshot.revision })

      expect(result.ok).toBe(true)
      expect(JSON.parse(el.getTemplateJson()).elements[0].options.title).toBe('写回后')

      store.undo()
      expect(JSON.parse(el.getTemplateJson()).elements[0].options.title).toBe('写回前')
    } finally {
      el.remove()
    }
  })

  it('revision 过期时拒绝写回且不改变当前模板', () => {
    const { el, bridge } = create()
    try {
      el.loadTemplate(templateWithText('基准模板'))
      const snapshot = bridge.getDesignerSnapshot()
      el.loadTemplate(templateWithText('用户已修改'))
      const before = el.getTemplateJson()

      const result = bridge.applyTemplate(templateWithText('AI 修改'), { baseRevision: snapshot.revision })

      expect(result).toMatchObject({ ok: false, reason: 'conflict' })
      expect(el.getTemplateJson()).toBe(before)
    } finally {
      el.remove()
    }
  })

  it('非法模板输入返回 invalid 且不改变当前模板', () => {
    const { el, bridge } = create()
    try {
      el.loadTemplate(templateWithText('原始标题'))
      const before = el.getTemplateJson()
      const result = bridge.applyTemplate('{invalid json')

      expect(result).toMatchObject({ ok: false, reason: 'invalid' })
      expect(el.getTemplateJson()).toBe(before)
    } finally {
      el.remove()
    }
  })
})
