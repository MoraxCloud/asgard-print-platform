// 布局 / 循环容器的插件设计器 UI（plugin-kit 契约）。
//
// 画布部分只出容器自身的空壳：嵌套子元素由宿主 elements.ts 的统一嵌套通道递归渲染，
// 这里不重复渲染子树。属性台行统一带 data-plugin-prop，供测试与宿主定位。
import { computeLoopCapacity } from '@worm-print-platform/core'
import { registerElementUI } from '@worm-print-platform/plugin-kit'
import type { ElementUI, ElementUIPropertyContext } from '@worm-print-platform/plugin-kit'
import type { RuntimeElement } from '@worm-print-platform/core/designer'

type Ctx = ElementUIPropertyContext

const LOCALES = {
  'zh-CN': {
    'containers.group': '容器',
    'containers.gap': '间距',
    'containers.padding': '内边距',
    'containers.direction': '排列方向',
    'containers.directionRow': '横向',
    'containers.directionColumn': '纵向',
    'containers.wrap': '自动换行',
    'containers.overflow': '溢出',
    'containers.overflowVisible': '可见',
    'containers.overflowHidden': '裁剪',
    'containers.capacity': '容量',
    'containers.capacityHint': '每页 {columns} 列 × {rows} 行，共 {capacity} 项',
    'containers.dataSource': '数据源',
    'containers.itemWidth': '项宽',
    'containers.itemHeight': '项高',
    'containers.itemGapX': '横向间隔',
    'containers.itemGapY': '纵向间隔',
    'containers.autoHeight': '自动高度',
    'containers.columns': '列数',
    'containers.autoSpan': '自动跨列',
    'containers.maxSpan': '最大跨列',
    'containers.fixedColumns': '固定列数',
    'containers.fixedRows': '固定行数',
    'containers.autoWidth': '动态宽度',
    'containers.html': 'HTML 内容',
  },
  'en-US': {
    'containers.group': 'Containers',
    'containers.gap': 'Gap',
    'containers.padding': 'Padding',
    'containers.direction': 'Direction',
    'containers.directionRow': 'Row',
    'containers.directionColumn': 'Column',
    'containers.wrap': 'Wrap',
    'containers.overflow': 'Overflow',
    'containers.overflowVisible': 'Visible',
    'containers.overflowHidden': 'Hidden',
    'containers.capacity': 'Capacity',
    'containers.capacityHint': '{columns} columns × {rows} rows, {capacity} items per page',
    'containers.dataSource': 'Data source',
    'containers.itemWidth': 'Item width',
    'containers.itemHeight': 'Item height',
    'containers.itemGapX': 'Horizontal gap',
    'containers.itemGapY': 'Vertical gap',
    'containers.autoHeight': 'Auto height',
    'containers.columns': 'Columns',
    'containers.autoSpan': 'Auto span',
    'containers.maxSpan': 'Max span',
    'containers.fixedColumns': 'Fixed columns',
    'containers.fixedRows': 'Fixed rows',
    'containers.autoWidth': 'Auto width',
    'containers.html': 'HTML content',
  },
  'th-TH': {
    'containers.group': 'คอนเทนเนอร์',
    'containers.gap': 'ระยะห่าง',
    'containers.padding': 'ระยะขอบใน',
    'containers.direction': 'ทิศทาง',
    'containers.directionRow': 'แนวนอน',
    'containers.directionColumn': 'แนวตั้ง',
    'containers.wrap': 'ตัดบรรทัด',
    'containers.overflow': 'การล้น',
    'containers.overflowVisible': 'แสดง',
    'containers.overflowHidden': 'ซ่อน',
    'containers.capacity': 'ความจุ',
    'containers.capacityHint': '{columns} คอลัมน์ × {rows} แถว รวม {capacity} รายการต่อหน้า',
    'containers.dataSource': 'แหล่งข้อมูล',
    'containers.itemWidth': 'ความกว้างรายการ',
    'containers.itemHeight': 'ความสูงรายการ',
    'containers.itemGapX': 'ระยะห่างแนวนอน',
    'containers.itemGapY': 'ระยะห่างแนวตั้ง',
    'containers.autoHeight': 'ความสูงอัตโนมัติ',
    'containers.columns': 'คอลัมน์',
    'containers.autoSpan': 'ขยายอัตโนมัติ',
    'containers.maxSpan': 'ขยายสูงสุด',
    'containers.fixedColumns': 'คอลัมน์คงที่',
    'containers.fixedRows': 'แถวคงที่',
    'containers.autoWidth': 'ความกว้างอัตโนมัติ',
    'containers.html': 'เนื้อหา HTML',
  },
} as const

const t = (ctx: Ctx, key: string): string => (ctx.t ?? ((k: string) => k))(key)
const num = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)
// 容器 options 是插件 kind 的动态字段，静态 ElementOptions 不含它们：读取统一走字典视图。
const opt = (el: RuntimeElement, key: string): unknown => (el.options as unknown as Record<string, unknown>)[key]

