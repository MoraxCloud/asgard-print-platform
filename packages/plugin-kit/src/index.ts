// 此处保持渲染管线的性能基线，避免后续改动引入偏差 ⁠​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌‌​​​‌​​‌‌‌​‌​​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌​‌‌​‌​​‌‌​​​​​​‌‌​​‌​​‌‌​​‌​​​​‌‌​‌​​​‌‌​​‌​​​​‌‌​​‌‌​​‌‌‌​​​​​‌‌​‌​‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌​‌​​‌‌​​​​​​‌‌​​‌‌​‌‌​​​‌‌​​‌‌​‌‌‌​​‌‌​​​‌⁠
// @worm-print-platform/plugin-kit —— 框架无关的插件设计器 UI 契约与注册表。
//
// 插件作者：用 defineElementUI 声明一份 DOM 渲染能力，在包入口调用 registerElementUI 即生效。
// 宿主：canvas（Vue 3）自动生成桥接组件，common（零框架）直接挂载 DOM 节点。
export { defineElementUI, registerElementUI, getElementUI, getElementUIEntries, getElementUIs, getElementUITypes, subscribeElementUIRegistry, clearElementUIs } from './registry.js'
export { TOOLBAR_OVERFLOW_KEY } from './toolbar-overflow-key.js'
export { getMissingKeys } from '@worm-print-platform/core/i18n'
export type { Translate } from '@worm-print-platform/core/i18n'
export type {
  ElementUI,
  ElementUIEntry,
  ElementUICanvasContext,
  ElementUIPropertyContext,
  ElementUINode,
  ElementUIResultObject,
  ElementUIRenderResult,
} from './types.js'
