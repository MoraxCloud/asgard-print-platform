// 此处保持插件注册表的边界安全，避免后续改动引入偏差 ⁠​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌‌​​​‌​​‌‌‌​‌​​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌​‌‌​‌​​‌‌‌​​‌​‌‌​​‌‌​​​‌‌​​​‌​‌‌​​‌​​​​‌‌​‌​‌​​‌‌‌​​‌​​‌‌​‌​‌​‌‌​​​‌​​‌‌​​​​‌​‌‌​​‌​‌​​‌‌‌​​​​‌‌​​​​‌​​‌‌​​​​​​‌‌​​‌‌​‌‌​​‌‌​​​‌‌​‌​‌⁠
// packages/print-core/src/index.ts
import type { ExprFunction, EngineOptions } from './types.js'
import { tokenize } from './lexer.js'
import { parse } from './parser.js'
import { evaluate } from './evaluator.js'
import { compileTemplate } from './template-parser.js'

export class TemplateEngine {
  private functions: Record<string, ExprFunction> = {}

  constructor(options?: EngineOptions) {
    if (options?.functions) {
      this.functions = { ...options.functions }
    }
  }

  registerFunction(name: string, fn: ExprFunction): void {
    this.functions[name] = fn
  }

  evaluate(expression: string, context: Record<string, any>): any {
    const tokens = tokenize(expression)
    const ast = parse(tokens)
    return evaluate(ast, context, this.functions)
  }

  render(template: string, context: Record<string, any>): string {
    return compileTemplate(template, this.functions)(context)
  }
}

// 国际化（无框架微型引擎，完整 API 见 ./i18n 子路径）
export {
  t, translate, createTranslator, getLocale, setLocale, resetLocale, normalizeLocale,
  subscribe, registerLocale, mergeLocale, registerPluginMessages, formatNumber, formatDate,
} from './i18n/index.js'
export type {
  Locale, Translate, LocaleMessages, CustomLocaleMessages, PluginLocaleMessages,
} from './i18n/index.js'

// 导出类型
export type { ASTNode, ExprFunction, EngineOptions, TemplateAST } from './types.js'

// 导出底层 API（高级用法）
export { tokenize } from './lexer.js'
export { parse } from './parser.js'
export { evaluate } from './evaluator.js'
export { parseTemplate, renderTemplate, compileTemplate } from './template-parser.js'
export { getByPath } from './utils.js'

// 导出函数库
export * from './functions/index.js'