function row(label: string, control: HTMLElement, propKey: string): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = 'pd-field'
  wrap.dataset.pluginProp = propKey
  const title = document.createElement('label')
  title.className = 'pd-label'
  title.textContent = label
  wrap.append(title, control)
  return wrap
}

function numberRow(ctx: Ctx, key: string, labelKey: string, opts: { min?: number; max?: number; step?: number } = {}): HTMLElement {
  const input = document.createElement('input')
  input.className = 'pd-input'
  input.type = 'number'
  input.step = String(opts.step ?? 0.5)
  if (opts.min !== undefined) input.min = String(opts.min)
  if (opts.max !== undefined) input.max = String(opts.max)
  const current = num(opt(ctx.element, key))
  input.value = current === undefined ? '' : String(current)
  input.addEventListener('change', () => {
    const raw = input.value.trim()
    ctx.update({ [key]: raw === '' ? undefined : Number(raw) } as never)
  })
  return row(t(ctx, labelKey), input, key)
}

function boolRow(ctx: Ctx, key: string, labelKey: string): HTMLElement {
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.checked = opt(ctx.element, key) === true
  input.addEventListener('change', () => ctx.update({ [key]: input.checked } as never))
  return row(t(ctx, labelKey), input, key)
}

function selectRow(ctx: Ctx, key: string, labelKey: string, choices: Array<[string, string]>): HTMLElement {
  const select = document.createElement('select')
  select.className = 'pd-select'
  for (const [value, choiceLabelKey] of choices) {
    const option = document.createElement('option')
    option.value = value
    option.textContent = t(ctx, choiceLabelKey)
    select.appendChild(option)
  }
  select.value = String(opt(ctx.element, key) ?? choices[0]?.[0] ?? '')
  select.addEventListener('change', () => ctx.update({ [key]: select.value } as never))
  return row(t(ctx, labelKey), select, key)
}

function expressionRow(ctx: Ctx, el: RuntimeElement, key: string, labelKey: string): HTMLElement {
  const input = document.createElement('input')
  input.className = 'pd-input'
  input.readOnly = true
  input.value = String(opt(ctx.element, key) ?? '')
  input.addEventListener('dblclick', () => {
    ctx.openExpression({
      elementId: el.id,
      targetPath: `options.${key}`,
      value: input.value,
    }, next => ctx.update({ [key]: next.formatter ?? '' } as never))
  })
  return row(t(ctx, labelKey), input, key)
}

function canvasBox(type: 'layout' | 'loop'): HTMLElement {
  const box = document.createElement('div')
  box.className = 'pd-container-canvas'
  box.dataset.containerType = type
  return box
}

/** 契约只接受单个节点：多行属性收进 DocumentFragment 一次挂载。 */
function rowsFragment(rows: HTMLElement[]): DocumentFragment {
  const fragment = document.createDocumentFragment()
  fragment.append(...rows)
  return fragment
}

export const LAYOUT_CONTAINER_UI: ElementUI = {
  types: ['layoutContainer'],
  renderCanvas: () => canvasBox('layout'),
  renderProperty: (ctx) => rowsFragment([
    numberRow(ctx, 'gap', 'containers.gap', { min: 0 }),
    numberRow(ctx, 'padding', 'containers.padding', { min: 0 }),
    selectRow(ctx, 'direction', 'containers.direction', [
      ['row', 'containers.directionRow'],
      ['column', 'containers.directionColumn'],
    ]),
    boolRow(ctx, 'wrap', 'containers.wrap'),
    selectRow(ctx, 'overflow', 'containers.overflow', [
      ['visible', 'containers.overflowVisible'],
      ['hidden', 'containers.overflowHidden'],
    ]),
  ]),
  group: 'containers.group',
  i18nId: 'containers',
  locales: { 'zh-CN': { ...LOCALES['zh-CN'] }, 'en-US': { ...LOCALES['en-US'] }, 'th-TH': { ...LOCALES['th-TH'] } },
}

/** 循环容器容量提示：与 core 分页/渲染同一算法，只读展示。 */
function capacityHint(ctx: Ctx, el: RuntimeElement): HTMLElement {
  const padding = num(opt(el, 'padding')) ?? 0
  const info = computeLoopCapacity({
    innerWidth: Math.max(0, (num(opt(el, 'width')) ?? 60) - padding * 2),
    innerHeight: Math.max(0, (num(opt(el, 'height')) ?? 30) - padding * 2),
    itemWidth: num(opt(el, 'itemWidth')) ?? 20,
    itemHeight: num(opt(el, 'itemHeight')) ?? 10,
    gapX: num(opt(el, 'itemGapX')) ?? 2,
    gapY: num(opt(el, 'itemGapY')) ?? 2,
    wrap: opt(el, 'wrap') === true,
  })
  const hint = document.createElement('p')
  hint.className = 'pd-hint'
  hint.dataset.pluginProp = 'capacity'
  hint.textContent = `${t(ctx, 'containers.capacity')}：${t(ctx, 'containers.capacityHint')
    .replace('{columns}', String(info.columns))
    .replace('{rows}', String(info.rows))
    .replace('{capacity}', String(info.capacity))}`
  return hint
}

