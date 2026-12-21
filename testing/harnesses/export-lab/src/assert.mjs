/**
 * 判据断言（纯函数）：口径逐条对应 testing/plans/pdf-ofd-export.md §4.3。
 * 返回问题列表（空 = PASS），每条带判据 ID。
 * checks 为 null 时跑全部适用判据；样例可限定（如 S-TILE 只判 A1/A2/A5）。
 */

const TOL_MM = 0.5

export function assertCase({
  caseId, format, rotPageIdx = null, angle, expectedSizes, direct, print, ofdAudit,
  directError, pageErrors, consoleErrors, layoutMode = 'crop', checks = null,
}) {
  const problems = []
  const push = (aid, msg) => problems.push({ caseId, assert: aid, message: msg })
  const want = aid => !checks || checks.includes(aid)

  // A5：执行异常
  if (directError) push('A5', `插件导出抛错：${directError}`)
  if (pageErrors.length) push('A5', `pageerror ${pageErrors.length} 条：${pageErrors.slice(0, 2).join(' | ')}`)
  const unexpectedConsole = (consoleErrors ?? []).filter(e => !/ws:\/\/127\.0\.0\.1:175\d\d/.test(e))
  if (unexpectedConsole.length) push('A5', `非白名单 console error ${unexpectedConsole.length} 条：${unexpectedConsole.slice(0, 2).join(' | ')}`)

  if (format === 'pdf') {
    if (!direct) return problems.concat([{ caseId, assert: 'A6', message: '直接导出无 PDF 产物' }])
    // A6：产物有效
    if (!/^%PDF-1\./.test(direct.header)) push('A6', `PDF 头非法：${direct.header}`)
    if (direct.byteSize <= 0) push('A6', 'PDF 字节为 0')

    // A1：逐页 MediaBox vs 期望
    if (want('A1')) {
      if (direct.pages.length !== expectedSizes.length) {
        push('A1', `页数不一致：产物 ${direct.pages.length} / 期望 ${expectedSizes.length}`)
      }
      for (const exp of expectedSizes) {
        const act = direct.pages[exp.page - 1]
        if (!act) continue
        if (Math.abs(act.widthMm - exp.widthMm) > TOL_MM || Math.abs(act.heightMm - exp.heightMm) > TOL_MM) {
          push('A1', `第 ${exp.page} 页尺寸偏离期望：产物 ${act.widthMm}×${act.heightMm} / 期望 ${exp.widthMm}×${exp.heightMm}`)
        }
      }
    }

    if (print) {
      if (want('A2') && layoutMode === 'a4-tile') {
        // A4 拼版的物理页是 A4 纸面，尺寸与未拼版打印基线天然不同；
        // A2 只对照页数与页脚序列（每个逻辑页恰好落纸一次、顺序不变）。
        if (direct.pages.length !== print.pages.length) {
          push('A2', `拼版页数与打印基线不一致：导出 ${direct.pages.length} / 打印 ${print.pages.length}`)
        }
        const dFooters = direct.texts.flatMap(t => t.footers)
        const bFooters = print.texts.flatMap(t => t.footers)
        if (bFooters.length && dFooters.join(',') !== bFooters.join(',')) {
          push('A2', `拼版页脚序列不一致：导出「${dFooters.join(',')}」/ 打印「${bFooters.join(',')}」`)
        }
      } else if (want('A2')) {
        // A2：与浏览器打印对照的页数/尺寸/页脚一致
        if (direct.pages.length !== print.pages.length) {
          push('A2', `双路径页数不一致：导出 ${direct.pages.length} / 打印 ${print.pages.length}`)
        }
        for (let i = 0; i < Math.min(direct.pages.length, print.pages.length); i++) {
          const d = direct.pages[i]
          const b = print.pages[i]
          if (Math.abs(d.widthMm - b.widthMm) > TOL_MM || Math.abs(d.heightMm - b.heightMm) > TOL_MM) {
            push('A2', `第 ${i + 1} 页双路径尺寸不一致：导出 ${d.widthMm}×${d.heightMm} / 打印 ${b.widthMm}×${b.heightMm}`)
          }
          const dt = direct.texts[i]
          const bt = print.texts[i]
          if (!dt || !bt) continue
          const dm = dt.footers.join(',')
          const bm = bt.footers.join(',')
          if (bm && dm !== bm) push('A2', `第 ${i + 1} 页页脚不一致：导出「${dm}」/ 打印「${bm}」`)

          if (want('A3')) {
            // A3：旋转方向 class 一致；旋转目标页还要求两侧都不是 h——防「静默丢旋转」双假绿
            const isRotatedPage = rotPageIdx === i && angle !== 0
            if (bt.items > 0 && dt.items > 0) {
              if (dt.dominantTransform !== bt.dominantTransform) {
                push('A3', `第 ${i + 1} 页文字方向不一致：导出 ${dt.dominantTransform} / 打印 ${bt.dominantTransform}`)
              }
              if (isRotatedPage && angle !== 180 && bt.dominantTransform === 'h') {
                push('A3', `第 ${i + 1} 页旋转被双路径同时丢弃（对照基线异常，需人工复核）`)
              }
            }
          }
          if (want('A4')) {
            // A4：防逐字退化。退化特征=条数≈字符数（历史缺陷 530条/553字）；
            // 跨引擎条数小幅差异（Chromium 断行 vs 探测整行）属噪声，不用比值判。
            if (dt.chars > 20 && dt.items > dt.chars * 0.8) {
              push('A4', `第 ${i + 1} 页文字退化为逐字级：${dt.items} 条 / ${dt.chars} 字`)
            }
            if (bt.items > 0 && dt.items === 0) push('A4', `第 ${i + 1} 页导出无文字，打印有 ${bt.items} 条`)
          }
        }
      }
    } else if (!directError && want('A2')) {
      push('A2', '缺少浏览器打印对照产物（print 轨未生成，双路径比对不完整）')
    }
  } else {
    // OFD：页尺寸用审计 PhysicalBox + 导出器自报双查；文字 transform 语义与 PDF 不同，不适用 A3/A4 硬套
    if (!direct && !ofdAudit) return problems.concat([{ caseId, assert: 'A6', message: 'OFD 无产物' }])
    if (ofdAudit) {
      const errs = ofdAudit.issues.filter(i => i.severity === 'error')
      if (errs.length) push('A6', `OFD 结构审计错误 ${errs.length} 条：${errs.slice(0, 3).map(e => `${e.code}:${e.message}`).join(' | ')}`)
      if (want('A1')) {
        for (const exp of expectedSizes) {
          const act = ofdAudit.pages[exp.page - 1]
          if (!act) continue
          if (Math.abs(act.widthMm - exp.widthMm) > TOL_MM || Math.abs(act.heightMm - exp.heightMm) > TOL_MM) {
            push('A1', `第 ${exp.page} 页 PhysicalBox 偏离期望：${act.widthMm}×${act.heightMm} / 期望 ${exp.widthMm}×${exp.heightMm}`)
          }
        }
      }
      if (want('A2') && ofdAudit.pages.length !== expectedSizes.length) {
        push('A2', `OFD 页数不一致：${ofdAudit.pages.length} / 期望 ${expectedSizes.length}`)
      }
      if (want('A4')) {
        const totalChars = ofdAudit.pages.reduce((s, p) => s + (p.objects?.length ?? 0), 0)
        if (totalChars === 0) push('A4', 'OFD 无任何绘制对象')
      }
    }
  }
  return problems
}
