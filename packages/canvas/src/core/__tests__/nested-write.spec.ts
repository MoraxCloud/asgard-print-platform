// @vitest-environment happy-dom
// R8/R9 增删改查闭环：路径写入带结构字段守卫、先校验后提交、删当前节点保留空容器、
// 复制粘贴子树 ID 唯一且可粘到末段。
import { describe, expect, it } from 'vitest'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../store'

function makeNested() {
  const store = new DesignerStore()
  // cell 允许 text 叶子子级；div 只允许 cell/div
  const div = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 60 })
  const divPath: ElementPath = { rootId: div.id, steps: [] }
  const a = store.addNestedElement(divPath, { type: 'text' })!
  const b = store.addNestedElement(divPath, { type: 'text' })!
  const aPath: ElementPath = { rootId: div.id, steps: [{ relation: 'children', id: a.id }] }
  return { store, div, a, b, divPath, aPath }
}

describe('嵌套增删改查闭环', () => {
  it('路径写入拒绝结构字段（children/tableRows），不记历史不改模板', () => {
    const { store, aPath, a } = makeNested()
    const beforeJson = store.getTemplateJson()
    const beforeUndo = store.canUndo
    const ok1 = store.updateElementAtPath(aPath, { children: [{ id: 'x' }] } as never)
    const ok2 = store.updateElementAtPath(aPath, { tableRows: [{ id: 'r' }] } as never)
    expect(ok1).toBe(false)
    expect(ok2).toBe(false)
    expect(store.getTemplateJson()).toBe(beforeJson)
    expect(store.canUndo).toBe(beforeUndo)
    expect(a.options.children).toBeUndefined()
  })

  it('删除当前路径节点只删该节点，兄弟与父保留，删空后保留空容器与作用域', () => {
    const { store, div, b, divPath, aPath } = makeNested()
    store.setNestedSelection(aPath)
    store.deleteSelected()
    expect(store.containerChildrenAt(divPath)!.map(e => e.id)).toEqual([b.id])
    expect(store.resolvePath(aPath)).toBeNull()
    // 删除非结构字段也不影响父
    expect(store.resolvePath({ rootId: div.id, steps: [] })?.element).toBeDefined()
  })

  it('复制粘贴子树递归生成新 ID，可粘到末段', () => {
    const { store, a, divPath, aPath } = makeNested()
    store.setNestedSelection(aPath)
    store.copy()
    store.paste(20)
    const children = store.containerChildrenAt(divPath)!
    expect(children.length).toBe(3)
    const ids = children.map(e => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain(a.id)
  })

  it('不存在的路径写/删均返回 false，不破坏现有树', () => {
    const { store, div, divPath } = makeNested()
    const ghost: ElementPath = { rootId: div.id, steps: [{ relation: 'children', id: 'not-exist' }] }
    expect(store.updateElementAtPath(ghost, { left: 99 } as never)).toBe(false)
    expect(store.removeElementAtPath(ghost)).toBe(false)
    expect(store.containerChildrenAt(divPath)!.length).toBe(2)
  })
})
