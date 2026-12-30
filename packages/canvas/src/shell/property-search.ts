// 属性台搜索：移植 print-Vue 3 轨的 PropertySearch.vue + PropertyPanel.vue 的
// filteredGroups / matchedKeys / searching 门控口径（无框架版）。
// 注册表与命中算法直接走 core 导出（@worm-print-platform/core/designer 的
// PROPERTY_REGISTRY / searchProperties），本文件只做「接线」不重写算法。
//
// 阶段 2 起增加 C 档「默认隐藏 + 按需展开」统一机制：
// · 默认隐藏字段集中在 DEFAULT_HIDDEN 登记，不在各元素分支散落私有 if；
// · 出厂默认值只走 core 的 createDefaultOptions / propertyDefault 单一真源；
// · 0 与 undefined 严格以 === 区分，覆盖态只落在 ShellState，不写模板。
//
// Vue 3 轨侧口径逐条对应：
// · 分组：`v-if="filteredGroups.includes('xxx')"` → 本包用等价的显隐切换（见下）
// · 分组内字段：`v-show="showItem('xxx')"` → 节点留在 DOM，只切 display
// · searching = `!!searchText.trim()`，未搜索时恒显示（C 档字段除外）
//
// 为什么用 display 而不是直接不建节点：Vue 3 轨的 v-show 本身就是保留节点隐藏，
// 且输入过滤词时只做定点 DOM 更新（不整体重绘），中文输入法组合与光标才不会被打断。
import { tr, trG } from './controls.js'
import {
  PROPERTY_REGISTRY, createDefaultOptions, propertyDefault, searchProperties,
} from '@worm-print-platform/core/designer'
import type { ElementType } from '@worm-print-platform/core/designer'
import { h } from '../core/h'
import type { El } from '../core/h'
import type { ShellCtx } from './controls'

const REGISTRY_GROUPS = new Set(PROPERTY_REGISTRY.map(g => g.group))

/** Common 分组 key → 注册表分组 key（表格设置在 canvas 口径里挂在 content 组下） */
const GROUP_ALIAS: Record<string, string> = { 'table-settings': 'content', 'table-structure': 'content' }

/** C 档默认隐藏字段声明：集中登记后各元素类型复用同一套门控与覆盖开关 */
export interface DefaultHiddenField {
  /** 搜索注册表 itemKey（gateItem 的 key） */
  readonly itemKey: string
  /** 所属分组 key（分组内容自动展开与覆盖开关归属） */
  readonly group: string
  /** 当前值读取：从当前选中元素 options 取 */
  readonly readValue: (ctx: ShellCtx) => unknown
  /** 出厂默认值读取：只走 core 单一真源，必须与 undefined 严格区分 */
  readonly factoryDefault: (ctx: ShellCtx) => unknown
}

/** 阶段 3 白名单：旋转 C 档默认隐藏（出厂默认 undefined，显式 0 属自定义值） */
const ROTATE_DEFAULT_HIDDEN: DefaultHiddenField = {
  itemKey: 'ap-rotate',
  group: 'appearance',
  readValue: ctx => ctx.store.selectedElement?.options.rotate,
  factoryDefault: ctx => factoryOptionDefault(ctx, 'rotate'),
}

const DEFAULT_HIDDEN = new Map<string, DefaultHiddenField>([[ROTATE_DEFAULT_HIDDEN.itemKey, ROTATE_DEFAULT_HIDDEN]])

/** 登记 C 档默认隐藏字段，返回注销句柄（注销后恢复此前登记，供单测隔离） */
export function registerDefaultHiddenFields(fields: readonly DefaultHiddenField[]): () => void {
  const previous = fields.map(field => [field.itemKey, DEFAULT_HIDDEN.get(field.itemKey)] as const)
  for (const field of fields) DEFAULT_HIDDEN.set(field.itemKey, field)
  return () => {
    fields.forEach((field, index) => {
      const [key, prev] = previous[index]!
      if (DEFAULT_HIDDEN.get(key) !== field) return
      if (prev) DEFAULT_HIDDEN.set(key, prev)
      else DEFAULT_HIDDEN.delete(key)
    })
  }
}

/** 当前已登记的 C 档字段（只读视图） */
export function defaultHiddenFields(): readonly DefaultHiddenField[] {
  return [...DEFAULT_HIDDEN.values()]
}

