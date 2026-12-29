// 外壳共用控件构造：与 print-Vue 3 轨的同名控件保持 DOM 结构一致
// （下拉壳 .tb-dd、步进输入 .pd-stepper、颜色触发钮 .preset-color-trigger、字体下拉 .font-select）。
// 派生样式只认类名，结构一致才有样式，这是「样式完全一致」的机械约束。
import { t as globalT } from '@worm-print-platform/core/i18n'
import type { Translate } from '@worm-print-platform/core/i18n'
import { h } from '../core/h'
import { iconSvg } from '../core/icons'
import { colorPicker } from './color-picker'
import type { ElementPath, PrintFontDeclaration } from '@worm-print-platform/core'
import type { PrintBusinessField } from '@worm-print-platform/core/designer'
import type { FieldDisplayMode } from '@worm-print-platform/plugin-kit/expression-editor'
import type { DesignerStore } from '../core/store'

/** 外壳局部 UI 状态（不落模板数据，仅影响渲染） */
export interface ShellState {
  leftTab: 'elements' | 'fields' | 'layers'
  leftCollapsed: boolean
  /** 属性台页签：有插件 UI 时 'custom' 为「自定义属性」，'rules' 为「规则引擎」 */
  propTab: 'element' | 'rules' | 'page' | 'custom'
  propCollapsed: boolean
  /** 打开的下拉面板 id（同一时刻只允许一个） */
  openDd: string | null
  /**
   * 「更多」收纳面板的开关。与 openDd 分持：面板内还嵌着对齐/边框等下拉，
   * 共用一个开关键会让内层下拉一打开就把外层「更多」顶掉（Vue 3 轨 是每个实例独立 open）。
   */
  openMore?: boolean
  /** 字段搜索关键字（仅影响左栏字段树） */
  fieldSearch?: string
  /** 宿主注入的字段行显示模式（field-display attribute / property），缺省 both */
  fieldDisplay?: FieldDisplayMode
  /** 折叠的字段分组 key */
  collapsedGroups: Set<string>
  /** 图层面板中展开的嵌套节点 key（elementPathKey）；缺省视为全部折叠 */
  expandedLayerPaths?: Set<string>
  /** 最近一次复制成功的字段 key：素材台行内「已复制」提示，1.2s 后清空重绘（对齐 canvas） */
  copiedFieldKey?: string
  /** 最近一次复制 AI 提示词的图层路径 key：图层面板行内「已复制」提示，1.2s 后清空重绘 */
  copiedLayerKey?: string
  /** 正在行内重命名的页面下标 */
  renamingPage: number | null
  renameText?: string
  /** 属性台搜索关键字（门控分组与字段，对应 Vue 3 轨 PropertyPanel 的 searchText） */
  propSearch?: string
  /** C 档「覆盖默认」开关态（按选中集隔离，仅 UI 状态、不写模板） */
  propOverrides?: { readonly scope: string; readonly keys: Set<string> }
  /** B 档内容内边距行内折叠态（按选中集隔离，仅 UI 状态、不写模板） */
  contentPaddingFold?: { readonly scope: string; readonly open: boolean }
  /** 展开中的字体下拉：整体重绘模型下必须外置，否则 repaint() 会让候选列表闪断 */
  fontOpen?: { id: string; query: string; highlighted: number } | null
  /** 仅在新增或移动规则后的下一次绘制定位卡片。 */
  revealRule?: { scope: string; index: number; groupKey?: string; targetKey?: string }
  /** 规则面板中当前选中的规则；groupKey/targetKey 用于与画布选区双向同步 */
  selectedRule?: RuleSelection | null
  /** 用户对规则元素分组展开/折叠的显式覆盖；未记录的分组按「画布选中即展开」处理 */
  ruleGroupToggles?: Map<string, boolean>
  /** 画布选区变化后的下一次绘制滚动到对应规则分组 */
  revealRuleGroup?: string | null
  /** 页面规则「关键元素」草稿：按 pageIndex 初始化，点击写入才落模板 rules */
  pageKeyElements?: PageKeyElementsDraft | null
  /** 容器循环预览下标（元素 id → 记录下标）；缺省 0，属性台与画布共用 */
  containerPreviewIndex?: Map<string, number>
  /** 作用域编辑态的短暂操作提示（约 2s 自动清除） */
  scopeNotice?: string | null
  /** 提示条内联动作（如非首次添加内容后的「编辑内容」） */
  scopeNoticeAction?: ScopeNoticeAction | null
}

