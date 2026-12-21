# plugins：市场插件、安装器与 ECharts

> 路径相对仓库根；插件源码常驻顶层 `marketplace/plugins/`，市场索引为 `marketplace/marketplace.json`。

## 市场与安装器

| 关键词 | 位置 |
| --- | --- |
| 市场索引 | `marketplace/marketplace.json` |
| 市场 CLI | `packages/marketplace/src/cli.ts` |
| 插件安装逻辑 | `packages/marketplace/src/install.ts` |

## 官方插件

| 插件 | 位置 |
| --- | --- |
| ECharts（唯一源码真源） | `marketplace/plugins/echarts/src/index.ts` |
| ECharts 图表类型 | `marketplace/plugins/echarts/src/kinds.ts` |
| ECharts 浏览器渲染 | `marketplace/plugins/echarts/src/browser` |
| 数据预览 | `marketplace/plugins/data-preview/src/index.ts` |
| PDF 导出 | `marketplace/plugins/export-pdf/src/exporter.ts` `marketplace/plugins/export-pdf/src/draw-pdf.ts` |
| OFD 导出 | `marketplace/plugins/export-ofd/src/exporter.ts` |
| OFD 国际化 | `marketplace/plugins/export-ofd/src/i18n` |

## 兼容镜像（派生，禁手改）

| 关键词 | 位置 |
| --- | --- |
| `@worm-print-platform/echarts` 兼容镜像 | `packages/echarts/dist` |
