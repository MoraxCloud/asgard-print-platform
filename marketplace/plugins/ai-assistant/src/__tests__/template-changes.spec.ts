import { describe, expect, it } from 'vitest'
import type { MultiPageTemplateData, TemplateData } from '@worm-print-platform/core/designer'
import {
  applyTemplateChanges,
  parseTemplateChangeProposal,
  summarizeTemplateChanges,
} from '../template-changes'
import type { TemplateChangeOperation } from '../template-changes'

function templateWithText(title = '原始标题'): TemplateData {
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

describe('模板修改方案', () => {
  it('解析并限制模型提交的操作结构', () => {
    expect(parseTemplateChangeProposal({
      summary: '修改标题',
      operations: [{ type: 'updateElement', id: 'title', changes: { title: '新标题' } }],
    })).toMatchObject({ summary: '修改标题' })

    expect(() => parseTemplateChangeProposal({ summary: '缺少操作' })).toThrow(/operations/)
    expect(() => parseTemplateChangeProposal({
      summary: '未知操作',
      operations: [{ type: 'runScript', code: 'alert(1)' }],
    })).toThrow(/不支持的操作/)
    expect(() => parseTemplateChangeProposal({
      summary: '操作过多',
      operations: Array.from({ length: 51 }, () => ({ type: 'deleteElement', id: 'title' })),
    })).toThrow(/50/)
  })

  it('更新元素选项且不修改输入模板', () => {
    const input = templateWithText()
    const result = applyTemplateChanges(input, [{
      type: 'updateElement',
      id: 'title',
      changes: { title: '新标题', fontSize: 16 },
    }]) as TemplateData

    expect(result.elements?.[0]?.options).toMatchObject({ title: '新标题', fontSize: 16 })
    expect(input.elements?.[0]?.options.title).toBe('原始标题')
  })

  it('锁定元素不能被修改、移动或删除', () => {
    const input = templateWithText()
    input.elements![0]!.options.locked = true

    expect(() => applyTemplateChanges(input, [{
      type: 'updateElement', id: 'title', changes: { title: '新标题' },
    }])).toThrow(/锁定/)
    expect(() => applyTemplateChanges(input, [{
      type: 'moveElement', id: 'title', left: 30, top: 40,
    }])).toThrow(/锁定/)
    expect(() => applyTemplateChanges(input, [{
      type: 'deleteElement', id: 'title',
    }])).toThrow(/锁定/)
  })

  it('新增元素时把纸面毫米坐标转换为区域坐标', () => {
    const result = applyTemplateChanges(templateWithText(), [{
      type: 'addElement',
      elementType: 'text',
      zone: 'content',
      left: 20,
      top: 30,
      width: 40,
      height: 10,
      options: { title: '新增文本' },
    }]) as TemplateData

    expect(result.elements).toHaveLength(2)
    expect(result.elements?.[1]).toMatchObject({
      type: 'text',
      options: { left: 10, top: 10, width: 40, height: 10, title: '新增文本' },
      printElementType: { type: 'text' },
    })
    expect(result.elements?.[1]?.id).toEqual(expect.any(String))
  })

  it('移动元素保持纸面坐标并删除指定元素', () => {
    const result = applyTemplateChanges(templateWithText(), [
      { type: 'moveElement', id: 'title', left: 35, top: 46 },
      { type: 'deleteElement', id: 'title' },
    ]) as TemplateData

    expect(result.elements).toHaveLength(0)
  })

  it('任一操作失败时原始模板保持不变', () => {
    const input = templateWithText()
    const operations: TemplateChangeOperation[] = [
      { type: 'updateElement', id: 'title', changes: { title: '先改' } },
      { type: 'deleteElement', id: 'missing' },
    ]

    expect(() => applyTemplateChanges(input, operations)).toThrow(/不存在/)
    expect(input.elements?.[0]?.options.title).toBe('原始标题')
  })

  it('多页模板按 pageIndex 只修改目标页', () => {
    const input: MultiPageTemplateData = {
      version: 1,
      pages: [templateWithText('第一页'), templateWithText('第二页')],
    }
    const result = applyTemplateChanges(input, [{
      type: 'updateElement',
      pageIndex: 1,
      id: 'title',
      changes: { title: '第二页已修改' },
    }]) as MultiPageTemplateData

    expect(result.pages[0]?.elements?.[0]?.options.title).toBe('第一页')
    expect(result.pages[1]?.elements?.[0]?.options.title).toBe('第二页已修改')
    expect(input.pages[1]?.elements?.[0]?.options.title).toBe('第二页')
  })

  it('拒绝原型污染键', () => {
    const malicious = JSON.parse('{"summary":"恶意","operations":[{"type":"updateElement","id":"title","changes":{"__proto__":{"polluted":true}}}]}')
    expect(() => parseTemplateChangeProposal(malicious)).toThrow(/不安全|禁止/)
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined()
  })

  it('拒绝可注入 HTML 或 CSS 的字符串', () => {
    expect(() => parseTemplateChangeProposal({
      summary: '修改颜色',
      operations: [{ type: 'updateElement', id: 'title', changes: { color: 'red;}</style><script>alert(1)</script>' } }],
    })).toThrow(/不安全|禁止/)
  })

  it('拒绝危险 URL 和未知选项字段', () => {
    expect(() => applyTemplateChanges(templateWithText(), [{
      type: 'updateElement', id: 'title', changes: { src: 'javascript:alert(1)' },
    }])).toThrow(/URL|地址/)
    expect(() => applyTemplateChanges(templateWithText(), [{
      type: 'updateElement', id: 'title', changes: { innerHTML: '<script>alert(1)</script>' } as never,
    }])).toThrow(/不支持|字段|不安全/)
  })

  it('拒绝 html 元素与不安全或重复的新增 id', () => {
    expect(() => applyTemplateChanges(templateWithText(), [{
      type: 'addElement', elementType: 'html' as never, zone: 'content', left: 10, top: 10, width: 10, height: 10,
    }])).toThrow(/html|不允许/)
    expect(() => applyTemplateChanges(templateWithText(), [{
      type: 'addElement', id: 'bad\" onclick=\"alert(1)', elementType: 'text', zone: 'content', left: 10, top: 10, width: 10, height: 10,
    }])).toThrow(/id|标识/)
    expect(() => applyTemplateChanges(templateWithText(), [{
      type: 'addElement', id: 'title', elementType: 'text', zone: 'content', left: 10, top: 10, width: 10, height: 10,
    }])).toThrow(/重复|已存在/)
  })

  it('页面修改只接受白名单字段并校验几何', () => {
    expect(() => applyTemplateChanges(templateWithText(), [{
      type: 'updatePage', changes: { plugins: [{ id: 'evil' }] },
    }])).toThrow(/不允许|不支持/)
    expect(() => applyTemplateChanges(templateWithText(), [{
      type: 'updatePage', changes: { margins: { top: -1, right: 10, bottom: 10, left: 10 } },
    }])).toThrow(/margins|边距/)
  })

  it('差异摘要按操作类型计数', () => {
    expect(summarizeTemplateChanges([
      { type: 'addElement', elementType: 'text', zone: 'content', left: 0, top: 0, width: 10, height: 10 },
      { type: 'updateElement', id: 'title', changes: { title: '新标题' } },
      { type: 'moveElement', id: 'title', left: 10, top: 10 },
      { type: 'deleteElement', id: 'other' },
      { type: 'updatePage', changes: { name: '新页面' } },
    ])).toEqual({ added: 1, updated: 1, moved: 1, deleted: 1, pages: 1, total: 5 })
  })
})
