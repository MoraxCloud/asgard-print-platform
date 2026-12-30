import { designRowContext } from './dynamic-editor.js'
// 表格元素：逐段移植 print-Vue 3 轨的 elements/TableElement.vue + TableContextMenu.vue
// （渲染 + 交互），DOM 类名与 Vue 3 轨 逐字一致 —— 样式由 scripts/gen-styles.mjs 从 canvas
// 构建 CSS 剥离 [data-v-*] 派生，类名对不上样式就会掉。
//
// ─── fire(action, arg) 动作清单 ───
// 矩阵变更、历史、重绘都在本文件内完成（store 为唯一数据源）；除首条外均为通知型。
//   'table-cell-mousedown'    { elementId, r, c, cellId, event }  必须接线：双击判定（print-designer 的 isDoubleTap 命中后：普通单元格打开表达式编辑器，含嵌套子元素的单元格进入该格作用域）
//   'table-cell-dblclick'     { elementId, r, c, cellId }   内部动作：打开该单元格的表达式编辑器（属性台输入框原生 onDblclick；画布普通单元格双击同走 dblEditCell）
//   'table-selection-change'  { elementId, selection: TableSelection | null }  通知：单元格选区变化（已写入 store.tableSelection）
//   'table-cell-contextmenu'  { elementId, r, c, clientX, clientY }  通知：表格右键菜单已打开（传入的 menu 对象已被置 visible）
//   'table-menu-close'        { elementId }                 通知：表格右键菜单关闭
//   'table-insert-row-above'  { elementId }                 通知：在选区首行上方插入行
//   'table-insert-row-below'  { elementId }                 通知：在选区末行下方插入行
//   'table-delete-row'        { elementId }                 通知：删除选区首行
//   'table-insert-col-left'   { elementId }                 通知：在选区首列左侧插入列
//   'table-insert-col-right'  { elementId }                 通知：在选区末列右侧插入列
//   'table-delete-col'        { elementId }                 通知：删除选区首列
//   'table-merge'             { elementId }                 通知：合并选区单元格
//   'table-split'             { elementId }                 通知：拆分选区内合并单元格
//   'table-set-row-type'      { elementId, type: TableRowType }  通知：设置选区首行行类型
//   'table-col-resize-end'    { elementId }                 通知：一次列宽拖拽结束并已记历史
//
// 全局监听口径：本文件不常驻 window 监听。仅两处按需绑定、用完即解 ——
// 单元格拖拽选区用 document mouseup（{ once: true } 自清理），
// 列宽拖拽在 mousedown 时成对绑定 document mousemove/mouseup、mouseup 解除（与 Vue 3 轨同实现），
// 另导出 abortTableColResize() 供宿主卸载时强制解除。
//
// ─── 外壳接线要求（menu 状态） ───
// menu（{ visible, x, y }）由每个设计器实例自持一份；每帧绘制都要调用一次
// renderTableContextMenu(store, fire, menu)（不可见时它返回 '' 但仍会登记 menu 引用，
// 之后单元格右键直接改写这份状态，外层无需再接开启/关闭动作），
// 返回值非空时渲染进 shadow 内即可（.table-ctx-menu 为 position: fixed，按视口定位）。
import { tr, trG } from './controls.js'
import JsBarcode from 'jsbarcode'
import { browserCodeRenderer } from '@worm-print-platform/core/browser'
import { PX_PER_MM } from '@worm-print-platform/core/designer'
import type {
  ElementOptions, MergeSameValueMode, TableCell, TableInsertPosition, TableRow, TableRowType, TableSelection, RuntimeElement, TextFit,
} from '@worm-print-platform/core/designer'
import type { ElementPath } from '@worm-print-platform/core'
import {
  BARCODE_MARGIN_BOTTOM_MODULES,
  BARCODE_TEXT_FONT_SIZE_MODULES, DEFAULT_DEMO_DATA, barcodeAvailableBoxMm, barcodeQuietZoneModules, barcodeUnitsPerModule,
  canMergeReason, cellFitCapMm, cellFitWidthMm, cellImageBoxMm, clampResizedColumnWidth, cropStyleDeclarations, deleteCol, deleteRow,
  gridEditError, gridReplacesContent, previewGridRows, syncGridRows,
  evaluateTemplate, findMainCell, layoutBarcodeSize, mergeCells, normalizeSelection,
  resolveBarcodeDesignValue, resolveCellBorderCss, resolveCellTextFit, resolveDataSource,
  resolveShrinkMinFontSize, setRowTypeRange, splitCells, syncTableElementSize,
} from '@worm-print-platform/core/designer'
import { CELL_DYNAMIC_KEYS, ROW_DYNAMIC_KEYS, evaluateScopedDynamicPatches, elementPathKey, isElementPathPrefix, resolveCanvasFontFamily } from '@worm-print-platform/core'
import type { PrintFontDeclaration } from '@worm-print-platform/core'
import type { DesignerStore } from '../core/store'
import { resolveInheritedNestedBox, resolveTableCellPadding } from '../core/nested-box'
import { SVG_NS_CONST, h } from '../core/h'
import type { El } from '../core/h'
import { cellLayoutRejectionReason } from './scope-reasons'
import { nextMenuFocusIndex } from './menu-nav'
import { applyTableInsert } from './table-actions'

export interface TableFire { (action: string, arg?: unknown): void }

/** 表格右键菜单可见状态：由外层持有并逐帧传给 renderTableContextMenu */
export interface TableMenuState { visible: boolean; x: number; y: number }

const ROW_TYPE_BADGE_KEYS: Record<TableRowType, string> = {
  grid: 'grid.badge', header: 'table.k450', data: 'table.k451', subtotal: 'table.k452', summary: 'table.k453', footer: 'table.k478',
}

const ROW_TYPES: { value: TableRowType; labelKey: string }[] = [
  { value: 'header', labelKey: 'table.k454' },
  { value: 'data', labelKey: 'table.k455' },
  { value: 'subtotal', labelKey: 'table.k456' },
  { value: 'summary', labelKey: 'table.k457' },
  { value: 'footer', labelKey: 'table.k479' },
  { value: 'grid', labelKey: 'grid.row' },
]

/** 实测高度与模型高度差小于该值（mm）时不回写，避免无意义抖动 */
const HEIGHT_EPSILON_MM = 0.1

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/** 每个设计器实例的表格局部状态（不进 store，避免污染模板数据） */
interface TableLocalState {
  /** 外层传入的菜单状态引用（renderTableContextMenu 每帧注册） */
  menu: TableMenuState | null
  /** 当前菜单归属的表格元素 id */
  menuElId: string | null
  /** 当前菜单归属的嵌套表格路径（顶层表格为 undefined） */
  menuPath?: ElementPath
  /** 选区拖拽锚点（Vue 3 轨 的 dragAnchor） */
  anchor: { r: number; c: number } | null
  /** 各行实测布局（mm），缺失时徽标回退行高累加 */
  layouts: Map<string, { top: number; height: number }[]>
}

const stateByStore = new WeakMap<DesignerStore, TableLocalState>()

function tableState(store: DesignerStore): TableLocalState {
  let st = stateByStore.get(store)
  if (!st) {
    st = { menu: null, menuElId: null, menuPath: undefined, anchor: null, layouts: new Map() }
    stateByStore.set(store, st)
  }
  return st
}

