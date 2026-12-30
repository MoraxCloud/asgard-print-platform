import { z } from 'zod'
import type { BuiltinElementType } from '@worm-print-platform/core/designer'
import {
  assertDynamicOptionValue,
  gridError,
  isDynamicOptionKey,
  MAX_CONDITION_DEPTH,
  MAX_RULES_PER_ELEMENT,
  type GridOptions,
} from '@worm-print-platform/core/designer'
import { OPTION_META, OPTION_KEYS } from '../option-meta.js'
import type { OptionMeta } from '../units.js'

const DYNAMIC_STRUCTURAL_BLACKLIST = new Set([
  'id', 'type', 'printElementType', 'locked', 'dynamic', 'rules', 'script',
  'tableRows', 'tableColWidths', 'dataSource', 'fields', 'rowStyler', 'styler',
])
const FORBIDDEN_PATH_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor'])
const SAFE_PATH_SEGMENT_RE = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/

/** 契约层静态键安全检查：仅拦截结构黑名单与非法/原型链路径，不依赖运行时插件注册表 */
function isSafeStaticDynamicKey(key: string): boolean {
  if (!key || DYNAMIC_STRUCTURAL_BLACKLIST.has(key)) return false
  const parts = key.split('.')
  if (parts.length > 3) return false
  return parts.every(part => SAFE_PATH_SEGMENT_RE.test(part) && !FORBIDDEN_PATH_SEGMENTS.has(part))
}

/** 主体内置元素类型：与 core `BuiltinElementType` 逐字对齐（文件末尾有双向漂移闸门） */
export const elementTypeSchema = z.enum([
  'text', 'image', 'longText', 'table', 'flowList', 'hline', 'vline', 'rect', 'oval',
  'checkboxLabel',
  'barcode', 'qrcode', 'html', 'pageNumber',
  'cell', 'div',
])

/**
 * 双向漂移闸门：elementTypeSchema 与 core BuiltinElementType 逐字对齐。
 */
const _elementTypeValues = elementTypeSchema.options
type _ElementTypeMissing = Exclude<BuiltinElementType, (typeof elementTypeSchema.options)[number]>
type _ElementTypeExtra = Exclude<(typeof elementTypeSchema.options)[number], BuiltinElementType>
const _elementTypeFull: _ElementTypeMissing extends never ? (_ElementTypeExtra extends never ? true : never) : never = true
void _elementTypeValues
void _elementTypeFull

/** 按元数据推导单键 schema；长度类只校验「数值 + 区间」，不做像素/毫米换算 */
function optionValueSchema(meta: OptionMeta): z.ZodTypeAny {
  switch (meta.kind) {
    case 'mm':
    case 'pt':
    case 'count': {
      let s: z.ZodNumber = z.number().finite()
      if (meta.min !== undefined) s = s.min(meta.min)
      if (meta.max !== undefined) s = s.max(meta.max)
      return s
    }
    case 'bool': return z.boolean()
    case 'color': return z.union([z.string(), z.number()])
    case 'text': return z.union([z.string(), z.number()])
    case 'enum': return z.enum((meta.enum ?? []) as [string, ...string[]])
    case 'object': return z.unknown()
  }
}

const ruleOperatorSchema = z.enum([
  'eq', 'neq', 'gt', 'gte', 'lt', 'lte',
  'in', 'notIn', 'contains', 'startsWith', 'endsWith',
  'empty', 'notEmpty',
])

const ruleConditionLeafSchema = z.object({
  field: z.string().min(1).refine(
    field => !field.split('.').some(seg => !seg || FORBIDDEN_PATH_SEGMENTS.has(seg)),
    { message: '条件字段禁止引用原型链路径' },
  ),
  op: ruleOperatorSchema,
  value: z.unknown().optional(),
}).superRefine((cond, ctx) => {
  if ((cond.op === 'in' || cond.op === 'notIn') && !Array.isArray(cond.value)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['value'],
      message: `条件运算符 ${cond.op} 的比较值必须是数组`,
    })
  }
})

