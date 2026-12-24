// 此处保持旋转矩阵的边界安全，避免后续改动引入偏差 ⁠​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌‌​​​‌​​‌‌‌​‌​​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌​‌‌​‌​‌‌​​​​‌​​‌‌‌​​‌​‌‌​​‌​​​​‌‌​‌​​​‌‌​​​‌‌​​‌‌‌​​​​‌‌​​​‌‌​‌‌​​​‌‌​‌‌​​​​‌​​‌‌​​​​​​‌‌‌​​​​‌‌​​​‌‌​​‌‌​​‌‌​​‌‌​​‌‌​​‌‌‌​​​​​‌‌‌​​‌⁠
// print-core/src/render/pagination-engine.ts
// PRD 4.4 分页算法实现 + 4.5 边界规则
// 同页多锚点让位：第二/第三张可切片锚点（表格 / 动态 flowList）不再钉死设计 top，
// 同列上方内容长高时按「与设计前沿的设计间隙」被实际内容下推，避免叠压。
//
// ⚠️ 修改本文件后必须执行分页强制回归：
//    npm run test:pagination
// 该入口覆盖 core 分页单测 + render 真实 Chromium 集成（含首页表格长高不拆页、续页坐标、表脚/小计、连续纸、多页）。

import { gridSettings } from '../designer/utils/table-grid.js'
import { t as tr } from '../i18n/index.js'
import { formatNumber, getLocale } from '../i18n/index.js'
import type {
  TemplateData,
  TemplateElement,
  MeasuredElement,
  NestedBlockMeasurement,
  PageLayout,
  PageSection,
  FlowRowFragment,
  FlowRowFragmentItem,
  PaginationDiagnostic,
  PaginationDiagnosticCode,
} from './types.js'
import { getPaperDimensions, isContinuousPaper } from './types.js'
import { getRotatedAabb, resolveElementRotation } from './rotation.js'
import { resolveFlowPadding, resolveFlowLayoutMode, resolveFlowRowHeight } from './flow-list.js'
import { resolveContainerPadding, resolveDivAlignOffsetX, resolveDivPaginationMode } from './html-container.js'
import { resolveElementBorder, type ElementBorderCss } from './element-border.js'
import { resolveElementBoxes, resolveElementMargins } from './element-margin.js'
import { pointsToMm } from '../unit-system.js'
import {
  marginShrinksSlice,
  paginatePagedBlock,
  planPagedBlockSlices,
  type PagedBlockAdapter,
  type PagedBlockDecorations,
  type PagedBlockEmitResult,
  type PagedBlockHost,
  type PagedBlockSliceResult,
} from './paged-block.js'

/** 共享内核的 anchor 恒由适配器传入当前元素 */
const asElement = (anchor: unknown): TemplateElement => anchor as TemplateElement
const localizeParams = (params: Record<string, string | number>): Record<string, string | number> =>
  Object.fromEntries(
    Object.entries(params).map(([key, value]) => [
      key,
      typeof value === 'number' ? formatNumber(value, getLocale()) : value,
    ]),
  )

const PAGINATION_DIAGNOSTIC_CODES: ReadonlySet<string> = new Set<PaginationDiagnosticCode>([
  'nested-table.pagination-ignored',
  'nested-table.indirect-split',
  'nested-table.width-overflow',
  'nested-table.row-overflow',
  'nested-table.container-overflow',
  'nested-table.multi-split-row',
])

function isPaginationDiagnosticCode(code: string): code is PaginationDiagnosticCode {
  return PAGINATION_DIAGNOSTIC_CODES.has(code)
}

/** 分页配置读取：options 内优先（前端序列化位置），顶层兼容旧测试/旧数据 */
function paginationOf(el: TemplateElement): { pageable?: boolean; keepWithNext?: boolean } | undefined {
  return el.options?.pagination ?? el.pagination
}

function tablePaginationOf(el: TemplateElement): { enabled?: boolean } | undefined {
  return el.options?.tablePagination ?? el.tablePagination
}

/** 分页安全余量缺省值（mm），PRD 风险缓解项；模板可用 `safetyMargin` 覆盖 */
export const DEFAULT_SAFETY_MARGIN = 2

/** 模板声明的分页安全余量（mm）：非有限值或负数按缺省处理 */
function safetyMarginOf(template: TemplateData): number {
  const v = template.safetyMargin
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : DEFAULT_SAFETY_MARGIN
}

function isTableEl(el: FollowJudgementInput): boolean {
  return el.type === 'table' || el.printElementType?.type === 'table'
}

/** 动态模式流式列表或顶层动态 div：按行分页的可切片元素，不走普通元素的整体/堆叠分页路径 */
function isDynamicFlowListEl(el: FollowJudgementInput): boolean {
  const type = el.type || el.printElementType?.type || 'text'
  if (type === 'flowList') return resolveFlowLayoutMode(el.options?.flowLayoutMode) === 'dynamic'
  if (type === 'div') return resolveDivPaginationMode((el.options as any)?.paginationMode) === 'dynamic'
  return false
}

/** 可切片锚点：表格或动态 flowList（分页锚点、底部重复组判据共用） */
function isSplittableEl(el: FollowJudgementInput): boolean {
  return isTableEl(el) || isDynamicFlowListEl(el)
}

/**
 * 每页重复元素判据：options.repeatOnEveryPage === true 的元素在页眉下方逐页重复，
 * 不参与显式/隐式编组（表格/动态 flowList 为整表/整列表完整重复）。
 */
function isRepeatedEl(el: FollowJudgementInput): boolean {
  return el.options?.fixed !== true && el.options?.repeatOnEveryPage === true
}

/** 固定元素：每页保留首页设计坐标，不参与正文分页结算 */
function isFixedEl(el: FollowJudgementInput): boolean {
  return el.options?.fixed === true
}

function elTypeOf(el: FollowJudgementInput): string {
  return el.type || el.printElementType?.type || 'text'
}

/** 元素的有效旋转角（与渲染端同一判据：table/flowList 排除、码类按 printerDpi 吸附直角） */
function elementRotationOf(el: TemplateElement): number | undefined {
  return resolveElementRotation(elTypeOf(el), el.options)
}

/**
 * 元素的分页结算盒：旋转元素按 AABB（占位高 = 外接盒高，shift = 设计盒顶相对外接盒顶的下沉量），
 * 未旋转退化回设计盒（shift = 0，产物逐字不变）。
 */
interface Settlement {
  height: number
  shift: number
  top: number
  rot: number | undefined
  outerTop: number
  outerBottom: number
  outerHeight: number
}

function rotatedSettlement(
  el: TemplateElement,
  measured: Map<string, MeasuredElement>,
): Settlement {
  const elHeight = measured.get(el.id)?.measuredHeight ?? el.options?.height ?? 0
  const margins = resolveElementMargins(el.options)
  const { border } = resolveElementBoxes({
    left: el.options?.left ?? 0,
    top: el.options?.top ?? 0,
    width: el.options?.width ?? 100,
    height: elHeight,
    ...el.options,
  }, elHeight)
  const rot = elementRotationOf(el)
  const box = rot === undefined ? border : getRotatedAabb(border, elHeight, rot)
  return {
    height: box.height,
    shift: border.top - box.top,
    top: box.top,
    rot,
    outerTop: box.top - margins.top,
    outerBottom: box.top + box.height + margins.bottom,
    outerHeight: Math.max(0, margins.top + box.height + margins.bottom),
  }
}

/**
 * 已落位流式单元的让位记账：实际渲染底（长高后的真实下缘）与设计底（设计坐标系的下缘）。
 * 同页后续可切片锚点据此判定是否需要被下推（见 anchorLandingTop）。
 */
interface FlowUnitRecord {
  x0: number
  x1: number
  renderBottom: number
  designBottom: number
}

/**
 * 元素的横向结算盒（mm，设计坐标）：旋转元素取外接盒左右缘，未旋转取设计盒。
 * 表格按列宽和（缺列宽时退回元素宽）。
 */
function horizontalExtent(
  el: TemplateElement,
  measured: Map<string, MeasuredElement>,
): { left: number; width: number } {
  const cols = el.options?.tableColWidths ?? []
  const designWidth = isTableEl(el) && cols.length > 0
    ? cols.reduce((sum: number, w: number) => sum + w, 0)
    : (el.options?.width ?? 0)
  const height = measured.get(el.id)?.measuredHeight ?? el.options?.height ?? 0
  const { border } = resolveElementBoxes({
    ...el.options,
    left: el.options?.left ?? 0,
    top: el.options?.top ?? 0,
    width: designWidth,
    height,
  }, height)
  const rot = elementRotationOf(el)
  if (rot === undefined) return { left: border.left, width: border.width }
  const aabb = getRotatedAabb(border, height, rot)
  return { left: aabb.left, width: aabb.width }
}

/**
 * 表格设计底部（mm）= 设计 top + 设计高度。
 * 设计高度取 max(options.height, tableRows 行高之和)：
 * - options.height 是设计器实测回写的渲染高度（用户在画布上所见并据此对齐下方元素的底部），
 *   为相对布局偏移的忠实基准；
 * - tableRows 行高之和是 min-height 语义下表格实际渲染的物理下界，
 *   当 options.height 缺失或被低估时兜底，避免下方元素偏移算成负值反向叠压表格。
 */
export function tableDesignBottom(el: FollowJudgementInput): number {
  const opts = el.options ?? {}
  const top = opts.top ?? 0
  const rows: Array<{ height?: number }> = opts.tableRows ?? []
  const rowSum = rows.reduce((s, r) => s + (r.height ?? 0), 0)
  const designHeight = Math.max(opts.height ?? 0, rowSum)
  return top + resolveElementMargins(opts).top + designHeight
}

/**
 * 可切片锚点的设计底部（mm）：表格走 tableDesignBottom 原算法；
 * 动态 flowList 无 tableRows 可推，只有画布实测回写的设计高度（options.height 自愈值），
 * 没有可靠实测值时以该配置高度兜底。
 */
export function splittableDesignBottom(el: FollowJudgementInput): number {
  if (isDynamicFlowListEl(el)) {
    const opts = el.options ?? {}
    return (opts.top ?? 0) + resolveElementMargins(opts).top + Math.max(opts.height ?? 0, 0)
  }
  return tableDesignBottom(el)
}

/**
 * @deprecated 跟随区机制已移除（表格尾元素改为按设计坐标保留）。
 * 该入口仅为下游编译兼容保留到下一个 major 版本：现实现恒返回空集合，
 * 调用方不应再依据返回值做旋转/编组判定，需要分页归属请读 `paginate` 的产物。
 */
export function collectFollowMemberIds<E extends { id?: string }>(
  _elements: readonly E[],
): Set<string> {
  return new Set<string>()
}

