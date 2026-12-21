// 容器数据作用域解析：沿元素路径重放 div 的 dataSource 循环，得到当前元素所处对象作用域。
// 纯逻辑、无 DOM，设计器属性台/画布与后续服务端消费共用同一口径。
import { resolveElementPath } from '../element-path.js'
import type { ElementPath, NestedElementLike, TemplateInput } from '../element-path.js'
import { buildLoopItemContext, resolveDataSource } from '../../render/data-source.js'

export interface ContainerScopeResolution {
  /** 当前元素所处作用域对象（已按祖先 div 的循环项展开） */
  scope: Record<string, unknown>
  /** 当前元素自身 dataSource 命中的数组信息（未命中/非数组为 null） */
  loop: { total: number; index: number } | null
  /** 当前元素自身 dataSource 的原始解析结果（用于有效性提示） */
  ownSource: { key: string; value: unknown } | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function elementTypeOf(el: NestedElementLike): string {
  return String(el.type ?? el.printElementType?.type ?? '')
}

function evalPath(raw: string, data: Record<string, unknown>): unknown {
  return resolveDataSource(raw, data).value
}

/**
 * @param template 模板（多页或单页），用于逐级解析路径前缀
 * @param path 目标元素路径
 * @param rootData 数据根对象（宿主业务数据或内置 demo）
 * @param previewIndex 循环预览下标（元素 id → 记录下标），缺省 0
 */
export function resolveContainerScope<E extends NestedElementLike>(
  template: TemplateInput<E>,
  path: ElementPath,
  rootData: Record<string, unknown>,
  previewIndex?: (elementId: string) => number,
): ContainerScopeResolution {
  let scope: unknown = rootData
  let loop: ContainerScopeResolution['loop'] = null
  let ownSource: ContainerScopeResolution['ownSource'] = null
  for (let i = 0; i <= path.steps.length; i++) {
    const prefix: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, i) }
    const el = resolveElementPath(template, prefix)
    if (!el || elementTypeOf(el) !== 'div') continue
    const options = isRecord(el.options) ? el.options : {}
    const key = typeof options.dataSource === 'string' ? options.dataSource.trim() : ''
    if (!key) continue
    const parent = isRecord(scope) ? scope : {}
    const value = evalPath(key, parent)
    const isTarget = i === path.steps.length
    if (isTarget) ownSource = { key, value }
    if (!Array.isArray(value)) continue
    const index = Math.min(Math.max(0, previewIndex?.(el.id) ?? 0), Math.max(0, value.length - 1))
    const item = value[index]
    scope = item === undefined ? parent : buildLoopItemContext(parent, key, item)
    if (isTarget) loop = { total: value.length, index }
  }
  return { scope: isRecord(scope) ? scope : {}, loop, ownSource }
}