// ─── 打印渲染管线（同构：Node 服务端 PDF 与浏览器 HTML 预览共用） ───
export { bindData, injectSystemVariables } from './render/data-binder.js'
export { resolveSystemVariables } from './render/data-binder.js'
export type { SystemVariableContext } from './render/data-binder.js'
export { generateHtml } from './render/html-generator.js'
export { ensurePrintCsp, PRINT_CSP } from './render/security.js'
export type { GenerateOptions } from './render/html-generator.js'
export { buildPageCss, elementPositionStyle, mm } from './render/css-builder.js'
export {
  parseObjectPosition,
  parseTransformScale,
  fitImageRect,
  unscaleTransformedRect,
} from './render/crop-style.js'
export type { CropAnchor, ImageFitInput, ImageFitResult } from './render/crop-style.js'
export { AUTO_FIXED_Z_INDEX, resolveElementZIndex } from './render/fixed-layer.js'
export type { FixedLayerOptions } from './render/fixed-layer.js'
export { paginate, tableDesignBottom, collectFollowMemberIds, DEFAULT_SAFETY_MARGIN } from './render/pagination-engine.js'
export { compactDynamicLayout } from './render/dynamic-layout.js'
export type { FollowJudgementInput } from './render/pagination-engine.js'
export { evaluateTemplate, safeEval } from './render/expression-eval.js'
export {
  isPureDataSourcePath,
  parseDataSource,
  resolveDataSource,
  dataSourceAliasPath,
  dataSourceFieldPath,
  normalizeDataSourceValue,
  formatDataSourceDisplay,
  buildLoopItemContext,
  buildLoopItemRow,
  resolveTableRowDataRoot,
} from './render/data-source.js'
export type { DataSourceKind, DataSourceTarget, DataSourceResolution, TableRowContextTable } from './render/data-source.js'
export {
  compilePath, isPurePath, readCompiledPath, readPathWithFallback, patchCompiledPath,
} from './render/path.js'
export type { PathSegment, CompiledPath, PathReadResult } from './render/path.js'
export {
  DYNAMIC_OPTION_KEYS,
  isDynamicOptionKey,
  isValidDynamicTargetKey,
  assertDynamicOptionValue,
  applyDynamicPatchValue,
  evaluateRuleCondition,
  evaluateDynamicRules,
  evaluateScopedDynamicPatches,
  ROW_DYNAMIC_KEYS,
  CELL_DYNAMIC_KEYS,
  resolvePrintOnVisibility,
  isPostLayoutSafeKey,
  ruleReferencesPageNumbers,
  MAX_AST_DEPTH,
  MAX_RULES_PER_ELEMENT,
  MAX_CONDITION_DEPTH,
} from './render/dynamic-rules.js'
export type {
  DynamicOptionKey,
  DynamicRule,
  PrintOnMode,
  RuleCondition,
  RuleConditionGroup,
  RuleConditionLeaf,
} from './render/dynamic-rules.js'
export {
  getPaperDimensions,
  PAPER_DIMENSIONS,
  isContinuousPaper,
  isContinuousPaperSize,
} from './render/types.js'
export { composeContinuousHeight, MIN_CONTINUOUS_HEIGHT_MM } from './render/continuous-paper.js'
export {
  getRotatedAabb,
  normalizeRotationAngle,
  resolveElementRotation,
  CODE_ROTATION_MIN_DPI,
} from './render/rotation.js'
export type { RotatedAabb } from './render/rotation.js'
export {
  resolveContentPadding,
  hasContentPadding,
  contentBoxSize,
  contentPaddingCss,
  acceptsContentPadding,
} from './render/element-padding.js'
export type { ContentPadding, ContentPaddingFields } from './render/element-padding.js'
export {
  QR_FOREGROUND_COLOR_DEFAULT,
  QR_TEXT_DEFAULT_FONT_SIZE_PT,
  resolveQrForegroundColor,
} from './render/barcode-dot.js'
export {
  CHECKBOX_PATHS,
  CHECKBOX_TRUTHY_VALUES,
  CHECKBOX_DEFAULT_FONT_SIZE_PT,
  isCheckedValue,
  resolveCheckboxBoxSize,
  resolveCheckboxBoxSizeFromOptions,
  resolveLabelCheckboxEdgeMm,
  isCheckboxSizeOverridden,
  resolveCheckboxGeometry,
  resolveCheckboxSvgSpec,
  resolveCheckboxBorder,
  resolveCheckboxBoxStyle,
  resolveCheckboxLabelLayout,
  resolveDesignChecked,
} from './render/checkbox.js'
export type {
  CheckboxCheckedStyle,
  CheckboxLabelPosition,
  CheckboxSizeMode,
  CheckboxSizingFields,
  CheckboxBoxSize,
  CheckboxGeometry,
  CheckboxSvgSpec,
  CheckboxBoxStyle,
  CheckboxLabelLayout,
} from './render/checkbox.js'
export {
  resolveCheckboxAutoWidthFixedMm,
  resolveCheckboxAutoWidthMm,
} from './render/checkbox.js'
export {
  normalizeAutoWidthLabel,
  resolveTextAutoWidthFixedMm,
  resolveTextAutoWidthMm,
  resolveElementAutoWidthFixedMm,
  resolveElementAutoWidthMm,
} from './render/auto-width.js'
export { normalizeFontWeight } from './print/fonts.js'
export { elementBorderSideMm } from './render/element-border.js'
export { estimateTextWidthMm, truncateTextToWidthMm, settleAutoWidthMm } from './render/text-width.js'
export type { TextFitResult, TextWidthOptions } from './render/text-width.js'
export { resolveTableWidthMm } from './render/table-width.js'
export {
  DEFAULT_SHRINK_MIN_FONT_SIZE_PT,
  MIN_SHRINK_FONT_SIZE_PT,
  resolveElementTextFit,
  resolveCellTextFit,
  resolveShrinkMinFontSize,
  roundFontSize,
  floorFontSize,
  cellFitKey,
  parseCellFitKey,
  cellFitCapMm,
} from './render/text-fit.js'
export type { TextFit } from './designer/types.js'
export type { FitFontSize, CellFitRowKind } from './render/text-fit.js'
export {
  WATERMARK_DEFAULTS,
  WATERMARK_DENSITY_PRESETS,
  isWatermarkVisible,
  resolveWatermarkText,
  formatTimestamp,
  resolveWatermarkLayout,
  renderWatermarkTileSvg,
  renderWatermarkLayerHtml,
} from './render/watermark.js'
export type { WatermarkPaper, WatermarkTile, ResolvedWatermark } from './render/watermark.js'
export type { WatermarkOptions } from './designer/types.js'
export type {
  TemplateData as PrintTemplateData,
  TemplateElement as PrintTemplateElement,
  PaperSize,
  ContinuousPaperSize,
  SheetPaperSize,
  PageLayout,
  PageSection,
  PaginationDiagnostic,
  PaginationDiagnosticCode,
  MeasuredElement,
  RenderRow,
  RenderCell,
  MergeSameValueMode,
  RenderRequest,
  MultiPageTemplateData,
  CodeRenderer,
  CodeRenderOptions,
  ElementRenderer,
  ElementRenderers,
  ElementRenderSpec,
} from './render/types.js'

