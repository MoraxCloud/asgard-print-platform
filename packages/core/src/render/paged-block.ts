// 共享可切页块内核：元素类型无关的容量预算、行组切片、尾随与占用结算。
// 只放类型契约与纯 TS 逻辑，不依赖 DOM；表格与动态容器各自提供适配器与页面级宿主回调。

/** 不可拆的连续行区间（半开区间 [start, end)） */
export interface PagedBlockRowGroup {
  start: number
  end: number
}

/** 每片外框与可切页修饰高度（mm）；未提供的装饰按 0 处理 */
export interface PagedBlockDecorations {
  /** 每片重复表头段高度（首片不额外扣，续片先扣） */
  repeatHeadHeight?: number
  /** 每片重复表脚高度 */
  repeatFootHeight?: number
  /** 每片页尾小计高度 */
  perSliceTailHeight?: number
  /** 末片汇总高度 */
  finalTailHeight?: number
  /** 非重复表脚高度（仅末片） */
  finalFootHeight?: number
  /** 是否存在表脚行（行高为 0 时仍需保留 footer 标志） */
  hasFooter?: boolean
  /** 表脚是否每片重复 */
  repeatFooter?: boolean
  /** 网格每页行数上限、固定补齐策略与网格行几何 */
  gridFill?: {
    limit: number
    fixed: boolean
    headerRowCount: number
    gridRowHeight: number
    outerBorder?: number
  }
}

/** 适配器下发给页面级编排的一片切片计划 */
export interface PagedBlockSliceResult {
  startRow: number
  endRow: number
  renderTop: number
  height: number
  repeatHeader?: boolean
  subtotal?: boolean
  footer?: boolean
  summary?: boolean
  /** 网格固定模式空位补齐：在 rowIndex = start 处插入 count 个空位 */
  gridBlank?: { start: number; count: number }
  /** 把汇总/表脚并入上一片而非新起一片 */
  mergeIntoLast?: boolean
  /** mergeIntoLast 时上一片在本次追加前的实高（mm） */
  currentHeight?: number
}

/** 适配器实际落位结果，供内核继续记账 */
export interface PagedBlockEmitResult {
  renderTop: number
  height: number
  /** 实际记入本列占用的高度；0 表示无需记账 */
  occupied?: number
}

/** 可切页块适配器：只描述行流、修饰与切片落位，不实现预算/尾随算法 */
export interface PagedBlockAdapter {
  /** 诊断与告警使用的块标识（顶层为元素 ID，嵌套为 blockKey） */
  key: string
  elementId: string
  /** 传给宿主落位/尾随回调的元素引用 */
  anchor: unknown
  band: [number, number]
  /** 每片必扣的外框高度（外边距、内边距、边框等，mm） */
  chromeHeight: number
  /** 锚点设计底边 + 底部外边距（mm），供首页生长下推量计算 */
  designBottom: number
  /** 正文首个非表头行的行索引 */
  headerRowCount: number
  rowCount: number
  repeatHeader: boolean
  /** 同片相邻行之间的间距（mm）；新片首行不加间距 */
  rowGap?: number
  /** 首页按落位设计 top 扣减预算（容器口径；表格沿用底部重复区口径） */
  firstPageTopDebit?: boolean
  /** 空页/超高行强制落位时是否记录 overflow（容器口径） */
  noteForcedOverflow?: boolean
  /** 落位下推增量是否单独记入本列占用（容器由首片整体记账，故为 false） */
  occupyLandingExtra?: boolean
  /** 末片尾元素的最小设计 top；缺省视为 +∞（无尾元素） */
  tailTop?: number
  paginationEnabled: boolean
  decorations?: PagedBlockDecorations
  rowHeight(index: number): number
  rowGroups(): PagedBlockRowGroup[]
  emitSlice(slice: PagedBlockSliceResult): PagedBlockEmitResult | void
  /** 收到最后一片实际底边（mm），由适配器登记让位前沿与实底 */
  finishAnchor(bottom: number): void
}

