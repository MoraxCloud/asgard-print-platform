# @worm-print-platform/plugin-export-pdf

worm-print-platform 官方纯前端矢量 PDF 导出插件，基于 `pdf-lib` + `@pdf-lib/fontkit`（MIT），不依赖服务端 Render 与桌面客户端，import 即注册。

## 安装

```bash
npx worm-print-marketplace install plugin-export-pdf
```

## 用法

```ts
import '@worm-print-platform/plugin-export-pdf'
import { getExportPluginByFormat } from '@worm-print-platform/core'

const plugin = getExportPluginByFormat('pdf')!
const { filename, blob, pageCount, warnings } = await plugin.export(
  { pages, template, printData },
  {
    filename: '采购单.pdf',
    layoutMode: 'crop', // 'crop'（按模板纸张裁切）或 'a4-tile'（按 A4 拼版）
    fonts: { SimSun: simsunTtfBytes },
  },
)
```

## 特性与边界

- 矢量优先：文字以 PDF 文本对象输出并支持 TTF/OTF 字体子集嵌入；条码/二维码/线条/表格边框保持矢量。
- 复用 `@worm-print-platform/core` 分页与纸型换算，MediaBox 按 mm 精确写入。
- A4 拼版按全部页面的最大宽高建立网格；超大页面会收紧外边距以避免裁切或越界。
- 元素、条码及表格 `rawFormatter` 表达式求值失败时产出 `TEMPLATE_EVAL_FAILED` 告警，携带元素、页码、原始表达式与错误信息，并以空文本输出避免 `{field}` 泄漏到纸面。
- 内置时间片让出机制（默认 16ms 预算），大模板导出不阻塞主线程，支持在 Web Worker 内运行。
- 已知栅格化边界：CSS 复杂渐变（`gradient()`）、`filter`、`backdrop-filter`、`box-shadow` 将触发局部栅格化回调并产出 `RASTERIZED_ELEMENT` 告警。