/**
 * 分页几何判据所需的最小元素信息：内部只读这些字段。
 * 对外入口按 `E extends { id: string }` 收，core 的 TemplateElement、canvas 的 PrintElementData、
 * 宿主运行时的 RuntimeElement 都能直接传入，宿主侧不需要任何断言。
 */
export interface FollowJudgementInput {
  id: string
  type?: string
  options?: Record<string, any>
  printElementType?: { type: string }
}

/** 画布层序比较：top → zIndex（缺省按 0）→ 原数组序（第三键保证层叠关系确定一致） */
function compareCanvasOrder(orderIndex: Map<string, number>) {
  return (a: FollowJudgementInput, b: FollowJudgementInput): number => {
    const topA = a.options?.top ?? 0
    const topB = b.options?.top ?? 0
    if (topA !== topB) return topA - topB
    const zA = a.options?.zIndex ?? 0
    const zB = b.options?.zIndex ?? 0
    if (zA !== zB) return zA - zB
    return (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0)
  }
}

// ─── 分页单元（堆叠组 / 显式编组） ───

/**
 * 分页单元：一组必须同页、且纵向只按并集占用一次版面的非表格元素。
 * - 显式来源：options.groupId 相同（用户编组），强绑定；
 * - 隐式来源：纵向区间相交（堆叠/并排重叠），避免重复扣高与被拆到不同页。
 * anchorId 为主遍历序中最先遇到的成员（即 top 最小者），仅在该成员处统一分页。
 */
interface PaginationUnit {
  anchorId: string
  ids: string[]
  /** 组内含 pageable:false 元素时整组锁定首页（编组可能跨越可分页性设置） */
  forceFirstPage: boolean
  /** 组内成员横向占用并集（mm）：纵向预算按列记账的依据 */
  band: [number, number]
}

/** 元素纵向占用：设计高度与实测高度取大（长文本溢出由实测高度兜底） */
function effectiveHeight(el: TemplateElement, measured: Map<string, MeasuredElement>): number {
  return Math.max(el.options?.height ?? 0, measured.get(el.id)?.measuredHeight ?? 0)
}

/**
 * 元素横向占用区间（mm）：[left, left + width]。
 * 缺省宽度取 100，与渲染端 `opts.width ?? 100` 同口径，避免记账比实际出纸窄。
 *
 * vline 特殊处理：实际渲染为 width:0 + border-left，视觉横向占用 = borderWidth（pt → mm），
 * 而非画布编辑盒的 options.width——否则与横向不相交的表格会被误判为同列、挤占版面（Gitee #IKQSRG）。
 */
function geometryInput(el: TemplateElement): Record<string, unknown> {
  const o = el.options ?? {}
  const type = el.type || el.printElementType?.type || 'text'
  if (type !== 'vline') return { width: 100, ...o }
  const borderWidthPt = o.borderWidth ?? 0.75
  const halfW = pointsToMm(borderWidthPt) / 2 + 0.05
  return { ...o, left: (o.left ?? 0) - halfW, width: halfW * 2 }
}

function marginXRange(el: TemplateElement): [number, number] {
  const box = resolveElementBoxes(geometryInput(el)).margin
  return [box.left, box.right]
}

function borderXRange(el: TemplateElement): [number, number] {
  const box = resolveElementBoxes(geometryInput(el)).border
  return [box.left, box.right]
}

/** 横向区间是否相交（边相切不算，与纵向簇口径一致） */
function xIntersects(a: [number, number], b: [number, number]): boolean {
  return a[0] < b[1] && b[0] < a[1]
}

/** 两个横向区间的并集范围 */
function xUnion(a: [number, number], b: [number, number]): [number, number] {
  return [Math.min(a[0], b[0]), Math.max(a[1], b[1])]
}

/**
 * 构建分页单元映射（elementId → 所属单元）。
 * 隐式聚类要求横向与纵向区间同时相交：互不相交的元素在纸面上各占一列，
 * 不必整组同页，也不该互相占用纵向版面（Gitee #IKOUJI）。
 * 边相切（top 恰等于上一元素底边、或 x 恰相接）不算重叠，保持顺序流式排布结果不变。
 */
function buildPaginationUnits(
  sorted: TemplateElement[],
  measured: Map<string, MeasuredElement>,
  groupMap: Map<string, TemplateElement[]>,
): Map<string, PaginationUnit> {
  const unitOf = new Map<string, PaginationUnit>()

  // 显式编组
  for (const members of groupMap.values()) {
    if (members.length < 2) continue
    const unit: PaginationUnit = {
      anchorId: members[0]!.id,
      ids: members.map(m => m.id),
      forceFirstPage: members.some(m => paginationOf(m)?.pageable === false),
      band: members.map(marginXRange).reduce(xUnion),
    }
    for (const m of members) unitOf.set(m.id, unit)
  }

  // 隐式纵向重叠聚类：并查集（DSU），仅纳入可分页、非表格、未显式编组的元素。
  // 动态流式列表按行切片，不参与整组同页的堆叠聚类，避免同一高度被两处重复记账。
  const eligible = sorted.filter(
    el => !isTableEl(el) && !isDynamicFlowListEl(el) && !el.options?.groupId
      && paginationOf(el)?.pageable !== false,
  )
  const parent = new Map<string, string>()
  eligible.forEach(el => parent.set(el.id, el.id))
  const find = (id: string): string => {
    let root = id
    while (parent.get(root) !== root) root = parent.get(root)!
    // 路径压缩
    let cur = id
    while (parent.get(cur) !== root) {
      const next = parent.get(cur)!
      parent.set(cur, root)
      cur = next
    }
    return root
  }
  const union = (a: string, b: string): void => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent.set(rb, ra)
  }

  // 扫描线：仅与仍可能相交（bottom > 当前 top）且横向相交的活跃元素做合并
  const active: Array<{ id: string; top: number; bottom: number; x: [number, number] }> = []
  const borderBox = (el: TemplateElement) => resolveElementBoxes({
    width: 100,
    ...el.options,
    height: effectiveHeight(el, measured),
  }, effectiveHeight(el, measured)).border
  const borderOrdered = [...eligible].sort((a, b) => borderBox(a).top - borderBox(b).top)
  for (const el of borderOrdered) {
    const box = borderBox(el)
    const top = box.top
    // 淘汰底边已在当前 top 之上（含相切）的区间
    for (let i = active.length - 1; i >= 0; i--) {
      if (active[i]!.bottom <= top) active.splice(i, 1)
    }
    const bottom = box.bottom
    const x = borderXRange(el)
    for (const a of active) {
      if (a.bottom > top && xIntersects(a.x, x)) union(el.id, a.id)
    }
    active.push({ id: el.id, top, bottom, x })
  }

  // 收集 size≥2 的连通簇，保持 sorted 顺序，锚点为簇内首个元素
  const eligibleById = new Map(eligible.map(e => [e.id, e] as const))
  const clusters = new Map<string, string[]>()
  for (const el of eligible) {
    const root = find(el.id)
    const arr = clusters.get(root)
    if (arr) arr.push(el.id)
    else clusters.set(root, [el.id])
  }
  for (const ids of clusters.values()) {
    if (ids.length < 2) continue
    const unit: PaginationUnit = {
      anchorId: ids[0]!,
      ids,
      forceFirstPage: false,
      band: ids.map(id => marginXRange(eligibleById.get(id)!)).reduce(xUnion),
    }
    for (const id of ids) unitOf.set(id, unit)
  }

  return unitOf
}

// ─── 公共 API ───

/**
 * 基于测量结果执行分页计算，返回每页的布局方案。
 *
 * 算法流程：
 * 1. 计算页面可用高度（contentHeight / availableHeight）
 * 2. 按 Y 坐标顺序遍历内容区元素
 * 3. 表格：逐行切片；非表格：元素级不拆分
 * 4. 处理 keepWithNext、单行超高、锚点尾元素等边界
 */
