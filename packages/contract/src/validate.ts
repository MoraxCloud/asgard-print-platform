import { z } from 'zod'
import type { TemplateData, MultiPageTemplateData } from '@worm-print-platform/core/designer'
import { getElementPluginKinds, getElementPluginById, getExportPluginById } from '@worm-print-platform/core/designer'
import {
  containerChildRejection, elementBorderSideMm, forEachNestedElement, getAncestorContainerTypes,
  layoutDivItems, MAX_TABLE_CELL_DIV_DEPTH, resolveContainerPadding, resolveDivPaginationMode,
  resolveElementPath, resolveElementPathAddress, resolveTableWidthMm, t,
  type ContainerHost, type ElementPath, type ElementPathStep, type NestedElementLike, type TemplateInput,
} from '@worm-print-platform/core'
import type { OptionIssue } from './units.js'
import { DEPRECATED_OPTION_KEYS, FORBIDDEN_OPTION_KEYS } from './option-meta.js'
import {
  elementTypeSchema, createPrintElementDataSchema, KNOWN_OPTION_KEYS,
} from './schema/element.js'
import { createTemplateDataSchema, createMultiPageTemplateDataSchema } from './schema/template.js'

export interface ValidationResult {
  ok: boolean
  issues: OptionIssue[]
  deprecatedHits: string[]
  unknownKeys: string[]
  data?: TemplateData | MultiPageTemplateData
}

/** 校验模式：无 plugins 清单 = 历史模板宽松通道；有清单 = 按注册态强校验（设计文档 §3.4） */
export type ValidationMode = 'legacy' | 'strict'

interface PluginDeclaration { id: string; version?: string }

/** zod 路径 → 可读路径：['elements',0,'options','width'] → elements[0].options.width
 *  zod 4 的 issue.path 是 PropertyKey[]（symbol 也可能出现），统一按字符串渲染 */
function joinPath(path: readonly PropertyKey[]): string {
  let out = ''
  for (const seg of path) {
    if (typeof seg === 'number') out += `[${seg}]`
    else out += out ? `.${String(seg)}` : String(seg)
  }
  return out
}

/** 收集模板顶层（含多页 wrapper 与其各页）的 plugins 清单；键存在即进入 strict 模式 */
function collectPluginDeclarations(input: unknown): { declared: boolean; list: PluginDeclaration[] } {
  let declared = false
  const list: PluginDeclaration[] = []
  const read = (raw: unknown) => {
    if (!Array.isArray(raw)) return
    declared = true
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const o = item as Record<string, unknown>
      if (typeof o.id !== 'string' || !o.id) continue
      list.push({ id: o.id, ...(typeof o.version === 'string' ? { version: o.version } : {}) })
    }
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { declared, list }
  const root = input as Record<string, unknown>
  if ('plugins' in root) {
    declared = true
    read(root.plugins)
  }
  if (Array.isArray(root.pages)) {
    for (const page of root.pages) {
      if (page && typeof page === 'object' && 'plugins' in (page as object)) {
        declared = true
        read((page as Record<string, unknown>).plugins)
      }
    }
  }
  return { declared, list }
}

/** 内置类型 ∪ 当前进程已注册的插件类型（与渲染端共用 core 注册表，避免两端判定漂移） */
function allowedElementTypes(): string[] {
  return [...new Set<string>([
    ...(elementTypeSchema.options as readonly string[]),
    ...getElementPluginKinds().map(({ kind }) => kind.type),
  ])]
}

/** 插件以 optionMeta 声明的专属属性键：legacy 通道不得把它们误报成「契约未知键」 */
function pluginOptionKeys(): Set<string> {
  const keys = new Set<string>()
  for (const { kind } of getElementPluginKinds()) {
    for (const key of Object.keys(kind.optionMeta ?? {})) keys.add(key)
  }
  return keys
}

/**
 * 递归扫 options 层：废弃键与未知键都只降级为 warning，不能把存量模板判死。
 * knownKeys 允许调用方把注册态的插件属性键并入已知集合（strict 模式下未知键升级为 error）。
 */
