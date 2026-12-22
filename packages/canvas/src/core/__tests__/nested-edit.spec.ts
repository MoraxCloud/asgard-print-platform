// 嵌套编辑：删除只删子树、复制粘贴落在当前容器作用域、递归重生成 id 与组身份。
import { describe, expect, it } from 'vitest'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType, RuntimeElement } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store.js'

function storeWithNested() {
  const store = new DesignerStore()
  const l1 = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
  const l2 = store.addElement('cell' as ElementType, { left: 12, top: 12, width: 90, height: 40 })
  const t1 = store.addElement('text', { left: 0, top: 0, width: 40, height: 8, formatter: 'x' })
  ;(l1.options as unknown as Record<string, unknown>).children = [l2]
  ;(l2.options as unknown as Record<string, unknown>).children = [t1]
  store.templateData = { ...store.templateData, elements: [l1] }
  const l1Path: ElementPath = { rootId: l1.id, steps: [] }
  const l2Path: ElementPath = { rootId: l1.id, steps: [{ relation: 'children', id: l2.id }] }
  const t1Path: ElementPath = { rootId: l1.id, steps: [{ relation: 'children', id: l2.id }, { relation: 'children', id: t1.id }] }
  return { store, l1, l2, t1, l1Path, l2Path, t1Path }
}

