// @worm-print-platform/core — 运行期块注册表与稳定 blockKey。
// 仅存在于 bindData 的产物上，不写回模板 JSON；供测量、textFit、分页、渲染与诊断共用。

import type { TemplateElement } from './types.js'

/** 绑定产出的一个运行期表格块实例 */
export interface RuntimeBlockInfo {
  blockKey: string
  elementId: string
  /** ElementPath 可读/稳定编码（与 elementPathKey 同口径） */
  path: string
  templateIndex: number
  /** 各层循环的原始数组 index，非过滤后序号 */
  loopItemIndexes: readonly number[]
  kind: 'table'
}

export interface RuntimeBlockRegistry {
  byKey: Map<string, RuntimeBlockInfo>
  byElement: Map<string, RuntimeBlockInfo[]>
}

export function createRuntimeBlockRegistry(): RuntimeBlockRegistry {
  return { byKey: new Map(), byElement: new Map() }
}

/**
 * 嵌套表格运行期块键：路径段经 encodeURIComponent 编码，以 `::` 分隔循环索引与模板下标。
 * 不含原始 `#`，保证 `${blockKey}#${kind}#${rowIndex}:${colIndex}` 可被 parseCellFitKey 无歧义解析。
 */
export function createNestedTableBlockKey(
  pathKey: string,
  loopItemIndexes: readonly number[],
  templateIndex: number,
): string {
  return `${encodeURIComponent(pathKey)}::${loopItemIndexes.join(',') || '-'}::${templateIndex}`
}

// 实例引用与注册表信息分离存放，避免给 RuntimeBlockInfo 增加可枚举的运行期字段。
const blockInstances = new WeakMap<RuntimeBlockInfo, TemplateElement>()

export function setRuntimeBlockInstance(info: RuntimeBlockInfo, instance: TemplateElement): void {
  blockInstances.set(info, instance)
}

export function getRuntimeBlockInstance(info: RuntimeBlockInfo): TemplateElement | undefined {
  return blockInstances.get(info)
}

export function registerRuntimeBlock(
  registry: RuntimeBlockRegistry,
  info: RuntimeBlockInfo,
  instance?: TemplateElement,
): void {
  registry.byKey.set(info.blockKey, info)
  const list = registry.byElement.get(info.elementId) ?? []
  list.push(info)
  registry.byElement.set(info.elementId, list)
  if (instance) setRuntimeBlockInstance(info, instance)
}