function scanKeys(
  node: unknown,
  path: string,
  hits: string[],
  unknown: string[],
  knownKeys: Set<string>,
) {
  if (Array.isArray(node)) {
    node.forEach((item, i) => scanKeys(item, `${path}[${i}]`, hits, unknown, knownKeys))
    return
  }
  if (!node || typeof node !== 'object') return
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    const child = path ? `${path}.${key}` : key
    if (path === 'options' || path.endsWith('.options')) {
      if (FORBIDDEN_OPTION_KEYS.includes(key as never)) continue
      if (DEPRECATED_OPTION_KEYS.includes(key)) hits.push(child)
      else if (!knownKeys.has(key)) unknown.push(child)
    }
    scanKeys(value, child, hits, unknown, knownKeys)
  }
}

/**
 * type 与 printElementType.type 不一致只给 warning：渲染端按 `el.type || printElementType.type || 'text'`
 * 分派（html-generator.ts:437），两者都写但写错一个仍会按前者出图，属可运行但易困惑的状态。
 */
function scanTypeMismatch(node: unknown, path: string, issues: OptionIssue[]) {
  if (Array.isArray(node)) {
    node.forEach((item, i) => scanTypeMismatch(item, `${path}[${i}]`, issues))
    return
  }
  if (!node || typeof node !== 'object') return
  const obj = node as Record<string, unknown>
  const meta = obj.printElementType as { type?: string } | undefined
  if (typeof obj.type === 'string' && typeof meta?.type === 'string' && obj.type !== meta.type) {
    issues.push({
      path,
      level: 'warning',
      message: `type='${obj.type}' 与 printElementType.type='${meta.type}' 不一致；渲染按 type 分派，printElementType.type 只是兜底`,
    })
  }
  for (const [key, value] of Object.entries(obj)) {
    scanTypeMismatch(value, path ? `${path}.${key}` : key, issues)
  }
}

/** 遍历模板里所有「元素」对象（带 options 的对象），不深入 options 内部 */
function forEachElement(
  node: unknown,
  path: string,
  cb: (element: Record<string, unknown>, path: string) => void,
) {
  if (Array.isArray(node)) {
    node.forEach((item, i) => forEachElement(item, `${path}[${i}]`, cb))
    return
  }
  if (!node || typeof node !== 'object') return
  const obj = node as Record<string, unknown>
  if (obj.options && typeof obj.options === 'object'
    && (typeof obj.type === 'string' || obj.printElementType)) {
    cb(obj, path)
  }
  for (const [key, value] of Object.entries(obj)) {
    if (key === 'options') continue
    forEachElement(value, path ? `${path}.${key}` : key, cb)
  }
}

/**
 * 明显拼写错误判定（大小写不敏感）：完全相同 / 一次替换或增删 / 一次相邻转置。
 * 例如 'Text'→'text'、'tabel'→'table' 命中，'signature' 这类全新自定义类型不命中。
 */
function isNearMiss(a: string, b: string): boolean {
  const x = a.toLowerCase()
  const y = b.toLowerCase()
  if (x === y) return true
  if (Math.abs(x.length - y.length) > 1) return false
  if (x.length === y.length) {
    const diff: number[] = []
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) diff.push(i)
    if (diff.length === 1) return true
    return diff.length === 2 && diff[1] === diff[0] + 1
      && x[diff[0]] === y[diff[1]] && x[diff[1]] === y[diff[0]]
  }
  const short = x.length < y.length ? x : y
  const long = x.length < y.length ? y : x
  let i = 0
  let j = 0
  let skipped = false
  while (i < short.length && j < long.length) {
    if (short[i] === long[j]) { i++; j++; continue }
    if (skipped) return false
    skipped = true
    j++
  }
  return true
}

/** legacy 通道的类型判定：拼写错误仍 error，其余未知 type 只 warning（不判死历史模板） */
function scanUnknownTypes(input: unknown, allowed: readonly string[], issues: OptionIssue[]) {
  forEachElement(input, '', (el, path) => {
    const check = (value: unknown, keyPath: string) => {
      if (typeof value !== 'string' || !value) return
      if (allowed.includes(value)) return
      const near = allowed.some(type => isNearMiss(value, type))
      issues.push({
        path: keyPath,
        level: near ? 'error' : 'warning',
        message: near
          ? `元素类型「${value}」与内置/已注册类型仅一步之差，疑似拼写错误（可用类型：${allowed.join('、')}）`
          : `未知元素类型「${value}」：legacy 宽松模式放行；若来自插件请确认已引入对应包，或在模板顶层声明 plugins 清单启用强校验（可用类型：${allowed.join('、')}）`,
      })
    }
    check(el.type, `${path}.type`)
    const meta = el.printElementType as Record<string, unknown> | undefined
    if (meta) check(meta.type, `${path}.printElementType.type`)
  })
}