/** 渲染上下文：一次绘制内共享的派生值（Vue 3 轨 的 computed → 这里的普通字段/函数） */
interface TableCtx {
  store: DesignerStore
  fire: TableFire
  /** 渲染来源（可能带拖拽 live 覆盖） */
  el: RuntimeElement
  /** 数据写入目标（真实元素对象） */
  real: RuntimeElement
  options: ElementOptions
  rows: TableRow[]
  colWidths: number[]
  isSelected: boolean
  /** 表格级选中外观（行徽标、列宽手柄）；单元格级选中时不展示父表格外观 */
  showSelectionChrome: boolean
  selection: TableSelection | null
  /** 页面打印范围宽度（mm）= 纸宽 - 左右边距，表格总列宽不得超过 */
  maxTableWidth: number
  /** 宿主注入的设计态示例数据；图片等单元格表达式据此求值 */
  designData?: readonly Record<string, unknown>[]
  /** 当前生效字体声明：用于将单元格别名归一化到主 family */
  fonts?: readonly PrintFontDeclaration[]
  /** 当前 locale 的翻译函数（缺省走全局 t） */
  t?: import('@worm-print-platform/core/i18n').Translate
  /** 表格元素自身的嵌套路径；用于回推单元格路径 */
  path?: ElementPath
  /** 当前画布下钻作用域；用于把非作用域单元格渲染成静态内容 */
  drillPath?: ElementPath | null
  /** 舞台静态预览：整表只出图，不绑定任何单元格/行列交互 */
  staticPreview: boolean
}

/** 表格元素路径 + 单元格坐标 → 单元格路径；无路径（独立渲染）时返回 undefined */
function cellPathOf(path: ElementPath | undefined, row: number, column: number): ElementPath | undefined {
  return path ? { rootId: path.rootId, steps: [...path.steps, { relation: 'cell', row, column }] } : undefined
}

/**
 * 单元格是否位于当前下钻作用域内。
 * 作用域在表格之外或正好是表格本身时，整张表都属于当前层；作用域进入某个单元格/格内元素后，
 * 只有该格所在的路径分支可交互，其余单元格只出图。
 */
function cellInDrillScope(ctx: TableCtx, cellPath: ElementPath | undefined): boolean {
  const drill = ctx.drillPath
  if (!drill || !ctx.path || !cellPath) return true
  if (!isElementPathPrefix(ctx.path, drill) || drill.steps.length <= ctx.path.steps.length) return true
  return isElementPathPrefix(drill, cellPath) || isElementPathPrefix(cellPath, drill)
}

function findRealElement(store: DesignerStore, id: string, path?: ElementPath): RuntimeElement | null {
  if (path && path.steps.length > 0) {
    const resolved = store.resolvePath(path)
    if (resolved?.element.id === id) return resolved.element
  }
  return (store.templateData.elements as RuntimeElement[]).find(e => e.id === id) ?? null
}

/**
 * 当前元素的有效选区。
 * canvas 由 PrintDesigner 的 watch(selectedElement) 清掉非表格元素的选区，
 * 这里 store 侧无该 watch，故按同一口径在渲染时门控并静默清除（不走 emit，避免绘制中递归）。
 */
function effectiveSelection(store: DesignerStore, el: RuntimeElement): TableSelection | null {
  const s = store.tableSelection
  if (!s || s.elementId !== el.id) return null
  if (store.selectedTableCell?.tableId === el.id) return s
  if (store.selectedElement?.id !== el.id) { store.tableSelection = null; return null }
  return s
}

function makeCtx(
  store: DesignerStore,
  fire: TableFire,
  el: RuntimeElement,
  designData?: readonly Record<string, unknown>[],
  fonts?: readonly PrintFontDeclaration[],
  path?: ElementPath,
  drillPath?: ElementPath | null,
  staticPreview = false,
): TableCtx | null {
  const real = findRealElement(store, el.id, path)
  if (!real) return null
  const options = el.options
  const isNested = !!path && path.steps.length > 0
  const pathSelected = isNested && store.nestedSelection !== null
    && elementPathKey(store.nestedSelection) === elementPathKey(path!)
  const selected = store.selectedIds.has(el.id) || pathSelected
  // 单元格本身或单元格内更深层子元素被选中时，表格根只作为上下文，不展示整表选中控件
  const nestedInTable = store.nestedSelection !== null
    && store.nestedSelection.rootId === el.id && store.nestedSelection.steps.length > 0
  const cellOnly = store.selectedTableCell?.tableId === el.id || nestedInTable
  return {
    store, fire, el, real, options,
    rows: options.tableRows ?? [],
    colWidths: options.tableColWidths ?? [],
    isSelected: selected,
    showSelectionChrome: !staticPreview && selected && !cellOnly,
    selection: effectiveSelection(store, el),
    maxTableWidth: maxTableWidthOf(store),
    designData,
    fonts,
    path,
    drillPath,
    staticPreview,
  }
}

/** 页面打印范围宽度（mm）：表格总列宽上限（Vue 3 轨 由 PrintDesigner provide maxTableWidth） */
function maxTableWidthOf(store: DesignerStore): number {
  return store.paperSize.width - store.templateData.margins.left - store.templateData.margins.right
}

function defaultFontSize(ctx: TableCtx): number {
  return ctx.options.tableDefaultFontSize ?? 10
}

function defaultColor(ctx: TableCtx): string {
  return ctx.options.tableDefaultColor ?? '#333333'
}

function rowTopMm(ctx: TableCtx, ri: number): number {
  let t = 0
  for (let i = 0; i < ri; i++) t += ctx.rows[i]!.height
  return t
}

/** 行徽标顶距：优先实测位置，未测量时回退行高累加 */
function badgeTopMm(ctx: TableCtx, ri: number): number {
  return tableState(ctx.store).layouts.get(ctx.el.id)?.[ri]?.top ?? rowTopMm(ctx, ri)
}

/** 行徽标高：优先实测高度，未测量时回退配置行高 */
function badgeHeightMm(ctx: TableCtx, ri: number): number {
  return tableState(ctx.store).layouts.get(ctx.el.id)?.[ri]?.height ?? ctx.rows[ri]?.height ?? 0
}

/**
 * demo 数据中 data 行迭代用的列表（与服务端 resolveListSource 优先级一致）。
 * 显式声明的数据源在 demo 中缺失时不回退到第一个数组，否则条码示例值会取到未绑定数据源的字段。
 */
function demoList(ctx: TableCtx): Record<string, any>[] | undefined {
  const ds = ctx.options.dataSource
  if (ds) {
    const resolved = resolveDataSource(ds, DEFAULT_DEMO_DATA)
    return Array.isArray(resolved.value) ? resolved.value as Record<string, any>[] : undefined
  }
  for (const v of Object.values(DEFAULT_DEMO_DATA)) {
    if (Array.isArray(v)) return v as Record<string, any>[]
  }
  return undefined
}

function isCodeCell(cell: TableCell): boolean {
  return cell.cellType === 'barcode' || cell.cellType === 'qrcode'
}

function cellDisplay(ctx: TableCtx, cell: TableCell): string {
  if (isCodeCell(cell)) return resolveBarcodeDesignValue(cell.formatter, demoList(ctx))
  return cell.formatter || ''
}

function resolveDynamicDesignCell(ctx: TableCtx, row: TableRow, ri: number, cell: TableCell): { cell: TableCell; hidden: boolean } {
  const hasRowDyn = Boolean(row.dynamic || (Array.isArray(row.rules) && row.rules.length > 0))
  const hasCellDyn = Boolean(cell.dynamic || (Array.isArray(cell.rules) && cell.rules.length > 0))
  if (!hasRowDyn && !hasCellDyn) return { cell, hidden: false }

  const dataCtx = designRowContext(ctx.el, ri, ctx.designData?.[0] ?? DEFAULT_DEMO_DATA)
  const rowPatch = hasRowDyn
    ? evaluateScopedDynamicPatches(row.dynamic, row.rules, ROW_DYNAMIC_KEYS, false, dataCtx)
    : {}
  const cellPatch = hasCellDyn
    ? evaluateScopedDynamicPatches(cell.dynamic, cell.rules, CELL_DYNAMIC_KEYS, true, dataCtx)
    : {}
  const hidden = rowPatch.visible === false || cellPatch.visible === false
  const merged: Record<string, any> = { ...rowPatch, ...cell }
  for (const patch of [cellPatch]) {
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'visible') continue
      if (k === 'borders' && v && typeof v === 'object') {
        merged.borders = { ...(merged.borders ?? {}), ...(v as Record<string, any>) }
      } else {
        merged[k] = v
      }
    }
  }
  return { cell: merged as TableCell, hidden }
}

