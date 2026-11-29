import { describe, expect, it } from 'vitest'
import { validateTemplateJson } from '../validate.js'

function template(options: Record<string, unknown>) {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{ id: 'badge', type: 'text', printElementType: { type: 'text' }, options: {
      left: 0, top: 0, width: 20, height: 10, ...options,
    } }],
  }
}

describe('dynamic/script 契约', () => {
  it('接受合法动态规则与脚本', () => {
    const result = validateTemplateJson(template({
      dynamic: { visible: 'urgent === true', color: "'#d0021b'" },
      script: 'return { visible: data.urgent }',
    }))
    expect(result.unknownKeys).not.toContain('elements[0].options.dynamic')
    expect(result.unknownKeys).not.toContain('elements[0].options.script')
    expect(result.ok).toBe(true)
  })

  it('拒绝动态规则写入结构属性', () => {
    const result = validateTemplateJson(template({ dynamic: { tableRows: '[]' } }))
    expect(result.ok).toBe(false)
    expect(result.issues.some(issue => issue.path.includes('dynamic') && issue.message.includes('tableRows'))).toBe(true)
  })

  it('接受图片、码制、表格与 flowList 动态属性', () => {
    const result = validateTemplateJson(template({
      dynamic: {
        barcodeType: "'CODE128'",
        fit: "'cover'",
        tableDefaultFontSize: '14',
        flowColumns: '3',
        flowLayoutMode: "'dynamic'",
      },
    }))
    expect(result.ok).toBe(true)
    expect(result.issues.filter(issue => issue.level === 'error')).toHaveLength(0)
  })

  it('拒绝非字符串脚本', () => {
    const result = validateTemplateJson(template({ script: { source: 'return {}' } }))
    expect(result.ok).toBe(false)
  })
})
