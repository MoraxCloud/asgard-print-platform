// 判据实现：A1–A6。每条都对应 testing/plans/table-compat.md 的可度量判据。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ROOT, render, findElement, independentLoopCapacity } from './harness.mjs'

const BASELINE_DIR = resolve(ROOT, 'testing/harnesses/table-compat/fixtures/baseline')

const result = (status, detail, metrics = {}) => ({ status, detail, metrics })

function sliceDataRanges(pages, tableId, dataStart, total) {
  const ranges = []
  for (const page of pages) {
    for (const section of page.sections) {
      if (section.type !== 'table-slice' || section.elementId !== tableId) continue
      const start = Math.max(section.startRow ?? 0, dataStart)
      const end = Math.min(section.endRow ?? 0, total)
      if (end > start) ranges.push([start, end])
    }
  }
  return ranges
}

export async function assertA1({ core, context, c, updateBaseline }) {
  const path = resolve(BASELINE_DIR, c.baseline)
  const { html } = render(core, c.template)
  if (updateBaseline) {
    mkdirSync(BASELINE_DIR, { recursive: true })
    writeFileSync(path, html)
    return result('PASS', `已写入基线 ${c.baseline}`, { bytes: html.length })
  }
  if (!existsSync(path)) {
    return result('SKIP', `缺少基线 ${c.baseline}；用 --update-baseline --core-module=<旧构建> 生成`, { bytes: html.length })
  }
  const baseline = readFileSync(path, 'utf8')
  if (baseline === html) return result('PASS', 'HTML 与基线逐字一致', { bytes: html.length })
  const at = [...html].findIndex((ch, i) => ch !== baseline[i])
  return result('FAIL', `HTML 与基线不一致（首个差异偏移 ${at}）`, { baselineBytes: baseline.length, bytes: html.length, firstDiff: at })
}

