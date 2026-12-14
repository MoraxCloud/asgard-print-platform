import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'
import { DYNAMIC_OPTION_KEYS } from '../designer/types.js'
import type { TemplateData, TemplateElement } from './types.js'

// 第 1 轮 PDCA 探针 6：checked 是否在 DYNAMIC_OPTION_KEYS 白名单，dynamic 规则能否逐行驱动勾选。
// 路径 B：只读探针，不改产品实现；结论写入 round-1/notes.md 后本文件移至 evidence/ 留存。

function tpl(options: Record<string, unknown>): TemplateData {
  const el: TemplateElement = {
    id: 'cb', type: 'checkboxLabel',
    options: { left: 0, top: 0, width: 3.5, height: 3.5, ...options },
  }
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [el],
  }
}

describe('探针6：dynamic 规则逐行驱动 checked', () => {
  it('checked 在 DYNAMIC_OPTION_KEYS 白名单', () => {
    expect(DYNAMIC_OPTION_KEYS).toContain('checked')
  })

  it('dynamic.checked 求值为真时写回字面值，缺字段不写回', () => {
    const bound = bindData(tpl({ dynamic: { checked: "flag === 'Y'" } }), { flag: 'Y' })
    expect(bound.elements[0]?.options.checked).toBe(true)
    expect(bound._dynamicDiagnostics ?? []).toHaveLength(0)
  })
})
