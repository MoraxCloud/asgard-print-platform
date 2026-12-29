// 表格结构操作共用执行器：属性面板与右键菜单共享同一校验、写回与选区同步逻辑。
import { collectNestedElements } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementOptions, RuntimeElement, TableInsertPosition } from '@worm-print-platform/core/designer'
import { planTableInsert } from '@worm-print-platform/core/designer'
import type { DesignerStore } from '../core/store'
import { tr } from './controls.js'
import type { ShellCtx } from './controls'

/** 从选区或对象身份反查嵌套表格 ElementPath；顶层表格返回 null */
export function nestedTablePath(store: DesignerStore, el: RuntimeElement): ElementPath | null {
  const sel = store.nestedSelection
  if (sel && sel.steps.length > 0) {
    const steps = [...sel.steps]
    while (steps.length > 0 && steps[steps.length - 1]!.relation === 'cell') steps.pop()
    const path: ElementPath = { rootId: sel.rootId, steps }
    if (steps.length > 0 && store.resolvePath(path)?.element === el) return path
  }
  const found = collectNestedElements({ elements: store.elements as RuntimeElement[] })
    .find(item => item.element === el)
  return found?.path ?? null
}

/** 表格属性写回：嵌套表格经 ElementPath 原位写回并记历史，顶层表格保持 updateElement */
export function commitTableOptions(
  ctx: ShellCtx, el: RuntimeElement, patch: Partial<ElementOptions>, record = true,
): boolean {
  const s = ctx.store
  const path = nestedTablePath(s, el)
  if (!path) { s.updateElement(el.id, patch, record); return false }
  return s.updateElementAtPath(path, patch, record, true)
}

/**
 * 插入行/列的统一执行入口：先试算校验（宽度上限、网格规则）与替换确认，
 * 再记一次历史并写回矩阵；成功后清空单元格选区并保持表格元素选中。
 */
export function applyTableInsert(
  ctx: Pick<ShellCtx, 'store' | 't'>, el: RuntimeElement, position: TableInsertPosition,
): boolean {
  const s = ctx.store
  const selection = s.tableSelection?.elementId === el.id ? s.tableSelection : null
  const maxTableWidth = s.paperSize.width - s.templateData.margins.left - s.templateData.margins.right
  const plan = planTableInsert(el.options, position, selection, maxTableWidth)
  if (!plan.ok) { window.alert(plan.error); return false }
  if (plan.replacesGridContent && !window.confirm(tr(ctx, 'grid.replace'))) return false
  const tablePath = nestedTablePath(s, el)
  s.recordHistory()
  const patch: Partial<ElementOptions> = {
    tableRows: plan.tableRows,
    tableColWidths: plan.tableColWidths,
  }
  // record=false：历史已在上一步记录，避免重复快照；store 写回会同步 syncGridRows 与尺寸
  if (tablePath) s.updateElementAtPath(tablePath, patch, false, true)
  else s.updateElement(el.id, patch, false)
  if (tablePath) s.setNestedSelection(tablePath)
  else s.selectOne(el.id)
  return true
}
