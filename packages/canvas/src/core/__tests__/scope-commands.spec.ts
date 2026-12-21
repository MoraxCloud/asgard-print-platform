// 作用域本层命令：目标解析、组合添加、两层布局容器、删除/复制与锁定守卫。
import { beforeEach, describe, expect, it } from 'vitest'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import type { ElementPath } from '@worm-print-platform/core'
import { DesignerStore } from '../store'

function cellChildren(store: DesignerStore, tableId: string, row = 0, column = 0): RuntimeElement[] {
  const table = store.elements.find(el => el.id === tableId)!
  const cell = table.options.tableRows?.[row]?.cells?.[column] as { children?: RuntimeElement[] } | undefined
  return cell?.children ?? []
}

function childrenOf(store: DesignerStore, path: ElementPath): RuntimeElement[] {
  const el = store.resolvePath(path)?.element
  const list = (el?.options as unknown as Record<string, unknown> | undefined)?.children
  return Array.isArray(list) ? list as RuntimeElement[] : []
}

describe('DesignerStore：本层目标解析与组合添加', () => {
  let store: DesignerStore
  let tableId: string
  let cellPath: ElementPath
  let divPath: ElementPath

  beforeEach(() => {
    store = new DesignerStore()
    const table = store.addElement('table', { left: 5, top: 5 })
    tableId = table.id
    cellPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    divPath = store.addLayoutContainerToCell(cellPath)!.path
  })

  it('目标解析：单元格已有首层容器时叶子自动补区块、区块直接写入、div 拒绝', () => {
    expect(store.resolveScopeAddTarget(cellPath, 'text'))
      .toEqual({ target: { path: divPath, mode: 'wrap-block' } })
    expect(store.resolveScopeAddTarget(cellPath, 'cell'))
      .toEqual({ target: { path: divPath, mode: 'direct' } })
    expect(store.resolveScopeAddTarget(cellPath, 'div').rejection).toBe('has-div')
    // 第一层布局容器：叶子补区块，区块/子布局容器直接写入
    expect(store.resolveScopeAddTarget(divPath, 'text'))
      .toEqual({ target: { path: divPath, mode: 'wrap-block' } })
    expect(store.resolveScopeAddTarget(divPath, 'cell').target?.mode).toBe('direct')
    expect(store.resolveScopeAddTarget(divPath, 'div').target?.mode).toBe('direct')
  })

  it('自动补区块：区块与叶子一次写入，一条历史；撤销后无空区块残留', () => {
    const result = store.addContentToScope(divPath, 'text')
    expect(result.ok && result.mode).toBe('wrap-block')
    if (!result.ok) return
    expect(result.first).toBe(true)
    const blocks = childrenOf(store, divPath)
    expect(blocks).toHaveLength(1)
    expect(blocks[0]!.printElementType?.type).toBe('cell')
    expect(childrenOf(store, result.blockPath!)).toHaveLength(1)
    // 首次添加选中叶子
    expect(store.nestedSelection).toEqual(result.path)
    store.undo()
    expect(childrenOf(store, divPath)).toHaveLength(0)
  })

  it('容器非空：留在布局容器层并选中新区块', () => {
    const first = store.addContentToScope(divPath, 'cell')
    expect(first.ok).toBe(true)
    const result = store.addContentToScope(divPath, 'checkboxLabel')
    if (!result.ok) return expect.fail('应当添加成功')
    expect(result.first).toBe(false)
    expect(store.nestedSelection).toEqual(result.blockPath)
    expect(childrenOf(store, divPath)).toHaveLength(2)
  })

  it('第一层布局容器内可加第二层布局容器：出厂几何非 0、一条历史、撤销整体移除', () => {
    const result = store.addContentToScope(divPath, 'div')
    if (!result.ok) return expect.fail('应当创建第二层布局容器')
    const second = store.resolvePath(result.path)!.element
    expect(second.printElementType?.type).toBe('div')
    expect(second.options.width).toBeGreaterThan(0)
    expect(second.options.height).toBeGreaterThan(0)
    // 第二层内再加 div 被深度上限拒绝
    expect(store.resolveScopeAddTarget(result.path, 'div').rejection).toBe('table-cell-div-limit')
    store.undo()
    expect(childrenOf(store, divPath)).toHaveLength(0)
    expect(store.resolvePath(result.path)).toBeNull()
  })

  it('首层容器 width/height 为 0 时，有效内容盒仍取父内容宽度', () => {
    const box = store.scopeContentBox(divPath)
    expect(box).not.toBeNull()
    expect(box!.width).toBeGreaterThan(0)
    const block = store.addContentToScope(divPath, 'cell')
    expect(block.ok).toBe(true)
  })

  it('删除直接子节点：锁定拒绝且不改模板；解锁后删除并可一步撤销', () => {
    const div = store.resolvePath(divPath)!.element
    div.options.locked = true
    expect(store.deleteDirectChild(divPath)).toEqual({ ok: false, reason: 'locked' })
    expect(store.resolvePath(divPath)).not.toBeNull()
    div.options.locked = false
    expect(store.deleteDirectChild(divPath).ok).toBe(true)
    expect(store.resolvePath(divPath)).toBeNull()
    store.undo()
    expect(store.resolvePath(divPath)).not.toBeNull()
  })

  it('复制子树：新 id、组 id 重映射、选中副本、一条历史', () => {
    const div = store.resolvePath(divPath)!.element
    const a = store.addContentToScope(divPath, 'cell')
    const b = store.addContentToScope(divPath, 'cell')
    if (!a.ok || !b.ok) return expect.fail('应当添加成功')
    childrenOf(store, divPath)[0]!.options.groupId = 'g1'
    childrenOf(store, divPath)[1]!.options.groupId = 'g1'
    const result = store.duplicateSubtreeAtPath(divPath)
    expect(result.ok).toBe(true)
    if (!result.ok || !result.path) return
    const copy = store.resolvePath(result.path)!.element
    expect(copy.id).not.toBe(div.id)
    expect(copy.options.groupId).toBeUndefined()
    const copiedKids = childrenOf(store, result.path)
    expect(copiedKids).toHaveLength(2)
    // 同组两个成员一起复制：共享一个新的组 id，且不等于原组
    expect(copiedKids[0]!.options.groupId).toBe(copiedKids[1]!.options.groupId)
    expect(copiedKids[0]!.options.groupId).not.toBe('g1')
    expect(store.nestedSelection).toEqual(result.path)
    store.undo()
    expect(cellChildren(store, tableId)).toHaveLength(1)
  })

  it('移动与属性写入：锁定目标在 store 层拒绝', () => {
    const first = store.addContentToScope(divPath, 'cell')
    const second = store.addContentToScope(divPath, 'cell')
    if (!first.ok || !second.ok) return expect.fail('应当添加成功')
    const block = store.resolvePath(first.path)!.element
    block.options.locked = true
    expect(store.moveElementAtPath(first.path, 1)).toBe(false)
    expect(store.updateElementAtPath(first.path, { width: 5 })).toBe(false)
    expect(store.removeElementAtPath(first.path)).toBe(false)
    expect(store.duplicateSubtreeAtPath(first.path).ok).toBe(false)
    expect(childrenOf(store, divPath)).toHaveLength(2)
  })

  it('锁定表格：作用域内写入、删除、移动一律拒绝', () => {
    const table = store.elements.find(el => el.id === tableId)!
    table.options.locked = true
    expect(store.updateElementAtPath(divPath, { direction: 'column' })).toBe(false)
    expect(store.deleteDirectChild(divPath).ok).toBe(false)
    expect(store.duplicateSubtreeAtPath(divPath).ok).toBe(false)
    expect(store.moveElementAtPath(divPath, 1)).toBe(false)
  })

  it('锁定目标：拒绝修改，允许仅解锁写入，解锁后可编辑', () => {
    const added = store.addContentToScope(divPath, 'cell')
    if (!added.ok) return expect.fail('应当添加成功')
    const block = store.resolvePath(added.path)!.element
    block.options.locked = true
    // 锁定期间普通修改与再次上锁都拒绝
    expect(store.updateElementAtPath(added.path, { width: 5 })).toBe(false)
    expect(store.updateElementAtPath(added.path, { locked: true })).toBe(false)
    // 唯一的解锁写入放行
    expect(store.updateElementAtPath(added.path, { locked: false })).toBe(true)
    expect(block.options.locked).toBe(false)
    // 解锁后可继续编辑
    expect(store.updateElementAtPath(added.path, { width: 5 })).toBe(true)
    expect(block.options.width).toBe(5)
  })
})