function cellStyle(ctx: TableCtx, cell: TableCell, hidden = false): Record<string, string> {
  // 设计态下无边框边补虚拟虚线（仅设计稿展示，预览/打印输出不受影响）
  const borderOpts = { designMode: true, showGhostBorder: ctx.store.showTableGhostBorder }
  return {
    fontFamily: resolveCanvasFontFamily(cell.fontFamily ?? ctx.options.tableDefaultFontFamily, ctx.fonts),
    textAlign: cell.align ?? 'left',
    // justify 不拉伸段落末行，单行单元格需显式声明才撑满列宽（与画布/出纸同策）
    ...(cell.align === 'justify' ? { textAlignLast: 'justify' } : {}),
    verticalAlign: cell.valign ?? 'middle',
    fontSize: (cell.fontSize ?? defaultFontSize(ctx)) + 'pt',
    fontWeight: cell.fontWeight ?? 'normal',
    ...(cell.fontStyle ? { fontStyle: cell.fontStyle } : {}),
    ...(cell.textDecoration ? { textDecoration: cell.textDecoration } : {}),
    color: cell.color ?? defaultColor(ctx),
    backgroundColor: cell.backgroundColor ?? 'transparent',
    ...(hidden ? { opacity: '0.35' } : (typeof cell.opacity === 'number' ? { opacity: String(cell.opacity) } : {})),
    borderTop: resolveCellBorderCss(cell.borders?.top, borderOpts),
    borderRight: resolveCellBorderCss(cell.borders?.right, borderOpts),
    borderBottom: resolveCellBorderCss(cell.borders?.bottom, borderOpts),
    borderLeft: resolveCellBorderCss(cell.borders?.left, borderOpts),
    padding: (cell.padding ?? ctx.options.tableDefaultPadding ?? 1) + 'mm',
    whiteSpace: (cell.wordWrap ?? true) ? 'pre-wrap' : 'nowrap',
    overflow: (cell.wordWrap ?? true) ? 'visible' : 'hidden',
  }
}

function cellClass(ctx: TableCtx, ri: number, ci: number): string {
  const s = ctx.selection
  const inSel = !!s && ri >= s.r1 && ri <= s.r2 && ci >= s.c1 && ci <= s.c2
  return [inSel ? 'cell-selected' : '', ctx.rows[ri]?.type === 'data' ? 'row-data-bg' : '']
    .filter(Boolean).join(' ')
}

/** 单元格溢出形式；与打印端 resolveCellTextFit 同一判定 */
function cellTextFit(cell: TableCell): TextFit {
  return resolveCellTextFit(cell)
}

/** 截断与自动缩小都需要定高容器；自适应行高由单元格自身撑高 */
function needsFitBox(cell: TableCell): boolean {
  return cellTextFit(cell) !== 'autoHeight'
}

/** 单元格基准字号：自动缩小的起点（与打印端 data-fit-base 同口径） */
function cellBaseFontSize(ctx: TableCtx, cell: TableCell): number {
  return cell.fontSize ?? defaultFontSize(ctx)
}

/** 可用内容高度（mm）：所跨行高之和扣除内边距与边框，与打印端同一函数 */
function cellCapMm(ctx: TableCtx, ri: number, cell: TableCell): number {
  return cellFitCapMm(ctx.rows, ri, cell, ctx.options.tableDefaultPadding ?? 1)
}

/** 可用内容宽度（mm）：所跨列宽之和扣除内边距与边框；列宽缺失时为 0 */
function cellBoxWidthMm(ctx: TableCtx, ci: number, cell: TableCell): number {
  return cellFitWidthMm(ctx.colWidths, ci, cell, ctx.options.tableDefaultPadding ?? 1)
}

function cellFitStyle(ctx: TableCtx, cell: TableCell, ri: number): Record<string, string> {
  return {
    maxHeight: cellCapMm(ctx, ri, cell) + 'mm',
    overflow: 'hidden',
    ...(cell.wordWrap === false ? { whiteSpace: 'nowrap', textOverflow: 'ellipsis' } : {}),
  }
}

function cellFitDataset(ctx: TableCtx, cell: TableCell, ri: number): Record<string, string> {
  const ds: Record<string, string> = {
    fitBase: String(cellBaseFontSize(ctx, cell)),
    fitMin: String(resolveShrinkMinFontSize(cell.shrinkMinFontSize)),
    fitMm: String(cellCapMm(ctx, ri, cell)),
  }
  if (cellTextFit(cell) === 'shrink') ds.fit = 'shrink'
  return ds
}

// ─── 单元格内嵌条码 / 二维码 / 图片 ───
// canvas 用子组件 + onMounted 绘制；这里没有挂载钩子，改为同步构造真实节点再作为 children 嵌入
// （render() 允许 Node 作为子节点），参数口径与 CellBarcode.vue / CellImage.vue 完全一致。

/** jsbarcode 把 viewBox 写成 "0 0 W H"；解析失败返回 null（不启用点对齐） */
function readViewBox(svg: SVGSVGElement): { width: number; height: number } | null {
  const parts = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number)
  if (parts.length !== 4 || parts.some(v => !Number.isFinite(v))) return null
  return { width: parts[2]!, height: parts[3]! }
}

const FIT_TO_PAR: Record<string, string> = {
  contain: 'xMidYMid meet',
  cover: 'xMidYMid slice',
  fill: 'none',
  none: 'xMidYMid meet',
  'scale-down': 'xMidYMid meet',
}

function cellCodeNode(ctx: TableCtx, ri: number, ci: number, cell: TableCell): HTMLElement {
  const holder = document.createElement('div')
  holder.className = 'cell-barcode'
  const svg = document.createElementNS(SVG_NS_CONST, 'svg') as SVGSVGElement
  holder.appendChild(svg)
  const value = cellDisplay(ctx, cell)

  if (cell.cellType === 'barcode') {
    svg.setAttribute('preserveAspectRatio', FIT_TO_PAR[cell.fit || 'contain'] ?? 'xMidYMid meet')
    const unitPerModule = barcodeUnitsPerModule(cell.barWidth)
    const quietModules = barcodeQuietZoneModules(cell.barQuietZone)
    /** 生成一趟码面并读回 viewBox：条区模块数由 core 的条高布局给出，未填条高只走一趟 */
    const measure = (barHeightModules: number) => {
      JsBarcode(svg, value, {
        format: cell.barcodeType || 'CODE128',
        width: unitPerModule,
        height: barHeightModules * unitPerModule,
        displayValue: cell.showBarcodeText !== false,
        fontSize: (cell.barFontSize ?? BARCODE_TEXT_FONT_SIZE_MODULES) * unitPerModule,
        // 静区只留左右（与出图端同参）：上下留白会白白吃掉单元格高度
        margin: 0,
        marginLeft: quietModules * unitPerModule,
        marginRight: quietModules * unitPerModule,
        marginTop: 0,
        marginBottom: BARCODE_MARGIN_BOTTOM_MODULES * unitPerModule,
      })
      const viewBox = readViewBox(svg)
      return viewBox ? { widthUnits: viewBox.width, heightUnits: viewBox.height } : null
    }
    let layout: ReturnType<typeof layoutBarcodeSize> | null = null
    try {
      layout = layoutBarcodeSize({
        barHeightMm: cell.barHeight,
        // 最大宽高并入可用框（与出图端同一助手），作为结算上限而非事后 CSS 缩放
        boxWidthMm: barcodeAvailableBoxMm(cellBoxWidthMm(ctx, ci, cell), cell.maxWidth),
        boxHeightMm: barcodeAvailableBoxMm(cellCapMm(ctx, ri, cell), cell.maxHeight),
        dpi: cell.printerDpi,
        barWidth: cell.barWidth,
        measure,
      })
    } catch {
      layout = null
    }
    if (!layout) {
      // 码值不符合码制：回退文本占位（与 CellBarcode.vue 的 v-show/v-if 结果一致）
      svg.style.display = 'none'
      const fallback = document.createElement('span')
      fallback.className = 'cell-barcode-fallback'
      fallback.textContent = value || tr(ctx, 'table.k458')
      holder.appendChild(fallback)
      return holder
    }
    const settled = layout.size
    // 结算尺寸就是最终 mm，不再叠加缩放限制，避免二次缩放
    if (settled) {
      svg.style.width = `${settled.widthMm}mm`
      svg.style.height = `${settled.heightMm}mm`
    } else {
      svg.style.maxWidth = cell.maxWidth ? `${cell.maxWidth}mm` : '100%'
      svg.style.maxHeight = cell.maxHeight ? `${cell.maxHeight}mm` : '100%'
    }
    // 抗锯齿会在条边缘生成灰像素，热敏头只有黑白两态 → 与出图端一致地关掉
    svg.setAttribute('shape-rendering', 'crispEdges')
    return holder
  }

  // 二维码：svg 常挂但隐藏（Vue 3 轨 的 v-show 结果），img 与出纸同源（core/browser 的同一份 SVG）
  svg.style.display = 'none'
  if (!value) return holder
  try {
    const qrSvg = browserCodeRenderer.render(value, 'qrcode', {
      qrCodeLevel: String(cell.qrCodeLevel || 'M'),
      qrQuietZone: typeof cell.qrQuietZone === 'number' ? cell.qrQuietZone : undefined,
    })
    const img = document.createElement('img')
    img.setAttribute('src', `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg)}`)
    img.setAttribute('alt', 'qrcode')
    img.setAttribute('draggable', 'false')
    // 铺满单元格（与出图端 codeImgHtml 同口径）：只给 max-* 时 img 停在内在像素尺寸
    img.style.width = '100%'
    img.style.height = '100%'
    img.style.objectFit = cell.fit || 'contain'
    if (cell.objectPosition) img.style.objectPosition = cell.objectPosition
    img.style.maxWidth = cell.maxWidth ? `${cell.maxWidth}mm` : '100%'
    img.style.maxHeight = cell.maxHeight ? `${cell.maxHeight}mm` : '100%'
    holder.appendChild(img)
  } catch { /* 码值非法：留空，与设计态不弹错 */ }
  return holder
}

