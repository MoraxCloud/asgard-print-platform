import { describe, expect, it } from 'vitest'
import {
  compilePath, isPurePath, patchCompiledPath, readCompiledPath, readPathWithFallback,
} from './path.js'
import { buildLoopItemContext, normalizeDataSourceValue, resolveDataSource } from './data-source.js'

const data = {
  prescription: 'RX-1',
  groups: [
    {
      usage: '静脉输液',
      lines: [
        { name: '葡萄糖', qty: 1 },
        { name: '氨茶碱', qty: 2 },
      ],
    },
    {
      usage: '口服',
      lines: [{ name: '阿奇霉素', qty: 3 }],
    },
  ],
}

describe('编译路径与数值 Key', () => {
  it('编译点分与 [n] 混合路径并缓存', () => {
    const a = compilePath('groups[0].lines[1].name')
    expect(a.pure).toBe(true)
    expect(a.hasIndex).toBe(true)
    expect(a.canonical).toBe('groups[0].lines[1].name')
    expect(a.segments).toEqual([
      { kind: 'key', key: 'groups' }, { kind: 'index', index: 0 },
      { kind: 'key', key: 'lines' }, { kind: 'index', index: 1 },
      { kind: 'key', key: 'name' },
    ])
    expect(compilePath('groups[0].lines[1].name')).toBe(a)
    expect(compilePath('goods-list').pure).toBe(false)
    expect(compilePath('groups[]').pure).toBe(false)
    expect(compilePath('groups[0].').pure).toBe(false)
    expect(compilePath('a.constructor').pure).toBe(false)
    expect(isPurePath('groups.0.lines.1.name')).toBe(true)
    expect(compilePath('groups.0.lines.1.name').canonical).toBe('groups[0].lines[1].name')
  })

  it('多层数组嵌套数组按精确全路径取值', () => {
    expect(readCompiledPath(data, compilePath('groups[0].usage')).value).toBe('静脉输液')
    expect(readCompiledPath(data, compilePath('groups[0].lines[1].name')).value).toBe('氨茶碱')
    expect(readCompiledPath(data, compilePath('groups[1].lines[0].qty')).value).toBe(3)
    expect(readCompiledPath(data, compilePath('groups[9].usage')).found).toBe(false)
    expect(resolveDataSource('{groups[0].lines[1].name}', data).value).toBe('氨茶碱')
    expect(normalizeDataSourceValue('groups[0].lines')).toBe('{groups[0].lines}')
  })

  it('不可变结构共享补丁支持数组下标路径', () => {
    const line = data.groups[0]!.lines[1]!
    const patched = patchCompiledPath(data, compilePath('groups[0].lines[1]').segments, { ...line, qty: 99 })
    expect((patched.groups as any)[0].lines[1].qty).toBe(99)
    expect(data.groups[0]!.lines[1]!.qty).toBe(2)
    expect(patched.groups).not.toBe(data.groups)
    expect(patched.groups[1]).toBe(data.groups[1])
    expect(patched.prescription).toBe('RX-1')
  })

  it('双上下文：scope 优先，未命中精确下标回退 root', () => {
    const scope = buildLoopItemContext(data, '{groups}', data.groups[0]!)
    expect(scope.groups).toBe(data.groups[0])
    const p = compilePath('groups[1].usage')
    expect(readPathWithFallback(scope, data, p).value).toBe('口服')
    expect(readPathWithFallback(scope, data, compilePath('groups.usage')).value).toBe('静脉输液')
  })
})