/** 页面规则「关键元素」草稿（仅 UI 状态，不落模板数据）。 */
export interface PageKeyElementsDraft {
  pageIndex: number
  fields: string[]
  mode: 'all-missing' | 'any-missing'
}

/** 规则页签中被选中的规则定位信息（仅 UI 状态，不落模板数据）。 */
export interface RuleSelection {
  /** 元素分组 key（elementPathKey） */
  groupKey: string
  /** 分组内目标 key：元素自身为 'element'，表格行/单元格为 'row:i' / 'cell:r:c' */
  targetKey: string
  /** 规则在目标规则数组中的下标 */
  index: number
  /** 规则 id（用于重排后保持选中，缺失时按下标回退） */
  ruleId?: string
}

/** 作用域提示条的内联动作按钮。 */
export interface ScopeNoticeAction {
  action: string
  labelKey: string
  path?: ElementPath
}

/** 循环预览的「模板（不预览）」标记：与未设置（默认第 1 条）区分，画布据此回退占位文本。 */
export const CONTAINER_PREVIEW_TEMPLATE = -1

/** 外壳渲染上下文：工具栏动作以 fire(name, arg) 上报，由自定义元素分发 */
export interface ShellCtx {
  store: DesignerStore
  /** 格式栏语义内核（shell/format-bar.ts 需要；由自定义元素注入） */
  format: import('../core/format').FormatToolbar
  state: ShellState
  repaint: () => void
  fire: (action: string, arg?: unknown) => void
  /** 宿主能力开关 */
  showHelp: boolean
  /** 工具栏「预览 / 保存 / 模板导入导出」按钮显隐：缺省显示，显式 false 才隐藏（与布尔 attribute 的 'false' 判定同口径） */
  showPreview?: boolean
  showSave?: boolean
  showImportTemplate?: boolean
  showExportTemplate?: boolean
  isEdit: boolean
  /** 当前实例 locale 的翻译函数；由 print-designer 注入，缺省用全局 t */
  t?: import('@worm-print-platform/core/i18n').Translate
  /** 当前实例 locale BCP47（模块级常量 label 翻译用） */
  lang?: string
  /** `.canvas-area` 的当前视口矩形（用于子布局浮层铺满画布区域与舞台自适应） */
  canvasAreaRect?: () => { left: number; top: number; width: number; height: number } | null
  /** 子布局浮层的当前作用域路径：未打开时为 null（属性台横幅只读感知） */
  scopePath?: ElementPath | null
  /** 本次进入编辑的根作用域路径：用于判断根作用域是否隐藏「返回上级」 */
  scopeRootPath?: ElementPath | null
  /** 就地层级下钻的当前作用域；null = 页面层级（元素渲染据此高亮/淡化） */
  drillPath?: ElementPath | null
  /** 作用域编辑态的短暂操作提示 */
  scopeNotice?: string | null
  /** 当前作用域是否有可重置的改动（舞台工具条「重置当前层布局」按钮禁用态） */
  scopeCanReset?: boolean
  /** 宿主注入能力（图片上传、设计背景上传、字体清单），未注入时相关入口置灰 */
  host: {
    uploadImage?: (file: File) => Promise<string>
    uploadDesignBackground?: (file: File) => Promise<string>
    /** 模板级字体声明，与 Vue 3 轨的 PrintDesigner `fonts` prop 同类型（裸字符串族名不参与候选，与画布一致） */
    fonts?: readonly PrintFontDeclaration[]
    /** 设计态示例数据（数组信封）；插件 UI 消费，未注入时回落 DEFAULT_DEMO_DATA */
    designData?: readonly Record<string, unknown>[]
    /** 宿主业务字段清单；插件属性台据此生成数据源/字段映射下拉 */
    fields?: readonly PrintBusinessField[]
  }
}

/** 外壳文案翻译：优先实例 translator，缺省回退 core 全局 t */
export function tr(
  ctx: { t?: import('@worm-print-platform/core/i18n').Translate },
  key: string,
  params?: Record<string, string | number>,
): string {
  return ctx.t ? ctx.t(key, params) : globalT(key, params)
}

/**
 * 渲染期 translator：外壳是「状态变更即整树重建」模型，绘制同步完成，
 * 故在 repaint() 内临时把实例 translator 设为活动值，绘制结束还原。
 * 这样 stepper / resetButton / colorTrigger 等无 ctx 的共用控件也能跟随实例语言；
 * 不会残留到下一次绘制，多实例各自 repaint 互不串味。
 */
