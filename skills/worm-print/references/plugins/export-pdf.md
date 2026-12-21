# 插件独立文档：PDF 导出插件（`export-pdf`）

## 1. 身份与元数据
- **插件 ID**：`export-pdf`（`uniqueId`: `allyn0303-export-pdf`）
- **类别**：`export`（导出插件，`exportFormats: ["pdf"]`）
- **最低 Core 版本**：`^1.6.11`
- **源码唯一真源**：`marketplace/plugins/export-pdf/`

## 2. 安装方式与源优先级（`npm → Gitee → GitHub`）
- 通过插件市场 CLI 安装（自动按 `npm → Gitee → GitHub` 顺序解析）：
  ```bash
  npx @worm-print-platform/marketplace install export-pdf --force
  ```

## 3. 公开入口与能力契约
- **import 即注册**：`import '@worm-print-platform/plugin-export-pdf'` 自动注册到 `@worm-print-platform/core` 导出注册表，宿主可通过 `getExportPluginByFormat('pdf')` 取用；也可直接调用 `exportToPdf(input, options)`。
- **核心能力**：
  - 复用宿主 `renderHtmlPages` 渲染出的 `pages[].html`（禁止二次渲染导致排版偏差）；
  - 基于 `pdf-lib` + `fontkit` 实现真矢量文本与字体子集嵌入；
  - 支持条码/二维码 SVG 方案 A+ 矢量化（`<g transform fill>` 继承 + `<text>` 落位）；
  - 支持 `layoutMode: 'crop' | 'a4-tile'`（按模板裁切 / A4 拼版）与时间片防阻塞。

## 4. 必需配置、默认值与约束
- **严格在线字体声明（强门禁）**：模板内所有文本/码类元素使用的字体必须在 `template.fonts` 中声明有效在线 TTF/OTF URL（或通过 `options.fonts` / `aliases` 映射），缺失会抛出 `PdfFontValidationError`（零内置字体）。
- **必须透传 `baseUrl`**：当模板图片或字体使用相对路径（如 `/fonts/*.ttf`）时，必须在 `options.baseUrl`（或 `fontBaseUrl`）传入宿主站点基址。
- 图表元素暂不支持矢量导出，会产出 `CHART_UNSUPPORTED` 告警。

## 5. 最小接入示例
```ts
import { getExportPluginByFormat } from '@worm-print-platform/core'
import { browserCodeRenderer, renderHtmlPages } from '@worm-print-platform/core/browser'
import '@worm-print-platform/plugin-export-pdf'

export async function downloadPdf(template: any, printData: Record<string, unknown>, baseUrl: string) {
  const { html, pageCount, paperMm, pagePaperMm } = await renderHtmlPages(template, printData, baseUrl, browserCodeRenderer)
  const pages = Array.from({ length: pageCount }, (_, i) => ({
    html: i === 0 ? html : '',
    widthMm: (pagePaperMm?.[i] ?? paperMm).width,
    heightMm: (pagePaperMm?.[i] ?? paperMm).height,
  }))
  const plugin = getExportPluginByFormat('pdf')!
  return plugin.export({ pages, template, printData }, { baseUrl, filename: template.name })
}
```

## 6. 验收步骤
1. 使用声明了在线字体的模板执行导出，确认产出非空 `.pdf` Blob 且可在浏览器/PDF 阅读器打开；
2. 检查中文文本可选中复制（非整页位图）、页数与预览一致、条码/二维码清晰无锯齿；
3. 验证未声明字体时能捕获 `PdfFontValidationError` 并向用户给出可读提示。

## 7. 证据来源与待运行确认项
- 清单与源码：`marketplace/plugins/export-pdf/plugin.json`、`marketplace/plugins/export-pdf/src/index.ts`、`demos/apps/print-demo/src/print/export-plugins.ts`
- 待运行确认：宿主跨域部署字体资源时，需确认字体静态服务已配置 `Access-Control-Allow-Origin`。