function cellPlaceholder(): HTMLElement {
  const box = document.createElement('div')
  box.className = 'image-placeholder'
  box.textContent = trG( 'table.k459')
  return box
}

/** 设计态：{字段} 表达式优先用宿主注入的设计数据求值，未注入回落内置 demo 数据 */
function cellImageSrc(cell: TableCell, ctx: TableCtx): string {
  const raw = cell.formatter || ''
  if (!raw) return ''
  if (!raw.includes('{')) return raw
  const demoData = ctx.designData?.length ? ctx.designData[0] : DEFAULT_DEMO_DATA
  return evaluateTemplate(raw, demoData)
}

function cellImageNode(ctx: TableCtx, ri: number, cell: TableCell): HTMLElement {
  const holder = document.createElement('div')
  holder.className = 'cell-image'
  // 只有剪裁档钉盒：td 高度本由内容决定，外框不钉在可用框高就没有可裁余量（判据与出纸同源 core cellImageBoxMm）
  const boxMm = cellImageBoxMm(cell.fit, cellCapMm(ctx, ri, cell))
  if (boxMm !== undefined) {
    holder.style.height = `${boxMm}mm`
  }
  const src = cellImageSrc(cell, ctx)
  if (!src) {
    holder.appendChild(cellPlaceholder())
    return holder
  }
  const img = document.createElement('img')
  img.setAttribute('src', src)
  // 图片默认可原生拖拽，HTML5 拖放期间不派发 mousemove/mouseup，松手后拖拽会话会卡住
  img.setAttribute('draggable', 'false')
  if (boxMm !== undefined) {
    img.style.width = '100%'
    img.style.height = '100%'
  }
  img.style.objectFit = cell.fit || 'contain'
  // 取位与放大与出纸同源（core crop-style）：钉盒之外多出来的部分由 .cell-image 的 overflow 裁掉
  for (const [key, value] of Object.entries(cropStyleDeclarations(cell.fit, cell.fitScale, cell.objectPosition))) {
    ;(img.style as unknown as Record<string, string>)[key] = value
  }
  img.style.maxWidth = cell.maxWidth ? `${cell.maxWidth}mm` : '100%'
  img.style.maxHeight = cell.maxHeight ? `${cell.maxHeight}mm` : '100%'
  img.addEventListener('error', () => {
    img.remove()
    holder.appendChild(cellPlaceholder())
  }, { once: true })
  holder.appendChild(img)
  return holder
}

/** td 内容分支（顺序与 TableElement.vue 模板一致：码 → 图 → 定高容器 → 纯文本） */
function cellContent(ctx: TableCtx, row: TableRow, ri: number, ci: number, cell: TableCell): unknown {
  if (row.type === 'grid' && !cell.formatter) return ''
  if (isCodeCell(cell)) return cellCodeNode(ctx, ri, ci, cell)
  if (cell.cellType === 'image') return cellImageNode(ctx, ri, cell)
  const text = cellDisplay(ctx, cell)
  const inner = () => row.type === 'data'
    ? h('span', { class: 'data-placeholder', text })
    : text
  if (needsFitBox(cell)) {
    return h('div', {
      class: 'cell-fit',
      style: cellFitStyle(ctx, cell, ri),
      dataset: cellFitDataset(ctx, cell, ri),
    }, [inner()])
  }
  return inner()
}

// ─── 选区交互 ───

function applySelection(ctx: TableCtx, a: { r: number; c: number }, b: { r: number; c: number }) {
  const selection: TableSelection = { elementId: ctx.el.id, ...normalizeSelection(ctx.rows, a, b) }
  ctx.store.setTableSelection(selection)
  // 嵌套表格选区必须与嵌套 ElementPath 同步，否则 selectedTableCellPath / 属性台仍指向顶层
  if (ctx.path && ctx.path.steps.length > 0 && ctx.store.resolvePath(ctx.path)) {
    ctx.store.nestedSelection = {
      rootId: ctx.path.rootId,
      steps: [...ctx.path.steps, { relation: 'cell', row: selection.r1, column: selection.c1 }],
    }
    ctx.store.selectedIds = new Set([ctx.path.rootId])
  }
  ctx.fire('table-selection-change', { elementId: ctx.el.id, selection })
}

/** 单元格内嵌套子元素：坐标相对单元格内容盒，路径 = 表格路径 + cell[r,c] + children[id] */
function cellNestedChildren(
  ctx: TableCtx,
  row: TableRow,
  ri: number,
  ci: number,
  cell: TableCell,
  path?: ElementPath,
  renderNested?: (element: RuntimeElement, path: ElementPath, slot?: { left: number; top: number; width: number; height: number }) => unknown,
  interactive = true,
): unknown[] {
  if (!path || !renderNested || row.type === 'grid' || !Array.isArray(cell.children)) return []
  const defaultPadding = ctx.options.tableDefaultPadding ?? 1
  const cellPadding = resolveTableCellPadding(cell as unknown as Record<string, unknown>, defaultPadding)
  const nodes = cell.children.flatMap((child) => {
    if (!child.id) return []
    const runtimeChild = child as RuntimeElement
    // 第一级布局容器：宽/高 0 时继承单元格内容盒，避免设计态显示成 0×0 不可见
    const slot = String(runtimeChild.printElementType?.type ?? '') === 'div'
      ? resolveInheritedNestedBox(runtimeChild.options, {
        contentWidth: cellBoxWidthMm(ctx, ci, cell),
        contentHeight: cellCapMm(ctx, ri, cell),
        padding: cellPadding,
      })
      : undefined
    const node = renderNested(runtimeChild, {
      rootId: path.rootId,
      steps: [...path.steps, { relation: 'cell', row: ri, column: ci }, { relation: 'children', id: child.id }],
    }, slot)
    return [h('div', { style: { pointerEvents: interactive ? 'auto' : 'none' } }, [node])]
  })
  if (nodes.length === 0) return []
  return [h('div', {
    class: 'cell-nested-children',
    style: { position: 'absolute', inset: '0', pointerEvents: 'none' },
  }, nodes)]
}

