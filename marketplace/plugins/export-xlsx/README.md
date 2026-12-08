# @worm-print-platform/plugin-export-xlsx

worm-print-platform 官方 Excel (`.xlsx`) 导出插件，基于 `exceljs`（MIT）实现，走 `@worm-print-platform/core` 的 `defineExportPlugin` / `registerExportPlugin` 契约，import 即注册。

## 安装

```bash
npx worm-print-marketplace install plugin-export-xlsx
```

## 用法

```ts
import '@worm-print-platform/plugin-export-xlsx'
import { getExportPluginByFormat } from '@worm-print-platform/core'

const plugin = getExportPluginByFormat('xlsx')!
const { filename, blob, warnings } = await plugin.export(
  { pages, template, printData },
  {
    filename: '采购收货单.xlsx',
    multiPageMode: 'sheet-per-page', // 或 'continuous'
    nonTableStrategy: 'embed',       // 默认 'embed'，可选 'warn'
  },
)
```

## 特性

- 复用 `@worm-print-platform/core` 分页结果与表格模型，支持表头、表脚、小计/合计与合并单元格。
- 小计/合计输出求值后的数值而非公式，避免跨客户端重算差异；日期/编码/数值保留原格式串。
- 支持「每页一 sheet」与「连续行」两种多页模式。
- 非表格元素（文本、条码、二维码、图片、图表）默认尝试作为图片嵌入锚点单元格附近，可选 `warn` 忽略并告警，不静默丢弃。
- 列宽按设计器列宽换算，页面设置（纸型、方向、页边距、打印区域）与模板对齐。
