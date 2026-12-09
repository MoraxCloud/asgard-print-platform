# 导出插件条码/二维码矢量化方案对比：SVG 子集解析 vs 几何 API

> 日期：2026-12-09
> 触发来源：修复 `unified-font-pagination` 导出 PDF 条码左移 2.5mm 后，暴露出「插件靠解析 core 产出的 SVG 字符串落纸」这一耦合
> 相关代码：`marketplace/plugins/export-pdf/src/svg-vector.ts`、`packages/core/src/browser/browser-code-renderer.ts`
> 结论摘要：短期做 A（补齐 SVG 子集 + core 侧子集契约测试）；B（几何 API）仅在 core 更换码制库、新增图元类型或需要 `transform` 全量支持时启动

## 一、背景

`unified-font-pagination` 示例的条码区域在导出 PDF 中比浏览器打印 PDF 左移 2.5mm，根因是 jsbarcode 把左右静区写在 `<g transform="translate(10, 0)">` 上，而插件 `parseSvgVector` 只按正则抓 `<rect>` / `<path>`，不解析 `<g>` 的 translate。修复后两端条区边界一致（见附录实测）。

这次修复同时暴露一个结构性问题：浏览器链路与导出链路共用同一套码制生成器，但**导出链路对生成器的产物做了一次独立解释**。core 侧任何 SVG 结构变化（新增图元、属性、嵌套 transform）都不会让插件构建失败，只会让 PDF 静默漏画或错位。

## 二、现状事实（可核验）

### 2.1 生成侧已经同源

| 事实 | 证据 |
| --- | --- |
| 条码用 jsbarcode，二维码用 qrcode，单一实现 | `packages/core/src/browser/browser-code-renderer.ts:42`（`renderBarcodeSvg`）、`:92`（`renderQrSvg`） |
| 对外唯一入口 `renderCodeSvg(value, cellType, opts)` | `packages/core/src/browser/browser-code-renderer.ts:114` |
| 浏览器条码渲染器 | `packages/core/src/browser/browser-code-renderer.ts:124`（`browserCodeRenderer`） |
| `/browser` 子路径只导出 `browserCodeRenderer`，未导出 `renderCodeSvg` | `packages/core/src/browser/index.ts:9` |
| 导出插件复用同一渲染器与同一套 HTML 分页 | `marketplace/plugins/export-pdf/src/exporter.ts:506`（动态 import core/browser）、`:507`（`renderHtmlPages(..., options.codeRenderer ?? browserCodeRenderer, ...)`） |

结论：**码制编码不是两套实现**，插件不需要“换成同一个工具”。

### 2.2 差异只在“图元 → PDF”

| 事实 | 证据 |
| --- | --- |
| 条形码以内联 `<svg>` 输出，二维码走 `data:image/svg+xml` 的 `<img>` | `packages/core/src/render/html-generator.ts:743`（`codeImgHtml`）、`:772`（条形码内联分支）、`:801`（`inlineCodeSvgHtml`） |
| 插件把 `data:image/svg+xml` 解码成 `svgHtml` 统一处理 | `marketplace/plugins/export-pdf/src/draw-pdf.ts:82` |
| 插件解析器只认 `<rect>` / `<path>`，现支持 `<g>` 的 translate | `marketplace/plugins/export-pdf/src/svg-vector.ts:84`（`parseSvgVector`）、`:104`（单遍扫描正则）、`:148`（`drawSvgVectorOnPdfPage`） |

实测两份产物的图元构成（`221005-0007-0012`，`barWidth: 2`）：

| 类型 | 条码 | 二维码 |
| --- | --- | --- |
| `<rect>` | 50 | 240 |
| `<g>` | 1（`translate(10, 0)`、`fill="#000000"`） | 0 |
| `<text>` | 1（`font-family="monospace"`、`font-size="10"`、`text-anchor="middle"`、`x=89`、`y=42`） | 0 |

条码 SVG 头：`viewBox="0 0 198 44"`、`width="49.5mm"`、`height="11mm"`，即 0.25mm/单位，`scaleX = scaleY`。

### 2.3 已知缺口

