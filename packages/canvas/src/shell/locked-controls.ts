// 作用域锁定/拒绝写入目标的统一禁用与原因提示，元素页签与规则页签共用。
import { h } from '../core/h'
import type { El } from '../core/h'
import { tr } from './controls'
import type { ShellCtx } from './controls'

/** 锁定目标的属性台：除「锁定」开关外，输入原生禁用、按钮 aria-disabled 可聚焦并给出原因。 */
export function applyLockedControls(node: El, ctx: ShellCtx): void {
  const reason = tr(ctx, 'canvas.scopeLockedChild')
  const lockControl = (control: Element): void => {
    if (control.matches('[data-locked-toggle]')) return
    if (control instanceof HTMLButtonElement) {
      control.setAttribute('aria-disabled', 'true')
      control.title = reason
      control.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopImmediatePropagation() }, true)
    } else if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) {
      control.disabled = true
      control.title = reason
    }
  }
  // selectField 等控件直接返回原生 DOM 节点（不是 El 描述），必须单独遍历
  const walkDom = (root: Node): void => {
    if (!(root instanceof Element)) return
    lockControl(root)
    for (const control of root.querySelectorAll('input,select,textarea,button')) lockControl(control)
  }
  const isEl = (value: unknown): value is El =>
    !!value && typeof value === 'object' && 'tag' in value && 'props' in value && 'children' in value
  const walk = (current: El): void => {
    if (current.tag === 'input' || current.tag === 'select' || current.tag === 'textarea') {
      const dataset = current.props.dataset as Record<string, string> | undefined
      if (!(current.tag === 'input' && dataset?.lockedToggle !== undefined)) {
        current.props.disabled = true
        current.props.title = reason
      }
    } else if (current.tag === 'button') {
      current.props['aria-disabled'] = 'true'
      current.props.title = reason
      current.props.onClick = () => ctx.fire('scope-notice', { key: 'canvas.scopeLockedChild' })
    }
    for (const child of current.children) {
      if (Array.isArray(child)) child.forEach(item => { if (isEl(item)) walk(item); else if (item instanceof Node) walkDom(item) })
      else if (isEl(child)) walk(child)
      else if (child instanceof Node) walkDom(child)
    }
  }
  walk(node)
}

/** 与元素页签一致的锁定原因提示。 */
export function lockedHint(ctx: ShellCtx): El {
  return h('p', { class: 'pd-hint scope-locked-hint', 'data-locked-hint': '', text: tr(ctx, 'canvas.scopeLockedChild') })
}
