// 设计器状态内核：从 Vue 3 轨的 useDesignerState 语义移植，零 Vue 依赖。
// 对外只暴露 get/set + 订阅，视图层（自定义元素）订阅变更并重渲染。
import type {
  AlignLine, AlignMode, ElementZone, MultiPageTemplateData, PrintBusinessField, PrintElementData,
  RuntimeElement, TableSelection, TemplateData,
} from '@worm-print-platform/core/designer'
import {
  cellFitCapMm, cellFitWidthMm,
  clampToZone, createFieldElement, createFieldLabelElement, createRuntimeElement, finalizeElementZone, generateGroupId,
  generateId, getPaperDimensions, getZoneRects, MIN_SCALE_PERCENT, normalizeTemplateUnits,
  scaleTableMatrix, syncGridRows, syncTableElementSize, useAlign, useGroup, isZoneAllowedType, zoneFromPaperPoint,
} from '@worm-print-platform/core/designer'
import { createDefaultTemplate } from './default-template'
import { ensureLayerNumbers } from './layer-numbering'
import {
  computeDesignSlotsFor,
  measureDesignItemSize,
  resolveDesignContainerAlignOffset,
  resolveInheritedNestedBox,
  resolveTableCellPadding,
} from './nested-box'

import { t } from '@worm-print-platform/core/i18n'
import { resolveElementAutoWidthMm, resolveElementPath, resolveTableCellPath, resolveContainerPadding, stripRuntimeOptionFields, canPlaceContainerChild, containerChildRejection, elementPathKey, getAncestorContainerTypes, isElementPathPrefix, isStructureOptionField, resolveScopeDirectChildren, resolveScopeTarget, mmToPixels, appendChildElementPath, CONTAINER_LEAF_TYPES, type ContainerChildRejection, type ContainerHost, type ElementPath } from '@worm-print-platform/core'

/** 自动宽度投影（§5.3）：autoWidth 且内容非空时按 Core 结算写回 options.width；空内容/非自动跳过。 */
function projectAutoWidth(el: RuntimeElement): void {
  const o = el.options as RuntimeElement['options'] & { autoWidth?: boolean }
  if (o.autoWidth !== true) return
  const type = el.printElementType?.type
  if (type !== 'checkboxLabel' && type !== 'text') return
  const label = String(o.formatter ?? o.testData ?? '')
  const width = resolveElementAutoWidthMm(el as never, label)
  if (width !== null) o.width = width
}

/** 递归遍历元素子树（区块 children / 表格单元格 children） */
function walkElementSubtree(el: RuntimeElement, visit: (child: RuntimeElement) => void): void {
  visit(el)
  const opts = el.options as unknown as Record<string, unknown>
  const list = opts.children
  if (Array.isArray(list)) for (const child of list) if (isElementLike(child)) walkElementSubtree(child, visit)
  const rows = el.options.tableRows as Array<{ cells?: Array<{ children?: RuntimeElement[] }> }> | undefined
  for (const row of rows ?? []) for (const cell of row.cells ?? []) for (const child of cell.children ?? []) walkElementSubtree(child, visit)
}

function isElementLike(value: unknown): value is RuntimeElement {
  return !!value && typeof value === 'object' && 'id' in value && 'options' in value
}

/** 粘贴副本递归重生成 id（嵌套子树共享同一套 id 空间） */
function regenerateSubtreeIds(el: RuntimeElement): void {
  walkElementSubtree(el, (child) => { child.id = generateId() })
}

/** 剪贴板副本不携带原图层编号：粘贴后由 ensureLayerNumbers 分配独立新号 */
function stripSubtreeLayerNumbers(el: RuntimeElement): void {
  walkElementSubtree(el, (child) => { delete child.options.layerNo })
}

function collectSubtreeGroupCounts(el: RuntimeElement, counts: Map<string, number>): void {
  walkElementSubtree(el, (child) => {
    const gid = child.options.groupId
    if (gid) counts.set(gid, (counts.get(gid) ?? 0) + 1)
  })
}

function remapSubtreeGroupIds(el: RuntimeElement, map: Map<string, string | undefined>): void {
  walkElementSubtree(el, (child) => {
    child.options.groupId = child.options.groupId ? map.get(child.options.groupId) : undefined
  })
}

/** 拼版模板只允许单页：中文别名保留兼容，运行时按 locale 取译文 */
export const TILING_SINGLE_PAGE_TIP = '开启拼版后只能有一个设计页面'
export const tilingSinglePageTip = (): string => t('store.tilingSinglePage')

/** 纸面 mm 落点（与 Vue 3 轨的 toPaperPoint 同口径，原点为纸张左上角） */
export interface PaperPoint { x: number; y: number }

export interface DesignerOptions {  initialTemplate?: TemplateData | MultiPageTemplateData
  initialElements?: RuntimeElement[]
  initialFields?: PrintBusinessField[]
}

/** 当前作用域允许的直接子节点布局能力。 */
export interface ScopeLayoutInfo {
  mode: 'free' | 'flow'
  direction: 'row' | 'column'
  columns: number
  canResizeWidth: boolean
  canResizeHeight: boolean
}

/** 单元格首层布局容器创建被拒绝的原因。 */
export type CellLayoutRejection = 'invalid-path' | 'locked' | 'merged' | 'has-div'

/** 当前作用域新增子元素被拒绝的原因。 */
export type ScopeAddRejection = 'invalid-scope' | 'locked' | 'merged' | 'has-div' | ContainerChildRejection

/** 作用域动作（删除/移动/复制/属性写入）被拒绝的原因。 */
export type ScopeActionRejection = 'invalid-path' | 'locked' | 'merged'

/** 目标解析结果：实际写入层与模式（直接写入 / 自动补区块）。 */
export interface ScopeAddTarget {
  path: ElementPath
  mode: 'direct' | 'wrap-block'
}

export interface ScopeAddResolution {
  target?: ScopeAddTarget
  rejection?: ScopeAddRejection
}

/** 组合添加结果：wrap-block 时同时返回新区块与叶子路径，first 表示添加前容器为空。 */
export type ScopeAddResult =
  | { ok: true; mode: 'direct' | 'wrap-block'; path: ElementPath; blockPath?: ElementPath; first?: boolean }
  | { ok: false; rejection: ScopeAddRejection }

interface HistorySnapshot {
  pages: TemplateData[]
  activePageIndex: number
}

/** 把三区模板摊平为统一运行时元素池（补 id、打 zone 标） */
export function toRuntimePool(data: TemplateData): TemplateData {
  const mk = (els: PrintElementData[], zone: ElementZone): RuntimeElement[] =>
    (els ?? []).map((e) => {
      const options = { ...e.options }
      // 表格尺寸恒由列宽/行高派生（mm），加载时重算以自愈历史污染数据
      if ((e.printElementType?.type ?? (e as { type?: string }).type) === 'table') syncTableElementSize(options)
      return { id: e.id || generateId(), zone, options, printElementType: { ...e.printElementType } }
    })
  const rt: TemplateData = {
    ...data,
    margins: { ...data.margins },
    header: { height: data.header?.height ?? 10, elements: [] },
    footer: { height: data.footer?.height ?? 10, elements: [] },
    guides: [...(data.guides ?? [])],
    elements: [
      ...mk(data.elements ?? [], 'content'),
      ...mk(data.header?.elements ?? [], 'header'),
      ...mk(data.footer?.elements ?? [], 'footer'),
    ],
  }
  return rt
}

/** 单页运行时池序列化回三区模板 JSON（按 zone 拆回，补 id/type） */
export function serializePage(page: TemplateData): TemplateData {
  const all = page.elements as RuntimeElement[]
  const ser = (zone: ElementZone) => all
    .filter((e) => (e.zone || 'content') === zone)
    .map((e) => ({ id: e.id, type: e.printElementType.type, options: { ...e.options }, printElementType: { ...e.printElementType } }))
  return {
    unit: 'mm' as const,
    ...page,
    header: { ...page.header, elements: ser('header') },
    footer: { ...page.footer, elements: ser('footer') },
    elements: ser('content'),
    guides: [...(page.guides ?? [])],
  }
}

function resolveInitialPages(initial?: TemplateData | MultiPageTemplateData): TemplateData[] {
  // 无名页面补固定默认名：页签显示若依赖位置回退，页面重排后索引变化会让名漂移
  const withDefaultName = (p: TemplateData, i: number): TemplateData => {
    const rt = toRuntimePool(normalizeTemplateUnits(p))
    for (const el of rt.elements as RuntimeElement[]) projectAutoWidth(el)
    if (!rt.name) rt.name = `页面 ${i + 1}`
    return rt
  }
  if (!initial) return [withDefaultName(createDefaultTemplate(), 0)]
  const list = Array.isArray((initial as MultiPageTemplateData).pages)
    ? (initial as MultiPageTemplateData).pages as TemplateData[]
    : [initial as TemplateData]
  const pages = list.length ? list.map(withDefaultName) : [withDefaultName(createDefaultTemplate(), 0)]
  ensureLayerNumbers(pages)
  return pages
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))

/**
 * 设计器状态容器。
 * 视图层通过 subscribe 收到「结构性变更」通知；高频拖拽走 livePatch 直改 + 定点重绘，
 * 避免每个 mousemove 都全量重渲染（Vue 3 轨 侧靠 Vue 细粒度响应式，这里显式区分）。
 */
/** 画布表格选区：previewKey 仅区分循环预览活动实例，不写回模板、不进入历史快照 */
export interface CanvasTableSelection extends TableSelection {
  previewKey?: string
}

export class DesignerStore {
  scale = 100
  /** 作用域舞台当前自适应比例（1 = 100%），0 = 尚未适配；不写入 scale 历史 */
  scopeFitScale = 0
  showRuler = true
  showGrid = true
  snapToGrid = true
  showTableGhostBorder = true
  dirty = false

  pages: TemplateData[]
  activePageIndex = 0
  fields: PrintBusinessField[]
  selectedIds = new Set<string>()
  previewIds = new Set<string>()
  tableSelection: CanvasTableSelection | null = null
  /** 嵌套容器内的当前选择（rootId + steps）；单元格级选择时与 tableSelection 同步，根祖先仍留在 selectedIds */
  nestedSelection: ElementPath | null = null
  /** 画布运行态活动循环预览实例键（容器路径#原始循环项下标）；不写回模板、不进入历史快照 */
  activePreviewBlockKey: string | null = null
  /** 正在拖拽的元素 id：对应 Vue 3 轨 BaseElement 的 useDrag isDragging，驱动 `.drag-ghost` + `.drag-preview` */
  draggingIds = new Set<string>()
  /** 最近一次 addNestedElement 被容器规则拒绝的原因与宿主类型（供 UI 给可读 i18n 提示） */
  lastAddRejection: ScopeAddRejection | null = null
  lastAddRejectionHost: ContainerHost | null = null

  /** 拖拽吸附生成的临时引导线，仅存在于一次拖拽期间（与 Vue 3 轨的 guideLines 同语义） */
  adsorbGuides: AlignLine[] = []

  /** 拖拽/缩放进行中的实时元素覆盖，不落历史 */
  private live = new Map<string, RuntimeElement>()
  /** 嵌套子元素拖拽实时覆盖：pathKey → { path, options }，不落历史 */
  private liveNested = new Map<string, { path: ElementPath; options: Partial<RuntimeElement['options']> }>()
  private clipboard: RuntimeElement[] = []
  /** 剪贴板来源路径：嵌套作用域粘贴时据此定位目标容器 */
  private clipboardPath: ElementPath | null = null
  private moveSessionActive = false
  private moveTimer: ReturnType<typeof setTimeout> | null = null
  private resizeSessionActive = false
  private resizeTimer: ReturnType<typeof setTimeout> | null = null
  private dragBefore: Map<string, string> | null = null
  private undoStack: HistorySnapshot[] = []
  private redoStack: HistorySnapshot[] = []
  private listeners = new Set<() => void>()
  private readonly align = useAlign()
  private readonly group = useGroup()

