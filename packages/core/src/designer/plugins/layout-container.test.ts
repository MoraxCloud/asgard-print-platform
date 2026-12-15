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
  it('子元素是 TemplateElement 时按 options 尺寸排布，不按容器宽度', () => {
    ensureBuiltinContainerPlugins()
    const plugin = getElementPlugin('layoutContainer')
    const placed: Array<[number, number]> = []
    plugin?.render?.html?.({
      widthMm: 70,
      heightMm: 30,
      padding: 1,
      gap: 2,
      children: [
        { id: 'a', type: 'text', options: { width: 20, height: 5 } },
        { id: 'b', type: 'text', options: { width: 20, height: 5 } },
        { id: 'c', type: 'text', options: { width: 15, height: 5 } },
      ],
      renderNested: (child: any) => {
        placed.push([child.options.left, child.options.top])
        return ''
      },
    } as any)
    expect(placed).toEqual([[0, 0], [22, 0], [44, 0]])
  })
})