function onCellMouseDown(ctx: TableCtx, r: number, c: number, cellId: string, ev: MouseEvent) {
  if (ev.button !== 0) return // Vue 3 轨用 @mousedown.left，右键交给 contextmenu
  // 双击判定不依赖节点同一性：即便本次 mousedown 后画布整体重建，下一击仍能在同一 key 上凑成双击
  ctx.fire('table-cell-mousedown', { elementId: ctx.el.id, r, c, cellId, event: ev, path: ctx.path })
  // 嵌套表格内点击绝不冒泡到外层容器拖拽/缩放；首击即按嵌套路径设置单元格选区
  const isNested = !!ctx.path && ctx.path.steps.length > 0
  if (isNested) {
    ev.stopPropagation()
    const cellPath = cellPathOf(ctx.path, r, c)
    if (cellPath && !cellInDrillScope(ctx, cellPath)) return
    if (ev.shiftKey && ctx.selection) {
      applySelection(ctx, { r: ctx.selection.r1, c: ctx.selection.c1 }, { r, c })
    } else {
      tableState(ctx.store).anchor = { r, c }
      applySelection(ctx, { r, c }, { r, c })
    }
    document.addEventListener('mouseup', () => { tableState(ctx.store).anchor = null }, { once: true })
    return
  }
  if (!ctx.isSelected) return
  ev.stopPropagation() // 阻止画布拖拽元素
  // 整页单击格内子元素后只选中该格：再次点中同一格时保持现状，其余单元格照常切换选区
  const nested = ctx.store.nestedSelection
  const nestedLast = nested?.steps[nested.steps.length - 1]
  if (nested && nested.rootId === ctx.el.id && nestedLast?.relation === 'cell'
    && nestedLast.row === r && nestedLast.column === c) return
  // 已进入某个格的深层作用域时，其余单元格只作为静态内容，不改变选区与作用域
  const cellPath = cellPathOf(ctx.path, r, c)
  if (cellPath && !cellInDrillScope(ctx, cellPath)) return
  const st = tableState(ctx.store)
  if (ev.shiftKey && ctx.selection) {
    applySelection(ctx, { r: ctx.selection.r1, c: ctx.selection.c1 }, { r, c })
  } else {
    st.anchor = { r, c }
    applySelection(ctx, { r, c }, { r, c })
  }
  // 一次性监听、触发即解绑（Vue 3 轨 同实现），不会重复绑定
  document.addEventListener('mouseup', () => { tableState(ctx.store).anchor = null }, { once: true })
}

function onCellMouseEnter(ctx: TableCtx, r: number, c: number) {
  const anchor = tableState(ctx.store).anchor
  if (anchor) applySelection(ctx, anchor, { r, c })
}

// ─── 右键菜单 ───

function closeMenu(store: DesignerStore, fire: TableFire) {
  const st = tableState(store)
  if (!st.menu?.visible) return
  st.menu.visible = false
  fire('table-menu-close', { elementId: st.menuElId })
  store.emit(false)
}

function openCellMenu(ctx: TableCtx, r: number, c: number, ev: MouseEvent) {
  ev.preventDefault()
  ev.stopPropagation()
  // 未选中时先单选本表格（与单元格双击同口径）：右键单元格不应静默无反应，
  // 且此处已 stopPropagation，元素右键菜单也不会代答
  if (!ctx.isSelected) {
    if (ctx.path && ctx.path.steps.length > 0) applySelection(ctx, { r, c }, { r, c })
    else ctx.store.selectOne(ctx.el.id)
  }
  const s = ctx.store.tableSelection
  const inSel = !!s && s.elementId === ctx.el.id && r >= s.r1 && r <= s.r2 && c >= s.c1 && c <= s.c2
  if (!inSel) applySelection(ctx, { r, c }, { r, c })
  const st = tableState(ctx.store)
  st.menuElId = ctx.el.id
  st.menuPath = ctx.path
  if (st.menu) {
    st.menu.x = ev.clientX
    st.menu.y = ev.clientY
    st.menu.visible = true
  }
  ctx.fire('table-cell-contextmenu', { elementId: ctx.el.id, r, c, clientX: ev.clientX, clientY: ev.clientY })
  ctx.store.emit(false)
  // 外点关闭：菜单自身 mousedown 已 stopPropagation，故这里只会被「外部点击」触发
  document.addEventListener('mousedown', () => closeMenu(ctx.store, ctx.fire), { once: true })
}

type MatrixAction =
  | 'insert-row-above' | 'insert-row-below' | 'delete-row'
  | 'insert-col-left' | 'insert-col-right' | 'delete-col'
  | 'merge' | 'split' | 'set-row-type'

/**
 * 结构操作：先在深拷贝上试算拿拒绝原因，通过后才入历史并执行 ——
 * 失败的操作不会在历史里留下空快照（core 的矩阵函数只在合法时才写入）。
 */
function executeMatrix(
  ctx: TableCtx, run: (rows: TableRow[], cols: number[]) => string | null,
): boolean {
  const rows = ctx.real.options.tableRows ?? []
  const cols = ctx.real.options.tableColWidths ?? []
  const draft = clone(rows)
  const widths = clone(cols)
  const err = run(draft, widths) ?? gridEditError({ ...ctx.real.options, tableRows: draft, tableColWidths: widths })
  if (err) {
    window.alert(err)
    return false
  }
  if (gridReplacesContent({ ...ctx.real.options, tableRows: draft, tableColWidths: widths })
    && !window.confirm(tr(ctx, 'grid.replace'))) return false
  ctx.store.recordHistory()
  run(rows, cols)
  syncGridRows(ctx.real.options, ctx.selection ?? undefined)
  ctx.store.resetSelection() // 结构变化后旧 ElementPath / 单元格坐标都会失效，清空
  syncTableElementSize(ctx.real.options)
  ctx.store.emit()
  return true
}

function onMenuAction(ctx: TableCtx, name: MatrixAction, type?: TableRowType) {
  closeMenu(ctx.store, ctx.fire)
  const s = ctx.selection
  if (!s) return
  const insertPosition = {
    'insert-row-above': 'row-above',
    'insert-row-below': 'row-below',
    'insert-col-left': 'col-left',
    'insert-col-right': 'col-right',
  } as const
  if (name in insertPosition) {
    const pos: TableInsertPosition = insertPosition[name as keyof typeof insertPosition]
    if (applyTableInsert(ctx, ctx.real, pos)) ctx.fire(`table-${name}`, { elementId: ctx.el.id })
    return
  }
  let run: ((rows: TableRow[], cols: number[]) => string | null) | null = null
  switch (name) {
    case 'delete-row': run = rs => deleteRow(rs, s.r1); break
    case 'delete-col': run = (rs, cw) => deleteCol(rs, cw, s.c1); break
    case 'merge': run = rs => { mergeCells(rs, s); return null }; break
    case 'split': run = rs => { splitCells(rs, s); return null }; break
    case 'set-row-type':
      run = rs => (type ? setRowTypeRange(rs, s.r1, s.r2, type) : tr(ctx, 'table.k461'))
      break
  }
  if (run && executeMatrix(ctx, run)) {
    ctx.fire(`table-${name}`, { elementId: ctx.el.id, ...(type ? { type } : {}) })
  }
}

function canSplitSelection(ctx: TableCtx): boolean {
  const s = ctx.selection
  if (!s) return false
  for (let r = s.r1; r <= s.r2; r++) {
    for (let c = s.c1; c <= s.c2; c++) {
      const cell = ctx.rows[r]?.cells[c]
      if (cell && !cell.merged && ((cell.rowspan ?? 1) > 1 || (cell.colspan ?? 1) > 1)) return true
    }
  }
  return false
}