describe('嵌套编辑', () => {
  it('删除嵌套选择只删除子树且可撤销', () => {
    const { store, t1Path, l2Path } = storeWithNested()
    store.setNestedSelection(t1Path)
    store.deleteSelected()
    expect(store.resolvePath(t1Path)).toBeNull()
    expect(store.resolvePath(l2Path)).not.toBeNull()
    store.undo()
    expect(store.resolvePath(t1Path)).not.toBeNull()
  })

  it('复制子树粘贴到当前容器作用域并重映射 id', () => {
    const { store, t1Path, l2Path } = storeWithNested()
    store.setNestedSelection(t1Path)
    store.copy()
    store.paste()
    const l2 = store.resolvePath(l2Path)!.element
    const items = (l2.options as unknown as Record<string, unknown>).children as RuntimeElement[]
    expect(items.length).toBe(2)
    expect(items[1]!.id).not.toBe(items[0]!.id)
    expect(new Set(items.map(i => i.id)).size).toBe(2)
  })

  it('moveElementAtPath 在同容器内换序且保留选中', () => {
    const store = new DesignerStore()
    const cell = store.addElement('cell' as ElementType, { left: 0, top: 0, width: 40, height: 20 })
    const rootPath: ElementPath = { rootId: cell.id, steps: [] }
    const a = store.addNestedElement(rootPath, { type: 'text' })!
    const b = store.addNestedElement(rootPath, { type: 'text' })!
    const bPath: ElementPath = { rootId: cell.id, steps: [{ relation: 'children', id: b.id }] }
    store.setNestedSelection(bPath)
    expect(store.moveElementAtPath(bPath, -1)).toBe(true)
    expect(store.containerChildrenAt(rootPath)!.map(c => c.id)).toEqual([b.id, a.id])
    expect(store.nestedSelection).toEqual(bPath)
    store.undo()
    expect(store.containerChildrenAt(rootPath)!.map(c => c.id)).toEqual([a.id, b.id])
  })

  it('addNestedElement 按 insertIndex 插入而不是恒追加', () => {
    const store = new DesignerStore()
    const cell = store.addElement('cell' as ElementType, { left: 0, top: 0, width: 40, height: 20 })
    const rootPath: ElementPath = { rootId: cell.id, steps: [] }
    const a = store.addNestedElement(rootPath, { type: 'text' })!
    const c = store.addNestedElement(rootPath, { type: 'text' })!
    const b = store.addNestedElement(rootPath, { type: 'text', insertIndex: 1 })!
    expect(store.containerChildrenAt(rootPath)!.map(el => el.id)).toEqual([a.id, b.id, c.id])
  })

  it('removeElementAtPath 删除目标并把选中收回父级', () => {
    const store = new DesignerStore()
    const cell = store.addElement('cell' as ElementType, { left: 0, top: 0, width: 40, height: 20 })
    const rootPath: ElementPath = { rootId: cell.id, steps: [] }
    const a = store.addNestedElement(rootPath, { type: 'text' })!
    const b = store.addNestedElement(rootPath, { type: 'text' })!
    const bPath: ElementPath = { rootId: cell.id, steps: [{ relation: 'children', id: b.id }] }
    store.setNestedSelection(bPath)
    expect(store.removeElementAtPath(bPath)).toBe(true)
    expect(store.containerChildrenAt(rootPath)!.map(c => c.id)).toEqual([a.id])
    expect(store.resolvePath(bPath)).toBeNull()
    expect(store.nestedSelection).toBeNull()
    expect(store.selectedIds.has(cell.id)).toBe(true)
    store.undo()
    expect(store.resolvePath(bPath)).not.toBeNull()
  })

  it('moveElementTo 跨容器移动并按绝对偏移换算坐标', () => {
    const store = new DesignerStore()
    const root = store.addElement('div' as ElementType, { left: 10, top: 10, width: 60, height: 30 })
    const rootPath: ElementPath = { rootId: root.id, steps: [] }
    const innerA = store.addNestedElement(rootPath, { type: 'cell' })!
    innerA.options.left = 20
    innerA.options.top = 10
    const innerB = store.addNestedElement(rootPath, { type: 'cell' })!
    innerB.options.left = 0
    innerB.options.top = 0
    const innerAPath: ElementPath = { rootId: root.id, steps: [{ relation: 'children', id: innerA.id }] }
    const innerBPath: ElementPath = { rootId: root.id, steps: [{ relation: 'children', id: innerB.id }] }
    const text = store.addNestedElement(innerAPath, { type: 'text' })!
    text.options.left = 5
    text.options.top = 5
    const textPath: ElementPath = { rootId: root.id, steps: [{ relation: 'children', id: innerA.id }, { relation: 'children', id: text.id }] }
    const next = store.moveElementTo(textPath, innerBPath, 0)!
    expect(next.steps.at(-1)).toMatchObject({ relation: 'children', id: text.id })
    expect(store.containerChildrenAt(innerBPath)!.map(c => c.id)).toEqual([text.id])
    // 相对父级坐标：内层 5 + (innerA.left 20 - innerB.left 0) = 25
    expect(store.resolvePath(next)!.element.options.left).toBeCloseTo(25, 5)
    expect(store.resolvePath(next)!.element.options.top).toBeCloseTo(15, 5)
  })

  it('moveElementTo 拒绝把容器移进自身子树', () => {
    const store = new DesignerStore()
    const root = store.addElement('div' as ElementType, { left: 0, top: 0, width: 60, height: 30 })
    const rootPath: ElementPath = { rootId: root.id, steps: [] }
    const inner = store.addNestedElement(rootPath, { type: 'cell' })!
    const innerPath: ElementPath = { rootId: root.id, steps: [{ relation: 'children', id: inner.id }] }
    expect(store.moveElementTo(rootPath, innerPath)).toBeNull()
  })

  it('存量表格单元格内 div→div 的同一列表重排不重复执行新建深度校验', () => {
    const store = new DesignerStore()
    const row = (id: string) => ({
      id,
      type: 'div',
      options: { left: 0, top: 0, width: 73.87, height: 0, children: [] },
      printElementType: { type: 'div' },
    })
    const group = {
      id: 'animal-groups',
      type: 'div',
      options: { left: 0, top: 0, width: 75.47, height: 0, children: [row('animal-row-1'), row('animal-row-2')] },
      printElementType: { type: 'div' },
    }
    const table = {
      id: 'category-top-table',
      type: 'table',
      options: {
        left: 0, top: 0, width: 100, height: 20,
        tableColWidths: [100],
        tableRows: [{ id: 'r0', type: 'data', height: 20, cells: [{ id: 'c0', children: [group] }] }],
      },
      printElementType: { type: 'table' },
    }
    store.templateData = { ...store.templateData, elements: [table] as unknown as RuntimeElement[] }
    const groupPath: ElementPath = {
      rootId: 'category-top-table',
      steps: [{ relation: 'cell', row: 0, column: 0 }, { relation: 'children', id: 'animal-groups' }],
    }
    const secondPath: ElementPath = {
      rootId: 'category-top-table',
      steps: [
        { relation: 'cell', row: 0, column: 0 },
        { relation: 'children', id: 'animal-groups' },
        { relation: 'children', id: 'animal-row-2' },
      ],
    }
    const next = store.moveElementTo(secondPath, groupPath, 0)
    expect(next?.steps.at(-1)).toMatchObject({ relation: 'children', id: 'animal-row-2' })
    expect(store.containerChildrenAt(groupPath)!.map(c => c.id)).toEqual(['animal-row-2', 'animal-row-1'])
  })

  it('moveElementToParent 把根容器子元素移回页面顶层并保留视觉坐标', () => {
    const store = new DesignerStore()
    const root = store.addElement('cell' as ElementType, { left: 10, top: 20, width: 60, height: 30 })
    const rootPath: ElementPath = { rootId: root.id, steps: [] }
    const text = store.addNestedElement(rootPath, { type: 'text' })!
    text.options.left = 5
    text.options.top = 6
    const textPath: ElementPath = { rootId: root.id, steps: [{ relation: 'children', id: text.id }] }
    const next = store.moveElementToParent(textPath)!
    expect(next.rootId).toBe(text.id)
    expect(store.elements.some(el => el.id === text.id)).toBe(true)
    expect(text.options.left).toBeCloseTo(15, 5)
    expect(text.options.top).toBeCloseTo(26, 5)
  })

  it('嵌套粘贴递归重生成子元素 id 并剥离单成员组身份', () => {
    const { store, l1Path, t1Path } = storeWithNested()
    const root = store.resolvePath(t1Path)!.element
    ;(root.options as unknown as Record<string, unknown>).children = [
      { id: 'g1', type: 'text', options: { left: 0, top: 0, width: 10, height: 5, groupId: 'grp' } },
      { id: 'g2', type: 'text', options: { left: 0, top: 6, width: 10, height: 5, groupId: 'grp' } },
    ]
    store.templateData = { ...store.templateData, elements: [store.resolvePath(l1Path)!.root] }
    store.setNestedSelection(t1Path)
    store.copy()
    store.paste()
    const l2 = store.resolvePath({ rootId: t1Path.rootId, steps: [t1Path.steps[0]!] })!.element
    const pasted = ((l2.options as unknown as Record<string, unknown>).children as RuntimeElement[])[1]!
    const children = (pasted.options as unknown as Record<string, unknown>).children as RuntimeElement[]
    expect(children).toHaveLength(2)
    expect(children[0]!.id).not.toBe('g1')
    expect(children[1]!.id).not.toBe('g2')
    // 同组两个成员一起粘贴：换新组 id 且仍成组
    expect(children[0]!.options.groupId).toBeDefined()
    expect(children[0]!.options.groupId).toBe(children[1]!.options.groupId)
    expect(children[0]!.options.groupId).not.toBe('grp')
  })
})