export function paginate(
  template: TemplateData,
  measuredElements: Map<string, MeasuredElement>,
): PageLayout[] {
  const paper = getPaperDimensions(template)
  const { top: mt, bottom: mb } = template.margins
  const safetyMargin = safetyMarginOf(template)
  const headerH = template.header?.height ?? 0
  const footerH = template.footer?.height ?? 0

  // PRD 4.3: contentHeight = paperHeight - marginTop - marginBottom - headerHeight - footerHeight
  const continuous = isContinuousPaper(template)
  // 连续纸：内容高视为无限，单页承载全部（实际纸高由浏览器探针 + composeContinuousHeight 推导）
  const contentHeight = continuous
    ? Number.POSITIVE_INFINITY
    : paper.height - mt - mb - headerH - footerH
  if (!continuous && contentHeight <= 0) {
    throw new Error(
      tr('diagnostic.pagination.insufficientHeight', { paper: paper.height, margins: mt + mb, header: headerH, footer: footerH }),
    )
  }

  // 元素在模板数组中的原始下标：无 zIndex 时作为层序兜底，与画布 DOM 序保持一致
  const orderIndex = new Map<string, number>()
  template.elements.forEach((e, idx) => orderIndex.set(e.id, idx))

  // 排序：top → zIndex（缺省按 0）→ 原数组序
  const sorted = [...template.elements].sort(compareCanvasOrder(orderIndex))

  // 每页重复元素分流：
  // - 顶部重复组：默认语义，首页保持设计布局，续页从重复区之后起排；
  // - 底部重复组：位于分页锚点（表格 / 动态 flowList）设计底边之下时，作为底部保留区，
  //   其上方到页底的整段高度从可用高度中扣除，表格停在它上方，而不是被推到它下面。
  const repeatedSorted = sorted.filter(isRepeatedEl)
  const fixedSorted = sorted.filter(isFixedEl)
  const flowSorted = sorted.filter(el => !isRepeatedEl(el) && !isFixedEl(el))

  const extentOf = (elements: TemplateElement[]) => elements.reduce((extent, el) => {
    const settle = rotatedSettlement(el, measuredElements)
    return {
      minTop: Math.min(extent.minTop, settle.outerTop),
      maxBottom: Math.max(extent.maxBottom, settle.outerBottom),
    }
  }, { minTop: Number.POSITIVE_INFINITY, maxBottom: Number.NEGATIVE_INFINITY })

  // 分页锚点设计底边：取所有可切片锚点中最靠下的一个，位于其下方的 repeat 视为底部重复组
  const paginatingBottom = flowSorted
    .filter(isSplittableEl)
    .reduce((bottom, el) => Math.max(bottom, splittableDesignBottom(el)), Number.NEGATIVE_INFINITY)
  const hasPaginatingAnchor = Number.isFinite(paginatingBottom)
  const bottomRepeated = hasPaginatingAnchor
    // 必须严格低于锚点设计底边；与表格同 top 的重复元素仍按顶部重复组处理（存量行为）
    ? repeatedSorted.filter(el => (el.options?.top ?? 0) > paginatingBottom)
    : []
  const bottomRepeatedIds = new Set(bottomRepeated.map(el => el.id))
  const topRepeated = repeatedSorted.filter(el => !bottomRepeatedIds.has(el.id))

  const topExtent = extentOf(topRepeated)
  const hasRepeatArea = !continuous && topRepeated.length > 0
  const repeatStart = hasRepeatArea ? topExtent.minTop : 0
  const repeatBottom = hasRepeatArea ? Math.max(0, topExtent.maxBottom - repeatStart) : 0

  const bottomExtent = extentOf(bottomRepeated)
  const hasBottomRepeatArea = !continuous && bottomRepeated.length > 0
  const bottomRepeatStart = hasBottomRepeatArea ? bottomExtent.minTop : 0
  // 底部保留区 = 底部重复组顶边到内容区底边，保证表格停在重复组上方
  const bottomReserve = hasBottomRepeatArea ? Math.max(0, contentHeight - bottomRepeatStart) : 0

  // 显式编组（options.groupId）的非表格成员：强绑定，整组同页
  const explicitGroupIds = new Set<string>()
  const groupMap = new Map<string, TemplateElement[]>()
  for (const el of flowSorted) {
    if (isSplittableEl(el)) continue
    const gid = el.options?.groupId
    if (!gid) continue
    explicitGroupIds.add(el.id)
    const arr = groupMap.get(gid)
    if (arr) arr.push(el)
    else groupMap.set(gid, [el])
  }

  const elById = new Map<string, TemplateElement>()
  for (const el of sorted) elById.set(el.id, el)

  // 分页单元：显式编组 + 隐式纵向重叠聚类，成员整组同页、纵向只扣一次并集高度
  const unitOf = buildPaginationUnits(flowSorted, measuredElements, groupMap)

  const pages: PageLayout[] = []
  let currentPage: PageSection[] = []
  /**
   * 本页已占版面（mm）：二维占用预算的记账单位。
   * 换页判定看「该元素横向所在列已占的高度合计」，不再把整页所有元素的高度累加——
   * 横向互不相交的元素各占一列，不互相挤纵向版面（Gitee #IKOUJI 主因）。
   * 同列内仍沿用既有口径：按内容高度合计扣减（设计坐标间隙不计入，
   * 底边越过纸面时留本页并标 overflow，由上层阻断，此契约不变）。
   */
  let occupied: Array<{ x0: number; x1: number; height: number }> = []
  // 本页已落位流式单元（同页多锚点让位用）：实际渲染底与设计底（mm），换页随 occupied 一并清零。
  // 设计底是锚点设计 top 在设计坐标系里所参照的「前沿」；渲染底是该单元长高后的真实下缘。
  let flowUnits: FlowUnitRecord[] = []
  // 是否已发生换页：首页保留正文相对设计坐标，续页按本列已占高度流式排布
  let pageBroken = false

  /**
   * 当前页完整可用高度：
   * - 首页保持原预算，续页再扣除顶部重复区；
   * - 底部重复组作为底部保留区，在每一页都扣除（从组顶边到内容区底边）；
   * - 页眉/页脚已进入 contentHeight。
   */
  function fullPageHeight(): number {
    return contentHeight - safetyMargin
      - (pageBroken ? repeatBottom : 0)
      - bottomReserve
  }

  /** 某横向区间在本列已占的高度合计（mm）；横向相切不算同列 */
  function depthIn(x: [number, number]): number {
    let used = 0
    for (const r of occupied) {
      if (xIntersects(x, [r.x0, r.x1])) used += r.height
    }
    return Math.max(0, used)
  }

  /** 记录一个已落位的流式单元（锚点组 / 普通元素 / 编组），供同页后续锚点让位判定 */
  function recordFlowUnit(x: [number, number], renderBottom: number, designBottom: number): void {
    flowUnits.push({ x0: x[0], x1: x[1], renderBottom, designBottom })
  }

  /** 本列流式前沿：与锚点横向相交的已落位单元中，实际渲染底最深者（并列取后落位者） */
  function flowFrontier(x: [number, number]): FlowUnitRecord | undefined {
    let best: FlowUnitRecord | undefined
    for (const u of flowUnits) {
      if (!xIntersects(x, [u.x0, u.x1])) continue
      if (!best || u.renderBottom >= best.renderBottom) best = u
    }
    return best
  }

  /**
   * 可切片锚点（表格 / 动态 flowList）的落位（同页多表让位）：
   * 首页不再无条件钉死设计 top——同列上方内容的实际渲染底已越过锚点设计 top 时
   * （第一张表按数据长高把第二/第三张表压住），锚点保持与「设计前沿」的设计间隙，
   * 被实际内容下推；未越界时维持设计 top，WYSIWYG 语义不变。续页沿用列光标。
   * 返回 extra 为需补记本列预算的增量占用：仅推下时为正，等于落位 top 超出前沿
   * 实际渲染底的部分（上方内容的长高已在列预算内，只补记新增间隙，避免双计）。
   */
  function anchorLanding(el: TemplateElement, x: [number, number]): { top: number; extra: number } {
    if (pageBroken) return { top: pageCursorTop(x), extra: 0 }
    const shift = pageShiftById.get(el.id) ?? 0
    const designTop = (el.options?.top ?? 0) + shift
    const frontier = flowFrontier(x)
    if (!frontier || frontier.renderBottom <= designTop) return { top: designTop, extra: 0 }
    // 设计间隙可为负（锚点在设计上就压着上方单元）：按同样深度压过实际内容，忠实设计意图
    const top = Math.max(designTop, frontier.renderBottom + designTop - frontier.designBottom)
    return { top, extra: Math.max(0, top - frontier.renderBottom) }
  }

  /** 某横向区间的剩余可用高度（mm） */
  function remainingIn(x: [number, number]): number {
    return fullPageHeight() - depthIn(x)
  }

  /**
   * depthIn(x) 是否被「横向并排、互不相交的多列」虚增（Gitee #IKVLU4）。
   * depthIn 把与 x 相交的已占记录高度全部累加（sum），前提是它们同列纵向堆叠；
   * 但一个横跨多列的宽元素会同时与若干互不相交的列相交（如左侧文字 + 右侧二维码
   * 并排），此时累加出的深度远大于任一列真实前沿，属虚假预算。
   * 若相交记录中存在横向互不相交的两条，即判定为这种情形。
   */
  function inflatedByDisjointColumns(x: [number, number]): boolean {
    const hits = occupied.filter(r => xIntersects(x, [r.x0, r.x1]))
    for (let i = 0; i < hits.length; i++) {
      for (let j = i + 1; j < hits.length; j++) {
        if (!xIntersects([hits[i]!.x0, hits[i]!.x1], [hits[j]!.x0, hits[j]!.x1])) return true
      }
    }
    return false
  }

  /** 记下一块本列已占版面 */
  function occupy(x: [number, number], height: number): void {
    occupied.push({ x0: x[0], x1: x[1], height })
  }

  /** 本节定位 top：首页使用设计坐标，续页从重复区下方的本列光标起排 */
  function sectionTop(el: TemplateElement, x: [number, number] = marginXRange(el)): number {
    return pageBroken ? pageCursorTop(x) : (el.options?.top ?? 0)
  }

  /**
   * 换页后的流式光标：重复区域底边 + 本列已占内容高度。
   * 修复：此前一律用全页累加的光标，与自身横向不相交的元素会被别列高度推走，
   * 且表格切片之后的元素/编组会叠压在表格上。
   */
  function pageCursorTop(x: [number, number]): number {
    return (pageBroken ? repeatBottom : 0) + depthIn(x)
  }

  /**
   * designTailIds：设计上位于锚点下方、且能完整落在内容区内的普通元素/编组。
   * 续页上，与锚点横向相交的尾元素贴合锚点末片实底并保持设计间隙；
   * 不相交的尾元素仍按设计 top 落位（避免不同列的页底签名被拉走）。
   * anchorTailIds：与锚点横向相交的子集；只有这些元素会触发表格末片的行组回退与实底贴合。
   * fixed / repeatOnEveryPage 已被 flowSorted 排除，天然不参与这两个集合。
   */
  const anchorTailIds = new Map<string, Set<string>>()
  const designTailIds = new Set<string>()
  /**
   * 首页表格长高时，整段后续内容的统一下推位移（id → mm）。
   * 只记录本次分页内已经判定安全的位移；续页与放不下的场景仍走末页预检回退行组。
   */
  const pageShiftById = new Map<string, number>()
  /**
   * 锚点收尾时的页内实底（mm）与所在页序号：跨页表格末片行数较少时，
   * 其实际底边高于按整表设计高度推出的设计底边；尾元素据此贴合实底，避免留下大段空白。
   */
  const anchorRenderedBottom = new Map<string, { page: number; bottom: number }>()
  const flowIndex = new Map(flowSorted.map((el, index) => [el.id, index]))
  for (const anchor of flowSorted) {
    if (!isSplittableEl(anchor)) continue
    const anchorBottom = splittableDesignBottom(anchor) + resolveElementMargins(anchor.options).bottom
    const band = marginXRange(anchor)
    const anchorIdx = flowIndex.get(anchor.id) ?? 0
    const tails = new Set<string>()
    const seen = new Set<string>()
    for (let j = anchorIdx + 1; j < flowSorted.length; j++) {
      const next = flowSorted[j]!
      // 尾元素只归属于「上方最近的分页锚点」；遇到下一个锚点即结束本段，
      // 避免把后续表格下方的元素误算到当前表格的末页预检里。
      if (isSplittableEl(next)) break
      if (paginationOf(next)?.pageable === false) continue
      const unit = unitOf.get(next.id)
      const key = unit?.anchorId ?? next.id
      if (seen.has(key)) continue
      seen.add(key)
      const members = unit
        ? unit.ids.map(id => elById.get(id)).filter((m): m is TemplateElement => !!m)
        : [next]
      const unitBand = unit?.band ?? marginXRange(next)
      let minTop = Number.POSITIVE_INFINITY
      let maxBottom = Number.NEGATIVE_INFINITY
      for (const m of members) {
        minTop = Math.min(minTop, m.options?.top ?? 0)
        maxBottom = Math.max(maxBottom, rotatedSettlement(m, measuredElements).outerBottom)
      }
      if (minTop < anchorBottom - 0.01) continue
      if (maxBottom > contentHeight + 0.01) continue
      for (const m of members) designTailIds.add(m.id)
      if (xIntersects(band, unitBand)) {
        for (const m of members) tails.add(m.id)
      }
    }
    if (tails.size > 0) anchorTailIds.set(anchor.id, tails)
  }
  /** 尾元素 id → 归属锚点 id（与 anchorTailIds 互逆；尾元素只归属上方最近的锚点） */
  const tailAnchorOf = new Map<string, string>()
  for (const [anchorId, ids] of anchorTailIds) {
    for (const id of ids) tailAnchorOf.set(id, anchorId)
  }

  /** 锚点尾元素的最小设计 top（含已登记的首屏统一下推）；无尾元素时返回 +∞ */
  function tailTopFor(el: TemplateElement): number {
    const ids = anchorTailIds.get(el.id)
    if (!ids) return Number.POSITIVE_INFINITY
    let top = Number.POSITIVE_INFINITY
    for (const id of ids) {
      const m = elById.get(id)
      if (m) {
        const shift = pageBroken ? 0 : (pageShiftById.get(id) ?? 0)
        top = Math.min(top, (m.options?.top ?? 0) + shift)
      }
    }
    return top
  }

  /**
   * 首页锚点长高后，把设计上位于锚点下方、横向相交的整段内容统一下推 delta，
   * 保持设计间隙与整页 WYSIWYG；超出内容区或底部保留区时返回 false。
   * 续页仍沿用「设计坐标 + 末页预检」契约，不在此处下推。
   */
  function planSuffixShift(anchor: TemplateElement, delta: number): boolean {
    if (pageBroken || delta <= 0) return false
    const anchorBottom = splittableDesignBottom(anchor) + resolveElementMargins(anchor.options).bottom
    const band = marginXRange(anchor)
    const shiftedIds: string[] = []
    const anchorIdx = flowIndex.get(anchor.id) ?? -1
    for (let j = anchorIdx + 1; j < flowSorted.length; j++) {
      const next = flowSorted[j]!
      if (!xIntersects(marginXRange(next), band)) continue
      // 不参与分页的元素保持设计坐标，不纳入整页下推
      if (paginationOf(next)?.pageable === false) continue
      const settle = rotatedSettlement(next, measuredElements)
      if (settle.outerTop < anchorBottom - 0.01) continue
      const current = pageShiftById.get(next.id) ?? 0
      if (settle.outerBottom + current + delta > contentHeight - bottomReserve + 0.01) return false
      shiftedIds.push(next.id)
    }
    for (const id of shiftedIds) pageShiftById.set(id, (pageShiftById.get(id) ?? 0) + delta)
    return true
  }

  /**
   * 表格已跨页时，把本锚点后续尾元素整体下推到表格实际底部（保持彼此设计间隙）。
   * 全部尾元素都能完整落在本页内容区才生效；否则返回 false，交回末尾行组回退口径。
   * 位移按 +∞ 页内 top 的增量登记，续页按各自流式落位后再叠加，避免贴住页首的尾元素被顶出页首。
   */
  function dropTailBelow(anchor: TemplateElement, tableBottom: number): boolean {
    const anchorBottom = splittableDesignBottom(anchor) + resolveElementMargins(anchor.options).bottom
    const suffix = flowSorted.slice((flowIndex.get(anchor.id) ?? 0) + 1)
    const tails: Array<{ ids: string[]; minTop: number }> = []
    const seen = new Set<string>()
    for (const next of suffix) {
      if (isSplittableEl(next)) break
      if (paginationOf(next)?.pageable === false) continue
      const unit = unitOf.get(next.id)
      const key = unit?.anchorId ?? next.id
      if (seen.has(key)) continue
      seen.add(key)
      const members = unit
        ? unit.ids.map(id => elById.get(id)).filter((m): m is TemplateElement => !!m)
        : [next]
      const minTop = Math.min(...members.map(m => rotatedSettlement(m, measuredElements).outerTop))
      const maxBottom = Math.max(...members.map(m => rotatedSettlement(m, measuredElements).outerBottom))
      if (maxBottom + tableBottom - anchorBottom > contentHeight - bottomReserve + 0.01) return false
      tails.push({ ids: members.map(m => m.id), minTop })
    }
    if (tails.length === 0) return false
    const firstTop = Math.min(...tails.map(t => t.minTop))
    for (const t of tails) {
      const delta = tableBottom - firstTop
      for (const id of t.ids) pageShiftById.set(id, delta)
    }
    return true
  }

  /**
   * 当前页是否含「会被纸面裁掉」的内容。
   * 只按物理边界（contentHeight）判定，不看分页预算里的安全余量——安全余量只用于
   * 决定要不要换页，内容贴着纸边排仍是合法排版，不该被上层（拼版）阻断。
   */
  let overflowOnCurrent = false

  /** 本页累积的旋转顶越界警告（页首裁切是分页引擎修不了的问题，只能提示作者调整） */
  let pendingWarnings: string[] = []
  /** 本页结构化分页诊断：与 pendingWarnings 同源，warnings 同步字符串保持兼容 */
  let pendingDiagnostics: PaginationDiagnostic[] = []

  /** 写入分页诊断：新诊断码同时产出结构化条目与兼容字符串 */
  function warn(
    code: string,
    params: Record<string, string | number>,
    extra?: { elementId?: string; blockKey?: string },
  ): void {
    const message = tr(code, localizeParams(params))
    pendingWarnings.push(message)
    if (isPaginationDiagnosticCode(code)) {
      pendingDiagnostics.push({
        code,
        level: 'warning',
        ...(extra?.elementId ? { elementId: extra.elementId } : {}),
        ...(extra?.blockKey ? { blockKey: extra.blockKey } : {}),
        message,
        params,
      })
    }
  }

  /** 旋转元素外接盒顶越过页首时记一条专条警告（amount 为被裁掉的 mm 数） */
  function noteTopWarning(el: TemplateElement, rot: number, amount: number): void {
    if (amount <= 0) return
    pendingWarnings.push(
      tr('diagnostic.pagination.overflowTop', { id: el.id, rot, amount: formatNumber(Math.round(amount * 100) / 100, getLocale()) }),
    )
  }

  /** 收下当前页（带溢出标记） */
  function pushPage(): void {
    const hasDiag = pendingDiagnostics.length > 0
    pages.push(
      overflowOnCurrent || pendingWarnings.length > 0 || hasDiag
        ? {
            pageIndex: pages.length,
            sections: [...currentPage],
            ...(overflowOnCurrent ? { overflow: true } : {}),
            ...(pendingWarnings.length > 0 ? { warnings: [...pendingWarnings] } : {}),
            ...(hasDiag ? { diagnostics: [...pendingDiagnostics] } : {}),
          }
        : { pageIndex: pages.length, sections: [...currentPage] },
    )
  }

  /** 记录裁切风险：内容底部越过内容区就会被纸面裁掉（上层据此阻断，如拼版） */
  function noteOverflow(bottom: number): void {
    if (bottom > contentHeight) overflowOnCurrent = true
  }

  /**
   * 结束当前页，开启新页。
   * 空页不入列：当前页尚无内容时换页没有任何意义，只会产出一张空白纸
   * （典型场景：首个元素/单元就判定放不下）。此时保持本页并沿用设计坐标，
   * 让内容按「空页允许溢出」落在本页，与表格分支同语义。
   * @param overflow 被强制留在本页的内容是否真的超出内容区（会被裁掉）
   */
  function finishPage(overflow = false): void {
    if (currentPage.length === 0) {
      overflowOnCurrent = overflowOnCurrent || overflow
      return
    }
    pushPage()
    currentPage = []
    occupied = []
    flowUnits = []
    pageBroken = true
    overflowOnCurrent = false
    pendingWarnings = []
    pendingDiagnostics = []
  }

  // ── 遍历元素 ──
  let i = 0
  while (i < flowSorted.length) {
    const el = flowSorted[i]


    const unit = unitOf.get(el.id)

    // 堆叠/编组单元的非锚点成员：已在锚点处分页，跳过
    if (unit && unit.anchorId !== el.id) {
      i++
      continue
    }

    // 不参与分页的元素：始终放在第一页（含强制首页的整个编组）
    if (paginationOf(el)?.pageable === false || (unit?.forceFirstPage)) {
      const firstPage = pages[0]
      const firstPageSections = firstPage?.sections ?? currentPage
      const noteFirstPageTopWarning = (target: TemplateElement, rot: number, amount: number): void => {
        if (!firstPage) {
          noteTopWarning(target, rot, amount)
        } else if (amount > 0) {
          firstPage.warnings = [...(firstPage.warnings ?? []),
            tr('diagnostic.pagination.overflowTop', { id: target.id, rot, amount: formatNumber(Math.round(amount * 100) / 100, getLocale()) })]
        }
      }
      if (unit) {
        // 固定首页的编组同样可能含旋转成员：设计坐标落位，外接盒顶越界记警告
        let minTop = Number.POSITIVE_INFINITY
        let maxOuterBottom = Number.NEGATIVE_INFINITY
        let maxDesignBottom = Number.NEGATIVE_INFINITY
        let rotated: { el: TemplateElement; rot: number } | undefined
        for (const id of unit.ids) {
          const m = elById.get(id)
          if (!m) continue
          const s = rotatedSettlement(m, measuredElements)
          minTop = Math.min(minTop, s.top)
          maxOuterBottom = Math.max(maxOuterBottom, s.outerBottom)
          maxDesignBottom = Math.max(
            maxDesignBottom,
            resolveElementBoxes({ width: 0, ...m.options }).margin.bottom,
          )
          if (s.rot !== undefined) rotated = { el: m, rot: s.rot }
        }
        if (rotated) noteFirstPageTopWarning(rotated.el, rotated.rot, -minTop)
        for (const id of unit.ids) {
          firstPageSections.push({ elementId: id, type: 'element', renderTop: (elById.get(id)?.options?.top) ?? 0 })
        }
        // 首页仍在构建时才记入让位前沿（首页已收尾则不会再有锚点落回首页）
        if (!firstPage && maxDesignBottom > Number.NEGATIVE_INFINITY) {
          recordFlowUnit(unit.band, Math.max(maxOuterBottom, 0), maxDesignBottom)
        }
      } else {
        const s = rotatedSettlement(el, measuredElements)
        const designBottom = resolveElementBoxes({ width: 0, ...el.options }).margin.bottom
        if (!firstPage) recordFlowUnit(marginXRange(el), s.outerBottom, designBottom)
        if (s.rot !== undefined) noteFirstPageTopWarning(el, s.rot, -s.top)
        firstPageSections.push({ elementId: el.id, type: 'element', renderTop: el.options?.top ?? 0 })
      }
      // 步进交给循环顶部的「非锚点成员跳过」守卫，无需假设成员在 sorted 中连续
      i++
      continue
    }

    if (isTableEl(el)) {
      i = paginateTable(el, measuredElements, i)
    } else if (isDynamicFlowListEl(el)) {
      i = paginateFlowList(el, measuredElements, i)
    } else if (unit) {
      i = paginateUnit(unit, i)
    } else {
      i = paginateNonTable(el, measuredElements, flowSorted, i)
    }
  }

  // 收尾：最后一页
  if (currentPage.length > 0) {
    pushPage()
  }
  // 空模板至少一页
  if (pages.length === 0) {
    pages.push({ pageIndex: 0, sections: [] })
  }

  // 重复/固定元素合入每页：均不调用 occupy()；
  // - 顶部重复组：首页保留设计位置，续页归一到页眉下方；
  // - 底部重复组：保留设计位置（其上方空间已通过 bottomReserve 从预算扣除）；
  // 排序按完整 sorted 的层序（top → zIndex → 模板数组序）稳定合入，物理越界只告警不换页。
  const sectionRank = new Map(sorted.map((el, index) => [el.id, index]))
  for (const page of pages) {
    // 首页保留设计位置；续页将整组重复元素归一到页眉下方，组内相对间距不变
    const repeatOffset = page.pageIndex > 0 ? -repeatStart : 0
    const repeated = topRepeated.map(el => ({
      elementId: el.id,
      type: 'element' as const,
      renderTop: (el.options?.top ?? 0) + repeatOffset,
    }))
    // 底部重复组不跟随续页上移：它留在设计位置，表格已在它上方停止
    const bottomRepeatedSections = bottomRepeated.map(el => ({
      elementId: el.id,
      type: 'element' as const,
      renderTop: el.options?.top ?? 0,
    }))
    const fixed = fixedSorted.map(el => ({
      elementId: el.id,
      type: 'element' as const,
      renderTop: el.options?.top ?? 0,
    }))
    page.sections = [...page.sections, ...repeated, ...bottomRepeatedSections, ...fixed].sort((a, b) =>
      (sectionRank.get(a.elementId) ?? Number.MAX_SAFE_INTEGER)
      - (sectionRank.get(b.elementId) ?? Number.MAX_SAFE_INTEGER))

    // 重复元素物理告警：连续纸内容高无限，不会触发。
    // 固定元素按浮动/绝对定位模型处理，刻意越界不置 overflow、也不出 overflowTop。
    for (const el of [...topRepeated, ...bottomRepeated]) {
      const settle = rotatedSettlement(el, measuredElements)
      const offset = bottomRepeatedIds.has(el.id) ? 0 : isRepeatedEl(el) ? repeatOffset : 0
      if (settle.outerBottom + offset > contentHeight) page.overflow = true
      if (settle.rot !== undefined && settle.top + offset < 0) {
        const amount = Math.round(-(settle.top + offset) * 100) / 100
        page.warnings = [...(page.warnings ?? []),
          tr('diagnostic.pagination.overflowTop', { id: el.id, rot: settle.rot, amount: formatNumber(amount, getLocale()) })]
      }
    }
  }

  noteHorizontalOverflow()

  return pages

  /**
   * 横向越界告警：分页历来只按纵向记账，元素（含旋转外接盒）超出纸面左右缘时，
   * 出纸被 `.print-page{overflow:hidden}` 裁掉，既不标 overflow 也不出提示。
   * 元素相对纸面的横向起点 = 左边距 + 设计 left（与出纸 CSS 的流内位置同口径）。
   * 只加提示，不改 sections 与 overflow 语义。
   */
  function noteHorizontalOverflow(): void {
    if (continuous) return
    const ml = template.margins.left
    for (const page of pages) {
      const hits: string[] = []
      for (const section of page.sections) {
        const el = elById.get(section.elementId)
        if (!el) continue
        const { left, width } = horizontalExtent(el, measuredElements)
        const xLeft = ml + left
        const rightOver = xLeft + width - paper.width
        const leftOver = -xLeft
        if (rightOver > 0.01) {
          hits.push(tr('diagnostic.pagination.overflowRight', { id: el.id, amount: formatNumber(Math.round(rightOver * 100) / 100, getLocale()) }))
        } else if (leftOver > 0.01) {
          hits.push(tr('diagnostic.pagination.overflowLeft', { id: el.id, amount: formatNumber(Math.round(leftOver * 100) / 100, getLocale()) }))
        }
      }
      if (hits.length > 0) page.warnings = [...(page.warnings ?? []), ...hits]
    }
  }

  // ─── 非表格元素分页（PRD 4.4 非表格分支） ───

  function paginateNonTable(
    el: TemplateElement,
    measured: Map<string, MeasuredElement>,
    sortedList: TemplateElement[],
    idx: number,
  ): number {
    const x = marginXRange(el)
    // 旋转元素按 AABB 结算：占位高与底边都以旋转后外接盒计（未旋转退化回设计盒）
    const settle = rotatedSettlement(el, measured)
    const elHeight = settle.outerHeight
    const designTop = el.options?.top ?? 0
    const isTail = designTailIds.has(el.id)
    // 续页上锚点实际底边低于设计底边（末片行数少）：尾元素贴合实底并保持设计间隙，
    // 而不是按整表设计高度推出的设计 top 落位，避免表格与尾元素之间出现大段空白。
    const anchorId = isTail ? tailAnchorOf.get(el.id) : undefined
    const anchorPageBottom = anchorId ? anchorRenderedBottom.get(anchorId) : undefined
    const followsAnchorBottom = isTail && pageBroken
      && !!anchorPageBottom && anchorPageBottom.page === pages.length
    const anchorBottomDelta = followsAnchorBottom
      ? anchorPageBottom!.bottom
        - splittableDesignBottom(elById.get(anchorId!)!)
        - resolveElementMargins(elById.get(anchorId!)!.options).bottom
      : 0
    const keepDesignTop = isTail && !followsAnchorBottom
      && settle.outerBottom <= contentHeight + 0.01
      && (!pageBroken || designTop >= repeatBottom - 0.01)
    // 分页位移：首页为 planSuffixShift 的整体下推量；续页为表格顺排尾元素（dropTailBelow）的增量
    const pageShift = pageShiftById.get(el.id) ?? 0
    const renderTopOf = () => (followsAnchorBottom
      ? designTop + anchorBottomDelta
      : pageBroken && !keepDesignTop
        ? sectionTop(el, x) + settle.shift + pageShift
        : designTop + pageShift)

    /** 锚点尾元素在续页按「末片实底 + 设计间隙」落位；其余元素沿用续页光标流式排布。
     *  settle.top/height 均为设计坐标：页内坐标 = settle.top + (renderTop − 设计 top) 的整体平移 */
    const place = (): void => {
      const renderTop = renderTopOf()
      const delta = renderTop - designTop
      noteOverflow(settle.outerBottom + delta)
      if (settle.rot !== undefined) {
        noteTopWarning(el, settle.rot, -(settle.top + delta))
      }
      currentPage.push({ elementId: el.id, type: 'element', renderTop })
      // 续页按设计坐标落位时，列占用要记到元素实际底边，而不是只加元素高度；
      // 否则后续锚点会把设计留白当成可用空间，叠到该元素上。
      const depthBefore = depthIn(x)
      const occupyHeight = keepDesignTop && pageBroken
        ? Math.max(elHeight, renderTop + settle.outerHeight - repeatBottom - depthBefore)
        : elHeight
      occupy(x, occupyHeight)
      // 让位记账：非锚点元素保持设计 top（WYSIWYG），实际渲染底供下方锚点让位判定
      recordFlowUnit(
        x,
        renderTop + settle.outerHeight,
        resolveElementBoxes({ width: 0, ...el.options }).margin.bottom + (pageBroken ? 0 : pageShift),
      )
    }

    // #IKVLU4：首页宽元素横跨多个纵向并排、互不相交的列时，depthIn(x) 会把各列高度
    // 相加得出虚假深度；此时改按元素自身绝对底边是否落在物理纸面内判断。
    const fitsByOwnBottom = !pageBroken
      && settle.outerBottom <= contentHeight
      && inflatedByDisjointColumns(x)
    if (fitsByOwnBottom || keepDesignTop || (followsAnchorBottom && settle.outerBottom + anchorBottomDelta <= contentHeight + 0.01) || elHeight <= remainingIn(x)) {
      // 放得下
      place()

      // keepWithNext 处理
      if (!keepDesignTop && paginationOf(el)?.keepWithNext && idx + 1 < sortedList.length) {
        const nextEl = sortedList[idx + 1]
        const nextHeight = rotatedSettlement(nextEl, measured).outerHeight

        // keepWithNext 降级：组合总高度超过页面可用高度时失效
        if (elHeight + nextHeight > fullPageHeight()) {
          return idx + 1
        }

        if (nextHeight > remainingIn(x)) {
          // 下一元素放不下，当前元素也移到新页（保持一组）
          currentPage.pop()
          occupied.pop()
          finishPage()
          place()
        }
      }

      return idx + 1
    }

    // 放不下，整体移到下一页（空页时不换页，仅按物理边界记录裁切风险）
    finishPage()
    place()
    return idx + 1
  }

  // ─── 分页单元（堆叠组 / 显式编组）：整组同页，纵向只扣一次并集高度 ───

  function paginateUnit(unit: PaginationUnit, idx: number): number {
    const members = unit.ids
      .map(id => elById.get(id))
      .filter((m): m is TemplateElement => !!m)

    // 组范围按成员结算盒的并集：旋转成员取外接盒（top/height），未旋转退化回设计盒
    let minTop = Number.POSITIVE_INFINITY
    let maxBottom = Number.NEGATIVE_INFINITY
    let designBottom = Number.NEGATIVE_INFINITY
    let rotatedAnchor: { el: TemplateElement; rot: number } | undefined
    for (const m of members) {
      const s = rotatedSettlement(m, measuredElements)
      minTop = Math.min(minTop, s.outerTop)
      maxBottom = Math.max(maxBottom, s.outerBottom)
      designBottom = Math.max(designBottom, resolveElementBoxes({ width: 0, ...m.options }).margin.bottom)
      if (s.rot !== undefined) rotatedAnchor = { el: m, rot: s.rot }
    }
    const unitHeight = Math.max(maxBottom - minTop, 0)
    const band = unit.band
    const isTail = unit.ids.some(id => designTailIds.has(id))
    // 续页上锚点末片实底低于设计底边：整组贴合实底并保持设计间隙（组内同位移）
    const unitAnchorId = unit.ids.map(id => tailAnchorOf.get(id)).find((id): id is string => !!id)
    const unitAnchorPageBottom = unitAnchorId ? anchorRenderedBottom.get(unitAnchorId) : undefined
    const followsAnchorBottom = isTail && pageBroken
      && !!unitAnchorPageBottom && unitAnchorPageBottom.page === pages.length
    const anchorBottomDelta = followsAnchorBottom
      ? unitAnchorPageBottom!.bottom
        - splittableDesignBottom(elById.get(unitAnchorId!)!)
        - resolveElementMargins(elById.get(unitAnchorId!)!.options).bottom
      : 0
    const keepDesignTop = isTail && !followsAnchorBottom
      && maxBottom <= contentHeight + 0.01
      && (!pageBroken || minTop >= repeatBottom - 0.01)
    // 分页位移：首页为 planSuffixShift 的整体下推量；续页为表格顺排尾元素的增量（同组同位移）
    const pageShift = unit.ids.map(id => pageShiftById.get(id)).find(v => v !== undefined) ?? 0
    // 本组当前落位 top（供放不下换页后重算流式光标）
    const unitTop = () => (followsAnchorBottom
      ? minTop + anchorBottomDelta
      : keepDesignTop
        ? minTop + pageShift
        : (pageBroken ? pageCursorTop(band) + pageShift : minTop))

    const place = (): void => {
      const offset = followsAnchorBottom ? anchorBottomDelta : keepDesignTop ? pageShift : unitTop() - minTop
      const renderTop = followsAnchorBottom ? minTop + anchorBottomDelta : keepDesignTop ? minTop : unitTop()
      noteOverflow(renderTop + unitHeight)
      if (rotatedAnchor) {
        noteTopWarning(rotatedAnchor.el, rotatedAnchor.rot, -renderTop)
      }
      for (const m of members) {
        currentPage.push({
          elementId: m.id,
          type: 'element',
          renderTop: (m.options?.top ?? 0) + offset,
        })
      }
      const depthBefore = depthIn(band)
      const occupyHeight = keepDesignTop && pageBroken
        ? Math.max(unitHeight, maxBottom + offset - repeatBottom - depthBefore)
        : unitHeight
      occupy(band, occupyHeight)
      recordFlowUnit(band, minTop + offset + unitHeight, designBottom + pageShift)
    }

    if (keepDesignTop || (followsAnchorBottom && maxBottom + anchorBottomDelta <= contentHeight + 0.01) || unitHeight <= remainingIn(band)) {
      place()
      return idx + 1
    }

    // 放不下：整组移到下一页，绝不拆分（与单元素同为"放不下即换页"语义）
    const top = pageCursorTop(band) + (pageBroken ? 0 : minTop)
    finishPage(top + unitHeight > contentHeight)
    place()
    return idx + 1
  }

  // ─── 共享内核的页面级宿主回调（表格与容器适配器共用） ───

  function pagedBlockHost(): PagedBlockHost {
    return {
      pageBroken: () => pageBroken,
      fullPageHeight,
      remainingIn,
      repeatBottom: () => (pageBroken ? repeatBottom : 0),
      safetyMargin: () => safetyMargin,
      hasBottomRepeat: () => hasBottomRepeatArea,
      hasCurrentPageContent: () => currentPage.length > 0,
      anchorLanding: (anchor, band) => anchorLanding(asElement(anchor), band),
      occupy,
      finishPage: () => finishPage(),
      sectionTop: (anchor, band) => sectionTop(asElement(anchor), band),
      noteOverflow,
      warn: (code, params) => warn(code, params),
      fatal: (code, params) => { throw new Error(tr(code, localizeParams(params))) },
      planSuffixShift: (anchor, delta) => planSuffixShift(asElement(anchor), delta),
      dropTailBelow: (anchor, bottom) => dropTailBelow(asElement(anchor), bottom),
      pageShiftOf: (anchor) => pageBroken ? 0 : (pageShiftById.get(asElement(anchor).id) ?? 0),
    }
  }

  // ─── 表格元素分页（Excel 风格矩阵：keep-together 行组切片；表格适配器 → 共享可切页块内核） ───

  function paginateTable(
    el: TemplateElement,
    measured: Map<string, MeasuredElement>,
    idx: number,
  ): number {
    const opts = el.options ?? {}
    const block = createTableBlock(el, measured)
    const {
      bodyRows, rowCount, decorations, groups, headerRowCount, repeatHeader,
      chromeHeight: elementChrome, subtotalH, footerH, summaryH, hasFooter, repeatFooter,
    } = block
    const elementMargins = resolveElementMargins(opts)
    // 表格自身横向占用列：本片及后续内容都按该列记账
    const tb = marginXRange(el)
    const tailTop = tailTopFor(el)
    const landing = anchorLanding(el, tb).top

    let lastSliceTop = 0
    let lastSliceH = 0

    const adapter: PagedBlockAdapter = {
      key: el.id,
      elementId: el.id,
      anchor: el,
      band: tb,
      chromeHeight: elementChrome,
      designBottom: splittableDesignBottom(el) + elementMargins.bottom,
      headerRowCount,
      rowCount,
      repeatHeader,
      tailTop,
      paginationEnabled: tablePaginationOf(el)?.enabled !== false,
      decorations,
      rowHeight: block.rowHeight,
      rowGroups: () => groups,
      emitSlice(slice: PagedBlockSliceResult): PagedBlockEmitResult {
        applyTableGridBlank(opts, bodyRows, slice)
        if (slice.mergeIntoLast) {
          const lastIdx = currentPage.length - 1
          const last = currentPage[lastIdx]
          if (last && last.type === 'table-slice' && last.elementId === el.id) {
            if (slice.footer && last.footer === true) {
              return { renderTop: lastSliceTop, height: lastSliceH, occupied: 0 }
            }
            currentPage[lastIdx] = {
              ...last,
              ...(slice.summary ? { summary: true } : {}),
              ...(slice.footer ? { footer: true } : {}),
            }
            lastSliceH += slice.height
            return { renderTop: lastSliceTop, height: lastSliceH, occupied: slice.height }
          }
          if (slice.summary) {
            finishPage()
            const smTop = sectionTop(el, tb)
            const sliceFooterH = hasFooter ? footerH : 0
            const h = Math.max(0, summaryH + elementChrome + sliceFooterH)
            currentPage.push({
              elementId: el.id, type: 'table-slice', startRow: rowCount, endRow: rowCount,
              ...(sliceFooterH > 0 ? { footer: true } : {}),
              summary: true, renderTop: smTop,
            })
            lastSliceTop = smTop
            lastSliceH = h
            return { renderTop: smTop, height: h, occupied: h }
          }
          const footTop = pageBroken ? sectionTop(el, tb) : landing
          const h = footerH + elementChrome
          currentPage.push({
            elementId: el.id, type: 'table-slice', startRow: rowCount, endRow: rowCount,
            footer: true, renderTop: footTop,
          })
          lastSliceTop = footTop
          lastSliceH = h
          return { renderTop: footTop, height: h, occupied: h }
        }
        currentPage.push({
          elementId: el.id, type: 'table-slice',
          startRow: slice.startRow, endRow: slice.endRow,
          ...(slice.subtotal ? { subtotal: true } : {}),
          ...(slice.footer ? { footer: true } : {}),
          ...(slice.repeatHeader ? { repeatHeader: true } : {}),
          ...(slice.summary ? { summary: true } : {}),
          renderTop: slice.renderTop,
        })
        lastSliceTop = slice.renderTop
        lastSliceH = slice.height
        return { renderTop: lastSliceTop, height: lastSliceH }
      },
      /** 收尾：把本锚点组（最后一片）记入让位前沿与实底 */
      finishAnchor(bottom: number): void {
        const anchorBottom = splittableDesignBottom(el) + elementMargins.bottom
          + (pageBroken ? 0 : (pageShiftById.get(el.id) ?? 0))
        recordFlowUnit(tb, bottom, anchorBottom)
        anchorRenderedBottom.set(el.id, { page: pages.length, bottom })
      },
    }

    paginatePagedBlock(pagedBlockHost(), adapter)
    return idx + 1
  }

  // ─── 动态流式列表分页（按排布行切片；容器适配器 → 共享可切页块内核） ───

  function paginateFlowList(
    el: TemplateElement,
    measured: Map<string, MeasuredElement>,
    idx: number,
  ): number {
    const opts = el.options ?? {}
    const isDiv = elTypeOf(el) === 'div'
    const rawRowHeights = measured.get(el.id)?.measuredFlowRowHeights ?? []
    const rows: any[] = isDiv
      ? (Array.isArray(opts._divRows) ? opts._divRows : [])
      : (Array.isArray(opts._flowRows) ? opts._flowRows : [])
    const rowCount = rows.length
    // 空行区间：不输出空切片，也不为空列表产出空页
    if (rowCount === 0) return idx + 1
    // 自定义测量链路缺行时按配置最小行高（或 div 行估算高）兜底，不能按短数组截断并静默丢数据
    const fallbackRowHeight = isDiv ? 8 : resolveFlowRowHeight(opts.flowRowHeight)
    const rowHeight = (index: number): number => rawRowHeights[index]
      ?? (isDiv && typeof rows[index]?.height === 'number' && rows[index].height > 0 ? rows[index].height : fallbackRowHeight)
    const gapY = isDiv && typeof opts.gapY === 'number' && Number.isFinite(opts.gapY) && opts.gapY > 0 ? opts.gapY : 0

    // 本片纵向开销（mm）＝上下内边距 + 上下边框：pt 按 25.4/72 换算、上下分边分别计
    const padding = isDiv ? resolveContainerPadding(opts) : resolveFlowPadding(opts)
    const borders = resolveElementBorder(elTypeOf(el), opts)
    const sideMm = (css?: ElementBorderCss): number => {
      if (!css) return 0
      const pt = Number.parseFloat(css.borderWidth)
      return Number.isFinite(pt) ? pointsToMm(pt) : 0
    }
    const borderMm = (side: 'top' | 'bottom'): number => {
      const edge = borders?.edges?.[side]
      if (edge) return sideMm(edge)
      return sideMm(borders?.all ?? undefined)
    }
    const margins = resolveElementMargins(opts)
    const chromeVertical = margins.top + margins.bottom + padding.top + padding.bottom + borderMm('top') + borderMm('bottom')
    const tb = marginXRange(el)
    const designBottom = splittableDesignBottom(el) + margins.bottom
    const nestedCandidates = isDiv ? collectNestedCandidates(el, rows) : new Map<string, NestedSplittable[]>()
    if (nestedCandidates.size > 0) {
      return paginateFlowListNested(el, measured, idx, {
        rows, rowHeight, gapY, chromeVertical, tb, designBottom, nestedCandidates,
      })
    }
    const sliceRowsHeight = (start: number, end: number): number => {
      let sum = 0
      for (let r = start; r < end; r++) sum += rowHeight(r)
      return sum + gapY * Math.max(0, end - start - 1)
    }

    const adapter: PagedBlockAdapter = {
      key: el.id,
      elementId: el.id,
      anchor: el,
      band: tb,
      chromeHeight: chromeVertical,
      designBottom,
      headerRowCount: 0,
      rowCount,
      repeatHeader: false,
      rowGap: gapY,
      firstPageTopDebit: true,
      noteForcedOverflow: true,
      occupyLandingExtra: false,
      tailTop: tailTopFor(el),
      paginationEnabled: true,
      rowHeight,
      rowGroups: () => Array.from({ length: rowCount }, (_, r) => ({ start: r, end: r + 1 })),
      emitSlice(slice: PagedBlockSliceResult): PagedBlockEmitResult {
        const height = chromeVertical + sliceRowsHeight(slice.startRow, slice.endRow)
        // 首页按原设计顶距记账；续页 sliceTop 已含重复区与本列占深。
        const depthBefore = pageBroken ? slice.renderTop : depthIn(tb)
        currentPage.push({
          elementId: el.id,
          type: 'flow-list-slice',
          startFlowRow: slice.startRow,
          endFlowRow: slice.endRow,
          renderTop: slice.renderTop,
        })
        return {
          renderTop: slice.renderTop,
          height,
          occupied: Math.max(0, slice.renderTop + height - depthBefore),
        }
      },
      /** 收尾：把本锚点组（最后一片）记入让位前沿与实底 */
      finishAnchor(bottom: number): void {
        recordFlowUnit(tb, bottom, designBottom)
        anchorRenderedBottom.set(el.id, { page: pages.length, bottom })
      },
    }

    paginatePagedBlock(pagedBlockHost(), adapter)
    return idx + 1
  }

  // ─── 页面顶层动态容器内可切片嵌套表格：行片段计划 + 嵌套表格适配器委托共享内核 ───

  interface NestedFlowContext {
    rows: any[]
    rowHeight: (index: number) => number
    gapY: number
    chromeVertical: number
    tb: [number, number]
    designBottom: number
    nestedCandidates: Map<string, NestedSplittable[]>
  }

  function paginateFlowListNested(
    el: TemplateElement,
    measured: Map<string, MeasuredElement>,
    idx: number,
    flow: NestedFlowContext,
  ): number {
    const opts = el.options ?? {}
    const { rows, rowHeight, gapY, chromeVertical, tb, designBottom, nestedCandidates } = flow
    const rowCount = rows.length
    const nestedMeasures = measured.get(el.id)?.nestedBlocks ?? {}
    const host = pagedBlockHost()
    const offsetX = typeof opts._divAlignOffsetX === 'number' && Number.isFinite(opts._divAlignOffsetX)
      ? opts._divAlignOffsetX
      : resolveDivAlignOffsetX(opts, rows)
    const tailTop = tailTopFor(el)
    const repeatBottomOf = (): number => (pageBroken ? repeatBottom : 0)
    const pageBudget = (): number => fullPageHeight() + repeatBottomOf()
    const freshContentBudget = (): number => Math.max(0, pageBudget() - repeatBottomOf() - chromeVertical)

    let sliceSection: PageSection | undefined
    let sliceAttached = false
    let sliceTop = 0
    let sliceDepthBefore = 0
    let sliceHeight = 0
    let sliceStartRow = -1
    let sliceEndRow = -1
    let sliceFragments: FlowRowFragment[] = []
    let sliceHasRows = false
    let remaining = 0
    let lastSliceBottom = 0
    const emittedOverflow = new Set<string>()

    const startSlice = (top: number): void => {
      sliceTop = top
      sliceDepthBefore = pageBroken ? top : depthIn(tb)
      sliceHeight = chromeVertical
      sliceFragments = []
      sliceHasRows = false
      sliceAttached = false
      sliceStartRow = -1
      sliceEndRow = -1
      const landingDebit = !pageBroken && hasBottomRepeatArea ? top : 0
      remaining = Math.max(0, pageBudget() - top - chromeVertical - landingDebit)
      sliceSection = {
        elementId: el.id, type: 'flow-list-slice',
        startFlowRow: 0, endFlowRow: 0, renderTop: top, rowFragments: [],
      }
    }
    const finishSlice = (): void => {
      if (!sliceAttached || !sliceSection) {
        sliceSection = undefined
        return
      }
      sliceSection.startFlowRow = sliceStartRow < 0 ? 0 : sliceStartRow
      sliceSection.endFlowRow = Math.max(sliceSection.startFlowRow, sliceEndRow)
      sliceSection.rowFragments = sliceFragments
      host.occupy(tb, Math.max(0, sliceTop + sliceHeight - sliceDepthBefore))
      if (sliceTop + sliceHeight > contentHeight + 0.01) noteOverflow(sliceTop + sliceHeight)
      lastSliceBottom = sliceTop + sliceHeight
      sliceSection = undefined
    }
    const breakPage = (): void => {
      finishSlice()
      host.finishPage()
      startSlice(host.sectionTop(el, tb))
    }
    const appendFragment = (frag: FlowRowFragment, contentH: number): void => {
      if (!sliceSection) startSlice(anchorLanding(el, tb).top)
      if (!sliceAttached && sliceSection) {
        currentPage.push(sliceSection)
        sliceAttached = true
      }
      if (sliceStartRow < 0) sliceStartRow = frag.rowIndex
      sliceEndRow = Math.max(sliceEndRow, frag.rowIndex + 1)
      sliceFragments.push(frag)
      sliceHeight += contentH
      remaining -= contentH
      sliceHasRows = true
    }
    const itemBlockKey = (item: any): string | undefined => {
      for (const child of item.elements ?? []) {
        if (isTableEl(child) && typeof child.options?._blockKey === 'string' && child.options._blockKey) {
          return child.options._blockKey
        }
      }
      return undefined
    }
    const fragmentItems = (rowIndex: number, only?: NestedSplittable): FlowRowFragmentItem[] => {
      const items = only ? [only.item] : (rows[rowIndex]?.items ?? [])
      return items.map((item: any) => ({
        itemIndex: item.index,
        ...(itemBlockKey(item) ? { blockKey: itemBlockKey(item) } : {}),
        left: item.left,
        placedWidth: item.placedWidth,
        span: item.span,
      }))
    }
    const checkRowOverflow = (slice: PagedBlockSliceResult, block: TableBlockSpec, split: NestedSplittable): void => {
      const availH = freshContentBudget()
      for (const g of block.groups) {
        if (g.end <= slice.startRow || g.start >= slice.endRow) continue
        let gh = 0
        for (let r = g.start; r < g.end; r++) gh += block.rowHeight(r)
        const need = gh + (slice.repeatHeader ? block.repeatHeadH : 0) + block.chromeHeight
        if (need <= availH + 0.01) continue
        const key = `${split.blockKey}:${g.start}:${g.end}`
        if (emittedOverflow.has(key)) continue
        emittedOverflow.add(key)
        warn('nested-table.row-overflow', {
          id: split.table.id,
          startRow: g.start,
          endRow: g.end,
          measuredHeight: Math.round(gh * 100) / 100,
          availableHeight: Math.round(availH * 100) / 100,
          blockKey: split.blockKey,
        }, { elementId: split.table.id, blockKey: split.blockKey })
        noteOverflow(sliceTop + chromeVertical + slice.height)
      }
    }
    const delegateNestedTable = (split: NestedSplittable, gapBefore: number): void => {
      const table = split.table
      const block = createTableBlock(table, measured, nestedMeasures[split.blockKey])
      const nestedHost: PagedBlockHost = {
        pageBroken: () => pageBroken,
        fullPageHeight: freshContentBudget,
        remainingIn: () => remaining,
        repeatBottom: () => 0,
        safetyMargin: () => safetyMargin,
        hasBottomRepeat: () => false,
        hasCurrentPageContent: () => sliceHasRows,
        anchorLanding: () => ({ top: 0, extra: 0 }),
        // 容器切片统一占用记账；嵌套适配器仅通过 remaining 向共享内核反馈本片剩余预算
        occupy: () => {},
        finishPage: () => breakPage(),
        sectionTop: () => 0,
        noteOverflow: (bottom) => noteOverflow(sliceTop + chromeVertical + bottom),
        warn: (code, params) => warn(code, params, { elementId: table.id, blockKey: split.blockKey }),
        fatal: (code, params) => {
          throw new Error(tr(code, localizeParams({ ...params, blockKey: split.blockKey })))
        },
        planSuffixShift: () => false,
        dropTailBelow: () => false,
        pageShiftOf: () => 0,
      }
      let firstFragment = true
      const adapter: PagedBlockAdapter = {
        key: split.blockKey,
        elementId: table.id,
        anchor: table,
        band: [0, 0],
        chromeHeight: 0,
        designBottom: 0,
        headerRowCount: block.headerRowCount,
        rowCount: block.rowCount,
        repeatHeader: block.repeatHeader,
        tailTop: Number.POSITIVE_INFINITY,
        paginationEnabled: tablePaginationOf(table)?.enabled !== false,
        decorations: block.decorations,
        rowHeight: block.rowHeight,
        rowGroups: () => block.groups,
        emitSlice(slice: PagedBlockSliceResult): PagedBlockEmitResult {
          checkRowOverflow(slice, block, split)
          applyTableGridBlank(block.opts, block.bodyRows, slice)
          if (slice.mergeIntoLast) {
            const last = [...sliceFragments].reverse().find(f => f.nested?.blockKey === split.blockKey)
            if (last?.nested) {
              if (slice.summary) last.nested.summary = true
              if (slice.footer) last.nested.footer = true
              return { renderTop: 0, height: 0, occupied: 0 }
            }
          }
          const fragGap = firstFragment ? gapBefore : 0
          appendFragment({
            rowIndex: split.rowIndex,
            gapBefore: fragGap,
            offsetX,
            items: fragmentItems(split.rowIndex, firstFragment ? undefined : split),
            nested: {
              blockKey: split.blockKey,
              startRow: slice.startRow,
              endRow: slice.endRow,
              ...(slice.repeatHeader ? { repeatHeader: true } : {}),
              ...(slice.subtotal ? { subtotal: true } : {}),
              ...(slice.footer ? { footer: true } : {}),
              ...(slice.summary ? { summary: true } : {}),
              ...(slice.gridBlank ? { gridBlank: slice.gridBlank } : {}),
            },
          }, fragGap + slice.height)
          firstFragment = false
          return { renderTop: 0, height: slice.height }
        },
        finishAnchor() {},
      }
      if (gapBefore > 0) {
        if (gapBefore > remaining + 1e-7 && sliceHasRows) breakPage()
        remaining -= gapBefore
        sliceHeight += gapBefore
      }
      const iter = planPagedBlockSlices(nestedHost, adapter)
      let step = iter.next()
      while (!step.done) {
        const res = adapter.emitSlice(step.value)
        step = iter.next(res)
      }
    }

    startSlice(anchorLanding(el, tb).top)
    for (let r = 0; r < rowCount; r++) {
      const gapBefore = r > 0 ? gapY : 0
      const candidates = nestedCandidates.get(String(r)) ?? []
      if (candidates.length > 1) {
        // 同一视觉行多个可切片表格：仅首个跨页，其余按原子渲染
        warn('nested-table.multi-split-row', { containerId: el.id, rowIndex: r }, { elementId: el.id })
      }
      const split = candidates[0]
      if (split) {
        delegateNestedTable(split, gapBefore)
      } else {
        const h = rowHeight(r)
        if (gapBefore + h > remaining + 1e-7 && sliceHasRows) breakPage()
        appendFragment({
          rowIndex: r, gapBefore, offsetX, items: fragmentItems(r),
        }, gapBefore + h)
      }
    }
    finishSlice()
    if (tailTop < Number.POSITIVE_INFINITY && lastSliceBottom > tailTop + 0.01) {
      if (!host.planSuffixShift(el, lastSliceBottom - designBottom - host.pageShiftOf(el))) {
        host.dropTailBelow(el, lastSliceBottom)
      }
    }
    recordFlowUnit(tb, lastSliceBottom, designBottom)
    anchorRenderedBottom.set(el.id, { page: pages.length, bottom: lastSliceBottom })
    return idx + 1
  }
}

