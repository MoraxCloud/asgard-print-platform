# designer：画布外壳、属性台、状态与插件 UI

> 路径相对仓库根；`packages/canvas` 是设计器权威实现（原生 Custom Elements + Shadow DOM）。

## 入口与状态

| 关键词 | 位置 |
| --- | --- |
| `<print-designer>` 入口 | `packages/canvas/src/print-designer.ts` |
| 设计器状态 / 选中 / 嵌套作用域 | `packages/canvas/src/core/store.ts` |
| 内置元素定义 | `packages/canvas/src/core/element-definitions.ts` |
| 插件桥接 | `packages/canvas/src/core/plugin.ts` |
| 虚拟节点 helper | `packages/canvas/src/core/h.ts` |
| 默认模板 | `packages/canvas/src/core/default-template.ts` |
| 宿主契约 | `packages/canvas/src/host-contract.ts` |

## 外壳与属性台

| 关键词 | 位置 |
| --- | --- |
| 属性台总装 | `packages/canvas/src/shell/property-panel.ts` |
| 属性面板集合 | `packages/canvas/src/shell/panels.ts` |
| 属性分组 | `packages/canvas/src/shell/prop-group.ts` |
| 属性搜索 | `packages/canvas/src/shell/property-search.ts` |
| 表格属性 | `packages/canvas/src/shell/table-props.ts` |
| 画布 / 标尺 | `packages/canvas/src/shell/canvas.ts` `packages/canvas/src/shell/ruler.ts` |
| 工具栏 / 溢出 | `packages/canvas/src/shell/toolbar.ts` `packages/canvas/src/shell/toolbar-overflow.ts` |
| 格式栏 | `packages/canvas/src/shell/format-bar.ts` |

## 插件与派生资源

| 关键词 | 位置 |
| --- | --- |
| 容器类设计器插件 | `packages/canvas/src/plugins/containers` |
| Vue 3 宿主门面 | `packages/canvas/src/vue3` |
| 外壳样式（派生，禁手改） | `packages/canvas/src/styles/designer.css` |
| 图标（派生，禁手改） | `packages/canvas/src/core/icons.ts` |
| 样式生成脚本 | `packages/canvas/scripts/gen-styles.mjs` |
| 图标生成脚本 | `packages/canvas/scripts/gen-icons.mjs` |

## plugin-kit 契约

| 关键词 | 位置 |
| --- | --- |
| 插件 UI 注册表 | `packages/plugin-kit/src/registry.ts` |
| 插件 UI 类型 | `packages/plugin-kit/src/types.ts` |
| 表达式编辑器控件 | `packages/plugin-kit/src/expression-editor.ts` |