/** 读取单元格当前生效的按值合并模式；未开启返回 null */
function cellMergeSameValueMode(cell: TableCell | undefined): MergeSameValueMode | null {
  if (cell?.mergeSameValue !== true) return null
  return cell.mergeSameValueMode === 'hideDuplicate' ? 'hideDuplicate' : 'merge'
}

/** 按值合并/仅首行显示 toggle：同模式再次点击关闭并清模式，异模式直接切换（纯属性写入，不走 executeMatrix） */
function toggleMergeSameValue(ctx: TableCtx, targetMode: MergeSameValueMode): void {
  const s = ctx.selection
  if (!s) return
  const main = findMainCell(ctx.rows, s.r1, s.c1)
  ctx.store.recordHistory()
  const turnOff = cellMergeSameValueMode(ctx.rows[main.r]?.cells[main.c]) === targetMode
  for (let r = s.r1; r <= s.r2; r++) {
    for (let c = s.c1; c <= s.c2; c++) {
      const cell = ctx.rows[r]?.cells[c]
      if (!cell || cell.merged) continue
      if (turnOff) {
        cell.mergeSameValue = false
        cell.mergeSameValueMode = undefined
      } else {
        cell.mergeSameValue = true
        cell.mergeSameValueMode = targetMode === 'hideDuplicate' ? 'hideDuplicate' : undefined
      }
    }
  }
  if (ctx.path && ctx.path.steps.length > 0) {
    syncGridRows(ctx.real.options, ctx.selection ?? undefined)
    syncTableElementSize(ctx.real.options)
    ctx.store.emit()
  } else {
    ctx.store.updateElement(ctx.el.id, { tableRows: ctx.rows }, false)
  }
  closeMenu(ctx.store, ctx.fire)
}

/** 按值合并菜单项的可用性：仅数据行（选区覆盖行全为 data）可 toggle */
function mergeSameValueDisabledReason(ctx: TableCtx): string | null {
  const s = ctx.selection
  if (!s) return tr(ctx, 'table.k462')
  for (let r = s.r1; r <= s.r2; r++) {
    if (ctx.rows[r]?.type === 'grid' && s.c2 < (ctx.options.tableGridPrefixColumns ?? 0)) continue
    if (ctx.rows[r]?.type !== 'data') return tr(ctx, 'table.k463')
  }
  return null
}

/** 行类型禁用原因：单行与多行都在深拷贝上试算（多行按批量原子规则，避免污染真实数据） */
function rowTypeReason(ctx: TableCtx, t: TableRowType): string | null {
  const s = ctx.selection
  if (!s) return tr(ctx, 'table.k464')
  return setRowTypeRange(clone(ctx.rows), s.r1, s.r2, t)
}

function menuItem(label: string, onClick: () => void, opts: {
  disabled?: boolean; title?: string; active?: boolean
  badge?: string; reason?: string; reasonId?: string; dataset?: Record<string, string>
  onDisabledClick?: () => void
} = {}) {
  const reasonId = opts.reason ? (opts.reasonId ?? `menu-reason-${label.replace(/\s+/g, '-')}`) : undefined
  return h('div', {
    class: `menu-item${opts.disabled ? ' disabled' : ''}${opts.active ? ' active' : ''}`,
    title: opts.title || '',
    role: 'menuitem',
    tabindex: '-1',
    'aria-disabled': opts.disabled ? 'true' : 'false',
    ...(reasonId ? { 'aria-describedby': reasonId } : {}),
    dataset: opts.dataset,
    onClick: () => {
      if (opts.disabled) { opts.onDisabledClick?.(); return }
      onClick()
    },
  }, [
    h('span', { class: 'menu-item-main' }, [
      h('span', { class: 'menu-item-label', text: label }),
      opts.badge ? h('span', { class: 'menu-item-badge', text: opts.badge }) : '',
    ].filter(Boolean)),
    opts.reason ? h('span', { class: 'menu-item-reason', id: reasonId, text: opts.reason }) : '',
  ].filter(Boolean))
}

const MENU_DIVIDER = () => h('div', { class: 'menu-divider' })

export function renderTableContextMenu(
  store: DesignerStore, fire: TableFire, menu: TableMenuState,
): El | '' {
  // 每帧登记菜单状态引用：单元格右键据此开/关同一份状态，外层无需再回传
  const st = tableState(store)
  st.menu = menu
  if (!menu.visible || !st.menuElId) return ''
  const el = findRealElement(store, st.menuElId, st.menuPath)
  if (!el || el.printElementType.type !== 'table') return ''
  const ctx = makeCtx(store, fire, el, undefined, undefined, st.menuPath)
  if (!ctx) return ''
  const mergeReason = ctx.selection ? canMergeReason(ctx.rows, ctx.selection, ctx.options.tableGridPrefixColumns) : tr(ctx, 'table.k466')
  const selectedRows = ctx.selection ? ctx.rows.slice(ctx.selection.r1, ctx.selection.r2 + 1) : []
  // 多行 active 以「选中各行类型一致」为准；混合类型不点亮任何项
  const currentRowType = selectedRows.length && selectedRows.every(r => r.type === selectedRows[0]!.type)
    ? selectedRows[0]!.type
    : null
  const cellPath = store.selectedTableCellPath()
  const multi = !!store.tableSelection
    && (store.tableSelection.r1 !== store.tableSelection.r2 || store.tableSelection.c1 !== store.tableSelection.c2)
  const addRejection = cellPath ? store.cellLayoutAddRejection(cellPath) : null
  const addReasonMsg = multi
    ? { key: 'canvas.scopeMultiCell' }
    : !cellPath
      ? { key: 'canvas.scopeInvalidTarget' }
      : addRejection
        ? cellLayoutRejectionReason(addRejection)
        : null
  const enterReasonMsg = multi
    ? { key: 'canvas.scopeMultiCell' }
    : !cellPath
      ? { key: 'canvas.scopeInvalidTarget' }
      : addRejection === 'locked' || addRejection === 'merged'
        ? cellLayoutRejectionReason(addRejection)
        : !store.canEnterScope(cellPath)
          ? { key: 'canvas.scopeInvalidTarget' }
          : null
  const addReason = addReasonMsg ? tr(ctx, addReasonMsg.key, addReasonMsg.params) : ''
  const enterReason = enterReasonMsg ? tr(ctx, enterReasonMsg.key, enterReasonMsg.params) : ''
  // 菜单靠近视口底部时向上收，并允许内部滚动，保证所有菜单项可达
  const margin = 8
  const menuWidth = 280
  const menuTop = Math.max(margin, Math.min(menu.y, window.innerHeight - 120))
  const menuLeft = Math.max(margin, Math.min(menu.x, window.innerWidth - menuWidth - margin))
  const menuMaxHeight = Math.max(120, window.innerHeight - menuTop - margin)
  const menuEl = h('div', {
    class: 'table-ctx-menu',
    style: {
      left: `${menuLeft}px`,
      top: `${menuTop}px`,
      maxHeight: `${menuMaxHeight}px`,
      overflowY: 'auto',
    },
    role: 'menu',
    onMousedown: (ev: Event) => ev.stopPropagation(),
    onKeydown: (ev: Event) => {
      const e = ev as KeyboardEvent
      const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="menuitem"]')]
      if (!items.length) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        const rootNode = (e.currentTarget as HTMLElement).getRootNode()
        const active = rootNode instanceof ShadowRoot ? rootNode.activeElement : document.activeElement
        const current = items.indexOf(active as HTMLElement)
        items[nextMenuFocusIndex(items.length, current, e.key)]?.focus()
        return
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        const rootNode = (e.currentTarget as HTMLElement).getRootNode()
        const active = rootNode instanceof ShadowRoot ? rootNode.activeElement : document.activeElement
        ;(active as HTMLElement | null)?.click()
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        closeMenu(store, fire)
      }
    },
  }, [
    menuItem(tr(ctx, 'propertyPanel.addFirstLayoutContainer'), () => { if (cellPath) fire('cell-add-layout-container', cellPath) }, {
      disabled: !!addReason,
      title: addReason,
      badge: tr(ctx, 'propertyPanel.menuPrimaryTag'),
      reason: addReason,
      reasonId: 'cell-menu-add-reason',
      dataset: { cellMenu: 'add-layout' },
      onDisabledClick: () => fire('scope-notice', addReasonMsg ?? { key: 'canvas.scopeInvalidTarget' }),
    }),
    menuItem(tr(ctx, 'propertyPanel.scopeEnterCell'), () => { if (cellPath) fire('cell-enter-layout', cellPath) }, {
      disabled: !!enterReason,
      title: enterReason,
      badge: tr(ctx, 'propertyPanel.menuSecondaryTag'),
      reason: enterReason,
      reasonId: 'cell-menu-enter-reason',
      dataset: { cellMenu: 'enter-layout' },
      onDisabledClick: () => fire('scope-notice', enterReasonMsg ?? { key: 'canvas.scopeInvalidTarget' }),
    }),
    MENU_DIVIDER(),
    menuItem(tr(ctx, 'table.k467'), () => onMenuAction(ctx, 'insert-row-above')),
    menuItem(tr(ctx, 'table.k468'), () => onMenuAction(ctx, 'insert-row-below')),
    menuItem(tr(ctx, 'table.k469'), () => onMenuAction(ctx, 'delete-row'), { disabled: ctx.rows.length <= 1 }),
    MENU_DIVIDER(),
    menuItem(tr(ctx, 'table.k470'), () => onMenuAction(ctx, 'insert-col-left')),
    menuItem(tr(ctx, 'table.k471'), () => onMenuAction(ctx, 'insert-col-right')),
    menuItem(tr(ctx, 'table.k472'), () => onMenuAction(ctx, 'delete-col'), { disabled: ctx.colWidths.length <= 1 }),
    MENU_DIVIDER(),
    menuItem(tr(ctx, 'table.k473'), () => onMenuAction(ctx, 'merge'), { disabled: !!mergeReason, title: mergeReason || '' }),
    menuItem(tr(ctx, 'table.k474'), () => onMenuAction(ctx, 'split'), { disabled: !canSplitSelection(ctx) }),
    menuItem(tr(ctx, 'table.k475'), () => toggleMergeSameValue(ctx, 'merge'), {
      disabled: !!mergeSameValueDisabledReason(ctx),
      title: mergeSameValueDisabledReason(ctx) || '',
      active: (() => {
        const s = ctx.selection
        if (!s) return false
        const main = findMainCell(ctx.rows, s.r1, s.c1)
        return cellMergeSameValueMode(ctx.rows[main.r]?.cells[main.c]) === 'merge'
      })(),
    }),
    menuItem(tr(ctx, 'table.mergeSameValueHideDuplicate'), () => toggleMergeSameValue(ctx, 'hideDuplicate'), {
      disabled: !!mergeSameValueDisabledReason(ctx),
      title: mergeSameValueDisabledReason(ctx) || '',
      active: (() => {
        const s = ctx.selection
        if (!s) return false
        const main = findMainCell(ctx.rows, s.r1, s.c1)
        return cellMergeSameValueMode(ctx.rows[main.r]?.cells[main.c]) === 'hideDuplicate'
      })(),
    }),
    MENU_DIVIDER(),
    h('div', { class: 'menu-group-title', text: tr(ctx, 'table.k476') }),
    ...ROW_TYPES.map(t => menuItem(trG(t.labelKey), () => onMenuAction(ctx, 'set-row-type', t.value), {
      disabled: !!rowTypeReason(ctx, t.value),
      title: rowTypeReason(ctx, t.value) || '',
      active: currentRowType === t.value,
    })),
  ]) as El
  return menuEl
}