/** 从 core 的 createDefaultOptions(type) 取出厂选项；元素类型取当前选中元素，缺省文本 */
export function factoryOptionDefault(ctx: ShellCtx, optionKey: string): unknown {
  const type = (ctx.store.selectedElement?.printElementType?.type ?? 'text') as ElementType
  return Reflect.get(createDefaultOptions(type), optionKey) as unknown
}

/** 出厂默认值：登记字段走其 core 真源读取器，未登记字段回落 core 注册表默认 */
export function factoryDefaultOf(ctx: ShellCtx, itemKey: string): unknown {
  const declared = DEFAULT_HIDDEN.get(itemKey)
  return declared ? declared.factoryDefault(ctx) : propertyDefault(itemKey)?.value
}

/** 与出厂默认值做 === 严格比较；0 与 undefined 是不同状态，禁止用 ?? / || 归并 */
export function isDefaultValue(ctx: ShellCtx, itemKey: string, currentValue: unknown): boolean {
  return currentValue === factoryDefaultOf(ctx, itemKey)
}

/** 非默认值自动可见；默认值仅在「覆盖默认」开启时可见 */
export function isNonDefaultVisible(ctx: ShellCtx, itemKey: string, currentValue: unknown): boolean {
  return !isDefaultValue(ctx, itemKey, currentValue) || isOverrideActive(ctx, itemKey)
}

interface OverrideState {
  readonly scope: string
  readonly keys: Set<string>
}

/** 覆盖态按选中集隔离：整树重建不丢，换选中元素自动重置；不落模板 */
function selectionScope(ctx: ShellCtx): string {
  return JSON.stringify({
    ids: [...ctx.store.selectedIds].sort(),
    nested: ctx.store.nestedSelection ?? null,
  })
}

function overrideState(ctx: ShellCtx): OverrideState {
  const scope = selectionScope(ctx)
  const cur = ctx.state.propOverrides
  if (!cur || cur.scope !== scope) {
    ctx.state.propOverrides = { scope, keys: new Set() }
    return ctx.state.propOverrides
  }
  return cur
}

/** 该字段是否开启了「覆盖默认」 */
export function isOverrideActive(ctx: ShellCtx, itemKey: string): boolean {
  return overrideState(ctx).keys.has(itemKey)
}

/** 切换「覆盖默认」开关（纯 UI 状态，不写模板；调用方负责 repaint） */
export function setOverride(ctx: ShellCtx, itemKey: string, active: boolean): void {
  const keys = overrideState(ctx).keys
  if (active) keys.add(itemKey)
  else keys.delete(itemKey)
}

/** B 档内容内边距行内折叠：gateItem key → 元素 options 键 */
const CONTENT_PADDING_OPTIONS = {
  'cp-top': 'contentPaddingTop',
  'cp-right': 'contentPaddingRight',
  'cp-bottom': 'contentPaddingBottom',
  'cp-left': 'contentPaddingLeft',
} as const

/** 任一内边距显式 > 0 即非默认，自动展开折叠内容（0 与未设同义，按 B 档口径） */
export function hasNonDefaultContentPadding(ctx: ShellCtx): boolean {
  const opts = ctx.store.selectedElement?.options as Record<string, unknown> | undefined
  if (!opts) return false
  return Object.values(CONTENT_PADDING_OPTIONS).some(key => {
    const v = Reflect.get(opts, key)
    return typeof v === 'number' && v > 0
  })
}

/** 搜索命中「内边距」标题或任一 cp-* 字段 */
function isContentPaddingSearchHit(ctx: ShellCtx): boolean {
  const res = propertySearch(ctx.state.propSearch)
  if (!res.searching) return false
  if (Object.keys(CONTENT_PADDING_OPTIONS).some(key => res.keys.has(key))) return true
  const query = (ctx.state.propSearch ?? '').trim().toLowerCase()
  return tr(ctx, 'propertyPanel.contentPaddingDivider').toLowerCase().includes(query)
}

/** B 档折叠态：搜索命中恒展开；手动展开/收起覆盖自动判定；默认按非默认值判定 */
export function isContentPaddingFoldExpanded(ctx: ShellCtx): boolean {
  if (isContentPaddingSearchHit(ctx)) return true
  const manual = ctx.state.contentPaddingFold
  if (manual && manual.scope === selectionScope(ctx)) return manual.open
  return hasNonDefaultContentPadding(ctx)
}

/** 切换 B 档行内折叠态（纯 UI 状态，按选中集隔离，不写模板；调用方负责 repaint） */
export function setContentPaddingFold(ctx: ShellCtx, open: boolean): void {
  ctx.state.contentPaddingFold = { scope: selectionScope(ctx), open }
}

