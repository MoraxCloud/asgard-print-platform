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
import {
  computeDesignSlotsFor,
  measureDesignItemSize,
  resolveInheritedNestedBox,
  resolveTableCellPadding,
} from './nested-box'

import { t } from '@worm-print-platform/core/i18n'
import { resolveElementAutoWidthMm, resolveElementPath, resolveTableCellPath, resolveContainerPadding, stripRuntimeOptionFields, canPlaceContainerChild, elementPathKey, getAncestorContainerTypes, isElementPathPrefix, isStructureOptionField, resolveScopeDirectChildren, resolveScopeTarget, mmToPixels, type ContainerHost, type ElementPath } from '@worm-print-platform/core'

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
  return {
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
  return list.length ? list.map(withDefaultName) : [withDefaultName(createDefaultTemplate(), 0)]
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))

/**
 * 设计器状态容器。
 * 视图层通过 subscribe 收到「结构性变更」通知；高频拖拽走 livePatch 直改 + 定点重绘，
 * 避免每个 mousemove 都全量重渲染（Vue 3 轨 侧靠 Vue 细粒度响应式，这里显式区分）。
 */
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
  tableSelection: TableSelection | null = null
  /** 嵌套容器内的当前选择（rootId + steps）；单元格级选择时与 tableSelection 同步，根祖先仍留在 selectedIds */
  nestedSelection: ElementPath | null = null
  /** 正在拖拽的元素 id：对应 Vue 3 轨 BaseElement 的 useDrag isDragging，驱动 `.drag-ghost` + `.drag-preview` */
  draggingIds = new Set<string>()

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

  /** 结构性变更后调用：通知视图重渲染并置 dirty */
  emit(markDirty = true) {
    if (markDirty) this.dirty = true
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
    this.onSelectionChanged?.()
  }
  setTableSelection(s: TableSelection | null) {
    this.nestedSelection = null
    this.tableSelection = s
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
      this.tableSelection = { elementId: hit.table.id, r1: last.row, c1: last.column, r2: last.row, c2: last.column }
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
  updateElementAtPath(path: ElementPath, patch: Partial<RuntimeElement['options']>, record = true): boolean {
    const resolved = this.resolvePath(path)
    if (!resolved) return false
    // R9 结构字段守卫：children / tableRows 只能走结构编辑入口，禁止属性写入整块覆盖
    if (Object.keys(patch).some(isStructureOptionField)) return false
    if (record) this.recordHistory()
    Object.assign(resolved.element.options, patch)
    if (resolved.element === resolved.root && resolved.root.printElementType?.type === 'table') {
      if (patch.tableRows) syncGridRows(resolved.root.options, this.tableSelection?.elementId === resolved.root.id ? this.tableSelection : undefined)
      syncTableElementSize(resolved.root.options)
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
    const last = path.steps[path.steps.length - 1]
    const cellScope = last?.relation === 'cell'
    const resolved = this.resolvePath(path)
    if (!cellScope && !resolved) return null
    let host: ContainerHost = cellScope ? 'tableCell' : 'cell'
    let containerType: 'div' | 'cell' | null = null
    let list: unknown[] | null = null
    let listOwner: { children?: unknown[] } | Record<string, unknown> | null = null
    let cellRect: { width: number; height: number } | null = null
    let containerBox: { width: number; height: number } | null = null
    let dropOffset = { left: 0, top: 0 }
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
      const opts = container.options as unknown as Record<string, unknown>
      listOwner = opts
      list = Array.isArray(opts.children) ? opts.children as unknown[] : null
      containerBox = {
        width: typeof opts.width === 'number' && Number.isFinite(opts.width) ? opts.width : 0,
        height: typeof opts.height === 'number' && Number.isFinite(opts.height) ? opts.height : 0,
      }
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
    if (!canPlaceContainerChild(host, childType, ancestors)) return null

    if (cellRect) {
      if (cellRect.width > 0) el.options.width = Math.min(el.options.width ?? 0, cellRect.width)
      if (cellRect.height > 0) el.options.height = Math.min(el.options.height ?? 0, cellRect.height)
    }
    const local = input.localDropPoint
    if (local) {
      const elWidth = typeof el.options.width === 'number' && Number.isFinite(el.options.width) ? el.options.width : 0
      const elHeight = typeof el.options.height === 'number' && Number.isFinite(el.options.height) ? el.options.height : 0
      const rawLeft = local.x + dropOffset.left
      const rawTop = local.y + dropOffset.top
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

  setPreview(ids: Set<string>) { this.previewIds = ids; this.emit(false) }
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
      const list = this.containerListOf(path)
      const index = list ? list.findIndex(item => (item as RuntimeElement).id === last.id) : -1
      if (!list || index < 0) { this.resetSelection(); this.emit(); return }
      this.recordHistory()
      list.splice(index, 1)
      this.resetSelection()
      this.emit()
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
      if (!canPlaceContainerChild(targetHost, childType, ancestors)) return null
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
    this.recordHistory()
    source.list.splice(source.index, 1)
    moved.options.left += fromOffset.x - toOffset.x
    moved.options.top += fromOffset.y - toOffset.y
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
    const moved = source.list[source.index] as RuntimeElement
    if (!moved) return null
    const parentPath: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
    const fromOffset = this.absoluteOffsetOf(parentPath)
    this.recordHistory()
    source.list.splice(source.index, 1)
    moved.options.left += fromOffset.x
    moved.options.top += fromOffset.y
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
      const parentOuterWidth = authoredWidth > 0
        ? authoredWidth
        : path.steps.length > 1
          ? this.resolveNestedDisplayBox(parentPath).width
          : 0
      const slot = computeDesignSlotsFor(parent, children, parentOuterWidth).find(item => item.element.id === el.id)
      if (slot) {
        return { left: slot.left, top: slot.top, width: slot.width, height: slot.height }
      }
    }
    return authored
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
      const outerWidth = modelWidth > 0 ? modelWidth : natural.width
      const outerHeight = modelHeight > 0 ? modelHeight : natural.height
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