  constructor(opts: DesignerOptions = {}) {
    this.pages = resolveInitialPages(opts.initialTemplate)
    this.fields = opts.initialFields ?? []
    if (opts.initialElements?.length) {
      const page = this.pages[0]!
      page.elements = [...(page.elements as RuntimeElement[]), ...opts.initialElements]
      for (const el of opts.initialElements) projectAutoWidth(el)
    }
  }

  // ─── 订阅 ───
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  /** 结构性变更后调用：补齐稳定编号、通知视图重渲染并置 dirty */
  emit(markDirty = true) {
    if (markDirty) {
      this.dirty = true
      ensureLayerNumbers(this.pages)
    }
    for (const fn of [...this.listeners]) fn()
  }

  // ─── 页面 ───
  get templateData(): TemplateData { return this.pages[this.activePageIndex]! }
  set templateData(v: TemplateData) { this.pages[this.activePageIndex] = v }

  get elements(): RuntimeElement[] {
    return (this.templateData.elements as RuntimeElement[]).map((e) => this.live.get(e.id) ?? e)
  }

  get tilingEnabled(): boolean { return this.pages.some((p) => p.tiling?.enabled === true) }

  switchPage(i: number) {
    if (i < 0 || i >= this.pages.length) return
    this.activePageIndex = i
    this.resetSelection()
    this.emit(false)
  }

  addPage() {
    if (this.tilingEnabled) { window.alert(tilingSinglePageTip()); return }
    this.recordHistory()
    // 新增页继承当前页纸张、设计方向与内容旋转（Vue 3 轨同口径）：否则横版模板加出竖版页，
    // 保存时会被「各页纸张尺寸必须一致」校验整份拦下
    const base = this.pages[this.activePageIndex] ?? createDefaultTemplate()
    this.pages.push(toRuntimePool({
      ...createDefaultTemplate(),
      paperSize: base.paperSize, orientation: base.orientation,
      outputRotation: base.outputRotation,
      customWidth: base.customWidth, customHeight: base.customHeight,
      name: this.nextDefaultPageName(),
    }))
    this.switchPage(this.pages.length - 1)
    this.emit()
  }

  /** 默认页名跳过已占用的编号（对应 Vue 3 轨 nextDefaultPageName） */
  private nextDefaultPageName() {
    const used = new Set(this.pages.map(p => p.name))
    let n = this.pages.length + 1
    while (used.has(`页面 ${n}`)) n++
    return `页面 ${n}`
  }

  duplicatePage(i: number) {
    if (this.tilingEnabled) { window.alert(tilingSinglePageTip()); return }
    this.recordHistory()
    const copy = clone(this.pages[i]!)
    copy.name = `${copy.name ?? `页面 ${i + 1}`} 副本`
    copy.elements = (copy.elements as RuntimeElement[]).map((e) => ({ ...e, id: generateId() }))
    this.pages.splice(i + 1, 0, copy)
    this.switchPage(i + 1)
    this.emit()
  }

  deletePage(i: number) {
    if (this.pages.length <= 1) return
    this.recordHistory()
    this.pages.splice(i, 1)
    this.activePageIndex = Math.max(0, Math.min(this.activePageIndex, this.pages.length - 1))
    this.resetSelection()
    this.emit()
  }

  renamePage(i: number, name: string) {
    this.recordHistory()
    this.pages[i]!.name = name
    this.emit()
  }

  movePage(from: number, to: number) {
    if (to < 0 || to >= this.pages.length || from === to) return
    this.recordHistory()
    const [moved] = this.pages.splice(from, 1)
    this.pages.splice(to, 0, moved!)
    this.activePageIndex = to
    this.emit()
  }

  // ─── 选中 ───
  /**
   * 选中集变化的副作用钩子（shell 在初始化时挂上）：
   * 对应 Vue 3 轨 `useFormatPainter` 里的 `watch(selectedIds)` —— 格式刷是以「选中集变化」为触发点的，
   * 点击选中、框选、图层面板选中都走这一条路径，不能只在拖拽收尾时同步。
   */
  onSelectionChanged?: () => void
  private setSelection(ids: Set<string>) {
    // 顶层选中与嵌套/单元格选中互斥：否则 selectedIds 指向根、resolveSelection 仍返回旧嵌套目标
    this.nestedSelection = null
    this.tableSelection = null
    this.selectedIds = ids
    this.onSelectionChanged?.()
    this.emit(false)
  }
  select(ids: Set<string>) { this.setSelection(new Set(ids)) }
  selectOne(id: string, additive = false) {
    if (additive) {
      const next = new Set(this.selectedIds)
      next.has(id) ? next.delete(id) : next.add(id)
      this.setSelection(next)
    } else this.setSelection(new Set([id]))
  }
  clearSelection() { this.setSelection(new Set()) }
  /**
   * 画布/图层「单击选中」：对应 Vue 3 轨 useDesignerState 的 selectElement。
   * · Ctrl/Cmd 点击 = 增删单个成员（Vue 3 轨 的 select(id, true)）
   * · 普通点击 = 整组选中（Vue 3 轨 的 getGroupedIds），组内成员被点中即选中全组
   */
  selectElement(id: string, multiple = false) {
    if (multiple) { this.selectOne(id, true); return }
    this.setSelection(new Set(this.group.getGroupedIds(this.elements, id)))
  }
  selectAll() { this.setSelection(new Set(this.elements.map((e) => e.id))) }
  get selectedElements(): RuntimeElement[] { return this.elements.filter((e) => this.selectedIds.has(e.id)) }
  get selectedElement(): RuntimeElement | null {
    const id = this.selectedIds.values().next().value
    return id ? this.elements.find((e) => e.id === id) ?? null : null
  }
  resetSelection() {
    this.selectedIds = new Set()
    this.tableSelection = null
    this.nestedSelection = null
    this.activePreviewBlockKey = null
    this.onSelectionChanged?.()
  }
  setTableSelection(s: CanvasTableSelection | null) {
    this.nestedSelection = null
    // 表格矩阵直接写选区（不经 setNestedSelection）时补上活动预览实例键，顶层表格选区不变
    const isTopLevel = !!s && (this.templateData.elements as RuntimeElement[]).some(e => e.id === s.elementId)
    this.tableSelection = s && this.activePreviewBlockKey && !isTopLevel
      ? { ...s, previewKey: this.activePreviewBlockKey }
      : s
    this.emit(false)
  }
  /** 切换循环预览活动实例：清除旧实例的单元格选区并回退单元格级路径，保持属性台仍指向模板路径 */
  setActivePreviewBlockKey(key: string | null) {
    if (this.activePreviewBlockKey === key) return
    this.activePreviewBlockKey = key
    if (this.tableSelection && this.tableSelection.previewKey !== key) this.tableSelection = null
    const last = this.nestedSelection?.steps[this.nestedSelection.steps.length - 1]
    if (last?.relation === 'cell') {
      this.nestedSelection = {
        rootId: this.nestedSelection!.rootId,
        steps: this.nestedSelection!.steps.slice(0, -1),
      }
    }
    this.emit(false)
  }

  /** 解析嵌套路径：root 限定在当前页内容区（与顶层编辑作用域一致） */
  resolvePath(path: ElementPath): { root: RuntimeElement; element: RuntimeElement } | null {
    const roots = this.templateData.elements as RuntimeElement[]
    const root = roots.find((el) => el.id === path.rootId)
    if (!root) return null
    const element = path.steps.length === 0 ? root : resolveElementPath({ elements: roots }, path)
    return element ? { root, element: element as RuntimeElement } : null
  }

  resolveSelection(): { root: RuntimeElement; element: RuntimeElement } | null {
    return this.nestedSelection ? this.resolvePath(this.nestedSelection) : null
  }

  /** 图层单击表格单元格时的选中元数据；与 tableSelection 同步，供渲染层区分单元格级选中。 */
  get selectedTableCell(): { tableId: string; row: number; column: number } | null {
    const path = this.nestedSelection
    const last = path?.steps[path.steps.length - 1]
    if (!path || !last || last.relation !== 'cell' || !this.tableSelection) return null
    return { tableId: this.tableSelection.elementId, row: last.row, column: last.column }
  }

  setNestedSelection(path: ElementPath | null): void {
    if (!path) {
      this.nestedSelection = null
      this.emit(false)
      return
    }
    const last = path.steps[path.steps.length - 1]
    if (last?.relation === 'cell') {
      const root = (this.templateData.elements as RuntimeElement[]).find((el) => el.id === path.rootId)
      const hit = resolveTableCellPath({ elements: this.templateData.elements as RuntimeElement[] }, path)
      if (!root || !hit || hit.cell.merged === true) {
        this.nestedSelection = null
        this.emit(false)
        return
      }
      this.nestedSelection = path
      this.tableSelection = {
        elementId: hit.table.id, r1: last.row, c1: last.column, r2: last.row, c2: last.column,
        ...(this.activePreviewBlockKey ? { previewKey: this.activePreviewBlockKey } : {}),
      }
      this.selectedIds = new Set([root.id])
      this.onSelectionChanged?.()
      this.emit(false)
      return
    }
    const resolved = this.resolvePath(path)
    this.nestedSelection = resolved ? path : null
    if (!resolved) { this.emit(false); return }
    this.tableSelection = null
    this.selectedIds = new Set([resolved.root.id])
    this.onSelectionChanged?.()
    this.emit(false)
  }

