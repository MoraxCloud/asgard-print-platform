/**
 * export-lab 语料加载：四个固定样例（S-MIX / S-HEALTH / S-CONT / S-TILE）。
 * 模板真源 demos/templates，printData 真源 testing/harnesses/export-lab/fixtures（源自官方/示例库）。
 * S-TILE 与 S-MIX 同模板同数据，只多一个导出选项 layoutMode:'a4-tile'（见 SAMPLES.tile.exportOptions）。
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
    gate: true,
  },
  health: {
    id: 'health',
    title: '健康体检报告',
    templateFile: resolve(TEMPLATES_DIR, 'template-health-report.json'),
    dataFile: resolve(FIXTURES_DIR, 'health-report.data.json'),
    /** 体检报告全纵向，只有 P 档 */
    rotPages: { P: 0 },
    gate: true,
    /** A7 回归门禁：SVG 图片的 line/circle 曾整体丢失（559mm²），修复后只允许亚像素级残差 */
    a7MaxMissingMm2: 10,
  },
  cont: {
    id: 'cont',
    title: '针式三联单 · 连续纸（DOT_HALF）',
    templateFile: resolve(TEMPLATES_DIR, 'template-dot-matrix-triplicate.json'),
    dataFile: resolve(FIXTURES_DIR, 'dot-matrix-triplicate.data.json'),
    /** 连续纸无 rotor，只跑 R0 */
    rotPages: {},
    gate: false,
    /** 非 A4 纸张的期望尺寸（mm），用于 A1 独立 oracle；来源 packages/core/src/render/types.ts 的 PAPER_SIZES */
    paperSizesMm: { DOT_HALF: { width: 241, height: 139.7 } },
  },
  tile: {
    id: 'tile',
    title: '纵横混排 · A4 拼版',
    templateFile: resolve(TEMPLATES_DIR, 'template-multipage-mixed-orientation.json'),
    dataFile: resolve(FIXTURES_DIR, 'multipage-mixed-orientation.data.json'),
    rotPages: { L: 1, P: 0 },
    gate: false,
    /** 计划 §4.2：S-TILE 只跑 PDF 的 R0/L90 */
    formats: ['pdf'],
    tiers: ['R0', 'L90'],
    exportOptions: { layoutMode: 'a4-tile', tileGapMm: 4, showCropMarks: true },
    /** 计划 §4.2：TILE 只判 A1/A2/A5（A3/A4 仅适用于 crop 双路径同构），A7 见 cli */
    checks: ['A1', 'A2', 'A5'],
    a7: 'skip',
  },
}

/** 页面纸张尺寸（mm）：A4 按 orientation，其余按样例声明的纸张表或页面宽高。 */
function pageSizeMm(page, meta) {
  if (page.paperSize === 'A4') {
    return page.orientation === 'landscape'
      ? { width: 297, height: 210 }
      : { width: 210, height: 297 }
  }
  const known = meta.paperSizesMm?.[page.paperSize]
  if (known) return { width: known.width, height: known.height }
  return { width: page.width ?? 210, height: page.height ?? 297 }
}

/** 深拷贝模板并做离线字体归一，附逐页设计尺寸与页名。 */
export function loadSample(sampleId) {
  const meta = SAMPLES[sampleId]
  if (!meta) throw new Error(`未知样例：${sampleId}`)
  const template = normalizeTemplateFontsForOffline(loadJson(meta.templateFile))
  const printData = loadJson(meta.dataFile)
  const pages = (template.pages ?? [template]).map((p, i) => {
    const { width, height } = pageSizeMm(p, meta)
    return {
      index: i,
      name: p.name ?? `第${i + 1}页`,
      orientation: p.orientation ?? 'portrait',
      widthMm: p.width ?? width,
      heightMm: p.height ?? height,
      designWidthMm: width,
      designHeightMm: height,
    }
  })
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
