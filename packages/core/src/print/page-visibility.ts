// 页面级可见性求值：复用 core 安全表达式/声明式规则引擎，禁止 eval / new Function。
// 供单模板、多页面模板、批量/拼版与设计器预览共用同一套顺序与语义。
import { safeEval } from '../render/expression-eval.js'
import {
  assertSafeExpressionDepth,
  evaluateDynamicRules,
  expressionReferencesPageNumbers,
  ruleReferencesPageNumbers,
} from '../render/dynamic-rules.js'
import type { TemplateData } from '../render/types.js'

/** 页面级可见性所需的最小模板字段 */
export type PageVisibilityPage = Pick<TemplateData, 'visible' | 'dynamic' | 'rules'>

/** 第二阶段页码上下文：pageIndex 从 1 开始，totalPages 为候选物理页总数 */
export interface PageVisibilityContext {
  pageIndex?: number
  totalPages?: number
}

export interface PageVisibilityEvaluation {
  visible: boolean
  /** 存在页码依赖且未提供页码上下文：需保留为候选页，待分页后第二阶段求值 */
  deferred: boolean
  /** 规则/表达式求值错误（非阻断，不使渲染崩溃） */
  errors: string[]
}

/** 页面可见性是否依赖页码（dynamic.visible 或启用规则引用 pageIndex / totalPages） */
export function pageVisibilityNeedsPageNumbers(page: PageVisibilityPage): boolean {
  const dynVis = page.dynamic?.visible
  if (typeof dynVis === 'string' && dynVis.trim()) {
    try {
      if (expressionReferencesPageNumbers(dynVis)) return true
    } catch {
      // 非法表达式不参与延迟判断，求值时按错误诊断处理并保留当前可见性
    }
  }
  if (Array.isArray(page.rules)) {
    for (const rule of page.rules) {
      if (!rule || typeof rule !== 'object' || rule.enabled === false) continue
      try {
        if (ruleReferencesPageNumbers(rule)) return true
      } catch {
        // 非法条件同上
      }
    }
  }
  return false
}

/**
 * 求值页面是否可见。
 * 顺序：page.visible → dynamic.visible → rules 按序合并 visible 补丁；支持 stopOnMatch。
 * 未提供页码上下文且存在页码依赖时返回 deferred=true（可见性暂定 true，留待第二阶段）。
 */
export function evaluatePageVisibility(
  page: PageVisibilityPage,
  data: Record<string, any> = {},
  ctx?: PageVisibilityContext,
): PageVisibilityEvaluation {
  const errors: string[] = []
  const deferred = pageVisibilityNeedsPageNumbers(page)
  const hasPageNumbers = typeof ctx?.pageIndex === 'number' && typeof ctx?.totalPages === 'number'
  if (deferred && !hasPageNumbers) {
    return { visible: true, deferred: true, errors }
  }
  const evalData = hasPageNumbers
    ? { ...data, pageIndex: ctx!.pageIndex!, totalPages: ctx!.totalPages! }
    : data
  let visible = page.visible !== false
  const dynVis = page.dynamic?.visible
  if (typeof dynVis === 'string' && dynVis.trim()) {
    try {
      assertSafeExpressionDepth(dynVis)
      visible = Boolean(safeEval(dynVis, evalData))
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err))
    }
  }
  if (Array.isArray(page.rules) && page.rules.length > 0) {
    const { patches, errors: ruleErrors } = evaluateDynamicRules(page.rules, evalData)
    errors.push(...ruleErrors)
    for (const p of patches) {
      if (p.key === 'visible') visible = Boolean(p.value)
    }
  }
  return { visible, deferred, errors }
}