  /**
   * 嵌套目标的属性更新：就地改目标 options（历史快照在改前记录）。
   * 只有目标是表格根时仍走表格矩阵同步，单元格内子元素只做普通 patch。
   */
  updateElementAtPath(path: ElementPath, patch: Partial<RuntimeElement['options']>, record = true, allowStructure = false): boolean {
    const resolved = this.resolvePath(path)
    if (!resolved) return false
    // 锁定/合并目标在 store 层统一拒绝，UI 只负责展示原因；仅放行唯一的解锁写入
    const lock = this.pathLockRejection(path)
    if (lock) {
      const keys = Object.keys(patch)
      const unlockOnly = keys.length === 1 && keys[0] === 'locked' && patch.locked === false
      if (!unlockOnly || lock === 'invalid-path' || lock === 'merged') return false
    }
    // R9 结构字段守卫：children / tableRows 只能走结构编辑入口；表格属性台显式放行 tableRows 矩阵写回
    if (!allowStructure && Object.keys(patch).some(isStructureOptionField)) return false
    if (record) this.recordHistory()
    Object.assign(resolved.element.options, patch)
    if (resolved.element.printElementType?.type === 'table') {
      if (patch.tableRows) syncGridRows(resolved.element.options, this.tableSelection?.elementId === resolved.element.id ? this.tableSelection : undefined)
      syncTableElementSize(resolved.element.options)
    }
    projectAutoWidth(resolved.element)
    this.emit()
    return true
  }
  /**
   * 拖入嵌套目标：区块 children / 表格单元格 children。
   * 容器规则拒绝的类型直接返回 null（不记历史、不改模板）。
   */
  addNestedElement(
    path: ElementPath,
    input: { type?: Parameters<typeof createRuntimeElement>[0]; field?: PrintBusinessField; asLabel?: boolean; dropPoint?: PaperPoint; localDropPoint?: PaperPoint; insertIndex?: number },
  ): RuntimeElement | null {
    this.lastAddRejection = null
    this.lastAddRejectionHost = null
    const last = path.steps[path.steps.length - 1]
    const cellScope = last?.relation === 'cell'
    const resolved = this.resolvePath(path)
    if (!cellScope && !resolved) return null
    let host: ContainerHost = cellScope ? 'tableCell' : 'cell'
    let containerType: 'div' | 'cell' | null = null
    let flowHost = false
    let list: unknown[] | null = null
    let listOwner: { children?: unknown[] } | Record<string, unknown> | null = null
    let cellRect: { width: number; height: number } | null = null
    let containerBox: { width: number; height: number } | null = null
    let dropOffset = { left: 0, top: 0 }
    let containerEl: RuntimeElement | null = null
    const relation = 'children'
    const childPath: ElementPath = { rootId: path.rootId, steps: [...path.steps] }

    if (last?.relation === 'cell') {
      const table = this.resolvePrefix(path, path.steps.length - 1)
      const row = table?.options.tableRows?.[last.row]
      const cell = row?.cells?.[last.column]
      if (!table || !cell) return null
      listOwner = cell
      list = Array.isArray(cell.children) ? cell.children as unknown[] : null
      cellRect = { width: table.options.tableColWidths?.[last.column] ?? 0, height: row?.height ?? 0 }
      containerBox = cellRect
      childPath.steps.push({ relation, id: '' })
    } else {
      const target = resolved!.element
      const targetType = String(target.printElementType?.type ?? '')
      const isTargetContainer = targetType === 'div' || targetType === 'cell'
      const container = isTargetContainer
        ? target
        : this.resolvePrefix(path, Math.max(0, path.steps.length - 1))
      const cType = String(container?.printElementType?.type ?? '')
      if (!container || (cType !== 'div' && cType !== 'cell')) return null
      containerType = cType
      host = cType
      containerEl = container ?? null
      const opts = container.options as unknown as Record<string, unknown>
      listOwner = opts
      list = Array.isArray(opts.children) ? opts.children as unknown[] : null
      // 有效内容盒：首层布局容器 width/height 为 0 继承时必须按父内容盒计算，不能拿模型 0 当盒子
      const containerPath: ElementPath = isTargetContainer
        ? path
        : { rootId: path.rootId, steps: path.steps.slice(0, -1) }
      const contentBox = this.scopeContentBox(containerPath)
      containerBox = {
        width: contentBox?.width ?? 0,
        height: contentBox?.height ?? 0,
      }
      flowHost = cType === 'div' || opts.childLayout === 'flow'
      if (target !== container) {
        dropOffset = {
          left: typeof target.options.left === 'number' ? target.options.left : 0,
          top: typeof target.options.top === 'number' ? target.options.top : 0,
        }
        childPath.steps = [...path.steps.slice(0, -1), { relation, id: '' }]
      } else {
        childPath.steps = [...path.steps, { relation, id: '' }]
      }
    }

    const el = input.field
      ? (input.asLabel ? createFieldLabelElement(input.field) : createFieldElement(input.field))
      : input.type ? createRuntimeElement(input.type) : null
    if (!el) return null
    const childType = el.printElementType?.type ?? ''
    const baseAncestors = getAncestorContainerTypes({ elements: this.templateData.elements as RuntimeElement[] }, path)
    const ancestors = containerType && resolved?.element && (String(resolved.element.printElementType?.type ?? '') === containerType)
      ? [...baseAncestors, containerType]
      : baseAncestors
    if (!canPlaceContainerChild(host, childType, ancestors, { inZone: this.inZoneOfPath(path) })) {
      this.lastAddRejection = containerChildRejection(host, childType, ancestors, { inZone: this.inZoneOfPath(path) })
      this.lastAddRejectionHost = host
      return null
    }

    if (cellRect) {
      if (cellRect.width > 0) el.options.width = Math.min(el.options.width ?? 0, cellRect.width)
      if (cellRect.height > 0) el.options.height = Math.min(el.options.height ?? 0, cellRect.height)
    }
    // 流式容器不写坐标：排布由插入线与槽位算法决定
    if (!flowHost) {
      const local = input.localDropPoint
      if (local) {
        const elWidth = typeof el.options.width === 'number' && Number.isFinite(el.options.width) ? el.options.width : 0
        const elHeight = typeof el.options.height === 'number' && Number.isFinite(el.options.height) ? el.options.height : 0
        // 落点是视觉坐标：容器内容整体对齐后，子项视觉位置 = 模型坐标 + 对齐偏移，写回时扣除。
        const align = containerEl
          ? resolveDesignContainerAlignOffset(
              containerEl,
              (list ?? []) as RuntimeElement[],
              containerBox?.width ?? 0,
              containerBox?.height ?? 0,
            )
          : { x: 0, y: 0 }
        const rawLeft = local.x + dropOffset.left - align.x
        const rawTop = local.y + dropOffset.top - align.y
        const width = containerBox?.width ?? 0
        const height = containerBox?.height ?? 0
        el.options.left = Math.max(0, width > 0 ? Math.min(rawLeft, Math.max(0, width - elWidth)) : rawLeft)
        el.options.top = Math.max(0, height > 0 ? Math.min(rawTop, Math.max(0, height - elHeight)) : rawTop)
      } else {
        // 无落点：按已有子元素最大底边向下错开，避免全部叠在原点
        let bottom = 0
        for (const item of list ?? []) {
          const child = item as RuntimeElement
          const top = typeof child?.options?.top === 'number' ? child.options.top : 0
          const childHeight = typeof child?.options?.height === 'number' ? child.options.height : 0
          bottom = Math.max(bottom, top + childHeight)
        }
        el.options.left = 0
        el.options.top = list && list.length ? bottom + 1 : 0
      }
    }

    if (!list) {
      list = []
      ;(listOwner as Record<string, unknown>)[relation] = list
    }
    this.recordHistory()
    // 流式容器按落点插入；未给下标或绝对定位容器保持追加
    const insertAt = typeof input.insertIndex === 'number' && Number.isFinite(input.insertIndex)
      ? Math.max(0, Math.min(Math.floor(input.insertIndex), list.length))
      : list.length
    list.splice(insertAt, 0, el)
    childPath.steps[childPath.steps.length - 1] = { relation, id: el.id }
    this.setNestedSelection(childPath)
    this.emit()
    return el
  }

  /**
   * 单元格首个布局容器（div）的创建守卫。
   * 产品只有表格级锁定（TableCell 无 locked 字段），合并从属格不可写。
   */
  cellLayoutAddRejection(cellPath: ElementPath): CellLayoutRejection | null {
    const hit = resolveTableCellPath({ elements: this.templateData.elements as RuntimeElement[] }, cellPath)
    if (!hit) return 'invalid-path'
    if (hit.table.options.locked === true) return 'locked'
    if (hit.cell.merged === true) return 'merged'
    const children = Array.isArray(hit.cell.children) ? hit.cell.children as RuntimeElement[] : []
    if (children.some(child => String(child?.printElementType?.type ?? '') === 'div')) return 'has-div'
    return null
  }

  /**
   * 在表格单元格内创建首个布局容器：left/top/width/height 写 0 继承哨兵，
   * 其余 options 保持 createRuntimeElement('div') 出厂值；只记一条历史。
   */
  addLayoutContainerToCell(cellPath: ElementPath): { element: RuntimeElement; path: ElementPath } | null {
    if (this.cellLayoutAddRejection(cellPath)) return null
    const hit = resolveTableCellPath({ elements: this.templateData.elements as RuntimeElement[] }, cellPath)
    if (!hit) return null
    const el = createRuntimeElement('div')
    el.options.left = 0
    el.options.top = 0
    el.options.width = 0
    el.options.height = 0
    if (!Array.isArray(hit.cell.children)) hit.cell.children = []
    this.recordHistory()
    ;(hit.cell.children as RuntimeElement[]).push(el)
    const path = appendChildElementPath(cellPath, el.id)
    this.setNestedSelection(path)
    this.emit()
    return { element: el, path }
  }

  setPreview(ids: Set<string>) { this.previewIds = ids; this.emit(false) }

  /** 作用域宿主自身的锁定/合并拒绝（不包含类型与深度规则）。 */
  private scopeTargetLockRejection(scope: ElementPath): ScopeActionRejection | null {
    const last = scope.steps[scope.steps.length - 1]
    if (last?.relation === 'cell') {
      const hit = resolveTableCellPath({ elements: this.templateData.elements as RuntimeElement[] }, scope)
      if (!hit) return 'invalid-path'
      if (hit.table.options.locked === true) return 'locked'
      if (hit.cell.merged === true) return 'merged'
      return null
    }
    const el = this.resolvePath(scope)?.element
    if (!el) return 'invalid-path'
    if (el.options.locked === true) return 'locked'
    const cellPath = this.nearestTableCellPath(scope)
    if (!cellPath) return null
    const hit = resolveTableCellPath({ elements: this.templateData.elements as RuntimeElement[] }, cellPath)
    if (!hit) return 'invalid-path'
    if (hit.table.options.locked === true) return 'locked'
    if (hit.cell.merged === true) return 'merged'
    return null
  }

  /**
   * 目标解析：决定当前层添加某类型的实际写入层与模式。
   * `scopeAddRejection` 仍只回答“当前层直接放该类型是否允许”，这里负责重定向（单元格已有首层容器）
   * 与自动补区块（布局容器加叶子），不改变前者语义。
   */
  resolveScopeAddTarget(scope: ElementPath, type: string): ScopeAddResolution {
    const host = this.scopeHostType(scope)
    if (!host) return { rejection: 'invalid-scope' }
    const hostLock = this.scopeTargetLockRejection(scope)
    if (hostLock) return { rejection: hostLock === 'merged' ? 'merged' : 'locked' }
    const direct = this.scopeAddRejection(scope, type)
    const isLeaf = (CONTAINER_LEAF_TYPES as readonly string[]).includes(type)

    if (host === 'tableCell') {
      const hasDiv = this.cellLayoutAddRejection(scope) === 'has-div'
      if (type === 'div') {
        if (hasDiv) return { rejection: 'has-div' }
        if (direct) return { rejection: direct }
        return { target: { path: scope, mode: 'direct' } }
      }
      if (hasDiv) {
        const div = this.scopeDirectChildren(scope)
          .find(child => String(child.printElementType?.type ?? '') === 'div')
        if (!div) return { rejection: 'invalid-scope' }
        const divPath: ElementPath = {
          rootId: scope.rootId,
          steps: [...scope.steps, { relation: 'children', id: div.id }],
        }
        if (div.options.locked === true) return { rejection: 'locked' }
        if (isLeaf) return { target: { path: divPath, mode: 'wrap-block' } }
        if (type === 'cell') return { target: { path: divPath, mode: 'direct' } }
        return { rejection: direct ?? 'type-not-allowed' }
      }
      if (direct) return { rejection: direct }
      return { target: { path: scope, mode: 'direct' } }
    }

    if (host === 'div') {
      if (isLeaf) return { target: { path: scope, mode: 'wrap-block' } }
      if (direct) return { rejection: direct }
      return { target: { path: scope, mode: 'direct' } }
    }

    // 区块：只接受叶子
    if (direct) return { rejection: direct }
    return { target: { path: scope, mode: 'direct' } }
  }