// ─── 列宽拖拽 ───
// 边界 i（1..n）：i<n 为内部列边界，拖拽调整其左侧第 i-1 列宽使边界跟随光标；
// i=n 为末列右边界，拖拽调整末列宽。拖拽中只做定点 DOM 重绘，mouseup 时同步尺寸并记一次历史。

interface ColResizeState {
  store: DesignerStore
  fire: TableFire
  elId: string
  path?: ElementPath
  boundary: number
  startX: number
  startWidth: number
  scale: number
  root: HTMLElement
  wrapper: HTMLElement | null
  handle: HTMLElement
}

let colResize: ColResizeState | null = null

/** 强制解除列宽拖拽监听（宿主 disconnectedCallback 可用） */
export function abortTableColResize() {
  if (!colResize) return
  document.removeEventListener('mousemove', onColResizeMove)
  document.removeEventListener('mouseup', onColResizeEnd)
  colResize.handle.classList.remove('dragging')
  colResize = null
}

/** 画布实际缩放倍率：纸张元素的实得宽 / 布局宽（transform: scale 后两者之比即倍率） */
function paperScale(root: HTMLElement, store: DesignerStore): number {
  const paper = root.closest('.hiprint-printPaper') as HTMLElement | null
  const measured = paper && paper.offsetWidth > 0
    ? paper.getBoundingClientRect().width / paper.offsetWidth
    : 0
  return measured || (store.scale || 100) / 100
}

function onColResizeStart(ctx: TableCtx, i: number, ev: MouseEvent) {
  if (ev.button !== 0) return // 仅响应左键，右键不拖动列宽
  const handle = ev.currentTarget as HTMLElement
  const root = handle.closest('.print-table') as HTMLElement | null
  if (!root) return
  abortTableColResize()
  const widths = ctx.real.options.tableColWidths ?? []
  colResize = {
    store: ctx.store, fire: ctx.fire, elId: ctx.real.id, path: ctx.path, boundary: i,
    startX: ev.clientX, startWidth: widths[i - 1] ?? 0, scale: paperScale(root, ctx.store),
    root, wrapper: handle.closest('.print-element') as HTMLElement | null, handle,
  }
  handle.classList.add('dragging')
  // 拖拽开始前入历史：此刻列宽仍是本次交互前的值（Vue 3 轨 在收尾处 record 会让撤销错位一步）
  ctx.store.recordHistory()
  document.addEventListener('mousemove', onColResizeMove)
  document.addEventListener('mouseup', onColResizeEnd)
}

function onColResizeMove(e: MouseEvent) {
  const st = colResize
  if (!st) return
  const real = findRealElement(st.store, st.elId, st.path)
  const widths = real?.options.tableColWidths
  if (!real || !widths) return
  // 鼠标位移 px → mm：画布 transform:scale 下 1mm ≈ PX_PER_MM*scale px
  const deltaMm = (e.clientX - st.startX) / (st.scale * PX_PER_MM)
  const colIndex = st.boundary - 1
  widths[colIndex] = clampResizedColumnWidth(
    widths, colIndex, st.startWidth + deltaMm, maxTableWidthOf(st.store),
  )
  // 实时同步元素 width = 列宽和：避免 table-layout:fixed 下表格 CSS width(100%)
  // 与列宽和失配导致浏览器按比例拉伸列，进而使边界线与右侧内容偏离光标。
  syncTableElementSize(real.options)
  // 定点重绘：只改受影响列宽、手柄位置与元素框，不重建 DOM（否则会打断拖拽输入态）
  widths.forEach((w, i) => {
    const col = st.root.querySelector(`colgroup col:nth-child(${i + 1})`) as HTMLElement | null
    if (col) col.style.width = `${w}mm`
  })
  st.root.querySelectorAll<HTMLElement>('.col-resize-handle').forEach((handle, k) => {
    handle.style.left = `${widths.slice(0, k + 1).reduce((s, w) => s + w, 0)}mm`
  })
  if (st.wrapper) {
    st.wrapper.style.width = `${real.options.width}mm`
    st.wrapper.style.height = `${real.options.height}mm`
  }
}