/** strict 通道：模板声明的插件必须在当前进程已注册，且版本一致；否则明确报错而非静默出空纸 */
function scanPluginDeclarations(list: readonly PluginDeclaration[], issues: OptionIssue[]) {
  for (const decl of list) {
    const plugin = getElementPluginById(decl.id) ?? getExportPluginById(decl.id)
    if (!plugin) {
      issues.push({
        path: 'plugins',
        level: 'error',
        message: `MISSING_PLUGIN：模板声明了插件「${decl.id}」，但当前进程未注册该插件；请在宿主引入对应包（服务端按部署白名单装配），不要静默出空纸`,
      })
      continue
    }
    if (decl.version && plugin.version !== decl.version) {
      issues.push({
        path: 'plugins',
        level: 'error',
        message: `PLUGIN_VERSION_MISMATCH：插件「${decl.id}」模板声明 ${decl.version}，当前进程注册的是 ${plugin.version}；请升级宿主依赖或重新导出模板`,
      })
    }
  }
}

/**
 * ElementPath → 可读路径，沿用 joinPath 的 `[i]` / `.key` 规则：
 * `l1.children[t1]`、`tb.tableRows[0].cells[1].children[x]`。
 */
function formatElementPath(path: ElementPath): string {
  let out = path.rootId
  for (const step of path.steps) {
    out += step.relation === 'cell'
      ? `.tableRows[${step.row}].cells[${step.column}]`
      : `.${step.relation}[${step.id}]`
  }
  return out
}

/** 解析元素所在容器宿主（tableCell / div / cell）；顶层元素返回 undefined */
function nestedHost(template: TemplateInput, path: ElementPath): ContainerHost | undefined {
  const steps = path.steps
  const last = steps[steps.length - 1]
  if (!last || last.relation !== 'children') return undefined
  const prev = steps.length >= 2 ? steps[steps.length - 2] : undefined
  if (prev?.relation === 'cell') return 'tableCell'
  const parent = resolveElementPath(template, { rootId: path.rootId, steps: steps.slice(0, -1) })
  const parentType = parent?.type ?? parent?.printElementType?.type
  if (parentType === 'div') return 'div'
  if (parentType === 'cell') return 'cell'
  return undefined
}

/** 沿路径取表格行与单元格：仅对「单元格的直接子元素」有效 */
function tableCellAt(
  template: TemplateInput,
  path: ElementPath,
): { row: Record<string, unknown>; cell: Record<string, unknown> } | undefined {
  const steps = path.steps
  if (steps.length < 2) return undefined
  const cellStep = steps[steps.length - 2]
  if (cellStep.relation !== 'cell') return undefined
  const table = resolveElementPath(template, { rootId: path.rootId, steps: steps.slice(0, -2) })
  const rows = (table?.options as Record<string, unknown> | undefined)?.tableRows
  const row = Array.isArray(rows) ? rows[cellStep.row] as Record<string, unknown> | undefined : undefined
  const cells = row?.cells
  const cell = Array.isArray(cells) ? cells[cellStep.column] as Record<string, unknown> | undefined : undefined
  return row && cell ? { row, cell } : undefined
}

const REMOVED_ELEMENT_TYPES = new Set(['layoutContainer', 'loopContainer', 'recordList', 'htmlDiv'])

function isInHeaderOrFooterZone(template: TemplateInput, rootId: string): boolean {
  const pages = 'pages' in template ? template.pages : [template]
  for (const page of pages) {
    if ((page.header?.elements ?? []).some(e => e.id === rootId)) return true
    if ((page.footer?.elements ?? []).some(e => e.id === rootId)) return true
  }
  return false
}

function finiteNonNeg(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
}

