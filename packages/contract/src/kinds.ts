import type { BuiltinElementType } from '@worm-print-platform/core/designer'
import { BLOCKED_ELEMENT_TYPES, getElementPlugins } from '@worm-print-platform/core/designer'

export interface ElementKindInfo {
  /** 元素类型字符串：内置项或运行时注册的插件类型（后者不一定在 TS 联合里） */
  type: string
  /** core 封禁的元素类型（html 可注入任意标记，不进 AI 生成面） */
  blocked: boolean
  /** 该类型必须显式给出的 option 键，缺了会出空纸或排不进去 */
  requiredOptionKeys: string[]
  notes: string
  /** 由插件注册的类型标记，便于 AI 与宿主区分内置能力 */
  pluginId?: string
}

/** 容器类型：由 core 内置容器插件注册，但属于契约里的固定类型 */
type ContainerElementType = 'layoutContainer' | 'loopContainer' | 'cell' | 'htmlDiv'

/** 主体内置类型的说明文字：唯一的静态清单，注册态由 getElementKinds 叠加 */
const RAW: Array<Omit<ElementKindInfo, 'blocked'> & { type: BuiltinElementType | ContainerElementType }> = [
  { type: 'text', requiredOptionKeys: ['left', 'top', 'width', 'height'], notes: '单行/短文本；formatter 用 {字段} 或 {FUNC(字段)}；autoWidth 开启且内容非空后 maxWidth 为元素总宽上限，内容超出单行裁剪；空内容不参与' },
  { type: 'longText', requiredOptionKeys: ['left', 'top', 'width', 'height'], notes: '多行文本，默认 textFit=autoHeight 会撑高' },
  { type: 'table', requiredOptionKeys: ['left', 'top', 'width', 'height', 'tableRows', 'tableColWidths'], notes: '动态表格：data 行唯一，列宽合计须等于元素宽' },
  { type: 'flowList', requiredOptionKeys: ['left', 'top', 'width', 'height', 'flowColumns', 'dataSource'], notes: 'flowColumns 必填，不自动推导' },
  { type: 'image', requiredOptionKeys: ['left', 'top', 'width', 'height', 'src'], notes: 'src 为宿主可访问路径；fit 可选 contain/cover/fill/none/scale-down' },
  { type: 'barcode', requiredOptionKeys: ['left', 'top', 'width', 'height', 'formatter'], notes: '尺寸由条宽→dpi 结算，条宽优先、条高让位；printerDpi 建议 203/300/600' },
  { type: 'qrcode', requiredOptionKeys: ['left', 'top', 'width', 'height', 'formatter'], notes: 'qrCodeLevel L/M/Q/H；合规静区显式写 qrQuietZone=4' },
  { type: 'hline', requiredOptionKeys: ['left', 'top', 'width'], notes: '横线用 width 表达长度，height 不参与' },
  { type: 'vline', requiredOptionKeys: ['left', 'top', 'height'], notes: '竖线用 height 表达长度' },
  { type: 'rect', requiredOptionKeys: ['left', 'top', 'width', 'height'], notes: '矩形/边框块' },
  { type: 'oval', requiredOptionKeys: ['left', 'top', 'width', 'height'], notes: '椭圆' },
  { type: 'checkboxLabel', requiredOptionKeys: ['left', 'top', 'width', 'height'], notes: '单类型兼容纯方框与带标签：formatter 为空时按尺寸策略落方框；checked 支持布尔或表达式，checkedStyle 取 check/cross/fill；方框边长由 checkboxSizeMode（height/fontSize）或显式 checkboxSize 决定；borderWidth/borders 是元素边框（同文本），方框边框走 boxBorderWidth/boxBorderStyle/boxBorderColor，方框背景走 boxBackgroundColor；textFit 仅 clip/shrink；autoWidth 开启且标签非空后 maxWidth 为元素总宽上限，内容超出单行裁剪；空标签不参与' },
  { type: 'html', requiredOptionKeys: ['left', 'top', 'width', 'height'], notes: '可注入任意标记，AI 生成面封禁' },
  { type: 'pageNumber', requiredOptionKeys: ['left', 'top', 'width', 'height'], notes: '页码变量到分页最终趟才求值，写 {pageIndex}/{totalPages}（core data-binder.ts:344）' },
  { type: 'layoutContainer', requiredOptionKeys: ['left', 'top', 'width', 'height'], notes: '[deprecated，用 cell] 布局容器：children 为容器内子元素，按 direction/wrap/gap 流式排布；存量模板保留可读' },
  { type: 'loopContainer', requiredOptionKeys: ['left', 'top', 'width', 'height', 'itemTemplate'], notes: '[deprecated，用 cell] 循环容器：itemTemplate 为逐项模板，按 dataSource 列表逐项绑定并按容量切分；存量模板保留可读' },
  { type: 'cell', requiredOptionKeys: ['left', 'top', 'width', 'height'], notes: '单元（统一容器）：children 为子元素容器；dataSource 存在即按列表循环（direction=row/column 横/纵），无数据时按 fixedColumns×fixedRows 渲染占位；复用 flowColumns/style 流式排布；autoWidth 单向按内容结算宽（受 maxWidth 封顶）；children 可再嵌 cell，临时深度上限 2' },
  { type: 'htmlDiv', requiredOptionKeys: ['left', 'top', 'width', 'height'], notes: 'HTML 单元：formatter 为 HTML 片段，行为与 HTML <div> 一致（块级、标准盒模型、正常流、内容自然撑开），{字段} 表达式求值后原样注入；非 AI 生成面' },
  // 扩展元素种类（如 ECharts 图表）由插件描述符提供，getElementKinds() 按注册态叠加
]

const blocked = (type: string) => (BLOCKED_ELEMENT_TYPES as readonly string[]).includes(type)

/** 内置能力静态基线（无插件注册时等价于 getElementKinds()） */
export const ELEMENT_KINDS: readonly ElementKindInfo[] = RAW.map(info => ({
  ...info,
  blocked: blocked(info.type),
}))

/**
 * 动态种类清单：内置项 ∪ 当前进程已注册的插件类型。
 * print_element_kinds 与 print_draft_template 的 enum 共用此函数（设计文档 §0.4 / P1）。
 * 插件若注册了与内置同名的类型，以内置说明为准，避免插件覆盖主体语义。
 */
export function getElementKinds(): ElementKindInfo[] {
  // 内置优先，插件不得覆盖内置语义；插件之间同 type 后注册者覆盖（与注册表分派一致）
  const builtinTypes = new Set(ELEMENT_KINDS.map(k => k.type))
  const pluginKinds = new Map<string, ElementKindInfo>()
  for (const plugin of getElementPlugins()) {
    for (const kind of plugin.kinds) {
      if (!kind.type || builtinTypes.has(kind.type)) continue
      pluginKinds.set(kind.type, {
        type: kind.type,
        blocked: kind.blocked ?? blocked(kind.type),
        requiredOptionKeys: [...(kind.requiredOptionKeys ?? ['left', 'top', 'width', 'height'])],
        notes: kind.notes ?? `${kind.label}（插件 ${plugin.id}@${plugin.version} 提供的自定义元素；专属属性见插件 optionMeta）`,
        pluginId: plugin.id,
      })
    }
  }
  return [...ELEMENT_KINDS, ...pluginKinds.values()]
}

/** 供 MCP 生成 JSON Schema enum：所有可用类型（含 blocked 项，拦截在 draftTemplate 内做） */
export function getElementKindTypes(): string[] {
  return getElementKinds().map(k => k.type)
}
