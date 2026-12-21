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
    // 字体策略：'system-fallback'（缺在线字体时用本机字体）或 'online-only'（严格）
    fontPolicy: 'system-fallback',
    // systemFontProvider: createNodeSystemFontProvider(), // Node 端接入本机字体解析器
    // 浏览器端也可用 Local Font Access API（需用户授权）：
    // systemFontProvider: createBrowserSystemFontProvider(),
    // defaultFontFamily: 'PingFang SC', // fontFamily 留空时的默认族
  },
)
```

## 特性与限制

- 生成标准 GB/T 33190-2016 目录结构（`OFD.xml`、`Doc_0/Document.xml`、`PublicRes.xml`、`DocumentRes.xml`、`Pages/Page_N/Content.xml`、`Signs/Signatures.xml`）。
- 毫米级坐标 1:1 写入 `PhysicalBox` 与 `Boundary`。
- 元素边框与线条宽度按 pt 输入、mm 输出；混纸型文档的公共 `PageArea` 取全部页面的最大宽高。
- 矢量优先输出 `TextObject` 与 `PathObject`；提供整页位图回退开关（`fallbackToBitmap`）。
- 字体缺字或未嵌入时必须产出结构化告警（`MISSING_GLYPH` / `FONT_NOT_EMBEDDED`），绝不静默替换字形。
- 字体策略与 PDF 插件同口径：`system-fallback` 下无在线字体时嵌入本机已装字体并告警 `FONT_SYSTEM_FALLBACK`；默认族命中 `fsType` 禁止嵌入的系统字体时自动改用下一个可嵌入本机字体，显式声明的字体禁止嵌入时以 `FONT_EMBED_FORBIDDEN` 阻断；`online-only` 保持严格校验。
- 图表元素：已注册 `@worm-print-platform/plugin-echarts` 时，ECharts SSR SVG 在矢量模式（DOM 实测与纯 Node 回退）下转为 `PathObject` 与 `TextObject`；仅当图表插件未注册时才产出 `CHART_UNSUPPORTED` 告警。整页位图回退模式不受影响。