/** 页面级宿主回调：承载占用记账、换页、落位、尾随与 i18n 诊断出口 */
export interface PagedBlockHost {
  pageBroken(): boolean
  fullPageHeight(): number
  remainingIn(band: [number, number]): number
  /** 当前页顶部重复区高度：首页 0，续页为重复区高度 */
  repeatBottom(): number
  safetyMargin(): number
  hasBottomRepeat(): boolean
  hasCurrentPageContent(): boolean
  anchorLanding(anchor: unknown, band: [number, number]): { top: number; extra: number }
  occupy(band: [number, number], height: number): void
  finishPage(): void
  sectionTop(anchor: unknown, band: [number, number]): number
  noteOverflow(bottom: number): void
  warn(code: string, params: Record<string, string | number>): void
  fatal(code: string, params: Record<string, string | number>): never
  planSuffixShift(anchor: unknown, delta: number): boolean
  dropTailBelow(anchor: unknown, bottom: number): boolean
  /** 锚点已登记的首页统一下推量（续页为 0） */
  pageShiftOf(anchor: unknown): number
}

/** 距页底不足半个安全余量：余量把「差一点就成组」的行组推到下一页，值得提示设计方留冗余 */
export function marginShrinksSlice(remaining: number, safety: number): boolean {
  return safety > 0 && remaining - safety < safety / 2
}

/**
 * 按共享预算与尾随规则生成切片计划：优先网格容量、空块、原子整块，最后按不可拆行组切片。
 * 产出 PagedBlockSliceResult 并接收等价的 PagedBlockEmitResult 回传（与 paginatePagedBlock 同语义），
 * 供顶层块与容器内嵌套子块共用同一份切片/尾随内核，不重复实现预算算法。
 * 返回最后一片实底（mm）。
 */