/** 页面顶层动态 div 直接子级中可按表格规范跨页切片的运行期块实例 */
interface NestedSplittable {
  blockKey: string
  table: TemplateElement
  rowIndex: number
  item: any
}

function collectNestedCandidates(el: TemplateElement, rows: any[]): Map<string, NestedSplittable[]> {
  const byRow = new Map<string, NestedSplittable[]>()
  for (const row of rows) {
    const list: NestedSplittable[] = []
    for (const item of row.items ?? []) {
      for (const child of item.elements ?? []) {
        if (!isTableEl(child)) continue
        const blockKey = child.options?._blockKey
        if (typeof blockKey !== 'string' || !blockKey) continue
        // 网格块按网格规范分页，tablePagination.enabled 对网格块不生效
        const isGrid = gridSettings(child.options ?? {}).rows.length > 0
        if (!isGrid && tablePaginationOf(child)?.enabled === false) continue
        list.push({ blockKey, table: child, rowIndex: row.rowIndex, item })
      }
    }
    if (list.length) byRow.set(String(row.rowIndex), list)
  }
  return byRow
}

/** 表格适配器的行流与修饰描述（顶层表格与容器内嵌套表格共用同一份构建逻辑） */
interface TableBlockSpec {
  el: TemplateElement
  opts: Record<string, any>
  bodyRows: any[]
  bodyHeights: number[]
  rowCount: number
  decorations: PagedBlockDecorations
  groups: Array<{ start: number; end: number }>
  chromeHeight: number
  headerRowCount: number
  rowHeight: (index: number) => number
  repeatHeader: boolean
  repeatHeadH: number
  subtotalH: number
  footerH: number
  summaryH: number
  hasFooter: boolean
  repeatFooter: boolean
}

