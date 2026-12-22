// 本层动作按钮组：作用域工具条与属性台概览共用，按当前层只露出合法动作。
// 拒绝态保持可聚焦（aria-disabled + title），点击仍派发同一事件，由 print-designer 提示原因。
import { CONTAINER_LEAF_TYPES } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import { h } from '../core/h'
import type { El } from '../core/h'
import { tr } from './controls'
import type { ShellCtx } from './controls'
import { elementTypeLabel } from './panels'
import { scopeAddRejectionReason } from './scope-reasons'

function actionButton(
  ctx: ShellCtx,
  scope: ElementPath,
  type: string,
  labelKey: string,
  primary = false,
): El {
  const s = ctx.store
  const host = s.scopeHostType(scope)
  const resolution = s.resolveScopeAddTarget(scope, type)
  const rejection = resolution.target ? null : (resolution.rejection ?? 'invalid-scope')
  const reason = rejection ? scopeAddRejectionReason(rejection, host) : null
  return h('button', {
    type: 'button',
    class: `pd-button small scope-action${primary ? ' primary' : ''}`,
    dataset: { scopeAction: type },
    'aria-disabled': rejection ? 'true' : 'false',
    title: reason ? tr(ctx, reason.key, reason.params) : '',
    onClick: () => ctx.fire('scope-quick-add', { type }),
  }, [tr(ctx, labelKey)])
}

function contentMenu(ctx: ShellCtx, scope: ElementPath, primary: boolean): El {
  const s = ctx.store
  const host = s.scopeHostType(scope)
  const items = CONTAINER_LEAF_TYPES.map(type => {
    const resolution = s.resolveScopeAddTarget(scope, type)
    const rejection = resolution.target ? null : (resolution.rejection ?? 'invalid-scope')
    const reason = rejection ? scopeAddRejectionReason(rejection, host) : null
    return h('button', {
      type: 'button',
      class: 'scope-content-item',
      dataset: { scopeContentType: type },
      'aria-disabled': rejection ? 'true' : 'false',
      title: reason ? tr(ctx, reason.key, reason.params) : '',
      onClick: () => ctx.fire('scope-quick-add', { type }),
    }, [elementTypeLabel(ctx, type)])
  })
  return h('details', { class: 'scope-content-menu' }, [
    h('summary', {
      class: `pd-button small scope-content-toggle${primary ? ' primary' : ''}`,
      dataset: { scopeContentToggle: '' },
    }, [tr(ctx, 'canvas.scopeToolbarAddContent')]),
    h('div', { class: 'scope-content-list', role: 'menu' }, items),
  ])
}

/** 当前层的动作按钮组：主按钮 + 次级入口 + 「添加内容」叶子菜单。 */
export function renderScopeActions(ctx: ShellCtx, scope: ElementPath): El {
  const s = ctx.store
  const host = s.scopeHostType(scope)
  if (!host) return h('div', { class: 'scope-actions', dataset: { scopeActions: '' } })
  const nodes: unknown[] = []
  if (host === 'tableCell') {
    const hasDiv = s.resolveScopeAddTarget(scope, 'div').rejection === 'has-div'
    if (hasDiv) {
      nodes.push(actionButton(ctx, scope, 'cell', 'canvas.scopeToolbarAddBlock', true))
    } else {
      nodes.push(actionButton(ctx, scope, 'div', 'canvas.scopeToolbarAddLayout', true))
      nodes.push(actionButton(ctx, scope, 'cell', 'canvas.scopeToolbarAddBlock'))
    }
    nodes.push(contentMenu(ctx, scope, false))
  } else if (host === 'div') {
    nodes.push(actionButton(ctx, scope, 'cell', 'canvas.scopeToolbarAddBlock', true))
    nodes.push(contentMenu(ctx, scope, false))
    // 只有第一层布局容器能再加子布局容器；第二层由目标解析拒绝，这里不露出入口
    if (s.resolveScopeAddTarget(scope, 'div').target) {
      nodes.push(actionButton(ctx, scope, 'div', 'canvas.scopeToolbarAddLayout'))
    }
  } else {
    nodes.push(contentMenu(ctx, scope, true))
  }
  return h('div', { class: 'scope-actions', dataset: { scopeActions: '' } }, nodes as never)
}
