// 表格类属性分组：DOM 逐字对齐 Vue 3 轨的
// property/{TableRowGroup,TableCellGroup,TableSettingsGroup,PaginationGroup}.vue
// （样式由 scripts/gen-styles.mjs 从 canvas 派生，类名对不上样式就掉）。
// 矩阵/边框/合并等操作一律走 @worm-print-platform/core/designer 纯函数，
// 历史与重绘统一经 store.updateElement 收口（Vue 3 轨 侧靠 Vue 响应式，这里必须显式 emit）。
import { tr, trG } from './controls.js'
import { normalizeDataSourceValue, resolveDivPaginationMode } from '@worm-print-platform/core'
import type {
  BorderPreset, ElementOptions, MergeSameValueMode, RuntimeElement, TableCell, TableCellBorder,
  TableCellType, TableInsertPosition, TextAlign, TextFit, TableRow, TableRowType,
} from '@worm-print-platform/core/designer'
import {
  gridEditError, gridReplacesContent, gridHints, gridSettings, resizeGridRows, syncGridRows,
  applyBorderPreset, canMergeReason, cellFitCapMm, cellFitWidthMm, findMainCell, mergeCells,
  resolveBorderEdgeStates, resolveCellBorderDisplay, collectWritableCells, resolveCellGroupMode,
  resolveSharedCellType, resolveCellTextFit, setCellBorderEdge, setHeaderRepeat, setHeaderRepeatFrom,
  resolveHeaderRepeatRange, setFooterRepeat,
  BORDER_LINE_STYLES,
  DEFAULT_BORDER,
  MIN_ROW_HEIGHT_MM,
  setRowTypeRange, splitCells, imageFitOptions, resolveDesignImageSrc, barcodeBarWidthRecommendText, createDefaultOptions,
  CELL_BORDER_APPLY_HINT_KEY, CELL_BORDER_APPLY_HINT_MULTI_KEY, CELL_BORDER_APPLY_HINT_MIXED_KEY,
} from '@worm-print-platform/core/designer'
import { h } from '../core/h'
import type { El } from '../core/h'
import type { DesignerStore } from '../core/store'
import { applyTableInsert, commitTableOptions, nestedTablePath } from './table-actions'
export { commitTableOptions, nestedTablePath } from './table-actions'
import { colorTrigger, divider, fieldHelp, plainSelect, radioGroup, resetButton, stepper } from './controls'
import type { ShellCtx } from './controls'
import { renderFontSelect } from './font-select'
import { gateItem } from './property-search'
import { cropAnchorField } from './crop-anchor'
import { group, pdForm } from './prop-group'
import { cellLayoutRejectionReason } from './scope-reasons'

/** Common 的 stepper 没有「清空」通道：未设置以 0 呈现，提交时 0 回落 undefined（= 继承表格/全局默认） */
const optNum = (v: number | undefined): number => Number(v ?? 0)
const orUndef = (v: number): number | undefined => (v ? v : undefined)

/** Vue 3 轨的开关行是 input.pd-switch 本体（.pd-switch 样式作用在 input 上），不走 label 壳 */
function switchRow(label: string, checked: boolean, onCommit: (v: boolean) => void, title?: string, reset?: El, disabled?: boolean): El {
  return h('div', { class: 'pd-field' }, [
    h('span', { class: 'pd-label', ...(title ? { title } : {}) }, [h('span', { class: 'pd-label-t', text: label }), reset ?? ''].filter(Boolean)),
    h('input', {
      class: 'pd-switch', type: 'checkbox', checked,
      ...(disabled ? { disabled: true } : {}),
      onChange: (ev: Event) => onCommit((ev.target as HTMLInputElement).checked),
    }),
  ])
}

function selectRow(label: string, value: string, options: { value: string; label: string }[],
  onCommit: (v: string) => void, full = false, reset?: El): El {
  return h('div', { class: 'pd-field' }, [
    h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: label }), reset ?? ''].filter(Boolean)),
    h('select', {
      class: 'pd-select', ...(full ? { style: { width: '100%' } } : {}),
      onChange: (ev: Event) => onCommit((ev.target as HTMLSelectElement).value),
    }, options.map(o => h('option', { value: o.value, text: o.label, selected: o.value === value }))),
  ])
}

/** 与 selectRow 同构，但用 plainSelect 显式赋 value：首项是「多选」占位时，
 *  部分内核只靠 <option selected> 会回落到第二项，把占位错显示成第一个真值。 */
function selectRowPlain(label: string, value: string, options: { value: string; label: string; disabled?: boolean }[],
  onCommit: (v: string) => void, opts: { full?: boolean; reset?: El } = {}): El {
  return h('div', { class: 'pd-field' }, [
    h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: label }), opts.reset ?? ''].filter(Boolean)),
    plainSelect(value, options, onCommit, {
      className: 'pd-select',
      ...(opts.full ? { width: '100%' } : {}),
    }),
  ])
}

const hint = (text: string): El => h('p', { class: 'pd-hint', text })

/** 嵌套表格处于原子场景时的 i18n 提示（固定/非顶层容器，或普通非网格表格关闭分页） */
function nestedTableAtomicHint(ctx: ShellCtx, el: RuntimeElement): El | '' {
  const path = nestedTablePath(ctx.store, el)
  if (!path || path.steps.length === 0) return ''
  const parent = ctx.store.resolvePath({ rootId: path.rootId, steps: path.steps.slice(0, -1) })?.element
  const topLevelDynamic = path.steps.length === 1
    && parent?.printElementType?.type === 'div'
    && resolveDivPaginationMode(parent.options.paginationMode) === 'dynamic'
  const isGrid = (el.options.tableRows ?? []).some(row => row.type === 'grid')
  const atomicByTable = !isGrid && (el.options.tablePagination as { enabled?: boolean } | undefined)?.enabled === false
  return !topLevelDynamic || atomicByTable ? hint(tr(ctx, 'nested-table.atomic-hint')) : ''
}

/** 下拉项声明：语言包 key 在渲染时才解析，避免模块加载时冻结为单一语言 */
interface KeyedOption {
  value: string
  labelKey?: string
  label?: string
  disabled?: boolean
}

/** 把声明项按当前实例语言解析为下拉控件所需结构 */
function localize(options: KeyedOption[], ctx: ShellCtx): { value: string; label: string; disabled?: boolean }[] {
  return options.map(o => ({
    value: o.value,
    label: o.labelKey ? tr(ctx, o.labelKey) : (o.label ?? o.value),
    ...(o.disabled ? { disabled: true } : {}),
  }))
}

const HEADER_REPEAT_TIP_KEY = 'tableProps.k330'

const ROW_TYPE_OPTIONS: KeyedOption[] = [
  { value: 'header', labelKey: 'tableProps.k331' },
  { value: 'data', labelKey: 'tableProps.k332' },
  { value: 'subtotal', labelKey: 'tableProps.k333' },
  { value: 'summary', labelKey: 'tableProps.k334' },
  { value: 'footer', labelKey: 'tableProps.k450' },
  { value: 'grid', labelKey: 'grid.row' },
]

const BARCODE_TYPE_OPTIONS: KeyedOption[] = [
  { value: 'CODE128', labelKey: 'tableProps.k335' },
  { value: 'EAN13', labelKey: 'tableProps.k336' },
  { value: 'EAN8', label: 'EAN8' },
  { value: 'UPC', label: 'UPC' },
  { value: 'CODE39', label: 'CODE39' },
  { value: 'ITF14', label: 'ITF14' },
]

const QR_LEVEL_OPTIONS: KeyedOption[] = [
  { value: 'L', labelKey: 'tableProps.k337' },
  { value: 'M', labelKey: 'tableProps.k338' },
  { value: 'Q', label: 'Q' },
  { value: 'H', labelKey: 'tableProps.k339' },
]