let renderT: Translate | null = null

export function withRenderTranslator(t: Translate, paint: () => void): void {
  const prev = renderT
  renderT = t
  try { paint() } finally { renderT = prev }
}

/**
 * 无 ctx 作用域（模块级常量与工具函数）的翻译：
 * 绘制期间优先取实例 translator，其余场景回落 core 全局 locale。
 */
export function trG(key: string, params?: Record<string, string | number>): string {
  return renderT ? renderT(key, params) : globalT(key, params)
}

/** 带图标的工具栏按钮（对应 Vue 3 轨 的 .tb-btn.tb-icon） */
export function tbIconBtn(ctx: ShellCtx, iconName: string, action: string, opts: {
  tip: string; disabled?: boolean; on?: boolean; danger?: boolean; arg?: unknown; test?: string
}) {
  return h('button', {
    class: `tb-btn tb-icon${opts.on ? ' on' : ''}${opts.danger ? ' danger' : ''}`,
    type: 'button',
    disabled: !!opts.disabled,
    dataset: { tip: opts.tip, ...(opts.test ? { test: opts.test } : {}) },
    onClick: () => ctx.fire(action, opts.arg),
    html: iconSvg(iconName),
  })
}

/** 下拉壳：触发钮 + 面板，面板内容由调用方给出（对应 Vue 3 轨 的 ToolbarDropdown） */
export function dropdown(ctx: ShellCtx, id: string, opts: {
  tip: string; icon?: string; text?: string; textClass?: string; disabled?: boolean; testId?: string; panelClass?: string
}, panel: unknown[]) {
  const open = ctx.state.openDd === id
  const toggle = () => {
    ctx.state.openDd = open ? null : id
    ctx.repaint()
  }
  return h('div', { class: 'tb-dd' }, [
    h('button', {
      type: 'button',
      class: `tb-dd-trigger${open ? ' on' : ''}`,
      disabled: !!opts.disabled,
      dataset: { test: opts.testId ?? id, tip: opts.tip },
      onClick: toggle,
      // Vue 3 轨的 ToolbarDropdown：插槽内容 + 带 .tb-dd-arrow 的箭头（展开时 .up 翻转）
      html: `${opts.icon ? iconSvg(opts.icon) : ''}${opts.text ? `<span class="${opts.textClass ?? 'tb-btn-text'}">${opts.text}</span>` : ''}${iconSvg('ChevronDown', 12, `tb-dd-arrow${open ? ' up' : ''}`)}`,
    }),
    open ? h('div', { class: `tb-dd-panel${opts.panelClass ? ` ${opts.panelClass}` : '' }` }, panel) : '',
  ].filter(Boolean) as never)
}

