# 插件独立文档：OFD 版式文档导出插件（`export-ofd`）

## 1. 身份与元数据
- **插件 ID**：`export-ofd`（`uniqueId`: `allyn0303-export-ofd`）
- **类别**：`export`（导出插件，`exportFormats: ["ofd"]`）
- **最低 Core 版本**：`^1.6.11`
- **源码唯一真源**：`marketplace/plugins/export-ofd/`

## 2. 安装方式与源优先级（`npm → Gitee → GitHub`）
- 通过插件市场 CLI 安装（自动按 `npm → Gitee → GitHub` 顺序解析）：
  ```bash
  npx @worm-print-platform/marketplace install export-ofd --force
  ```

## 3. 公开入口与能力契约
- **import 即注册**：`import '@worm-print-platform/plugin-export-ofd'` 自动注册到 `@worm-print-platform/core` 导出注册表，宿主通过 `getExportPluginByFormat('ofd')` 取用；也可直接调用 `exportToOfd(input, options)`。
- **核心能力（GB/T 33190-2016 合规）**：
  - 优先复用宿主 `pages[].html`（离屏 iframe 注入同源字体实测排版，禁止二次渲染）；
  - 输出标准 GB/T 33190 容器（`OFD.xml`、`Document.xml`、`PublicRes.xml` 含 `Charset="unicode"`、`DocumentRes.xml`、逐页 `Content.xml`）；
  - 支持码点级 `DeltaX`（避免字符叠绘与代理对错位）、SVG `<rect>`/`<path>`/`<text>` 矢量化（闭合符 `C`、圆弧转三次贝塞尔 `B`）、旋转 `CTM`、虚线 `DashPattern`、圆角路径与 `Alpha` 透明度；
  - 内置零依赖 TTF/OTF `cmap` 解析器，自动校验真实字形覆盖（缺字发 `MISSING_GLYPH` 告警，`strictGlyphs: true` 阻断）；
  - 支持 `renderMode: 'bitmap'` / `fallbackToBitmap: true` 整页位图兜底。

## 4. 必需配置、默认值与约束
- **严格在线字体声明（与 `export-pdf` 同口径）**：模板字体必须在 `template.fonts` 中声明在线 URL（或通过 `options.fonts` 提供），缺失或加载失败抛出 `OfdFontValidationError`（零内置字体）。
- **必须透传 `baseUrl`**（或 `fontBaseUrl`）解析相对路径字体与图片资源。
- 复杂 CSS（渐变/阴影/滤镜）发出 `UNSUPPORTED_STYLE` 告警；图表元素暂不支持矢量导出，发出 `CHART_UNSUPPORTED` 告警。

## 5. 最小接入示例
```ts
import { getExportPluginByFormat } from '@worm-print-platform/core'
import { browserCodeRenderer, renderHtmlPages } from '@worm-print-platform/core/browser'
import '@worm-print-platform/plugin-export-ofd'

export async function downloadOfd(template: any, printData: Record<string, unknown>, baseUrl: string) {
  const { html, pageCount, paperMm, pagePaperMm } = await renderHtmlPages(template, printData, baseUrl, browserCodeRenderer)
  const pages = Array.from({ length: pageCount }, (_, i) => ({
    html: i === 0 ? html : '',
    widthMm: (pagePaperMm?.[i] ?? paperMm).width,
    heightMm: (pagePaperMm?.[i] ?? paperMm).height,
  }))
  const plugin = getExportPluginByFormat('ofd')!
  return plugin.export({ pages, template, printData }, { baseUrl, filename: template.name })
}
```

## 6. 验收步骤
1. 导出 `.ofd` 文件并在目标 OFD 阅读器（如 WPS / 数科 / 福昕）打开，确认页面尺寸、中文显示无叠字、条码/二维码正常渲染；
2. 确认页数与浏览器预览一致且文字可选中复制；
3. 可选在仓库侧执行 `npm run ofd:lab -- --reader-only` 验证 GB/T 33190 A1~A9 结构零错误。

## 7. 证据来源与待运行确认项
- 清单与源码：`marketplace/plugins/export-ofd/plugin.json`、`marketplace/plugins/export-ofd/src/exporter.ts`、`marketplace/plugins/export-ofd/src/ttf-cmap.ts`
- 待运行确认：宿主机指定国产版式阅读器版本对 `DashPattern` / `Alpha` 的渲染细节差异。