/** 结构化契约诊断：code 与消息 [code] 前缀一致，正文由 core/i18n 生成 */
function pushDiagnostic(
  issues: OptionIssue[],
  path: string,
  code: string,
  key: string,
  params: Record<string, string | number> = {},
): void {
  issues.push({ path, level: 'warning', code, message: `[${code}] ${t(key, params)}` })
}

/** 容器内容盒宽（mm）：扣内边距与左右边框 */
function containerInnerWidthMm(opts: Record<string, unknown>): number {
  const pad = resolveContainerPadding(opts)
  const borderW = elementBorderSideMm(opts, 'left') + elementBorderSideMm(opts, 'right')
  return Math.max(0, finiteNonNeg(opts.width) - pad.left - pad.right - borderW)
}

/** 子项可用宽（mm）：固定列位时按单列宽折算，与 core 的 layoutDivItems 同口径 */
function containerContentWidthMm(opts: Record<string, unknown>): number {
  const inner = containerInnerWidthMm(opts)
  if (opts.direction === 'column') return inner
  const cols = Math.max(0, Math.floor(finiteNonNeg(opts.columns)))
  if (cols === 0) return inner
  const gapX = finiteNonNeg(opts.gapX, 1)
  return Math.max(0, (inner - gapX * (cols - 1)) / cols)
}

function isGridTable(opts: Record<string, unknown>): boolean {
  const rows = Array.isArray(opts.tableRows) ? opts.tableRows : []
  return rows.some((r) => (r as Record<string, unknown> | undefined)?.type === 'grid')
}

/** 显式跨页专属配置：表头/表脚 repeatOnPage 或 tableGridRowsPerPage */
function hasExplicitCrossPageConfig(opts: Record<string, unknown>): boolean {
  const rows = Array.isArray(opts.tableRows) ? opts.tableRows : []
  const repeat = rows.some((r) => {
    const row = r as Record<string, unknown> | undefined
    return Boolean(row && (row.type === 'header' || row.type === 'footer') && row.repeatOnPage === true)
  })
  return repeat || finiteNonNeg(opts.tableGridRowsPerPage) > 0
}

/** 嵌套表格是否参与跨页切片：页面顶层动态 div 直接子级 + 表格自身分页规则（网格按网格规范） */
function isSplittableNestedTable(opts: Record<string, unknown>, topLevelDynamic: boolean): boolean {
  if (!topLevelDynamic) return false
  if (isGridTable(opts)) return true
  return (opts.tablePagination as { enabled?: boolean } | undefined)?.enabled !== false
}

