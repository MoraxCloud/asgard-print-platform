/**
 * 用例矩阵（纯函数）：样例 × 旋转档 × 格式。
 * 判据口径见 testing/plans/pdf-ofd-export.md §4。
 * 浏览器打印对照轨（print）不是独立用例，它是每个 pdf 用例内置的基线产物。
 */
import { SAMPLES } from './corpus.mjs'

/** 旋转档定义：rotKind 索引 SAMPLES[*].rotPages，angle 写入 outputRotation */
export const ROT_TIERS = [
  { tier: 'R0', rotKind: null, angle: 0, gate: true, note: '基线 outputRotation=0' },
  { tier: 'L90', rotKind: 'L', angle: 90, gate: true, note: '横向页 90°' },
  { tier: 'L180', rotKind: 'L', angle: 180, gate: true, note: '横向页 180°（页尺寸不变，最易漏检）' },
  { tier: 'L270', rotKind: 'L', angle: 270, gate: false, note: '横向页 270°' },
  { tier: 'P90', rotKind: 'P', angle: 90, gate: true, note: '纵向页 90°' },
  { tier: 'P270', rotKind: 'P', angle: 270, gate: false, note: '纵向页 270°' },
]

export const FORMATS = ['pdf', 'ofd']

/** 样例支持的旋转档：rotKind 不存在于该样例（如全纵向样例无 L 档）时跳过；样例可再限定档位。 */
export function sampleTiers(sampleMeta) {
  return ROT_TIERS.filter(
    t => (!t.rotKind || sampleMeta.rotPages[t.rotKind] !== undefined)
      && (!sampleMeta.tiers || sampleMeta.tiers.includes(t.tier)),
  )
}

/**
 * 生成用例清单。
 * @param samples 样例 id 数组
 * @param tiers 旋转档过滤（缺省全部）
 * @param formats 格式过滤（缺省全部）
 */
export function buildCases(samples, tiers = null, formats = null) {
  const cases = []
  for (const sampleId of samples) {
    const meta = SAMPLES[sampleId]
    for (const t of sampleTiers(meta)) {
      if (tiers && !tiers.includes(t.tier)) continue
      for (const format of meta.formats ?? FORMATS) {
        if (formats && !formats.includes(format)) continue
        cases.push({
          caseId: `EXP-${sampleId.toUpperCase()}-${t.tier}-${format}`,
          sampleId,
          tier: t.tier,
          rotKind: t.rotKind,
          angle: t.angle,
          format,
          gate: t.gate && meta.gate === true,
          note: t.note,
          layoutMode: meta.exportOptions?.layoutMode ?? 'crop',
          checks: meta.checks ?? null,
          a7: meta.a7 ?? 'run',
        })
      }
    }
  }
  return cases
}

/** 期望逐页出纸尺寸（mm）：设计尺寸已按 orientation/纸张表归一，90/270 再交换宽高。 */
export function expectedPageSizesMm(pages, rotPageIdx, angle) {
  return pages.map((p, i) => {
    let w = p.designWidthMm
    let h = p.designHeightMm
    if (rotPageIdx === i && (angle === 90 || angle === 270)) [w, h] = [h, w]
    return { page: i + 1, widthMm: w, heightMm: h }
  })
}

/**
 * A4 拼版落纸计划（独立 oracle）：网格公式对齐插件文档口径（A4 210×297、四边 10mm 安全区、格间距 tileGapMm）。
 * @returns {{ perSheet: number, sheetCount: number, sheetSizes: Array<{page:number,widthMm:number,heightMm:number}> }}
 */
export function tileSheetPlan(cropSizes, { marginMm = 10, gapMm = 4, a4 = { width: 210, height: 297 } } = {}) {
  const maxCellW = Math.max(...cropSizes.map(p => p.widthMm))
  const maxCellH = Math.max(...cropSizes.map(p => p.heightMm))
  const usableW = a4.width - marginMm * 2
  const usableH = a4.height - marginMm * 2
  let scale = 1
  if (maxCellW > usableW || maxCellH > usableH) scale = Math.min(usableW / maxCellW, usableH / maxCellH)
  const cellW = maxCellW * scale
  const cellH = maxCellH * scale
  const cols = Math.max(1, Math.floor((usableW + gapMm) / (cellW + gapMm)))
  const rows = Math.max(1, Math.floor((usableH + gapMm) / (cellH + gapMm)))
  const perSheet = cols * rows
  const sheetCount = Math.ceil(cropSizes.length / perSheet)
  return {
    perSheet,
    sheetCount,
    sheetSizes: Array.from({ length: sheetCount }, (_, i) => ({ page: i + 1, widthMm: a4.width, heightMm: a4.height })),
  }
}
