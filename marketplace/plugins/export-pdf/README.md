# @worm-print-platform/plugin-export-pdf

worm-print-platform 官方纯前端矢量 PDF 导出插件，基于**宿主 HTML 实测布局 + 字体声明校验/系统字体回退**与 `pdf-lib` + `@pdf-lib/fontkit`（MIT），不内置任何字体文件，import 即注册。

## 安装

```bash
npx worm-print-marketplace install plugin-export-pdf
```

## 用法

```ts
import '@worm-print-platform/plugin-export-pdf'
import { getExportPluginByFormat } from '@worm-print-platform/core'

const plugin = getExportPluginByFormat('pdf')!
const { filename, blob, pageCount, pageSizesMm, warnings } = await plugin.export(
  { pages, template, printData },
  {
    filename: '采购单.pdf',
    layoutMode: 'crop', // 'crop'（按模板纸张裁切）或 'a4-tile'（按 A4 拼版）
    fontBaseUrl: 'https://cdn.example.com', // 模板字体为相对 URL 时必传
    // 字体策略：'system-fallback'（缺在线字体时用本机字体）或 'online-only'（缺省，严格）
    fontPolicy: 'system-fallback',
    // Node 端可直接接入本机字体解析器（core/node）：
    // systemFontProvider: createNodeSystemFontProvider(),
    // 浏览器端可接入 Local Font Access API（需用户授权，core/browser）：
    // systemFontProvider: createBrowserSystemFontProvider(),
    // defaultFontFamily: 'PingFang SC', // fontFamily 留空时的默认族
    // 可选：直传字体字节覆盖或自定义 fontLoader / htmlToPdf 引擎钩子
  },
)
```

## 特性与边界

- **宿主 HTML 实测布局（不重复渲染）**：优先直接消费 `input.pages[].html`，在离屏隐藏 `<iframe>` 中注入与 `pdf-lib` 同源的 `@font-face` 字节，通过 `Range.getBoundingClientRect()` 实测逐行位置并矢量落盘；仅当 `pages` 为空时回退 `@worm-print-platform/core` 渲染。
- **字体策略（在线优先 + 系统回退）**：导出前通过 `core` 共享校验器 `collectFontIssues` 检查所有文本/表格/条码元素（无纯英文豁免）。`fontPolicy: 'system-fallback'` 下：无在线 URL 但本机已装同名字体时降级为 `FONT_SYSTEM_FALLBACK` 告警并嵌入本机字体；`fontFamily` 留空时按 `defaultFontFamily` → 全局兜底栈 → 首个已装字体选择默认族。`online-only` 或本机也缺字体时，缺失声明（`FONT_UNDECLARED`）、缺少在线 URL（`FONT_NO_ONLINE_URL`）、逗号分隔字体栈（`FONT_STACK_NOT_SUPPORTED`）或在线下载/嵌入失败（`FONT_LOAD_FAILED`）均抛出 `PdfFontValidationError` 阻断导出，不产出半成品 PDF。默认族命中 `fsType` 禁止嵌入的系统字体（如 macOS PingFang SC）时自动改用下一个可嵌入本机字体；显式声明的字体禁止嵌入时以 `FONT_EMBED_FORBIDDEN` 阻断。
- **别名与严格开关**：支持字体声明 `aliases` 解析；默认对字重缺失（`FONT_WEIGHT_MISSING`）、别名冲突（`FONT_ALIAS_CONFLICT`）与缺字（`FONT_GLYPH_MISSING`）发出告警，可通过 `strictWeights` / `strictGlyphs` 升级为阻断错误。
- **可选 `htmlToPdf` 钩子**：宿主可通过 `options.htmlToPdf` 接入自有引擎（如 Electron/Playwright），在字体校验通过后直接接管出图。
- **裁切与 A4 拼版**：`crop` 模式按每页物理尺寸（mm）精确写入 MediaBox；`a4-tile` 模式按 A4（210×297mm）网格拼排并支持 4 角裁切线与超幅等比缩放。
- **不支持样式边界**：`box-shadow`、`filter`、`backdrop-filter` 与 CSS 渐变（`gradient()`）会跳过效果并产出 `UNSUPPORTED_STYLE` 告警。
- **图表元素**：已注册 `@worm-print-platform/plugin-echarts` 时，ECharts SSR SVG 在 DOM 实测与纯 Node 回退两条路径都会转为矢量绘制（柱体/折线/文字）；仅当图表插件未注册时才产出 `CHART_UNSUPPORTED` 告警并跳过该元素，不阻断其余元素导出。
