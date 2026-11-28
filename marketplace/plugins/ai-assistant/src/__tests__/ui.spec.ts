// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesignerSnapshot, PrintDesignerElement } from '@worm-print-platform/canvas'
import type { TemplateData } from '@worm-print-platform/core/designer'
import { mountAIAssistant } from '../ui'
import type { AIAssistantHandle } from '../types'

function template(): TemplateData {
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
      options: { left: 5, top: 6, width: 40, height: 10, title: '原始标题' },
      printElementType: { type: 'text' },
    }],
    watermark: {},
  }
}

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
    template: template(),
  }
}

function sse(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`
}

type ApplyResult = { ok: true; revision: string } | { ok: false; message: string }
type ApplyTemplate = (input: unknown, options?: { baseRevision?: string }) => ApplyResult

function setup(options: {
  onTemplateApplied?: (template: DesignerSnapshot['template']) => void
  applyTemplate?: ApplyTemplate
  responseEvents?: string[]
} = {}) {
  const designer = document.createElement('div')
  document.body.appendChild(designer)
  let current = snapshot()
  let stateListener: ((value: DesignerSnapshot) => void) | null = null
  const applyTemplate = vi.fn((input: unknown, applyOptions?: { baseRevision?: string }): ApplyResult =>
    options.applyTemplate ? options.applyTemplate(input, applyOptions) : { ok: true, revision: '87654321' })
  const bridge = {
    getDesignerSnapshot: () => current,
    subscribeDesignerState: (listener: (value: DesignerSnapshot) => void) => {
      stateListener = listener
      return () => { stateListener = null }
    },
    applyTemplate,
  }
  Object.assign(designer, bridge)
  const responseEvents = options.responseEvents ?? [
    sse({ choices: [{ delta: { content: '已生成方案' } }] }),
    sse({ choices: [{ delta: { tool_calls: [{
      index: 0,
      id: 'call_1',
      type: 'function',
      function: {
        name: 'propose_template_changes',
        arguments: JSON.stringify({
          summary: '将标题改成新标题',
          operations: [{ type: 'updateElement', id: 'title', changes: { title: '新标题' } }],
        }),
      },
    }] } }] }),
    'data: [DONE]\n\n',
  ]
  const fetchMock = vi.fn(async () => new Response(responseEvents.join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } }))

  const handle = mountAIAssistant({
    designer: designer as unknown as PrintDesignerElement,
    baseUrl: '/v1',
    model: 'demo-model',
    container: document.body,
    fetch: fetchMock,
    onTemplateApplied: options.onTemplateApplied,
  })
  return {
    designer,
    handle,
    applyTemplate,
    fetchMock,
    emitState: () => stateListener?.(current),
    setState: (next: DesignerSnapshot) => {
      current = next
      stateListener?.(next)
    },
  }
}

let handle: AIAssistantHandle | undefined

beforeEach(() => {
  document.body.replaceChildren()
  document.head.querySelectorAll('style[data-worm-ai-assistant]').forEach(style => style.remove())
})

describe('AI 助手浮层', () => {
  it('在画布上创建元素批注并保存文本', () => {
    const { designer, handle: mounted } = setup()
    handle = mounted
    expect(document.querySelector('.wpa-ai-panel')).not.toBeNull()

    document.querySelector<HTMLButtonElement>('.wpa-ai-annotate')!.click()
    designer.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 30, clientY: 50 }))

    const editor = document.querySelector<HTMLTextAreaElement>('.wpa-ai-annotation-input')!
    expect(editor).not.toBeNull()
    editor.value = '标题改成蓝色并居中'
    document.querySelector<HTMLButtonElement>('.wpa-ai-save-annotation')!.click()

    expect(document.querySelector('.wpa-ai-annotation-item')?.textContent).toContain('标题改成蓝色并居中')
    expect(document.querySelector('.wpa-ai-pin')).not.toBeNull()
  })

  it('画布状态重绘不清空正在编辑的批注草稿', () => {
    const { designer, handle: mounted, emitState } = setup()
    handle = mounted
    document.querySelector<HTMLButtonElement>('.wpa-ai-annotate')!.click()
    designer.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 30, clientY: 50 }))

    const input = document.querySelector<HTMLTextAreaElement>('.wpa-ai-annotation-input')!
    input.value = '这段草稿不能丢'
    emitState()
    expect(input.value).toBe('这段草稿不能丢')

    document.querySelector<HTMLButtonElement>('.wpa-ai-save-annotation')!.click()
    expect(document.querySelector('.wpa-ai-annotation-item')?.textContent).toContain('这段草稿不能丢')
  })

  it('流式方案生成后自动按 baseRevision 写回画布', async () => {
    const onTemplateApplied = vi.fn()
    const { handle: mounted, applyTemplate, fetchMock } = setup({ onTemplateApplied })
    handle = mounted
    const composer = document.querySelector<HTMLTextAreaElement>('.wpa-ai-composer')!
    composer.value = '把标题改成新标题'
    document.querySelector<HTMLButtonElement>('.wpa-ai-send')!.click()

    await vi.waitFor(() => expect(applyTemplate).toHaveBeenCalledTimes(1))
    const applied = applyTemplate.mock.calls[0]?.[0] as TemplateData
    expect(applied.elements?.[0]?.options.title).toBe('新标题')
    expect(applyTemplate.mock.calls[0]?.[1]).toEqual({ baseRevision: '12345678' })
    expect(onTemplateApplied).toHaveBeenCalledTimes(1)
    expect(onTemplateApplied.mock.calls[0]?.[0].elements[0].options.title).toBe('新标题')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.wpa-ai-confirm')).toBeNull()
    expect(document.querySelector('.wpa-ai-proposal')).toBeNull()
  })

  it('写回被拒绝时展示错误且不通知宿主', async () => {
    const onTemplateApplied = vi.fn()
    const { handle: mounted } = setup({
      onTemplateApplied,
      applyTemplate: () => ({ ok: false, message: '写入被拒绝' }),
    })
    handle = mounted
    document.querySelector<HTMLTextAreaElement>('.wpa-ai-composer')!.value = '把标题改成新标题'
    document.querySelector<HTMLButtonElement>('.wpa-ai-send')!.click()

    await vi.waitFor(() => expect(document.querySelector('.wpa-ai-error-text')?.textContent).toContain('写入被拒绝'))
    expect(onTemplateApplied).not.toHaveBeenCalled()
  })

  it('模型只回复文本时不写回画布', async () => {
    const { handle: mounted, applyTemplate } = setup({
      responseEvents: [
        sse({ choices: [{ delta: { content: '仅文本回复' } }] }),
        'data: [DONE]\n\n',
      ],
    })
    handle = mounted
    document.querySelector<HTMLTextAreaElement>('.wpa-ai-composer')!.value = '聊聊模板'
    document.querySelector<HTMLButtonElement>('.wpa-ai-send')!.click()

    await vi.waitFor(() => expect(document.querySelector('.wpa-ai-message.assistant')?.textContent).toContain('仅文本回复'))
    expect(applyTemplate).not.toHaveBeenCalled()
  })

  it('工具参数非法时展示错误且不写回画布', async () => {
    const { handle: mounted, applyTemplate } = setup({
      responseEvents: [
        sse({ choices: [{ delta: { tool_calls: [{
          index: 0,
          id: 'call_bad',
          type: 'function',
          function: { name: 'propose_template_changes', arguments: JSON.stringify({ bad: true }) },
        }] } }] }),
        'data: [DONE]\n\n',
      ],
    })
    handle = mounted
    document.querySelector<HTMLTextAreaElement>('.wpa-ai-composer')!.value = '把标题改成新标题'
    document.querySelector<HTMLButtonElement>('.wpa-ai-send')!.click()

    await vi.waitFor(() => expect(document.querySelector('.wpa-ai-error-text')?.textContent).toBeTruthy())
    expect(applyTemplate).not.toHaveBeenCalled()
  })

  it('请求期间画布变化时作废旧方案', async () => {
    const { handle: mounted, setState, applyTemplate } = setup()
    handle = mounted
    document.querySelector<HTMLTextAreaElement>('.wpa-ai-composer')!.value = '修改标题'
    document.querySelector<HTMLButtonElement>('.wpa-ai-send')!.click()

    setState({ ...snapshot(), revision: 'changed-rev', template: template() })

    await vi.waitFor(() => expect(document.querySelector('.wpa-ai-error-text')?.textContent).toContain('画布已变化'))
    expect(applyTemplate).not.toHaveBeenCalled()
    expect(document.querySelector('.wpa-ai-proposal')).toBeNull()
  })

  it('canvas 缺少桥接 API 时给出明确错误', () => {
    const designer = document.createElement('div')
    Object.assign(designer, { getDesignerSnapshot: () => snapshot() })
    try {
      expect(() => mountAIAssistant({
        designer: designer as unknown as PrintDesignerElement,
        baseUrl: '/v1',
        model: 'demo-model',
      })).toThrow(/桥接|版本/)
    } finally {
      document.querySelector('.wpa-ai-root')?.remove()
    }
  })

  it('关闭后经 handle 重新打开，且没有悬浮入口，dispose 幂等清理全部浮层', () => {
    const { handle: mounted } = setup()
    handle = mounted
    mounted.close()
    expect(document.querySelector('.wpa-ai-panel')?.classList.contains('is-hidden')).toBe(true)
    mounted.open()
    expect(document.querySelector('.wpa-ai-panel')?.classList.contains('is-hidden')).toBe(false)
    expect(document.querySelector('.wpa-ai-launcher')).toBeNull()

    mounted.dispose()
    mounted.dispose()
    expect(document.querySelector('.wpa-ai-root')).toBeNull()
    expect(document.querySelector('.wpa-ai-pins')).toBeNull()
    expect(document.body.classList.contains('wpa-ai-annotating')).toBe(false)
  })
})