1. `<text>` 未绘制：`displayValue`（core 传 `showText`）为真时 jsbarcode 输出条码下方数字（`node_modules/jsbarcode/bin/renderers/svg.js:104`），插件当前丢弃。`demos/apps/vue3/src/templates.js:292` 存在 `showBarcodeText: true` 的单元格条码，导出 PDF 会缺数字；`unified-font-pagination` 的条码是 `showBarcodeText: false`，所以本轮对比未暴露。
2. `<g>` 的 `fill` 未继承：插件对无 `fill` 的图元按黑色处理，当前 jsbarcode 的 `<g fill="#000000">` 恰好正确，但反色码等场景会错。
3. 元素自身 `transform`、`scale/rotate/matrix` 未支持：本轮刻意不处理，避免改变 echarts 图表等既有导出结果（图表 SVG 实测无 `<g>`，transform 在元素自身）。

### 2.4 尺寸来源

插件落纸尺寸来自 DOM 实测（`draw-pdf.ts` 由 `dom-probe` 得到元素 rect 与 `svg` 的 `width/height`），不重算布局。条形码的整数打印点吸附与静区/条高结算在 core 侧：`packages/core/src/render/barcode-dot.ts:42`（`BARCODE_BAR_HEIGHT_MODULES = 30`）、`:44`（文本字号模块数 10）、`:46`（底部留白 2）、`:54`（`BARCODE_MODULE_WIDTH_MM = 0.25`）、`:319`（`layoutBarcodeSize`）。

## 三、方案 A：补齐 SVG 子集解析 + core 契约测试

### 3.1 改动

| 文件 | 改动 |
| --- | --- |
| `marketplace/plugins/export-pdf/src/svg-vector.ts` | 解析 `<text>`（`x`/`y`/`font-size`/`text-anchor`/`font-family`/文本内容/XML 实体）；`<g>` 栈同时继承 `translate` 与 `fill` |
| `marketplace/plugins/export-pdf/src/draw-pdf.ts` | 文本绘制：基线 `boxTop − (y + ty) × scaleY`，字号 `fontSize × scaleY`；`text-anchor` 为 `middle`/`end` 时按 `widthOfTextAtSize` 回退 |
| `marketplace/plugins/export-pdf/src/__tests__/export-pdf.spec.ts` | 解析用例 + PDF 内容流断言 |
| `packages/core/src/browser/__tests__/browser-code-renderer.spec.ts` | 产物子集契约：tag ⊆ `{svg, rect, path, g, text}`，`g` 属性 ⊆ `{transform, fill}`，`transform` 只有 `translate` |

### 3.2 效果

- 消除 `<text>` 与 `fill` 继承两个缺口。
- core 改产物结构时**测试先红**，把“静默漏画”变成“提交前失败”。

### 3.3 固有局限

- 字体无法与浏览器一致：SVG 只声明 `monospace`，PDF 只能用 pdf-lib 内置 `Courier`（等宽近似）或模板已声明字体（`monospace` 未声明，映射是猜的）。字形差异不可避免。
- 非均匀缩放的 SVG 上字号只能取单一比例；条码/二维码由 core 保证等比，实际不触发。
- 解析器仍需跟随 core 产物演进（被契约测试约束）。

## 四、方案 B：core 产出几何，插件消费

### 4.1 生成侧

新增 `renderCodePrimitives(value, cellType, opts)`，返回 `{ viewBox, widthMm, heightMm, rects, text? }`；`browserCodeRenderer` 改为由它序列化 SVG。核心改动小（把 `renderBarcodeSvg` / `renderQrSvg` 里拼字符串的部分先产结构）。

### 4.2 真正的成本：几何如何跨 HTML 边界

插件需要「实测盒尺寸」与「码值 + 版式参数」两样输入才能画出与预览一致的码面。当前 SVG 字符串同时携带两者。B 必须另建通道：

