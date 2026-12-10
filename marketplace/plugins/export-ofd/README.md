# @worm-print-platform/plugin-export-ofd

worm-print-platform 官方 OFD 版式文档（GB/T 33190）导出插件，纯 JS 实现 ZIP 容器与 XML 生成，不污染 `@worm-print-platform/core`，import 即注册。

## 安装

```bash
npx worm-print-marketplace install plugin-export-ofd
```

## 用法

```ts
import '@worm-print-platform/plugin-export-ofd'
import { getExportPluginByFormat } from '@worm-print-platform/core'

const plugin = getExportPluginByFormat('ofd')!
const { filename, blob, pageCount, warnings } = await plugin.export(
  { pages, template, printData },
  {
    filename: '电子公文.ofd',
    renderMode: 'vector', // 默认矢量，复杂 CSS 可切 'bitmap' 或 fallbackToBitmap: true
    fonts: { SimSun: { bytes: simsunBytes, format: 'ttf' } },
  },
)
```

## 特性与限制

- 生成标准 GB/T 33190-2016 目录结构（`OFD.xml`、`Doc_0/Document.xml`、`PublicRes.xml`、`DocumentRes.xml`、`Pages/Page_N/Content.xml`、`Signs/Signatures.xml`）。
- 毫米级坐标 1:1 写入 `PhysicalBox` 与 `Boundary`。
- 元素边框与线条宽度按 pt 输入、mm 输出；混纸型文档的公共 `PageArea` 取全部页面的最大宽高。
- 矢量优先输出 `TextObject` 与 `PathObject`；提供整页位图回退开关（`fallbackToBitmap`）。
- 字体缺字或未嵌入时必须产出结构化告警（`MISSING_GLYPH` / `FONT_NOT_EMBEDDED`），绝不静默替换字形。
- 暂不支持图表元素：ECharts 图表元素暂不能完整矢量还原，矢量模式下导出时产出 `CHART_UNSUPPORTED` 告警并保留可还原的部分内容；整页位图回退模式不受影响。
