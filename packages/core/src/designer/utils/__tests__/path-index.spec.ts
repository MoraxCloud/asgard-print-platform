import { describe, expect, it } from 'vitest'
import type { PrintBusinessField } from '../../types.js'
import { buildPathIndex } from '../path-index.js'

const fields: PrintBusinessField[] = [
  { id: '1', fieldKey: 'groups', fieldLabel: '药品组', fieldType: 'list', sortOrder: 1 },
  { id: '2', fieldKey: 'groups.usage', fieldLabel: '用法', fieldType: 'string', sortOrder: 2 },
  { id: '3', fieldKey: 'groups.lines', fieldLabel: '药品行', fieldType: 'list', sortOrder: 3 },
  { id: '4', fieldKey: 'groups.lines.name', fieldLabel: '药品名称', fieldType: 'string', sortOrder: 4 },
]

const data = {
  groups: [
    { usage: '静脉输液', lines: [{ name: '葡萄糖' }, { name: '氨茶碱' }] },
    { usage: '口服', lines: [{ name: '阿奇霉素' }] },
  ],
}

describe('相对全路径索引候选', () => {
  it('只产出相对全路径，不出现 [n] 数值下标，并保留字段中文标签', () => {
    const index = buildPathIndex(data, fields)
    const keys = index.fields.map(f => f.fieldKey)
    expect(keys).toContain('groups.usage')
    expect(keys).toContain('groups.lines')
    expect(keys).toContain('groups.lines.name')
    expect(keys.some(k => /\[[0-9]+\]/.test(k))).toBe(false)
    expect(index.fields.find(f => f.fieldKey === 'groups.lines.name')!.fieldLabel).toBe('药品名称')
    expect(index.relativeFields.map(f => f.fieldKey)).toEqual(keys)
    expect(index.groups.some(g => g.key === 'groups.lines' && g.isList)).toBe(true)
    expect(index.truncated).toBe(false)
  })

  it('未声明 fields 时也能从示例数据推导相对全路径', () => {
    const index = buildPathIndex(data)
    const keys = index.fields.map(f => f.fieldKey)
    expect(keys).toContain('groups')
    expect(keys).toContain('groups.usage')
    expect(keys).toContain('groups.lines')
    expect(keys).toContain('groups.lines.name')
    expect(keys.some(k => /\[[0-9]+\]/.test(k))).toBe(false)
  })

  it('宿主声明的旧带下标字段归一化为相对全路径', () => {
    const legacy: PrintBusinessField[] = [
      { id: '1', fieldKey: 'groups[0].usage', fieldLabel: '用法', fieldType: 'string', sortOrder: 1 },
      { id: '2', fieldKey: 'groups[0].lines[1].name', fieldLabel: '药品名称', fieldType: 'string', sortOrder: 2 },
    ]
    const index = buildPathIndex(data, legacy)
    const keys = index.fields.map(f => f.fieldKey)
    expect(keys).toEqual(expect.arrayContaining(['groups.usage', 'groups.lines.name']))
    expect(keys.some(k => /\[[0-9]+\]/.test(k))).toBe(false)
    expect(index.fields.find(f => f.fieldKey === 'groups.lines.name')!.fieldLabel).toBe('药品名称')
  })

  it('大数组按采样与条目上限截断，不产生下标路径与笛卡尔式膨胀', () => {
    const large = { groups: Array.from({ length: 120 }, () => ({ lines: Array.from({ length: 50 }, (_, i) => ({ name: `n${i}` })) })) }
    const index = buildPathIndex(large, fields, { maxIndices: 5, maxEntries: 120 })
    expect(index.fields.length).toBeLessThanOrEqual(120)
    expect(index.truncated).toBe(true)
    expect(index.fields.map(f => f.fieldKey)).toContain('groups.lines.name')
    expect(index.fields.some(f => f.fieldKey.includes('['))).toBe(false)
  })
})
