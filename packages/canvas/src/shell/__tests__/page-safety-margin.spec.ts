// @vitest-environment happy-dom
// 页面属性「安全设计余量」：缺省 2mm，可调 0，恢复默认回到 DEFAULT_SAFETY_MARGIN；
// 连续纸不分页，整段不出现。
import { describe, it, expect } from 'vitest'
import { DEFAULT_SAFETY_MARGIN } from '@worm-print-platform/core'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { safetyMarginSection } from '../page-extras'

function makeCtx(store: DesignerStore): ShellCtx {
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'page', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  return { store, format: new FormatToolbar(store), state, repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: {} }
}

function paint(margin?: number) {
  const store = new DesignerStore()
  if (margin !== undefined) store.updateTemplateData({ safetyMargin: margin })
  const host = document.createElement('div')
  render(safetyMarginSection(makeCtx(store)), host)
  return { store, host }
}

describe('安全设计余量', () => {
  it('缺省展示 2mm，提示同时给出可调与冗余提醒', () => {
    const { host } = paint()
    expect(host.querySelector<HTMLInputElement>('.pd-step-input')!.value).toBe(String(DEFAULT_SAFETY_MARGIN))
    // 行内提示省略，标题只在字段标签出现一次
    expect([...host.querySelectorAll('.pd-hint')].filter(p => (p.textContent ?? '').includes('分页安全设计余量'))).toHaveLength(0)
    expect(host.querySelector('.pd-field .pd-label-t')!.textContent).toContain('分页安全设计余量（mm）')
    expect(host.querySelectorAll('.pd-hint')[0]!.textContent).toContain('冗余')
  })

  it('偏离缺省时恢复按钮点亮，点击回到缺省', () => {
    const { store, host } = paint(0)
    const reset = host.querySelector<HTMLButtonElement>('.pd-reset-btn')!
    expect(reset.classList.contains('is-dirty')).toBe(true)
    reset.click()
    expect(store.templateData.safetyMargin).toBeUndefined()
  })

  it('输入框提交写回模板字段', () => {
    const { store, host } = paint()
    const input = host.querySelector<HTMLInputElement>('.pd-step-input')!
    input.value = '0'
    input.dispatchEvent(new Event('change', { bubbles: true }))
    expect(store.templateData.safetyMargin).toBe(0)
  })
})