function buildConditionSchema(depth: number): z.ZodTypeAny {
  if (depth >= MAX_CONDITION_DEPTH) {
    return z.union([z.string().min(1), ruleConditionLeafSchema])
  }
  return z.union([
    z.string().min(1),
    ruleConditionLeafSchema,
    z.object({
      logic: z.enum(['and', 'or']),
      not: z.boolean().optional(),
      conditions: z.array(z.lazy(() => buildConditionSchema(depth + 1))).min(1),
    }),
  ])
}

const ruleConditionSchema = buildConditionSchema(1)

const safeDynamicSetSchema = z.record(z.string(), z.unknown()).superRefine((record, ctx) => {
  for (const [key, rawVal] of Object.entries(record)) {
    if (!isSafeStaticDynamicKey(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: `不支持的动态目标属性：${key}`,
      })
      continue
    }
    // 表达式（以 '=' 开头）推迟到运行期求值后再校验；字面量内置键在契约层前置校验类型与范围
    if (typeof rawVal === 'string' && rawVal.startsWith('=')) continue
    const isKnownBuiltinTarget = isDynamicOptionKey(key)
      || key.startsWith('borders.')
      || key.startsWith('tableDefaultBorders.')
      || key.startsWith('pagination.')
      || key.startsWith('tablePagination.')
    if (isKnownBuiltinTarget) {
      try {
        assertDynamicOptionValue(key, rawVal)
      } catch (err) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: err instanceof Error ? err.message : String(err),
        })
      }
    }
  }
})

/** 元素级与表格行/单元格级共用的声明式规则契约 */
const dynamicRuleSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  enabled: z.boolean().optional(),
  when: ruleConditionSchema,
  set: safeDynamicSetSchema,
  stopOnMatch: z.boolean().optional(),
})

/** 页面级规则允许写入的目标属性：与 data-binder 的 applyPagePatch / 页面可见性求值对齐 */
export const PAGE_RULE_TARGET_KEYS = [
  'visible',
  'pageBackground',
  'watermark.color',
  'watermark.text',
  'watermark.visible',
  'watermark.opacity',
] as const
export type PageRuleTargetKey = (typeof PAGE_RULE_TARGET_KEYS)[number]
const PAGE_RULE_TARGET_KEY_SET = new Set<string>(PAGE_RULE_TARGET_KEYS)

function validatePageTargetLiteral(key: string, value: unknown): string | null {
  if (key === 'visible' || key === 'watermark.visible') {
    return typeof value === 'boolean' ? null : `属性类型错误：${key} 需要 boolean`
  }
  if (key === 'watermark.opacity') {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
      ? null
      : `属性类型或范围错误：${key} 需要在 0~1 之间的有限数字`
  }
  if (key === 'watermark.text') {
    return typeof value === 'string' ? null : `属性类型错误：${key} 需要 string`
  }
  if (key === 'pageBackground' || key === 'watermark.color') {
    if (typeof value !== 'string') return `属性类型错误：${key} 需要 string`
    if (!value.trim()) return `属性值不能为空：${key}`
    try {
      // 复用核心颜色安全校验（禁止 CSS 注入与 javascript: 等危险值）
      assertDynamicOptionValue('color', value)
    } catch (err) {
      return err instanceof Error ? err.message : String(err)
    }
    return null
  }
  return `不支持的页面规则目标属性：${key}`
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** 页面级 dynamic 表达式：仅允许页面目标键，键必须安全且值为字符串表达式 */
const pageDynamicSchema = z.custom<Record<string, unknown>>(isRecordObject, {
  message: 'dynamic 必须是对象',
}).superRefine((record, ctx) => {
  for (const [key, rawVal] of Object.entries(record)) {
    if (!isSafeStaticDynamicKey(key) || !PAGE_RULE_TARGET_KEY_SET.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: `不支持的页面动态目标属性：${key}`,
      })
      continue
    }
    if (typeof rawVal !== 'string') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: `属性类型错误：${key} 需要 string 表达式`,
      })
    }
  }
}).transform(raw => raw as Record<string, string>)

