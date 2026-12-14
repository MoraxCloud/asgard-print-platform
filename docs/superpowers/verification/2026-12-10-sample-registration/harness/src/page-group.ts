// 页组原型：记录网格的 14 行是不可拆页组；首屏不足整组时下移，新页仍不足则 overflow，设计底部与表后元素按展开高度计算。

const EPSILON_MM = 1e-9

export type TextFitMode = 'shrink' | 'clip' | 'autoHeight'

export interface PageGroupConfig {
  readonly rowsPerPage: number
  readonly rowHeightMm: number
  readonly tableTopMm: number
  readonly firstPageAvailableMm: number
  readonly continuationPageAvailableMm: number
  readonly pageGroupCount: number
  readonly followingElementHeightMm?: number
  readonly textFit?: TextFitMode
  readonly hasCellChildren?: boolean
}

export interface PageGroupPlacement {
  readonly pageIndex: number
  readonly rows: number
}

export type PageGroupDiagnosticCode =
  | 'record-grid.invalid-config'
  | 'record-grid.page-group-overflow'
  | 'record-grid.following-overflow'
  | 'record-grid.text-fit-invalid'

export interface PageGroupDiagnostic {
  readonly code: PageGroupDiagnosticCode
  readonly message: string
}

export type PageGroupResult =
  | {
      readonly ok: true
      readonly pages: readonly PageGroupPlacement[]
      readonly pageGroupHeightMm: number
      readonly tableDesignBottomMm: number
      readonly remainingAfterLastGroupMm: number
      readonly followingPageIndex?: number
    }
  | { readonly ok: false; readonly diagnostics: readonly PageGroupDiagnostic[] }

function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0
}

function validate(config: PageGroupConfig): PageGroupDiagnostic[] {
  const diagnostics: PageGroupDiagnostic[] = []
  if (!isPositiveInteger(config.rowsPerPage)) {
    diagnostics.push({ code: 'record-grid.invalid-config', message: 'rowsPerPage 必须是正整数' })
  }
  if (!Number.isFinite(config.rowHeightMm) || config.rowHeightMm <= 0) {
    diagnostics.push({ code: 'record-grid.invalid-config', message: 'rowHeightMm 必须是正数' })
  }
  if (!isPositiveInteger(config.pageGroupCount)) {
    diagnostics.push({ code: 'record-grid.invalid-config', message: 'pageGroupCount 必须是正整数' })
  }
  if (!Number.isFinite(config.firstPageAvailableMm) || config.firstPageAvailableMm <= 0) {
    diagnostics.push({ code: 'record-grid.invalid-config', message: 'firstPageAvailableMm 必须是正数' })
  }
  if (!Number.isFinite(config.continuationPageAvailableMm) || config.continuationPageAvailableMm <= 0) {
    diagnostics.push({ code: 'record-grid.invalid-config', message: 'continuationPageAvailableMm 必须是正数' })
  }
  if (config.textFit === undefined) {
    diagnostics.push({ code: 'record-grid.text-fit-invalid', message: '样品数据格必须显式声明 textFit 为 shrink 或 clip' })
  } else if (config.textFit === 'autoHeight') {
    diagnostics.push({ code: 'record-grid.text-fit-invalid', message: '样品数据格禁止 autoHeight，避免撑高固定 14 行页组' })
  } else if (config.hasCellChildren === true && config.textFit === 'shrink') {
    diagnostics.push({ code: 'record-grid.text-fit-invalid', message: '含子元素的样品格只能使用 clip，shrink 会被忽略' })
  }
  return diagnostics
}

export function layoutPageGroups(config: PageGroupConfig): PageGroupResult {
  const diagnostics = validate(config)
  if (diagnostics.length > 0) {
    return { ok: false, diagnostics }
  }

  const pageGroupHeightMm = config.rowsPerPage * config.rowHeightMm
  const pages: PageGroupPlacement[] = []
  let pageIndex = 0
  let remaining = config.firstPageAvailableMm

  for (let group = 0; group < config.pageGroupCount; group += 1) {
    // 一个页组就是一页表格切片：除首个页组可接在首屏内容之后，其余页组必须另起一页。
    if (group > 0 || remaining + EPSILON_MM < pageGroupHeightMm) {
      pageIndex += 1
      remaining = config.continuationPageAvailableMm
    }
    if (remaining + EPSILON_MM < pageGroupHeightMm) {
      return {
        ok: false,
        diagnostics: [{
          code: 'record-grid.page-group-overflow',
          message: `单页可用高度放不下 ${config.rowsPerPage} 行页组（需要 ${pageGroupHeightMm}mm），不得拆成半页`,
        }],
      }
    }
    pages.push({ pageIndex, rows: config.rowsPerPage })
    remaining -= pageGroupHeightMm
  }

  let followingPageIndex: number | undefined
  if (config.followingElementHeightMm !== undefined) {
    if (config.followingElementHeightMm <= remaining + EPSILON_MM) {
      followingPageIndex = pageIndex
    } else if (config.followingElementHeightMm <= config.continuationPageAvailableMm + EPSILON_MM) {
      followingPageIndex = pageIndex + 1
    } else {
      return {
        ok: false,
        diagnostics: [{
          code: 'record-grid.following-overflow',
          message: `表后元素高 ${config.followingElementHeightMm}mm，在同页与续页都放不下`,
        }],
      }
    }
  }

  return {
    ok: true,
    pages,
    pageGroupHeightMm,
    tableDesignBottomMm: config.tableTopMm + pageGroupHeightMm,
    remainingAfterLastGroupMm: remaining,
    followingPageIndex,
  }
}