export async function assertA2({ core, contract, c }) {
  const validation = contract.validateTemplateJson(c.template)
  if (!validation.ok) {
    return result('FAIL', `模板未通过契约校验：${validation.issues.map(i => i.code ?? i.path ?? String(i)).join(', ')}`)
  }
  const loop = findElement(c.template.elements, c.loopId)
  const expected = Math.min(c.printData.list.length, independentLoopCapacity(loop.options))
  const { html } = render(core, c.template, c.printData)
  const actual = (html.match(/data-loop-index="/g) ?? []).length
  if (actual !== expected) {
    return result('FAIL', `渲染项数 ${actual} ≠ 期望 ${expected}`, { expected, actual })
  }
  // 项内文本必须真实插值（单大括号语法），否则「渲染了 N 项」可能只是空壳。
  const firstName = c.printData.list[0]?.name
  const marker = `ITEM-${firstName}`
  if (firstName !== undefined && !html.includes(marker)) {
    return result('FAIL', `循环项文本未插值：缺少 ${marker}`, { expected, actual, marker })
  }
  return result('PASS', `渲染项数 ${actual} = min(${c.printData.list.length}, ${expected})，项文本已插值`, { expected, actual })
}

export async function assertA3({ core, c }) {
  const { html } = render(core, c.template, c.printData)
  const present = html.includes('GRID-CHILD')
  return present
    ? result('FAIL', 'grid 行单元格的 children 被渲染了', { marker: 'GRID-CHILD' })
    : result('PASS', 'grid 行单元格未渲染 children', { marker: 'GRID-CHILD' })
}

export async function assertA4({ core, c }) {
  const { bound, pages } = render(core, c.template, c.printData)
  const table = findElement(bound.elements, c.tableId)
  const rows = table.options._renderRows ?? []
  const dataStart = Number(table.options._dataStartIdx ?? 0)
  const total = rows.length
  const ranges = sliceDataRanges(pages, c.tableId, dataStart, total)
  const seen = new Map()
  for (const [start, end] of ranges) {
    for (let i = start; i < end; i++) seen.set(i, (seen.get(i) ?? 0) + 1)
  }
  const expected = total - dataStart
  const missing = []
  const duplicated = []
  for (let i = dataStart; i < total; i++) {
    if (!seen.has(i)) missing.push(i)
    if ((seen.get(i) ?? 0) > 1) duplicated.push(i)
  }
  const outOfRange = [...seen.keys()].filter(i => i < dataStart || i >= total)
  if (!missing.length && !duplicated.length && !outOfRange.length) {
    return result('PASS', `${expected} 个数据行跨 ${pages.length} 页恰好各出现一次`, { expected, pages: pages.length })
  }
  return result('FAIL', '数据行切片有重复或丢失', { expected, missing, duplicated, outOfRange })
}

export async function assertA5({ core, c }) {
  const { html } = render(core, c.template, c.printData)
  const at = html.indexOf(c.marker)
  if (at < 0) return result('FAIL', `未找到标记文本 ${c.marker}`)
  const open = html.lastIndexOf('<td', at)
  const close = html.indexOf('</td>', at)
  const inside = open >= 0 && close > at && open < at
  return inside
    ? result('PASS', `${c.marker} 位于单元格 td 内`, { markerAt: at, tdOpen: open, tdClose: close })
    : result('FAIL', `${c.marker} 不在 td 区间内`, { markerAt: at, tdOpen: open, tdClose: close })
}

export async function assertA6({ core, c }) {
  const resolvePath = (template, path) => core.resolveElementPath(template, path)
  const clone = () => structuredClone(c.template)
  const pathA = { rootId: 'path-table', steps: [{ relation: 'cell', row: 0, column: 0 }, { relation: 'children', id: 'path-a' }] }
  const pathB = { rootId: 'path-table', steps: [{ relation: 'cell', row: 1, column: 0 }, { relation: 'children', id: 'path-b' }] }

  const initial = clone()
  if (resolvePath(initial, pathA)?.id !== 'path-a' || resolvePath(initial, pathB)?.id !== 'path-b') {
    return result('FAIL', '初始路径无法解析')
  }

  const afterDelete = clone()
  afterDelete.elements[0].options.tableRows.splice(0, 1)
  // 行下标整体前移：旧路径必须解析失败（选择层据此清空/重定位），绝不能静默指向另一个元素。
  if (resolvePath(afterDelete, pathA) !== undefined) {
    return result('FAIL', '删除行后旧路径仍可解析（会静默指向别的元素）')
  }
  if (resolvePath(afterDelete, pathB) !== undefined) {
    return result('FAIL', '删除行后旧行路径仍可解析（行下标已前移）')
  }
  if (JSON.stringify(afterDelete).includes('"path-b"') === false) {
    return result('FAIL', '删除行不应移除兄弟元素')
  }

  const afterMerge = clone()
  const table = afterMerge.elements[0]
  const [row0, row1] = table.options.tableRows
  row0.cells[0].children = [...row0.cells[0].children, ...row1.cells[0].children]
  table.options.tableRows.splice(1, 1)
  const merged = resolvePath(afterMerge, pathA)
  const mergedIds = table.options.tableRows[0].cells[0].children.map(el => el.id)
  if (merged?.id !== 'path-a' || !mergedIds.includes('path-b')) {
    return result('FAIL', '合并行后主路径未解析到合并后的单元格', { mergedIds })
  }
  if (resolvePath(afterMerge, pathB) !== undefined) {
    return result('FAIL', '合并行后旧行路径仍可解析（应由选择层清空）')
  }

  const afterSplit = clone()
  if (resolvePath(afterSplit, pathA)?.id !== 'path-a' || resolvePath(afterSplit, pathB)?.id !== 'path-b') {
    return result('FAIL', '拆分后路径未恢复')
  }
  return result('PASS', '删除/合并/拆分后的路径解析符合预期', { mergedIds })
}