  /**
   * 组合添加：先按 `resolveScopeAddTarget` 解析目标，再执行一次写入。
   * 布局容器加叶子时新建区块并放入叶子，区块与叶子共用一条历史记录。
   * `select: false` 供右键菜单在子容器内添加时保持当前层选中。
   */
  addContentToScope(
    scope: ElementPath,
    type: string,
    opts: { insertIndex?: number; localDropPoint?: PaperPoint; select?: boolean; field?: PrintBusinessField; asLabel?: boolean } = {},
  ): ScopeAddResult {
    const resolution = this.resolveScopeAddTarget(scope, type)
    if (!resolution.target) return { ok: false, rejection: resolution.rejection ?? 'invalid-scope' }
    const { path: targetPath, mode } = resolution.target

    if (mode === 'direct') {
      const last = targetPath.steps[targetPath.steps.length - 1]
      if (type === 'div' && last?.relation === 'cell') {
        const added = this.addLayoutContainerToCell(targetPath)
        return added
          ? { ok: true, mode, path: added.path }
          : { ok: false, rejection: 'invalid-scope' }
      }
      const el = this.addNestedElement(targetPath, {
        type: type as Parameters<typeof createRuntimeElement>[0],
        insertIndex: opts.insertIndex,
        localDropPoint: opts.localDropPoint,
        field: opts.field,
        asLabel: opts.asLabel,
      })
      return el && this.nestedSelection
        ? { ok: true, mode, path: this.nestedSelection }
        : { ok: false, rejection: 'invalid-scope' }
    }

    const list = this.containerChildrenAt(targetPath)
    if (!list) return { ok: false, rejection: 'invalid-scope' }
    const first = list.length === 0
    const block = createRuntimeElement('cell')
    const leaf = opts.field
      ? (opts.asLabel ? createFieldLabelElement(opts.field) : createFieldElement(opts.field))
      : createRuntimeElement(type as Parameters<typeof createRuntimeElement>[0])
    const layout = this.scopeLayoutInfo(targetPath)
    if (layout?.mode !== 'flow') {
      const box = this.scopeContentBox(targetPath)
      const width = box?.width ?? 0
      const height = box?.height ?? 0
      const blockW = typeof block.options.width === 'number' ? block.options.width : 0
      const blockH = typeof block.options.height === 'number' ? block.options.height : 0
      let bottom = 0
      for (const item of list) {
        const child = item as RuntimeElement
        const top = typeof child.options.top === 'number' ? child.options.top : 0
        const childH = typeof child.options.height === 'number' ? child.options.height : 0
        bottom = Math.max(bottom, top + childH)
      }
      block.options.left = 0
      block.options.top = list.length ? bottom + 1 : 0
      if (width > 0) block.options.left = Math.max(0, Math.min(block.options.left, Math.max(0, width - blockW)))
      if (height > 0) block.options.top = Math.max(0, Math.min(block.options.top, Math.max(0, height - blockH)))
    }
    leaf.options.left = 0
    leaf.options.top = 0
    block.options.children = [leaf] as never
    this.recordHistory()
    list.push(block)
    const blockPath = appendChildElementPath(targetPath, block.id)
    const leafPath = appendChildElementPath(blockPath, leaf.id)
    if (opts.select !== false) this.setNestedSelection(first ? leafPath : blockPath)
    this.emit()
    return { ok: true, mode, path: first ? leafPath : blockPath, blockPath, first }
  }

  /** 当前层动作（删除/移动/复制/进入/写入）拒绝原因；null 表示可执行。 */
  scopeActionRejection(path: ElementPath): ScopeActionRejection | null {
    return this.pathLockRejection(path)
  }

  /** 路径目标及其最近表格单元格的锁定/合并拒绝；null 表示可写。 */
  private pathLockRejection(path: ElementPath): ScopeActionRejection | null {
    const last = path.steps[path.steps.length - 1]
    if (last?.relation === 'cell') {
      const hit = resolveTableCellPath({ elements: this.templateData.elements as RuntimeElement[] }, path)
      if (!hit) return 'invalid-path'
      if (hit.table.options.locked === true) return 'locked'
      if (hit.cell.merged === true) return 'merged'
      return null
    }
    const resolved = this.resolvePath(path)
    if (!resolved) return 'invalid-path'
    if (resolved.element.options.locked === true) return 'locked'
    const cellPath = this.nearestTableCellPath(path)
    if (!cellPath) return null
    const hit = resolveTableCellPath({ elements: this.templateData.elements as RuntimeElement[] }, cellPath)
    if (!hit) return 'invalid-path'
    if (hit.table.options.locked === true) return 'locked'
    if (hit.cell.merged === true) return 'merged'
    return null
  }

  /**
   * 删除当前层直接子节点：校验路径与锁定，删除整个节点（含后代），一步撤销恢复。
   * 返回结果与拒绝原因，供键盘/右键/属性台统一提示。
   */
  deleteDirectChild(path: ElementPath): { ok: boolean; reason?: ScopeActionRejection } {
    const entry = this.listEntryOf(path)
    if (!entry) return { ok: false, reason: 'invalid-path' }
    const lock = this.pathLockRejection(path)
    if (lock) return { ok: false, reason: lock }
    this.recordHistory()
    entry.list.splice(entry.index, 1)
    this.nestedSelection = null
    this.selectedIds = new Set([path.rootId])
    this.emit()
    return { ok: true }
  }

  /**
   * 当前层同级复制：克隆整棵子树、重生成 id、按粘贴规则重映射组 id，
   * 流式插在原节点之后，自由布局偏移 (+1mm, +1mm) 并夹紧在父有效内容盒内。
   */
  duplicateSubtreeAtPath(path: ElementPath): { ok: boolean; path?: ElementPath; reason?: ScopeActionRejection } {
    const entry = this.listEntryOf(path)
    if (!entry) return { ok: false, reason: 'invalid-path' }
    const lock = this.pathLockRejection(path)
    if (lock) return { ok: false, reason: lock }
    const src = entry.list[entry.index] as RuntimeElement
    if (!src) return { ok: false, reason: 'invalid-path' }
    const copy = clone(src)
    regenerateSubtreeIds(copy)
    const counts = new Map<string, number>()
    collectSubtreeGroupCounts(copy, counts)
    const groupIdMap = new Map<string, string | undefined>()
    for (const [gid, count] of counts) groupIdMap.set(gid, count >= 2 ? generateGroupId() : undefined)
    remapSubtreeGroupIds(copy, groupIdMap)
    const parentPath: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
    if (this.scopeLayoutInfo(parentPath)?.mode !== 'flow') {
      const box = this.scopeContentBox(parentPath)
      const width = box?.width ?? 0
      const height = box?.height ?? 0
      const w = typeof copy.options.width === 'number' ? copy.options.width : 0
      const h = typeof copy.options.height === 'number' ? copy.options.height : 0
      const srcLeft = typeof src.options.left === 'number' ? src.options.left : 0
      const srcTop = typeof src.options.top === 'number' ? src.options.top : 0
      copy.options.left = width > 0 ? Math.max(0, Math.min(srcLeft + 1, Math.max(0, width - w))) : srcLeft + 1
      copy.options.top = height > 0 ? Math.max(0, Math.min(srcTop + 1, Math.max(0, height - h))) : srcTop + 1
    }
    this.recordHistory()
    entry.list.splice(entry.index + 1, 0, copy)
    const nextPath: ElementPath = {
      rootId: path.rootId,
      steps: [...parentPath.steps, { relation: 'children', id: copy.id }],
    }
    this.setNestedSelection(nextPath)
    this.emit()
    return { ok: true, path: nextPath }
  }


  commitPreview() { this.previewIds = new Set(); this.emit(false) }

  // ─── 参考线（常驻，存于当前页 templateData.guides）───
  addGuide(type: 'vertical' | 'horizontal', positionMm: number) {
    const list = this.templateData.guides ?? []
    this.templateData.guides = [...list, { id: generateId(), type, position: Math.round(positionMm * 10) / 10 }]
    this.emit()
  }
  moveGuide(id: string, positionMm: number) {
    const list = this.templateData.guides ?? []
    this.templateData.guides = list.map(g => g.id === id
      ? { ...g, position: Math.round(positionMm * 10) / 10 } : g)
    this.emit(false)
  }
  removeGuide(id: string) {
    this.templateData.guides = (this.templateData.guides ?? []).filter(g => g.id !== id)
    this.emit()
  }

  // ─── 元素增删改 ───
  addElement(type: Parameters<typeof createRuntimeElement>[0], options: Partial<RuntimeElement['options']> = {}, dropPoint?: PaperPoint) {
    const el = createRuntimeElement(type, options)
    // 落点归区（对应 Vue 3 轨 placeAtDropPoint）：类型不允许进页眉/页脚时拒绝添加并提示
    if (dropPoint && !this.placeAtDropPoint(el, dropPoint)) return el
    this.recordHistory()
    ;(this.templateData.elements as RuntimeElement[]).push(el)
    this.select(new Set([el.id]))
    this.emit()
    return el
  }

  addFieldElement(
    field: PrintBusinessField,
    options: Partial<RuntimeElement['options']> = {},
    dropPoint?: PaperPoint,
    asLabel = false,
  ) {
    // core 的 createFieldElement 只接收字段本身，位置/尺寸由调用方补写；
    // asLabel：Ctrl/Cmd 拖放，生成内容为字段中文名的静态文本元素
    const el = asLabel ? createFieldLabelElement(field) : createFieldElement(field)
    Object.assign(el.options, options)
    if (dropPoint && !this.placeAtDropPoint(el, dropPoint)) return el
    this.recordHistory()
    ;(this.templateData.elements as RuntimeElement[]).push(el)
    this.select(new Set([el.id]))
    this.emit()
    return el
  }

  /**
   * 按落点把新元素放进对应区域（Vue 3 轨 的 placeAtDropPoint）：
   * dropPoint 为纸面 mm；页眉/页脚不允许的类型返回 false（调用方不加入元素）。
   */
  private placeAtDropPoint(el: RuntimeElement, dropPoint: PaperPoint): boolean {
    const t = this.templateData
    const zone = zoneFromPaperPoint(t, dropPoint.x, dropPoint.y)
    if (zone !== 'content' && !isZoneAllowedType(el.printElementType.type)) {
      alert('该元素类型不能放入页眉/页脚')
      return false
    }
    const rect = getZoneRects(t)[zone]
    el.zone = zone
    el.options.left = dropPoint.x - rect.left
    el.options.top = dropPoint.y - rect.top
    if (zone !== 'content') clampToZone(el, rect)
    return true
  }

  /** 路径前缀解析：length 为 0 时返回根元素 */
  private resolvePrefix(path: ElementPath, length: number): RuntimeElement | null {
    if (length === 0) return this.resolvePath({ rootId: path.rootId, steps: [] })?.root ?? null
    return resolveElementPath(
      { elements: this.templateData.elements as RuntimeElement[] },
      { rootId: path.rootId, steps: path.steps.slice(0, length) },
    ) ?? null
  }

  /**
   * 容器自身的子元素列表（path 指向容器，而不是某个子元素）：
   * 支持 div / cell 的 options.children 与表格单元格 children 两种存储位置。
   */
  containerChildrenAt(path: ElementPath): RuntimeElement[] | null {
    const last = path.steps[path.steps.length - 1]
    if (last?.relation === 'cell') {
      const table = this.resolvePrefix(path, path.steps.length - 1)
      const cell = table?.options.tableRows?.[last.row]?.cells?.[last.column]
      if (!cell) return null
      return Array.isArray(cell.children) ? cell.children as RuntimeElement[] : []
    }
    const el = this.resolvePath(path)?.element
    if (!el) return null
    const list = (el.options as unknown as Record<string, unknown>).children
    return Array.isArray(list) ? list as RuntimeElement[] : []
  }