/** 网格固定模式空位补齐：与顶层表格适配器共用同一份行插入逻辑 */
function applyTableGridBlank(opts: Record<string, any>, bodyRows: any[], slice: PagedBlockSliceResult): void {
  if (!slice.gridBlank || slice.gridBlank.count <= 0) return
  for (let i = 0; i < slice.gridBlank.count; i++) {
    bodyRows.splice(slice.gridBlank.start + i, 0, opts._gridBlank)
  }
}

function createTableBlock(
  el: TemplateElement,
  measured: Map<string, MeasuredElement>,
  nested?: NestedBlockMeasurement,
): TableBlockSpec {
  const opts = el.options ?? {}
  const renderRows: any[] = opts._renderRows ?? []
  const rawRowHeights = nested?.measuredRowHeights ?? measured.get(el.id)?.measuredRowHeights
  const fallbackRowH = typeof opts.rowHeight === 'number' && Number.isFinite(opts.rowHeight) && opts.rowHeight > 0
    ? opts.rowHeight
    : 8
  // 缺省或短于 _renderRows 的行高按设计行高兜底（mm），避免整表静默丢行
  const rowHeights = renderRows.map((row, i) => {
    const h = rawRowHeights?.[i]
    if (typeof h === 'number' && Number.isFinite(h) && h >= 0) return h
    return typeof row?.height === 'number' && Number.isFinite(row.height) && row.height > 0
      ? row.height
      : fallbackRowH
  })

  // 小计行 / 汇总行不参与普通行切片：抽离高度，渲染时按页尾/表尾注入。
  // 仅 dynamic 模式（存在 _subtotalTemplates/_summaryRows）抽离；static（废弃）模式
  // 小计/汇总为普通静态行，保持原有行为不抽离。
  const hasSubtotal = (opts._subtotalTemplates?.length ?? 0) > 0
  const hasSummary = (opts._summaryRows?.length ?? 0) > 0
  const hasFooter = (opts._footerRows?.length ?? 0) > 0
  const subtotalH = hasSubtotal ? specialRowHeight(renderRows, rowHeights, 'subtotal') : 0
  // 表脚是整块原子：高度取所有 footer 行的实测行高之和
  const footerH = hasFooter ? specialRowHeight(renderRows, rowHeights, 'footer') : 0
  const repeatFooter = hasFooter && opts._repeatFooter === true
  const summaryH = hasSummary ? specialRowHeight(renderRows, rowHeights, 'summary') : 0
  const isSpecial = (r: any) =>
    (hasSubtotal && r.type === 'subtotal')
    || (hasSummary && r.type === 'summary')
    || (hasFooter && r.type === 'footer')
  // 正文行（header + data）写回 opts._renderRows，渲染端按切片区间直接使用
  const bodyRows = renderRows.filter(r => !isSpecial(r))
  const bodyHeights = rowHeights.filter((_, i) => !isSpecial(renderRows[i]!))

  opts._renderRows = bodyRows
  const rowCount = Math.min(bodyRows.length, bodyHeights.length)
  const repeatStart: number = Number(opts._repeatHeaderStart ?? 0)
  const repeatCount: number = Number(opts._repeatHeaderCount ?? 0)
  const repeatEnd = repeatStart + repeatCount
  const repeatH = nested?.repeatHeaderHeight
    ?? measured.get(el.id)?.repeatHeaderHeight
    ?? rowHeights.slice(repeatStart, repeatEnd).reduce((s, h) => s + h, 0)
  // 表头区终点（bodyRows 首个非 header 行）：用于首片表头不拆分与末尾行组保护
  let headerEnd = 0
  while (headerEnd < rowCount && bodyRows[headerEnd]?.type === 'header') headerEnd++
  const elementMargins = resolveElementMargins(opts)
  const elementChrome = elementMargins.top + elementMargins.bottom

  // 表格专属几何与网格限额通过 decorations 交给共享内核；预算、行组切片与尾随由内核统一结算
  const grid = gridSettings(opts)
  let gridFill: PagedBlockDecorations['gridFill']
  if (grid.rows.length && opts._gridBlank) {
    const height = grid.rows[0]!.height
    const headers = bodyRows.findIndex(row => row.type === 'data')
    const headerCount = headers < 0 ? bodyRows.length : headers
    // 折叠边框有一部分位于首末行矩形之外。每片只扣一次差额，避免续页的后续表格压线。
    const measuredHeight = nested?.measuredHeight ?? measured.get(el.id)?.measuredHeight ?? 0
    const outerBorder = rowHeights.length
      ? Math.max(0, measuredHeight - rowHeights.reduce((sum, h) => sum + h, 0))
      : 0
    gridFill = {
      limit: grid.limit,
      fixed: grid.fixed,
      headerRowCount: headerCount,
      gridRowHeight: height,
      outerBorder,
    }
  }
  const decorations: PagedBlockDecorations = {
    repeatHeadHeight: repeatH,
    repeatFootHeight: repeatFooter ? footerH : 0,
    finalFootHeight: repeatFooter ? 0 : footerH,
    perSliceTailHeight: subtotalH,
    finalTailHeight: summaryH,
    hasFooter,
    repeatFooter,
    ...(gridFill ? { gridFill } : {}),
  }
  const rawGroups = buildRowGroups(bodyRows, rowCount)
  const groups = repeatCount > 0 ? mergeHeaderRowGroups(rawGroups, headerEnd) : rawGroups
  return {
    el, opts, bodyRows, bodyHeights, rowCount, decorations, groups,
    chromeHeight: elementChrome, headerRowCount: headerEnd,
    rowHeight: (index) => bodyHeights[index] ?? 0,
    repeatHeader: repeatCount > 0,
    repeatHeadH: repeatH, subtotalH, footerH, summaryH, hasFooter, repeatFooter,
  }
}