/** 嵌套表格静态诊断：原子降级、宽度溢出与同一视觉行多个可切片表格 */
function validateNestedTableDiagnostics(
  el: NestedElementLike,
  path: ElementPath,
  label: string,
  parent: NestedElementLike,
  issues: OptionIssue[],
  multiSplitRows: Set<string>,
): void {
  const opts = el.options as Record<string, unknown>
  const parentOpts = parent.options as Record<string, unknown>
  const id = typeof el.id === 'string' && el.id ? el.id : label
  const containerId = typeof parent.id === 'string' && parent.id ? parent.id : formatElementPath({
    rootId: path.rootId, steps: path.steps.slice(0, -1),
  })
  const topLevelDynamic = path.steps.length === 1
    && resolveDivPaginationMode(parentOpts.paginationMode) === 'dynamic'
  const isGrid = isGridTable(opts)
  const atomicByHost = !topLevelDynamic
  const atomicByTable = !isGrid && (opts.tablePagination as { enabled?: boolean } | undefined)?.enabled === false
  const atomic = atomicByHost || atomicByTable

  if (atomic && !isGrid && hasExplicitCrossPageConfig(opts)) {
    pushDiagnostic(issues, label, 'nested-table.pagination-ignored', 'nested-table.pagination-ignored', { id })
  }
  if (atomicByHost) {
    pushDiagnostic(issues, label, 'nested-table.indirect-split', 'nested-table.indirect-split', { id })
  }

  const tableWidth = resolveTableWidthMm(opts)
  const contentWidth = containerContentWidthMm(parentOpts)
  if (tableWidth > contentWidth + 1e-6) {
    const key = resolveDivPaginationMode(parentOpts.paginationMode) === 'dynamic'
      ? 'nested-table.width-overflow.dynamic'
      : 'nested-table.width-overflow'
    pushDiagnostic(issues, label, 'nested-table.width-overflow', key, {
      id, containerId, tableWidth, contentWidth,
    })
  }

  if (!topLevelDynamic) return
  const children = Array.isArray(parentOpts.children) ? parentOpts.children : []
  const visualRows = layoutDivItems(
    children.map((child) => {
      const childOpts = (child as Record<string, unknown>)?.options as Record<string, unknown> | undefined
      return { width: finiteNonNeg(childOpts?.width), height: finiteNonNeg(childOpts?.height) }
    }),
    {
      innerWidth: containerInnerWidthMm(parentOpts),
      direction: parentOpts.direction === 'column' ? 'column' : 'row',
      columns: Math.max(0, Math.floor(finiteNonNeg(parentOpts.columns))),
      gapX: finiteNonNeg(parentOpts.gapX, 1),
      gapY: finiteNonNeg(parentOpts.gapY),
      wrap: parentOpts.wrap !== false,
      autoSpan: parentOpts.autoSpan === true,
      maxSpan: Math.max(1, Math.floor(finiteNonNeg(parentOpts.maxSpan, 2))),
    },
  )
  for (const row of visualRows) {
    const splittable = row.items.filter((item) => {
      const child = children[item.itemIndex] as Record<string, unknown> | undefined
      const childOpts = child?.options as Record<string, unknown> | undefined
      const type = child?.type ?? (child?.printElementType as { type?: string } | undefined)?.type
      return type === 'table' && childOpts !== undefined && isSplittableNestedTable(childOpts, true)
    }).length
    if (splittable > 1) {
      const key = `${containerId}#${row.rowIndex}`
      if (!multiSplitRows.has(key)) {
        multiSplitRows.add(key)
        pushDiagnostic(issues, label, 'nested-table.multi-split-row', 'nested-table.multi-split-row', {
          containerId, rowIndex: row.rowIndex,
        })
      }
    }
  }
}

/**
 * 嵌套容器语义（结构 schema 管不到的跨字段规则）：宿主白名单、容器组合与深度、
 * 嵌套元素不支持的顶层属性、容器自身字段、表格单元格专项。
 */