  /** 路径最后一步所在的容器数组（区块 children 或表格单元格 children） */
  private containerListOf(path: ElementPath): unknown[] | null {
    const last = path.steps[path.steps.length - 1]
    if (!last || last.relation === 'cell') return null
    const parentSteps = path.steps.slice(0, -1)
    const prev = parentSteps[parentSteps.length - 1]
    if (prev && prev.relation === 'cell') {
      const table = this.resolvePrefix(path, parentSteps.length - 1)
      const rows = table?.options.tableRows
      return (rows?.[prev.row]?.cells?.[prev.column]?.children as unknown[] | undefined) ?? null
    }
    const parent = this.resolvePrefix(path, parentSteps.length)
    const list = (parent?.options as Record<string, unknown> | undefined)?.[last.relation]
    return Array.isArray(list) ? list : null
  }

  deleteSelected() {
    if (this.nestedSelection) {
      const path = this.nestedSelection
      const last = path.steps[path.steps.length - 1]
      if (!last || last.relation === 'cell') { this.resetSelection(); this.emit(); return }
      this.deleteDirectChild(path)
      return
    }
    if (!this.selectedIds.size) return
    this.recordHistory()
    this.templateData.elements = (this.templateData.elements as RuntimeElement[])
      .filter((e) => !this.selectedIds.has(e.id))
    this.selectedIds = new Set()
    this.emit()
  }

  /** 路径目标在父容器数组中的位置（div/cell/表格单元格 children 通用） */
  private listEntryOf(path: ElementPath): { list: unknown[]; index: number } | null {
    const last = path.steps[path.steps.length - 1]
    if (!last || last.relation === 'cell') return null
    const list = this.containerListOf(path)
    if (!list) return null
    const index = list.findIndex(item => (item as RuntimeElement).id === last.id)
    return index >= 0 ? { list, index } : null
  }

  /** 从容器移出子元素：删除后选中收回父级（父级是页面根时回到根元素） */
  removeElementAtPath(path: ElementPath): boolean {
    const entry = this.listEntryOf(path)
    if (!entry) return false
    if (this.pathLockRejection(path)) return false
    this.recordHistory()
    entry.list.splice(entry.index, 1)
    const parent: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
    this.nestedSelection = null
    this.selectedIds = new Set([path.rootId])
    if (parent.steps.length) this.setNestedSelection(parent)
    else this.emit()
    return true
  }

  /** 同容器内上移/下移子元素（保留当前嵌套选中） */
  moveElementAtPath(path: ElementPath, direction: 1 | -1): boolean {
    const entry = this.listEntryOf(path)
    if (!entry) return false
    if (this.pathLockRejection(path)) return false
    const next = entry.index + direction
    if (next < 0 || next >= entry.list.length) return false
    this.recordHistory()
    const [item] = entry.list.splice(entry.index, 1)
    entry.list.splice(next, 0, item)
    this.emit()
    return true
  }

  /** 容器路径 → 宿主类型；非容器返回 null */
  private containerHostOf(path: ElementPath): ContainerHost | null {
    const last = path.steps[path.steps.length - 1]
    if (last?.relation === 'cell') return 'tableCell'
    const el = this.resolvePath(path)?.element
    const type = String(el?.printElementType?.type ?? '')
    return type === 'div' || type === 'cell' ? type : null
  }

  /**
   * 路径前缀的纸面绝对偏移（mm）：累加根元素、各层元素 left/top；
   * 表格单元格按列宽前缀与行高前缀换算。
   */
  private absoluteOffsetOf(path: ElementPath): { x: number; y: number } {
    const root = this.resolvePath({ rootId: path.rootId, steps: [] })?.root
    let x = typeof root?.options.left === 'number' ? root.options.left : 0
    let y = typeof root?.options.top === 'number' ? root.options.top : 0
    for (let i = 0; i < path.steps.length; i++) {
      const step = path.steps[i]!
      if (step.relation === 'cell') {
        const table = this.resolvePrefix(path, i)
        const widths = table?.options.tableColWidths ?? []
        const rows = table?.options.tableRows ?? []
        x += widths.slice(0, step.column).reduce((sum, w) => sum + (w || 0), 0)
        y += rows.slice(0, step.row).reduce((sum, row) => sum + (row.height || 0), 0)
      } else {
        const el = this.resolvePrefix(path, i + 1)
        x += typeof el?.options.left === 'number' ? el.options.left : 0
        y += typeof el?.options.top === 'number' ? el.options.top : 0
      }
    }
    return { x, y }
  }

  /**
   * 跨容器移动子元素：保留元素本体与样式，只换所在 children 数组；
   * 跨父级时按绝对偏移换算 left/top，视觉位置不跳。非法组合或移进自身子树返回 null。
   */
  moveElementTo(fromPath: ElementPath, toContainerPath: ElementPath, insertIndex?: number): ElementPath | null {
    const last = fromPath.steps[fromPath.steps.length - 1]
    if (!last || last.relation === 'cell') return null
    // 不能把容器移进它自己的子树
    if (isElementPathPrefix(fromPath, toContainerPath)) return null
    const source = this.listEntryOf(fromPath)
    const targetHost = this.containerHostOf(toContainerPath)
    const targetList = this.containerChildrenAt(toContainerPath)
    if (!source || !targetHost || !targetList) return null
    // 锁定源或锁定目标容器一律拒绝，不能只在按钮上禁用
    if (this.pathLockRejection(fromPath)) return null
    if (this.scopeTargetLockRejection(toContainerPath)) return null
    const moved = source.list[source.index] as RuntimeElement
    const childType = String(moved.printElementType?.type ?? '')
    const sameList = source.list === targetList
    if (!sameList) {
      const baseAncestors = getAncestorContainerTypes(
        { elements: this.templateData.elements as RuntimeElement[] }, toContainerPath,
      )
      const ancestors = targetHost === 'div' || targetHost === 'cell'
        ? [...baseAncestors, targetHost]
        : baseAncestors
      if (!canPlaceContainerChild(targetHost, childType, ancestors, { inZone: this.inZoneOfPath(toContainerPath) })) return null
    }
    let at = typeof insertIndex === 'number' && Number.isFinite(insertIndex)
      ? Math.max(0, Math.min(Math.floor(insertIndex), targetList.length))
      : targetList.length
    if (sameList) {
      if (source.index < at) at--
      if (source.index === at) return fromPath
    }
    const sourceParent: ElementPath = { rootId: fromPath.rootId, steps: fromPath.steps.slice(0, -1) }
    const fromOffset = this.absoluteOffsetOf(sourceParent)
    const toOffset = this.absoluteOffsetOf(toContainerPath)
    // 两个容器的内容整体对齐偏移不同：视觉位置 = 模型坐标 + 容器偏移，迁移后要扣掉差值才不跳。
    const fromAlign = this.containerAlignOffsetAtPath(sourceParent)
    const toAlign = this.containerAlignOffsetAtPath(toContainerPath)
    this.recordHistory()
    source.list.splice(source.index, 1)
    moved.options.left += fromOffset.x - toOffset.x + fromAlign.x - toAlign.x
    moved.options.top += fromOffset.y - toOffset.y + fromAlign.y - toAlign.y
    targetList.splice(at, 0, moved)
    const nextPath: ElementPath = {
      rootId: toContainerPath.rootId,
      steps: [...toContainerPath.steps, { relation: 'children', id: moved.id }],
    }
    this.setNestedSelection(nextPath)
    this.emit()
    return nextPath
  }

  /** 把子元素移出当前容器：父级仍是容器就移入父级，否则回到页面顶层。 */
  moveElementToParent(path: ElementPath): ElementPath | null {
    const source = this.listEntryOf(path)
    if (!source) return null
    const moved = source.list[source.index] as RuntimeElement
    if (!moved) return null
    const parentPath: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
    const parentHost = parentPath.steps.length ? this.containerHostOf(parentPath) : null
    // 表格单元格没有上层容器（表格不是容器），直接回到页面；其余情况移入父容器。
    if (parentHost && parentHost !== 'tableCell') {
      return this.moveElementTo(path, parentPath, this.containerChildrenAt(parentPath)?.length)
    }
    return this.moveElementToPage(path)
  }

  /** 把子元素移到页面顶层，并按祖先绝对偏移换算为纸面坐标。 */
  moveElementToPage(path: ElementPath): ElementPath | null {
    const source = this.listEntryOf(path)
    if (!source) return null
    if (this.pathLockRejection(path)) return null
    const moved = source.list[source.index] as RuntimeElement
    if (!moved) return null
    const parentPath: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
    const fromOffset = this.absoluteOffsetOf(parentPath)
    const fromAlign = this.containerAlignOffsetAtPath(parentPath)
    this.recordHistory()
    source.list.splice(source.index, 1)
    moved.options.left += fromOffset.x + fromAlign.x
    moved.options.top += fromOffset.y + fromAlign.y
    ;(this.templateData.elements as RuntimeElement[]).push(moved)
    this.nestedSelection = null
    this.selectedIds = new Set([moved.id])
    this.emit()
    return { rootId: moved.id, steps: [] }
  }

  /** 拖拽/缩放过程中的实时值：只进 live 层，不落历史也不触发全量重渲染 */
  livePatch(id: string, patch: Partial<RuntimeElement['options']>) {
    const base = (this.templateData.elements as RuntimeElement[]).find((e) => e.id === id)
    if (!base) return
    const prev = this.live.get(id) ?? base
    const next = { ...prev, options: { ...prev.options, ...patch } }
    projectAutoWidth(next)
    this.live.set(id, next)
  }

  /** 交互结束：把 live 层落回元素并记一条历史（与 Vue 3 轨的「一次拖拽一条记录」同口径） */
  commitLive() {
    if (!this.live.size) return
    this.recordHistory()
    const els = this.templateData.elements as RuntimeElement[]
    for (const [id, el] of this.live) {
      const target = els.find((e) => e.id === id)
      if (target) {
        Object.assign(target.options, el.options)
        projectAutoWidth(target)
      }
    }
    this.live.clear()
    this.emit()
  }

  /**
   * 嵌套子元素的有效画布几何（mm）：宽/高为 0 时按父内容盒继承，与表格单元格渲染同口径。
   * 缩放起点必须用这份几何，否则 0×0 的布局容器第一次拖手柄会从 0 跳变。
   */
  resolveNestedDisplayBox(path: ElementPath): { left: number; top: number; width: number; height: number } {
    const el = this.resolvePath(path)?.element
    const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
    const authored = {
      left: num(el?.options?.left),
      top: num(el?.options?.top),
      width: num(el?.options?.width),
      height: num(el?.options?.height),
    }
    if (!el) return authored
    const type = String(el.printElementType?.type ?? '')
    const template = { elements: this.templateData.elements as RuntimeElement[] }
    const parentStep = path.steps[path.steps.length - 2]
    if (parentStep?.relation === 'cell') {
      if (type !== 'div') return authored
      if (authored.width > 0 && authored.height > 0) return authored
      const table = this.resolvePrefix(path, path.steps.length - 2)
      const cell = table?.options.tableRows?.[parentStep.row]?.cells?.[parentStep.column]
      if (!table || !cell) return authored
      const defaultPadding = table.options.tableDefaultPadding ?? 1
      return resolveInheritedNestedBox(authored, {
        contentWidth: cellFitWidthMm(table.options.tableColWidths ?? [], parentStep.column, cell, defaultPadding),
        contentHeight: cellFitCapMm(table.options.tableRows ?? [], parentStep.row, cell, defaultPadding),
        padding: resolveTableCellPadding(cell as unknown as Record<string, unknown>, defaultPadding),
      })
    }
    const parentPath: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
    const parent = this.resolvePath(parentPath)?.element
    const parentType = String(parent?.printElementType?.type ?? '')
    if (parent && (parentType === 'div' || parentType === 'cell')) {
      const children = resolveScopeDirectChildren<RuntimeElement>(template, parentPath).map(item => item.element)
      const authoredWidth = typeof parent.options.width === 'number' && Number.isFinite(parent.options.width)
        ? parent.options.width
        : 0
      // 父容器显示盒（含 0 维度继承）：宽用作列宽/换行参照，高用作对齐的内容盒高。
      const parentDisplay = path.steps.length > 1 ? this.resolveNestedDisplayBox(parentPath) : null
      const parentOuterWidth = authoredWidth > 0
        ? authoredWidth
        : parentDisplay?.width ?? 0
      const slot = computeDesignSlotsFor(parent, children, parentOuterWidth, parentDisplay?.height ?? 0)
        .find(item => item.element.id === el.id)
      if (slot) {
        return { left: slot.left, top: slot.top, width: slot.width, height: slot.height }
      }
    }
    return authored
  }