| 路径 | 做法 | 判断 |
| --- | --- | --- |
| B1 | 插件从 DOM 中的 SVG 反推码值与参数 | 不可行：`barWidth`、`printerDpi`、`qrQuietZone`、`targetWidthMm` 不可逆 |
| B2 | core 渲染 HTML 时把几何挂到包裹元素（如 `data-wp-code="<base64(json)>"`），插件直接读 | 可行，尺寸天然等于实测值；代价是 HTML 体积与通用产物污染 |
| B3 | 插件用 `createCollectingCodeRenderer`（`packages/core/src/print/codes.ts`）收集 `CodeSpec`，渲染后按 `(cellType, value, 顺序)` 对齐 DOM，再用实测盒尺寸调几何 API | 脆弱：同值多条码、合并单元格、跨页重复时对齐不可靠；且需重算布局，漂移风险转移而非消除 |

B2 体积估算（JSON 逐条，未压缩）：条码每 rect 约 38 字节 × 50 ≈ 1.9KB；二维码每 rect 约 24 字节 × 240 ≈ 5.8KB。当前 `unified-font-pagination` 单页 HTML 实测 1,031,169 字节，20 个二维码的页面约为 +116KB。

### 4.3 B 的额外成本

- core 是发布包（插件 `peerDeps: ^1.6.8`），新增公共 API 属 minor 发版，需要与插件版本协调。
- `renderCodeSvg` 与几何 API 必须长期双轨一致，否则两条链路再次分叉。
- 测试需覆盖几何传输、属性转义、体积回归、两遍渲染一致性。
- text 的字体问题不会因 B 消失：几何只给文本内容与度量，不给字形。

## 五、对比

| 维度 | A | B（B2） |
| --- | --- | --- |
| 改动文件数 | 3 个源码 + 1 个 core 测试 | 5～7 个（core 渲染器、`/browser` 导出、HTML 序列化、插件 exporter、绘制、测试） |
| 新增公共 API / 发版 | 无 | 有，core minor + 插件 peer 版本 |
| text 缺口 | 需自行解析与绘制，字体需决策 | 同样需字体决策，不省 |
| 与 DOM 实测尺寸一致性 | 天然一致（SVG 即实测结果） | 靠 B2 通道保证；B3 有漂移风险 |
| core 换码制库 / 新增图元 | 插件滞后，靠 core 契约测试提前失败 | 天然跟随，无需改插件 |
| 性能 | 每码正则扫描约 2.6KB | 省一次解析，但增序列化与 HTML 体积 |
| 对其它产物影响 | 无 | HTML 变大并携带 PDF 专用数据 |
| 可逆性 | 完全可逆 | 公共 API 需长期承诺 |
| 长期维护成本 | 低（子集小且被契约测试锁死） | 高（双轨一致性 + 通道契约） |

## 六、建议

1. 现在做 A：补 `<text>`、`<g>` 的 `fill` 继承，并在 core 侧加子集契约测试。
2. B 的启动条件（任一满足）：core 更换条码/二维码库；core 产物新增 `<use>`/`<image>`/元素自身 `transform` 等插件难以稳定支持的图元；出现需要在 Worker/无 DOM 环境独立生成码面的需求。
3. 若启动 B，只建议 B2（B1 不可行、B3 不可靠），并先实测 HTML 体积影响再定。

## 七、待核实 / 未验证项

- B2 的 HTML 体积增量是按 JSON 逐条估算，未做端到端实测。
- `<text>` 在 PDF 中的字形一致性未做像素对比（A 落地后需补）。
- `showBarcodeText: true` 的模板在 PDF 中缺数字这一缺口，目前是静态推断（jsbarcode 产物含 `<text>` + 插件不解析 text），未做端到端截图对比。
- echarts 图表 SVG 的元素自身 transform 当前被忽略，是否有导出错位未系统排查，属存量问题。

## 附录：本轮实测数据

| 指标 | 修复前 | 修复后 |
| --- | --- | --- |
| 插件 PDF 条区起点 | 215.55mm | 218.10mm |
| 浏览器打印条区起点 | 218.19mm | 218.10mm |
| 条区左右边界（像素复核） | 插件与打印不一致 | 均为 218.10 / 248.80mm |
| 首个条码 dx | 2.64mm | 0.00mm |
| 5 页 20 条码 max \|dx\|（修复后） | — | 0.00mm |
| 5 页 20 条码 max \|dy\|（修复后） | — | 0.18mm（页面高度 209.89 vs 210mm 的光栅量化噪声） |
