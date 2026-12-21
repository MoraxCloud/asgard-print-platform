// 表格兼容 harness 的运行底座：加载 core/contract 构建产物、渲染固定样例、合成测量值。
// 只做「跑」，不写判据（判据在 assert.mjs，规范在 testing/plans/table-compat.md）。
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const ROOT = fileURLToPath(new URL('../../../..', import.meta.url))

export class EnvironmentError extends Error {}

async function loadModule(relativePath, override) {
  const target = override ? resolve(override) : resolve(ROOT, relativePath)
  if (!existsSync(target)) {
    throw new EnvironmentError(
      `缺少构建产物：${target}\n请先运行 npm run build -w @worm-print-platform/core（contract 同理）。`,
    )
  }
  return import(pathToFileURL(target).href)
}

export async function loadCore(coreModule) {
  return loadModule('packages/core/dist/index.js', coreModule)
}

export async function loadDesigner(coreModule) {
  const override = coreModule ? resolve(coreModule, '..', 'designer', 'index.js') : undefined
  return loadModule('packages/core/dist/designer/index.js', override)
}

export async function loadContract() {
  return loadModule('packages/contract/dist/index.js')
}

/** 递归收集元素（含 children、表格模板行）。 */
export function walkElements(elements, visit) {
  for (const el of elements ?? []) {
    visit(el)
    walkElements(el.options?.children, visit)
    for (const row of el.options?.tableRows ?? []) {
      for (const cell of row.cells ?? []) walkElements(cell.children, visit)
    }
  }
}

/**
 * 合成测量值。真实测量需要浏览器 DOM，本 harness 在 Node 下用确定性规则：
 * 表格按绑定后 _renderRows 逐行给高，其它元素取设计高度。
 */
export function measure(bound) {
  const map = new Map()
  walkElements(bound.elements, (el) => {
    if (el.type === 'table') {
      const rows = el.options?._renderRows ?? []
      const rowH = Number(el.options?.rowHeight ?? 8)
      const heights = rows.map((row) => Number(row.height ?? rowH))
      map.set(el.id, {
        id: el.id,
        measuredHeight: heights.reduce((sum, h) => sum + h, 0),
        measuredRowHeights: heights,
        repeatHeaderHeight: Number(el.options?._repeatHeaderCount ?? 0) * rowH,
      })
    } else {
      map.set(el.id, { id: el.id, measuredHeight: Number(el.options?.height ?? 10) })
    }
  })
  return map
}

export function render(core, template, printData = {}) {
  // 与生产管线一致：绑定前先注册内置容器插件（循环项/布局子元素绑定依赖它）。
  core.ensureBuiltinContainerPlugins?.()
  const bound = core.bindData(template, printData)
  const pages = core.paginate(bound, measure(bound))
  const html = core.generateHtml(bound, pages, printData)
  return { bound, pages, html }
}

/** 独立实现循环容器容量公式，不复用 core，避免「同源同错」。 */
export function independentCellCapacity(options) {
  const padding = Number(options.padding ?? 0)
  const innerWidth = Math.max(0, Number(options.width ?? 60) - padding * 2)
  const innerHeight = Math.max(0, Number(options.height ?? 30) - padding * 2)
  const itemWidth = Number(options.itemWidth ?? 20)
  const itemHeight = Number(options.itemHeight ?? 8)
  const gapX = Number(options.gapX ?? 1)
  const gapY = Number(options.gapY ?? 0)
  const fit = (limit, size, gap) => size <= 0 ? 0 : Math.max(0, Math.floor((limit + gap) / (size + gap)))
  if (options.direction === 'column') return fit(innerHeight, itemHeight, gapY)
  const columns = options.wrap === false ? 1 : fit(innerWidth, itemWidth, gapX)
  return columns * fit(innerHeight, itemHeight, gapY)
}

export function findElement(elements, id) {
  let hit
  walkElements(elements, (el) => {
    if (el.id === id) hit = el
  })
  return hit
}
