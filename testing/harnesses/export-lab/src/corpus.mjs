/**
 * export-lab 语料加载：两个固定样例（S-MIX / S-HEALTH）。
 * 模板真源 demos/templates，printData 真源 testing/harnesses/export-lab/fixtures（源自官方/示例库）。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { REPO_ROOT, TEMPLATES_DIR, normalizeTemplateFontsForOffline } from '../../ofd-lab/src/corpus.mjs'

export { REPO_ROOT }
const FIXTURES_DIR = resolve(import.meta.dirname, '../fixtures')

function loadJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

export const SAMPLES = {
  mix: {
    id: 'mix',
    title: '纵横混排 · 销售订单确认单',
    templateFile: resolve(TEMPLATES_DIR, 'template-multipage-mixed-orientation.json'),
    dataFile: resolve(FIXTURES_DIR, 'multipage-mixed-orientation.data.json'),
    /** 旋转档 → 目标页索引（1=横向「明细」，0=纵向「封面」） */
    rotPages: { L: 1, P: 0 },
  },
  health: {
    id: 'health',
    title: '健康体检报告',
    templateFile: resolve(TEMPLATES_DIR, 'template-health-report.json'),
    dataFile: resolve(FIXTURES_DIR, 'health-report.data.json'),
    /** 体检报告全纵向，只有 P 档 */
    rotPages: { P: 0 },
  },
}

/** 深拷贝模板并做离线字体归一，附逐页设计尺寸与页名。 */
export function loadSample(sampleId) {
  const meta = SAMPLES[sampleId]
  if (!meta) throw new Error(`未知样例：${sampleId}`)
  const template = normalizeTemplateFontsForOffline(loadJson(meta.templateFile))
  const printData = loadJson(meta.dataFile)
  const pages = (template.pages ?? [template]).map((p, i) => ({
    index: i,
    name: p.name ?? `第${i + 1}页`,
    orientation: p.orientation ?? 'portrait',
    widthMm: p.width ?? 210,
    heightMm: p.height ?? 297,
    designWidthMm: p.paperSize === 'A4' ? (p.orientation === 'landscape' ? 297 : 210) : (p.width ?? 210),
    designHeightMm: p.paperSize === 'A4' ? (p.orientation === 'landscape' ? 210 : 297) : (p.height ?? 297),
  }))
  return { meta, template, printData, pages }
}

/** 注入 outputRotation 的深拷贝模板（等价于设计器「内容旋转角度」写入的字段）。 */
export function templateWithRotation(template, pageIdx, angle) {
  const clone = JSON.parse(JSON.stringify(template))
  const pages = Array.isArray(clone.pages) ? clone.pages : [clone]
  if (!pages[pageIdx]) throw new Error(`模板无第 ${pageIdx + 1} 页`)
  pages[pageIdx].outputRotation = angle
  return clone
}