function validateContainerSemantics(template: TemplateInput, issues: OptionIssue[]): void {
  const multiSplitRows = new Set<string>()
  forEachNestedElement(template, (el, path) => {
    const type = el.type ?? el.printElementType?.type
    const label = formatElementPath(path)
    const opts = el.options as Record<string, unknown>
    // R10：递归校验同父 ID 唯一（只要求同父，不要求全局唯一；单元格可跨列复用 ID）
    const address = resolveElementPathAddress(template, path)
    if (address && el.id) {
      const sameId = address.siblings.filter((s) => s.id === el.id)
      if (sameId.length > 1 && sameId[0] === el) {
        issues.push({ path: label, message: `[duplicate-id] 同一父容器内元素 ID 重复：${el.id}`, level: 'error' })
      }
    }
    if (type && REMOVED_ELEMENT_TYPES.has(type)) {
      issues.push({ path: label, message: `已移除的容器类型 ${type}，请改用布局容器（div）或区块（cell）`, level: 'error' })
      return
    }
    if (opts.itemTemplate !== undefined) {
      issues.push({ path: label, message: 'itemTemplate 已移除，循环改为在布局容器（div）上配置 dataSource', level: 'error' })
    }
    if (type !== 'div' && type !== 'cell' && Array.isArray(opts.children) && opts.children.length > 0) {
      issues.push({ path: label, message: '只有布局容器（div）和区块（cell）可以拥有 children', level: 'error' })
    }
    if (type === 'div') {
      const isDynamic = opts.paginationMode === 'dynamic'
      const hasPlaceholders = (typeof opts.fixedColumns === 'number' && opts.fixedColumns > 0)
        || (typeof opts.fixedRows === 'number' && opts.fixedRows > 0)
      if (isDynamic && hasPlaceholders) {
        issues.push({ path: label, message: '[div.placeholders-in-dynamic] 动态模式同时配置了固定列/行，固定占位将被忽略', level: 'warning' })
      }
      if (isDynamic && path.steps.length === 0 && isInHeaderOrFooterZone(template, path.rootId)) {
        issues.push({ path: label, message: '[div.dynamic-in-zone] 页眉/页脚区不允许使用动态分页模式', level: 'error' })
      }
      if (isDynamic && path.steps.some(s => s.relation === 'cell')) {
        issues.push({ path: label, message: '[div.dynamic-in-table-cell] 表格单元格内的布局容器不支持动态分页，将按 fixed 处理并裁剪', level: 'warning' })
      }
    }

    const host = nestedHost(template, path)
    if (!host) return
    const ancestors = getAncestorContainerTypes(template, path)
    const rejection = containerChildRejection(host, type ?? '', ancestors, {
      inZone: isInHeaderOrFooterZone(template, path.rootId),
    })
    if (rejection === 'type-not-allowed') {
      const code = host === 'div' ? 'div.invalid-child' : (host === 'cell' ? 'cell.container-child' : 'container.invalid-child')
      issues.push({ path: label, message: `[${code}] 嵌套层级不允许元素类型 ${type ?? '（未声明）'}`, level: 'error' })
    } else if (rejection === 'table-in-table-ancestor' || rejection === 'table-in-zone') {
      const code = `nested-table.${rejection === 'table-in-table-ancestor' ? 'in-table-ancestor' : 'in-zone'}`
      issues.push({ path: label, code, message: `[${code}] ${t(code)}`, level: 'error' })
    } else if (rejection) {
      const code = type === 'div' ? 'div.depth-exceeded' : 'cell.depth-exceeded'
      const ancestorDivCount = ancestors.filter(t => t === 'div').length
      // 表格单元格内的第 3 层及更深 div 是存量结构：继续可用，只提示收敛，不阻断加载与出纸
      const legacyTableCellDiv = type === 'div'
        && ancestors.includes('table')
        && ancestorDivCount >= MAX_TABLE_CELL_DIV_DEPTH
      issues.push({
        path: label,
        message: legacyTableCellDiv
          ? `[${code}] 表格单元格内新建仅允许 ${MAX_TABLE_CELL_DIV_DEPTH} 层布局容器；该模板为存量 ${ancestorDivCount + 1} 层结构，继续可用，建议后续收敛`
          : `[${code}] 容器放置规则不满足（容器组合或深度超限）`,
        level: legacyTableCellDiv ? 'warning' : 'error',
      })
    }
    if (opts.fixed !== undefined || opts.groupId !== undefined || opts.repeatOnEveryPage !== undefined) {
      issues.push({ path: label, message: '嵌套元素不支持固定尺寸、分组或每页重复', level: 'error' })
    }

    if (type === 'table' && host === 'div' && !rejection) {
      const parent = resolveElementPath(template, { rootId: path.rootId, steps: path.steps.slice(0, -1) })
      if (parent) {
        validateNestedTableDiagnostics(el, path, label, parent, issues, multiSplitRows)
      }
    }

    if (host !== 'tableCell') return
    const hit = tableCellAt(template, path)
    if (!hit) return
    if (hit.row.type === 'grid') {
      issues.push({ path: label, message: '网格行单元格不能包含子元素', level: 'error' })
    }
    const formatter = hit.cell.formatter
    const hasContent = (typeof formatter === 'string' && formatter.trim() !== '')
      || (typeof hit.cell.cellType === 'string' && hit.cell.cellType !== 'text')
    if (hasContent && Array.isArray(hit.cell.children) && hit.cell.children.length > 0) {
      issues.push({ path: label, message: '已有内容或非文本类型的单元格不能包含子元素', level: 'error' })
    }
  })
}

/** 模板顶层或页面带 dataSourceVersion=2 即进入新数据口径 */
function isDataSourceV2(input: unknown): boolean {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const root = input as Record<string, unknown>
  if (root.dataSourceVersion === 2) return true
  return Array.isArray(root.pages) && root.pages.some(p =>
    !!p && typeof p === 'object' && (p as Record<string, unknown>).dataSourceVersion === 2)
}