function onColResizeEnd() {
  document.removeEventListener('mousemove', onColResizeMove)
  document.removeEventListener('mouseup', onColResizeEnd)
  const st = colResize
  if (!st) return
  colResize = null
  st.handle.classList.remove('dragging')
  const real = findRealElement(st.store, st.elId, st.path)
  if (real) syncTableElementSize(real.options)
  st.store.emit()
  st.fire('table-col-resize-end', { elementId: st.elId })
}

// ─── 设计态实测尺寸自愈 ───
// HTML 表格行高只是「最小高度」：换行、大字号/大 padding 都会把行撑高，实际渲染高度可能大于行高和。
// 设计框体（选中框/位置标签/吸附对齐）与行类型徽标需跟随 <table> 实测高度，否则虚线与真实占用不一致。

/** 各行实测布局（mm）：写入 TableLocalState.layouts，渲染徽标时优先取用 */
function measureTableDom(store: DesignerStore, elId: string, root: HTMLElement) {
  const table = root.querySelector<HTMLTableElement>('table')
  if (!table) return
  const tableHpx = table.offsetHeight
  if (tableHpx <= 0) return // 画布未挂载/隐藏（无布局）时跳过
  const real = findRealElement(store, elId)
  if (!real) return
  let changed = false
  const tableHmm = tableHpx / PX_PER_MM
  if (Math.abs(tableHmm - (real.options.height ?? 0)) > HEIGHT_EPSILON_MM) {
    real.options.height = Math.round(tableHmm * 100) / 100
    changed = true
  }
  // tr.offsetTop 与 table.offsetTop 同属一个 offsetParent（.print-table 为 relative）
  const baseTop = table.offsetTop
  const layout = Array.from(table.rows).map(tr => ({
    top: (tr.offsetTop - baseTop) / PX_PER_MM,
    height: tr.offsetHeight / PX_PER_MM,
  }))
  const st = tableState(store)
  if (!sameLayout(st.layouts.get(elId), layout)) {
    st.layouts.set(elId, layout)
    changed = true
  }
  // 量化到 0.1mm 后不再变化即停，避免「实测→重绘→再实测」抖动
  if (changed) store.emit(false)
}

function sameLayout(
  prev: { top: number; height: number }[] | undefined, next: { top: number; height: number }[],
): boolean {
  if (!prev || prev.length !== next.length) return false
  return next.every((v, i) => {
    const p = prev[i]!
    return Math.round(v.top * 10) === Math.round(p.top * 10)
      && Math.round(v.height * 10) === Math.round(p.height * 10)
  })
}

/**
 * 挂载后实测探针：绘制期拿不到 DOM 节点，插入一个注释节点作为「本次绘制的后代」，
 * 下一帧它已连在真实树上（若被更新的绘制替换则 isConnected 为假，直接跳过）。
 */
function measureProbe(store: DesignerStore, elId: string): Node {
  const probe = document.createComment('pd-table-measure')
  requestAnimationFrame(() => {
    if (!probe.isConnected) return
    const root = probe.parentElement
    if (root) measureTableDom(store, elId, root)
  })
  return probe
}

// ─── 渲染 ───

function colResizeEnabled(ctx: TableCtx): boolean {
  return !ctx.staticPreview && ctx.showSelectionChrome && !ctx.real.options.locked && ctx.colWidths.length >= 1
}

/** 列边界索引（1..n），n 为最后一列右边界 */
function colResizeBoundaries(ctx: TableCtx): number[] {
  return Array.from({ length: ctx.colWidths.length }, (_, k) => k + 1)
}

/** 边界 i 的水平位置（mm）= 前 i 列宽度和；i=n 时即表格右边界 */
function colBoundaryLeftMm(ctx: TableCtx, i: number): number {
  return ctx.colWidths.slice(0, i).reduce((s, w) => s + w, 0)
}

export function renderTable(
  el: RuntimeElement,
  store: DesignerStore,
  fire: TableFire,
  designData?: readonly Record<string, unknown>[],
  fonts?: readonly PrintFontDeclaration[],
  path?: ElementPath,
  renderNested?: (element: RuntimeElement, path: ElementPath, slot?: { left: number; top: number; width: number; height: number }) => unknown,
  drillPath?: ElementPath | null,
  staticPreview = false,
): El {
  const ctx = makeCtx(store, fire, el, designData, fonts, path, drillPath, staticPreview)
  if (!ctx) return h('div', { class: 'print-table' })
  const grid = previewGridRows(ctx.options, designData?.[0] ?? DEFAULT_DEMO_DATA)
  const start = ctx.rows.findIndex(r => r.type === 'grid')
  const displayCells = (row: TableRow, ri: number) => {
    const cells = grid?.[ri - start] ?? row.cells
    if (!grid || !ctx.options.tableDefaultBorders) return cells
    return cells.map(cell => ({ ...cell, borders: { ...ctx.options.tableDefaultBorders, ...cell.borders } }))
  }
  const children: unknown[] = [
    h('table', { style: { fontSize: `${defaultFontSize(ctx)}pt`, color: defaultColor(ctx) } }, [
      h('colgroup', {}, ctx.colWidths.map(w => h('col', { style: { width: w + 'mm' } }))),
      h('tbody', {}, ctx.rows.map((row, ri) => h('tr', { style: { height: row.height + 'mm' } },
        displayCells(row, ri)
          .map((cell, ci) => {
            if (cell.merged) return ''
            const preview = resolveDynamicDesignCell(ctx, row, ri, cell)
            const cellPath = cellPathOf(path, ri, ci)
            const interactive = !ctx.staticPreview && cellInDrillScope(ctx, cellPath)
            return h('td', {
              rowspan: cell.rowspan || 1,
              colspan: cell.colspan || 1,
              class: cellClass(ctx, ri, ci),
              style: { ...cellStyle(ctx, preview.cell, preview.hidden), position: 'relative' },
              dataset: !ctx.staticPreview && cellPath ? { CELL_DYNAMIC_KEYS, ROW_DYNAMIC_KEYS, evaluateScopedDynamicPatches, elementPathKey: elementPathKey(cellPath) } : {},
              onMousedown: ctx.staticPreview ? undefined : (ev: Event) => onCellMouseDown(ctx, ri, ci, cell.id, ev as MouseEvent),
              onMouseenter: ctx.staticPreview ? undefined : () => onCellMouseEnter(ctx, ri, ci),
              onContextmenu: ctx.staticPreview ? undefined : (ev: Event) => openCellMenu(ctx, ri, ci, ev as MouseEvent),
            }, [
              cellContent(ctx, row, ri, ci, preview.cell),
              ...cellNestedChildren(ctx, row, ri, ci, cell, path, renderNested, interactive),
            ])
          })
          .filter(Boolean)))),
    ]),
  ]
  if (colResizeEnabled(ctx)) {
    children.push(h('div', { class: 'col-resize-layer' }, colResizeBoundaries(ctx).map(i => h('div', {
      class: 'col-resize-handle',
      role: 'separator',
      'aria-label': tr(ctx, 'table.k477', { v0: i }),
      style: { left: colBoundaryLeftMm(ctx, i) + 'mm' },
      onMousedown: (ev: Event) => {
        ev.stopPropagation()
        ev.preventDefault()
        onColResizeStart(ctx, i, ev as MouseEvent)
      },
    }))))
  }
  if (ctx.showSelectionChrome) {
    children.push(h('div', { class: 'row-badges' }, ctx.rows.map((row, ri) => h('span', {
      class: 'row-badge',
      style: { top: badgeTopMm(ctx, ri) + 'mm', height: badgeHeightMm(ctx, ri) + 'mm' },
      text: trG(ROW_TYPE_BADGE_KEYS[row.type]),
    }))))
  }
  if (!ctx.staticPreview && (!ctx.path || ctx.path.steps.length === 0)) children.push(measureProbe(store, el.id))
  // design-mode：本壳层只用于设计器画布（预览/出纸走 core 的同构渲染管线）
  return h('div', {
    class: 'print-table design-mode',
    dataset: { tableId: el.id },
    onContextmenu: ctx.staticPreview ? undefined : (ev: Event) => ev.preventDefault(),
  }, children)
}