const TEXT_FIT_OPTIONS: KeyedOption[] = [
  { value: 'clip', labelKey: 'tableProps.k340' },
  { value: 'shrink', labelKey: 'tableProps.k341' },
  { value: 'autoHeight', labelKey: 'tableProps.k342' },
]

/** 多选占位项：禁用且用哨兵值，避免和「不指定/默认」这类真实空值撞车 */
const MULTI_OPTION: KeyedOption = { value: '__multi__', labelKey: 'tableProps.k343', disabled: true }

/** 行属性：行类型（多行选区批量应用） / 行高 / 表头每页重复（作用于整个表头区） */
export function tableRowGroup(ctx: ShellCtx, el: RuntimeElement): El {
  const s = ctx.store
  const sel = s.tableSelection
  const rows: TableRow[] = el.options.tableRows ?? []
  const row = sel ? rows[sel.r1] : undefined
  if (!sel || !row) return group(ctx, 'table-row', tr(ctx, 'tableProps.k344'), 'Grid', [])

  const commit = (patch: Partial<ElementOptions>) => commitTableOptions(ctx, el, patch)
  const multi = sel.r1 !== sel.r2
  const selected = rows.slice(sel.r1, sel.r2 + 1)
  const sameType = selected.length > 0 && selected.every(r => r.type === selected[0]!.type)
  // 多行选区：类型下拉以禁用的「多选」占位，各行一致时显示该类型
  const typeValue = multi ? (sameType ? selected[0]!.type : '__multi__') : row.type
  const typeOptions = localize(multi
    ? [MULTI_OPTION, ...ROW_TYPE_OPTIONS.map(o => (o.value === 'data' ? { ...o, disabled: true } : o))]
    : ROW_TYPE_OPTIONS, ctx)
  // 重复开关按块级语义：单行/多行均按表头有效区间聚合回显
  const blockType = multi ? (sameType ? selected[0]!.type : null) : row.type
  const headerRepeat = blockType === 'header' ? resolveHeaderRepeatRange(rows) : null
  let headerCount = 0
  if (blockType === 'header') {
    while (headerCount < rows.length && rows[headerCount]!.type === 'header') headerCount++
  }
  // 先改草稿再提交：updateElement 内才记历史，直接改当前 rows 会让 undo 快照已是新值
  const commitRows = (mutate: (draft: TableRow[]) => void) => {
    const draft = JSON.parse(JSON.stringify(rows)) as TableRow[]
    mutate(draft)
    commit({ tableRows: draft })
  }
  const headerRepeatFields: El[] = headerRepeat
    ? [
        switchRow(tr(ctx, 'tableProps.k348'), headerRepeat.count > 0, (v) => {
          commitRows((draft) => {
            if (v) setHeaderRepeatFrom(draft, sel.r1)
            else setHeaderRepeat(draft, false)
          })
        }, tr(ctx, HEADER_REPEAT_TIP_KEY)),
        ...(headerRepeat.count > 0 && headerCount > 1
          ? [
              selectRowPlain(
                tr(ctx, 'tableProps.k453'),
                String(headerRepeat.start),
                Array.from({ length: headerCount }, (_, i) => ({
                  value: String(i),
                  label: i === headerCount - 1
                    ? tr(ctx, 'tableProps.k454', { v0: i + 1 })
                    : tr(ctx, 'tableProps.k455', { v0: i + 1, v1: headerCount }),
                })),
                (v) => {
                  commitRows(draft => { setHeaderRepeatFrom(draft, Number(v)) })
                },
                { full: true },
              ),
            ]
          : []),
        hint(headerRepeat.count === 0
          ? tr(ctx, 'tableProps.k458')
          : headerRepeat.count === 1
            ? tr(ctx, 'tableProps.k456', { v0: headerRepeat.start + 1 })
            : tr(ctx, 'tableProps.k457', {
                v0: headerRepeat.start + 1,
                v1: headerRepeat.start + headerRepeat.count,
              })),
      ]
    : []

  const commitType = (v: string) => {
    if (v === MULTI_OPTION.value) return
    const type = v as TableRowType
    // 批量原子校验：任一行不合法整批不生效
    const draft = JSON.parse(JSON.stringify(rows)) as TableRow[]
    const err = setRowTypeRange(draft, sel.r1, sel.r2, type)
      ?? gridEditError({ ...el.options, tableRows: draft })
    if (err) { window.alert(err); return }
    if (type === 'grid' && gridReplacesContent({ ...el.options, tableRows: draft }) && !window.confirm(tr(ctx, 'grid.replace'))) {
      ctx.repaint()
      return
    }
    // 与表格菜单 executeMatrix 同口径：先记历史再写真实行，undo 才能回到改前快照
    s.recordHistory()
    syncGridRows({ ...el.options, tableRows: draft })
    commitTableOptions(ctx, el, { tableRows: draft }, false)
  }

  return group(ctx, 'table-row', tr(ctx, 'tableProps.k345'), 'Grid', [
    pdForm([
      // 多行时首项是禁用占位，必须用 plainSelect 显式赋 value，避免显示错项
      selectRowPlain(tr(ctx, 'tableProps.k346'), typeValue, typeOptions, commitType, { full: true }),
      // 行高是逐行属性：多行选区不提供批量行高，隐藏避免误以为作用于整段
      multi ? '' : h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label', text: tr(ctx, 'tableProps.k347') }),
        stepper({
          value: row.height, min: MIN_ROW_HEIGHT_MM, max: 100, step: 0.5,
          onCommit: (v) => commit({ tableRows: rows.map(r => r === row ? { ...r, height: v } : r) }),
        }),
      ]),
      ...headerRepeatFields,
      blockType === 'footer'
        // 表脚是整块原子：开关状态取整块（任一脚行开启即视为开启），与 countRepeatFooter 同口径
        ? switchRow(tr(ctx, 'tableProps.k451'), rows.some(r => r.type === 'footer' && r.repeatOnPage === true), (v) => {
          commitRows(draft => { setFooterRepeat(draft, v) })
        }, tr(ctx, 'tableProps.k452'))
        : '',
    ].filter(Boolean) as El[]),
  ])
}

function gridFields(ctx: ShellCtx, el: RuntimeElement): El[] {
  const o = el.options
  const { rows, prefix, columns, group, fixed, limit } = gridSettings(o)
  if (!rows.length) return []
  const change = (patch: Partial<ElementOptions>, count?: number) => {
    const tableRows = JSON.parse(JSON.stringify(o.tableRows)) as TableRow[]
    if (count !== undefined) resizeGridRows(tableRows, count)
    const next = { ...o, ...patch, tableRows }
    const error = gridEditError(next)
    if (error) { window.alert(error); ctx.repaint(); return }
    if (gridReplacesContent(next) && !window.confirm(tr(ctx, 'grid.replace'))) { ctx.repaint(); return }
    syncGridRows(next)
    if (count !== undefined) ctx.store.tableSelection = null
    commitTableOptions(ctx, el, { ...patch, tableRows })
  }
  const number = (key: string, value: number, min: number, max: number, onCommit: (v: number) => void) =>
    h('div', { class: 'pd-field' }, [
      h('span', { class: 'pd-label', text: tr(ctx, key) }),
      stepper({ value, min, max, onCommit }),
    ])
  return [
    selectRow(tr(ctx, 'grid.mode'), fixed ? 'fixed' : 'dynamic', [
      { value: 'fixed', label: tr(ctx, 'grid.fixed') },
      { value: 'dynamic', label: tr(ctx, 'grid.dynamic') },
    ], mode => {
      if (mode === 'dynamic') {
        if (rows.length > 1 && !window.confirm(tr(ctx, 'grid.confirm'))) { ctx.repaint(); return }
        change({ tableGridMode: 'dynamic', tableGridRowsPerPage: o.tableGridRowsPerPage ?? limit }, 1)
      } else change({ tableGridMode: 'fixed' })
    }, true),
    number(fixed ? 'grid.rows' : 'grid.limit', limit, 1, 1000,
      count => fixed ? change({}, count) : change({ tableGridRowsPerPage: count })),
    number('grid.prefix', prefix, 0, columns - group, v => change({ tableGridPrefixColumns: v })),
    number('grid.group', group, 1, columns - prefix, v => change({ tableGridCellsPerRecord: v })),
    switchRow(tr(ctx, 'grid.span'), group === 1 && !!o.tableGridAllowSpan,
      v => change({ tableGridAllowSpan: v }), tr(ctx, 'grid.span-ignored'), undefined, group !== 1),
    hint(tr(ctx, 'grid.sync')),
    ...gridHints(o).map(code => hint(tr(ctx, code))),
  ]
}