/** 步进数字输入（对应 Vue 3 轨 的 property/StepperInput） */
export function stepper(opts: {
  value?: number; min?: number; max?: number; step?: number; placeholder?: string; disabled?: boolean
  /** 显示与提交精度（小数位）；缺省由 step 推导，只读计算值用它保留一位小数。 */
  decimals?: number
  warnOnOverflow?: string
  onCommit: (v: number) => void
}) {
  // Vue 3 轨的精度口径：小数位数由 step 推导（0.5→1 位、0.25→2 位、1→0 位）。
  // 显示与提交都要按该精度取整，否则存量模板里的 0.35 会显示成 0.35（Vue 3 轨 显示 0.3），
  // 步进也会累积浮点噪声（0.30000000000000004）。
  const step = opts.step ?? 1
  const stepStr = String(step)
  const dot = stepStr.indexOf('.')
  const precision = opts.decimals ?? (dot === -1 ? 0 : stepStr.length - dot - 1)
  const roundTo = (v: number) => (Number.isFinite(v) ? Number(v.toFixed(precision)) : 0)
  const clamp = (v: number) => {
    let next = roundTo(v)
    if (opts.min !== undefined && next < opts.min) next = opts.min
    if (opts.max !== undefined && next > opts.max) next = opts.max
    return next
  }
  // Vue 3 轨的 StepperInput：undefined 表示「未设置（继承默认）」→ 输入框留空显示占位，步进从 min 起步
  const current = opts.value === undefined || opts.value === null || !Number.isFinite(opts.value)
    ? undefined
    : roundTo(opts.value)
  const base = current ?? opts.min ?? 0
  const commit = (next: number) => { if (next !== current) opts.onCommit(next) }
  /** 显示文本：显式 decimals 时固定小数位（5 → 「5.0」），否则沿用紧凑写法。 */
  const display = (v: number) => opts.decimals === undefined ? String(v) : v.toFixed(opts.decimals)
  const input = h('input', {
    class: 'pd-input pd-step-input',
    type: 'number',
    value: current === undefined ? '' : display(current),
    min: opts.min, max: opts.max, step,
    placeholder: opts.placeholder,
    disabled: !!opts.disabled,
    onChange: (ev: Event) => {
      const el = ev.target as HTMLInputElement
      const raw = (el.value ?? '').trim()
      // canvas commit()：空值/非法值都把输入框规范化回当前值，超界值回写夹取结果，
      // 否则「夹取后值没变」时不重绘，框里会留着用户刚打的越界数字
      if (raw === '') {
        if (current !== undefined) el.value = display(current)
        return
      }
      const num = Number(raw)
      if (!Number.isFinite(num)) {
        el.value = current === undefined ? '' : display(current)
        return
      }
      const overflow = opts.warnOnOverflow !== undefined
        && ((opts.min !== undefined && num < opts.min) || (opts.max !== undefined && num > opts.max))
      if (overflow) {
        // R6：越界几何值不写回模板，标红并给出 aria-live warning（渲染按裁切处理）。
        el.classList.add('is-overflow')
        const wrap = el.parentElement
        wrap?.classList.add('is-overflow')
        let warn = wrap?.querySelector('.pd-step-warn')
        if (!warn && wrap) {
          warn = document.createElement('span')
          warn.className = 'pd-step-warn'
          warn.setAttribute('aria-live', 'polite')
          warn.textContent = opts.warnOnOverflow!
          wrap.appendChild(warn)
        }
        el.value = current === undefined ? '' : display(current)
        return
      }
      // 合法值：清除可能的越界标记
      el.classList.remove('is-overflow')
      el.parentElement?.classList.remove('is-overflow')
      el.parentElement?.querySelector('.pd-step-warn')?.remove()
      const next = clamp(num)
      el.value = display(next)
      commit(next)
    },
  })
  return h('div', { class: 'pd-stepper' }, [
    h('button', {
      type: 'button', class: 'pd-step-btn pd-step-minus',
      disabled: !!opts.disabled || base <= (opts.min ?? -Infinity),
      title: trG( 'controls.k28'), 'aria-label': trG( 'controls.k29'),
      text: '−',
      onClick: () => commit(clamp(base - step)),
    }),
    input,
    h('button', {
      type: 'button', class: 'pd-step-btn pd-step-plus',
      disabled: !!opts.disabled || base >= (opts.max ?? Infinity),
      title: trG( 'controls.k30'), 'aria-label': trG( 'controls.k31'),
      text: '+',
      onClick: () => commit(clamp(base + step)),
    }),
  ])
}

/** 属性行：pd-field > pd-label(.pd-label-t + 恢复默认值) + 控件 */
export function field(label: string, control: unknown, hint?: string, reset?: unknown) {
  return h('div', { class: 'pd-field' }, [
    h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: label }), reset ?? '']),
    control,
    hint ? h('p', { class: 'pd-hint', text: hint }) : '',
  ].filter(Boolean) as never)
}

/** 字段说明图标：说明不常驻行内，悬浮或点击聚焦时才浮出（对应 Vue 3 轨 的 button.pd-help） */
export const labelHelp = (tip: string) => h('button', {
  class: 'pd-help', type: 'button', 'data-tip': tip, 'aria-label': trG( 'controls.k32'),
})

/** 带说明图标的属性行：与 field() 同结构，差别只在说明挂图标而非常驻 .pd-hint 段落 */
export function fieldHelp(label: string, control: unknown, tip: string, reset?: unknown) {
  return h('div', { class: 'pd-field' }, [
    h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t' }, [label, labelHelp(tip)]), reset ?? '']),
    control,
  ])
}

/**
 * 「恢复默认值」按钮，与 Vue 3 轨的 property/ResetButton.vue 逐字同构。
 * 落点派生自 base[propKey]：判据一律 === 比出厂值，base 里取到 undefined 即「未设」，
 * 写回它天然等于删键。0 与 undefined 是两个状态，不得用 ?? / || 归并。
 * 外壳是全量重绘模型，灰/亮在构造时求值即可，不需要响应式。
 * 按钮不带任何文本子节点——属性搜索按 .pd-label 的 textContent 匹配，写字会污染命中。
 */
