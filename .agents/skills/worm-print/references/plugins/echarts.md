# 插件独立文档：百度图表元素（`echarts`）

## 1. 身份与元数据
- **插件 ID**：`echarts`（`uniqueId`: `worm-echarts`）
- **类别**：`element`（设计器元素插件）
- **最低 Core 版本**：`^1.6.11`（`peerDeps`: `@worm-print-platform/core`、`@worm-print-platform/plugin-kit`）
- **源码唯一真源**：`marketplace/plugins/echarts/`（构建同时派生 npm 兼容镜像 `packages/echarts`）

## 2. 安装方式与源优先级（`npm → Gitee → GitHub`）
- **推荐（npm 兼容镜像，优先）**：
  ```bash
  npm install @worm-print-platform/echarts
  ```
  > 注意：`@worm-print-platform/plugin-echarts` 不再单独发 npm，**禁止**执行 `npm install @worm-print-platform/plugin-echarts`。
- **插件市场 CLI 分发**：
  ```bash
  npx @worm-print-platform/marketplace install echarts --force
  ```

## 3. 公开入口与能力契约
- **设计器 UI 注册（import 即注册）**：`import '@worm-print-platform/echarts/ui'`
- **纯 TS 工具子路径**：`@worm-print-platform/echarts/kit`
- **服务端渲染子路径**：`@worm-print-platform/echarts/node`
- **注册的 10 类元素 `kind`**（同步供 MCP `print_element_kinds` 路由）：
  `barChart`（柱状图）、`barHChart`（条形图）、`lineChart`（折线图）、`areaChart`（面积图）、`pieChart`（饼图）、`doughnutChart`（环形图）、`scatterChart`（散点图）、`radarChart`（雷达图）、`funnelChart`（漏斗图）、`gaugeChart`（仪表盘）。

## 4. 必需配置、默认值与约束
- 图表元素几何与位置严格遵守 `mm` 单位铁律，不写 `px`。
- 浏览器预览与 `services/render` 服务端同构出图（SVG SSR），无需在业务侧手动拼接 Canvas 截图。
- 导出插件（`export-pdf` / `export-ofd`）当前对图表元素尚未完全原生矢量化，导出时会产出 `CHART_UNSUPPORTED` 告警（待运行确认具体渲染策略）。

## 5. 最小接入示例
```ts
// 在挂载 <print-designer> 或 Vue 3 门面之前执行一次即可完成 10 类图表注册
import '@worm-print-platform/canvas'
import '@worm-print-platform/echarts/ui'
```

## 6. 验收步骤
1. 打开设计器左侧元素面板，确认可见 10 类百度图表元素并可拖入画布；
2. 绑定示例数组数据后触发预览，确认图表正常渲染且无控制台报错；
3. 保存模板 JSON 后刷新重开，确认图表配置完整回填。

## 7. 证据来源与待运行确认项
- 清单：`marketplace/plugins/echarts/plugin.json`、`marketplace/marketplace.json`
- 待运行确认：在目标宿主打包器（Vite/Webpack）下的 tree-shaking 与 `echarts` 对等依赖体积表现。