const pageRuleSetSchema = z.custom<Record<string, unknown>>(isRecordObject, {
  message: '规则 set 必须是对象',
}).superRefine((record, ctx) => {
  for (const [key, rawVal] of Object.entries(record)) {
    if (!isSafeStaticDynamicKey(key) || !PAGE_RULE_TARGET_KEY_SET.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: `不支持的页面规则目标属性：${key}`,
      })
      continue
    }
    // 表达式（以 '=' 开头）推迟到运行期求值后再校验；字面量按页面目标类型与范围前置校验
    if (typeof rawVal === 'string' && rawVal.startsWith('=')) continue
    const message = validatePageTargetLiteral(key, rawVal)
    if (message) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message })
    }
  }
})

/** 页面级声明式规则契约：条件树与元素规则同源，目标属性限定页面白名单 */
export const pageRuleSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  enabled: z.boolean().optional(),
  when: ruleConditionSchema,
  set: pageRuleSetSchema,
  stopOnMatch: z.boolean().optional(),
})

export { pageDynamicSchema }

/** Schema 静态递归深度上限：防深层 JSON 栈溢出，精确覆盖 tableCell → div(1) → div(2) → cell(3) → leaf(4) */
export const MAX_NESTED_DEPTH = 4

/** 嵌套子树 schema：达到固定深度后只允许缺省 */
function nestedChildrenSchema(depth: number): z.ZodTypeAny {
  return depth < MAX_NESTED_DEPTH
    ? z.array(z.lazy(() => createPrintElementDataSchema(elementTypeSchema, depth + 1))).optional()
    : z.never().optional()
}

export function createTableCellSchema(depth: number): z.ZodTypeAny {
  const children = nestedChildrenSchema(depth)
  return z.object({
    dynamic: z.record(z.string(), z.string()).optional(),
    rules: z.array(dynamicRuleSchema).max(MAX_RULES_PER_ELEMENT).optional(),
    id: z.string().optional(),
    formatter: z.string().optional(),
    cellType: z.enum(['text', 'barcode', 'qrcode', 'image']).optional(),
    rowspan: z.number().int().positive().optional(),
    colspan: z.number().int().positive().optional(),
    merged: z.boolean().optional(),
    gridMaxSpan: z.number().int().positive().optional(),
    mergeSameValue: z.boolean().optional(),
    mergeSameValueMode: z.enum(['merge', 'hideDuplicate']).optional(),
    // 单元格容器模式：子树按本行上下文绑定后渲染于内容区原点
    children,
  }).catchall(z.unknown())
}

export function createTableRowSchema(depth: number): z.ZodTypeAny {
  return z.object({
    dynamic: z.record(z.string(), z.string()).optional(),
    rules: z.array(dynamicRuleSchema).max(MAX_RULES_PER_ELEMENT).optional(),
    id: z.string().optional(),
    type: z.enum(['header', 'data', 'grid', 'subtotal', 'footer', 'summary']).optional(),
    height: z.number().finite().nonnegative(),
    repeatOnPage: z.boolean().optional(),
    cells: z.array(createTableCellSchema(depth)),
  }).catchall(z.unknown())
}

// 兼容导出：保持既有名字可用，等价于根深度的 schema
export const tableCellSchema = createTableCellSchema(0)
export const tableRowSchema = createTableRowSchema(0)

/** 元素分边边框（types.ts:261-268/308）：四边各自 { width pt, style, color } */
const elementBorderEdgeSchema = z.object({
  width: z.number().finite().nonnegative(),
  style: z.string().optional(),
  color: z.union([z.string(), z.number()]).optional(),
}).catchall(z.unknown())

const bordersSchema = z.object({
  top: elementBorderEdgeSchema.optional(),
  right: elementBorderEdgeSchema.optional(),
  bottom: elementBorderEdgeSchema.optional(),
  left: elementBorderEdgeSchema.optional(),
}).catchall(z.unknown())

