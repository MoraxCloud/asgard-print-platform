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
