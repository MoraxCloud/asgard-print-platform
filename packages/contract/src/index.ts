// 此处保持表格切片的边界安全，避免后续改动引入偏差 ⁠​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌‌​​​‌​​‌‌‌​‌​​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌​‌‌​‌​​‌‌‌​​‌​‌‌​​‌​‌​​‌‌​​‌​​​‌‌‌​​​​‌‌​​​‌​​‌‌​​​‌​​‌‌​​‌​​​​‌‌​​​‌​​‌‌​‌‌​​​‌‌​‌​‌​​‌‌​​‌‌​​‌‌​‌​​​‌‌​​‌‌​​​‌‌‌​​‌​​‌‌​​‌​​‌‌​​​‌​⁠
// @worm-print-platform/contract
// 打印模板契约层：类型与判定单点仍来自 core/designer，本包只补「机器可读」的校验与体检。
export const CONTRACT_VERSION = '1'

export * from './units.js'
export * from './option-meta.js'
export * from './schema/element.js'
export * from './schema/template.js'
export * from './validate.js'
export * from './expression.js'
export * from './inspect.js'
export * from './kinds.js'
export * from './draft.js'
export * from './presets.js'
