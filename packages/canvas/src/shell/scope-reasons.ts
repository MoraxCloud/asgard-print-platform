// 拒绝原因 → i18n key 的唯一映射。这里不依赖 ShellCtx 或任何渲染器，
// shell 用 tr(ctx, key, params) 翻译，print-designer 用 scopeMessage(key, params) 翻译。
import type { ContainerHost } from '@worm-print-platform/core'
import type { CellLayoutRejection, ScopeActionRejection, ScopeAddRejection } from '../core/store'

export interface ReasonMessage {
  key: string
  params?: Record<string, string | number>
}

export function cellLayoutRejectionReason(rejection: CellLayoutRejection): ReasonMessage {
  switch (rejection) {
    case 'locked': return { key: 'canvas.scopeLockedCell' }
    case 'merged': return { key: 'canvas.scopeMergedCell' }
    case 'has-div': return { key: 'canvas.scopeMaxTableCellDiv' }
    case 'invalid-path':
    default: return { key: 'canvas.scopeInvalidTarget' }
  }
}

export function scopeAddRejectionReason(
  rejection: ScopeAddRejection,
  host: ContainerHost | null,
): ReasonMessage {
  switch (rejection) {
    case 'locked': return { key: 'canvas.scopeLockedCell' }
    case 'merged': return { key: 'canvas.scopeMergedCell' }
    case 'has-div': return { key: 'canvas.scopeMaxTableCellDiv' }
    case 'table-cell-div-limit': return { key: 'canvas.scopeMaxDivDepth' }
    case 'div-depth-limit': return { key: 'canvas.scopeMaxDivDepth' }
    case 'cell-depth-limit': return { key: 'canvas.scopeCellOnlyLeaves' }
    case 'type-not-allowed':
      if (host === 'div') return { key: 'canvas.scopeDivOnlyAccepts' }
      if (host === 'cell') return { key: 'canvas.scopeCellOnlyLeaves' }
      return { key: 'canvas.scopeInvalidTarget' }
    case 'invalid-scope':
    default:
      return { key: 'canvas.scopeInvalidTarget' }
  }
}

/** 作用域动作（删除/移动/复制/进入/写入）拒绝原因 → i18n key。 */
export function scopeActionRejectionReason(rejection: ScopeActionRejection): ReasonMessage {
  switch (rejection) {
    case 'locked': return { key: 'canvas.scopeLockedChild' }
    case 'merged': return { key: 'canvas.scopeMergedCell' }
    case 'invalid-path':
    default: return { key: 'canvas.scopeInvalidTarget' }
  }
}
