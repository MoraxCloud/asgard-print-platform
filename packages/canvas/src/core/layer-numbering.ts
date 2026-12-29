// 设计态图层稳定编号：按元素类型统一号池补齐 options.layerNo，删除不重排、不复用。
import { collectLayerTree } from '@worm-print-platform/core'
import type { RuntimeElement, TemplateData } from '@worm-print-platform/core/designer'

/** 就地遍历全模板元素树，按类型号池为缺失或非法 layerNo 的元素分配 max + 1。 */
export function ensureLayerNumbers(pages: TemplateData[]): void {
  const pools = new Map<string, number>()
  const seen = new Map<string, Set<number>>()
  for (const page of pages) {
    const roots = collectLayerTree({
      elements: page.elements,
      header: page.header,
      footer: page.footer,
    } as never)
    const visit = (nodes: typeof roots): void => {
      for (const node of nodes) {
        const element = node.element
        if (element) {
          const options = element.options as RuntimeElement['options']
          const type = String(element.printElementType?.type ?? (element as { type?: string }).type ?? '')
          const max = pools.get(type) ?? 0
          const current = options.layerNo
          const used = seen.get(type) ?? (seen.set(type, new Set()), seen.get(type)!)
          const valid = typeof current === 'number' && Number.isInteger(current) && current > 0 && !used.has(current)
          const next = valid ? current : max + 1
          options.layerNo = next
          pools.set(type, Math.max(max, next))
          used.add(next)
        }
        visit(node.children)
      }
    }
    visit(roots)
  }
}