  /**
   * 容器内容整体对齐偏移（mm）：与画布槽位同一份计算，供拖拽 / 落点写回时扣除。
   * 表格单元格本身没有容器对齐语义（单元格 align/valign 只作用于直接文本），返回 0。
   */
  containerAlignOffsetAtPath(containerPath: ElementPath): { x: number; y: number } {
    const container = this.resolvePath(containerPath)?.element
    if (!container) return { x: 0, y: 0 }
    const type = String(container.printElementType?.type ?? '')
    if (type !== 'div' && type !== 'cell') return { x: 0, y: 0 }
    const children = this.scopeDirectChildren(containerPath)
    const box = this.resolveNestedDisplayBox(containerPath)
    return resolveDesignContainerAlignOffset(container, children, box.width, box.height)
  }

  /** 路径能否作为作用域编辑目标：div/cell 或可进入的表格单元格（含空单元格），且未锁定 */
  canEnterScope(path: ElementPath): boolean {
    const template = { elements: this.templateData.elements as RuntimeElement[] }
    const last = path.steps[path.steps.length - 1]
    if (last?.relation === 'cell') {
      const hit = resolveTableCellPath(template, path)
      if (!hit || hit.cell.merged === true || hit.table.options.locked) return false
      return true
    }
    const el = resolveElementPath(template, path)
    if (!el || el.options.locked) return false
    const type = String(el.printElementType?.type ?? '')
    return type === 'div' || type === 'cell'
  }

  /** 作用域直接子节点路径（只含当前作用域的一层，顺序与模型一致） */
  scopeDirectChildPaths(scope: ElementPath): ElementPath[] {
    const template = { elements: this.templateData.elements as RuntimeElement[] }
    return resolveScopeDirectChildren<RuntimeElement>(template, scope).map(entry => entry.path)
  }

  /** 作用域直接子节点（只含当前作用域的一层，顺序与模型一致） */
  scopeDirectChildren(scope: ElementPath): RuntimeElement[] {
    const template = { elements: this.templateData.elements as RuntimeElement[] }
    return resolveScopeDirectChildren<RuntimeElement>(template, scope).map(entry => entry.element)
  }

  /** 路径上最近的表格单元格前缀（含自身），没有返回 null。 */
  nearestTableCellPath(path: ElementPath): ElementPath | null {
    for (let i = path.steps.length - 1; i >= 0; i--) {
      if (path.steps[i]!.relation !== 'cell') continue
      return { rootId: path.rootId, steps: path.steps.slice(0, i + 1) }
    }
    return null
  }

  /** 当前选中的单个表格单元格路径：多选或没有单元格返回 null。 */
  selectedTableCellPath(): ElementPath | null {
    const sel = this.tableSelection
    if (sel) {
      if (sel.r1 !== sel.r2 || sel.c1 !== sel.c2) return null
      const nested = this.nestedSelection
      const last = nested?.steps[nested.steps.length - 1]
      if (nested && last?.relation === 'cell' && last.row === sel.r1 && last.column === sel.c1) return nested
      return { rootId: sel.elementId, steps: [{ relation: 'cell', row: sel.r1, column: sel.c1 }] }
    }
    return this.nestedSelection ? this.nearestTableCellPath(this.nestedSelection) : null
  }

  /** 当前作用域的宿主类型：表格单元格 / div / cell。 */
  scopeHostType(scope: ElementPath): ContainerHost | null {
    const template = { elements: this.templateData.elements as RuntimeElement[] }
    const target = resolveScopeTarget<RuntimeElement>(template, scope)
    if (!target) return null
    if (target.kind === 'cell') return 'tableCell'
    const type = String(target.element?.printElementType?.type ?? '')
    return type === 'div' || type === 'cell' ? type : null
  }

  /** 当前作用域新增指定类型子元素被拒绝的原因；null 表示允许。 */
  scopeAddRejection(scope: ElementPath, type: string): ScopeAddRejection | null {
    const template = { elements: this.templateData.elements as RuntimeElement[] }
    const target = resolveScopeTarget<RuntimeElement>(template, scope)
    if (!target) return 'invalid-scope'
    let host: ContainerHost
    if (target.kind === 'cell') {
      const hit = resolveTableCellPath(template, scope)
      if (!hit) return 'invalid-scope'
      if (hit.table.options.locked === true) return 'locked'
      if (hit.cell.merged === true) return 'merged'
      // 同级已有 div 时 containerChildRejection 看不到，必须单独查
      if (type === 'div' && this.cellLayoutAddRejection(scope) === 'has-div') return 'has-div'
      host = 'tableCell'
    } else {
      const el = target.element
      if (!el) return 'invalid-scope'
      if (el.options.locked === true) return 'locked'
      const type2 = String(el.printElementType?.type ?? '')
      if (type2 !== 'div' && type2 !== 'cell') return 'invalid-scope'
      host = type2
    }
    const ancestors = getAncestorContainerTypes(template, scope)
    if (target.kind === 'element' && String(target.element?.printElementType?.type ?? '') === host) ancestors.push(host)
    return containerChildRejection(host, type, ancestors, { inZone: this.inZoneOfPath(scope) })
  }

  /** 路径根节点位于页眉/页脚区域时为 true（页眉/页脚禁止嵌套表格，含静态 div 间接包装） */
  private inZoneOfPath(path: ElementPath): boolean {
    const root = (this.templateData.elements as RuntimeElement[]).find(el => el.id === path.rootId)
    return root?.zone === 'header' || root?.zone === 'footer'
  }

  /** 当前节点按既有模型允许的布局能力：自由定位或流式重排。 */
  scopeLayoutInfo(scope: ElementPath): ScopeLayoutInfo | null {
    const template = { elements: this.templateData.elements as RuntimeElement[] }
    const target = resolveScopeTarget<RuntimeElement>(template, scope)
    if (!target) return null
    if (target.kind === 'cell') {
      return { mode: 'free', direction: 'row', columns: 0, canResizeWidth: true, canResizeHeight: true }
    }
    const el = target.element
    if (!el) return null
    const type = String(el.printElementType?.type ?? '')
    const o = el.options as unknown as Record<string, unknown>
    if (type === 'cell' && o.childLayout !== 'flow') {
      return { mode: 'free', direction: 'row', columns: 0, canResizeWidth: true, canResizeHeight: true }
    }
    if (type !== 'div' && type !== 'cell') return null
    const direction = o.direction === 'column' ? 'column' : 'row'
    const columns = type === 'div' && typeof o.columns === 'number' && Number.isFinite(o.columns)
      ? Math.max(0, Math.floor(o.columns))
      : 0
    return {
      mode: 'flow',
      direction,
      columns,
      // div 的列向排布与固定列位由父内容宽度分配宽度；cell(flow) 的宽高均按子项自身设置参与排布。
      canResizeWidth: type === 'cell' || (direction === 'row' && columns === 0),
      canResizeHeight: true,
    }
  }

  /** 把嵌套子元素几何钳进父内容盒（供作用域键盘微调复用既有约束口径） */
  clampNestedBoxAtPath(
    path: ElementPath,
    box: { left?: number; top?: number; width?: number; height?: number },
  ): typeof box {
    return this.clampToParentContentBox(path, box)
  }

  /**
   * 作用域内容盒（mm）：宽高为子节点可用内容区，padding 为盒内边距。
   * 固定容器扣除四边 padding；表格单元格与自动高度容器按子节点下边界撑开。
   */
  scopeContentBox(scope: ElementPath): {
    width: number; height: number
    padding: { top: number; right: number; bottom: number; left: number }
    autoHeight: boolean
  } | null {
    const template = { elements: this.templateData.elements as RuntimeElement[] }
    const target = resolveScopeTarget<RuntimeElement>(template, scope)
    if (!target) return null

    // 表格单元格：可用内容宽高与渲染同口径（cellFit* 已扣内边距与边框）
    if (target.kind === 'cell') {
      const last = scope.steps[scope.steps.length - 1]
      if (!last || last.relation !== 'cell') return null
      const table = this.resolvePrefix(scope, scope.steps.length - 1)
      if (!table) return null
      const cell = table.options.tableRows?.[last.row]?.cells?.[last.column]
      if (!cell) return null
      const defaultPadding = table.options.tableDefaultPadding ?? 1
      const padding = resolveTableCellPadding(cell as unknown as Record<string, unknown>, defaultPadding)
      const width = cellFitWidthMm(table.options.tableColWidths ?? [], last.column, cell, defaultPadding)
      const minHeight = cellFitCapMm(table.options.tableRows ?? [], last.row, cell, defaultPadding)
      let contentBottom = 0
      for (const item of resolveScopeDirectChildren<RuntimeElement>(template, scope)) {
        const box = this.resolveNestedDisplayBox(item.path)
        contentBottom = Math.max(contentBottom, box.top + box.height)
      }
      return { width, height: Math.max(minHeight, contentBottom), padding, autoHeight: true }
    }

    const el = target.element
    if (!el) return null
    const type = String(el.printElementType?.type ?? '')
    const pad = resolveContainerPadding(el.options)
    const modelWidth = typeof el.options.width === 'number' && Number.isFinite(el.options.width) ? el.options.width : 0
    const modelHeight = typeof el.options.height === 'number' && Number.isFinite(el.options.height) ? el.options.height : 0
    const width = Math.max(0, modelWidth - pad.left - pad.right)

    if (type === 'cell') {
      const opts = el.options as unknown as Record<string, unknown>
      const flowCell = opts.childLayout === 'flow'
      const autoHeight = flowCell || modelHeight <= 0
      const minHeight = Math.max(0, modelHeight - pad.top - pad.bottom)
      if (autoHeight) {
        let contentBottom = 0
        for (const item of resolveScopeDirectChildren<RuntimeElement>(template, scope)) {
          const box = this.resolveNestedDisplayBox(item.path)
          contentBottom = Math.max(contentBottom, box.top + box.height)
        }
        return { width, height: Math.max(minHeight, contentBottom), padding: pad, autoHeight: true }
      }
      return { width, height: minHeight, padding: pad, autoHeight: false }
    }

    if (type === 'div') {
      const natural = measureDesignItemSize(el, this.parentContentWidthFor(scope))
      // 首层布局容器 width/height 为 0 是继承哨兵：不能把模型 0 当容器尺寸，
      // 回落到显示层有效盒（表格单元格内容盒 / 父容器槽位）。
      const inherited = this.resolveNestedDisplayBox(scope)
      const outerWidth = modelWidth > 0 ? modelWidth : Math.max(natural.width, inherited.width)
      const outerHeight = modelHeight > 0 ? modelHeight : Math.max(natural.height, inherited.height)
      return {
        width: Math.max(0, outerWidth - pad.left - pad.right),
        height: Math.max(0, outerHeight - pad.top - pad.bottom),
        padding: pad,
        autoHeight: modelHeight <= 0,
      }
    }

    const height = Math.max(0, modelHeight - pad.top - pad.bottom)
    return { width, height, padding: pad, autoHeight: false }
  }

