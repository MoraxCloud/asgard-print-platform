// 流式列表元素的内容层（对应 Vue 3 轨 的 FlowListElement.vue）。
// 设计台按「一列一格」铺，不预演跨列：画布不运行出纸的跨列测量与分页，
// 预演只能靠估算，画布与出纸就会出现两套栏数（口径见 specs 第八节第 7 项）。
import { trG } from './controls.js'
import {
  DEFAULT_DEMO_DATA,
  MM_PER_PX,
  buildLoopItemContext,
  detectFlowListKey,
  evaluateTemplate,
  resolveDataSource,
  resolveFlowColumns,
  resolveFlowGapX,
  resolveFlowLayoutMode,
  resolveFlowPadding,
  resolveFlowRowHeight,
} from '@worm-print-platform/core/designer'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import { resolveCanvasFontFamily } from '@worm-print-platform/core'
import type { PrintFontDeclaration } from '@worm-print-platform/core'
import { h } from '../core/h'
import type { DesignerStore } from '../core/store'

/** 与 Vue 3 轨 FlowListElement 的 DESIGN_FALLBACK_ITEMS 对应的语言包 key：新拖入的元素也要看得见形状 */
const FLOW_LIST_DEMO_ITEM_KEYS = [
  'flowList.k44', 'flowList.k45', 'flowList.k46', 'flowList.k47',
  'flowList.k48', 'flowList.k49', 'flowList.k50',
]

/** 按当前渲染语言取示例文案（模块加载时不能冻结，否则切语言后仍是旧文案） */
function demoItems(): string[] {
  return FLOW_LIST_DEMO_ITEM_KEYS.map(key => trG(key))
}

function asList(source: unknown): Record<string, any>[] {
  return Array.isArray(source) && source.length > 0 ? source as Record<string, any>[] : []
}

/** 列表源解析，与出纸侧同一序：显式 dataSource → 模板里出现的数组字段 → 记录里第一个数组 → demo 数据 */
function resolveItems(
  el: RuntimeElement,
  template: string,
  record?: Record<string, any>,
): { list: Record<string, any>[]; rawSource?: string } {
  const o = el.options
  const explicit = typeof o.dataSource === 'string' && o.dataSource.trim() ? o.dataSource.trim() : undefined
  const rawSource = explicit ?? detectFlowListKey(template, record)
  if (rawSource) {
    const resolved = resolveDataSource(rawSource, record ?? {})
    if (Array.isArray(resolved.value) && resolved.value.length > 0) {
      return { list: resolved.value as Record<string, any>[], rawSource }
    }
    if (explicit) return { list: [], rawSource: explicit }
  }
  if (record) {
    const key = Object.keys(record).find(k => Array.isArray(record[k]))
    if (key) return { list: asList(record[key]), rawSource: key }
  }
  const demoKey = detectFlowListKey(template, DEFAULT_DEMO_DATA)
  return { list: demoKey ? asList(DEFAULT_DEMO_DATA[demoKey]) : [], rawSource: demoKey }
}

export function flowListCells(el: RuntimeElement, data?: Record<string, any>[]): string[] {
  const o = el.options
  const template = typeof o.formatter === 'string' ? o.formatter : ''
  const record = asList(data)[0]
  const { list, rawSource } = resolveItems(el, template, record)
  if (list.length === 0) return demoItems()
  if (!template) return list.map(item => String(item?.name ?? JSON.stringify(item)))
  const rec = record ?? {}
  return list.map(item => {
    try {
      // 行上下文同时暴露列表前缀与行内字段：前缀必须指向这一项而不是整个数组，
      // 否则 {drugs.name} 会对数组取路径得到空串（与出纸 itemCtx 同形）
      return evaluateTemplate(template, rawSource
        ? buildLoopItemContext(rec, rawSource, item)
        : { ...rec, ...item })
    } catch {
      return template
    }
  })
}

/** 实测高度与模型高度差小于该值（mm）时不回写，避免无意义抖动 */
const HEIGHT_EPSILON_MM = 0.1

function findRealElement(store: DesignerStore, id: string): RuntimeElement | null {
  return (store.templateData.elements as RuntimeElement[]).find(e => e.id === id) ?? null
}

/** 父级元素边框不在内容根节点上，实测容器高度时需补齐上下边框像素 */
function parentBorderPx(root: HTMLElement): number {
  const parent = root.parentElement
  if (!parent?.classList.contains('print-element')) return 0
  const style = getComputedStyle(parent)
  return (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0)
}

/** 动态模式高度自愈：内容实际撑开的高度回写模型，选中框与设计底部才会使用同一尺寸 */
function measureFlowList(store: DesignerStore, elId: string, root: HTMLElement) {
  const heightPx = root.offsetHeight + parentBorderPx(root)
  if (heightPx <= 0) return
  // 异步回调里元素可能已被删除或替换，写回前重新取真实元素，避免写到过期对象
  const real = findRealElement(store, elId)
  if (!real) return
  const heightMm = heightPx * MM_PER_PX
  if (Math.abs(heightMm - (real.options.height ?? 0)) > HEIGHT_EPSILON_MM) {
    real.options.height = Math.round(heightMm * 100) / 100
    store.emit(false)
  }
}

/**
 * 挂载后实测探针：绘制期拿不到 DOM 节点，插入一个注释节点作为「本次绘制的后代」，
 * 下一帧它已连在真实树上（若被更新的绘制替换则 isConnected 为假，直接跳过）。
 */
function measureProbe(store: DesignerStore, elId: string): Node {
  const probe = document.createComment('pd-flowlist-measure')
  requestAnimationFrame(() => {
    if (!probe.isConnected) return
    const root = probe.parentElement
    if (root) measureFlowList(store, elId, root)
  })
  return probe
}

export function renderFlowListElement(
  el: RuntimeElement,
  data?: Record<string, any>[],
  store?: DesignerStore,
  fonts?: readonly PrintFontDeclaration[],
) {
  const o = el.options
  const columns = resolveFlowColumns(o.flowColumns)
  const gapX = resolveFlowGapX(o.flowGapX)
  const rowHeight = resolveFlowRowHeight(o.flowRowHeight)
  const isDynamic = resolveFlowLayoutMode(o.flowLayoutMode) === 'dynamic'
  const padding = resolveFlowPadding(o as unknown as Record<string, unknown>)
  const style: Record<string, string> = {
    display: 'grid',
    gridTemplateColumns: `repeat(${columns},minmax(0,1fr))`,
    columnGap: `${gapX}mm`,
    gridAutoRows: `minmax(${rowHeight}mm,auto)`,
    width: '100%',
    ...(isDynamic
      ? {
          padding: `${padding.top}mm ${padding.right}mm ${padding.bottom}mm ${padding.left}mm`,
          height: 'auto',
          overflow: 'visible',
        }
      : { height: '100%', overflow: 'hidden' }),
    fontSize: `${o.fontSize || 12}pt`,
    fontWeight: o.fontWeight || 'normal',
    color: o.color || '#333',
    boxSizing: 'border-box',
  }
  if (o.fontFamily) style.fontFamily = resolveCanvasFontFamily(String(o.fontFamily), fonts)
  if (o.backgroundColor) style.backgroundColor = String(o.backgroundColor)
  const children = flowListCells(el, data).map(text =>
    h('div', { class: 'print-flow-cell', text }),
  ) as unknown[]
  if (isDynamic && store) children.push(measureProbe(store, el.id))
  return h('div', { class: 'print-flowlist', style }, children)
}