/**
 * 复合对象键的结构校验：OPTION_META 里这些键只标了 kind='object'，
 * 整块 z.unknown() 等于放行任意结构，AI 写错也检不出来，故在此逐个覆盖。
 * 存量兼容优先：内部字段一律 optional，只校验「出现了就必须是合法形状」。
 */
const STRUCTURED_OVERRIDES: Record<string, z.ZodTypeAny> = {
  // checked 同时接受布尔字面值与表达式字符串；OPTION_META 只有 text 一档，单档放不下
  checked: z.union([z.boolean(), z.string()]),
  dynamic: z.record(z.string(), z.string()).superRefine((record, ctx) => {
    for (const key of Object.keys(record)) {
      if (!isSafeStaticDynamicKey(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `dynamic 不支持写入属性：${key}`,
        })
      }
    }
  }),
  rules: z.array(dynamicRuleSchema).max(MAX_RULES_PER_ELEMENT),
  borders: bordersSchema,
  // 表格级默认边框：与单元格 borders 同结构，逐边兜底
  tableDefaultBorders: bordersSchema,
  pagination: z.object({
    pageable: z.boolean().optional(),
    keepWithNext: z.boolean().optional(),
  }).catchall(z.unknown()),
  tableGridPrefixColumns: z.number().int().nonnegative(),
  tableGridCellsPerRecord: z.number().int().positive(),
  tableGridRowsPerPage: z.number().int().positive(),
  layerNo: z.number().int().positive(),
  tablePagination: z.object({ enabled: z.boolean().optional() }).catchall(z.unknown()),
  tableColWidths: z.array(z.number().finite().nonnegative()),
  // tableRows 由 createElementOptionsSchema 按嵌套深度工厂提供
  // 扩展元素专属属性的结构校验由插件 optionMeta 与 strict 模式注册态负责
}

const optionalShape = Object.fromEntries(
  OPTION_KEYS.map(k => [
    k,
    (STRUCTURED_OVERRIDES[k] ?? optionValueSchema(OPTION_META[k])).optional(),
  ]),
)

/** 四个几何键是元素必填项，放最后展开以覆盖 optional() */
export function createElementOptionsSchema(depth: number): z.ZodTypeAny {
  const childSchema = nestedChildrenSchema(depth)
  return z.object({
    ...optionalShape,
    left: z.number().finite(),
    top: z.number().finite(),
    width: z.number().finite().nonnegative(),
    height: z.number().finite().nonnegative(),
    tableRows: z.array(createTableRowSchema(depth)).optional(),
    // 容器子树：元素数组，深度随所在层递增
    children: childSchema,
  }).catchall(z.unknown()).superRefine((value, ctx) => {
    const error = gridError(value as GridOptions)
    if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error, path: ['tableRows'] })
  })
}

export const elementOptionsSchema = createElementOptionsSchema(0)

/**
 * 按「元素类型 schema」构造元素 schema：默认仍是内置类型的严格 enum，
 * 校验器可按 legacy 宽松 / strict 注册态传入不同的 type schema（设计文档 §3.4）。
 */
export function createPrintElementDataSchema(typeSchema: z.ZodTypeAny = elementTypeSchema, depth = 0) {
  return z.object({
    id: z.string().optional(),
    // 类型必须落在 core 的 BuiltinElementType（或注册态）上：拼错（Text / tabel）过去整块放行，
    // 草稿会静默产出一个渲染端不认识的元素（element-factory 走 default 分支）
    type: typeSchema.optional(),
    options: createElementOptionsSchema(depth),
    printElementType: z.object({
      type: typeSchema,
      title: z.string().optional(),
      editable: z.boolean().optional(),
      formatter: z.string().optional(),
      styler: z.string().optional(),
    }).catchall(z.unknown()),
  }).catchall(z.unknown())
}

export const printElementDataSchema = createPrintElementDataSchema()

/** legacy 宽松通道：未知 type 交给校验器按注册态与拼写距离判定，不再由 zod 直接判死 */
export const legacyPrintElementDataSchema = createPrintElementDataSchema(z.string())

export const KNOWN_OPTION_KEYS = new Set<string>(OPTION_KEYS)
