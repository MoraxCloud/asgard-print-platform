import { describe, expect, it, afterEach } from 'vitest'
import { ensureBuiltinContainerPlugins, resetBuiltinContainerPlugins } from './builtin-containers.js'
import { layoutContainerChildren } from './layout-container.js'
import { getElementCapabilities } from '../element-capabilities.js'
import { getElementPlugin } from '../element-plugin-registry.js'

afterEach(() => resetBuiltinContainerPlugins())

describe('layoutContainer', () => {
  it('注册能力位与默认选项', () => {
    ensureBuiltinContainerPlugins()
    expect(getElementCapabilities('layoutContainer').title).toBeTruthy()
  })
  it('行方向换行：间距只出现在项之间', () => {
    const placed = layoutContainerChildren(
      [{ width: 20, height: 5 }, { width: 20, height: 5 }, { width: 30, height: 5 }],
      { innerWidth: 56, innerHeight: 26, gap: 2, direction: 'row', wrap: true },
    )
    expect(placed.map((p) => [p.left, p.top])).toEqual([[0, 0], [22, 0], [0, 7]])
  })
  it('子元素随数据绑定（与循环容器同权）', () => {
    ensureBuiltinContainerPlugins()
    const plugin = getElementPlugin('layoutContainer')
    const bound = plugin?.binding?.bind(
      { children: [{ id: 't1', type: 'text', options: { left: 0, top: 0, width: 10, height: 5, formatter: '{name}' } }] },
      { name: 'HELLO' },
    ) as { children?: Array<{ options: { formatter?: string } }> } | undefined
    expect(bound?.children?.[0]?.options.formatter).toBe('HELLO')
  })
  it('列方向与不换行', () => {
    const placed = layoutContainerChildren(
      [{ width: 10, height: 3 }, { width: 10, height: 3 }],
      { innerWidth: 50, innerHeight: 50, gap: 1, direction: 'column', wrap: false },
    )
    expect(placed.map((p) => [p.left, p.top])).toEqual([[0, 0], [0, 4]])
  })
})