/** 列表数据源选择行：顶层表格与嵌套表格共用，统一通过表达式弹框选择全路径字段 */
function tableDataSourceRow(ctx: ShellCtx, el: RuntimeElement): El {
  const raw = typeof el.options.dataSource === 'string' ? el.options.dataSource : ''
  const display = normalizeDataSourceValue(raw)
  const open = () => ctx.fire('open-expression', {
    elementId: el.id,
    targetPath: 'options.dataSource',
    value: display,
    fieldOnly: true,
    writePath: nestedTablePath(ctx.store, el) ?? undefined,
  })
  return gateItem(ctx, 'ct-table-source', h('div', { class: 'pd-field' }, [
    h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'tableProps.k350') })]),
    h('div', { class: 'pd-expression-picker' }, [
      h('input', {
        class: 'pd-input', type: 'text', value: display,
        dataset: { focusKey: 'table:options.dataSource' },
        placeholder: tr(ctx, 'binding.k10'),
        onChange: (ev: Event) => commitTableOptions(ctx, el, {
          dataSource: normalizeDataSourceValue((ev.target as HTMLInputElement).value) || undefined,
        }),
        onDblclick: open,
      }),
      h('button', {
        type: 'button', class: 'pd-button small', text: tr(ctx, 'binding.k12'), onClick: open,
      }),
    ]),
  ]))
}

/** 作用域内嵌套表格只暴露列表数据源；行/列/单元格/分页等结构分组仍在作用域外提供 */
export function tableDataSourceGroup(ctx: ShellCtx, el: RuntimeElement): El {
  return group(ctx, 'table-settings', tr(ctx, 'tableProps.k349'), 'Grid', [
    pdForm([tableDataSourceRow(ctx, el)]),
  ])
}

/** 表格设置：列表数据源、表格级默认样式、逐列列宽 */
/** 插入位置按钮文案键：与 planTableInsert 的 10 个位置语义一一对应 */
const INSERT_POSITION_KEYS: Record<TableInsertPosition, string> = {
  'row-first-before': 'tableProps.insertRowFirstBefore',
  'row-first-after': 'tableProps.insertRowFirstAfter',
  'row-last-after': 'tableProps.insertRowLastAfter',
  'row-above': 'tableProps.insertRowAbove',
  'row-below': 'tableProps.insertRowBelow',
  'col-first-before': 'tableProps.insertColFirstBefore',
  'col-first-after': 'tableProps.insertColFirstAfter',
  'col-last-after': 'tableProps.insertColLastAfter',
  'col-left': 'tableProps.insertColLeft',
  'col-right': 'tableProps.insertColRight',
}

/** 行与列：无需右键菜单即可插入首行/末行与首列/末列，有本表单元格选区时追加相对位置 */
export function tableStructureGroup(ctx: ShellCtx, el: RuntimeElement): El {
  const unavailable = !(el.options.tableRows ?? []).length || !(el.options.tableColWidths ?? []).length
  const relative = ctx.store.tableSelection?.elementId === el.id
  const insertBtn = (position: TableInsertPosition): El => h('button', {
    class: 'pd-button small',
    type: 'button',
    ...(unavailable ? { disabled: true, title: tr(ctx, 'tableProps.insertUnavailable') } : {}),
    dataset: { tableInsert: position },
    onClick: () => applyTableInsert(ctx, el, position),
    text: tr(ctx, INSERT_POSITION_KEYS[position]),
  })
  const insertField = (
    labelKey: string, itemKey: string, absolute: TableInsertPosition[], relativePositions: TableInsertPosition[],
  ): El => gateItem(ctx, itemKey, h('div', { class: 'pd-field' }, [
    h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, labelKey) })]),
    h('div', { class: 'pd-button-group' }, absolute.map(insertBtn)),
    ...(relative ? [h('div', { class: 'pd-button-group' }, relativePositions.map(insertBtn))] : []),
  ]))
  return group(ctx, 'table-structure', tr(ctx, 'tableProps.rowColGroup'), 'Grid', [
    pdForm([
      insertField('tableProps.insertRow', 'ct-table-insert-row',
        ['row-first-before', 'row-first-after', 'row-last-after'], ['row-above', 'row-below']),
      insertField('tableProps.insertCol', 'ct-table-insert-col',
        ['col-first-before', 'col-first-after', 'col-last-after'], ['col-left', 'col-right']),
    ]),
  ])
}

export function tableSettingsGroup(ctx: ShellCtx, el: RuntimeElement): El {
  const s = ctx.store
  const o = el.options
  const commit = (patch: Partial<ElementOptions>) => commitTableOptions(ctx, el, patch)
  const widths = o.tableColWidths ?? []
  /** 页面打印范围宽度（mm）：与 shell/table.ts 的列宽拖拽同一上限口径 */
  const maxTableWidth = s.paperSize.width - s.templateData.margins.left - s.templateData.margins.right

  /** 表格级默认的出厂值就是新建表格时被写上的那组字面值：删键会让 matrixCellStyle 的判空跳过整条声明、
   *  落进 CSS 继承从而改变出纸，所以这三项必须写回字面值而非删键——与元素级同一条派生规则自动覆盖。 */
  const TABLE_FACTORY = createDefaultOptions('table') as Record<string, any>
  const tableReset = (key: string): El => resetButton({
    target: o as Record<string, any>, base: TABLE_FACTORY, propKey: key,
    write: () => commit({ [key]: TABLE_FACTORY[key] } as never),
  })

  return group(ctx, 'table-settings', tr(ctx, 'tableProps.k349'), 'Grid', [
    pdForm([
      ...gridFields(ctx, el),
      tableDataSourceRow(ctx, el),
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'tableProps.k351') }), tableReset('tableDefaultFontFamily')]),
        renderFontSelect({
          id: 'table-default-font',
          state: ctx.state,
          fonts: ctx.host.fonts,
          value: o.tableDefaultFontFamily,
          placeholder: tr(ctx, 'tableProps.k352'),
          onChange: v => commit({ tableDefaultFontFamily: v || undefined }),
        }),
      ]),
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'tableProps.k353') }), tableReset('tableDefaultFontSize')]),
        stepper({
          value: optNum(o.tableDefaultFontSize), min: 0, max: 72, placeholder: tr(ctx, 'tableProps.k354'),
          onCommit: (v) => commit({ tableDefaultFontSize: orUndef(v) }),
        }),
      ]),
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'tableProps.k355') }), tableReset('tableDefaultColor')]),
        colorTrigger(o.tableDefaultColor, v => commit({ tableDefaultColor: v }), tr(ctx, 'tableProps.k356')),
      ]),
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'tableProps.k357') }), tableReset('tableDefaultPadding')]),
        stepper({
          value: optNum(o.tableDefaultPadding), min: 0, max: 10, step: 0.5, placeholder: tr(ctx, 'tableProps.k358'),
          onCommit: (v) => commit({ tableDefaultPadding: orUndef(v) }),
        }),
      ]),
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label', text: tr(ctx, 'tableProps.k359') }),
        ...widths.map((w, i) => h('div', { class: 'col-width-row' }, [
          h('span', { style: { width: '60px' }, text: tr(ctx, 'tableProps.k360', { v0: i + 1 }) }),
          stepper({
            value: w, min: 5, max: 200,
            onCommit: (v) => {
              const othersW = widths.reduce((sum, cw, idx) => (idx === i ? sum : sum + cw), 0)
              if (othersW + v > maxTableWidth) {
                const clamped = Math.max(5, Math.round((maxTableWidth - othersW) * 10) / 10)
                window.alert(tr(ctx, 'tableProps.k361', { v0: maxTableWidth, v1: i + 1, v2: clamped }))
                widths[i] = clamped
              } else {
                widths[i] = v
              }
              commit({ tableColWidths: widths })
            },
          }),
        ])),
      ]),
      // 网格表格不渲染分页配置分组，原子提示挂到表格设置分组
      (o.tableRows ?? []).some(row => row.type === 'grid')
        ? nestedTableAtomicHint(ctx, el) : '',
    ]),
  ])
}

