// <print-designer> —— 无框架设计器自定义元素：只做「外壳装配 + 交互编排」，
// 状态在 core/store.ts，格式栏语义在 core/format.ts，DOM 结构在 shell/*。
// 类名与 print-canvas 对齐的原因见 shell/controls.ts 顶部说明。
import {
  calcMultiResizeRects, calcResizeRect, computeFitScale, computeAdsorb, computeResizeAdsorb, computeUnionRect,
  findMainCell, FIT_SCALE_MIN_PERCENT, generateId, getPaperDimensions, getZoneRects, MIN_SCALE_PERCENT,
  mmToPx, nextWheelScale, pxToMm, resolveElementBoxes, scaleTableMatrix,
} from '@worm-print-platform/core/designer'
import {
  buildFontFaceCss,
  collectFontIssues,
  collectPrintWarnings,
  elementPathKey,
  isElementPathPrefix,
  filterFontDeclarations,
  mergeFontDeclarations,
  mergeHostAndTemplateFonts,
  normalizeFontCatalog,
  normalizeFontQuery,
  normalizeTemplate,
  parseElementPathKey,
  resolveElementPathAddress,
  resolveFontDeclaration,
  sameElementPath,
  validateTiling,
} from '@worm-print-platform/core'
import { detectInstalledFontFamilies, fitTextNode } from '@worm-print-platform/core/browser'
import { getElementUIEntries, subscribeElementUIRegistry } from '@worm-print-platform/plugin-kit'
import {
  createTranslator, getLocale, normalizeLocale,
  t as globalT, subscribe as subscribeI18n,
} from '@worm-print-platform/core/i18n'
import type { CustomLocaleMessages } from '@worm-print-platform/core/i18n'
import type { AlignLine, ElementOptions, ElementType, MultiPageTemplateData, ResizePoint, RuntimeElement, TableRow, TemplateData, UploadDesignBackgroundFn, UploadImageFn, ZoneRectPt } from '@worm-print-platform/core/designer'
import type { ElementPath, FontIssue, PrintFontDeclaration } from '@worm-print-platform/core'
import { clear, h, render } from './core/h'
import { captureFocus, restoreFocus } from './core/focus-restore'
import { DesignerStore } from './core/store'
import type { DesignerOptions } from './core/store'
import { FormatToolbar } from './core/format'
import { getPluginPropertyTab } from './core/plugin'
import { getElementDblEditableField, subscribeElementDefinitions } from './core/element-definitions'
import {
  PRINT_DESIGNER_ATTRIBUTES, PRINT_DESIGNER_CONTRACT_VERSION,
  PRINT_DESIGNER_EVENT, PRINT_DESIGNER_PARTS, getHostContract,
} from './host-contract'
import type {
  PrintDesignerHostContract, PrintDesignerThemeConfig, PrintDesignerThemeMode,
} from './host-contract'
import { DARK_THEME_TOKENS } from './dark-theme-tokens'
import { renderCanvasArea, zoneRectsMM, clearDropDrag } from './shell/canvas'
import { renderCellCanvasOverlay, renderCellPickerOverlay } from './shell/cell-canvas'
import { normalizeDrillZoomMode } from './shell/drill-bar'
import type { DrillZoomMode } from './shell/drill-bar'
import { positionLabel } from './shell/elements'
import type { CanvasUI } from './shell/canvas'
import { renderFormatBar } from './shell/format-bar'
import { hydrateCodes } from './shell/code'
import { renderLeftPanel, renderPageTabs, renderStatusBar } from './shell/panels'
import { renderPropertyPanel } from './shell/property-panel'
import { disposeAllElementUI } from './shell/plugin-ui'
import { abortTableColResize, renderTableContextMenu } from './shell/table'
import type { TableMenuState } from './shell/table'
import { renderExpressionEditor, normalizeFieldDisplay } from './shell/expression-editor'
import type { ExpressionEditorOptions, ExpressionEditorTarget, FieldDisplayMode } from './shell/expression-editor'
import { mountHelpModal } from './shell/help-modal'
import { applyPropertySearch } from './shell/property-search'
import { isExpressionText } from './shell/watermark'
import { writeBindingValue } from './shell/binding'
import { renderToolbar } from './shell/toolbar'
import { applyToolbarOverflow } from './shell/toolbar-overflow'
import { withRenderTranslator } from './shell/controls'
import type { ShellCtx, ShellState } from './shell/controls'
import { drawRuler } from './shell/ruler'
import type { RulerGeom } from './shell/ruler'
import designerCss from './styles/designer.css?inline'

// 内置容器（布局 / 循环）：先登记 core 插件 kind，再注册设计器 UI；
const RULER_THICK = 20

/** theme-config attribute 解析：非法 JSON 或非对象值一律忽略，保持无覆盖，不阻断渲染 */
function parseThemeConfig(value: string): PrintDesignerThemeConfig | undefined {
  try {
    const parsed: unknown = JSON.parse(value)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as PrintDesignerThemeConfig
    }
  } catch { /* 非法 JSON：保持无覆盖 */ }
  return undefined
}

/**
 * 走 JS 浮层 tooltip 的容器：这些区域带 overflow 裁剪，CSS ::after 气泡会被切掉，
 * 必须用 fixed 浮层（与 Vue 3 轨的 useHoverTip 消费方一一对应）。
 */
const HOVER_TIP_CONTAINERS = '.page-tabs, .field-tree-panel, .pd-dialog-overlay'

/** Ctrl/⌘ 组合键白名单：不在表内的组合键不拦截浏览器默认行为（与 Vue 3 轨 useKeyboard 一致） */
const HANDLED_CTRL_KEYS = new Set(['z', 'y', 'a', 'c', 'x', 'v', 'd', 'g', '1', 'l', 'r', 'e', 't', 'b', '0'])

// 画布双击可编辑字段改由统一元素定义注册表提供（getElementDblEditableField），
// 内置基线与 Vue 3 轨的 DBL_EDITABLE_FIELD 逐项一致，插件可声明自己的编辑字段。

const LEFT_CHROME_KEY = 'print-studio:left'
const RIGHT_CHROME_KEY = 'print-studio:right'
const DRILL_ZOOM_KEY = 'container-drill-zoom'

/** 下钻缩放跟随配置：隐私模式/跨域 iframe 读写都可能抛，兜住回落缺省。 */
function readDrillZoomMode(): DrillZoomMode {
  try { return normalizeDrillZoomMode(localStorage.getItem(DRILL_ZOOM_KEY)) } catch { return 'always' }
}
function writeDrillZoomMode(mode: DrillZoomMode): void {
  try { localStorage.setItem(DRILL_ZOOM_KEY, mode) } catch { /* 忽略 */ }
}

/** localStorage 在隐私模式/跨域 iframe 下会抛，读写都兜住 */
function readChromeKey(key: string): boolean {
  try {
    const raw = localStorage.getItem(key)
    return raw === '1'
  } catch { return false }
}

function writeChromeKey(key: string, value: boolean) {
  try { localStorage.setItem(key, value ? '1' : '0') } catch { /* 忽略 */ }
}

/**
 * 插件 UI 的设计态示例数据统一成「数组信封」（data[0] 即数据根对象）。
 * 宿主可传单个业务对象、对象数组或 JSON 字符串；非法/缺省值返回 undefined，
 * 由消费方回落到 core 的 DEFAULT_DEMO_DATA，老宿主零改动。
 */
type DesignData = readonly Record<string, unknown>[]

function normalizeDesignData(value: unknown): DesignData | undefined {
  let parsed = value
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed) } catch { return undefined }
  }
  if (Array.isArray(parsed)) {
    return parsed.filter((item): item is Record<string, unknown> =>
      !!item && typeof item === 'object' && !Array.isArray(item)) as DesignData
  }
  if (parsed && typeof parsed === 'object') return [parsed as Record<string, unknown>]
  return undefined
}

/** 流式容器内的顺序拖拽状态 */
interface FlowDragState {
  path: ElementPath
  containerPath: ElementPath
  startX: number
  startY: number
  index: number
  moved: boolean
}

interface DragState {
  /** 本次拖拽实际跟手的元素：被点中元素 + 同组元素（Vue 3 轨 的口径，不含其它选中项） */
  ids: string[]
  /** 被点中的主元素：Alt 克隆只复制它一个 */
  primary: string
  /** mousedown 时的 Alt 态（Vue 3 轨 useDrag 在按下时锁定 altKey） */
  altKey: boolean
  startX: number
  startY: number
  origin: Map<string, { left: number; top: number }>
  /** 最近一次跟手坐标（live 层已写入，Alt 克隆取落点用） */
  movedPositions: Map<string, { left: number; top: number }>
  zone: 'header' | 'content' | 'footer'
  moved: boolean
  /** 嵌套子元素拖拽作用域：局部坐标，不走整页归区与跨区换算 */
  path?: ElementPath
  /** 与 path 对应的路径键，用于 DOM 局部更新与 live 层查询 */
  pathKey?: string
  /** 拖拽位移换算覆盖（小画布内拖动按小画布显示缩放结算） */
  pxPerMm?: number
  /** 多选状态下按下已选元素时暂缓收窄选中集，若松手前未拖动则在 mouseup 时收窄为单选 */
  keepMultiPending?: boolean
}

interface TableResizeSnapshot {
  tableColWidths: number[]
  tableRows: TableRow[]
  zoneRect: ZoneRectPt
  maxWidth: number
}

interface ResizeState {
  ids: string[]
  zone: 'header' | 'content' | 'footer'
  point: ResizePoint
  startX: number
  startY: number
  /** 单选为元素起始矩形，多选为选区联合包围盒起始矩形 */
  origin: { left: number; top: number; width: number; height: number }
  /** 多选缩放时各成员的起始矩形 */
  itemOrigins: Map<string, { left: number; top: number; width: number; height: number }>
  /** 单选或多选包含表格时各表格的起始矩阵快照 */
  tableSnapshots: Map<string, TableResizeSnapshot>
}

interface NestedResizeState {
  path: ElementPath
  pathKey: string
  point: ResizePoint
  startX: number
  startY: number
  origin: { left: number; top: number; width: number; height: number }
  pxPerMm: number
}

