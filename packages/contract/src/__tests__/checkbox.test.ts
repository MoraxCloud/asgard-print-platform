import { describe, expect, it } from 'vitest'
import { validateTemplateJson } from '../validate.js'

const base = {
  paperSize: 'A4',
  orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  header: { height: 0, elements: [] },
  footer: { height: 0, elements: [] },
}

function withCheckbox(type: string, options: Record<string, unknown>) {
  return {
    ...base,
    elements: [{
      id: 'cb-1',
      type,
      options: { left: 0, top: 0, width: 3.5, height: 3.5, ...options },
      printElementType: { type },
    }],
  }
}

describe('复选框契约', () => {
  it('checked 接受布尔与表达式字符串', () => {
    for (const checked of [true, false, '{isVaccinated}', 'Y']) {
      const r = validateTemplateJson(withCheckbox('checkboxLabel', { checked }))
      expect(r.ok, String(checked)).toBe(true)
    }
  })

  it('autoWidth 登记为 flag：接受布尔、拒绝字符串/数字', () => {
    // auto-width-v1：autoWidth 是 boolean flag，strict 校验下未知键会报错（见 §9）
    const ok = validateTemplateJson(withCheckbox('checkboxLabel', { autoWidth: true }))
    expect(ok.ok).toBe(true)
    expect(ok.unknownKeys).not.toContain('elements[0].options.autoWidth')
    for (const bad of ['true', 1]) {
      const r = validateTemplateJson(withCheckbox('checkboxLabel', { autoWidth: bad }))
      expect(r.ok, String(bad)).toBe(false)
    }
  })

  it('checked 拒绝对象', () => {
    const r = validateTemplateJson(withCheckbox('checkboxLabel', { checked: {} }))
    expect(r.ok).toBe(false)
    expect(r.issues.some(i => i.path === 'elements[0].options.checked' && i.level === 'error')).toBe(true)
  })

  it('枚举键只接受声明值', () => {
    expect(validateTemplateJson(withCheckbox('checkboxLabel', { checkedStyle: 'check' })).ok).toBe(true)
    const badStyle = validateTemplateJson(withCheckbox('checkboxLabel', { checkedStyle: 'star' }))
    expect(badStyle.ok).toBe(false)
    const badPosition = validateTemplateJson(withCheckbox('checkboxLabel', { labelPosition: 'top' }))
    expect(badPosition.ok).toBe(false)
  })

  it('长度键按 mm/pt 数值校验', () => {
    const ok = validateTemplateJson(withCheckbox('checkboxLabel', {
      checkedPadding: 0.6, checkboxRadius: 0, labelGap: 1.5, checkedLineWidth: 0.6,
    }))
    expect(ok.ok).toBe(true)
    const bad = validateTemplateJson(withCheckbox('checkboxLabel', { checkedPadding: '0.6mm' }))
    expect(bad.ok).toBe(false)
  })

  it('方框尺寸键：checkboxSize 走 mm，checkboxSizeMode 走枚举', () => {
    expect(validateTemplateJson(withCheckbox('checkboxLabel', {
      checkboxSizeMode: 'fontSize', checkboxSize: 4,
    })).ok).toBe(true)
    expect(validateTemplateJson(withCheckbox('checkboxLabel', { checkboxSizeMode: 'legacy' })).ok).toBe(false)
    expect(validateTemplateJson(withCheckbox('checkboxLabel', { checkboxSize: '4mm' })).ok).toBe(false)
  })

  it('方框边框/背景专属键与元素边框键可并存', () => {
    expect(validateTemplateJson(withCheckbox('checkboxLabel', {
      boxBorderWidth: 0.75, boxBorderStyle: 'dashed', boxBorderColor: '#333', boxBackgroundColor: '#eeeeee',
      borderWidth: 1, borderStyle: 'solid', borderColor: '#000', backgroundColor: '#fff',
    })).ok).toBe(true)
  })

  it('方框专属键按各自量纲校验：宽度 pt 数值，颜色与 borderColor 同口径', () => {
    expect(validateTemplateJson(withCheckbox('checkboxLabel', { boxBorderWidth: '0.75pt' })).ok).toBe(false)
    expect(validateTemplateJson(withCheckbox('checkboxLabel', { boxBorderColor: {} })).ok).toBe(false)
    expect(validateTemplateJson(withCheckbox('checkboxLabel', { boxBackgroundColor: {} })).ok).toBe(false)
  })
})