/** 分页配置：表格元素只有「启用分页」，非表格元素为「参与分页 / 与下元素同页」 */
export function paginationGroup(ctx: ShellCtx, el: RuntimeElement): El {
  const o = el.options
  const isTable = el.printElementType.type === 'table'
  const patch = (p: Partial<ElementOptions>) => commitTableOptions(ctx, el, p)
  const items: El[] = []
  if (isTable) {
    items.push(gateItem(ctx, 'pg-enabled', switchRow(tr(ctx, 'tableProps.k362'), o.tablePagination?.enabled ?? true,
      v => patch({ tablePagination: { enabled: v } }))))
  } else {
    const pageable = o.pagination?.pageable ?? true
    const keepWithNext = o.pagination?.keepWithNext ?? false
    items.push(gateItem(ctx, 'pg-pageable', switchRow(tr(ctx, 'tableProps.k363'), pageable,
      v => patch({ pagination: { pageable: v, keepWithNext } }))))
    items.push(gateItem(ctx, 'pg-keep-with-next', switchRow(tr(ctx, 'tableProps.k364'), keepWithNext,
      v => patch({ pagination: { pageable, keepWithNext: v } }))))
  }
  const atomicHint = isTable ? nestedTableAtomicHint(ctx, el) : ''
  return group(ctx, 'pagination', tr(ctx, 'tableProps.k365'), 'Document', [pdForm(items), atomicHint], false)
}

/** 单元格台的本选区草稿（Common 每次重绘重建 DOM，只能按 store 存）：
 *  - border：三行待应用规格（单选初值取自选区，多选落缺省档）
 *  - values：多选批写过的值（控件显示它；不是任何一格的回显）
 *  - edges：多选点过的单边（不取选区三态）
 *  换选区即整份作废——连切回原选区也不复活，与画布 TableCellGroup 的 watch 归零同语义。 */
interface CellGroupDraft {
  key: string
  border: Partial<TableCellBorder>
  values: Partial<TableCell>
  edges: Partial<Record<'top' | 'right' | 'bottom' | 'left', boolean>>
}
const cellGroupDrafts = new WeakMap<DesignerStore, CellGroupDraft>()

const BORDER_EDGES: { value: 'top' | 'right' | 'bottom' | 'left'; labelKey: string }[] = [
  { value: 'top', labelKey: 'tableProps.k366' }, { value: 'right', labelKey: 'tableProps.k367' },
  { value: 'bottom', labelKey: 'tableProps.k368' }, { value: 'left', labelKey: 'tableProps.k369' },
]