export const LOOP_CONTAINER_UI: ElementUI = {
  types: ['loopContainer'],
  renderCanvas: () => canvasBox('loop'),
  renderProperty: (ctx) => {
    const el = ctx.element
    return rowsFragment([
      expressionRow(ctx, el, 'dataSource', 'containers.dataSource'),
      numberRow(ctx, 'itemWidth', 'containers.itemWidth', { min: 0 }),
      numberRow(ctx, 'itemHeight', 'containers.itemHeight', { min: 0 }),
      numberRow(ctx, 'itemGapX', 'containers.itemGapX', { min: 0 }),
      numberRow(ctx, 'itemGapY', 'containers.itemGapY', { min: 0 }),
      numberRow(ctx, 'padding', 'containers.padding', { min: 0 }),
      boolRow(ctx, 'wrap', 'containers.wrap'),
      boolRow(ctx, 'autoHeight', 'containers.autoHeight'),
      capacityHint(ctx, el),
    ])
  },
  group: 'containers.group',
  i18nId: 'containers',
  locales: { 'zh-CN': { ...LOCALES['zh-CN'] }, 'en-US': { ...LOCALES['en-US'] }, 'th-TH': { ...LOCALES['th-TH'] } },
}

/** 区块（cell）：统一容器。属性台覆盖五项能力；容量提示复用 core 同一算法。 */
export const CELL_UI: ElementUI = {
  types: ['cell'],
  renderCanvas: () => canvasBox('layout'),
  renderProperty: (ctx) => {
    const el = ctx.element
    return rowsFragment([
      selectRow(ctx, 'direction', 'containers.direction', [
        ['row', 'containers.directionRow'],
        ['column', 'containers.directionColumn'],
      ]),
      numberRow(ctx, 'columns', 'containers.columns', { min: 1, max: 12, step: 1 }),
      numberRow(ctx, 'gapX', 'containers.itemGapX', { min: 0 }),
      numberRow(ctx, 'gapY', 'containers.itemGapY', { min: 0 }),
      boolRow(ctx, 'wrap', 'containers.wrap'),
      boolRow(ctx, 'autoSpan', 'containers.autoSpan'),
      numberRow(ctx, 'maxSpan', 'containers.maxSpan', { min: 1, step: 1 }),
      expressionRow(ctx, el, 'dataSource', 'containers.dataSource'),
      numberRow(ctx, 'itemWidth', 'containers.itemWidth', { min: 0 }),
      numberRow(ctx, 'itemHeight', 'containers.itemHeight', { min: 0 }),
      numberRow(ctx, 'fixedColumns', 'containers.fixedColumns', { min: 0, step: 1 }),
      numberRow(ctx, 'fixedRows', 'containers.fixedRows', { min: 0, step: 1 }),
      boolRow(ctx, 'autoWidth', 'containers.autoWidth'),
      numberRow(ctx, 'maxWidth', 'containers.maxWidth', { min: 0 }),
      numberRow(ctx, 'padding', 'containers.padding', { min: 0 }),
    ])
  },
  group: 'containers.group',
  i18nId: 'containers',
  locales: { 'zh-CN': { ...LOCALES['zh-CN'] }, 'en-US': { ...LOCALES['en-US'] }, 'th-TH': { ...LOCALES['th-TH'] } },
}

/** HTML 盒子（htmlDiv）：行为与 HTML div 一致，属性台提供 HTML 片段表达式入口。 */
export const HTML_DIV_UI: ElementUI = {
  types: ['htmlDiv'],
  renderCanvas: () => canvasBox('layout'),
  renderProperty: (ctx) => rowsFragment([
    expressionRow(ctx, ctx.element, 'formatter', 'containers.html'),
    numberRow(ctx, 'width', 'containers.itemWidth', { min: 0 }),
    numberRow(ctx, 'height', 'containers.itemHeight', { min: 0 }),
    numberRow(ctx, 'padding', 'containers.padding', { min: 0 }),
    selectRow(ctx, 'overflow', 'containers.overflow', [
      ['visible', 'containers.overflowVisible'],
      ['hidden', 'containers.overflowHidden'],
    ]),
  ]),
  group: 'containers.group',
  i18nId: 'containers',
  locales: { 'zh-CN': { ...LOCALES['zh-CN'] }, 'en-US': { ...LOCALES['en-US'] }, 'th-TH': { ...LOCALES['th-TH'] } },
}

let disposeHandle: (() => void) | undefined

/** 注册内置容器 UI（幂等：重复调用只保留一份注册）。 */
export function installContainerUIs(): () => void {
  disposeHandle?.()
  const disposers = [
    registerElementUI(LAYOUT_CONTAINER_UI),
    registerElementUI(LOOP_CONTAINER_UI),
    registerElementUI(CELL_UI),
    registerElementUI(HTML_DIV_UI),
  ]
  const dispose = () => {
    for (const d of disposers) d()
    if (disposeHandle === dispose) disposeHandle = undefined
  }
  disposeHandle = dispose
  return dispose
}