  /** 当前节点所在父内容区的可用宽度（mm），供流式自然宽度/高度测量使用。 */
  private parentContentWidthFor(path: ElementPath): number {
    if (path.steps.length === 0) return 0
    const parentPath: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
    const last = parentPath.steps[parentPath.steps.length - 1]
    if (last?.relation === 'cell') {
      const table = this.resolvePrefix(parentPath, parentPath.steps.length - 1)
      const cell = table?.options.tableRows?.[last.row]?.cells?.[last.column]
      if (!table || !cell) return 0
      const defaultPadding = table.options.tableDefaultPadding ?? 1
      return cellFitWidthMm(table.options.tableColWidths ?? [], last.column, cell, defaultPadding)
    }
    return this.scopeContentBox(parentPath)?.width ?? 0
  }

  /** 当前缩放百分比下的视图 px/mm */
  pxPerMmAtViewScale(scalePercent: number): number {
    return mmToPixels(1) * (scalePercent / 100)
  }

  /**
   * R6：把嵌套子元素的几何先钳进父容器内容盒（扣除 contentPadding），不使用页面级参照系。
   * 取父容器分两步：路径末步为 children 时，父容器 = 前缀解析；末步为 cell 时父为表格单元格，
   * 用列宽/行高扣 padding。容器取不到尺寸时退回不钳（与既有布局口径一致）。
   */
  private clampToParentContentBox(
    path: ElementPath,
    box: { left?: number; top?: number; width?: number; height?: number },
  ): typeof box {
    const last = path.steps[path.steps.length - 1]
    if (!last) return box
    let parentWidth = 0
    let parentHeight = 0
    let pad = { top: 0, right: 0, bottom: 0, left: 0 }
    // 父容器 = 末步之前的那一段。若父前缀以 cell 结尾（表格单元格内的子元素），
    // resolvePrefix 会停在虚拟 cell 节点而返回 undefined，须直接从表格节点取单元格尺寸。
    const parentStep = path.steps[path.steps.length - 2]
    if (parentStep?.relation === 'cell') {
      const table = this.resolvePrefix(path, path.steps.length - 2)
      const cell = table?.options.tableRows?.[parentStep.row]?.cells?.[parentStep.column]
      if (!table || !cell) return box
      // 与 scopeContentBox 同口径：用单元格可用内容盒（合并行列、扣内边距与边框），
      // 不能用单行声明行高，否则自动高度/合并单元格会在可见盒内提前钳制。
      const defaultPadding = table.options.tableDefaultPadding ?? 1
      parentWidth = cellFitWidthMm(table.options.tableColWidths ?? [], parentStep.column, cell, defaultPadding)
      parentHeight = cellFitCapMm(table.options.tableRows ?? [], parentStep.row, cell, defaultPadding)
      pad = { top: 0, right: 0, bottom: 0, left: 0 }
    } else if (last.relation === 'cell') {
      const table = this.resolvePrefix(path, path.steps.length - 1)
      pad = resolveContainerPadding(table?.options)
      parentWidth = table?.options.tableColWidths?.[last.column] ?? 0
      parentHeight = table?.options.tableRows?.[last.row]?.height ?? 0
    } else {
      const parent = this.resolvePrefix(path, path.steps.length - 1)
      if (!parent) return box
      pad = resolveContainerPadding(parent.options)
      parentWidth = typeof parent.options.width === 'number' ? parent.options.width : 0
      parentHeight = typeof parent.options.height === 'number' ? parent.options.height : 0
    }
    const out = { ...box }
    const w = typeof out.width === 'number' && Number.isFinite(out.width) ? out.width : 0
    const h = typeof out.height === 'number' && Number.isFinite(out.height) ? out.height : 0
    if (parentWidth > 0 && typeof out.left === 'number' && Number.isFinite(out.left)) {
      out.left = Math.max(pad.left, Math.min(out.left, Math.max(pad.left, parentWidth - pad.right - w)))
    }
    if (parentHeight > 0 && typeof out.top === 'number' && Number.isFinite(out.top)) {
      out.top = Math.max(pad.top, Math.min(out.top, Math.max(pad.top, parentHeight - pad.bottom - h)))
    }
    return out
  }

  /** 嵌套子元素拖拽中的实时覆盖：按路径写入 live 层，不落历史也不触发全量重渲染 */
  livePatchAtPath(path: ElementPath, patch: Partial<RuntimeElement['options']>) {
    const resolved = this.resolvePath(path)
    if (!resolved) return
    const key = elementPathKey(path)
    const prev = this.liveNested.get(key)?.options ?? {}
    const merged = { ...resolved.element.options, ...prev, ...patch }
    const clamped = this.clampToParentContentBox(path, merged)
    this.liveNested.set(key, { path, options: { ...merged, ...clamped } })
  }

  /** 按路径键查询嵌套实时覆盖（DOM 局部更新用） */
  nestedLiveOptions(pathKey: string): Partial<RuntimeElement['options']> | undefined {
    return this.liveNested.get(pathKey)?.options
  }

  /** 交互结束：把嵌套 live 层落回路径元素并记一条历史 */
  commitLiveAtPath() {
    if (!this.liveNested.size) return
    this.recordHistory()
    for (const { path, options } of this.liveNested.values()) {
      const resolved = this.resolvePath(path)
      if (!resolved) continue
      Object.assign(resolved.element.options, options)
      projectAutoWidth(resolved.element)
    }
    this.liveNested.clear()
    this.emit()
  }

  /** 拖拽跟手集合：多选状态下拖动任一已选元素时带动同区全部未锁定选中项；否则主元素 + 同组元素 */
  dragIds(id: string): string[] {
    const el = (this.templateData.elements as RuntimeElement[]).find(e => e.id === id)
    if (!el || el.options.locked) return []
    const zone = el.zone || 'content'
    if (this.selectedIds.size > 1 && this.selectedIds.has(id)) {
      const ids = new Set<string>()
      for (const item of this.elements) {
        if (this.selectedIds.has(item.id) && !item.options.locked && (item.zone || 'content') === zone) {
          ids.add(item.id)
        }
      }
      for (const gid of this.group.getGroupedIds(this.elements, id)) {
        const gEl = this.elements.find(e => e.id === gid)
        if (gEl && !gEl.options.locked && (gEl.zone || 'content') === zone) ids.add(gid)
      }
      return Array.from(ids)
    }
    return Array.from(this.group.getGroupedIds(this.elements, id))
  }

  /** 丢弃 live 层（Alt+拖拽：Vue 3 轨拖拽期间从不写响应式坐标，副本落在落点、原元素回原位） */
  discardLive() { this.live.clear(); this.liveNested.clear() }

  /**
   * 拖拽/缩放开始快照（对应 Vue 3 轨 的 dragStart）：dragStop 用它挑出几何变化的元素做归区收尾。
   */
  dragStart() {
    this.dragBefore = new Map(this.elements.map(e => [e.id, this.geoSig(e)]))
  }

  /**
   * 拖拽/缩放结束归区（对应 Vue 3 轨 的 dragStop）：按元素中心点重判所在区，
   * 跨区换算坐标并改写 zone、页眉页脚内 clamp；类型不允许跨入则退回内容区并提示。
   */
  dragStop() {
    const before = this.dragBefore
    if (!before) return
    this.dragBefore = null
    let rejected = false
    for (const el of this.elements) {
      const prev = before.get(el.id)
      if (!prev || prev === this.geoSig(el)) continue
      if (finalizeElementZone(el, this.templateData).rejected) rejected = true
    }
    if (rejected) alert('该元素类型不能放入页眉/页脚')
    this.emit()
  }

  private geoSig(e: RuntimeElement) {
    return `${e.zone || 'content'}:${e.options.left},${e.options.top},${e.options.width},${e.options.height}`
  }

  updateElement(id: string, patch: Partial<RuntimeElement['options']>, record = true) {
    if (record) this.recordHistory()
    const el = (this.templateData.elements as RuntimeElement[]).find((e) => e.id === id)
    if (!el) return
    Object.assign(el.options, patch)
    if (el.printElementType.type === 'table') {
      if (patch.tableRows) syncGridRows(el.options, this.tableSelection?.elementId === id ? this.tableSelection : undefined)
      syncTableElementSize(el.options)
    }
    projectAutoWidth(el)
    this.emit()
  }

  /** 批量更新多个元素属性（单条历史记录，跳过锁定元素，表格自动按比例同步列宽/行高矩阵） */
  updateElements(ids: Iterable<string>, patch: Partial<RuntimeElement['options']>, record = true) {
    const idSet = new Set(ids)
    const targets = (this.templateData.elements as RuntimeElement[])
      .filter((e) => idSet.has(e.id) && !e.options.locked)
    if (!targets.length) return
    const safePatch: Partial<RuntimeElement['options']> = { ...patch }
    if (typeof safePatch.width === 'number') safePatch.width = Math.max(3.5, safePatch.width)
    if (typeof safePatch.height === 'number') safePatch.height = Math.max(3.5, safePatch.height)
    const zoneRects = getZoneRects(this.templateData)
    if (record) this.recordHistory()
    for (const el of targets) {
      if (
        el.printElementType.type === 'table'
        && (typeof safePatch.width === 'number' || typeof safePatch.height === 'number')
        && safePatch.tableColWidths === undefined
        && safePatch.tableRows === undefined
      ) {
        const { width, height, ...rest } = safePatch
        Object.assign(el.options, rest)
        const maxWidth = zoneRects[el.zone || 'content'].width
        const targetW = typeof width === 'number' ? width : el.options.width
        const targetH = typeof height === 'number' ? height : el.options.height
        const scaled = scaleTableMatrix(el.options, targetW, targetH, maxWidth)
        el.options.tableColWidths = scaled.tableColWidths
        el.options.tableRows = scaled.tableRows
        el.options.width = scaled.width
        el.options.height = scaled.height
      } else {
        Object.assign(el.options, safePatch)
        if (el.printElementType.type === 'table') syncTableElementSize(el.options)
      }
      projectAutoWidth(el)
    }
    this.emit()
  }

  updateTemplateData(patch: Partial<TemplateData>) {
    this.recordHistory()
    Object.assign(this.templateData, patch)
    // 各页共用纸型，设计方向与内容旋转保持按页独立。
    for (const key of ['paperSize', 'customWidth', 'customHeight'] as const) {
      if (key in patch) {
        for (const page of this.pages) Object.assign(page, { [key]: patch[key] })
      }
    }
    this.emit()
  }

  moveLayer(mode: 'top' | 'bottom' | 'up' | 'down') {
    if (!this.selectedIds.size) return
    this.recordHistory()
    const els = this.templateData.elements as RuntimeElement[]
    const picked = els.filter((e) => this.selectedIds.has(e.id))
    const rest = els.filter((e) => !this.selectedIds.has(e.id))
    if (mode === 'top') this.templateData.elements = [...rest, ...picked]
    else if (mode === 'bottom') this.templateData.elements = [...picked, ...rest]
    else {
      // 上移/下移：与相邻非选中元素交换位置
      const idx = els.findIndex((e) => this.selectedIds.has(e.id))
      const swap = mode === 'up' ? idx + 1 : idx - 1
      if (swap < 0 || swap >= els.length) return
      const next = [...els]
      ;[next[idx], next[swap]] = [next[swap]!, next[idx]!]
      this.templateData.elements = next
    }
    this.emit()
  }