/** 单元格：内容类型与码制 / 内容表达式 / 样式 / 边框 / 合并拆分（作用于整个选区） */
export function tableCellGroup(ctx: ShellCtx, el: RuntimeElement): El {
  const s = ctx.store
  const sel = s.tableSelection
  const rows: TableRow[] = el.options.tableRows ?? []
  if (!sel) return group(ctx, 'table-cell', tr(ctx, 'tableProps.k370'), 'Menu', [])
  const main = findMainCell(rows, sel.r1, sel.c1)
  const cell0 = rows[main.r]?.cells[main.c]
  if (!cell0) return group(ctx, 'table-cell', tr(ctx, 'tableProps.k371'), 'Menu', [])

  const writableCells = (): TableCell[] => collectWritableCells(rows, sel)
  /** 单/多选：可写格=1 才回显单格配置；跨行/跨列的合并格仍算单选 */
  const groupMode = resolveCellGroupMode(rows, sel)
  const cellCount = groupMode.count
  const isMulti = groupMode.mode === 'multi'
  const selectionKey = `${el.id}:${sel.r1}:${sel.c1}:${sel.r2}:${sel.c2}`
  const stored = cellGroupDrafts.get(s)
  const groupDraft: CellGroupDraft = stored?.key === selectionKey
    ? stored
    : { key: selectionKey, border: {}, values: {}, edges: {} }
  if (stored?.key !== selectionKey) cellGroupDrafts.set(s, groupDraft)
  /** 只更新草稿（不重绘）：调用方随后会 store.emit 的场合用 */
  const rememberDraft = (patch: Partial<CellGroupDraft>) => {
    cellGroupDrafts.set(s, {
      key: selectionKey,
      border: patch.border ?? groupDraft.border,
      values: patch.values ?? groupDraft.values,
      edges: patch.edges ?? groupDraft.edges,
    })
  }
  const setBorderPatch = <K extends keyof TableCellBorder>(key: K, value: TableCellBorder[K]) => {
    rememberDraft({ border: { ...groupDraft.border, [key]: value } })
    ctx.repaint()
  }
  const write = (fn: (c: TableCell) => void, patch?: Partial<TableCell>) => {
    s.recordHistory()
    writableCells().forEach(fn)
    if (isMulti && patch) rememberDraft({ values: { ...groupDraft.values, ...patch } })
    commitTableOptions(ctx, el, { tableRows: rows }, false)
  }
  /** 单键批写：多选下同时更新草稿，避免写完整组控件弹回「多选」 */
  const writeField = (key: keyof TableCell, value: unknown) => {
    write(c => { (c as Record<string, any>)[key] = value }, { [key]: value })
  }
  /** 显示取值：单选取该格真实值；多选只取本次批写草稿 */
  const val = <K extends keyof TableCell>(key: K): TableCell[K] | undefined =>
    isMulti ? (groupDraft.values as Partial<TableCell>)[key] : cell0[key]
  const hasDraft = (key: keyof TableCell): boolean => isMulti && key in groupDraft.values

  /** 三行的待应用规格：单选取自选区真实边框；多选不回显单格，只用缺省档 + 本次草稿 */
  const cellBorderDisplay = isMulti
    ? { width: undefined, style: undefined, color: undefined }
    : resolveCellBorderDisplay(rows, sel)
  /** 单选格四边是否至少有一条边：没有边时三行显示「无 / 0」，而不是缺省档 */
  const hasBorderEdges = !isMulti && writableCells()
    .some(c => !!c.borders && !!(c.borders.top || c.borders.right || c.borders.bottom || c.borders.left))
  const noBorder = !isMulti && !hasBorderEdges
  const draft: TableCellBorder = {
    width: noBorder ? 0 : (typeof cellBorderDisplay.width === 'number' ? cellBorderDisplay.width : DEFAULT_BORDER.width),
    style: (noBorder
      ? 'none'
      : (typeof cellBorderDisplay.style === 'string' && cellBorderDisplay.style !== 'mixed'
        ? cellBorderDisplay.style : DEFAULT_BORDER.style)) as TableCellBorder['style'],
    color: (typeof cellBorderDisplay.color === 'string' && cellBorderDisplay.color !== 'mixed'
      ? cellBorderDisplay.color : DEFAULT_BORDER.color),
    ...groupDraft.border,
  }
  /** 单格四边规格不一致（mixed）且用户尚未改该项：界面显示「混合」，批写仍按缺省档 */
  const BORDER_MIXED_VALUE = '__mixed__'
  const borderMixed = {
    style: !isMulti && cellBorderDisplay.style === 'mixed',
    width: !isMulti && cellBorderDisplay.width === 'mixed',
    color: !isMulti && cellBorderDisplay.color === 'mixed',
  }
  const styleMixed = borderMixed.style && !('style' in groupDraft.border)
  const widthMixed = borderMixed.width && !('width' in groupDraft.border)
  const colorMixed = borderMixed.color && !('color' in groupDraft.border)
  const mixedActiveAny = styleMixed || widthMixed || colorMixed
  const borderStyleDisplay = styleMixed ? BORDER_MIXED_VALUE : draft.style
  const borderWidthDisplay = widthMixed ? undefined : draft.width
  const borderColorDisplay = colorMixed ? undefined : draft.color
  /** 线型切换：无边框格选非无线型时补缺省宽度；选无且本来无框则宽度归零 */
  const setBorderStyle = (v: TableCellBorder['style']) => {
    const next: Partial<TableCellBorder> = { style: v }
    if (v !== 'none' && borderWidthDisplay === 0) next.width = DEFAULT_BORDER.width
    else if (v === 'none' && !hasBorderEdges) next.width = 0
    rememberDraft({ border: { ...groupDraft.border, ...next } })
    ctx.repaint()
  }
  const currentBorder = (): TableCellBorder => ({ ...draft })
  /** 单选：边位状态由选区真实边框派生；多选不回显，只认本次点过的边 */
  const edgeStates = isMulti
    ? BORDER_EDGES.reduce((acc, e) => {
      acc[e.value] = groupDraft.edges[e.value] ? 'on' : 'off'
      return acc
    }, {} as Record<'top' | 'right' | 'bottom' | 'left', 'on' | 'off' | 'mixed'>)
    : resolveBorderEdgeStates(writableCells().map(c => c.borders))

  const sharedType = isMulti
    ? ('cellType' in groupDraft.values ? (groupDraft.values.cellType ?? 'text') : resolveSharedCellType(rows, sel))
    : (cell0.cellType ?? 'text')
  const isBarcodeCell = sharedType === 'barcode'
  const isQrcodeCell = sharedType === 'qrcode'
  const isImageCell = sharedType === 'image'
  const isTextCell = sharedType === 'text'
  const dotAligned = isBarcodeCell && !!val('printerDpi')
  /** 条宽推荐段：只在填了分辨率时出现，只给参考不回写值（与画布单元格台共用 core 文案） */
  const barWidthRec = barcodeBarWidthRecommendText(val('printerDpi'), val('barWidth'), ctx.t ?? trG)
  const cellTextFit = isMulti ? groupDraft.values.textFit : resolveCellTextFit(cell0)
  const cellTypeCurrent = isMulti
    ? ('cellType' in groupDraft.values ? (groupDraft.values.cellType ?? 'text') : '')
    : (cell0.cellType || 'text')
  const withMulti = (options: KeyedOption[]) =>
    localize(isMulti ? [MULTI_OPTION, ...options] : options, ctx)
  const multiPlaceholder = (single: string): string => (isMulti ? tr(ctx, 'tableProps.k372') : single)
  /** 数值：多选只认批写草稿（未写过留空），单选沿用原口径 */
  const numValue = (key: keyof TableCell, single: number | undefined): number | undefined =>
    isMulti ? ((groupDraft.values as Record<string, any>)[key] as number | undefined) : single
  const barcodeTypeValue = isMulti ? (val('barcodeType') ?? '__multi__') : (cell0.barcodeType || 'CODE128')
  const printerDpiValue = isMulti
    ? (hasDraft('printerDpi') ? (val('printerDpi') ? String(val('printerDpi')) : '') : '__multi__')
    : (cell0.printerDpi ? String(cell0.printerDpi) : '')
  const qrCodeLevelValue = isMulti ? (val('qrCodeLevel') ?? '__multi__') : (cell0.qrCodeLevel || 'M')
  const fitValue = isMulti ? (val('fit') ?? '__multi__') : (cell0.fit || 'contain')
  const textFitValue: string = cellTextFit ?? '__multi__'
  const grid = gridSettings(el.options)
  const gridCell = rows[main.r]?.type === 'grid'
  const mergeReason = canMergeReason(rows, sel, grid.prefix)
  /** 按值合并仅对数据行模板格有意义：选区覆盖行全为 data 才可用（多选跨行类型不一致时禁用） */
  let mergeSameValueEnabled = true
  for (let r = sel.r1; r <= sel.r2; r++) {
    if (rows[r]?.type === 'grid' && sel.c2 < grid.prefix) continue
    if (rows[r]?.type !== 'data') { mergeSameValueEnabled = false; break }
  }
  const mergeSameValueReason = mergeSameValueEnabled ? '' : tr(ctx, 'tableProps.k373')
  const mergeSameValueOn = isMulti
    ? groupDraft.values.mergeSameValue === true
    : cell0.mergeSameValue === true
  const mergeSameValueMode: MergeSameValueMode =
    (isMulti ? groupDraft.values.mergeSameValueMode : cell0.mergeSameValueMode) === 'hideDuplicate'
      ? 'hideDuplicate'
      : 'merge'
  const mergeSameValueReset = resetButton({
    target: {
      ...(cell0.mergeSameValue !== undefined || cell0.mergeSameValueMode !== undefined
        ? { mergeSameValue: true }
        : {}),
    },
    base: {},
    propKey: 'mergeSameValue',
    tipOverride: tr(ctx, 'tableProps.k374'),
    force: isMulti,
    write: () => write(
      c => { c.mergeSameValue = undefined; c.mergeSameValueMode = undefined },
      { mergeSameValue: undefined, mergeSameValueMode: undefined },
    ),
  })
  let canSplit = false
  let hasNestedChildren = false
  let hasLayoutContainer = false
  for (let r = sel.r1; r <= sel.r2; r++) {
    for (let c = sel.c1; c <= sel.c2; c++) {
      const cell = rows[r]?.cells[c]
      if (cell?.children?.length) hasNestedChildren = true
      if ((cell?.children ?? []).some(ch => String((ch as RuntimeElement)?.printElementType?.type ?? '') === 'div')) hasLayoutContainer = true
      if (cell && !cell.merged && ((cell.rowspan ?? 1) > 1 || (cell.colspan ?? 1) > 1)) canSplit = true
    }
  }
  // 单元格有布局容器时，容器内整体对齐在容器属性台；无直接文本时单元格对齐控件没有作用对象，置灰。
  const cellHasDirectText = String(isMulti ? (val('formatter') ?? '') : (cell0.formatter ?? '')).trim() !== ''
  const cellAlignDisabled = hasLayoutContainer && !cellHasDirectText
  const cellAlignHint = hasLayoutContainer
    ? tr(ctx, 'tableProps.cellAlignUseContainer') + (cellHasDirectText ? '' : ` ${tr(ctx, 'tableProps.cellAlignNoText')}`)
    : ''
  // 方案 1 主入口 / 方案 2 次级入口：单元格路径从选区推导，空单元格同样可用
  const cellPath = s.selectedTableCellPath()
  const addRejection = cellPath ? s.cellLayoutAddRejection(cellPath) : null
  const addReason = isMulti
    ? { key: 'canvas.scopeMultiCell' }
    : addRejection
      ? cellLayoutRejectionReason(addRejection)
      : !cellPath
        ? { key: 'canvas.scopeInvalidTarget' }
        : null
  const enterReason = isMulti
    ? { key: 'canvas.scopeMultiCell' }
    : !cellPath
      ? { key: 'canvas.scopeInvalidTarget' }
      : addRejection === 'locked' || addRejection === 'merged'
        ? cellLayoutRejectionReason(addRejection)
        : !s.canEnterScope(cellPath)
          ? { key: 'canvas.scopeInvalidTarget' }
          : null
  const fireOrReason = (reason: { key: string; params?: Record<string, string | number> } | null, action: string): void => {
    if (reason) { ctx.fire('scope-notice', reason); return }
    if (cellPath) ctx.fire(action, cellPath)
  }
  const cellLayoutActions = h('div', { class: 'cell-layout-actions' }, [
    h('button', {
      type: 'button', class: 'pd-button small primary',
      dataset: { addCellLayout: '' },
      'aria-disabled': addReason ? 'true' : 'false',
      title: addReason ? tr(ctx, addReason.key, addReason.params) : '',
      onClick: () => fireOrReason(addReason, 'cell-add-layout-container'),
    }, [tr(ctx, 'propertyPanel.addFirstLayoutContainer')]),
    h('button', {
      type: 'button', class: 'pd-button small scope-enter-btn',
      dataset: { scopeEnterCell: '' },
      'aria-disabled': enterReason ? 'true' : 'false',
      title: enterReason ? tr(ctx, enterReason.key, enterReason.params) : '',
      onClick: () => fireOrReason(enterReason, 'cell-enter-layout'),
    }, [tr(ctx, 'propertyPanel.scopeEnterCell')]),
  ])

  const numField = (label: string, value: number | undefined, key: keyof TableCell,
    opts: { min?: number; max?: number; step?: number; placeholder?: string } = {}, reset?: El): El => h('div', { class: 'pd-field' }, [
    h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: label }), reset ?? ''].filter(Boolean)),
    stepper({ value, ...opts, onCommit: v => writeField(key, orUndef(v)) }),
  ])

  /** 单元格出厂态即「未设」：base 传空对象 ⇒ 落点恒为 undefined，删键后回落到该表自己的表级默认。
   *  写回必须走整选区 write（resetButton 给了 write 就不再直改 target）；提示整组不带数字——
   *  回落目标是作者可改的表级默认，写死数字就是假承诺。多选时按钮恒可点、不显示单格脏点。 */
  const CELL_TIP = tr(ctx, 'tableProps.k374')
  const cellReset = (key: string): El => resetButton({
    target: cell0 as Record<string, any>, base: {}, propKey: key, tipOverride: CELL_TIP, force: isMulti,
    // 走 writeField 而非 write：多选时要同时清掉批写草稿，否则控件会继续显示重置前的值
    write: () => writeField(key as keyof TableCell, undefined),
  })

  /** 单元格内容盒近似：列宽合计 × 行高合计（与 Vue 3 轨同口径，只用于判哪一轴能挪） */
  // 剪裁盒尺寸取「可用内容框」：与出纸钉盒同一口径（扣内边距与塌陷边框），报原始行列和会让可挪量虚高
  const cellPad = el.options.tableDefaultPadding ?? 1
  const cellBox = {
    width: cellFitWidthMm(el.options.tableColWidths ?? [], main.c, cell0, cellPad),
    height: cellFitCapMm(rows, main.r, cell0, cellPad),
  }

  return group(ctx, 'table-cell', tr(ctx, 'tableProps.k375'), 'Menu', [
    pdForm([
      cellLayoutActions,
      isMulti ? hint(tr(ctx, 'tableProps.k376', { v0: cellCount })) : '',
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label', text: tr(ctx, 'tableProps.k377') }),
        radioGroup('cell-type', [
          { value: 'text', label: tr(ctx, 'tableProps.k378') }, { value: 'barcode', label: tr(ctx, 'tableProps.k379') },
          { value: 'qrcode', label: tr(ctx, 'tableProps.k380') }, { value: 'image', label: tr(ctx, 'tableProps.k381') },
        ], cellTypeCurrent, (v) => {
          const type = v === 'text' ? undefined : (v as TableCellType)
          const patch: Partial<TableCell> = { cellType: v as TableCellType }
          if (v !== 'barcode') Object.assign(patch, {
            barcodeType: undefined, showBarcodeText: undefined, printerDpi: undefined,
            barQuietZone: undefined, barHeight: undefined,
          })
          if (v !== 'qrcode') Object.assign(patch, { qrCodeLevel: undefined, qrQuietZone: undefined })
          write(c => {
            c.cellType = type
            if (v !== 'barcode') { c.barcodeType = undefined; c.showBarcodeText = undefined; c.printerDpi = undefined; c.barQuietZone = undefined; c.barHeight = undefined }
            if (v !== 'qrcode') { c.qrCodeLevel = undefined; c.qrQuietZone = undefined }
          }, patch)
        }),
      ]),

      isBarcodeCell ? selectRowPlain(tr(ctx, 'tableProps.k382'), barcodeTypeValue, withMulti(BARCODE_TYPE_OPTIONS),
        v => { if (v !== '__multi__') writeField('barcodeType', v || undefined) }) : '',
      isBarcodeCell ? switchRow(tr(ctx, 'tableProps.k383'), isMulti ? groupDraft.values.showBarcodeText === true : cell0.showBarcodeText !== false,
        v => writeField('showBarcodeText', v), undefined, cellReset('showBarcodeText')) : '',
      isBarcodeCell
        ? numField(tr(ctx, 'tableProps.k384'), numValue('barWidth', cell0.barWidth ?? 2), 'barWidth',
          { min: 2, max: 8, step: 0.5, placeholder: multiPlaceholder('') }, cellReset('barWidth'))
        : '',
      isBarcodeCell ? hint((dotAligned
        ? tr(ctx, 'tableProps.k385')
        : tr(ctx, 'tableProps.k386')) + (barWidthRec ? `。${barWidthRec}` : '')) : '',
      // 同二维码：走 stepper 而非 numField，0 档（不留白边）是合法值不能被归并成未设置
      isBarcodeCell ? fieldHelp(tr(ctx, 'tableProps.k387'), stepper({
        value: numValue('barQuietZone', cell0.barQuietZone), min: 0, max: 20, placeholder: multiPlaceholder(tr(ctx, 'tableProps.k388')),
        onCommit: v => writeField('barQuietZone', v),
      }), tr(ctx, 'propertyTips.cd-bar-quiet-zone'), cellReset('barQuietZone')) : '',
      isBarcodeCell ? fieldHelp(tr(ctx, 'tableProps.k389'), stepper({
        value: numValue('barHeight', cell0.barHeight), min: 1, max: 100, placeholder: multiPlaceholder(tr(ctx, 'tableProps.k390')),
        onCommit: v => writeField('barHeight', v ?? undefined),
      }), tr(ctx, 'propertyTips.cd-bar-height'), cellReset('barHeight')) : '',
      isBarcodeCell
        ? numField(tr(ctx, 'tableProps.k391'), numValue('barFontSize', cell0.barFontSize ?? 10), 'barFontSize',
          { min: 5, max: 24, placeholder: multiPlaceholder(tr(ctx, 'tableProps.k392')) }, cellReset('barFontSize'))
        : '',
      isBarcodeCell ? selectRowPlain(tr(ctx, 'tableProps.k393'), printerDpiValue, withMulti([
        { value: '', label: tr(ctx, 'tableProps.k394') }, { value: '203', label: tr(ctx, 'tableProps.k395') },
        { value: '300', label: tr(ctx, 'tableProps.k396') }, { value: '600', label: tr(ctx, 'tableProps.k397') },
      ]), (v) => {
        if (v === '__multi__') return
        const dpi = Number(v)
        writeField('printerDpi', dpi > 0 ? dpi : undefined)
      }, { reset: cellReset('printerDpi') }) : '',
      isBarcodeCell ? hint(tr(ctx, 'tableProps.k398')) : '',
      isQrcodeCell ? selectRowPlain(tr(ctx, 'tableProps.k399'), qrCodeLevelValue, withMulti(QR_LEVEL_OPTIONS),
        v => { if (v !== '__multi__') writeField('qrCodeLevel', v || undefined) }, { reset: cellReset('qrCodeLevel') }) : '',
      // 与元素台同构造直接用 stepper：numField 经 orUndef 会把显式填的 0 归并成未设置（出图虽一致，存的值应与用户填的一致），且它也不带说明图标
      isQrcodeCell ? fieldHelp(tr(ctx, 'tableProps.k400'), stepper({
        value: numValue('qrQuietZone', cell0.qrQuietZone), min: 0, max: 8, placeholder: multiPlaceholder(tr(ctx, 'tableProps.k401')),
        onCommit: v => writeField('qrQuietZone', v),
      }), tr(ctx, 'propertyTips.cd-quiet-zone'), cellReset('qrQuietZone')) : '',

      isBarcodeCell ? hint(tr(ctx, 'tableProps.k402')) : '',
      (isQrcodeCell || isImageCell) ? selectRowPlain(tr(ctx, 'tableProps.k403'), fitValue, withMulti(imageFitOptions(ctx.t ?? trG)),
        v => { if (v !== '__multi__') writeField('fit', v as TableCell['fit']) }, { reset: cellReset('fit') }) : '',
      isImageCell && !isMulti && cell0.fit === 'cover' ? cropAnchorField(ctx, {
        fieldKey: 'ap-img-object-position', label: tr(ctx, 'tableProps.k404'), src: resolveDesignImageSrc(cell0.formatter), fit: cell0.fit,
        containerClass: 'pd-cell-anchor',
        widthMm: cellBox.width, heightMm: cellBox.height,
        scale: cell0.fitScale,
        value: cell0.objectPosition, onCommit: v => writeField('objectPosition', v),
        onScaleCommit: v => writeField('fitScale', v),
        resetAnchor: cellReset('objectPosition'),
        resetScale: cellReset('fitScale'),
      }) : '',
      (isBarcodeCell || isQrcodeCell || isImageCell)
        ? numField(tr(ctx, 'tableProps.k405'), numValue('maxWidth', optNum(cell0.maxWidth)), 'maxWidth',
          { min: 0, max: 200, placeholder: multiPlaceholder(tr(ctx, 'tableProps.k406')) }, cellReset('maxWidth'))
        : '',
      (isBarcodeCell || isQrcodeCell || isImageCell)
        ? numField(tr(ctx, 'tableProps.k407'), numValue('maxHeight', optNum(cell0.maxHeight)), 'maxHeight',
          { min: 0, max: 200, placeholder: multiPlaceholder(tr(ctx, 'tableProps.k408')) }, cellReset('maxHeight'))
        : '',

      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label', text: tr(ctx, 'tableProps.k409') }),
        h('input', {
          class: 'pd-input', type: 'text', value: isMulti ? (val('formatter') ?? '') : (cell0.formatter || ''),
          placeholder: isMulti ? tr(ctx, 'tableProps.k410') : tr(ctx, 'tableProps.k411'),
          onChange: (ev: Event) => writeField('formatter', (ev.target as HTMLInputElement).value || undefined),
          // 表达式编辑器入口在壳层（对照 Vue 3 轨 的 onDblClickCell → table-cell-dblclick）
          onDblclick: () => {
            const path = nestedTablePath(ctx.store, el)
            ctx.fire('table-cell-dblclick', {
              elementId: el.id, r: main.r, c: main.c, cellId: cell0.id,
              ...(path ? { path } : {}),
            })
          },
        }),
      ]),

      cellAlignHint ? h('p', { class: 'pd-hint', dataset: { cellAlignHint: '' }, text: cellAlignHint }) : '',
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'tableProps.k412') }), cellReset('align')]),
        radioGroup('cell-align', [
          { value: 'left', label: tr(ctx, 'tableProps.k413') }, { value: 'center', label: tr(ctx, 'tableProps.k414') }, { value: 'right', label: tr(ctx, 'tableProps.k415') }, { value: 'justify', label: tr(ctx, 'tableProps.k416') },
        ], isMulti ? (groupDraft.values.align ?? '') : (cell0.align || 'left'),
        v => writeField('align', v as TextAlign), false, cellAlignDisabled),
      ]),
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'tableProps.k417') }), cellReset('valign')]),
        radioGroup('cell-valign', [
          { value: 'top', label: tr(ctx, 'tableProps.k418') }, { value: 'middle', label: tr(ctx, 'tableProps.k419') }, { value: 'bottom', label: tr(ctx, 'tableProps.k420') },
        ], isMulti ? (groupDraft.values.valign ?? '') : (cell0.valign || 'top'),
        v => writeField('valign', v as TableCell['valign']), false, cellAlignDisabled),
      ]),
      h('div', { class: 'cell-style-grid' }, [
        h('div', { class: 'pd-field cell-font-field' }, [
          h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'tableProps.k421') }), cellReset('fontFamily')]),
          renderFontSelect({
            id: 'cell-font',
            state: ctx.state,
            fonts: ctx.host.fonts,
            value: isMulti ? val('fontFamily') : cell0.fontFamily,
            placeholder: multiPlaceholder(tr(ctx, 'tableProps.k422')),
            onChange: v => writeField('fontFamily', v),
          }),
        ]),
        numField(tr(ctx, 'tableProps.k423'), numValue('fontSize', optNum(cell0.fontSize)), 'fontSize',
          { min: 0, max: 72, placeholder: multiPlaceholder(tr(ctx, 'tableProps.k424')) }, cellReset('fontSize')),
        h('div', { class: 'pd-field' }, [
          h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'tableProps.k425') }), cellReset('fontWeight')]),
          h('input', {
            class: 'pd-switch', type: 'checkbox',
            checked: isMulti ? groupDraft.values.fontWeight === 'bold' : cell0.fontWeight === 'bold',
            onChange: (ev: Event) => writeField(
              'fontWeight', (ev.target as HTMLInputElement).checked ? 'bold' : undefined,
            ),
          }),
        ]),
        h('div', { class: 'pd-field' }, [
          h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'tableProps.k426') }), cellReset('color')]),
          colorTrigger(isMulti ? val('color') : cell0.color, v => writeField('color', v), tr(ctx, 'tableProps.k427')),
        ]),
        h('div', { class: 'pd-field' }, [
          h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'tableProps.k428') }), cellReset('backgroundColor')]),
          colorTrigger(isMulti ? val('backgroundColor') : cell0.backgroundColor, v => writeField('backgroundColor', v), tr(ctx, 'tableProps.k429')),
        ]),
      ]),

      divider(tr(ctx, 'tableProps.k430')),
      h('div', { class: 'border-style-row' }, [
        // 裸下拉必须显式赋值当前值（只靠 <option selected> 在内核不一致时会回落到第二项）
        plainSelect(borderStyleDisplay, [
          ...(styleMixed ? [{ value: BORDER_MIXED_VALUE, label: tr(ctx, 'tableProps.k431'), disabled: true }] : []),
          ...BORDER_LINE_STYLES.map(o => ({ ...o, label: tr(ctx, o.labelKey) })),
        ], v => { if (v !== BORDER_MIXED_VALUE) setBorderStyle(v as TableCellBorder['style']) },
        { width: '90px' }),
        h('div', { style: { width: '112px', flexShrink: '0' } }, [stepper({
          value: borderWidthDisplay, min: 0.25, max: 5, step: 0.25,
          placeholder: isMulti ? tr(ctx, 'tableProps.k432') : (widthMixed ? tr(ctx, 'tableProps.k433') : undefined),
          onCommit: v => setBorderPatch('width', v),
        })]),
        colorTrigger(borderColorDisplay, v => setBorderPatch('color', v), tr(ctx, 'tableProps.k434')),
      ]),
      h('div', { class: 'pd-button-group border-presets' }, ([
        ['all', tr(ctx, 'tableProps.k435')], ['outer', tr(ctx, 'tableProps.k436')], ['inner', tr(ctx, 'tableProps.k437')], ['none', tr(ctx, 'tableProps.k438')],
      ] as [BorderPreset, string][]).map(([p, label]) => h('button', {
        type: 'button', class: 'pd-button small', text: label,
        // 线型＝无 ⇒ 预设就是清边框（不写一条隐形的 none 边）
        onClick: () => {
          s.recordHistory()
          applyBorderPreset(rows, sel, draft.style === 'none' ? 'none' : p, currentBorder())
          commitTableOptions(ctx, el, { tableRows: rows }, false)
        },
      }))),
      h('div', { class: 'pd-checkbox-group' }, BORDER_EDGES.map(edge => h('label', { class: 'pd-checkbox' }, [
        h('input', {
          type: 'checkbox', value: edge.value,
          checked: edgeStates[edge.value] === 'on',
          indeterminate: edgeStates[edge.value] === 'mixed',
          onChange: (ev: Event) => {
            // 单边只切那一条：半选态点下去是补齐（与工具栏单边按钮一致），不能整组覆盖掉其余三边
            const on = (ev.target as HTMLInputElement).checked
            // 线型＝无时勾边不会出线：一律按"没有这条边"处理
            const visible = on && draft.style !== 'none'
            if (isMulti) rememberDraft({ edges: { ...groupDraft.edges, [edge.value]: visible } })
            write(c => { setCellBorderEdge(c, edge.value, visible ? currentBorder() : null) })
          },
        }),
        h('span', { text: tr(ctx, edge.labelKey) }),
      ]))),
      hint(tr(ctx, isMulti
        ? CELL_BORDER_APPLY_HINT_MULTI_KEY
        : (mixedActiveAny ? CELL_BORDER_APPLY_HINT_MIXED_KEY : CELL_BORDER_APPLY_HINT_KEY))),

      numField(tr(ctx, 'tableProps.k439'), numValue('padding', optNum(cell0.padding)), 'padding',
        { min: 0, max: 10, step: 0.5, placeholder: multiPlaceholder(tr(ctx, 'tableProps.k440')) }, cellReset('padding')),
      gridCell && isTextCell && grid.group === 1 && el.options.tableGridAllowSpan && sel.c1 >= grid.prefix
        ? numField(tr(ctx, 'grid.maxSpan'), cell0.gridMaxSpan ?? grid.columns - grid.prefix, 'gridMaxSpan',
          { min: 1, max: grid.columns - grid.prefix }, cellReset('gridMaxSpan')) : '',
      gridCell ? '' : switchRow(tr(ctx, 'tableProps.k441'), isMulti ? groupDraft.values.wordWrap === true : (cell0.wordWrap ?? true),
        v => writeField('wordWrap', v), undefined, cellReset('wordWrap')),
      !gridCell && isTextCell ? selectRowPlain(tr(ctx, 'tableProps.k442'), textFitValue, withMulti(TEXT_FIT_OPTIONS),
        v => { if (v !== '__multi__') writeField('textFit', v as TextFit) }, { full: true, reset: cellReset('textFit') }) : '',
      (!gridCell && isTextCell && cellTextFit === 'shrink')
        ? numField(tr(ctx, 'tableProps.k443'), numValue('shrinkMinFontSize', optNum(cell0.shrinkMinFontSize)), 'shrinkMinFontSize',
          { min: 0, max: 72, step: 0.5, placeholder: multiPlaceholder(tr(ctx, 'tableProps.k444')) }, cellReset('shrinkMinFontSize'))
        : '',

      // 合并相关三件套（动作按钮 + 按值开关）的子卡：动作与声明开关同区聚拢
      h('div', { class: 'merge-card' }, [
        h('div', { class: 'merge-card-title', text: tr(ctx, 'tableProps.k445') }),
        h('div', { class: 'merge-btns' }, [
          h('button', {
            type: 'button', class: 'pd-button small', text: tr(ctx, 'tableProps.k446'),
            disabled: !!mergeReason || hasNestedChildren, title: mergeReason || '',
            onClick: () => { s.recordHistory(); mergeCells(rows, sel); s.resetSelection(); commitTableOptions(ctx, el, { tableRows: rows }, false) },
          }),
          h('button', {
            type: 'button', class: 'pd-button small', text: tr(ctx, 'tableProps.k447'), disabled: !canSplit || hasNestedChildren,
            onClick: () => { s.recordHistory(); splitCells(rows, sel); s.resetSelection(); commitTableOptions(ctx, el, { tableRows: rows }, false) },
          }),
        ]),
        h('div', { class: 'merge-card-divider' }),
        switchRow(
          tr(ctx, 'tableProps.k448'),
          mergeSameValueOn,
          v => write(
            c => {
              c.mergeSameValue = v
              if (!v) c.mergeSameValueMode = undefined
            },
            v ? { mergeSameValue: true } : { mergeSameValue: false, mergeSameValueMode: undefined },
          ),
          mergeSameValueReason || undefined,
          mergeSameValueEnabled ? mergeSameValueReset : undefined,
          !mergeSameValueEnabled,
        ),
        mergeSameValueEnabled && mergeSameValueOn
          ? h('div', { class: 'pd-field' }, [
              h('span', { class: 'pd-label', text: tr(ctx, 'tableProps.mergeSameValueMode') }),
              radioGroup(
                'cell-merge-same-value-mode',
                [
                  { value: 'merge', label: tr(ctx, 'tableProps.mergeSameValueModeMerge') },
                  { value: 'hideDuplicate', label: tr(ctx, 'tableProps.mergeSameValueModeHideDuplicate') },
                ],
                mergeSameValueMode,
                v => {
                  const mode: MergeSameValueMode | undefined = v === 'hideDuplicate' ? 'hideDuplicate' : undefined
                  write(
                    c => { c.mergeSameValue = true; c.mergeSameValueMode = mode },
                    { mergeSameValue: true, mergeSameValueMode: mode },
                  )
                },
              ),
            ])
          : '',
        hint(tr(
          ctx,
          gridCell
            ? 'grid.merge-invalid'
            : (mergeSameValueEnabled && mergeSameValueOn && mergeSameValueMode === 'hideDuplicate'
              ? 'tableProps.mergeSameValueHideHint'
              : 'tableProps.k449'),
        )),
      ]),

    ]),
  ])
}
