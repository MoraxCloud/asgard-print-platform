// 内置容器/单元插件的注册与卸载：宿主在首次渲染/初始化时幂等登记，测试可整体复位。

import { registerElementPlugin } from '../element-plugin-registry.js'
import { LAYOUT_CONTAINER_PLUGIN } from './layout-container.js'
import { LOOP_CONTAINER_PLUGIN } from './loop-container.js'
import { CELL_PLUGIN } from './cell.js'
import { HTML_DIV_PLUGIN } from './html-div.js'

let disposers: Array<() => void> = []

export function ensureBuiltinContainerPlugins(): void {
  if (disposers.length) return
  // cell / htmlDiv 为新方向；layoutContainer / loopContainer 保留以兼容存量模板（deprecated，不再新建）。
  disposers = [
    registerElementPlugin(CELL_PLUGIN),
    registerElementPlugin(HTML_DIV_PLUGIN),
    registerElementPlugin(LAYOUT_CONTAINER_PLUGIN),
    registerElementPlugin(LOOP_CONTAINER_PLUGIN),
  ]
}

export function resetBuiltinContainerPlugins(): void {
  for (const dispose of disposers) dispose()
  disposers = []
}
