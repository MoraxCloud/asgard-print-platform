import { describe, expect, it } from 'vitest'
import { translate } from '../i18n/index.js'
import { resolveTableWidthMm } from './table-width.js'

describe('resolveTableWidthMm', () => {
  it('列宽均为有效非负有限数值时返回求和，不做额外舍入', () => {
    expect(resolveTableWidthMm({ tableColWidths: [20, 30.5, 10.125], width: 200 })).toBe(60.625)
    expect(resolveTableWidthMm({ tableColWidths: [0, 12.345], width: 200 })).toBe(12.345)
  })

  it('列宽缺失、空数组或全为非法值时回退 options.width', () => {
    expect(resolveTableWidthMm({ width: 88 })).toBe(88)
    expect(resolveTableWidthMm({ tableColWidths: [], width: 88 })).toBe(88)
    expect(resolveTableWidthMm({ tableColWidths: [NaN, Infinity, -1, '20'], width: 88 })).toBe(88)
  })

  it('列宽含非法项时只累计有效非负有限数值', () => {
    expect(resolveTableWidthMm({ tableColWidths: [20, NaN, 10.5, -5], width: 88 })).toBe(30.5)
  })

  it('options.width 非法或整体缺省时返回 0', () => {
    expect(resolveTableWidthMm({ width: NaN })).toBe(0)
    expect(resolveTableWidthMm({ width: Infinity })).toBe(0)
    expect(resolveTableWidthMm({ width: -10 })).toBe(0)
    expect(resolveTableWidthMm({ width: '80' })).toBe(0)
    expect(resolveTableWidthMm(undefined)).toBe(0)
  })
})

describe('嵌套表格诊断文案三语键', () => {
  const keys = [
    'nested-table.pagination-ignored',
    'nested-table.indirect-split',
    'nested-table.width-overflow',
    'nested-table.width-overflow.dynamic',
    'nested-table.row-overflow',
    'nested-table.container-overflow',
    'nested-table.multi-split-row',
    'nested-table.in-table-ancestor',
    'nested-table.in-zone',
    'nested-table.atomic-hint',
  ]

  it('六个运行时诊断码、Task 1 拒绝原因与原子提示键在三语中齐全', () => {
    for (const locale of ['zh-CN', 'en-US', 'th-TH'] as const) {
      for (const key of keys) {
        const value = translate(locale, key)
        expect(value, `${locale}/${key}`).not.toBe(key)
        expect(value.trim().length, `${locale}/${key}`).toBeGreaterThan(0)
      }
    }
  })

  it('固定容器与动态容器的宽度溢出文案区分裁剪与可见溢出', () => {
    const fixed = translate('zh-CN', 'nested-table.width-overflow')
    const dynamic = translate('zh-CN', 'nested-table.width-overflow.dynamic')
    expect(fixed).toContain('将被容器裁剪')
    expect(dynamic).toContain('溢出边框显示')
    expect(dynamic).toContain('可能被纸面裁剪')
  })
})