/** 新规模板：所有显式 dataSource 必须是 {expr} 表达式；流式列表必须显式声明 dataSource */
function scanStrictDataSource(input: unknown, issues: OptionIssue[]) {
  forEachElement(input, '', (element, path) => {
    const type = String(element.type ?? (element.printElementType as { type?: string } | undefined)?.type ?? '')
    const opts = element.options as Record<string, unknown> | undefined
    if (!opts) return
    const raw = opts.dataSource
    if (raw === undefined || raw === null || raw === '') {
      if (type === 'flowList') {
        issues.push({
          path: `${path}.options.dataSource`, level: 'error',
          message: 'dataSourceVersion=2 要求流式列表显式声明 {expr} 数据源',
        })
      }
      return
    }
    if (typeof raw !== 'string' || !/^\{[^}]+\}$/.test(raw.trim())) {
      issues.push({
        path: `${path}.options.dataSource`, level: 'error',
        message: 'dataSourceVersion=2 要求数据源统一为 {expr} 表达式',
      })
    }
  })
}

export function validateTemplateJson(input: unknown): ValidationResult {
  const isMultiPage = !Array.isArray(input) && !!input
    && Array.isArray((input as MultiPageTemplateData).pages)

  const { declared, list } = collectPluginDeclarations(input)
  const mode: ValidationMode = declared ? 'strict' : 'legacy'
  const allowed = allowedElementTypes()

  // strict 按「内置 ∪ 已注册」构造 enum；legacy 放开为 string，再由 scanUnknownTypes 分级判定
  const typeSchema = mode === 'strict'
    ? z.enum(allowed as [string, ...string[]])
    : z.string()
  const elementSchema = createPrintElementDataSchema(typeSchema)
  const pageSchema = createTemplateDataSchema(elementSchema)
  const multiPageSchema = createMultiPageTemplateDataSchema(pageSchema)

  const issues: OptionIssue[] = []
  const deprecatedHits: string[] = []
  const unknownKeys: string[] = []
  let data: TemplateData | MultiPageTemplateData | undefined

  // 两个 schema 分别 safeParse：联合类型的 narrowing 取不到 error.issues，显式分支更直白
  const parsed = isMultiPage
    ? multiPageSchema.safeParse(input)
    : pageSchema.safeParse(input)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push({ path: joinPath(issue.path), message: issue.message, level: 'error' })
    }
  } else {
    data = parsed.data as TemplateData | MultiPageTemplateData
    forEachElement(data, '', element => {
      const options = element.options as Record<string, unknown>
      delete options.script
    })
    // 多页时 forEachNestedElement 内部按页展开，无需在外层再拆
    validateContainerSemantics(data as unknown as TemplateInput, issues)
  }

  const knownKeys = new Set<string>([...KNOWN_OPTION_KEYS, ...pluginOptionKeys()])
  scanKeys(input, '', deprecatedHits, unknownKeys, knownKeys)
  forEachElement(input, '', (element, path) => {
    if (element.options && typeof element.options === 'object' && Object.hasOwn(element.options, 'script')) {
      issues.push({
        path: `${path}.options.script`,
        level: 'error',
        message: '元素运行时脚本已移除，请改用 dynamic 表达式规则',
      })
    }
  })
  scanTypeMismatch(input, '', issues)
  if (isDataSourceV2(input)) scanStrictDataSource(input, issues)
  if (mode === 'legacy') scanUnknownTypes(input, allowed, issues)
  else scanPluginDeclarations(list, issues)

  for (const hit of deprecatedHits) {
    issues.push({ path: hit, message: '该键已废弃，读取兼容但新模板不应写入', level: 'warning' })
  }
  for (const key of unknownKeys) {
    issues.push({
      path: key,
      message: mode === 'strict'
        ? '契约未知键：strict 模式按注册态强校验，请改用插件 optionMeta 声明的属性'
        : '契约未知键：渲染端会忽略，疑似拼写错误或模型臆造',
      level: mode === 'strict' ? 'error' : 'warning',
    })
  }

  if (data) {
    const pages = 'pages' in data ? data.pages : [data]
    for (const page of pages) {
      if (!(page as { unit?: string }).unit) {
        issues.push({
          path: 'unit',
          message: '模板缺 unit，读取时按 pt 迁移（见 core designer/utils/migrate.ts）',
          level: 'warning',
        })
      }
    }
  }

  return { ok: issues.every(i => i.level !== 'error'), issues, deprecatedHits, unknownKeys, data }
}
