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

/** 样例支持的旋转档：rotKind 不存在于该样例（如全纵向样例无 L 档）时跳过。 */
export function sampleTiers(sampleMeta) {
  return ROT_TIERS.filter(t => !t.rotKind || sampleMeta.rotPages[t.rotKind] !== undefined)
}

/**
 * 生成用例清单。
 * @param samples 样例 id 数组
 * @param tiers 旋转档过滤（缺省全部）
 * @param formats 格式过滤（缺省全部）
 */
export function buildCases(samples, tiers = null, formats = FORMATS) {
  const cases = []
  for (const sampleId of samples) {
    for (const t of sampleTiers(SAMPLES[sampleId])) {
      if (tiers && !tiers.includes(t.tier)) continue
      for (const format of formats) {
        cases.push({
          caseId: `EXP-${sampleId.toUpperCase()}-${t.tier}-${format}`,
          sampleId,
          tier: t.tier,
          rotKind: t.rotKind,
          angle: t.angle,
          format,
          gate: t.gate,
          note: t.note,
        })
      }
    }
  }
  return cases
}

/** 期望逐页出纸尺寸（mm）：90/270 交换设计宽高。 */
export function expectedPageSizesMm(pages, rotPageIdx, angle) {
  return pages.map((p, i) => {
    let w = p.designWidthMm
    let h = p.designHeightMm
    if (p.orientation === 'landscape') [w, h] = [Math.max(w, h), Math.min(w, h)]
    else [w, h] = [Math.min(w, h), Math.max(w, h)]
    if (rotPageIdx === i && (angle === 90 || angle === 270)) [w, h] = [h, w]
    return { page: i + 1, widthMm: w, heightMm: h }
  })
}