/** 「覆盖默认」逃生舱仅在字段被默认隐藏（非搜索、默认值、未覆盖）时出现 */
export function isOverrideToggleVisible(ctx: ShellCtx, itemKey: string): boolean {
  const declared = DEFAULT_HIDDEN.get(itemKey)
  if (!declared || isOverrideActive(ctx, itemKey)) return false
  if (propertySearch(ctx.state.propSearch).searching) return false
  return isDefaultValue(ctx, itemKey, declared.readValue(ctx))
}

/** 分组内「覆盖默认」开关：对应视觉稿的 C 档逃生舱，文案走 i18n，aria 状态齐全 */
export function renderOverrideToggle(ctx: ShellCtx, groupKey: string, itemKey: string): El {
  const label = tr(ctx, 'propertyTips.overrideDefault')
  const tip = tr(ctx, 'propertyTips.overrideDefaultTip')
  const hint = tr(ctx, 'propertyTips.defaultHiddenHint')
  return h('div', {
    class: 'c-fallback',
    dataset: { overrideKey: itemKey, overrideGroup: groupKey },
    style: isOverrideToggleVisible(ctx, itemKey) ? '' : { display: 'none' },
  }, [
    h('span', { text: hint }),
    h('button', {
      type: 'button',
      class: 'pd-button small',
      'aria-expanded': 'false',
      'aria-pressed': isOverrideActive(ctx, itemKey) ? 'true' : 'false',
      'aria-label': tip,
      title: tip,
      dataset: { tip, test: `override-toggle-${itemKey}` },
      onClick: (ev: Event) => {
        ev.stopPropagation()
        setOverride(ctx, itemKey, true)
        ctx.repaint()
      },
      text: label,
    }),
  ])
}

/** C 档分组内容是否展开：搜索命中 / 任一字段非默认 / 任一字段覆盖默认 */
export function isDefaultHiddenGroupVisible(ctx: ShellCtx, groupKey: string): boolean {
  if (propertySearch(ctx.state.propSearch).searching) return showGroup(ctx, groupKey)
  return defaultHiddenFields().some(field =>
    field.group === groupKey && isNonDefaultVisible(ctx, field.itemKey, field.readValue(ctx)))
}

/** 展开态持久化键 property-group-<key>，与 Vue 3 轨 共用 */
export function readGroupExpanded(key: string, fallback: boolean): boolean {
  try {
    // 显式 window. 前缀：happy-dom 下 localStorage 不挂在 globalThis 上（同 help-modal.ts）
    const raw = window.localStorage.getItem(`property-group-${key}`)
    return raw === null ? fallback : raw === 'true'
  } catch {
    return fallback
  }
}

export function writeGroupExpanded(key: string, value: boolean): void {
  try { window.localStorage.setItem(`property-group-${key}`, String(value)) } catch { /* 隐私模式或存储满，忽略 */ }
}

export interface PropertySearchResult {
  groups: string[]
  keys: Set<string>
  searching: boolean
}

const CACHE = new Map<string, PropertySearchResult>()

/** 命中结果（按关键字缓存：一次重绘要问几十次，避免重复扫描注册表） */
export function propertySearch(text?: string): PropertySearchResult {
  const key = text ?? ''
  let hit = CACHE.get(key)
  if (!hit) {
    const { groups, itemKeys } = searchProperties(key)
    hit = { groups, keys: itemKeys, searching: !!key.trim() }
    CACHE.set(key, hit)
  }
  return hit
}

/** 该分组是否受搜索门控：不在注册表内的分组（行属性/单元格）恒显示 */
export function searchGroupOf(groupKey: string): string {
  const resolved = GROUP_ALIAS[groupKey] ?? groupKey
  return REGISTRY_GROUPS.has(resolved) ? resolved : ''
}

/** 对应 Vue 3 轨 各分组的 `v-if="filteredGroups.includes(key)"` */
export function showGroup(ctx: ShellCtx, groupKey: string): boolean {
  const res = propertySearch(ctx.state.propSearch)
  if (!res.searching) return true
  const g = searchGroupOf(groupKey)
  return !g || res.groups.includes(g)
}

/** 对应 Vue 3 轨 分组内的 `v-show="showItem(key)"`，叠加 C 档默认隐藏门控 */
export function showItem(ctx: ShellCtx, itemKey: string): boolean {
  const res = propertySearch(ctx.state.propSearch)
  // 搜索命中优先：命中的 C 档默认隐藏项强制显示、可编辑
  if (res.searching) return res.keys.has(itemKey)
  const declared = DEFAULT_HIDDEN.get(itemKey)
  return declared ? isNonDefaultVisible(ctx, itemKey, declared.readValue(ctx)) : true
}

