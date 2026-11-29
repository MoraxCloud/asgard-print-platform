// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'
import { parseDynamicRules, stringifyDynamicRules } from '../dynamic-editor.js'

describe('动态规则编辑器解析', () => {
  it('合法 JSON 写回规则对象', () => {
    expect(parseDynamicRules('{"visible":"urgent","color":"\'#f00\'"}'))
      .toEqual({ visible: 'urgent', color: "'#f00'" })
  })

  it('非法 JSON 抛出可读错误', () => {
    expect(() => parseDynamicRules('{visible: urgent}')).toThrow(/JSON/)
  })

  it('未知目标键被拒绝', () => {
    expect(() => parseDynamicRules('{"tableRows":"[]"}')).toThrow(/tableRows/)
  })

  it('非字符串表达式被拒绝', () => {
    expect(() => parseDynamicRules('{"fontSize":18}')).toThrow(/fontSize/)
  })

  it('序列化保持稳定缩进', () => {
    expect(stringifyDynamicRules({ visible: 'urgent' })).toBe('{\n  "visible": "urgent"\n}')
  })
})

describe('属性台动态编辑入口', () => {
  it('渲染两个编辑器并拒绝非法目标键', () => {
    const store = new DesignerStore()
    store.addElement('text', { dynamic: { visible: 'urgent' }, script: 'return { visible: true }' })
    const element = store.elements[0]!
    store.selectOne(element.id)
    const state: ShellState = {
      leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
      openDd: null, collapsedGroups: new Set(), renamingPage: null,
    }
    const ctx: ShellCtx = {
      store, format: new FormatToolbar(store), state, repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
    } as ShellCtx
    const host = document.createElement('div')
    render(renderPropertyPanel(ctx), host)
    const editors = host.querySelectorAll<HTMLTextAreaElement>('textarea.pd-input')
    expect(editors).toHaveLength(2)
    expect(editors[0]!.value).toBe(stringifyDynamicRules({ visible: 'urgent' }))
    expect(editors[1]!.value).toBe('return { visible: true }')
    editors[0]!.value = '{"tableRows":"[]"}'
    editors[0]!.dispatchEvent(new Event('change', { bubbles: true }))
    expect(element.options.dynamic).toEqual({ visible: 'urgent' })
    expect(host.querySelector('.dynamic-editor-error')?.textContent).toContain('tableRows')
    editors[0]!.value = '{"color":"\'#f00\'"}'
    editors[0]!.dispatchEvent(new Event('change', { bubbles: true }))
    expect(element.options.dynamic).toEqual({ color: "'#f00'" })
  })
})
