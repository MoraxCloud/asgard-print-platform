# export-pdf 插件改造：宿主 HTML 实测布局 + 字体声明强校验

日期：2026-12-09（v5，合并 v4「HTML 渲染 + 矢量绘制」与 v2「字体声明强校验」，取代两者）
状态：待批准
前身：同日「字体别名映射」设计与本文件的 v4 版均已并入本文；字体目录下的旧文档不再保留

## 1. 动机

PDF 导出有两个独立病灶，必须一起解，否则任何一半单独落地都会得到「看起来成功、实际错位」的结果：

1. **字体拿不到字节**：pdf-lib 只能按名字嵌入，模板写 `PingFang SC`、`微软雅黑` 时没有字节，非 WinAnsi 字符被逐字替换成 `?`。
2. **布局有两套**：插件用自己的坐标重绘，与 core 的 HTML 生成器并行维护，元素位置、换行、分页持续漂移。当前插件只按 `\n` 断行、行高固定 `fontSize * 1.25`（[exporter.ts:124](../../../marketplace/plugins/export-pdf/src/exporter.ts#L124)、[exporter.ts:126](../../../marketplace/plugins/export-pdf/src/exporter.ts#L126)），与浏览器完全不是一回事。

只修字体：字形对了，换行仍不同。只修布局：几何对了，没有字节仍出 `?`。两者共用同一个地基——**量行盒的字体与绘制用的字体必须是同一份字节**——所以合并为一个设计。

目标形态：HTML 由宿主/core 生成（唯一布局真源），插件在隐藏 iframe 中原样重现，读真实行盒后，用**与行盒同源的字体字节**由 pdf-lib 写矢量文字。字体从哪来由模板显式声明，导出前强校验，缺失即失败。

## 2. 目标与非目标

目标

- 插件优先接收宿主传入的打印预览 HTML（`ExportInput.pages[].html`），在隐藏 iframe 中原样重现；未传时内部调 `renderHtmlPages` 兜底。
- 读取渲染后的真实几何：元素框 + 每个文本行盒，pdf-lib 按同一坐标写文字；文字可选中、可复制、可搜索。
- 中文正确：模板必须显式声明字体，声明必须带在线 URL，导出前强校验，嵌入同一份字节。
- 字体层与排版层同时一致：固定 Chromium 基线下，两端行盒宽度误差 ≤ 0.1pt，元素坐标误差 ≤ 0.2mm。
- 宿主可注入 `htmlToPdf`（Electron `printToPDF` / 服务端 Playwright）获得更高保真输出。

非目标

- 不截图、不引入 html2canvas、不用位图承载文字。
- 不引入 bookjs-eazy（前端同样拿不到 PDF 文件，且与 core 分页规则重复）。
- **不内置任何字体文件**，不引入兜底字体，不做「系统字体名 → 我们选定字体」的硬编码映射表。
- 不托管字体、不代管授权；URL 由模板或宿主提供。
- 不做 `unicode-range` 式逐字字体链；缺字只告警，不静默替换。

反目标

- 静默出纸：字体缺失时借用其它字体、用兜底字体量、用另一份字体画，或输出 `?`。
- 校验通过但 URL 取不到后继续导出。
- 预览正确、导出错页或错位。
- 同一份模板被渲染两次（宿主预渲染 + 插件再渲染）。

## 3. 关键约束与已验证结论

- 系统字体拿不到字节：`document.fonts.check` 只能探测，Local Font Access 只给元数据。因此「跟随浏览器默认字体」无法用于 pdf-lib 绘制，必须由模板提供可下载的字节。
- 实测：同一份 TTF 经 `@font-face` 与经 pdf-lib 绘制，宽度误差 **0.05pt / 205pt（0.02%）**，布局与绘制可共用同一字体。
- 实测：逐字符 `Range.getBoundingClientRect()` 可稳定还原中文换行行盒（每行文本 + 左上坐标 + 宽度）。
- 实测：静态 TTF 子集化后 PDF 仅数 KB（8.3MB 站酷体 → 10KB；7.1MB 思源黑体 → 6.3KB）；WOFF2 不可子集（每份 +1.2MB）；CFF-OTF 报 `Not a CFF Font`，须先 `otf2ttf`。
- 实测：思源黑体子集版嵌入后文字可原样复制（16 个全角字 × 10pt = 160.00pt）。
- 单位：纸面与几何一律 mm；DOM 的 px 经 `96px = 25.4mm` 换算，集中在单一模块。
- 仓库现状：字体声明只有 `family / label / files`（[fonts.ts:18](../../../packages/core/src/print/fonts.ts#L18)）；`toFontFamilyStack` 只拼族名与兜底栈（[fonts.ts:94](../../../packages/core/src/print/fonts.ts#L94)）；插件按族名精确查已嵌入字体、未命中就借用或替换 `?`（[fonts.ts:103](../../../marketplace/plugins/export-pdf/src/fonts.ts#L103)）；多页合并按 `family` 保留首个（[multi-template.ts:82](../../../packages/core/src/print/multi-template.ts#L82)）。

## 4. 方案对比

### 4.1 出 PDF 的路径

| 方案 | 做法 | 结论 |
|---|---|---|
| A 截图拼 PDF | 位图 | 否决：文字不可复制 |
| B `window.print()` | 矢量、系统字体 | 拿不到 Blob，无法拼版 |
| C bookjs-eazy | 前端=浏览器打印 | 前端无文件、与 core 分页重复、不支持 ESM |
| D 隐藏 iframe 实测几何 + pdf-lib 矢量绘制 | 唯一布局真源 + 同源字体 | **选用** |

### 4.2 字体字节的来源

| 方案 | 结论 |
|---|---|
| 内置一款字体（思源黑体子集 7.1MB / GB2312 2.1MB） | 否决：增大每个使用者的包体；等于替用户决定字形；宋体/楷体/品牌字体一律落空 |
| 运行时靠系统字体 | 否决：拿不到字节，PDF 无解 |
| **模板显式声明 + 在线 URL + 导出前强校验** | **选用**：字节来源可追溯、四端同源、缺失可提前发现 |

### 4.3 存量模板策略

用户已明确选择**统一硬拒绝**：任何未显式声明、或声明无在线 URL 的文本元素，直接拒绝导出并列出清单。迁移成本由 `aliases` 降低——给模板加一条声明即可让整篇旧元素通过校验，无需逐个改元素。

## 5. 设计

### 5.1 数据流

```
export(input, options)
  ├─ collectFontIssues(template)         // 强校验；有阻断级问题 → 抛 PdfFontValidationError
  ├─ html = input.pages[0]?.html 非空 ? 拼接各页 : renderHtmlPages(...)
  ├─ mountIframe(html, paperMm)          // 离屏，宽度 = 纸张 mm
  ├─ ensureFonts(iframe, fontPlan)       // 注入 @font-face（同一份字节），await document.fonts.ready
  ├─ probeDom(iframe) → DrawCommand[]    // 页面单元 + 元素框 + 文本行盒
  ├─ drawPdf(commands, fontBank)         // pdf-lib：文字/图片/边框/背景/条码
  └─ finalize → Blob
```

`options.htmlToPdf` 存在时跳过 5.4–5.5，直接把 HTML 交给宿主后端；字体校验仍执行。

### 5.2 字体契约

```ts
export interface PrintFontDeclaration {
  family: string
  label?: string
  /** 旧族名入口：元素 fontFamily 命中其中任一项时，解析到本条声明 */
  aliases?: readonly string[]
  files?: readonly PrintFontFile[]
}
```

- `aliases` 可选，旧模板零影响；序列化只在非空时写入。
- 归一化：去空白、丢空值、`normalizeFontQuery`（小写 + 去全部空白）后去重，保留声明顺序。
- `aliases` 只用于解析，不进入字体下拉候选；写回元素的值永远是 `family`。
- 是否「在线」由校验器判定，不在 schema 层限制（`fontLoader` 仍可自定义）。

### 5.3 校验（core 共用）

```ts
export function resolveFontDeclaration(
  family: string | undefined,
  fonts: readonly PrintFontDeclaration[] | undefined,
): PrintFontDeclaration | undefined

export interface FontIssue {
  code: 'FONT_UNDECLARED' | 'FONT_NO_ONLINE_URL' | 'FONT_STACK_NOT_SUPPORTED'
      | 'FONT_WEIGHT_MISSING' | 'FONT_ALIAS_CONFLICT'
  elementId?: string
  pageIndex?: number
  fontFamily?: string
  message: string
}

/** 扫描模板全部文本样式来源；空数组表示可导出 */
export function collectFontIssues(
  template: PrintTemplateData,
  options?: { requireOnlineUrl?: boolean },
): FontIssue[]
```

解析优先级：空白 → 视为未声明；含逗号 → `FONT_STACK_NOT_SUPPORTED`；命中 `family` → 该条；命中 `aliases` → 该条；否则 `FONT_UNDECLARED`。

规则：

1. **覆盖所有文本来源**：元素 `options.fontFamily`、`textStyle.fontFamily`、表格单元格 `textStyle.fontFamily`、表格默认字体、流式列表行样式。没写字体也视为未声明，不能默认到 body 栈。
2. **必须命中声明**，否则 `FONT_UNDECLARED`。
3. **声明必须有在线文件**：无 `files`、或所有 `url` 都不是 `http(s)`/`data:` → `FONT_NO_ONLINE_URL`（相对路径仅在配置了 `fontBaseUrl` 时视为在线）。
4. **禁止多字体栈**：含逗号 → `FONT_STACK_NOT_SUPPORTED`（PDF 侧无法按字符回退）。
5. **字重**：`fontWeight >= 600` 而声明无对应字重文件 → `FONT_WEIGHT_MISSING`，默认告警；`strictWeights` 可升级为阻断。
6. **别名冲突**：同一族名被两条声明作为别名 → `FONT_ALIAS_CONFLICT`，取声明顺序靠前者并告警。

阻断级：1–4；告警级：5–6。

### 5.4 字体加载与嵌入

- 字节来源只有一个：**模板声明里的在线 URL**。按 `(family, weight, style)` 选最近邻文件（精确优先，其次 400/normal），不再固定取第一个。
- 用 `pdf-lib` 的 `embedFont(..., { subset: true })` 嵌入；CFF-OTF 需先转 TTF，否则 `FONT_LOAD_FAILED`。
- 同一份字节同时用于 iframe 的 `@font-face` 与 pdf-lib 嵌入；iframe 内按声明的 `family` 强制 `font-family`。
- 删除「任一 Unicode 字体兜底借用」与 `?` 替换。加载失败（404 / CORS / 解析失败）→ `FONT_LOAD_FAILED`，**失败退出**，不产出文件。
- 嵌入后做码点覆盖检查：缺字 → `FONT_GLYPH_MISSING` 告警，文档写明「严格一致只覆盖字体实际覆盖的字符」；`strictGlyphs` 可升级为阻断。该行因浏览器逐字回落，坐标可能偏移，属已知例外。
- 字体服务器必须返回 `Access-Control-Allow-Origin`；文档与报错文案都要写。

### 5.5 DOM 探针

- 页面单元：存在 `.print-sheet` 时按 sheet 逐张（模板级拼版），否则按 `.print-page` 逐页。
- 元素锚点：最终趟 HTML 的每个元素带 `data-element-id`（[html-generator.ts:497](../../../packages/core/src/render/html-generator.ts#L497)），据此映射回模板元素。
- 文本行盒：逐字符 `Range` 取 `top`，按 `top` 分组切行，再取整行 `left/width`；基线 = 行盒 `top + ascent × fontSize`。禁止自行断行。
- 长文本优化：先按行数估算，超过阈值改用二分定位行边界。
- 图形：`backgroundColor`、`border*`、`borderRadius` → 矩形/圆角矩形；`img` → `src` + `object-fit` 裁剪区；条码/二维码内联 SVG → 既有 `svg-vector.ts`。
- 忽略 `box-shadow`、`filter`、`backdrop-filter`，记 `UNSUPPORTED_STYLE`（按元素汇总一次）。

### 5.6 绘制

- 文字：`drawText`，字号 = 浏览器 computed px × 0.75（pt）；宽度已由浏览器确定，不再二次缩放。
- 图片：`embedPng/embedJpg`；跨域失败告警并跳过。
- 页面尺寸：`pagePaperMm?.[i] ?? paperMm`；连续纸逐页取实测高度。
- A4 拼版：在命令层按网格平移，保留角标。

### 5.7 三端与设计器

| 位置 | 行为 |
|---|---|
| `export-pdf` | `collectFontIssues` 前置；阻断级问题 → `PdfFontValidationError`（携带 `issues`），不生成字节 |
| 设计器 | 复用同一函数实时提示：问题元素在画布与图层标出，属性面板给原因与修复建议；不阻止编辑与保存 |
| `services/render` / `clients/client` | 复用同一函数，默认告警日志；`strictFonts: true` 时与插件同样失败 |
| `packages/contract` | schema 补 `aliases`；不把「在线」写进 schema |

- 设计器宿主注入 `fonts` 改为**按 `family` 合并**（宿主覆盖同 family，模板独有保留，`aliases` 取并集），并**禁止保存时写回模板**（现状 [print-designer.ts:664](../../../packages/canvas/src/print-designer.ts#L664) 会写回每页，导致模板被宿主实现污染）。
- render/client 增加 `fonts` 注入入口，与设计期同口径合并。
- `preferInstalledFonts` 默认关闭；开启只影响本机已装族名对 `@font-face` 的剔除，不改变校验结果，文档写明「开启后不保证三端字形一致」。

### 5.8 接口变化

- `ExportInput` 不变；`pages[].html` 成为首选输入，`pages: []` 时走兜底渲染。
- `PdfExportOptions` 新增：`baseUrl?`、`fontBaseUrl?`、`htmlToPdf?`、`strictWeights?`、`strictGlyphs?`；保留 `fonts?`、`fontLoader?`；删除 `defaultFontUrl?`（不再有内置字体）、`ElementRasterizer`、`RASTERIZED_ELEMENT`。
- 新增错误类型 `PdfFontValidationError`；告警码：`UNSUPPORTED_STYLE`、`FONT_WEIGHT_MISSING`、`FONT_ALIAS_CONFLICT`、`FONT_GLYPH_MISSING`；错误码：`FONT_UNDECLARED`、`FONT_NO_ONLINE_URL`、`FONT_STACK_NOT_SUPPORTED`、`FONT_LOAD_FAILED`。
- demo：`renderPagesForExport` 改为把渲染好的 `html` 真正传给插件，删除重复渲染；示例模板补一条带在线 URL 的字体声明。

### 5.9 测试

- 纯逻辑（node）：行盒切分、命令生成、A4 拼版坐标、px↔mm 换算、校验器（五种码、多字体栈、相对 URL、字重）。
- DOM 探针：输入抽象为可注入的 `Document`，用 happy-dom 构造固定结构，断言命令序列。
- 浏览器端到端（标 `slow`）：真实 Chromium 导出，断言页数、尺寸、用 `pdfjs-dist` 抽取文字与预期一致；中文模板无 `?`；未声明模板抛错且清单完整；URL 404 抛错。

## 6. 影响面

- `packages/core`：`print/fonts.ts` 增 `resolveFontDeclaration` / `collectFontIssues` / 合并函数；`render/html-generator.ts` 两处字体输出改为解析后的 family。
- `packages/contract`：`schema/template.ts` 补 `aliases`。
- `packages/canvas`：`shell/elements.ts`、`table.ts`、`flow-list.ts` 解析入口；`shell/font-select.ts` 与 `core/format.ts` 按解析结果判定；`print-designer.ts` 合并语义 + 问题提示 + 不写回。
- `services/render`、`clients/client`：复用校验器，新增 `strictFonts` 与 `fonts` 注入入口。
- `marketplace/plugins/export-pdf`：`exporter.ts` 重写为「校验 + 探针 + 绘制」；`fonts.ts` 改为按声明选文件嵌入；`svg-vector.ts` 复用；`package.json` 新增 `happy-dom`（dev）；README / `plugin.json` / i18n 口径改为「必须声明在线字体，浏览器布局 + 矢量文字」。

## 7. 兼容性（需明确接受）

- 存量模板中未显式声明字体的元素**将无法导出 PDF**，包括纯 ASCII 模板——不存在「英文免检」通道。这是「统一硬拒绝」的直接代价。
- 迁移路径：给模板加一条声明并写成 `aliases: ["PingFang SC", ...]`，元素无需改动；或把元素字体改成声明里的 `family`。
- 无 `aliases` 的模板：解析只在 `family` 上命中，行为与今天一致，但同样受「必须在线」约束。
- 新形态下 PDF 的换行由浏览器决定，存量模板若此前依赖插件的 `\n` 断行，出纸会变化——这是修 bug，不是回归。

## 8. 风险

| 风险 | 应对 |
|---|---|
| 校验通过但 URL 取不到（CORS/404/内网隔离） | `FONT_LOAD_FAILED` 失败退出；文档要求字体服务器带 `Access-Control-Allow-Origin` |
| 同一 family 在四端取到不同版本的字节 | 要求 URL 版本化；`FONT_GLYPH_MISSING` 辅助定位；`sha256` 完整性校验列为后续增强 |
| 存量模板批量失败引发接入方阻力 | 迁移路径写进 README 与升级说明；设计器标出全部问题元素 |
| 缺字逐字回落导致该行坐标偏移 | `FONT_GLYPH_MISSING` 告警，`strictGlyphs` 可阻断；文档写明例外 |
| 行盒切分在超长文本上耗时 | 二分定位 + 单元素行数上限，超限降级并告警 |
| 浏览器与 pdf-lib 字距细微差异 | 实测 0.02%，容差兜底 |
| 渐变/阴影/滤镜无法 1:1 | 明确告警 + 文档声明；高保真场景切 `htmlToPdf` |
| 模板级拼版结构 | 探针按 `.print-sheet` 优先，尺寸取 `paperMm`、页数取 `pageCount` |
| 校验器漏掉文本来源（表格默认字体、流式行） | 单测逐个来源构造用例；新增文本类型必须过 `collectFontIssues` |

## 9. 验收

基线：固定 Chromium 版本（render 镜像与 client 同版本，浏览器端声明支持的主流 Chromium 大版本），同一份 CSS、同一份字体字节。跨内核不在承诺范围。

- 未声明字体的模板导出：拒绝，抛 `PdfFontValidationError`，`issues` 含元素 id、页面、字体名、原因，不产生文件。
- 声明了在线字体的中文模板：导出成功，文字可选中复制、无 `?`；页数与预览一致，尺寸误差 ≤ 0.5mm。
- 同一模板：浏览器 DOM 行盒坐标与 PDF 文字坐标误差 ≤ 0.2mm；行盒宽度误差 ≤ 0.1pt。
- 元素写 `PingFang SC`、声明 `{ family: "Brand Sans", aliases: ["PingFang SC"] }`：校验通过，实际嵌入 `Brand Sans`。
- 元素字体为 `Arial, sans-serif`：`FONT_STACK_NOT_SUPPORTED`。
- 声明存在但 URL 404：`FONT_LOAD_FAILED`，不产生文件。
- 连续纸每页高度 = `pagePaperMm` 实测值；模板级拼版按 sheet 出页；A4 拼版与角标与现状一致。
- 缺字：模板含声明字体未覆盖字符时发 `FONT_GLYPH_MISSING`，不静默出空白。
- 插件包内无任何字体文件。
- `npm run test -w @worm-print-platform/plugin-export-pdf` 全绿；触达分页逻辑时补跑 `npm run test:pagination`。

## 10. 留给实现者的决定

- 校验器遍历模板的方式（仓库目前没有统一的「文本样式来源」遍历器，需新建；注意别漏表格默认字体与流式列表行）。
- 阻断级与告警级的默认划分、`strictFonts/strictWeights/strictGlyphs` 的默认值。
- 诊断码最终命名与 i18n 文案。
- PDF 插件字重最近邻的具体选法。
- `FONT_GLYPH_MISSING` 的去重粒度（按元素 / 按字体 / 按导出）。
- 交付是否分批（校验先行、探针后行）与分批时的临时行为。