/** 合并 display 而不覆盖既有内联样式 */
function withDisplay(node: El, visible: boolean): El {
  const base = (node.props.style ?? {}) as Record<string, string>
  node.props.style = { ...base, display: visible ? '' : 'none' }
  return node
}

/** 字段门控：挂 data-prop-key（供输入时定点更新）+ 按搜索态与 C 档决定显隐 */
export function gateItem(ctx: ShellCtx, itemKey: string, node: El): El {
  const ds = (node.props.dataset ?? {}) as Record<string, string>
  node.props.dataset = { ...ds, propKey: itemKey }
  return withDisplay(node, showItem(ctx, itemKey))
}

/** 分组门控标记：挂 data-prop-group 并给出是否显示 */
export function gateGroup(ctx: ShellCtx, groupKey: string, node: El): El {
  const g = searchGroupOf(groupKey)
  if (!g) return node
  const ds = (node.props.dataset ?? {}) as Record<string, string>
  node.props.dataset = { ...ds, propGroup: g }
  return withDisplay(node, showGroup(ctx, groupKey))
}

/**
 * 定点重放：搜索框输入时只切显隐，不整体重绘；外壳 paint() 末尾同样调用它，
 * 保证重绘后的 DOM 与当前过滤词一致。传入 ctx 时同步重放 C 档默认隐藏门控。
 */
export function applyPropertySearch(root: ParentNode, text?: string, ctx?: ShellCtx): void {
  const res = propertySearch(text)
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-prop-group]'))) {
    const g = searchGroupOf(el.dataset.propGroup ?? '')
    el.style.display = !res.searching || !g || res.groups.includes(g) ? '' : 'none'
  }
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-default-hidden-group]'))) {
    const key = el.dataset.defaultHiddenGroup ?? ''
    const content = el.querySelector<HTMLElement>(':scope > .group-content')
    if (!content) continue
    const expanded = readGroupExpanded(key, false) || (ctx ? isDefaultHiddenGroupVisible(ctx, key) : false)
    el.classList.toggle('is-expanded', expanded)
    content.style.display = expanded ? '' : 'none'
  }
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-fold-key]'))) {
    const expanded = ctx ? isContentPaddingFoldExpanded(ctx) : false
    el.classList.toggle('is-expanded', expanded)
    const title = el.querySelector<HTMLElement>(':scope > .fold-head .pd-divider')?.textContent?.trim() ?? ''
    const tip = ctx
      ? tr(ctx, expanded ? 'propertyGroup.foldCollapseTip' : 'propertyGroup.foldExpandTip', { v0: title })
      : trG(expanded ? 'propertyGroup.foldCollapseTip' : 'propertyGroup.foldExpandTip', { v0: title })
    const toggle = el.querySelector<HTMLElement>(':scope > .fold-head .collapse-toggle')
    if (toggle) {
      toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false')
      toggle.setAttribute('aria-label', tip)
      toggle.dataset.tip = tip
    }
    const body = el.querySelector<HTMLElement>(':scope > .fold-body')
    if (body) body.style.display = expanded ? '' : 'none'
  }
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-prop-key]'))) {
    const key = el.dataset.propKey ?? ''
    const visible = ctx ? showItem(ctx, key) : (!res.searching || res.keys.has(key))
    el.style.display = visible ? '' : 'none'
  }
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-override-key]'))) {
    const key = el.dataset.overrideKey ?? ''
    el.style.display = ctx && isOverrideToggleVisible(ctx, key) ? '' : 'none'
  }
}

/** 搜索框：Vue 3 轨的 PropertySearch.vue 等价物（类名与结构逐字一致） */
export function renderPropertySearch(ctx: ShellCtx): El {
  return h('div', { class: 'property-search' }, [
    h('input', {
      class: 'pd-input',
      type: 'search',
      dataset: { focusKey: 'prop-search' },
      placeholder: tr(ctx, 'propertySearch.k328'),
      'aria-label': tr(ctx, 'propertySearch.k329'),
      value: ctx.state.propSearch ?? '',
      onInput: (ev: Event) => {
        const input = ev.target as HTMLInputElement
        const text = input.value
        ctx.state.propSearch = text
        applyPropertySearch(input.getRootNode() as ParentNode, text, ctx)
      },
    }),
  ])
}