export function resetButton(o: {
  target: Record<string, any>
  base: Record<string, any>
  propKey: string
  /** 提示语数值：仅用于文案，不参与判定 */
  tipValue?: number | string
  tipUnit?: string
  /** 覆盖整条提示（单元格级固定用「跟随表格默认」，回落目标是该表自己的默认） */
  tipOverride?: string
  /** 覆盖写回通道：单元格组必须整选区恢复，不能让按钮只改当前展示的那一个 cell 对象 */
  write?: (value: any) => void
  /** 写回后的收尾（重绘 / 记历史）；不提供时只改对象 */
  onReset?: () => void
  /** 多选批量档：不显示"已改"脏点（判据取自单格会误导），但按钮恒可点，写回整选区 */
  force?: boolean
}) {
  const factory = o.base?.[o.propKey]
  const changed = o.target?.[o.propKey] !== factory
  const actionable = o.force === true || changed
  const baseTip = o.tipOverride ?? (o.tipValue === undefined
    ? trG( 'controls.k33')
    : trG( 'controls.k34', { v0: o.tipValue, v1: o.tipUnit ? ' ' + o.tipUnit : '' }))
  const tip = o.force ? trG( 'controls.k35', { v0: baseTip }) : baseTip
  return h('button', {
    type: 'button',
    class: `pd-reset-btn${changed && !o.force ? ' is-dirty' : ''}`,
    'data-tip': tip,
    'aria-label': tip,
    html: iconSvg('RotateCcw', 13),
    onClick: () => {
      if (!actionable) return
      if (o.write) o.write(factory)
      else o.target[o.propKey] = factory
      o.onReset?.()
    },
  })
}

/** 分节标题（对应 Vue 3 轨 的 h3.pd-divider） */
export const divider = (text: string) => h('h3', { class: 'pd-divider', text })

/** 颜色触发钮：预设色板面板（移植 Vue 3 轨的 PresetColorPicker.vue，面板实现见 shell/color-picker.ts）。
 * onPick 收到的 undefined 表示「清除颜色」：Vue 3 轨侧 emit '' 后由消费方归一化为未设置，
 * 本包在触发器层直接归一后透传，调用方 patch 即删除该颜色属性（签名保持 (v: string) 不变）。 */
export function colorTrigger(value: string | undefined, onPick: (v: string) => void, title = trG( 'controls.k36'), triggerClass?: string) {
  // 面板晚于绘制期构建，故在此固化实例 translator：点击时 renderT 已还原，现场读会退回全局 locale
  return colorPicker({ value, title, triggerClass, translator: renderT ?? globalT, onChange: v => onPick(v as string) })
}

/** 单选组（对应 Vue 3 轨 的 .pd-radio-group）；disabled 时整组不可编辑（如单元格有布局容器且无直接文本） */
export function radioGroup(name: string, options: { value: string; label: string }[], current: string, onChange: (v: string) => void, twoCol = false, disabled = false) {
  return h('div', {
    class: `pd-radio-group${twoCol ? ' pd-radio-group--2col' : ''}`,
    role: 'radiogroup',
  }, options.map(o => h('label', { class: 'pd-radio' }, [
    h('input', {
      type: 'radio', name, value: o.value, checked: current === o.value, disabled,
      onChange: () => onChange(o.value),
    }),
    h('span', { text: o.label }),
  ])))
}

/**
 * 裸下拉（无 label 包裹，用于 .border-style-row 这类横向控件行）。
 * 不能只靠 <option selected> 属性：happy-dom/部分内核在"首项未选中、第三项选中"时会回落到第二项，
 * 必须建真节点后显式 select.value = 当前值（与 selectField 同一套可靠赋值）。
 */
export function plainSelect(
  value: string, options: { value: string; label: string; disabled?: boolean }[],
  onChange: (v: string) => void, attrs: { className?: string; width?: string } = {},
) {
  const sel = document.createElement('select')
  sel.className = attrs.className ?? 'pd-select'
  if (attrs.width) sel.style.width = attrs.width
  for (const o of options) {
    const opt = document.createElement('option')
    opt.value = o.value
    opt.textContent = o.label
    if (o.disabled) opt.disabled = true
    sel.appendChild(opt)
  }
  sel.value = value
  if (!options.some(o => o.value === value)) sel.selectedIndex = -1
  sel.addEventListener('change', () => onChange(sel.value))
  return sel
}