/** 重复表头存在时，把顶部完整表头区合并为一个不可拆行组，避免首页在表头中间断开。 */
function mergeHeaderRowGroups(
  groups: Array<{ start: number; end: number }>,
  headerEnd: number,
): Array<{ start: number; end: number }> {
  if (headerEnd <= 1) return groups
  const headerGroups = groups.filter(g => g.start < headerEnd)
  if (headerGroups.length <= 1) return groups
  const end = Math.max(headerEnd, ...headerGroups.map(g => g.end))
  return [{ start: 0, end }, ...groups.filter(g => g.start >= headerEnd)]
}

/** rowspan 覆盖行构成 keep-together 组：组内行不得拆页 */
function buildRowGroups(renderRows: any[], rowCount: number): Array<{ start: number; end: number }> {
  const groups: Array<{ start: number; end: number }> = []
  let start = 0
  let end = 1
  for (let r = 0; r < rowCount; r++) {
    for (const cell of renderRows[r]?.cells ?? []) {
      if (!cell.merged && (cell.rowspan ?? 1) > 1) end = Math.max(end, r + cell.rowspan)
    }
    if (r + 1 >= end) {
      groups.push({ start, end: r + 1 })
      start = r + 1
      end = start + 1
    }
  }
  return groups
}

/** 抽离指定类型渲染行的高度合计（按 renderRows 顺序对齐 rowHeights） */
function specialRowHeight(renderRows: any[], rowHeights: number[], type: string): number {
  let h = 0
  for (let i = 0; i < renderRows.length; i++) {
    if (renderRows[i]?.type === type) h += rowHeights[i] ?? 0
  }
  return h
}
