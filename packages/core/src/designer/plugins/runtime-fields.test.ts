import { describe, expect, it } from 'vitest'
import { stripRuntimeOptionFields } from './runtime-fields.js'

it('递归删除 _loopItems 与诊断字段，不动模板字段', () => {
  const input = {
    elements: [{ id: 'l1', type: 'loopContainer', options: {
      _loopItems: [{ index: 0 }], _loopDiagnostics: ['x'], itemTemplate: [
        { id: 'c1', type: 'text', options: { _loopItems: [{ index: 0 }], formatter: '保留' } },
      ],
      dataSource: 'list',
    } }],
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
  }
  const out = stripRuntimeOptionFields(input as any) as any
  expect(out.elements[0].options._loopItems).toBeUndefined()
  expect(out.elements[0].options._loopDiagnostics).toBeUndefined()
  expect(out.elements[0].options.dataSource).toBe('list')
  expect(out.elements[0].options.itemTemplate[0].options.formatter).toBe('保留')
  expect(out.elements[0].options.itemTemplate[0].options._loopItems).toBeUndefined()
})
