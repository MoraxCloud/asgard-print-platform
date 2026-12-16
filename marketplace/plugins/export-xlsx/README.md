# @worm-print-platform/plugin-export-xlsx

纯数据同源 Excel（`.xlsx`）导出插件：放弃视觉与纸面尺寸强还原，专注**数据完整性与表格可筛选/排序/求和体验**。

## 核心特点

- **同源不错数**：直接复用 `@worm-print-platform/core` 的 `bindData`（表达式求值、动态显隐规则 `options.rules`、表格 `_renderRows` 展开与总计与打印 100% 同源），跳过 `paginate` 分页，不插入分页重复表头与每页小计。
- **开箱即分析**：仅保留表头自身的多级合并，数据区零冗余合并；纯数字自动写入 Excel 真实 `number` 类型（同时保护前导零编号与 ≥12 位条码/单号不被转为科学计数法）；条码/二维码默认导出原始编码值文本。
- **零 DOM / 极轻量**：仅依赖 `@worm-print-platform/core` 与 `fflate`，浏览器与 Node 环境均可直接运行。
- **import 即注册**：导入即注册到 core 全局导出插件注册表（`formats: ['xlsx']`）。

## 快速使用

```ts
import { getExportPluginByFormat } from '@worm-print-platform/core'
import '@worm-print-platform/plugin-export-xlsx'

const plugin = getExportPluginByFormat('xlsx')!
const { filename, blob } = await plugin.export(
  { pages: [], template, printData },
  { filename: '采购单数据', sheetMode: 'single-sheet' },
)
```
