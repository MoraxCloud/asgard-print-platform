import { describe, expect, it } from 'vitest'
import type { DesignerSnapshot } from '@worm-print-platform/canvas'
import { buildSystemPrompt, buildTurnContext, TEMPLATE_CHANGE_TOOL } from '../prompt'
import type { AIContext, CanvasAnnotation } from '../types'

const annotation: CanvasAnnotation = {
  id: 'ann-1',
  pageIndex: 0,
  anchor: { kind: 'element', elementId: 'title', offsetX: 5, offsetY: 4 },
  text: '标题改成蓝色并居中',
  resolved: false,
  createdAt: 0,
}

const snapshot: DesignerSnapshot = {
  revision: '12345678',
  activePageIndex: 0,
  selectedElementIds: ['title'],
  paper: { width: 210, height: 297, scale: 1, viewport: null },
  elements: [{
    id: 'title', type: 'text', zone: 'content', selected: true, locked: false,
    rect: { left: 15, top: 26, width: 40, height: 10 },
  }],
  template: { elements: [{ id: 'title', type: 'text', options: { title: '原始标题' } }] } as DesignerSnapshot['template'],
}

const context: AIContext = {
  templateName: '销售单',
  fields: [{ fieldKey: 'order.no', fieldLabel: '订单号', fieldType: 'string', sortOrder: 1 }],
  data: [{ order: { no: 'SO-001' } }],
}

describe('AI 提示词与工具契约', () => {
  it('声明唯一的结构化模板修改工具', () => {
    expect(TEMPLATE_CHANGE_TOOL.function.name).toBe('propose_template_changes')
    expect(TEMPLATE_CHANGE_TOOL.function.parameters).toMatchObject({
      type: 'object',
      required: ['summary', 'operations'],
    })
  })

  it('系统提示禁止脚本和直接写画布', () => {
    const prompt = buildSystemPrompt()
    expect(prompt).toContain('propose_template_changes')
    expect(prompt).toContain('不要生成脚本')
    expect(prompt).toContain('不要直接修改画布')
  })

  it('用户上下文包含指令、批注、选中元素、模板和业务数据', () => {
    const prompt = buildTurnContext({
      instruction: '请修改标题',
      snapshot,
      annotations: [annotation],
      context,
    })
    expect(prompt).toContain('请修改标题')
    expect(prompt).toContain('标题改成蓝色并居中')
    expect(prompt).toContain('title')
    expect(prompt).toContain('SO-001')
    expect(prompt).toContain('销售单')
    expect(prompt).toContain('当前 revision：12345678')
  })

  it('已解决批注不进入模型上下文', () => {
    const prompt = buildTurnContext({
      instruction: '继续',
      snapshot,
      annotations: [{ ...annotation, resolved: true }],
      context,
    })
    expect(prompt).not.toContain('标题改成蓝色并居中')
  })
})