export function* planPagedBlockSlices(
  host: PagedBlockHost,
  adapter: PagedBlockAdapter,
): Generator<PagedBlockSliceResult, number, PagedBlockEmitResult | void> {
  const dec = adapter.decorations ?? {}
  const band = adapter.band
  const anchor = adapter.anchor
  const chrome = adapter.chromeHeight
  const repeatHeadH = dec.repeatHeadHeight ?? 0
  const repeatFootH = dec.repeatFootHeight ?? 0
  const perSliceTailH = dec.perSliceTailHeight ?? 0
  const finalTailH = dec.finalTailHeight ?? 0
  const finalFootH = dec.finalFootHeight ?? 0
  const footerH = repeatFootH + finalFootH
  const hasFooter = dec.hasFooter ?? (footerH > 0)
  const repeatFooter = dec.repeatFooter ?? (repeatFootH > 0)
  const rowCount = adapter.rowCount
  const rowGap = adapter.rowGap ?? 0
  const tailTop = adapter.tailTop ?? Number.POSITIVE_INFINITY
  const freshAvail = host.fullPageHeight()
  // 页面总预算（不含顶部重复区）：fullPageHeight 已扣 safetyMargin、bottomReserve 与续页 repeatBottom
  const pageBudget = (): number => host.fullPageHeight() + host.repeatBottom()
  const contentBottomLimit = (): number => pageBudget() + host.safetyMargin()
  const sumHeights = (start: number, end: number): number => {
    let sum = 0
    for (let r = start; r < end; r++) sum += adapter.rowHeight(r)
    return sum + rowGap * Math.max(0, end - start - 1)
  }

  const { top: landing, extra: landingExtra } = host.anchorLanding(anchor, band)
  if (!host.pageBroken() && landingExtra > 0 && (adapter.occupyLandingExtra ?? true)) {
    host.occupy(band, landingExtra)
  }
  let lastSliceTop = landing
  let lastSliceH = 0

  function* emit(
    slice: PagedBlockSliceResult,
  ): Generator<PagedBlockSliceResult, PagedBlockEmitResult, PagedBlockEmitResult | void> {
    const res = (yield slice) ?? slice
    lastSliceTop = res.renderTop
    lastSliceH = res.height
    return res
  }
  const occupySlice = (res: PagedBlockEmitResult): void => {
    if (res.occupied !== 0) host.occupy(band, res.occupied ?? res.height)
  }

  // 重复表头 / 表脚整块超页 → 致命错误（沿用顶层表格抛错口径）
  if (repeatHeadH > freshAvail) {
    host.fatal('diagnostic.pagination.repeatHeaderOverflow', {
      id: adapter.elementId, repeat: repeatHeadH, avail: freshAvail,
    })
  }
  if (hasFooter && footerH > freshAvail) {
    host.fatal('diagnostic.pagination.tableFooterOverflow', {
      id: adapter.elementId, footer: footerH, avail: freshAvail,
    })
  }

  // ── 网格：已在绑定阶段投影为数据行，仅限制每页行数并按固定/动态策略补齐空位 ──
  if (dec.gridFill) {
    const grid = dec.gridFill
    const height = grid.gridRowHeight
    const headerH = sumHeights(0, grid.headerRowCount)
    const outerBorder = grid.outerBorder ?? 0
    let left = rowCount - grid.headerRowCount
    let cursor = grid.headerRowCount
    let first = true
    let top = landing
    for (;;) {
      const space = Math.min(host.remainingIn(band), pageBudget() - top)
      const base = chrome + outerBorder + (first ? headerH : repeatHeadH)
      const capacity = (foot: number): number =>
        Math.min(grid.limit, Math.floor((space - base - foot + 1e-7) / height))
      const finalCap = capacity(footerH)
      const final = left <= finalCap
      // 末片独占的表脚必须带着最后一行，不能为表脚单独开页
      const cap = final ? finalCap : capacity(repeatFooter ? footerH : 0)
      const take = final ? left : Math.min(left - 1, cap)
      if (take < 0 || (left > 0 && take === 0)) {
        if (host.hasCurrentPageContent()) {
          host.finishPage()
          top = host.sectionTop(anchor, band)
          continue
        }
        host.fatal('grid.page-capacity', { id: adapter.elementId, count: 0 })
      }
      if (cap < grid.limit && (grid.fixed || left > cap)) {
        host.warn('grid.page-capacity', { id: adapter.elementId, count: cap })
      }
      const sliceFooter = hasFooter && (final || repeatFooter)
      const filled = grid.fixed ? cap : take
      const res = yield* emit({
        startRow: first ? 0 : cursor,
        endRow: cursor + filled,
        ...(!first && adapter.repeatHeader ? { repeatHeader: true } : {}),
        ...(sliceFooter ? { footer: true } : {}),
        renderTop: top,
        height: base + filled * height + (sliceFooter ? footerH : 0),
        ...(filled > take ? { gridBlank: { start: cursor + take, count: filled - take } } : {}),
      })
      occupySlice(res)
      if (final) {
        const bottom = top + lastSliceH
        if (bottom > tailTop + 0.01) {
          if (!host.planSuffixShift(anchor, bottom - adapter.designBottom - host.pageShiftOf(anchor))) {
            host.dropTailBelow(anchor, bottom)
          }
        }
        return lastSliceTop + lastSliceH
      }
      left -= take
      cursor += filled
      first = false
      host.finishPage()
      top = host.sectionTop(anchor, band)
    }
  }

  // ── 无正文行：输出空切片（汇总与表脚仍可渲染） ──
  if (rowCount === 0) {
    const heights = perSliceTailH + footerH + finalTailH
    const res = yield* emit({
      startRow: 0, endRow: 0,
      subtotal: perSliceTailH > 0,
      footer: hasFooter,
      summary: finalTailH > 0,
      renderTop: landing,
      height: Math.max(0, heights),
    })
    host.occupy(band, Math.max(0, heights + chrome))
    return lastSliceTop + lastSliceH
  }

  const totalNeed = Math.max(0, sumHeights(0, rowCount) + perSliceTailH + footerH + finalTailH + chrome)

  // ── 分页未启用：整块单片不拆（当前页已有内容且放不下才换页，空页允许溢出） ──
  if (!adapter.paginationEnabled) {
    const landingDebit = !host.pageBroken() && host.hasBottomRepeat() ? landing : 0
    if (totalNeed + landingDebit > host.remainingIn(band) && host.hasCurrentPageContent()) host.finishPage()
    const wholeTop = host.pageBroken() ? host.sectionTop(anchor, band) : landing
    const res = yield* emit({
      startRow: 0, endRow: rowCount,
      subtotal: perSliceTailH > 0,
      footer: hasFooter,
      summary: finalTailH > 0,
      renderTop: wholeTop,
      height: totalNeed,
    })
    occupySlice(res)
    return lastSliceTop + lastSliceH
  }

  // ── 启用分页：按不可拆行组切片，每片预留页尾小计与表脚 ──
  const groups = adapter.rowGroups()
  let sliceStart = 0
  let firstSlice = true
  let sliceTop = landing
  let sliceUsed = chrome + (!host.pageBroken() && !adapter.firstPageTopDebit && host.hasBottomRepeat() ? landing : 0)
  const avail = (): number =>
    (!host.pageBroken() && adapter.firstPageTopDebit)
      ? host.fullPageHeight() - landing - sliceUsed
      : host.remainingIn(band) - sliceUsed

  function* pushSlice(
    endRow: number,
    repeatHeader: boolean,
  ): Generator<PagedBlockSliceResult, void, PagedBlockEmitResult | void> {
    const sliceFooterH = repeatFooter ? footerH : 0
    const res = yield* emit({
      startRow: sliceStart,
      endRow,
      subtotal: perSliceTailH > 0,
      ...(sliceFooterH > 0 ? { footer: true } : {}),
      ...(!firstSlice && repeatHeader ? { repeatHeader: true } : {}),
      renderTop: sliceTop,
      height: Math.max(0, sliceUsed + perSliceTailH + sliceFooterH),
    })
    occupySlice(res)
    // 本片消耗已入账，剩余改由本列记账给出（避免重复扣同一段行高）
    sliceUsed = 0
  }

  for (const g of groups) {
    const gh = sumHeights(g.start, g.end)
    const gapBefore = g.start > sliceStart ? rowGap : 0
    const isLastGroup = g.end === rowCount
    const footerReserve = repeatFooter ? footerH : (isLastGroup ? footerH : 0)
    if (gapBefore + gh + perSliceTailH + footerReserve <= avail()) {
      sliceUsed += gapBefore + gh
      continue
    }
    if (g.start > sliceStart) {
      if (marginShrinksSlice(avail(), host.safetyMargin())) {
        host.warn('diagnostic.pagination.safetyMarginShrinksSlice', {
          id: adapter.elementId,
          rows: Math.max(0, g.start - sliceStart),
          margin: host.safetyMargin(),
        })
      }
      yield* pushSlice(g.start, adapter.repeatHeader)
      firstSlice = false
      sliceStart = g.start
    }
    const emptyPage = g.start === sliceStart && !host.pageBroken() && !host.hasCurrentPageContent()
    const wasFullPage = host.fullPageHeight()
    host.finishPage()
    sliceTop = host.sectionTop(anchor, band)
    sliceUsed = chrome
    // 首片已含物理表头行，续片先扣重复表头段
    if (!firstSlice) sliceUsed += repeatHeadH
    sliceUsed += gh // 组高于整页时允许溢出（剩余可能为负）
    if (adapter.noteForcedOverflow && (emptyPage || gh + chrome > wasFullPage)) {
      host.noteOverflow(sliceTop + sliceUsed + perSliceTailH + (repeatFooter ? footerH : 0))
    }
  }

  // 收尾：末片若压住下方尾元素，先尝试首页下推 / 末片尾随，失败则只把末尾行组移到新页
  if (sliceStart < rowCount) {
    if (Number.isFinite(tailTop) && sliceTop < tailTop - 0.01) {
      const overhead = perSliceTailH + finalTailH + footerH
      const finalChrome = chrome + (!firstSlice ? repeatHeadH : 0)
      const finalRowsH = sumHeights(sliceStart, rowCount)
      if (sliceTop + finalChrome + finalRowsH + overhead > tailTop + 0.01) {
        const tableBottom = sliceTop + finalChrome + finalRowsH + overhead
        const sliceFooterH = repeatFooter ? footerH : 0
        const footerReserve = hasFooter && !repeatFooter ? footerH : 0
        const summaryFits = finalTailH + footerReserve <= avail() - sliceFooterH
        // 首页长高但整页仍有空间：整段后缀下推；续页或下推越界时优先顺排尾元素，再回退移动末尾行组
        const shiftPlanned = tableBottom <= contentBottomLimit() + 0.01
          && summaryFits
          && host.planSuffixShift(anchor, tableBottom - adapter.designBottom - host.pageShiftOf(anchor))
        if (!shiftPlanned) {
          const shifted = !firstSlice && host.dropTailBelow(anchor, tableBottom)
          const lastGroup = groups[groups.length - 1]
          const canMoveLast = !shifted
            && !!lastGroup
            && lastGroup.start > sliceStart
            && !(firstSlice && lastGroup.start < adapter.headerRowCount)
          if (canMoveLast) {
            const gh = sumHeights(lastGroup!.start, lastGroup!.end)
            const newPageBottom = host.repeatBottom() + chrome
              + (adapter.repeatHeader ? repeatHeadH : 0) + gh + overhead
            // 单行都放不到尾元素上方时，继续移动更多行只会更高，保留原布局并走溢出/告警口径
            if (newPageBottom <= tailTop + 0.01) {
              sliceUsed -= (lastGroup!.start > sliceStart ? rowGap : 0) + gh
              yield* pushSlice(lastGroup!.start, adapter.repeatHeader)
              host.finishPage()
              sliceTop = host.sectionTop(anchor, band)
              sliceStart = lastGroup!.start
              sliceUsed = chrome + (adapter.repeatHeader ? repeatHeadH : 0) + gh
              firstSlice = false
            }
          }
        }
      }
    }
    yield* pushSlice(rowCount, adapter.repeatHeader)
  }

  // 汇总行（整表总计）：能随末片则并入，否则单独起片且带上仅末片表脚
  if (finalTailH > 0) {
    const footerReserve = hasFooter && !repeatFooter ? footerH : 0
    if (finalTailH + footerReserve <= avail()) {
      const res = yield* emit({
        startRow: rowCount, endRow: rowCount, summary: true,
        renderTop: lastSliceTop, height: finalTailH,
        mergeIntoLast: true, currentHeight: lastSliceH,
      })
      occupySlice(res)
    } else {
      host.finishPage()
      const smTop = host.sectionTop(anchor, band)
      const sliceFooterH = hasFooter ? footerH : 0
      const res = yield* emit({
        startRow: rowCount, endRow: rowCount,
        ...(sliceFooterH > 0 ? { footer: true } : {}),
        summary: true,
        renderTop: smTop,
        height: Math.max(0, finalTailH + chrome + sliceFooterH),
      })
      occupySlice(res)
    }
  }

  // 非重复表脚：挂在最后一片（summary 之后，作为整表最底部）
  if (hasFooter && !repeatFooter) {
    const res = yield* emit({
      startRow: rowCount, endRow: rowCount, footer: true,
      renderTop: lastSliceTop, height: footerH,
      mergeIntoLast: true, currentHeight: lastSliceH,
    })
    occupySlice(res)
  }

  return lastSliceTop + lastSliceH
}

/**
 * 驱动共享切片内核：仅负责调用适配器发射切片与收尾，预算/切片/尾随算法全部在 planPagedBlockSlices 内。
 */
export function paginatePagedBlock(host: PagedBlockHost, adapter: PagedBlockAdapter): void {
  const iter = planPagedBlockSlices(host, adapter)
  let step = iter.next()
  while (!step.done) {
    const res = adapter.emitSlice(step.value) ?? step.value
    step = iter.next(res)
  }
  adapter.finishAnchor(step.value)
}
