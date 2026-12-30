import type { ElementOptions } from '@worm-print-platform/core/designer'
import type { OptionKind, OptionMeta } from './units.js'

type Meta = OptionMeta
type OptionKey = keyof ElementOptions

/**
 * 组声明 helper。返回类型必须是 `{ [P in K]: Meta }` 这样的映射类型：
 * 若退回 `Record<string, Meta>`，展开后字面键被抹平，全键必填检查会把所有组里的键都报成缺失。
 */
function groupOf<K extends OptionKey>(
  kind: OptionKind,
  keys: readonly K[],
  extra: Partial<Meta> = {},
): { [P in K]: Meta } {
  return Object.fromEntries(keys.map(k => [k, { kind, ...extra }])) as { [P in K]: Meta }
}

const mm = <K extends OptionKey>(...k: K[]) => groupOf('mm', k)
const pt = <K extends OptionKey>(...k: K[]) => groupOf('pt', k)
const count = <K extends OptionKey>(...k: K[]) => groupOf('count', k)
const flag = <K extends OptionKey>(...k: K[]) => groupOf('bool', k)
const text = <K extends OptionKey>(...k: K[]) => groupOf('text', k)
const color = <K extends OptionKey>(...k: K[]) => groupOf('color', k)
const obj = <K extends OptionKey>(...k: K[]) => groupOf('object', k)

/**
 * `Record<keyof ElementOptions, Meta>` 是必填映射：core 新增 option 键而这里漏登记，
 * `tsc` 直接红（漂移闸门）。反向漂移（工厂实际产出的键没登记）由 spec 用 core
 * `createDefaultOptions` 逐类型反查兜住。
 */
export const OPTION_META: Record<OptionKey, Meta> = {
  // 几何（mm）
  ...mm('left', 'top', 'width', 'height'),
  ...mm('marginTop', 'marginRight', 'marginBottom', 'marginLeft'),
  ...mm('barHeight', 'maxWidth', 'maxHeight', 'flowRowHeight', 'flowGapX'),
  ...mm('flowPaddingTop', 'flowPaddingRight', 'flowPaddingBottom', 'flowPaddingLeft'),
  ...mm('checkedPadding', 'checkboxRadius', 'labelGap', 'checkboxSize'),
  ...mm('tableDefaultPadding'),
  ...mm('contentPaddingLeft', 'contentPaddingTop', 'contentPaddingRight', 'contentPaddingBottom'),
  ...mm('gapX', 'gapY', 'padding'),
  // 字号行距（pt）
  ...pt('fontSize', 'lineHeight', 'letterSpacing', 'shrinkMinFontSize', 'borderWidth', 'checkedLineWidth', 'boxBorderWidth'),
  ...pt('tableDefaultFontSize'),
  // 无量纲整数
  ...count('barWidth', 'barQuietZone', 'qrQuietZone', 'flowColumns', 'flowMaxSpan'),
  ...count('columns', 'maxSpan', 'fixedColumns', 'fixedRows'),
  ...flag('autoWidth', 'wordWrap', 'keepLineBreaks', 'repeatOnEveryPage', 'fixed', 'locked', 'visible', 'hideTitle', 'draggable', 'flowAutoSpan',
    // 渲染端 html-generator.ts 同时认 hideTitle 与本键，此前契约漏登记导致正确写法被判未知键
    'showBarcodeText', 'wrap', 'autoSpan', 'qrShowText'),
  ...text('exampleValue', 'testData', 'fontFamily', 'fontWeight', 'borderStyle', 'textDecoration', 'textType',
    'barcodeType', 'barAutoWidth', 'src', 'objectPosition', 'axis', 'groupId', 'dataSource',
    'formatter', 'checked', 'styler', 'rowStyler', 'tableDefaultFontFamily', 'tableDefaultColor', 'boxBorderStyle'),
  ...color('color', 'backgroundColor', 'borderColor', 'checkedColor', 'boxBorderColor', 'boxBackgroundColor', 'qrForegroundColor'),
  ...obj('borders', 'pagination', 'tablePagination', 'tableRows', 'tableColWidths', 'tableDefaultBorders', 'dynamic', 'children'),
  // 扩展元素专属属性键不登记在主体：插件描述符的 optionMeta 是唯一来源（validate 的注册态并入）
  ...count('tableGridPrefixColumns', 'tableGridCellsPerRecord', 'tableGridRowsPerPage'),
  ...flag('tableGridAllowSpan'),
  tableGridMode: { kind: 'enum', enum: ['fixed', 'dynamic'] },
  flowLayoutMode: { kind: 'enum', enum: ['fixed', 'dynamic'] },
  direction: { kind: 'enum', enum: ['row', 'column'] },
  paginationMode: { kind: 'enum', enum: ['fixed', 'dynamic'] },
  childLayout: { kind: 'enum', enum: ['absolute', 'flow'] },
  overflow: { kind: 'enum', enum: ['hidden', 'visible'] },
  checkedStyle: { kind: 'enum', enum: ['check', 'cross', 'fill'] },
  labelPosition: { kind: 'enum', enum: ['left', 'right'] },
  checkboxSizeMode: { kind: 'enum', enum: ['height', 'fontSize'] },
  textAlign: { kind: 'enum', enum: ['left', 'center', 'right', 'justify'] },
  verticalAlign: { kind: 'enum', enum: ['top', 'middle', 'bottom'] },
  textFit: { kind: 'enum', enum: ['clip', 'shrink', 'autoHeight'] },
  fit: { kind: 'enum', enum: ['contain', 'cover', 'fill', 'none', 'scale-down'] },
  qrCodeLevel: { kind: 'enum', enum: ['L', 'M', 'Q', 'H'] },
  qrTextPosition: { kind: 'enum', enum: ['top', 'bottom'] },
  // types.ts:335 起 printerDpi 是 number（常见 203/300/600），不是字符串枚举：
  // 声明成枚举会把在用的真实模板判成非法（已由 skills/ 与 demo/ 的模板回归测试夹住）
  printerDpi: { kind: 'count', min: 1 },
  rotate: { kind: 'count', min: 0, max: 360 },
  zIndex: { kind: 'count' },
  layerNo: { kind: 'count', min: 1 },
  opacity: { kind: 'count', min: 0, max: 1 },
  borderRadius: { kind: 'mm', min: 0 },
  fontStyle: { kind: 'enum', enum: ['normal', 'italic'] },
  printOn: { kind: 'enum', enum: ['all', 'firstPage', 'lastPage', 'notFirstPage', 'oddPages', 'evenPages'] },
  rules: { kind: 'object' },
  longTextIndent: { kind: 'count', min: 0 },
  fitScale: { kind: 'count', min: 100, max: 400 },
  tableMode: { kind: 'enum', enum: ['dynamic', 'static'], deprecated: true },
  title: { kind: 'text', deprecated: true },
  fields: { kind: 'object', deprecated: true },
}

export const FORBIDDEN_OPTION_KEYS = ['script'] as const

export const OPTION_KEYS = Object.keys(OPTION_META) as OptionKey[]

export const DEPRECATED_OPTION_KEYS: readonly string[] = OPTION_KEYS.filter(
  k => OPTION_META[k].deprecated,
)
