// 属性分组外壳：DOM 对齐 Vue 3 轨的 property/PropertyGroup.vue
// （.property-group.is-expanded > .group-header > .group-icon/.group-title/.collapse-toggle + .group-content）。
// 单独成文件是为了让表格类分组（shell/table-props.ts）与元素属性分组共用同一展开态口径，
// 避免 property-panel.ts 与 table-props.ts 互相 import 形成循环依赖。
import { h } from '../core/h'
import { iconSvg } from '../core/icons'
import type { El } from '../core/h'
import { tr } from './controls.js'
import type { ShellCtx } from './controls'
import {
  gateGroup, isDefaultHiddenGroupVisible, readGroupExpanded, writeGroupExpanded,
} from './property-search'

/** Vue 3 轨的 PropertyGroup 只映射这三个图标名，其余（Location/Picture/Postcard/Grid/Menu…）落到默认圆点 */
const GROUP_ICON: Record<string, string> = {
  Document: '≡', Brush: '◧', Setting: '⚙',
}

export function group(
  ctx: ShellCtx, key: string, title: string, icon: string, rows: unknown[], defaultExpanded = true,
  headerActions: unknown[] = [], defaultHidden = false,
): El {
  // C 档分组：标题常驻可见，内容默认隐藏；非默认值 / 搜索命中 / 覆盖默认时展开。
  // 展开态持久化仍按 property-group-<key> 口径，与 defaultExpanded 不冲突。
  const expanded = defaultHidden
    ? (readGroupExpanded(key, false) || isDefaultHiddenGroupVisible(ctx, key))
    : readGroupExpanded(key, defaultExpanded)
  const toggleTip = tr(ctx, expanded ? 'propertyGroup.collapseTip' : 'propertyGroup.expandTip', { v0: title })
  const toggle = (): void => {
    writeGroupExpanded(key, !expanded)
    ctx.repaint()
  }
  // Vue 3 轨的分组显隐由 PropertyPanel 的 `v-if="filteredGroups.includes(key)"` 门控，
  // 这里在同一处收口（含搜索门控标记），元素属性与表格分组共用同一口径
  return gateGroup(ctx, key, h('div', {
    class: `property-group${expanded ? ' is-expanded' : ''}`,
    ...(defaultHidden ? { dataset: { defaultHiddenGroup: key } } : {}),
  }, [
    h('div', {
      class: 'group-header',
      onClick: toggle,
    }, [
      h('span', { class: 'group-icon', text: GROUP_ICON[icon] || '•' }),
      h('span', { class: 'group-title', text: title }),
      ...headerActions,
      // 原生 button：Enter/Space 可达；阻止冒泡避免与分组标题点击重复触发折叠
      h('button', {
        type: 'button',
        class: 'collapse-toggle',
        'aria-expanded': expanded ? 'true' : 'false',
        'aria-label': toggleTip,
        dataset: { tip: toggleTip, test: `group-toggle-${key}` },
        onClick: (ev: Event) => { ev.stopPropagation(); toggle() },
        html: iconSvg('ChevronDown', 12, 'chev'),
      }),
    ]),
    // Vue 3 轨的收起态是 v-show：节点常驻只切 display，隐藏分组的字段仍在 DOM 里可被搜索门控
    h('div', {
      class: 'group-content',
      style: expanded ? '' : { display: 'none' },
    }, rows.filter(Boolean)),
  ]))
}

/** 表单壳：Vue 3 轨各分组内容恒为 form.pd-form 且屏蔽回车提交 */
export function pdForm(children: unknown[]): El {
  return h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, children.filter(Boolean))
}