  // ─── 对齐 / 编组 ───
  alignSelected(mode: AlignMode) {
    if (this.selectedIds.size < 2) return
    this.recordHistory()
    // core 的 align 直接原地改 options，传入的必须是真实元素对象
    this.align.align(this.elements.filter((e) => this.selectedIds.has(e.id)), mode)
    this.emit()
  }

  groupSelected() {
    if (this.selectedIds.size < 2) return
    this.recordHistory()
    this.templateData.elements = this.group.group(this.elements, this.selectedIds)
    this.emit()
  }

  ungroupSelected() {
    if (!this.selectedIds.size) return
    this.recordHistory()
    this.templateData.elements = this.group.ungroup(this.elements, this.selectedIds)
    this.emit()
  }

  // ─── 剪贴板 ───
  copy() {
    // Vue 3 轨无「有选中才复制」守卫：空选中会把剪贴板置空，覆盖上一次内容
    if (this.nestedSelection) {
      const resolved = this.resolvePath(this.nestedSelection)
      this.clipboard = resolved ? [clone(resolved.element)] : []
      this.clipboardPath = resolved ? this.nestedSelection : null
    } else {
      this.clipboard = clone(this.selectedElements)
      this.clipboardPath = null
    }
    for (const el of this.clipboard) stripSubtreeLayerNumbers(el)
    this.emit(false)
  }

  cutSelected() { this.copy(); this.deleteSelected() }

  paste(offset = 10): ElementPath | null {
    if (!this.clipboard.length) return null
    const scopePath = this.clipboardPath ?? this.nestedSelection
    if (scopePath && scopePath.steps.length) {
      const list = this.containerListOf(scopePath)
      const last = scopePath.steps[scopePath.steps.length - 1]
      if (list && last && last.relation !== 'cell') {
        this.recordHistory()
        // 子树内组身份同口径重映射：同组 ≥2 个一起粘贴才换新组 ID，单成员剥离组身份
        const groupCounts = new Map<string, number>()
        for (const item of this.clipboard) collectSubtreeGroupCounts(item, groupCounts)
        const groupIdMap = new Map<string, string | undefined>()
        for (const [gid, count] of groupCounts) {
          groupIdMap.set(gid, count >= 2 ? generateGroupId() : undefined)
        }
        const inserted: RuntimeElement[] = []
        for (const src of this.clipboard) {
          const el = clone(src)
          el.options.left += offset
          el.options.top += offset
          regenerateSubtreeIds(el)
          remapSubtreeGroupIds(el, groupIdMap)
          list.push(el)
          inserted.push(el)
        }
        this.emit()
        const first = inserted[0]
        return first
          ? { rootId: scopePath.rootId, steps: [...scopePath.steps.slice(0, -1), { relation: last.relation, id: first.id }] }
          : null
      }
    }
    this.recordHistory()
    // 组 ID 重映射（与 Vue 3 轨 useClipboard.paste 同口径）：粘贴副本绝不能与原组共用 groupId；
    // 同组 ≥2 个成员一起粘贴才保留成组（换新 ID），只粘单个成员则剥离组身份
    const groupCounts = new Map<string, number>()
    for (const item of this.clipboard) {
      const gid = item.options.groupId
      if (gid) groupCounts.set(gid, (groupCounts.get(gid) ?? 0) + 1)
    }
    const groupIdMap = new Map<string, string | undefined>()
    for (const [gid, count] of groupCounts) {
      groupIdMap.set(gid, count >= 2 ? generateGroupId() : undefined)
    }
    const els = this.templateData.elements as RuntimeElement[]
    for (const src of this.clipboard) {
      const el = clone(src)
      el.id = generateId()
      el.options.left += offset
      el.options.top += offset
      el.options.groupId = el.options.groupId ? groupIdMap.get(el.options.groupId) : undefined
      els.push(el)
    }
    // Vue 3 轨的 paste() 不改动选中项（副本落在偏移处但不选中）
    this.emit()
    return null
  }

  /** Ctrl+D 原地复制（对应 Vue 3 轨 duplicateSelected）：复用剪贴板，偏移 10+5 */
  duplicateSelected() {
    this.copy()
    if (!this.clipboard.length) return
    const pastedPath = this.paste(15)
    if (pastedPath) { this.setNestedSelection(pastedPath); return }
    const els = this.templateData.elements as RuntimeElement[]
    this.selectOne(els[els.length - this.clipboard.length]!.id)
  }

  get hasClipboard() { return this.clipboard.length > 0 }

  /**
   * 方向键微移（对应 Vue 3 轨 moveSelected）：跳过锁定元素、不做 0 钳制（可移出纸面），
   * 300ms 内的连按算一次历史会话。
   */
  moveSelected(dx: number, dy: number) {
    if (this.nestedSelection) {
      const resolved = this.resolvePath(this.nestedSelection)
      if (!resolved || resolved.element.options.locked) return
      if (!this.moveSessionActive) {
        this.moveSessionActive = true
        this.recordHistory()
      }
      const next = this.clampNestedBoxAtPath(this.nestedSelection, {
        left: resolved.element.options.left + dx,
        top: resolved.element.options.top + dy,
        width: resolved.element.options.width,
        height: resolved.element.options.height,
      })
      resolved.element.options.left = next.left ?? resolved.element.options.left
      resolved.element.options.top = next.top ?? resolved.element.options.top
      if (this.moveTimer) clearTimeout(this.moveTimer)
      this.moveTimer = setTimeout(() => { this.moveSessionActive = false; this.moveTimer = null }, 300)
      this.emit()
      return
    }
    const movable = this.selectedElements.filter(e => !e.options.locked)
    if (!movable.length) return
    if (!this.moveSessionActive) {
      this.moveSessionActive = true
      this.recordHistory()
    }
    for (const el of movable) {
      el.options.left += dx
      el.options.top += dy
    }
    if (this.moveTimer) clearTimeout(this.moveTimer)
    this.moveTimer = setTimeout(() => { this.moveSessionActive = false; this.moveTimer = null }, 300)
    this.emit()
  }

  /** 键盘批量调节选中元素尺寸（跳过锁定元素，表格自动按比例同步矩阵，300ms 内连按合并为独立历史会话） */
  resizeSelected(dw: number, dh: number, minW = 3.5, minH = 3.5) {
    if (this.nestedSelection) {
      const resolved = this.resolvePath(this.nestedSelection)
      if (!resolved || resolved.element.options.locked) return
      if (!this.resizeSessionActive) {
        this.resizeSessionActive = true
        this.recordHistory()
      }
      const el = resolved.element
      if (dw !== 0) el.options.width = Math.max(minW, el.options.width + dw)
      if (dh !== 0) el.options.height = Math.max(minH, el.options.height + dh)
      const next = this.clampNestedBoxAtPath(this.nestedSelection, {
        left: el.options.left,
        top: el.options.top,
        width: el.options.width,
        height: el.options.height,
      })
      el.options.left = next.left ?? el.options.left
      el.options.top = next.top ?? el.options.top
      if (typeof next.width === 'number') el.options.width = next.width
      if (typeof next.height === 'number') el.options.height = next.height
      projectAutoWidth(el)
      if (this.resizeTimer) clearTimeout(this.resizeTimer)
      this.resizeTimer = setTimeout(() => { this.resizeSessionActive = false; this.resizeTimer = null }, 300)
      this.emit()
      return
    }
    const resizable = this.selectedElements.filter(e => !e.options.locked)
    if (!resizable.length) return
    if (!this.resizeSessionActive) {
      this.resizeSessionActive = true
      this.recordHistory()
    }
    const zoneRects = getZoneRects(this.templateData)
    for (const el of resizable) {
      const nextW = dw !== 0 ? Math.max(minW, el.options.width + dw) : el.options.width
      const nextH = dh !== 0 ? Math.max(minH, el.options.height + dh) : el.options.height
      if (el.printElementType.type === 'table') {
        const maxWidth = zoneRects[el.zone || 'content'].width
        const scaled = scaleTableMatrix(el.options, nextW, nextH, maxWidth)
        el.options.tableColWidths = scaled.tableColWidths
        el.options.tableRows = scaled.tableRows
        el.options.width = scaled.width
        el.options.height = scaled.height
      } else {
        if (dw !== 0) el.options.width = nextW
        if (dh !== 0) el.options.height = nextH
      }
    }
    if (this.resizeTimer) clearTimeout(this.resizeTimer)
    this.resizeTimer = setTimeout(() => { this.resizeSessionActive = false; this.resizeTimer = null }, 300)
    this.emit()
  }

  /** Alt+拖拽落点插入副本（对应 Vue 3 轨 PrintDesigner.onCloneElement）：push + 选中副本 + 一条历史 */
  cloneElement(el: RuntimeElement) {
    this.recordHistory()
    ;(this.templateData.elements as RuntimeElement[]).push(el)
    this.selectedIds = new Set([el.id])
    this.emit()
  }

  // ─── 历史 ───
  recordHistory() {
    this.undoStack.push({ pages: clone(this.pages), activePageIndex: this.activePageIndex })
    if (this.undoStack.length > 100) this.undoStack.shift()
    this.redoStack = []
  }

  get canUndo() { return this.undoStack.length > 0 }
  get canRedo() { return this.redoStack.length > 0 }

  undo() {
    const snap = this.undoStack.pop()
    if (!snap) return
    this.redoStack.push({ pages: clone(this.pages), activePageIndex: this.activePageIndex })
    this.pages = snap.pages
    this.activePageIndex = Math.min(snap.activePageIndex, snap.pages.length - 1)
    this.resetSelection()
    this.emit()
  }

  redo() {
    const snap = this.redoStack.pop()
    if (!snap) return
    this.undoStack.push({ pages: clone(this.pages), activePageIndex: this.activePageIndex })
    this.pages = snap.pages
    this.activePageIndex = Math.min(snap.activePageIndex, snap.pages.length - 1)
    this.resetSelection()
    this.emit()
  }

  // ─── 视图 ───
  /** Ctrl+1 重置缩放至 100%（对应 Vue 3 轨 resetZoom） */
  resetZoom() { this.setScale(100) }

  /**
   * 设置缩放百分比。Vue 3 轨只在「交互缩放」入口钳到 25%，适应窗口可到 5%，放大不设上限。
   */
  setScale(v: number, minPercent = MIN_SCALE_PERCENT) {
    this.scale = Math.max(minPercent, Math.round(v))
    this.emit(false)
  }

  // ─── 序列化 ───
  getTemplateJson(): string {
    ensureLayerNumbers(this.pages)
    const pages = this.pages.map(serializePage)
    // 多页 wrapper 与 Vue 3 轨同形：`{ version: 1, pages }`，单页直接导出页对象
    const single = pages.length === 1 ? pages[0] : { version: 1, pages }
    // 绑定期写入的运行时字段（循环项等）不得进入模板 JSON
    return JSON.stringify(stripRuntimeOptionFields(single))
  }

  loadTemplate(input: TemplateData | MultiPageTemplateData) {
    // 导入即剥离：旧文件里残留的运行时字段不进入编辑态
    this.pages = resolveInitialPages(stripRuntimeOptionFields(input))
    this.activePageIndex = 0
    this.resetSelection()
    // Vue 3 轨的 loadTemplate 只在装载后压一个检查点（装载前的模板不可撤销），
    // 于是「装载后第一次 Ctrl+Z」不产生可见变化 —— 本包同序对齐
    this.recordHistory()
    this.emit()
  }

  /** 当前纸张尺寸（mm），视图层算坐标要用 */
  get paperSize() { return getPaperDimensions(this.templateData) }
}