// 单位系统唯一真源（core/designer 与 print 两侧各自别名导出本模块，主入口此处再显式导出，
// 避免 print 与 watermark 经 `export *` 同名再导出造成的歧义）
export * from './unit-system.js'

// 打印管线（纯 TS，Node 与浏览器都可加载；DOM 相关执行器在 ./browser 与 ./node 子路径）
export * from './print/index.js'

// 多页面模板（固定顺序版式组合）
export { normalizeTemplate, mergeFontDeclarations, composeMultiPageDocument, isMultiPageTemplate, isPageTemplateVisible } from './print/multi-template.js'
export type { MultiPageCopyInput, MultiPageDocument } from './print/multi-template.js'
export { buildBasePageCss, buildPageGeometryCss, buildPageRuleCss } from './render/css-builder.js'
export type { RenderFinalPagesOptions } from './render/html-generator.js'

// 容器父子放置规则与叶子白名单（单一真源，contract/canvas/MCP 只引用或对拍）
export * from './designer/container-rules.js'
// 嵌套节点编辑地址（ElementPath）与模板内解析
export * from './designer/element-path.js'

// 通用元素插件注册表（主入口与 /designer 子路径同源；状态挂在 globalThis 上，双实例不漂移）
export {
  defineElementPlugin,
  registerElementPlugin,
  getElementPlugin,
  getElementPluginById,
  getElementPlugins,
  getElementPluginKinds,
  getElementPluginTypes,
  configurePlugin,
  getPluginConfig,
  registerLegacyAlias,
  resolveLegacyAlias,
  getLegacyAliases,
  clearElementPlugins,
} from './designer/element-plugin-registry.js'
export type {
  PrintElementPlugin,
  ResolvedElementPlugin,
  ElementPluginKind,
  ElementPluginKindEntry,
  ElementPluginDesigner,
  ElementPluginPropertyTab,
  ElementPluginBinding,
  ElementPluginRender,
  PluginExecutorBundle,
  PluginOptionMeta,
  PluginOptionKind,
  PluginConfig,
} from './designer/element-plugin-registry.js'

// 内置容器（div / cell）运行时字段清理与纯布局/渲染逻辑
export { RUNTIME_OPTION_FIELDS, stripRuntimeOptionFields } from './designer/plugins/runtime-fields.js'
export {
  resolveDivPaginationMode,
  resolveCellChildLayout,
  resolveContainerPadding,
  divPlaceholderCount,
  resolveCellAutoWidthMm,
  resolveCellNaturalHeightMm,
  layoutDivItems,
  bindCellElement,
  bindDivElement,
  renderCellInnerHtml,
  renderDivBodyHtml,
} from './render/html-container.js'

// 容器内容整体对齐偏移（出纸与画布设计态共用同一份 mm 口径）
export { resolveContainerAlignOffset } from './render/container-align.js'
export type { ContainerAlignOffsetInput, ContainerAlignOffset } from './render/container-align.js'
export type {
  DivPaginationMode,
  CellChildLayout,
  DivLayoutItemInput,
  DivLayoutConfig,
  DivPlacedItem,
  DivVisualRow,
  BoundDivItem,
  BoundDivRow,
  BindDivContext,
  RenderDivBodyOptions,
} from './render/html-container.js'

// 导出插件注册表（浏览器侧导出 Excel/Word 等；状态同样挂在 globalThis 上跨 bundle 单实例）
export {
  defineExportPlugin,
  registerExportPlugin,
  getExportPluginById,
  getExportPluginByFormat,
  getExportPlugins,
  clearExportPlugins,
} from './designer/export-plugin-registry.js'
export type {
  PrintExportPlugin,
  RenderedPage,
  ExportInput,
  ExportResult,
} from './designer/export-plugin-registry.js'

export * from './render/svg-vector.js'