export class PrintDesignerElement extends HTMLElement {
  private root!: ShadowRoot
  private store!: DesignerStore
  private format!: FormatToolbar
  private unsub: (() => void) | null = null
  /** plugin-kit 注册态订阅：插件注册/注销后让已挂载实例重绘素材台与画布 */
  private unsubPluginUI: (() => void) | null = null
  /** 统一元素定义注册态订阅：内置被覆盖 / 自定义元素注册后即时重绘 */
  private unsubDefinitions: (() => void) | null = null
  /** 已注入 shadow root 的插件 UI 样式（按元素 type 去重，paint 时同步） */
  private pluginStyleEls = new Map<string, HTMLStyleElement>()
  /** 实例级监听登记：卸载时成对摘除，避免 SPA 反复挂载累积 window/document 监听并持有整个实例 */
  private instanceDisposers: Array<() => void> = []
  /** 实例显式语言；未设置时跟随 core 全局 locale */
  private _lang: string | undefined
  /** 当前实例用户语言包：交给 scoped translator 使用，不注册到全局 */
  private _messages: CustomLocaleMessages | undefined
  /** 全局 locale 变化订阅；仅未显式设置 lang 的实例重绘 */
  private unsubI18n: (() => void) | null = null
  /** 首挂标尺测量的 rAF 句柄：卸载后取消，避免对已销毁实例回调 */
  private measureRaf: number | null = null
  private state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'page', propCollapsed: false,
    openDd: null, openMore: false, collapsedGroups: new Set(), renamingPage: null,
    fieldDisplay: 'both',
  }
  private geom: RulerGeom = { originX: 0, originY: 0, viewW: 0, viewH: 0, paperScale: 1 }
  /** 接管全局快捷键的实例（同页多设计器时最后一个交互者），见 bindKeys */
  private static active: PrintDesignerElement | null = null
  private docKeydown: ((ev: Event) => void) | null = null
  private docDragend: ((ev: Event) => void) | null = null
  private ro: ResizeObserver | null = null
  private roArea: HTMLElement | null = null
  /** `.canvas-area` 最近一次已处理的实测矩形：整树重建会新挂 RO 并立即触发一次回调，尺寸未变时不重绘 */
  private canvasAreaRect: { left: number; top: number; width: number; height: number } | null = null
  /** 工具栏收纳的尺寸驱动源：容器宽度变化不触发重绘，需观察器重跑后置遍 */
  private toolbarRo: ResizeObserver | null = null
  private scrollPos = { x: 0, y: 0 }
  /** 页签 pane（属性台/素材台的 .pd-tab-pane）最近一次 scrollTop，按 data-pane 键记账：整树重建换节点后回写 */
  private paneScroll = new Map<string, number>()
  private marquee = { visible: false, x: 0, y: 0, w: 0, h: 0 }
  private menu = { visible: false, x: 0, y: 0, flipX: 0, flipY: 0, targetId: null as string | null }
  private guidePreview: { type: 'vertical' | 'horizontal'; position: number } | null = null
  private zoneResizing: 'header' | 'footer' | null = null
  /** 表格右键菜单状态：由 shell/table.ts 读写，每帧随 renderTableContextMenu 一起出图 */
  private tableMenu: TableMenuState = { visible: false, x: 0, y: 0 }
  private exprTarget: ExpressionEditorTarget | null = null
  private exprMountedFor: ExpressionEditorTarget | null = null
  private exprApply?: ExpressionEditorOptions['onApply']
  /** 帮助弹窗：Vue 3 轨的 helpVisible（showHelp 为 false 时强制收起，见 set showHelp） */
  private helpVisible = false
  private helpInitialTab: string | undefined
  private unmountHelp: (() => void) | null = null
  private drag: DragState | null = null
  /** 当前打开小画布的区块路径 */
  private cellCanvasPath: ElementPath | null = null
  /** 当前打开单元格选择面板的表格路径 */
  private cellPickerPath: ElementPath | null = null
  /** 就地层级下钻的当前作用域（表格单元格仍走浮层，不记在这里） */
  private drillPath: ElementPath | null = null
  /** 下钻缩放跟随三档配置（localStorage 记住上次选择） */
  private drillZoomMode: DrillZoomMode = readDrillZoomMode()
  /** 每次下钻前的缩放/滚动快照：上行时恢复，避免来回跳动 */
  private drillZoomStack: Array<{ applied: boolean; scale: number; scroll: { x: number; y: number } }> = []
  /** 待执行的缩放适配：paint 完成后 DOM 才有新作用域尺寸 */
  private pendingDrillZoom: ElementPath | null = null
  /** 流式容器内的顺序拖拽：坐标不跟手，只按落点调整 children 顺序 */
  private flowDrag: FlowDragState | null = null
  /** 打开浮层前的选中快照：关闭浮层时恢复，进入浮层会话只记一次 */
  private cellCloseSnapshot: { selectedIds: string[]; nested: ElementPath | null } | null = null
  /** 图层面板最近一次已定位的作用域键：同一路径只滚动一次，避免拖拽时反复抢滚动 */
  private lastLayerScrollKey: string | null = null
  private snapTimer: ReturnType<typeof setTimeout> | null = null
  /** 悬浮提示浮层：挂在 shadow root 上（Vue 3 轨 的 useHoverTip / .pd-hover-tip 等价物） */
  private hoverTipEl: HTMLElement | null = null
  private hoverTipTimer: ReturnType<typeof setTimeout> | null = null
  private resize: ResizeState | null = null
  private nestedResize: NestedResizeState | null = null
  private raf = 0
  private lastSelKey = ''
  private chromeKey = ''

  /** 主题：预设 + 参数覆盖。参数 > 显式预设 > 系统偏好 > CSS 令牌 */
  private _theme: PrintDesignerThemeMode = 'auto'
  private _themeConfig?: PrintDesignerThemeConfig
  private systemDark = false
  private themeMedia: MediaQueryList | null = null
  private readonly onThemeMediaChange = () => {
    this.systemDark = this.themeMedia?.matches ?? false
    this.applyTheme()
  }
  /** applyTheme 写入的行内变量键：精确清理，不碰宿主/插件写的其他行内样式 */
  private appliedThemeTokens: string[] = []

  /** 宿主注入：图片上传，返回可访问 URL 或 data URL（对应 Vue 3 轨 的 UPLOAD_IMAGE_KEY） */
  uploadImage?: UploadImageFn
  /** 宿主注入：设计背景图上传，返回可直接 <img src> 的完整路径（对应 Vue 3 轨 的 UPLOAD_DESIGN_BACKGROUND_KEY） */
  uploadDesignBackground?: UploadDesignBackgroundFn
  /**
   * 宿主注入的「设计态示例数据」：插件 UI 的画布预览与属性台据此渲染真实业务数据
   * （图表类插件的数据源/字段映射都依赖它）。不注入时消费方回落 DEFAULT_DEMO_DATA。
   * 支持 `el.designData = {...}` / `el.designData = [{...}]` 或 `design-data` attribute（JSON 串）。
   */
  private _designData?: DesignData
  set designData(v: unknown) {
    this._designData = normalizeDesignData(v)
    this.repaint()
  }
  get designData(): DesignData | undefined { return this._designData }
  /** 模板级字体声明（对应 Vue 3 轨 的 fonts prop）：注入 @font-face、列出字体候选、随保存/导出写回模板 */
  private _fonts?: readonly PrintFontDeclaration[]
  set fonts(v: readonly PrintFontDeclaration[] | undefined) {
    this._fonts = v
    this._installedFontFamilies = null
    this.applyFontFace()
    this.repaint()
  }
  get fonts() { return this._fonts }
  /** 是否优先使用本机已装同名体；property-only，缺省 false */
  private _preferInstalledFonts = false
  /** 缓存的本机已装族名；候选字体变化时由 fonts setter 重置 */
  private _installedFontFamilies: readonly string[] | null = null
  set preferInstalledFonts(v: boolean | undefined) {
    const next = v === true
    if (next === this._preferInstalledFonts) return
    this._preferInstalledFonts = next
    this.applyFontFace()
  }
  get preferInstalledFonts() { return this._preferInstalledFonts }
  /** 字体声明的 @font-face 样式节点（挂在 shadow root 内，设计期所见即出图所得） */
  private fontFaceStyle: HTMLStyleElement | null = null
  private docFontFaceStyle: HTMLStyleElement | null = null

  constructor() {
    super()
    this.root = this.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = designerCss
    this.root.appendChild(style)
    render(h('div', {
      class: 'designer-container', dataset: { test: 'designer-container' },
      // ::part 让宿主有限定制外壳；容器常驻，只需打一次
      part: 'container',
    }), this.root)
  }

  set template(v: unknown) { this.applyTemplate(v) }
  get template() { return this.store?.getTemplateJson() }
  set fields(v: unknown) {
    this.store.fields = (typeof v === 'string' ? JSON.parse(v) : v) ?? []
    this.repaint()
  }
  set isEdit(v: boolean) { this.setAttribute('is-edit', String(v)); this.repaint() }
  /** Vue 3 轨口径：showHelp 控制「帮助入口 + 弹窗」，关闭时强制收起已打开的弹窗 */
  set showHelp(v: boolean) {
    this.setAttribute('show-help', String(v))
    if (!v) this.closeHelp()
    this.repaint()
  }
  /** 工具栏「预览」按钮显隐；默认显示，隐藏只影响按钮出图，preview 事件旁路不受影响 */
  set showPreview(v: boolean) {
    this.setAttribute('show-preview', String(v))
    this.repaint()
  }
  /** 工具栏「保存」按钮显隐；默认显示，隐藏只影响按钮出图，save() 与 save 事件不受影响 */
  set showSave(v: boolean) {
    this.setAttribute('show-save', String(v))
    this.repaint()
  }

  /** 字段行显示模式：label / key / both（默认 both）；非法值静默回退 both */
  set fieldDisplay(v: unknown) {
    const next = normalizeFieldDisplay(v)
    this.state.fieldDisplay = next
    if (this.getAttribute('field-display') !== next) this.setAttribute('field-display', next)
    this.repaint()
  }
  get fieldDisplay(): FieldDisplayMode { return this.state.fieldDisplay ?? 'both' }

  /** 界面语言；未设置时跟随 core 全局 locale（浏览器按 navigator.language 探测） */
  set lang(v: string | undefined) {
    this._lang = v ? normalizeLocale(v) : undefined
    // 仅在值不同时回写 attribute，避免 attributeChangedCallback → setter 递归
    if (v === undefined) {
      if (this.hasAttribute('lang')) this.removeAttribute('lang')
    } else if (this.getAttribute('lang') !== this._lang) {
      this.setAttribute('lang', this._lang!)
    }
    // 用户包由实例 scoped translator 持有，切换 lang 只需重绘（取词随新 locale 重建）
    // 帮助弹窗按 locale 选语言内容，切换 lang 时若已打开则重建
    if (this.helpVisible && this.unmountHelp) {
      this.unmountHelp()
      this.unmountHelp = null
    }
    this.repaint()
  }
  get lang(): string { return this._lang ?? getLocale() }

  /** 自定义语言包（对象注入）：只作用于本实例的 scoped translator，不污染全局 */
  set messages(v: CustomLocaleMessages | undefined) {
    this._messages = v
    this.repaint()
  }

  /** 切换当前实例语言并即时重绘；不影响全局 locale */
  setLocale(locale: string): void {
    this.lang = normalizeLocale(locale)
  }

  /** 主题预设：auto（默认）跟随系统 prefers-color-scheme，light/dark 强制 */
  set theme(v: PrintDesignerThemeMode | undefined) {
    const next: PrintDesignerThemeMode = v === 'dark' || v === 'light' ? v : 'auto'
    this._theme = next
    this.setAttribute('theme', next)
    this.applyTheme()
  }
  get theme(): PrintDesignerThemeMode { return this._theme }

  /** 主题色值覆盖：传参优先于预设、系统与 CSS 令牌；只作用于外壳，画布纸张与元素不受影响 */
  set themeConfig(v: PrintDesignerThemeConfig | string | undefined) {
    const cfg = typeof v === 'string' ? parseThemeConfig(v) : v
    this._themeConfig = cfg
    // 与 attribute 双向同步（与 template/fields 同口径）：移除 attribute 才能回落到预设
    if (cfg === undefined) this.removeAttribute('theme-config')
    else this.setAttribute('theme-config', JSON.stringify(cfg))
    this.applyTheme()
  }
  get themeConfig(): PrintDesignerThemeConfig | undefined { return this._themeConfig }

  /**
   * 宿主契约版本（机器可读）；宿主可在挂载前用 `PrintDesignerElement.contractVersion`
   * 判断是否需要降级或提示升级，避免把版本号埋在文档里。
   */
  static readonly contractVersion = PRINT_DESIGNER_CONTRACT_VERSION
  /** 返回完整契约快照（attributes / properties / methods / 事件 / parts / 主题令牌） */
  static getHostContract(): PrintDesignerHostContract { return getHostContract() }
  /** 实例侧同款读取入口，便于 `document.querySelector('print-designer').getHostContract()` */
  getHostContract(): PrintDesignerHostContract { return getHostContract() }

  static get observedAttributes() { return [...PRINT_DESIGNER_ATTRIBUTES] }

  attributeChangedCallback(name: string, _old: string | null, value: string | null) {
    // design-data 允许移除后回到内置 demo 数据，所以要在通用「空值直接返回」之前单独处理
    if (name === 'design-data') {
      this._designData = value === null ? undefined : normalizeDesignData(value)
      this.repaint()
      return
    }
    // theme / theme-config 移除后回落默认（auto / 无覆盖），必须放在通用空值返回之前
    if (name === 'theme') {
      this._theme = value === 'dark' || value === 'light' ? value : 'auto'
      this.applyTheme()
      return
    }
    if (name === 'theme-config') {
      this._themeConfig = value ? parseThemeConfig(value) : undefined
      this.applyTheme()
      return
    }
    // field-display 移除后要回落 both，必须放在通用空值返回之前
    if (name === 'field-display') {
      this.state.fieldDisplay = normalizeFieldDisplay(value)
      this.repaint()
      return
    }
    if (name === 'lang') {
      // 走 setter 以复用「重建帮助弹窗 + 按新 locale 重新注册 messages」逻辑
      this.lang = value ?? undefined
      return
    }
    if (!value) return
    if (name === 'name') { this.repaint(); return }
    let parsed: unknown
    try { parsed = JSON.parse(value) } catch { return }
    if (name === 'template') this.applyTemplate(parsed)
    else if (name === 'fields') { this.store.fields = parsed as never; this.repaint() }
    else if (name === 'fonts' && Array.isArray(parsed)) this.fonts = parsed as PrintFontDeclaration[]
  }

  connectedCallback() {
    // 主题监听与行内覆盖：首次挂载与重连都要恢复（卸载时成对摘除）
    this.attachThemeMedia()
    this.applyTheme()
    if (this.store) {
      // 重连（宿主挪动节点等）：字体与全局键监听随卸载摘除过，这里补挂
      this.applyFontFace()
      this.attachDocKeys()
      this.attachPluginUI()
      this.attachInstanceListeners()
      this.unsubI18n = subscribeI18n(() => {
        if (this._lang) return
        this.repaint()
      })
      return
    }
    const opts: DesignerOptions = {}
    const t = this.getAttribute('template')
    if (t) { try { opts.initialTemplate = JSON.parse(t) } catch { /* 非法模板 JSON：保持默认模板 */ } }
    const f = this.getAttribute('fields')
    if (f) { try { opts.initialFields = JSON.parse(f) } catch { /* 忽略 */ } }
    const d = this.getAttribute('design-data')
    // HTML 声明式 attribute 在升级前就可能挂上：attributeChangedCallback 通常已写入，这里兜住解析顺序差异
    if (d && this._designData === undefined) this._designData = normalizeDesignData(d)
    this.store = new DesignerStore(opts)
    // 格式刷只传播模板/宿主已声明的字体（含 aliases，catalog-only）：旧模板里未声明的族名不得通过刷取扩散
    this.format = new FormatToolbar(this.store, {
      isFontAllowed: family => {
        const key = family?.trim()
        if (!key) return true
        const effective = this.effectiveFonts()
        if (resolveFontDeclaration(key, effective)) return true
        const query = normalizeFontQuery(key)
        return normalizeFontCatalog(effective)
          .some(item => normalizeFontQuery(item.family) === query)
      },
    })
    // 格式刷的触发点是「选中集变化」（Vue 3 轨 useFormatPainter 的 watch(selectedIds)）：
    // 单击目标元素即刷，不依赖拖拽收尾
    this.store.onSelectionChanged = () => this.format.painterSyncSelection()
    // 声明式 attribute 可能在升级前就挂上，attributeChangedCallback 兜不到时在此补读
    this.state.fieldDisplay = normalizeFieldDisplay(this.getAttribute('field-display'))
    this.readChrome()
    this.unsub = this.store.subscribe(() => {
      // 页面增/删/排序/装载都会改变 pages[].fonts：先按 effective fonts 重注 @font-face，再重绘
      this.syncFontFace()
      this.repaint()
    })
    this.unsubI18n = subscribeI18n(() => {
      if (this._lang) return // 显式 lang 的实例不跟随全局
      this.repaint() // 实例用户包由 scoped translator 持有，全局切换只需重绘
    })
    this.attachDocKeys()
    this.attachPluginUI()
    this.attachInstanceListeners()
    this.applyFontFace()
    this.repaint()
    this.measureRaf = requestAnimationFrame(() => {
      this.measureRaf = null
      this.measureRuler()
    })
  }

  /** 仅 auto 模式需要监听系统深浅色；matchMedia 缺失的环境（部分测试宿主）保持浅色 */
  private attachThemeMedia(): void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    this.detachThemeMedia()
    this.themeMedia = window.matchMedia('(prefers-color-scheme: dark)')
    this.systemDark = this.themeMedia.matches
    this.themeMedia.addEventListener('change', this.onThemeMediaChange)
  }

  private detachThemeMedia(): void {
    this.themeMedia?.removeEventListener('change', this.onThemeMediaChange)
    this.themeMedia = null
  }

  /**
   * 主题落到内部 .designer-container 的行内 CSS 变量：行内声明优先级高于
   * Shadow DOM 内 `.designer-container{--pd-*:浅色}` 规则，是唯一切实生效的通道。
   * paint() 只 clear(shell) 清子节点，容器常驻，写入的变量不会被重绘冲掉。
   */
  private applyTheme(): void {
    const shell = this.root.querySelector<HTMLElement>('.designer-container')
    if (!shell) return
    for (const key of this.appliedThemeTokens) shell.style.removeProperty(key)
    this.appliedThemeTokens = []

    const mode: 'light' | 'dark' = this._theme === 'dark' || this._theme === 'light'
      ? this._theme
      : (this.systemDark ? 'dark' : 'light')
    if (mode === 'dark') {
      for (const [key, value] of Object.entries(DARK_THEME_TOKENS)) {
        if (value === undefined) continue
        shell.style.setProperty(key, value)
        this.appliedThemeTokens.push(key)
      }
    }
    // 参数覆盖最后写入：优先级高于预设与系统；未传参时上一步预设即为最终值
    const overrides = this._themeConfig?.overrides
    if (overrides) {
      for (const [key, value] of Object.entries(overrides)) {
        if (!key.startsWith('--pd-') || typeof value !== 'string') continue
        shell.style.setProperty(key, value)
        if (!this.appliedThemeTokens.includes(key)) this.appliedThemeTokens.push(key)
      }
    }
  }

  /** 面板折叠态：与 Vue 3 轨的 useStudioChrome 共用 localStorage 键，同一浏览器里两边偏好互通 */
  private readChrome() {
    this.state.leftCollapsed = readChromeKey(LEFT_CHROME_KEY)
    this.state.propCollapsed = readChromeKey(RIGHT_CHROME_KEY)
    this.chromeKey = `${this.state.leftCollapsed ? 1 : 0}|${this.state.propCollapsed ? 1 : 0}`
  }

  private persistChrome() {
    const key = `${this.state.leftCollapsed ? 1 : 0}|${this.state.propCollapsed ? 1 : 0}`
    if (key === this.chromeKey) return
    this.chromeKey = key
    writeChromeKey(LEFT_CHROME_KEY, this.state.leftCollapsed)
    writeChromeKey(RIGHT_CHROME_KEY, this.state.propCollapsed)
  }

  disconnectedCallback() {
    this.detachThemeMedia()
    this.unsub?.()
    this.unsub = null
    this.unsubI18n?.()
    this.unsubI18n = null
    this.unsubPluginUI?.()
    this.unsubPluginUI = null
    this.unsubDefinitions?.()
    this.unsubDefinitions = null
    // 插件 UI 的资源（图表实例/监听）在整树重建或卸载前释放
    disposeAllElementUI()
    this.detachDocKeys()
    this.ro?.disconnect()
    this.ro = null
    this.roArea = null
    this.canvasAreaRect = null
    this.toolbarRo?.disconnect()
    this.toolbarRo = null
    if (PrintDesignerElement.active === this) PrintDesignerElement.active = null
    abortTableColResize()
    // 帮助弹窗的 document 级 Esc 监听随卸载一起摘除
    this.unmountHelp?.()
    this.unmountHelp = null
    // 悬浮提示与吸附闪烁点的定时器随卸载摘除
    this.hideHoverTip()
    if (this.snapTimer) { clearTimeout(this.snapTimer); this.snapTimer = null }
    // 实例级监听（window / document / 宿主元素 / shadow root）成对摘除，防止反复挂载累积并持有实例
    for (const off of this.instanceDisposers) off()
    this.instanceDisposers = []
    // 注入宿主文档 head 的 @font-face 也要带走，否则每次挂载都堆一个 style 节点
    this.docFontFaceStyle?.remove()
    this.docFontFaceStyle = null
    if (this.measureRaf !== null) { cancelAnimationFrame(this.measureRaf); this.measureRaf = null }
  }

  /**
   * effective fonts：设计期真正生效的字体声明。
   * 宿主注入的 `fonts` 与模板自身的 `fonts` 按 `family` 合并（宿主覆盖同 family，
   * 模板独有保留，aliases 取并集），不再互相吞并。
   */
  private effectiveFonts(): readonly PrintFontDeclaration[] {
    const pages = this.store?.pages ?? []
    let tplFonts: readonly PrintFontDeclaration[] = []
    if (pages.length === 1) {
      tplFonts = pages[0]!.fonts ?? []
    } else if (pages.length > 1) {
      const declaredPages = pages.map(page => ({ fonts: page.fonts }))
      tplFonts = mergeFontDeclarations(declaredPages as unknown as Parameters<typeof mergeFontDeclarations>[0])
    }
    if (!this._fonts?.length) return tplFonts
    return mergeHostAndTemplateFonts(tplFonts, this._fonts)
  }

  /** 最近一次注入 @font-face 所用的字体声明签名（字体未变时不重注） */
  private fontFaceSignature = ''

  /**
   * 字体声明同步：effective fonts 签名变化时才失效本机已装族名缓存并重注 @font-face。
   * 覆盖页面结构变化（addPage / deletePage / duplicatePage / movePage / loadTemplate）
   * 与宿主字体变更；字体未变的普通重绘不重建样式。
   */
  private syncFontFace(): void {
    const signature = JSON.stringify(this.effectiveFonts())
    if (signature === this.fontFaceSignature) return
    this._installedFontFamilies = null
    this.applyFontFace()
  }

  /**
   * 注入 @font-face：既进 shadow root（画布文档内），也进宿主文档 head。
   * 原因：`@font-face` 只在文档作用域参与字体加载，shadow 内单独声明不会触发下载，
   * 只挂 shadow 会出现「computed font-family 正确但字形回落」。Vue 3 轨本身就注到 document。
   */
  private applyFontFace() {
    const fonts = this.effectiveFonts()
    this.fontFaceSignature = JSON.stringify(fonts)
    if (this._preferInstalledFonts && this._installedFontFamilies === null) {
      // 不能用 ownerDocument 探测：它已被 applyFontFace 注入全量 @font-face，
      // 量到的宽度来自 Web 字体而不是本机安装，会把「已加载」误判成「已安装」。
      const isolated = this.ownerDocument.implementation.createHTMLDocument('worm-font-detect')
      this._installedFontFamilies = detectInstalledFontFamilies(
        isolated,
        fonts.map(font => font.family),
      )
    }
    const effective = this._preferInstalledFonts
      ? filterFontDeclarations(fonts, this._installedFontFamilies ?? [])
      : fonts
    const css = buildFontFaceCss(effective)
    if (!css) {
      this.fontFaceStyle?.remove()
      this.fontFaceStyle = null
      this.docFontFaceStyle?.remove()
      this.docFontFaceStyle = null
      return
    }
    if (!this.fontFaceStyle) {
      this.fontFaceStyle = document.createElement('style')
      this.root.appendChild(this.fontFaceStyle)
    }
    this.fontFaceStyle.textContent = css
    if (!this.docFontFaceStyle) {
      this.docFontFaceStyle = document.createElement('style')
      this.ownerDocument.head.appendChild(this.docFontFaceStyle)
    }
    this.docFontFaceStyle.textContent = css
  }

  /** 订阅 plugin-kit 注册态：插件热注册/注销后立即重绘素材台、画布与属性台 */
  private attachPluginUI() {
    if (!this.unsubPluginUI) {
      this.unsubPluginUI = subscribeElementUIRegistry(() => this.repaint())
    }
    if (!this.unsubDefinitions) {
      this.unsubDefinitions = subscribeElementDefinitions(() => this.repaint())
    }
  }

  /**
   * 把已注册插件 UI 的 styles 幂等注入 shadow root：按元素 type 去重，
   * 每个 <style data-plugin-ui="type"> 恒常驻，注册态变化时增删/改文本。
   */
  private syncPluginUIStyles() {
    const wanted = new Map<string, string>()
    for (const { type, ui } of getElementUIEntries()) {
      if (ui.styles) wanted.set(type, ui.styles)
    }
    for (const [type, node] of [...this.pluginStyleEls]) {
      if (wanted.has(type)) continue
      node.remove()
      this.pluginStyleEls.delete(type)
    }
    for (const [type, css] of wanted) {
      let node = this.pluginStyleEls.get(type)
      if (!node) {
        node = document.createElement('style')
        node.setAttribute('data-plugin-ui', type)
        this.root.appendChild(node)
        this.pluginStyleEls.set(type, node)
      }
      if (node.textContent !== css) node.textContent = css
    }
  }

  // ─── 宿主 API ───
  /** 返回模板自身 JSON：宿主注入的 fonts 不写回模板 JSON（§5.7 宿主与模板字体解耦） */
  private currentTemplateJson(): TemplateData | MultiPageTemplateData {
    return JSON.parse(this.store.getTemplateJson()) as TemplateData | MultiPageTemplateData
  }

  getTemplateJson(): string { return this.store.getTemplateJson() }
  loadTemplate(input: unknown) { this.applyTemplate(input) }
  /** 检查当前模板的字体声明问题（不阻断编辑与保存，供宿主与 UI 提示） */
  getFontIssues(): FontIssue[] {
    return collectFontIssues(this.currentTemplateJson() as never, { hostFonts: this._fonts })
  }
  save() {
    // 与 Vue 3 轨的 handleSave 同口径：非法拼版先提示并带到「页面属性」，不落盘
    const issues = this.validateTemplate()
    if (issues.length) {
      window.alert(issues[0].message)
      this.state.propTab = 'page'
      this.repaint()
      return
    }
    const json = this.currentTemplateJson()
    if (Array.isArray((json as MultiPageTemplateData).pages)) {
      try { normalizeTemplate(json as never) }
      catch (e) { window.alert(e instanceof Error ? e.message : String(e)); return }
    }
    // 格式校验通过后再询问裁切：确认即放行保存；取消保留当前编辑状态（#PR15 移植）
    const warnings = this.getGeometryWarnings()
    if (warnings.length && !window.confirm(
      (this.ctx.t ?? globalT)('save.geometryWarningConfirm', { warnings: warnings.join('\n') }),
    )) return
    const text = JSON.stringify(json)
    this.store.dirty = false
    this.repaint()
    this.dispatchEvent(new CustomEvent(PRINT_DESIGNER_EVENT.save, { detail: text, bubbles: true, composed: true }))
  }
  /** 拼版配置校验：getTemplateJson 是旁路，宿主导出/另存时需自行调用拦截 */
  validateTemplate() {
    const t = this.store.templateData
    return t.tiling?.enabled === true ? validateTiling(t as never) : []
  }

  /**
   * 出纸裁切提示（旋转外接盒顶越页首、元素超出纸面左右缘），与 Vue 3 轨同名同口径。
   * 预估口径：编辑期无实测高，自适应行高按设计盒估算；保存时由用户确认是否接受裁切。
   */
  getGeometryWarnings(): string[] {
    return collectPrintWarnings(this.store.templateData)
  }

  private applyTemplate(v: unknown) {
    if (!v) return
    const parsed = typeof v === 'string' ? JSON.parse(v) : v
    if (!this.store) { this.setAttribute('template', JSON.stringify(parsed)); return }
    this.store.loadTemplate(parsed)
    // 模板装载后 fonts[] 可能变化：走同一套签名同步，字体未变时不重复重注
    this.syncFontFace()
  }

  // ─── 表达式编辑器 ───
  // Vue 3 轨用 v-model 控制弹窗显隐；这里按 target 对象身份挂载/卸载：
  // 外壳重绘不清空 root 上的遮罩节点，避免打字过程中被 repaint 打断而丢光标。
  private openExpression(target: ExpressionEditorTarget, onApply?: ExpressionEditorOptions['onApply']) {
    this.exprTarget = target
    this.exprApply = onApply
    this.syncExpression()
  }

  private closeExpression() {
    this.exprTarget = null
    this.exprApply = undefined
    this.syncExpression()
  }

  private syncExpression() {
    const stale = Array.from(this.root.querySelectorAll('.pd-dialog-overlay'))
    if (!this.exprTarget) {
      stale.forEach(n => n.remove())
      this.exprMountedFor = null
      return
    }
    if (this.exprMountedFor === this.exprTarget) return
    stale.forEach(n => n.remove())
    const target = this.exprTarget
    render(renderExpressionEditor({
      fields: [...(target.fields ?? this.store.fields)],
      fieldDisplay: this.state.fieldDisplay,
      t: this.ctx.t,
      onClose: () => this.closeExpression(),
      onApply: next => {
        if (this.exprApply) this.exprApply(next)
        else this.applyExpression(target, next)
      },
    }, target), this.root)
    this.exprMountedFor = target
  }

  // ─── 帮助弹窗 ───
  // 接线口径与 Vue 3 轨一致：点工具栏「帮助」即打开，Esc / × / 点遮罩空白处关闭；
  // 与表达式编辑器同一「挂到 shadow root、作为 .designer-container 兄弟节点」的范式，
  // 差别在于本弹窗无输入态，用 mount/unmount 而不是按对象身份复用。
  private openHelp(initialTab?: string) {
    this.helpInitialTab = initialTab
    this.helpVisible = true
    this.syncHelp()
  }

  private closeHelp() {
    if (!this.helpVisible) return
    this.helpVisible = false
    this.syncHelp()
  }

  private syncHelp() {
    // showHelp=false 时 Vue 3 轨由 watch 强制收起（并隐藏入口按钮）；这里同一口径兜住直接改属性的路径
    const want = this.helpVisible && this.getAttribute('show-help') !== 'false'
    if (want && !this.unmountHelp) {
      this.unmountHelp = mountHelpModal(this.root, {
        initialTab: this.helpInitialTab,
        locale: this.lang,
        t: createTranslator(this.lang, this._messages),
        onClose: () => this.closeHelp(),
      })
    } else if (!want && this.unmountHelp) {
      const off = this.unmountHelp
      this.unmountHelp = null
      off()
    }
  }

  /** 回写：targetPath 为 options.<字段>（含 tableRows[r].cells[c] 下标形）/ watermark.content */
  private applyExpression(target: ExpressionEditorTarget, next: { formatter?: string; binding?: string; title?: string }) {
    const value = next.formatter ?? ''
    const path = target.targetPath
    if (path.startsWith('options.')) {
      // 下标形（表格单元格）与 Vue 3 轨的 setBindingValue 同路：直接改节点后记历史
      if (path.includes('[')) {
        const el = this.store.elements.find(e => e.id === target.elementId)
        if (el) writeBindingValue(this.store, el, path, value)
        return
      }
      const patch: Record<string, unknown> = { [path.slice('options.'.length)]: value || undefined }
      if (next.title !== undefined) patch.title = next.title
      // 嵌套选中元素按路径写回；否则顶层 updateElement 按 id 找不到目标
      const nestedPath = this.store.nestedSelection
      const nestedEl = nestedPath ? this.store.resolvePath(nestedPath)?.element : undefined
      if (nestedPath && nestedEl?.id === target.elementId) {
        this.store.updateElementAtPath(nestedPath, patch as never)
      } else {
        this.store.updateElement(target.elementId, patch as never)
      }
      return
    }
    if (path === 'watermark.content') {
      // 与 Vue 3 轨的 WatermarkConfig.onChange 同口径：表达式写 binding，静态文本写 content
      const wm = { ...this.store.templateData.watermark }
      if (isExpressionText(value)) Object.assign(wm, { mode: 'binding', binding: value, content: '' })
      else Object.assign(wm, { mode: 'fixed', content: value, binding: '' })
      this.store.updateTemplateData({ watermark: wm } as never)
    }
  }

  /** 画布双击元素：与 Vue 3 轨的 DBL_EDITABLE_FIELD 白名单一致，锁定元素只选中不弹框 */
  private dblEditElement(id: string) {
    const el = this.store.elements.find(e => e.id === id)
    if (!el) return
    // 双击布局容器或区块：打开通用容器小画布（不保留主画布选中态）
    const elType = String(el.printElementType?.type ?? '')
    if (elType === 'cell' || elType === 'div') {
      if (el.options.locked) return
      this.openContainerScope({ rootId: el.id, steps: [] })
      return
    }
    this.store.selectOne(id)
    // 与 Vue 3 轨 onDblClickElement 同口径：有插件 UI 时回「自定义属性」，否则回「元素属性」
    this.state.propTab = getPluginPropertyTab(el) ? 'custom' : 'element'
    if (el.options.locked) return
    const field = getElementDblEditableField(el.printElementType.type)
    if (!field) return
    this.openExpression({
      elementId: el.id,
      targetPath: `options.${field}`,
      value: String((el.options as unknown as Record<string, unknown>)[field] ?? ''),
    })
  }

  /** 画布双击嵌套子元素：与 dblEditElement 同口径，编辑目标就地取自路径 */
  private dblEditElementAtPath(path: ElementPath) {
    const resolved = this.store.resolvePath(path)
    if (!resolved) return
    const el = resolved.element
    // 双击嵌套布局容器或区块：下钻打开其小画布（不保留主画布选中态）
    const nestedType = String(el.printElementType?.type ?? '')
    if (nestedType === 'cell' || nestedType === 'div') {
      if (el.options.locked) return
      this.openContainerScope(path)
      return
    }
    this.store.setNestedSelection(path)
    this.state.propTab = getPluginPropertyTab(el) ? 'custom' : 'element'
    if (el.options.locked) return
    const field = getElementDblEditableField(el.printElementType?.type ?? '')
    if (!field) return
    this.openExpression({
      elementId: el.id,
      targetPath: `options.${field}`,
      value: String((el.options as unknown as Record<string, unknown>)[field] ?? ''),
    })
  }

  /** 表格单元格双击：定位合并主格后编辑其 formatter（对照 Vue 3 轨 的 onDblClickCell） */
  private dblEditCell(arg: { elementId: string; r: number; c: number }) {
    const el = this.store.elements.find(e => e.id === arg.elementId)
    if (!el) return
    this.store.selectOne(el.id)
    this.state.propTab = 'element'
    if (el.options.locked) return
    const rows = el.options.tableRows ?? []
    const main = findMainCell(rows, arg.r, arg.c)
    const row = rows[main.r]
    const cell = row?.cells[main.c]
    if (!cell) return
    this.openExpression({
      elementId: el.id,
      targetPath: `options.tableRows[${main.r}].cells[${main.c}].formatter`,
      value: cell.formatter ?? '',
    })
  }

  private get ctx(): ShellCtx {
    return {
      store: this.store,
      format: this.format,
      state: this.state,
      repaint: () => this.repaint(),
      fire: (action, arg) => this.fire(action, arg),
      canvasAreaRect: () => {
        const area = this.root.querySelector<HTMLElement>('.canvas-area')
        if (!area) return null
        const rect = area.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0
          ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
          : null
      },
      scopePath: this.cellCanvasPath ?? this.drillPath,
      drillPath: this.drillPath,
      drillZoomMode: this.drillZoomMode,
      showHelp: this.getAttribute('show-help') !== 'false',
      showPreview: this.getAttribute('show-preview') !== 'false',
      showSave: this.getAttribute('show-save') !== 'false',
      isEdit: this.getAttribute('is-edit') === 'true',
      t: createTranslator(this.lang, this._messages),
      lang: this.lang,
      host: {
        uploadImage: this.uploadImage,
        uploadDesignBackground: this.uploadDesignBackground,
        // 候选与 @font-face 同源：未注入宿主字体时用模板声明，避免「模板有字体而下拉为空」
        fonts: this.effectiveFonts(),
        designData: this.designData,
        fields: this.store.fields,
      },
    }
  }

  private canvasUi(): CanvasUI {
    return {
      geom: this.geom,
      marquee: this.marquee,
      contextMenu: this.menu,
      guidePreview: this.guidePreview,
      zoneResizing: this.zoneResizing,
      scrollX: this.scrollPos.x,
      scrollY: this.scrollPos.y,
      hideSelection: this.cellCanvasPath !== null || this.cellPickerPath !== null,
      drillPath: this.drillPath,
      drillZoomMode: this.drillZoomMode,
    }
  }

  private repaint() {
    if (this.raf) return
    this.raf = requestAnimationFrame(() => {
      this.raf = 0
      this.paint()
    })
  }

  private paint() {
    // 所有绘制路径（含拖拽/缩放的直接调用）都在实例语言作用域内，
    // 无 ctx 的共用控件（步进/重置/取色/表格角标等）才不会回落到全局 locale
    withRenderTranslator(createTranslator(this.lang, this._messages), () => this.paintInternal())
  }

  private paintInternal() {
    if (!this.store) return
    // 插件 UI 与注册态同步：整树重建前先释放上一轮插件实例，再幂等注入 styles
    disposeAllElementUI()
    this.syncPluginUIStyles()
    // 与 Vue 3 轨的 selectedElement watch 同口径：选中集变化即切换属性台页签
    const selKey = [...this.store.selectedIds].join(',')
    if (selKey !== this.lastSelKey) {
      this.lastSelKey = selKey
      const selected = this.store.selectedElement
      // 有插件 UI 的元素默认激活「自定义属性」页签（Vue 3 轨 同口径）
      this.state.propTab = !selected ? 'page' : getPluginPropertyTab(selected) ? 'custom' : 'element'
    }
    const shell = this.root.querySelector<HTMLElement>('.designer-container')!
    // Vue 3 轨的 PrintDesigner 根节点：格式刷激活时挂 `.format-painting`，画布区光标变十字（派生 CSS 自带该规则）
    shell.classList.toggle('format-painting', this.format.painterActive)
    // 可见 pane 的 scrollTop 重建前从活节点刷新一遍（捕获监听兜底之外的双保险；
    // 隐藏 pane 读到的是 0，跳过以免覆盖滚动事件记下的真值）
    for (const pane of shell.querySelectorAll<HTMLElement>('[data-pane]')) {
      if (pane.style.display !== 'none') this.paneScroll.set(pane.dataset.pane!, pane.scrollTop)
    }
    // 整树重建会换掉正在编辑的输入框：先记住焦点与选区，渲染完按同标识恢复
    const focus = captureFocus(shell)
    clear(shell)
    const ctx = this.ctx
    const scope = this.store.nestedSelection ?? this.cellCanvasPath
    if (scope) this.expandLayerAncestors(scope)
    render(renderToolbar(ctx, renderFormatBar(ctx as ShellCtx & { format: FormatToolbar })), shell)
    render(renderPageTabs(ctx), shell)
    render(h('div', { class: 'designer-body' }, [
      renderLeftPanel(ctx),
      renderCanvasArea(ctx, this.canvasUi()),
      renderPropertyPanel(ctx),
    ]), shell)
    render(renderStatusBar(ctx), shell)
    if (scope) {
      const key = elementPathKey(scope)
      if (key !== this.lastLayerScrollKey) {
        this.lastLayerScrollKey = key
        const row = shell.querySelector<HTMLElement>('[data-layer-current]')
        if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' })
      }
    } else this.lastLayerScrollKey = null
    if (this.cellPickerPath) {
      const picker = renderCellPickerOverlay(ctx, this.cellPickerPath)
      if (picker) render(picker, shell)
      else this.cellPickerPath = null
    } else if (this.cellCanvasPath) {
      const overlay = renderCellCanvasOverlay(ctx, this.cellCanvasPath)
      if (overlay) render(overlay, shell)
      else this.cellCanvasPath = null
    }
    // 收纳后置遍：整树重建后单元都回到内联态，按 core 的同一判定重新搬运
    applyToolbarOverflow(shell)
    if (!this.toolbarRo && typeof ResizeObserver !== 'undefined') {
      this.toolbarRo = new ResizeObserver(() => applyToolbarOverflow(shell))
      this.toolbarRo.observe(shell)
    }
    // 表格右键菜单每帧出图（不可见时返回 ''，但会登记状态引用供 table.ts 改写）
    const tableMenuNode = renderTableContextMenu(this.store, (a, b) => this.fire(a, b), this.tableMenu)
    if (tableMenuNode) render(tableMenuNode, shell)
    hydrateCodes(this.root, this.store.elements, this.designData)
    // 属性台搜索：门控在分组构建时已生效，这里再重放一次，覆盖重绘与输入两条路径
    applyPropertySearch(this.root, this.state.propSearch)
    this.applyShrinkFit()
    // 整树重建换掉了滚动容器 .canvas-area，滚动位置归零会跳顶、标尺错位；
    // 按最近一次滚动值恢复，随后的 measureRuler 在恢复后的矩形上实测（见 onScroll）
    const area = this.root.querySelector<HTMLElement>('.canvas-area')
    if (area) {
      area.scrollLeft = this.scrollPos.x
      area.scrollTop = this.scrollPos.y
    }
    // 下钻缩放适配必须等新作用域 DOM 落树后再量；这里一次消费，避免每帧重跑
    if (this.pendingDrillZoom) {
      const pending = this.pendingDrillZoom
      this.pendingDrillZoom = null
      this.applyDrillZoom(pending)
    }
    // 属性台/素材台的页签 pane 同为整树重建换新的滚动容器（.pd-tab-pane overflow:auto），
    // 不回写 scrollTop 会跳顶（改字号、开关等任何属性台操作都触发 repaint）；
    // Vue 3 轨的 v-show 节点常驻无此问题。隐藏 pane 本次写不进（无布局被夹为 0），下帧可见时再补
    for (const pane of shell.querySelectorAll<HTMLElement>('[data-pane]')) {
      const top = this.paneScroll.get(pane.dataset.pane!)
      if (top !== undefined) pane.scrollTop = top
    }
    this.syncRulers()
    this.persistChrome()
    this.applyHostParts(shell)
    // 放在滚动恢复之后：focus({ preventScroll }) 不改变已回写的 scrollTop
    restoreFocus(shell, focus)
  }

  /**
   * 每次整树重建后补 `::part` 标记。派生的 designer.css 只认类名，
   * 因此这里只给顶层容器加属性，不改动任何 DOM 结构与 class。
   * 宿主用 `print-designer::part(toolbar) { ... }` 即可有限定制外壳。
   */
  private applyHostParts(shell: HTMLElement) {
    const map: Readonly<Record<string, string>> = {
      '.designer-toolbar': 'toolbar',
      '.format-toolbar': 'format-bar',
      '.left-panel': 'left-panel',
      '.canvas-area': 'canvas-area',
      '.property-panel': 'property-panel',
      '.status-bar': 'status-bar',
      '.page-tabs': 'page-tabs',
    }
    for (const [selector, part] of Object.entries(map)) {
      const node = shell.querySelector<HTMLElement>(selector)
      if (node && PRINT_DESIGNER_PARTS.includes(part as typeof PRINT_DESIGNER_PARTS[number])) {
        node.setAttribute('part', part)
      }
    }
  }

  /**
   * 自动缩小实测遍：与 Vue 3 轨的 useShrinkFit 同一算法（core/browser fitTextNode），
   * 让「设计态看到的字号」等于「出纸字号」。覆盖元素级与表格单元格级两类探针节点。
   */
  private applyShrinkFit() {
    for (const node of Array.from(this.root.querySelectorAll<HTMLElement>('[data-fit="shrink"]'))) fitTextNode(node)
    // 从「自动缩小」切回其他形式时，需把上次缩小的字号复原
    for (const node of Array.from(this.root.querySelectorAll<HTMLElement>('[data-fit-size]'))) {
      if (node.getAttribute('data-fit') === 'shrink') continue
      node.removeAttribute('data-fit-size')
      const base = node.getAttribute('data-fit-base')
      if (base) node.style.fontSize = `${base}pt`
      else node.style.removeProperty('font-size')
    }
  }

  // ─── 标尺 ───
  private measureRuler() {
    const area = this.root.querySelector<HTMLElement>('.canvas-area')
    const paper = this.root.querySelector<HTMLElement>('.hiprint-printPaper')
    if (!area || !paper) return
    const ar = area.getBoundingClientRect()
    const pr = paper.getBoundingClientRect()
    const target = (this.store.scale || 100) / 100
    const measured = pr.width / mmToPx(this.store.paperSize.width)
    this.geom = {
      paperScale: Math.abs(measured - target) < 0.002 ? target : measured,
      // 两矩形都是实时视口坐标（getBoundingClientRect 已含滚动偏移），
      // 差值即为纸张原点相对尺条的偏移；再叠加 scrollPos 会双重计账（与 Vue 3 轨 CanvasArea.vue 同口径）
      originX: pr.left - ar.left - RULER_THICK,
      originY: pr.top - ar.top - RULER_THICK,
      viewW: area.clientWidth - RULER_THICK,
      viewH: area.clientHeight - RULER_THICK,
    }
    this.observeCanvasArea()
  }

  /**
   * 画布区尺寸变化（宿主改宽、面板折叠、窗口缩放、字体到位后重排）后重画标尺。
   * 对应 Vue 3 轨 的 ResizeObserver(measureRuler)：整体重绘会换掉节点，故按当前节点重新挂载。
   */
  private observeCanvasArea() {
    const area = this.root.querySelector<HTMLElement>('.canvas-area')
    if (!area || typeof ResizeObserver === 'undefined' || this.roArea === area) return
    this.roArea = area
    const readRect = () => {
      const current = this.root.querySelector<HTMLElement>('.canvas-area')
      if (!current) return null
      const r = current.getBoundingClientRect()
      return {
        left: Math.round(r.left * 100) / 100,
        top: Math.round(r.top * 100) / 100,
        width: Math.round(r.width * 100) / 100,
        height: Math.round(r.height * 100) / 100,
      }
    }
    if (!this.canvasAreaRect) this.canvasAreaRect = readRect()
    this.ro?.disconnect()
    this.ro = new ResizeObserver(() => {
      const next = readRect()
      const prev = this.canvasAreaRect
      this.canvasAreaRect = next
      const changed = !!next && (!prev
        || prev.left !== next.left || prev.top !== next.top
        || prev.width !== next.width || prev.height !== next.height)
      this.syncRulers()
      // 整树重绘会替换 .canvas-area 并重新 observe，RO 会立即回调一次；
      // 仅在实测矩形真的变化时重绘，避免浮层打开期间每帧重建 DOM 吞掉点击。
      if (changed && (this.cellCanvasPath || this.cellPickerPath)) this.repaint()
    })
    this.ro.observe(area)
  }

  private syncRulers() {
    this.measureRuler()
    const t = this.store.templateData
    const paper = getPaperDimensions(t)
    const scale = this.geom.paperScale
    for (const canvas of Array.from(this.root.querySelectorAll<HTMLCanvasElement>('.pd-ruler'))) {
      const orientation = canvas.dataset.ruler === 'vertical' ? 'vertical' : 'horizontal'
      drawRuler(canvas, {
        orientation,
        geom: this.geom,
        scale,
        paperLengthMM: orientation === 'horizontal' ? paper.width : paper.height,
      })
    }
  }

  /** 拖拽过程中只重写受影响元素的几何，避免全量重渲染打断输入态 */
  private patchElementDom() {
    // 嵌套子元素拖拽/缩放：按路径键定点同步实时坐标（主画布与小画布副本同步）
    const nestedKey = this.drag?.pathKey ?? this.nestedResize?.pathKey
    if (nestedKey) {
      const live = this.store.nestedLiveOptions(nestedKey)
      if (live) {
        const nodes = this.root.querySelectorAll<HTMLElement>(
          `[data-element-path-key="${CSS.escape(nestedKey)}"]`,
        )
        for (const node of Array.from(nodes)) {
          if (typeof live.left === 'number') node.style.left = `${live.left}mm`
          if (typeof live.top === 'number') node.style.top = `${live.top}mm`
          if (typeof live.width === 'number') node.style.width = `${live.width}mm`
          if (typeof live.height === 'number') node.style.height = `${live.height}mm`
        }
      }
    }
    for (const el of this.store.elements) {
      const node = this.root.querySelector<HTMLElement>(`[data-el-id="${CSS.escape(el.id)}"]`)
      if (!node) continue
      node.style.left = `${el.options.left}mm`
      node.style.top = `${el.options.top}mm`
      node.style.width = `${el.options.width}mm`
      node.style.height = `${el.options.height}mm`
      // 单选或多选表格缩放时定点同步列宽/行高/列宽手柄，实现实时等比跟手且松手零跳变
      if (this.resize?.tableSnapshots.has(el.id)) {
        const widths = el.options.tableColWidths ?? []
        widths.forEach((w, i) => {
          const col = node.querySelector<HTMLElement>(`colgroup col:nth-child(${i + 1})`)
          if (col) col.style.width = `${w}mm`
        })
        node.querySelectorAll<HTMLElement>('.col-resize-handle').forEach((handle, k) => {
          handle.style.left = `${widths.slice(0, k + 1).reduce((s, w) => s + w, 0)}mm`
        })
        const rows = el.options.tableRows ?? []
        const trs = node.querySelectorAll<HTMLElement>('table tr')
        rows.forEach((r, i) => {
          const tr = trs[i]
          if (tr) tr.style.height = `${r.height}mm`
        })
      }
    }
    const label = this.root.querySelector<HTMLElement>('.position-label')
    const sel = this.store.selectedElement
    // Vue 3 轨拖拽期间只用 transform 做视觉跟随、不写响应式坐标，角标因此保持起始值；
    // 本包直接改 style.left/top，故拖拽中显式不更新角标，保持与 Vue 3 轨同一显示口径。
    if (label && sel && !this.drag) {
      label.textContent = positionLabel(sel.options)
    }
    for (const boxNode of Array.from(this.root.querySelectorAll<HTMLElement>('.multi-select-box'))) {
      const zone = boxNode.dataset.multiSelectZone
      const selectedInZone = this.store.elements.filter(
        e => this.store.selectedIds.has(e.id) && !e.options.locked && (e.zone || 'content') === zone,
      )
      const unionBox = selectedInZone.length >= 2 ? computeUnionRect(selectedInZone.map(e => e.options)) : null
      if (!unionBox) {
        boxNode.remove()
        continue
      }
      boxNode.style.left = `${unionBox.left}mm`
      boxNode.style.top = `${unionBox.top}mm`
      boxNode.style.width = `${unionBox.width}mm`
      boxNode.style.height = `${unionBox.height}mm`
      const mLabel = boxNode.querySelector<HTMLElement>('.multi-position-label')
      if (mLabel) mLabel.textContent = positionLabel(unionBox)
    }
  }

  // ─── 动作分发 ───
  private fire(action: string, arg?: unknown) {
    const s = this.store
    switch (action) {
      case 'undo': s.undo(); break
      case 'redo': s.redo(); break
      case 'align': s.alignSelected(arg as never); break
      case 'move-layer': s.moveLayer(arg as 'top' | 'bottom' | 'up' | 'down'); break
      case 'group': s.groupSelected(); break
      case 'ungroup': s.ungroupSelected(); break
      case 'copy': s.copy(); break
      case 'cut': s.cutSelected(); break
      case 'paste': s.paste(); break
      case 'paste-at': s.paste(); break
      case 'delete': s.deleteSelected(); break
      case 'delete-page': s.deletePage(s.activePageIndex); break
      case 'add-page': s.addPage(); break
      case 'duplicate-page': s.duplicatePage(s.activePageIndex); break
      case 'move-page': s.movePage(s.activePageIndex, s.activePageIndex + (arg as number)); break
      case 'select-all': s.selectAll(); break
      case 'clear-selection': s.clearSelection(); break
      case 'toggle-ruler': s.showRuler = !s.showRuler; this.repaint(); break
      case 'toggle-grid': s.showGrid = !s.showGrid; this.repaint(); break
      case 'toggle-snap': s.snapToGrid = !s.snapToGrid; this.repaint(); break
      case 'toggle-table-ghost-border': s.showTableGhostBorder = !s.showTableGhostBorder; this.repaint(); break
      case 'fit-window': this.fitToWindow(); break
      case 'zoom': this.zoomByStep((arg as number) > 0 ? 1 : -1); break
      case 'preview':
        // Vue 3 轨的 @preview 无载荷（宿主自行取 getTemplateJson）；本包额外带一份 JSON 字符串供宿主直接用
        this.dispatchEvent(new CustomEvent(PRINT_DESIGNER_EVENT.preview, {
          detail: this.getTemplateJson(), bubbles: true, composed: true,
        })); break
      case 'save': this.save(); break
      case 'help':
        // Vue 3 轨：@help="helpVisible = true"。本包额外保留向外派发（宿主可监听），顺序是先派再开
        this.dispatchEvent(new CustomEvent(PRINT_DESIGNER_EVENT.help, { bubbles: true, composed: true }))
        this.openHelp(arg as string | undefined)
        break
      case 'guide-remove': s.removeGuide(arg as string); break
      case 'resize-start': this.beginResize(arg as { event: MouseEvent; id: string; point: string }); break
      case 'nested-resize-start': this.beginNestedResize(arg as { event: MouseEvent; id: string; point: string; path: ElementPath; pathKey?: string }); break
      case 'multi-resize-start': this.beginMultiResize(arg as { event: MouseEvent; zone: 'header' | 'content' | 'footer'; point: string }); break
      case 'element-mousedown': {
        const a = arg as { event: MouseEvent; id: string; pathKey?: string }
        // 嵌套子元素命中：路径键在子节点 mousedown 里派发，先于根祖先的元素拖拽
        const path = a.pathKey ? parseElementPathKey(a.pathKey) : undefined
        if (path && path.steps.length > 0) {
          a.event.stopPropagation()
          // 就地层级模型：未进入容器时点击只选顶层；已进入时只选当前层，深层命中钳到当前层
          const clamped = this.clampToDrillLevel(path)
          if (!clamped) {
            this.store.selectOne(path.rootId)
            break
          }
          this.store.setNestedSelection(clamped)
          const clampedKey = elementPathKey(clamped)
          if (a.event.button === 0 && this.isDoubleTap(`path:${clampedKey}`, a.event)) {
            const el = this.store.resolvePath(clamped)?.element
            const type = String(el?.printElementType?.type ?? '')
            if (el && (type === 'div' || type === 'cell')) this.openContainerScope(clamped)
            else this.dblEditElementAtPath(clamped)
            break
          }
          // 流式父容器：坐标不跟手，改为顺序拖拽（松手按落点重排 children）
          const flowParent = this.flowParentOf(clamped)
          if (flowParent) {
            this.flowDrag = {
              path: clamped,
              containerPath: flowParent,
              startX: a.event.clientX,
              startY: a.event.clientY,
              index: -1,
              moved: false,
            }
            break
          }
          // 小画布内拖动：流式布局容器（div / cell(flow)）禁止自由坐标拖拽；绝对定位按缩放换算 mm 位移
          const surface = (a.event.target as HTMLElement | null)?.closest?.('[data-cell-canvas-surface]') as HTMLElement | null
          if (surface?.dataset.containerLayoutMode === 'flow') return
          const miniScale = surface?.dataset.cellCanvasScale ? Number(surface.dataset.cellCanvasScale) : NaN
          const pxPerMm = Number.isFinite(miniScale) && miniScale > 0 ? miniScale * mmToPx(1) : undefined
          // 嵌套子元素同样支持拖动（容器本地坐标，按 path 写回）；拖的是当前层目标而不是被点中的深层节点
          this.beginDrag({ event: a.event, id: clamped.steps.length ? (this.store.resolvePath(clamped)?.element.id ?? a.id) : a.id, path: clamped, pathKey: clampedKey, pxPerMm })
          break
        }
        if (a.event.button === 0 && this.isDoubleTap(`el:${a.id}`, a.event)) {
          const target = this.store.elements.find(e => e.id === a.id)
          const targetType = String(target?.printElementType?.type ?? '')
          this.fire('element-dblclick', { event: a.event, id: a.id })
          // 双击容器进入其内部，不再进入拖拽（避免拖拽选中把刚设好的作用域重新选上）
          if (targetType === 'cell' || targetType === 'div') break
        }
        this.beginDrag(a); break
      }
      case 'table-cell-mousedown': {
        const a = arg as { elementId: string; r: number; c: number; cellId?: string; event: MouseEvent }
        if (this.isDoubleTap(`cell:${a.elementId}:${a.r}:${a.c}`, a.event)) {
          // 未选中表格时第一击走的是元素 mousedown：消费掉元素键，避免同一次双击重复派发 dblclick-element
          this.taps.delete(`el:${a.elementId}`)
          this.fire('table-cell-dblclick', { elementId: a.elementId, r: a.r, c: a.c, cellId: a.cellId })
        }
        break
      }
      case 'zone-resize': this.beginZoneResize(arg as { event: MouseEvent; zone: 'header' | 'footer' }); break
      case 'guide-mousedown': this.beginGuideDrag(arg as { event: MouseEvent; id: string }); break
      case 'ruler-mousedown': this.beginRulerGuide(arg as { event: MouseEvent; orientation: string }); break
      case 'canvas-mousedown': this.onCanvasMouseDown(arg as MouseEvent); break
      case 'canvas-mousemove': this.onCanvasMouseMove(arg as MouseEvent); break
      case 'canvas-mouseleave': this.clearCoord(); break
      case 'canvas-contextmenu': this.onContextMenu(arg as MouseEvent); break
      case 'contextmenu': this.onElementContextMenu(arg as { event: MouseEvent; id: string }); break
      case 'element-dblclick': {
        // 由 isDoubleTap 在 mousedown 阶段派发（见上方注释），原生 dblclick 在重绘后不会触发，这里不再监听
        const { id } = arg as { id: string }
        this.dblEditElement(id)
        this.dispatchEvent(new CustomEvent(PRINT_DESIGNER_EVENT.dblclickElement, {
          detail: id, bubbles: true, composed: true,
        })); break
      }
      case 'table-cell-dblclick': {
        const a = arg as { elementId: string; r: number; c: number; cellId?: string }
        this.dblEditCell(a)
        // 与 dblclick-element 对称的宿主事件：detail 为对象，画布单元格与属性台单元格两条入口同形
        this.dispatchEvent(new CustomEvent(PRINT_DESIGNER_EVENT.dblclickCell, {
          detail: { elementId: a.elementId, r: a.r, c: a.c, cellId: a.cellId },
          bubbles: true, composed: true,
        })); break
      }
      case 'open-expression': this.openExpression(arg as ExpressionEditorTarget); break
      case 'open-plugin-expression': {
        const request = arg as { target: ExpressionEditorTarget; onApply: ExpressionEditorOptions['onApply'] }
        this.openExpression(request.target, request.onApply)
        break
      }
      case 'drop': this.onDrop(arg as DragEvent); break
      case 'layer-mousedown': {
        const a = arg as { event: MouseEvent; id: string }
        const ev = a.event
        if (ev.button !== 0) break
        const layer = s.elements.find(e => e.id === a.id)
        s.selectElement(a.id, ev.ctrlKey || ev.metaKey)
        if (!layer || layer.options.locked) break
        if (!this.isDoubleTap(`layer:${a.id}`, ev)) break
        const type = String(layer.printElementType?.type ?? '')
        if (type === 'table') {
          this.openCellPicker({ rootId: a.id, steps: [] })
        } else if (type === 'div' || type === 'cell') {
          this.openContainerScope({ rootId: a.id, steps: [] })
        }
        break
      }
      case 'cell-canvas-open': this.openCellCanvas(arg as ElementPath); break
      case 'drill-open': this.openDrillPath(arg as ElementPath | null); break
      case 'drill-close': this.closeDrill(); break
      case 'drill-zoom-mode':
        this.drillZoomMode = normalizeDrillZoomMode(arg)
        writeDrillZoomMode(this.drillZoomMode)
        this.repaint()
        break
      case 'cell-canvas-up': if (!this.goUpScope()) this.closeCellCanvas(); break
      case 'cell-canvas-close': this.closeCellCanvas(); break
      case 'cell-canvas-drop': this.onCellCanvasDrop(arg as { event: DragEvent; path: ElementPath }); break
      case 'cell-picker-open': this.openCellPicker(arg as ElementPath); break
      case 'wheel': this.onWheel(arg as WheelEvent); break
      case 'scroll': this.onScroll(); break
      default: break
    }
  }

  // ─── 画布交互 ───
  private onDrop(ev: DragEvent) {
    ev.preventDefault()
    const dt = ev.dataTransfer
    const type = dt?.getData('elementType') as ElementType | ''
    const fieldKey = dt?.getData('fieldKey')
    const pos = this.pointToPaperMm(ev)
    if (!pos) return
    // 尺寸一律走 core 的分类型默认值（Vue 3 轨 的 addElement 也只传落点），落点归区由 store 负责
    const point = { x: pos.left, y: pos.top }
    // 落点命中最内层带路径的元素：容器/单元格/容器内子元素都可作为嵌套落点；
    // 规则拒绝或不可嵌套时返回 null，回落到页面顶层添加。
    // dragover 已算出流式容器的插入位置时，以它为准（高亮容器 + 插入线所见即所得）。
    const dropInfo = ev as DragEvent & { dropIndex?: number; dropPathKey?: string }
    const targetNode = dropInfo.dropPathKey
      ? [...this.root.querySelectorAll<HTMLElement>('[data-element-path-key]')]
          .find(node => node.dataset.elementPathKey === dropInfo.dropPathKey) ?? null
      : (ev.target as HTMLElement | null)?.closest?.('[data-element-path-key]') as HTMLElement | null
    const pathKey = targetNode?.dataset.elementPathKey
    const nestedPath = pathKey ? parseElementPathKey(pathKey) : undefined
    const insertIndex = dropInfo.dropPathKey !== undefined && Number.isFinite(dropInfo.dropIndex)
      ? Math.max(0, Math.floor(dropInfo.dropIndex!))
      : undefined
    // 容器本地落点（mm）：用命中元素的 DOM 边框换算，供嵌套子元素按落点摆放（设计器交互层量测）
    let localDropPoint: { x: number; y: number } | undefined
    if (nestedPath) {
      const hitEl = targetNode
      const rect = hitEl?.getBoundingClientRect()
      if (rect) {
        const scale = (this.store.scale || 100) / 100
        const pxPerMm = (scale || 1) * mmToPx(1)
        localDropPoint = {
          x: (ev.clientX - rect.left) / pxPerMm,
          y: (ev.clientY - rect.top) / pxPerMm,
        }
      }
    }
    if (nestedPath) {
      if (type) {
        if (this.store.addNestedElement(nestedPath, { type, dropPoint: point, localDropPoint, insertIndex })) return
      } else if (fieldKey) {
        const field = this.store.fields.find(f => f.fieldKey === fieldKey)
        const asLabel = ev.ctrlKey || ev.metaKey || (ev as DragEvent & { labelIntent?: boolean }).labelIntent === true
        if (field && this.store.addNestedElement(nestedPath, { field, asLabel, dropPoint: point, localDropPoint, insertIndex })) return
      }
    }
    if (type) {
      this.store.addElement(type, {}, point)
    } else if (fieldKey) {
      const field = this.store.fields.find(f => f.fieldKey === fieldKey)
      // 拖动中按过/按住 Ctrl/Cmd：生成内容为字段中文名的静态文本元素（对齐 Vue 3 轨的 asLabel）
      // 拖拽中锁存过修饰键的（labelIntent）优先：macOS 先松 ⌘ 再松鼠标时 drop 上修饰键已丢
      if (field) this.store.addFieldElement(field, {}, point, ev.ctrlKey || ev.metaKey || (ev as DragEvent & { labelIntent?: boolean }).labelIntent === true)
    }
  }

  // ─── 就地层级下钻 ───
  /**
   * 把路径钳到当前下钻层：未进入容器返回 null（只选顶层），
   * 已进入则最多到「作用域的直接子级」，重复双击逐层深入。
   */
  private clampToDrillLevel(path: ElementPath): ElementPath | null {
    // 浮层（cellCanvasPath）是独立作用域：浮层内命中同样按“只交互当前层直接子元素”钳制
    const scope = this.cellCanvasPath ?? this.drillPath
    if (!scope) return null
    if (!isElementPathPrefix(scope, path)) return null
    if (path.steps.length <= scope.steps.length) return scope
    return { rootId: path.rootId, steps: path.steps.slice(0, scope.steps.length + 1) }
  }

  /** 容器双击分流：含表格单元格的路径仍走隔离浮层，其余就地进入。 */
  private openContainerScope(path: ElementPath): void {
    if (path.steps.some(step => step.relation === 'cell')) {
      this.openCellCanvas(path)
      return
    }
    this.openDrillPath(path)
  }

  /** 父容器是否流式：div 恒流式排布，cell 仅 childLayout='flow'。 */
  private flowParentOf(path: ElementPath): ElementPath | null {
    const parent: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
    const last = parent.steps[parent.steps.length - 1]
    if (last?.relation === 'cell') return null
    const el = this.store.resolvePath(parent)?.element
    const type = String(el?.printElementType?.type ?? '')
    if (type === 'div') return parent
    if (type === 'cell' && el?.options.childLayout === 'flow') return parent
    return null
  }

  /** 路径是否指向可直接接收子元素的容器（div / cell / 表格单元格） */
  private isContainerPath(path: ElementPath): boolean {
    const last = path.steps[path.steps.length - 1]
    if (last?.relation === 'cell') return true
    const type = String(this.store.resolvePath(path)?.element?.printElementType?.type ?? '')
    return type === 'div' || type === 'cell'
  }

  /** 指针是否已离开容器可视框（拖出到画布空白 = 移出到页面顶层）。 */
  private pointerOutsideContainer(path: ElementPath, ev: MouseEvent): boolean {
    const node = this.pathNode(path)
    if (!node) return false
    const rect = node.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return false
    return ev.clientX < rect.left || ev.clientX > rect.right || ev.clientY < rect.top || ev.clientY > rect.bottom
  }

  /** 屏幕坐标命中的最深容器路径（松手时判断是否跨容器）。 */
  private containerPathAtClientPoint(x: number, y: number): ElementPath | null {
    let best: { path: ElementPath; depth: number } | null = null
    for (const node of this.root.querySelectorAll<HTMLElement>('[data-element-path-key]')) {
      const key = node.dataset.elementPathKey
      const path = key ? parseElementPathKey(key) : undefined
      if (!path || !this.isContainerPath(path)) continue
      const rect = node.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) continue
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue
      if (!best || path.steps.length > best.depth) best = { path, depth: path.steps.length }
    }
    return best?.path ?? null
  }

  private pathNode(path: ElementPath): HTMLElement | null {
    const key = elementPathKey(path)
    return [...this.root.querySelectorAll<HTMLElement>('[data-element-path-key]')]
      .find(node => node.dataset.elementPathKey === key) ?? null
  }

  /** 流式容器内的落点下标：按指针在主轴上的位置统计前面的子项数。 */
  private flowIndexAt(ev: MouseEvent, path: ElementPath): number {
    const node = this.pathNode(path)
    const el = this.store.resolvePath(path)?.element
    if (!node) return -1
    const vertical = el?.options.direction === 'column'
    const pointer = vertical ? ev.clientY : ev.clientX
    let index = 0
    for (const child of node.querySelectorAll<HTMLElement>(':scope > [data-element-path-key]')) {
      const rect = child.getBoundingClientRect()
      const center = vertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2
      if (pointer > center) index++
    }
    return index
  }

  /** 顺序拖拽的插入线：与 HTML5 落点指示同一视觉语言。 */
  private paintFlowIndicator(fd: FlowDragState): void {
    const node = this.pathNode(fd.containerPath)
    if (!node) return
    node.querySelectorAll(':scope > .drop-insert-line').forEach(line => line.remove())
    node.classList.add('drop-target')
    const el = this.store.resolvePath(fd.containerPath)?.element
    const vertical = el?.options.direction === 'column'
    const children = [...node.querySelectorAll<HTMLElement>(':scope > [data-element-path-key]')]
    const nodeRect = node.getBoundingClientRect()
    const ref = children[fd.index] ?? children[children.length - 1]
    const line = document.createElement('div')
    line.className = `drop-insert-line${vertical ? ' is-vertical' : ''}`
    if (vertical) {
      const y = ref
        ? (fd.index < children.length ? ref.getBoundingClientRect().top : ref.getBoundingClientRect().bottom) - nodeRect.top
        : 0
      line.style.top = `${y}px`
      line.style.left = '0'
      line.style.right = '0'
      line.style.height = '2px'
    } else {
      const x = ref
        ? (fd.index < children.length ? ref.getBoundingClientRect().left : ref.getBoundingClientRect().right) - nodeRect.left
        : 0
      line.style.left = `${x}px`
      line.style.top = '0'
      line.style.bottom = '0'
      line.style.width = '2px'
    }
    node.appendChild(line)
  }

  private clearFlowIndicator(path: ElementPath): void {
    const node = this.pathNode(path)
    if (!node) return
    node.classList.remove('drop-target')
    node.querySelectorAll(':scope > .drop-insert-line').forEach(line => line.remove())
  }

  private openDrillPath(path: ElementPath | null): void {
    if (!path) { this.closeDrill(); return }
    if (path.steps.some(step => step.relation === 'cell')) { this.openCellCanvas(path); return }
    const same = this.drillPath !== null && elementPathKey(this.drillPath) === elementPathKey(path)
    // 已在同一层：不重复压栈（否则上行会弹出别的层级的快照）
    if (same) return
    this.drillZoomStack.push({ applied: false, scale: this.store.scale, scroll: { ...this.scrollPos } })
    this.drillPath = path
    this.store.setNestedSelection(path)
    this.pendingDrillZoom = path
    this.repaint()
  }

  private closeDrill(): void {
    if (!this.drillPath) return
    const rootId = this.drillPath.rootId
    let restore: { scale: number; scroll: { x: number; y: number } } | null = null
    while (this.drillZoomStack.length) {
      const snap = this.drillZoomStack.pop()!
      if (snap.applied) restore = { scale: snap.scale, scroll: snap.scroll }
    }
    this.drillPath = null
    this.pendingDrillZoom = null
    if (restore) {
      this.store.setScale(restore.scale)
      this.scrollPos = { ...restore.scroll }
    }
    this.store.selectOne(rootId)
    this.repaint()
  }

  /** 上行一层：先收回选中到作用域，再弹出作用域并恢复缩放快照。 */
  private goUpDrill(): boolean {
    const path = this.drillPath
    if (!path) return false
    const nested = this.store.nestedSelection
    if (nested && elementPathKey(nested) !== elementPathKey(path)) {
      this.store.setNestedSelection(path)
      this.repaint()
      return true
    }
    const snap = this.drillZoomStack.pop()
    if (snap?.applied) {
      this.store.setScale(snap.scale)
      this.scrollPos = { ...snap.scroll }
    }
    const parent: ElementPath | null = path.steps.length
      ? { rootId: path.rootId, steps: path.steps.slice(0, -1) }
      : null
    this.drillPath = parent
    this.pendingDrillZoom = null
    if (parent) this.store.setNestedSelection(parent)
    else this.store.selectOne(path.rootId)
    this.repaint()
    return true
  }

  /**
   * 下钻缩放适配：按作用域元素在当前缩放下的实测框计算目标缩放并居中。
   * 只在 paint 之后调用，量到的是新作用域的真实 DOM。
   */
  private applyDrillZoom(path: ElementPath): void {
    if (this.drillZoomMode === 'off') return
    const area = this.root.querySelector<HTMLElement>('.canvas-area')
    if (!area) return
    const node = [...this.root.querySelectorAll<HTMLElement>('[data-element-path-key]')]
      .find(item => item.dataset.elementPathKey === elementPathKey(path))
    if (!node) return
    const areaRect = area.getBoundingClientRect()
    const nodeRect = node.getBoundingClientRect()
    if (areaRect.width <= 0 || areaRect.height <= 0) return
    if (this.drillZoomMode === 'visible') {
      const visible = nodeRect.left >= areaRect.left && nodeRect.top >= areaRect.top
        && nodeRect.right <= areaRect.right && nodeRect.bottom <= areaRect.bottom
      if (visible) return
    }
    const cs = getComputedStyle(area)
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
    const availW = Math.max(1, area.clientWidth - padX)
    const availH = Math.max(1, area.clientHeight - padY)
    const current = Math.round(this.store.scale)
    const fit = Math.min(availW / Math.max(1, nodeRect.width), availH / Math.max(1, nodeRect.height))
    const target = Math.max(MIN_SCALE_PERCENT, Math.min(400, Math.round(current * fit * 0.9)))
    const oldScroll = { x: area.scrollLeft, y: area.scrollTop }
    const centerX = nodeRect.left - areaRect.left + oldScroll.x
    const centerY = nodeRect.top - areaRect.top + oldScroll.y
    if (target !== current) this.applyZoom(target, area.clientWidth / 2, area.clientHeight / 2, MIN_SCALE_PERCENT)
    const ratio = target / current
    area.scrollLeft = centerX * ratio - area.clientWidth / 2
    area.scrollTop = centerY * ratio - area.clientHeight / 2
    this.scrollPos = { x: area.scrollLeft, y: area.scrollTop }
    const top = this.drillZoomStack[this.drillZoomStack.length - 1]
    if (top) top.applied = true
  }

  // ─── 区块小画布 ───
  private openCellCanvas(path: ElementPath) {
    this.captureCloseSnapshot()
    // 打开小画布后主画布不保留选中态：选中项只在浮层内体现
    this.store.resetSelection()
    this.cellPickerPath = null
    this.cellCanvasPath = path
    this.repaint()
  }

  /** 把作用域路径的每一级前缀都展开到图层面板（缺省展开集为全部折叠） */
  private expandLayerAncestors(path: ElementPath): void {
    const expanded = this.state.expandedLayerPaths ?? (this.state.expandedLayerPaths = new Set())
    for (let i = 0; i <= path.steps.length; i++) {
      expanded.add(elementPathKey({ rootId: path.rootId, steps: path.steps.slice(0, i) }))
    }
  }

  /** 浮层作用域上行一层：先把选中收回到作用域自身，再逐级弹出末步；根层返回 false 交给关闭逻辑 */
  private goUpScope(): boolean {
    // 浮层优先于就地下钻：浮层打开时 Esc/Backspace 语义只作用于浮层
    if (!this.cellCanvasPath) return this.goUpDrill()
    const path = this.cellCanvasPath
    if (!path) return false
    const nested = this.store.nestedSelection
    if (nested && elementPathKey(nested) !== elementPathKey(path)) {
      this.store.setNestedSelection(path)
      this.repaint()
      return true
    }
    if (path.steps.length === 0) return false
    const last = path.steps[path.steps.length - 1]
    const next: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
    // 从表格单元格上行回到单元格选择面板（与面包屑同语义）
    if (last?.relation === 'cell') {
      this.openCellPicker(next)
      return true
    }
    this.cellCanvasPath = next
    this.store.setNestedSelection(next)
    this.repaint()
    return true
  }

  /** 浮层内下钻：作用域换成容器路径，选中同步到该容器（不重置关闭快照） */
  private enterScope(path: ElementPath): void {
    this.cellCanvasPath = path
    this.store.setNestedSelection(path)
    this.repaint()
  }

  /** Tab 同层轮换：以 core 的路径地址工具找兄弟列表，首尾回绕 */
  private cycleNestedSibling(direction: 1 | -1): void {
    const path = this.store.nestedSelection
    if (!path) return
    const address = resolveElementPathAddress({ elements: this.store.elements }, path)
    if (!address || address.siblings.length === 0) return
    const next = address.siblings[(address.index + direction + address.siblings.length) % address.siblings.length]!
    this.store.setNestedSelection({
      rootId: path.rootId,
      steps: [...path.steps.slice(0, -1), { relation: 'children', id: next.id }],
    })
    this.repaint()
  }

  /** 无嵌套选中时 Tab 只在浮层内循环：焦点保持在浮层可聚焦控件之间 */
  private trapOverlayTab(direction: 1 | -1): void {
    const overlay = this.root.querySelector<HTMLElement>('.cell-canvas-overlay')
    if (!overlay) return
    const focusables = [...overlay.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    if (focusables.length === 0) return
    const inside = this.root.activeElement
    const index = focusables.indexOf(inside as HTMLElement)
    const next = index < 0 ? 0 : (index + direction + focusables.length) % focusables.length
    focusables[next]!.focus()
  }

  private openCellPicker(path: ElementPath) {
    this.captureCloseSnapshot()
    this.store.resetSelection()
    this.cellCanvasPath = null
    this.cellPickerPath = path
    this.repaint()
  }

  /** 记录进入浮层会话前的选中；会话内再次打开（如上行到选择面板）不覆盖 */
  private captureCloseSnapshot(): void {
    if (this.cellCloseSnapshot) return
    this.cellCloseSnapshot = {
      selectedIds: [...this.store.selectedIds],
      nested: this.store.nestedSelection,
    }
  }

  /** 关闭浮层时恢复快照：嵌套选中优先，否则恢复顶层多选 */
  private restoreCloseSnapshot(snap: { selectedIds: string[]; nested: ElementPath | null }): void {
    if (snap.nested) {
      this.store.setNestedSelection(snap.nested)
      return
    }
    this.store.setNestedSelection(null)
    if (snap.selectedIds.length > 0) this.store.select(new Set(snap.selectedIds))
  }

  private closeCellCanvas() {
    if (!this.cellCanvasPath && !this.cellPickerPath) return
    const snap = this.cellCloseSnapshot
    this.cellCloseSnapshot = null
    this.cellCanvasPath = null
    this.cellPickerPath = null
    if (snap) this.restoreCloseSnapshot(snap)
    this.repaint()
  }

  /** 小画布上的元素/字段落点：仅在画布内加入区块子元素，越界拒绝 */
  private onCellCanvasDrop(arg: { event: DragEvent; path: ElementPath }) {
    const ev = arg.event
    const dt = ev.dataTransfer
    const type = dt?.getData('elementType') as ElementType | ''
    const fieldKey = dt?.getData('fieldKey')
    const surface = (ev.target as HTMLElement | null)?.closest?.('[data-cell-canvas-surface]') as HTMLElement | null
    const rect = surface?.getBoundingClientRect()
    if (!rect) return
    if (
      ev.clientX < rect.left || ev.clientX > rect.right
      || ev.clientY < rect.top || ev.clientY > rect.bottom
    ) return
    const scale = Number(surface?.dataset.cellCanvasScale ?? '1')
    const pxPerMm = (Number.isFinite(scale) && scale > 0 ? scale : 1) * mmToPx(1)
    const localDropPoint = {
      x: (ev.clientX - rect.left) / pxPerMm,
      y: (ev.clientY - rect.top) / pxPerMm,
    }
    if (type) {
      this.store.addNestedElement(arg.path, { type, localDropPoint })
    } else if (fieldKey) {
      const field = this.store.fields.find(f => f.fieldKey === fieldKey)
      if (!field) return
      const asLabel = ev.ctrlKey || ev.metaKey || (ev as DragEvent & { labelIntent?: boolean }).labelIntent === true
      this.store.addNestedElement(arg.path, { field, asLabel, localDropPoint })
    }
  }

  /** 纸面 mm 落点（对应 Vue 3 轨 的 toPaperPoint）：不取整，越出纸张左上角即视为无效 */
  private pointToPaperMm(ev: MouseEvent): { left: number; top: number } | null {
    const area = this.root.querySelector<HTMLElement>('.hiprint-printPaper')
    if (!area) return null
    const rect = area.getBoundingClientRect()
    const scale = (this.store.scale || 100) / 100
    const left = pxToMm((ev.clientX - rect.left) / scale)
    const top = pxToMm((ev.clientY - rect.top) / scale)
    if (left < 0 || top < 0) return null
    return { left, top }
  }

  /** 鼠标是否落在 .canvas-area 的滚动条上。滚动条点击的 target 即容器本身。 */
  private isOnScrollbar(ev: MouseEvent, area: HTMLElement): boolean {
    const rect = area.getBoundingClientRect()
    const dx = ev.clientX - rect.left
    const dy = ev.clientY - rect.top
    // 经典滚动条占布局空间，命中区在 client box 之外；覆盖式滚动条（macOS）不占空间，
    // 贴近右/下边缘的窄带兜底（两者都可与 clientWidth/clientHeight 比较）。
    const hbar = area.offsetHeight - area.clientHeight
    const vbar = area.offsetWidth - area.clientWidth
    const bottom = area.clientTop + area.clientHeight
    const right = area.clientLeft + area.clientWidth
    return (hbar > 0 ? dy >= bottom : dy >= bottom - 12)
      || (vbar > 0 ? dx >= right : dx >= right - 12)
  }

  private onCanvasMouseDown(ev: MouseEvent) {
    const target = ev.target as HTMLElement
    const area = this.root.querySelector<HTMLElement>('.canvas-area')
    // 拖动滚动条走原生会话：此处若清空选中触发重绘、或启动框选，都会换掉滚动容器打断拖动。
    if (area && target === area && this.isOnScrollbar(ev, area)) return
    // 与 Vue 3 轨的 isCanvasBackground 同口径的**白名单**（早期用「不在元素/下拉/菜单上」的黑名单，
    // 于是点标尺、参考线、设计背景也会清空选中并起框选，Vue 3 轨不会）
    const isBg = target === area
      || ['canvas-scroll', 'hiprint-printPaper', 'hiprint-printPaper-content', 'zone-layer', 'grid-bg', 'watermark-layer']
        .some(c => target.classList.contains(c))
    if (!isBg) return
    this.menu.visible = false
    if (this.state.openDd) { this.state.openDd = null; this.repaint() }
    if (this.state.openMore) { this.state.openMore = false; this.repaint() }
    if (ev.button === 0) {
      this.store.clearSelection()
      this.startMarquee(ev)
    }
  }

  private onCanvasMouseMove(ev: MouseEvent) {
    const pos = this.pointToPaperMm(ev)
    const coord = this.root.querySelector<HTMLElement>('[data-coord]')
    if (!coord) return
    if (!pos) { coord.style.display = 'none'; return }
    coord.style.display = ''
    // Vue 3 轨用 &nbsp; 分隔 x/y，普通空格会被 HTML 折叠
    coord.textContent = `x:${(pos.left - this.store.templateData.margins.left).toFixed(1)}\u00A0y:${(pos.top - this.store.templateData.margins.top).toFixed(1)}mm`
  }

  private clearCoord() {
    const coord = this.root.querySelector<HTMLElement>('[data-coord]')
    if (coord) coord.textContent = ''
  }

  private onContextMenu(ev: MouseEvent) {
    this.openMenu(ev, null)
  }

  private onElementContextMenu(arg: { event: MouseEvent; id: string }) {
    // 仅当右键目标不在选区里才改选它：已在多选中的元素（如 macOS 上 Ctrl+点击会连带触发 contextmenu）
    // 不能被塌缩成单选，否则增选结果会被右键菜单流程吃掉
    if (!this.store.selectedIds.has(arg.id)) this.store.selectOne(arg.id)
    this.openMenu(arg.event, arg.id)
  }

  private openMenu(ev: MouseEvent, targetId: string | null) {
    this.menu.x = ev.clientX
    this.menu.y = ev.clientY
    this.menu.targetId = targetId
    this.menu.visible = true
    this.menu.flipX = 0
    this.menu.flipY = 0
    this.repaint()
    requestAnimationFrame(() => {
      const node = this.root.querySelector<HTMLElement>('.context-menu')
      if (!node) return
      const r = node.getBoundingClientRect()
      this.menu.flipX = r.right > window.innerWidth ? window.innerWidth - r.right - 8 : 0
      this.menu.flipY = r.bottom > window.innerHeight ? window.innerHeight - r.bottom - 8 : 0
      this.paint()
    })
  }

  private startMarquee(ev: MouseEvent) {
    const start = { x: ev.clientX, y: ev.clientY }
    const onMove = (m: MouseEvent) => {
      this.marquee = {
        visible: true,
        x: Math.min(start.x, m.clientX),
        y: Math.min(start.y, m.clientY),
        w: Math.abs(m.clientX - start.x),
        h: Math.abs(m.clientY - start.y),
      }
      // 拖动滚动条时 mousedown 也会命中 .canvas-area 走到这里。此处若 paint() 整树重建，
      // 滚动容器会在拖动途中被换掉，原生滚动条拖动会话立刻中断（表现为「有滚动条但拖不动」）。
      // 框选浮层只需定点更新，抬起时再统一重绘。
      const area = this.root.querySelector<HTMLElement>('.canvas-area')
      if (!area) return
      let node = area.querySelector<HTMLElement>('.marquee-selection')
      if (!node) {
        node = document.createElement('div')
        node.className = 'marquee-selection'
        area.appendChild(node)
      }
      node.style.left = `${this.marquee.x}px`
      node.style.top = `${this.marquee.y}px`
      node.style.width = `${this.marquee.w}px`
      node.style.height = `${this.marquee.h}px`
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      const box = { ...this.marquee }
      this.marquee = { visible: false, x: 0, y: 0, w: 0, h: 0 }
      if (box.w > 2 && box.h > 2) {
        const hit = this.store.elements.filter(el => {
          const node = this.root.querySelector<HTMLElement>(`[data-el-id="${CSS.escape(el.id)}"]`)
          if (!node) return false
          const r = node.getBoundingClientRect()
          return r.left < box.x + box.w && r.right > box.x && r.top < box.y + box.h && r.bottom > box.y
        })
        this.store.select(new Set(hit.map(e => e.id)))
      } else this.repaint()
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  /**
   * 双击判定：同一目标两次左键 mousedown，间隔 <500ms 且位移 ≤6px 即视为一次双击。
   * 不能用原生 dblclick：paint 是 clear(shell) 全量重建，第一击选中元素后旧节点即被替换，
   * 第二击落在新节点上时 Chrome 不再派发 dblclick（实测 30ms 间隔亦为空）；
   * Vue 3 轨侧 Vue 原地 patch 节点不换，才没有这个问题。
   */
  private taps = new Map<string, { t: number; x: number; y: number }>()

  private isDoubleTap(key: string, ev: MouseEvent): boolean {
    const prev = this.taps.get(key)
    this.taps.set(key, { t: ev.timeStamp, x: ev.clientX, y: ev.clientY })
    if (!prev || ev.timeStamp - prev.t >= 500) return false
    if (Math.abs(ev.clientX - prev.x) > 6 || Math.abs(ev.clientY - prev.y) > 6) return false
    this.taps.delete(key)
    return true
  }

  private beginDrag(arg: { event: MouseEvent; id: string; path?: ElementPath; pathKey?: string; pxPerMm?: number }) {
    const ev = arg.event
    if (ev.button !== 0) return
    const s = this.store
    ev.stopPropagation()
    // 嵌套子元素：容器本地坐标拖拽，不联动多选/编组，也不走整页归区
    if (arg.path && arg.path.steps.length > 0) {
      const resolved = s.resolvePath(arg.path)
      if (!resolved) return
      if (resolved.element.options.locked) return
      const o = resolved.element.options
      const id = resolved.element.id
      this.drag = {
        ids: [id], primary: id, altKey: false, movedPositions: new Map(),
        startX: ev.clientX, startY: ev.clientY,
        origin: new Map([[id, { left: o.left, top: o.top }]]),
        zone: 'content', moved: false, path: arg.path, pathKey: arg.pathKey,
        pxPerMm: arg.pxPerMm,
      }
      s.draggingIds = new Set([id])
      this.syncDragGhost()
      return
    }
    const el = s.elements.find(e => e.id === arg.id)
    if (!el) return
    // 多选状态下直接拖动任一已选元素时保留多选集，参照 FastReport 联动拖拽；
    // 单选 / 未选中 / Ctrl(⌘) 增减选仍按原口径重算选中集。
    const keepMulti = s.selectedIds.size > 1 && s.selectedIds.has(el.id) && !ev.ctrlKey && !ev.metaKey && !ev.altKey
    if (!keepMulti) s.selectElement(el.id, ev.ctrlKey || ev.metaKey)
    if (el.options.locked) return
    // Alt+拖拽只复制被点中的那一个元素（Vue 3 轨 BaseElement 的 alt 分支不带动同组）
    const ids = ev.altKey ? [el.id] : s.dragIds(el.id)
    const origin = new Map<string, { left: number; top: number }>()
    for (const id of ids) {
      const e = s.elements.find(x => x.id === id)
      if (e) origin.set(id, { left: e.options.left, top: e.options.top })
    }
    this.drag = {
      ids, primary: el.id, altKey: ev.altKey, movedPositions: new Map(),
      startX: ev.clientX, startY: ev.clientY, origin,
      zone: (el.zone || 'content') as DragState['zone'], moved: false,
      keepMultiPending: keepMulti,
    }
    // Vue 3 轨的 useDrag 在 mousedown 即置 isDragging，元素立刻变淡并叠虚线框
    s.draggingIds = new Set(ids)
    // 拖拽前几何快照：mouseup 时用它做归区收尾（跨区换算 / 页眉页脚 clamp / 类型不允许则退回）
    s.dragStart()
    this.syncDragGhost()
  }

  /** 把 `.drag-ghost` 与 `.drag-preview` 同步到当前拖拽态（拖拽中不做整体重绘，定点改 DOM） */
  private syncDragGhost() {
    const ids = this.store.draggingIds
    for (const node of Array.from(this.root.querySelectorAll<HTMLElement>('.print-element'))) {
      const on = ids.has(node.dataset.elId ?? '')
      node.classList.toggle('drag-ghost', on)
      const preview = node.querySelector(':scope > .drag-preview')
      if (on && !preview) render(h('div', { class: 'drag-preview' }), node)
      else if (!on && preview) preview.remove()
    }
  }

  /**
   * Alt+拖拽落点生成副本（对应 Vue 3 轨 BaseElement.onDragEnd 的 alt 分支 + onCloneElement）：
   * 原元素留在原位、副本继承其全部样式但剥离组身份，选中落在副本、记一条历史。
   */
  private finishAltClone(d: DragState) {
    const s = this.store
    s.adsorbGuides = []
    const src = s.elements.find(e => e.id === d.primary)
    const pos = d.movedPositions.get(d.primary)
    s.discardLive()
    if (!src || !pos) return
    const el = JSON.parse(JSON.stringify(src)) as RuntimeElement
    el.id = generateId()
    el.options.left = pos.left
    el.options.top = pos.top
    el.options.groupId = undefined
    s.cloneElement(el)
  }

  /** 吸附闪烁点（对应 Vue 3 轨 CanvasPaper.showSnapIndicator：300ms 后自动消失，重复吸附则重启动画） */
  private flashSnapIndicator(leftMm: number, topMm: number) {
    const content = this.root.querySelector<HTMLElement>('.hiprint-printPaper-content')
    if (!content) return
    content.querySelector('.snap-indicator')?.remove()
    render(h('div', { class: 'snap-indicator', style: { left: `${leftMm}mm`, top: `${topMm}mm` } }), content)
    if (this.snapTimer) clearTimeout(this.snapTimer)
    this.snapTimer = setTimeout(() => {
      content.querySelector('.snap-indicator')?.remove()
      this.snapTimer = null
    }, 300)
  }

  private captureTableSnapshot(el: RuntimeElement, zoneRect: ZoneRectPt): TableResizeSnapshot | undefined {
    if (el.printElementType.type !== 'table') return undefined
    return {
      tableColWidths: [...(el.options.tableColWidths ?? [])],
      tableRows: (el.options.tableRows ?? []).map(r => ({ ...r })),
      zoneRect,
      maxWidth: zoneRect.width,
    }
  }

  private beginResize(arg: { event: MouseEvent; id: string; point: string }) {
    const ev = arg.event
    ev.stopPropagation()
    const el = this.store.elements.find(e => e.id === arg.id)
    if (!el || el.options.locked) return
    const zone = (el.zone || 'content') as ResizeState['zone']
    const zoneRect = getZoneRects(this.store.templateData)[zone]
    const origin = { left: el.options.left, top: el.options.top, width: el.options.width, height: el.options.height }
    const tableSnapshots = new Map<string, TableResizeSnapshot>()
    const snap = this.captureTableSnapshot(el, zoneRect)
    if (snap) tableSnapshots.set(el.id, snap)
    this.resize = {
      ids: [el.id],
      zone,
      point: arg.point as ResizePoint,
      startX: ev.clientX,
      startY: ev.clientY,
      origin,
      itemOrigins: new Map([[el.id, origin]]),
      tableSnapshots,
    }
    // Vue 3 轨的缩放复用同一条 drag-start/drag-stop 链：结束时也要归区
    this.store.dragStart()
  }

  private beginNestedResize(arg: { event: MouseEvent; id: string; point: string; path: ElementPath; pathKey?: string }) {
    const ev = arg.event
    if (ev.button !== 0) return
    ev.stopPropagation()
    const s = this.store
    const resolved = s.resolvePath(arg.path)
    if (!resolved || resolved.element.options.locked) return
    const o = resolved.element.options
    const surface = (ev.target as HTMLElement | null)?.closest?.('[data-cell-canvas-surface]') as HTMLElement | null
    const miniScale = surface?.dataset.cellCanvasScale ? Number(surface.dataset.cellCanvasScale) : NaN
    const canvasScale = (s.scale || 100) / 100
    const pxPerMm = Number.isFinite(miniScale) && miniScale > 0
      ? miniScale * mmToPx(1)
      : (canvasScale || 1) * mmToPx(1)
    this.nestedResize = {
      path: arg.path,
      pathKey: arg.pathKey ?? elementPathKey(arg.path),
      point: arg.point as ResizePoint,
      startX: ev.clientX,
      startY: ev.clientY,
      origin: { left: o.left, top: o.top, width: o.width, height: o.height },
      pxPerMm,
    }
  }

  private beginMultiResize(arg: { event: MouseEvent; zone: 'header' | 'content' | 'footer'; point: string }) {
    const ev = arg.event
    if (ev.button !== 0) return
    ev.stopPropagation()
    const s = this.store
    const targets = s.elements.filter(
      e => s.selectedIds.has(e.id) && !e.options.locked && (e.zone || 'content') === arg.zone,
    )
    if (targets.length < 2) return
    const unionBox = computeUnionRect(targets.map(e => e.options))
    if (!unionBox) return
    const zoneRect = getZoneRects(s.templateData)[arg.zone]
    const itemOrigins = new Map<string, { left: number; top: number; width: number; height: number }>()
    const tableSnapshots = new Map<string, TableResizeSnapshot>()
    for (const el of targets) {
      itemOrigins.set(el.id, { left: el.options.left, top: el.options.top, width: el.options.width, height: el.options.height })
      const snap = this.captureTableSnapshot(el, zoneRect)
      if (snap) tableSnapshots.set(el.id, snap)
    }
    this.resize = {
      ids: targets.map(e => e.id),
      zone: arg.zone,
      point: arg.point as ResizePoint,
      startX: ev.clientX,
      startY: ev.clientY,
      origin: unionBox,
      itemOrigins,
      tableSnapshots,
    }
    s.dragStart()
  }

  private beginZoneResize(arg: { event: MouseEvent; zone: 'header' | 'footer' }) {
    arg.event.stopPropagation()
    arg.event.preventDefault()
    this.zoneResizing = arg.zone
    const startY = arg.event.clientY
    const t = this.store.templateData
    const origin = arg.zone === 'header' ? t.header.height : t.footer.height
    const scale = (this.store.scale || 100) / 100
    const onMove = (m: MouseEvent) => {
      const delta = pxToMm((m.clientY - startY) / scale)
      const next = Math.max(0, Math.round((origin + (arg.zone === 'header' ? delta : -delta)) * 10) / 10)
      if (arg.zone === 'header') this.store.updateTemplateData({ header: { ...t.header, height: next } })
      else this.store.updateTemplateData({ footer: { ...t.footer, height: next } })
      this.paint()
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      this.zoneResizing = null
      this.store.recordHistory()
      this.repaint()
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  private beginGuideDrag(arg: { event: MouseEvent; id: string }) {
    const g = (this.store.templateData.guides ?? []).find(x => x.id === arg.id)
    if (!g) return
    const paper = getPaperDimensions(this.store.templateData)
    const limit = g.type === 'vertical' ? paper.width : paper.height
    const startX = arg.event.clientX
    const startY = arg.event.clientY
    const scale = (this.store.scale || 100) / 100
    const onMove = (m: MouseEvent) => {
      const delta = pxToMm((g.type === 'vertical' ? m.clientX - startX : m.clientY - startY) / scale)
      this.store.moveGuide(g.id!, Math.min(limit, Math.max(0, g.position + delta)))
      this.paint()
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      this.store.recordHistory()
      this.repaint()
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  private beginRulerGuide(arg: { event: MouseEvent; orientation: string }) {
    const type = arg.orientation === 'horizontal' ? 'vertical' : 'horizontal'
    const onMove = (m: MouseEvent) => {
      this.guidePreview = { type, position: type === 'vertical' ? m.clientX : m.clientY }
      this.paint()
    }
    const onUp = (m: MouseEvent) => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      const mmPos = this.rulerPointToMM(m, type)
      this.guidePreview = null
      if (mmPos !== null) this.store.addGuide(type, mmPos)
      else this.repaint()
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  /**
   * 标尺拖出参考线时的 mm 换算。Vue 3 轨是 `(clientX - rulerRect.left - originPx) / pxPerMM`，
   * 而 originPx = paperRect.left - areaRect.left - 尺宽、rulerRect.left = areaRect.left + 尺宽，
   * 两项相消后等价于「相对纸张本体的像素距离 / pxPerMM」——这里直接用后一形式，
   * 早期实现漏掉尺宽与滚动量，同一屏幕点会算出与 Vue 3 轨 不同的 mm（成对拖拽对拍揭穿）。
   */
  private rulerPointToMM(m: MouseEvent, type: 'vertical' | 'horizontal'): number | null {
    const paper = this.root.querySelector<HTMLElement>('.hiprint-printPaper')
    if (!paper) return null
    const pr = paper.getBoundingClientRect()
    const pxPerMM = mmToPx(1) * (this.geom.paperScale || 1)
    const mmValue = type === 'vertical'
      ? (m.clientX - pr.left) / pxPerMM
      : (m.clientY - pr.top) / pxPerMM
    const dim = getPaperDimensions(this.store.templateData)
    const limit = type === 'vertical' ? dim.width : dim.height
    return mmValue < 0 || mmValue > limit ? null : mmValue
  }

  /**
   * 统一缩放入口（对应 Vue 3 轨 CanvasArea.applyZoom）：以容器内锚点为不动点，
   * 缩放后校正滚动位置，保证锚点下的内容不漂移。
   * 容器存在非对称 padding（44/28/32/44），锚点换算必须扣除，否则每次漂移 pad*(ratio-1)。
   */
  private applyZoom(targetPercent: number, anchorX: number, anchorY: number, minPercent: number) {
    const area = this.root.querySelector<HTMLElement>('.canvas-area')
    if (!area) return
    const cur = Math.round(this.store.scale)
    const target = Math.max(minPercent, Math.round(targetPercent))
    if (target === cur) return
    const cs = getComputedStyle(area)
    const padX = parseFloat(cs.paddingLeft) || 0
    const padY = parseFloat(cs.paddingTop) || 0
    const ax = area.scrollLeft + anchorX - padX
    const ay = area.scrollTop + anchorY - padY
    const ratio = target / cur
    this.store.setScale(target, minPercent)
    area.scrollLeft = ax * ratio - anchorX + padX
    area.scrollTop = ay * ratio - anchorY + padY
    // 直写滚动触发的 scroll 事件可能晚于下一次 paint（rAF 整树重建），
    // 此处同步记账，恢复才不落旧值
    this.scrollPos = { x: area.scrollLeft, y: area.scrollTop }
  }

  /** 工具栏放大/缩小：与滚轮同一乘性步进，以视口几何中心为锚点 */
  private zoomByStep(direction: 1 | -1) {
    const area = this.root.querySelector<HTMLElement>('.canvas-area')
    if (!area) return
    this.applyZoom(nextWheelScale(this.store.scale, direction),
      area.clientWidth / 2, area.clientHeight / 2, MIN_SCALE_PERCENT)
  }

  /** 适应窗口（对应 Vue 3 轨 PrintDesigner.onFitWindow + CanvasArea.fitToWindow） */
  private fitToWindow() {
    const area = this.root.querySelector<HTMLElement>('.canvas-area')
    if (!area) return
    const cs = getComputedStyle(area)
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
    const paper = getPaperDimensions(this.store.templateData)
    const target = computeFitScale(
      area.clientWidth - padX, area.clientHeight - padY,
      mmToPx(paper.width), mmToPx(paper.height),
    )
    this.applyZoom(target, area.clientWidth / 2, area.clientHeight / 2, FIT_SCALE_MIN_PERCENT)
  }

  private onWheel(ev: WheelEvent) {
    if (!ev.ctrlKey && !ev.metaKey) return
    ev.preventDefault()
    const area = this.root.querySelector<HTMLElement>('.canvas-area')
    if (!area) return
    const oldPercent = Math.round(this.store.scale)
    const newPercent = nextWheelScale(oldPercent, ev.deltaY > 0 ? -1 : 1)
    if (newPercent === oldPercent) return
    const rect = area.getBoundingClientRect()
    this.applyZoom(newPercent, ev.clientX - rect.left, ev.clientY - rect.top, MIN_SCALE_PERCENT)
  }

  private onScroll() {
    const area = this.root.querySelector<HTMLElement>('.canvas-area')
    if (!area) return
    this.scrollPos = { x: area.scrollLeft, y: area.scrollTop }
    // 滚动是高频路径，不全量重绘：浮层平移在此定点补齐，标尺才钉得住视口
    const overlay = this.root.querySelector<HTMLElement>('.ruler-overlay')
    if (overlay) overlay.style.transform = `translate(${this.scrollPos.x}px, ${this.scrollPos.y}px)`
    this.syncRulers()
  }

  /**
   * 登记一对 add/removeEventListener。实例级监听一律走这里，
   * disconnectedCallback 统一回放，避免匿名函数没法 remove 造成全局监听累积。
   */
  private on(target: EventTarget, type: string, listener: EventListener, options?: AddEventListenerOptions | boolean) {
    target.addEventListener(type, listener, options)
    this.instanceDisposers.push(() => target.removeEventListener(type, listener, options))
  }

  /** 首挂与重连共用：只在没有登记时挂一次（卸载时已清空登记） */
  private attachInstanceListeners() {
    if (this.instanceDisposers.length) return
    this.bindPointer()
    this.bindKeys()
    this.bindPaneScroll()
  }

  /**
   * 页签 pane 滚动记账：scroll 事件不冒泡，在 shadow root 捕获阶段拦截。
   * pane 节点随整树重建每帧更换，scrollTop 只能外置（同 canvas-area 的 scrollPos 思路）。
   */
  private bindPaneScroll() {
    this.on(this.root, 'scroll', ev => {
      const t = ev.target
      if (!(t instanceof HTMLElement)) return
      const key = t.dataset.pane
      if (key) this.paneScroll.set(key, t.scrollTop)
    }, true)
  }

  // ─── 全局指针移动：拖拽 / 缩放 / 吸附 ───
  private bindPointer() {
    const onMove = (ev: MouseEvent) => {
      const s = this.store
      if (!s) return
      // 丢失 mouseup 兜底：原生 HTML5 拖放（图片）或在窗口外松手不会再派发 mouseup，
      // 下一次 mousemove 时左键已不在（buttons=0）→ 按松手收尾，避免元素继续跟随鼠标。
      if (ev.buttons === 0 && (this.drag || this.resize || this.nestedResize)) {
        onUp(ev)
        return
      }
      if (this.flowDrag) {
        const fd = this.flowDrag
        if (Math.hypot(ev.clientX - fd.startX, ev.clientY - fd.startY) > 3) fd.moved = true
        if (fd.moved) {
          fd.index = this.flowIndexAt(ev, fd.containerPath)
          this.paintFlowIndicator(fd)
        }
        return
      }
      const scale = (s.scale || 100) / 100
      // 位移换算与 Vue 3 轨同式：canvas 先算 scale = 视图倍率 × mmToPx(1) 再除，
      // 用 pxToMm(dx/scale) 数学等价但浮点求值顺序不同，会在导出 JSON 里留下 1e-14 级尾差
      const pxPerMm = (scale || 1) * mmToPx(1)
      const activePxPerMm = this.drag?.pxPerMm ?? pxPerMm
      const dmm = (dx: number, dy: number) => ({ dx: dx / activePxPerMm, dy: dy / activePxPerMm })
      if (this.drag) {
        const { dx, dy } = dmm(ev.clientX - this.drag.startX, ev.clientY - this.drag.startY)
        if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) this.drag.moved = true
        if (this.drag.path) {
          const o = this.drag.origin.get(this.drag.primary)
          if (o) {
            const next = { left: o.left + dx, top: o.top + dy }
            this.drag.movedPositions.set(this.drag.primary, next)
            s.livePatchAtPath(this.drag.path, next)
          }
          this.patchElementDom()
          return
        }
        const originBoxes: { left: number; top: number; width: number; height: number }[] = []
        for (const id of this.drag.ids) {
          const item = s.elements.find(e => e.id === id)
          const o = this.drag.origin.get(id)
          if (!item || !o) continue
          const mb = resolveElementBoxes(item.options).margin
          originBoxes.push({ left: o.left, top: o.top, width: mb.width, height: mb.height })
        }
        const unionOrigin = computeUnionRect(originBoxes)
        const rect = unionOrigin && {
          id: this.drag.ids.length === 1 ? this.drag.primary : '__multi_drag__',
          left: unionOrigin.left + dx,
          top: unionOrigin.top + dy,
          width: unionOrigin.width,
          height: unionOrigin.height,
        }
        let snapped: { left: number; top: number } | null = null
        if (rect && s.snapToGrid !== false) {
          const others = s.elements
            .filter(e => !this.drag!.ids.includes(e.id) && (e.zone || 'content') === this.drag!.zone)
            .map(e => ({ id: e.id, ...resolveElementBoxes(e.options).margin }))
          const zone = zoneRectsMM(s.templateData, s.paperSize)[this.drag.zone]
          const result = computeAdsorb(rect, others, this.manualGuides(zone)) as AdsorbLike
          snapped = { left: result.left, top: result.top }
          s.adsorbGuides = (result.lines ?? [])
            .filter((l: AlignLine) => l.position >= 0 && l.position <= (l.type === 'vertical' ? zone.width : zone.height))
            .map((l: AlignLine) => ({
              ...l,
              position: l.type === 'vertical' ? l.position + zone.left : l.position + zone.top,
            }))
          // Vue 3 轨的 requestAdsorb：位置被修正即发生吸附，在元素中心闪一次高亮点
          if (snapped.left !== rect.left || snapped.top !== rect.top) {
            this.flashSnapIndicator(zone.left + snapped.left + rect.width / 2, zone.top + snapped.top + rect.height / 2)
          }
        } else {
          s.adsorbGuides = []
        }
        // Vue 3 轨的 useDrag 直接取吸附后的绝对坐标（newLeft = result.left），位移是「修正后坐标 - 起始坐标」；
        // 若写成 snapped - rect 就只剩吸附修正量、丢掉 dx，元素会被钉死在原位拖不动
        const offsetX = snapped && unionOrigin ? snapped.left - unionOrigin.left : dx
        const offsetY = snapped && unionOrigin ? snapped.top - unionOrigin.top : dy
        for (const id of this.drag.ids) {
          const o = this.drag.origin.get(id)
          if (!o) continue
          // 不取整也不钳 0：Vue 3 轨的 useDrag 走原始 mm，越界只在结束时由 finalizeElementZone 收敛
          const next = { left: o.left + offsetX, top: o.top + offsetY }
          this.drag.movedPositions.set(id, next)
          s.livePatch(id, next)
        }
        this.patchElementDom()
        this.paintGuidesOnly()
      } else if (this.resize) {
        const { dx, dy } = dmm(ev.clientX - this.resize.startX, ev.clientY - this.resize.startY)
        const point = this.resize.point
        const origin = this.resize.origin
        // 与 Vue 3 轨的 useResize 同一纯函数（含 3.5mm 下限、不做取整），避免两侧落点坐标有微差
        let rect = calcResizeRect(point, origin, dx, dy, 3.5, 3.5)

        if (s.snapToGrid !== false) {
          const zone = zoneRectsMM(s.templateData, s.paperSize)[this.resize.zone]
          const others = s.elements
            .filter(e => !this.resize!.ids.includes(e.id) && (e.zone || 'content') === this.resize!.zone)
            .map(e => ({ id: e.id, ...resolveElementBoxes(e.options).margin }))
          const singleEl = this.resize.ids.length === 1
            ? s.elements.find(e => e.id === this.resize!.ids[0])
            : undefined
          const movingMargin = singleEl
            ? resolveElementBoxes({ ...singleEl.options, ...rect }).margin
            : null
          const snapInput = singleEl && movingMargin
            ? { id: singleEl.id, ...movingMargin }
            : { id: '__multi_resize__', ...rect }
          const mPadLeft = movingMargin ? rect.left - movingMargin.left : 0
          const mPadTop = movingMargin ? rect.top - movingMargin.top : 0
          const mPadW = movingMargin ? movingMargin.width - rect.width : 0
          const mPadH = movingMargin ? movingMargin.height - rect.height : 0
          const res = computeResizeAdsorb(
            point,
            snapInput,
            others,
            this.manualGuides(zone),
            { minWidth: 3.5 + mPadW, minHeight: 3.5 + mPadH },
          )
          const snappedRect = {
            left: res.left + mPadLeft,
            top: res.top + mPadTop,
            width: Math.max(3.5, res.width - mPadW),
            height: Math.max(3.5, res.height - mPadH),
          }
          const didSnap = Math.abs(snappedRect.left - rect.left) > 1e-6
            || Math.abs(snappedRect.top - rect.top) > 1e-6
            || Math.abs(snappedRect.width - rect.width) > 1e-6
            || Math.abs(snappedRect.height - rect.height) > 1e-6
          rect = snappedRect
          s.adsorbGuides = res.lines
            .filter((l: AlignLine) => l.position >= 0 && l.position <= (l.type === 'vertical' ? zone.width : zone.height))
            .map((l: AlignLine) => ({
              ...l,
              position: l.type === 'vertical' ? l.position + zone.left : l.position + zone.top,
            }))
          if (didSnap) {
            this.flashSnapIndicator(zone.left + rect.left + rect.width / 2, zone.top + rect.top + rect.height / 2)
          }
        } else {
          s.adsorbGuides = []
        }

        if (this.resize.ids.length === 1) {
          const singleId = this.resize.ids[0]!
          const tableSnap = this.resize.tableSnapshots.get(singleId)
          if (tableSnap) {
            const rightAnchor = origin.left + origin.width
            const bottomAnchor = origin.top + origin.height
            const isWest = point.includes('w')
            const isEast = point.includes('e')
            const isNorth = point.includes('n')
            const isSouth = point.includes('s')

            // 钳制顺序：calcResizeRect 3.5mm → 吸附 → 当前区边界约束（保证中心点不跨区）→ 矩阵下限 → maxWidth
            const availW = isWest
              ? rightAnchor
              : isEast
                ? tableSnap.zoneRect.width - origin.left
                : origin.width
            const availH = isNorth
              ? bottomAnchor
              : isSouth
                ? tableSnap.zoneRect.height - origin.top
                : origin.height
            const targetW = Math.min(rect.width, Math.max(origin.width, availW))
            const targetH = Math.min(rect.height, Math.max(origin.height, availH))

            const scaled = scaleTableMatrix(tableSnap, targetW, targetH, tableSnap.maxWidth)
            const left = isWest ? Math.round((rightAnchor - scaled.width) * 10) / 10 : origin.left
            const top = isNorth ? Math.round((bottomAnchor - scaled.height) * 10) / 10 : origin.top
            const patch: Partial<ElementOptions> = {
              left,
              top,
              width: scaled.width,
              height: scaled.height,
              tableColWidths: scaled.tableColWidths,
              tableRows: scaled.tableRows,
            }
            s.livePatch(singleId, patch)
          } else {
            const patch: Partial<ElementOptions> = {
              left: rect.left,
              top: rect.top,
              width: rect.width,
              height: rect.height,
            }
            s.livePatch(singleId, patch)
          }
        } else {
          const items = this.resize.ids
            .map(id => {
              const o = this.resize!.itemOrigins.get(id)
              return o ? { id, ...o } : null
            })
            .filter((x): x is { id: string; left: number; top: number; width: number; height: number } => !!x)
          const nextMap = calcMultiResizeRects(point, origin, items, dx, dy, 3.5, 3.5, rect)
          for (const [id, r] of nextMap) {
            const tableSnap = this.resize.tableSnapshots.get(id)
            if (tableSnap) {
              const scaled = scaleTableMatrix(tableSnap, r.width, r.height, tableSnap.maxWidth)
              const patch: Partial<ElementOptions> = {
                left: r.left,
                top: r.top,
                width: scaled.width,
                height: scaled.height,
                tableColWidths: scaled.tableColWidths,
                tableRows: scaled.tableRows,
              }
              s.livePatch(id, patch)
            } else {
              const patch: Partial<ElementOptions> = {
                left: r.left,
                top: r.top,
                width: r.width,
                height: r.height,
              }
              s.livePatch(id, patch)
            }
          }
        }
        this.patchElementDom()
        this.paintGuidesOnly()
      } else if (this.nestedResize) {
        const nr = this.nestedResize
        const dx = (ev.clientX - nr.startX) / nr.pxPerMm
        const dy = (ev.clientY - nr.startY) / nr.pxPerMm
        const rect = calcResizeRect(nr.point, nr.origin, dx, dy, 3.5, 3.5)
        s.livePatchAtPath(nr.path, rect)
        this.patchElementDom()
      }
    }
    const onUp = (ev: MouseEvent) => {
      if (this.flowDrag) {
        const fd = this.flowDrag
        this.flowDrag = null
        this.clearFlowIndicator(fd.containerPath)
        const target = ev ? this.containerPathAtClientPoint(ev.clientX, ev.clientY) : null
        const crossTarget = target && !isElementPathPrefix(fd.path, target)
          && elementPathKey(target) !== elementPathKey(fd.containerPath)
          ? target
          : null
        if (crossTarget) {
          const index = this.flowParentOf(crossTarget) ? this.flowIndexAt(ev, crossTarget) : -1
          this.store.moveElementTo(fd.path, crossTarget, index >= 0 ? index : undefined)
        } else if (!target && fd.moved && this.pointerOutsideContainer(fd.containerPath, ev)) {
          this.store.moveElementToPage(fd.path)
        } else if (fd.moved && fd.index >= 0) {
          this.store.moveElementTo(fd.path, fd.containerPath, fd.index)
        }
        this.repaint()
        return
      }
      const wasDragging = !!this.drag
      const d = this.drag
      if (this.nestedResize) {
        this.store.commitLiveAtPath()
        this.nestedResize = null
        this.repaint()
        return
      }
      // 嵌套子元素拖拽收尾：按 path 提交一条历史，不走整页归区（无 zone）
      if (d?.path) {
        this.store.adsorbGuides = []
        const target = ev ? this.containerPathAtClientPoint(ev.clientX, ev.clientY) : null
        const sourceParent: ElementPath = { rootId: d.path.rootId, steps: d.path.steps.slice(0, -1) }
        const crossTarget = target && !isElementPathPrefix(d.path, target)
          && elementPathKey(target) !== elementPathKey(sourceParent)
          ? target
          : null
        if (crossTarget && d.moved) {
          this.store.discardLive()
          const index = this.flowParentOf(crossTarget) ? this.flowIndexAt(ev, crossTarget) : -1
          this.store.moveElementTo(d.path, crossTarget, index >= 0 ? index : undefined)
        } else if (!target && d.moved && this.pointerOutsideContainer(sourceParent, ev)) {
          this.store.discardLive()
          this.store.moveElementToPage(d.path)
        } else if (d.moved) this.store.commitLiveAtPath()
        else this.store.discardLive()
        this.drag = null
        this.store.draggingIds = new Set()
        if (wasDragging) this.syncDragGhost()
        this.repaint()
        return
      }
      if (d?.moved && d.altKey) {
        this.finishAltClone(d)
        this.store.dragStop()
        this.drag = null
        this.store.draggingIds = new Set()
        this.repaint()
        return
      }
      if (this.drag?.moved || this.resize) {
        this.store.adsorbGuides = []
        this.store.commitLive()
        // 归区收尾（对应 Vue 3 轨 的 dragStop）：中心点跨区则改写 zone 并换算坐标，页眉页脚内 clamp
        this.store.dragStop()
        this.drag = null
        this.resize = null
        this.store.draggingIds = new Set()
        this.repaint()
      } else {
        this.drag = null
        this.store.dragStop()
        // 未移动也要撤掉 mousedown 时挂上的拖拽态（Vue 3 轨 的 isDragging 在 mouseup 归 false）
        if (wasDragging) { this.store.draggingIds = new Set(); this.syncDragGhost() }
        // 多选状态下单击未拖动某个已选元素，松手时收窄为仅选中该元素（参照 FastReport）
        if (d?.keepMultiPending && !d.moved) this.store.selectElement(d.primary, false)
      }
    }
    // 外点关闭下拉与右键菜单（shadow 内节点用 composedPath 判定）
    const onOutsideDown = (ev: PointerEvent) => {
      const path = ev.composedPath() as EventTarget[]
      const inDd = path.some(n => (n as HTMLElement).classList?.contains('tb-dd'))
      if (this.state.openDd && !inDd) { this.state.openDd = null; this.repaint() }
      if (this.state.openMore && !inDd) { this.state.openMore = false; this.repaint() }
      const inMenu = path.some(n => (n as HTMLElement).classList?.contains('context-menu'))
      if (this.menu.visible && !inMenu) { this.menu.visible = false; this.repaint() }
    }
    // 自定义 tooltip：Vue 3 轨的 useHoverTip 用事件委托 + 300ms 延迟显示 `.pd-hover-tip`
    // （fixed 定位，不受页签列表与素材台的 overflow 裁剪）。工具栏/格式栏的 tip 是 CSS ::after，无需 JS。
    // 监听挂在 shadow root 上：宿主元素只能拿到被重定向后的 target，取不到 shadow 内的节点。
    const onOver = (ev: Event) => {
      const el = (ev as MouseEvent).target as HTMLElement | null
      const tip = el?.closest?.('[data-tip]') as HTMLElement | null
      if (!tip || !tip.closest(HOVER_TIP_CONTAINERS)) return
      if (this.hoverTipTimer) clearTimeout(this.hoverTipTimer)
      this.hoverTipTimer = setTimeout(() => this.showHoverTip(tip), 300)
    }
    const onOut = (ev: Event) => {
      const e = ev as MouseEvent
      const tip = (e.target as HTMLElement | null)?.closest?.('[data-tip]') as HTMLElement | null
      if (!tip) return
      // 同一目标内部（图标与文字之间）移动不隐藏
      if ((e.relatedTarget as HTMLElement | null)?.closest?.('[data-tip]') === tip) return
      this.hideHoverTip()
    }
    this.on(window, 'mousemove', onMove as EventListener)
    this.on(window, 'mouseup', onUp as EventListener)
    this.on(this, 'pointerdown', onOutsideDown as EventListener)
    this.on(this.root, 'mouseover', onOver)
    this.on(this.root, 'mouseout', onOut)
  }

  private showHoverTip(el: HTMLElement) {
    const text = el.dataset.tip
    if (!text) return
    this.hideHoverTip()
    const rect = el.getBoundingClientRect()
    // 与 Vue 3 轨同口径：先按目标中心摆放，量出浮层实宽后再夹回视口（长字段名会宽过侧栏）
    const center = rect.left + rect.width / 2
    this.hoverTipEl = render(h('div', {
      class: 'pd-hover-tip',
      style: { left: `${center}px`, top: `${rect.bottom + 6}px` },
      text,
    }), this.root) as HTMLElement
    const half = this.hoverTipEl.offsetWidth / 2
    if (!half) return
    const min = half + 8
    const max = Math.max(window.innerWidth - half - 8, min)
    this.hoverTipEl.style.left = `${Math.min(Math.max(center, min), max)}px`
  }

  private hideHoverTip() {
    if (this.hoverTipTimer) { clearTimeout(this.hoverTipTimer); this.hoverTipTimer = null }
    this.hoverTipEl?.remove()
    this.hoverTipEl = null
  }

  /** 将纸面坐标的手动参考线换算为指定区域局部坐标（mm） */
  private manualGuides(zone?: { left: number; top: number }) {
    const ox = zone?.left ?? 0
    const oy = zone?.top ?? 0
    const v: number[] = []
    const hd: number[] = []
    for (const g of this.store.templateData.guides ?? []) {
      if (g.type === 'vertical') v.push(g.position - ox)
      else hd.push(g.position - oy)
    }
    return { vertical: v, horizontal: hd }
  }

  /** 仅重绘吸附引导线，避免拖拽中全量重建 DOM */
  private paintGuidesOnly() {
    const content = this.root.querySelector<HTMLElement>('.hiprint-printPaper-content')
    if (!content) return
    for (const old of Array.from(content.querySelectorAll('.adsorb-guide'))) old.remove()
    const paper = this.store.paperSize
    const zones = zoneRectsMM(this.store.templateData, paper)
    for (const line of this.store.adsorbGuides) {
      const node = document.createElement('div')
      node.className = `adsorb-guide guide-${line.type}`
      if (line.type === 'vertical') {
        node.style.cssText = `left:${line.position}mm;top:0;height:${paper.height}mm;border-left-color:${line.color || 'var(--pd-accent-secondary, #f56c6c)'}`
      } else {
        node.style.cssText = `top:${line.position}mm;left:0;width:${paper.width}mm;border-top-color:${line.color || 'var(--pd-accent-secondary, #f56c6c)'}`
      }
      void zones
      content.appendChild(node)
    }
  }

  private bindKeys() {
    this.setAttribute('tabindex', '0')
    // 谁是「当前设计器」：Vue 3 轨的 useKeyboard 绑 document，页面只有一个实例；本包允许同页多实例，
    // 用「最后交互的实例」接管全局快捷键，行为与 Vue 3 轨一致（焦点丢回 body 也仍然可用）
    const claim = () => { PrintDesignerElement.active = this }
    this.on(this, 'pointerdown', claim)
    this.on(this, 'focusin', claim)
    if (!PrintDesignerElement.active) PrintDesignerElement.active = this
  }

  /** document 级快捷键监听：随挂载/卸载成对增删（重连场景 store 已存在，bindKeys 不再执行） */
  private attachDocKeys() {
    if (this.docKeydown) return
    this.docKeydown = (ev) => this.onGlobalKeydown(ev as KeyboardEvent)
    document.addEventListener('keydown', this.docKeydown)
    // 拖拽会话结束（Esc 取消/画布外松手不会有 drop）：清自绘徽标与静态文本锁存
    this.docDragend = () => clearDropDrag(this.root?.querySelector<HTMLElement>('.canvas-area'))
    document.addEventListener('dragend', this.docDragend, true)
  }

  private detachDocKeys() {
    if (!this.docKeydown) return
    document.removeEventListener('keydown', this.docKeydown)
    this.docKeydown = null
    if (this.docDragend) {
      document.removeEventListener('dragend', this.docDragend, true)
      this.docDragend = null
    }
  }

  private onGlobalKeydown(e: KeyboardEvent) {
    const s = this.store
    if (!s || PrintDesignerElement.active !== this) return
    // document 上拿到的 target 会被重定向成宿主元素，取真实按下节点判断是否在为输入
    const t = e.composedPath()[0] as HTMLElement | null
    const tag = t?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    if (e.key === 'Escape' && (this.cellCanvasPath || this.cellPickerPath || this.drillPath)) {
      e.preventDefault()
      if (!this.goUpScope()) this.closeCellCanvas()
      return
    }
    this.format.handlePainterKeydown(e)
    // 容器内键盘语义：Enter 下钻容器、Tab 在同层兄弟/浮层控件间轮换
    if ((this.cellCanvasPath || this.drillPath) && e.key === 'Enter' && s.nestedSelection) {
      const el = s.resolveSelection()?.element
      const type = String(el?.printElementType?.type ?? '')
      if (el && !el.options.locked && (type === 'div' || type === 'cell')) {
        e.preventDefault()
        if (this.drillPath) this.openDrillPath(s.nestedSelection)
        else this.enterScope(s.nestedSelection)
        return
      }
    }
    if ((this.cellCanvasPath || this.drillPath) && e.key === 'Tab') {
      if (s.nestedSelection) {
        e.preventDefault()
        this.cycleNestedSibling(e.shiftKey ? -1 : 1)
      } else if (this.cellCanvasPath) {
        e.preventDefault()
        this.trapOverlayTab(e.shiftKey ? -1 : 1)
      }
      return
    }
    // 与 Vue 3 轨 useKeyboard 同口径：方向键 Shift=10mm / Ctrl=0.5mm / 默认 1mm；
    // Alt+方向键（Alt+Shift=10mm）或 Ctrl+Shift+方向键（0.5mm）批量调节选中元素尺寸（参照 FastReport）
    if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      if (e.altKey || (e.ctrlKey && e.shiftKey)) {
        const step = e.altKey && e.shiftKey ? 10 : e.ctrlKey && e.shiftKey ? 0.5 : 1
        const dw = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dh = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        s.resizeSelected(dw, dh)
        return
      }
      const step = e.shiftKey ? 10 : e.ctrlKey ? 0.5 : 1
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
      s.moveSelected(dx, dy)
      return
    }
    // 容器内 Backspace 双语义：选中就是作用域自身（或无选中）时上行；选中更深对象时走删除
    if (e.key === 'Backspace' && (this.cellCanvasPath || this.drillPath)
      && (!s.nestedSelection || sameElementPath(s.nestedSelection, (this.cellCanvasPath ?? this.drillPath)!))) {
      e.preventDefault()
      if (!this.goUpScope()) this.closeCellCanvas()
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      s.deleteSelected()
      return
    }
    if (!(e.ctrlKey || e.metaKey)) return
    const key = e.key.toLowerCase()
    if (!HANDLED_CTRL_KEYS.has(key)) return
    // 只对本包确实处理的组合键 preventDefault（Ctrl+F / Ctrl+Shift+T 等留给浏览器，Vue 3 轨同口径）
    e.preventDefault()
    if (key === 'z') e.shiftKey ? s.redo() : s.undo()
    else if (key === 'y') s.redo()
    else if (key === 'a') s.selectAll()
    else if (key === 'c') s.copy()
    else if (key === 'x') s.cutSelected()
    else if (key === 'v') s.paste()
    else if (key === 'd') s.duplicateSelected()
    else if (key === 'g') e.shiftKey ? s.ungroupSelected() : s.groupSelected()
    else if (key === '1') s.resetZoom()
    // 多选对齐快捷键：与 Vue 3 轨的映射一致（水平居中在 core 里名为 vertical）
    else if (key === 'l') s.alignSelected('left')
    else if (key === 'r') s.alignSelected('right')
    else if (key === 'e') s.alignSelected('vertical')
    else if (key === 't') s.alignSelected('top')
    else if (key === 'b') s.alignSelected('bottom')
    // Ctrl+0 适应窗口：Vue 3 轨由 PrintDesigner 单独监听（需容器尺寸），此处等价实现
    else if (key === '0') this.fire('fit-window')
  }
}

/** computeAdsorb 的结果形状（core 未导出该类型，按返回值结构化声明） */
interface AdsorbLike {
  left: number
  top: number
  lines?: AlignLine[]
}

declare global {
  interface HTMLElementTagNameMap { 'print-designer': PrintDesignerElement }
}

export function definePrintDesigner(tag = 'print-designer') {
  if (!customElements.get(tag)) customElements.define(tag, PrintDesignerElement)
  return tag
}
