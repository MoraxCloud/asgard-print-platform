# OFD 导出插件全面优化方案（设计文档）

- 日期：2026-12-10
- 状态：已评审并进入实施（v1.1 修订：补齐实测产物缺陷、全环境独立渲染器及硬性验收闭环）
- 范围：`marketplace/plugins/export-ofd`、评测与验收工具链 `testing/harnesses/ofd-lab`
- 关联：`@worm-print-platform/plugin-export-pdf`、`demos/templates/*`、GB/T 33190-2016
- 本轮交付：优化后的本设计文档 + `testing/harnesses/ofd-lab` 评测验收工具链 + 方案对比与决策报告 + `export-ofd` 源码实施 + 全量验收测试

## 1. 背景与问题

OFD 插件是官方核心导出插件之一，当前采用「HTML 探测 → 矢量对象 → 纯 JS 打包」的实现。虽然已有基础单测，但**此前缺乏独立判据证明产物符合 GB/T 33190-2016 且渲染视觉正确**：

- 单测仅断言局部 XML 字符串与返回值，未对完整 OFD 产物做语法与渲染验收；
- 真实业务模板仅覆盖 `template-purchase-receipt.json` 一个用例；
- 未与 PDF 导出做同源（同模板、同数据、同字体）三重比对；
- 对真实导出的 `页面 1.ofd`（5 页「商品综合信息表」）实测体检后，直接暴露出靠阅读源码未发现的严重缺陷：**所有 60 处条码/二维码 `PathObject` 的闭合指令均被误写为无参 `B`（三次贝塞尔）而非 `C`（闭合）**，以及字体整库嵌入导致单文件体积达 1.14 MB 等问题。

因此本方案坚持：**AI 与 CI 必须真实解包读取并独立渲染生成的 OFD，与 PDF 导出做结构、几何、像素三重对照，以实际产物效果作为唯一判据**。

## 2. 目标与非目标

### 2.1 目标

- **G1 建立零依赖阻塞的 OFD 产物读取与评估工具链（`testing/harnesses/ofd-lab/`）**：包含 GB/T 33190 结构解析与严格校验器（`ofd-reader`）、不依赖 Java 的 Chromium Canvas 独立 OFD 渲染器（`ofd-canvas-renderer`，可选配 Java `ofdrw-converter` 交叉验证）、PDF 文本与图像读取器（`pdfjs-dist`）以及文本/几何/像素三重 diff 与落盘报告。
- **G2 实测多候选技术路线**：在同一 16 项语料矩阵（8 个真实模板 + 8 个合成边界用例）上验证 **A（现状基线）**、**A′（GB/T 33190 完整矢量修复）**、**C（整页位图）** 及 **D（混合降级策略）**，以实际产物指标定胜负。
- **G3 产出可追溯的基线报告、对比报告与择优决策**：`report-baseline.md`、`report-compare.md`、`decision.md` 及逐页对比渲染图。
- **G4 落地最优方案并完成不打折扣的全量验收测试**：修复全部 P0/P1 缺陷、补齐单测与全语料矩阵验收，所有一票否决项 0 缺陷通过。

### 2.2 非目标

- 不追求 OFD 数字签名 / 签章合规（现有 `Signatures.xml` 仅为标准占位）。
- 不改变 `@worm-print-platform/core` 的渲染与分页契约。
- 不把服务端 Java 链路作为插件默认实现（仅作为可选外部交叉渲染对照）。

## 3. 现状盘点（已核实）

### 3.1 现有管线

`HTML`（core 同构渲染或宿主 `pages[].html`）→ 隐藏 iframe（注入 `@font-face`）→ `probeDocument` 生成 `DrawCommand`（`rect` / `textLine` / `image` / `svg`）→ `renderProbedPageToOfdObjects` → OFD XML（`OFD.xml`、`Document.xml`、`PublicRes.xml`、`DocumentRes.xml`、`Pages/Page_N/Content.xml`）→ `fflate` 打包 ZIP。

### 3.2 现有能力

- 页面：`PhysicalBox` 按毫米 1:1 写入；混纸型 `PageArea` 取全部页面最大宽高。
- 文本：`TextObject` + `TextCode`；`DeltaX` 由字符级 `Range` 左边界推导，无测量时按全角 1em / 半角 0.5em 估算。
- 路径：`PathObject`（`AbbreviatedData`），覆盖边框、线条与 SVG `rect`/`path`/`text`。
- 图片：`ImageObject` + `MultiMedia`（PNG / JPG），按资源去重。
- 字体：严格声明校验（`collectFontIssues`），在线加载并嵌入 `Doc_0/Res/`，`PublicRes.xml` 声明 `Font` / `FontFile`。
- 位图回退：`renderMode: 'bitmap'` 或 `fallbackToBitmap`。
- 宿主 HTML 复用、浏览器 `core/browser` 回退、纯 Node 回退。

### 3.3 已核实的缺口（按严重度分级）

1. **【P0 严重规范 Bug】SVG `<rect>` 路径闭合操作符误写为 `B`**：`svg-vector.ts` 在生成矩形 `AbbreviatedData` 时输出了 `M ... L ... L ... L ... B`。按 GB/T 33190-2016 表 35，`C` 为闭合子路径，`B` 为需要 6 个参数的三次贝塞尔曲线。无参 `B` 会导致标准 OFD 阅读器（数科、福昕、WPS、永中）解析条码与二维码失败或直接丢弃。
2. **【P1 码点与文本属性缺失】**：
   - `DeltaX` 按 UTF-16 `codeUnit`（`text.length`）迭代，遇到代理对（emoji、CJK 扩展 B 区汉字）会产出多余偏移导致阅读器错位；
   - `PublicRes.xml` 的 `Font` 缺少 `Charset="unicode"`；
   - `TextObject` 缺少透明度 `Alpha`（0~255）及旋转 `CTM`。
3. **【P1 旋转与水印未还原】**：模板元素 `rotation`（0/90/180/270）与 `watermark.rotate` 在 HTML 中以 CSS `transform` 呈现，探测层未提取旋转矩阵，OFD 中全部画正。
4. **【P1 路径与视觉样式不完整】**：
   - 虚线边框/线条（`dashed` / `dotted`）未输出 OFD `DashPattern`；
   - 圆角（`border-radius`）未转为带三次贝塞尔 `B` 的圆角闭合路径；
   - 元素 `opacity < 1` 未写入 OFD `Alpha`（0~255）。
5. **【P1 字体缺字检测与体积】**：
   - 缺字检测此前依赖外部传入 `fontGlyphChecker`，未对已加载的 TTF/OTF 字节做真实 `cmap` 校验；
   - 整库嵌入导致单文件体积偏大（如 1.51 MB 字体压缩后仍占 1.1 MB），需评估接入字体子集化或明确体积基线。
6. **【P0 无结构校验器与独立渲染判据】**：缺少 GB/T 33190 结构与语法校验器，也缺少同源 PDF 对比与像素级验收测试。

## 4. 评测与验收体系（本方案核心）

### 4.1 设计原则

- **以产物为准**：所有结论必须来自对真实生成 OFD 的解包解析与独立渲染，绝不以“XML 片段看起来对”为准。
- **全环境不降级**：任何环境（即便缺少 Java/Maven）都必须完整执行 **结构校验（A1~A9）+ 文本/几何/像素三重比对（B1~B6）+ 逐页渲染图落盘**。
- **多独立判据**：
  1. 自研 `ofd-reader.ts`（GB/T 33190-2016 严格语法与结构真值）；
  2. `ofd-canvas-renderer.ts`（独立于 `export-ofd`，严格按 GB/T 33190 规范解析 OFD ZIP 中的 XML + 内嵌 TTF + 路径指令，在 Chromium Canvas 144 DPI 渲染为 PNG）；
  3. 可选增强 `render-ofd/`（Java + `ofdrw-converter:2.5.4`，本机具备 JDK+Maven 时自动执行交叉校验）；
  4. WPS 人工抽检（终裁参考）。
- **一条命令可复现**：`npm run ofd:lab` 全量跑通并产出报告与可视化图。

### 4.2 工具链（`testing/harnesses/ofd-lab/`）

| 组件 | 职责 | 技术选型 |
| --- | --- | --- |
| `corpus.ts` | 语料清单：8 个真实模板 + 8 个合成边界用例 + 负面用例 | 引用 `demos/templates/*` 与 `demos/assets/fonts/*` |
| `generate.mjs` | 真实 Chromium 下逐语料生成同源 OFD 与 PDF 产物 | Playwright + `@worm-print-platform/plugin-export-ofd` / `export-pdf` |
| `ofd-reader.ts` | **AI 真实读取 OFD**：解包并严格校验全部 XML、字体 `cmap` 与 `AbbreviatedData` 操作符语法 | `fflate` + `fontkit` + 轻量 XML 解析 |
| `ofd-canvas-renderer.ts` | **全环境独立 OFD 渲染器**：按 GB/T 33190 渲染 `TextObject`/`PathObject`/`ImageObject` 为 144 DPI PNG | Playwright Chromium Canvas |
| `render-ofd/` | 可选 Java 交叉渲染器（检测到 JDK+Maven 自动启用） | `org.ofdrw:ofdrw-converter:2.5.4` |
| `pdf-reader.ts` | 读取同源 PDF 文本层并渲染 144 DPI 逐页 PNG | `pdfjs-dist` + Playwright Canvas |
| `diff-text.ts` | 归一化文本序列字符级 diff（缺失/多出/顺序） | 自研 |
| `diff-geometry.ts` | 匹配文本行几何中心距（中位数 / P95）与宽高差 | 自研 |
| `diff-pixel.ts` | 同 DPI（144）像素差异占比、最大差异区域与并排/高亮差异图输出 | `pngjs` |
| `report.ts` | 汇总 JSON / Markdown 报告与可视化图落盘 | 自研 |

### 4.3 异常检测清单

#### A. OFD 内部结构异常（`ofd-reader.ts` 直接判定，零误放）

| # | 检查项 | 判据 |
| --- | --- | --- |
| A1 | 页数与页面尺寸 | 与预期页数一致；`PhysicalBox` 误差 ≤ 0.1mm |
| A2 | 字符叠绘 | 同一 `TextObject` 内 `DeltaX` 个数必须严格等于 `码点数 - 1`；相邻字符框重叠 > 30% 或零/负步进报警 |
| A3 | 文本越界 | `TextCode` 起点 + 估算/实测宽度显著超出页面 `PhysicalBox`（容差 1mm） |
| A4 | 缺字 | 文本含嵌入字体真实 `cmap` 之外的字符（`fontkit` 解析 `Doc_0/Res/*.ttf`） |
| A5 | 字体引用 | `Font` ID 悬空；`FontFile` 缺失或非合法 TTF/OTF；`MaxUnitID` 与容器最大 ID 不一致 |
| A6 | 路径语法 | `AbbreviatedData` 严格按 GB/T 33190 表 35 校验（`M/L` 2 参、`Q` 4 参、`B` 6 参、`A` 7 参、`C` 0 参，拦截无参 `B` 等非法指令）；无 NaN；无 `Stroke=false && Fill=false` |
| A7 | 图片 | `ResourceID` 悬空；`MediaFile` 不存在或非有效 PNG/JPEG |
| A8 | 颜色与透明度 | RGB 分量在 0~255；`Alpha` 在 0~255；无非法颜色格式 |
| A9 | ZIP 与 XML 结构 | 必需条目（`OFD.xml`、`Document.xml`、`PublicRes.xml`、`DocumentRes.xml`、`Pages/Page_N/Content.xml`）齐全、无重复条目、全部 XML 良构 |

#### B. OFD 与 PDF 对照异常（同模板、同数据、同字体）

| # | 检查项 | 判据 |
| --- | --- | --- |
| B1 | 文本内容 | 归一化后字符级 diff：缺失字符数、多出字符数 |
| B2 | 文本几何 | 匹配文本行中心距中位数与 P95 |
| B3 | 像素差异 | 144 DPI 渲染后像素差异占比（RGB 容差 16，消除抗锯齿噪点）并输出红框差异图 |
| B4 | 页面一致 | 页数、逐页宽高误差 ≤ 0.1mm |
| B5 | 字体集合 | 声明字体族一致 |
| B6 | 对象统计 | 文本 / 路径（含描边 vs 填充）/ 图片对象数量与文件体积比 |

### 4.4 语料库（全量 16 项 + 负面用例）

- **8 个真实模板（`demos/templates/` 全部覆盖）**：
  1. `template-comprehensive-showcase.json`（综合示例）
  2. `template-dot-matrix-triplicate.json`（针式三联单）
  3. `template-multipage-mixed-orientation.json`（多页混排）
  4. `template-pagination-edge.json`（分页边界）
  5. `template-payment-request.json`（付款申请单）
  6. `template-purchase-receipt.json`（采购收货单）
  7. `template-sampling-form.json`（采样登记表）
  8. `template-unified-font-pagination.json`（统一字体分页）
- **8 个合成边界用例**：
  1. 中英混排长文本与自动换行（含代理对/符号）
  2. 表格多行跨页与表头重复（含虚线/实线边框）
  3. 条码与二维码（验证 SVG `<rect>` 闭合符 `C` 与 `<text>` 落位）
  4. 复杂 SVG `<path>` 图标（含圆弧 `A`、三次贝塞尔 `B`、闭合 `C`）
  5. PNG / JPEG 图片与透明度 `opacity`
  6. 旋转元素 90° / 180° / 270° 与水印旋转
  7. 圆角卡片与虚线分隔线
  8. 多页混纸型（宿主分页不同尺寸 `PhysicalBox`）
- **3 个负面用例**：缺字（`MISSING_GLYPH` / `strictGlyphs`）、未声明字体（`FONT_UNDECLARED`）、在线字体加载失败（`FONT_LOAD_FAILED`）。
- **字体策略**：全部使用仓库内 `demos/assets/fonts/` 3 款开源 TTF（`ZCOOLKuaiLe-Regular.ttf`、`ZCOOLQingKeHuangYou-Regular.ttf`、`MaShanZheng-Regular.ttf`），离线 100% 可复现。

### 4.5 评分卡与验收门槛

| 维度 | 指标 | 权重 | 门槛 |
| --- | --- | --- | --- |
| 结构与语法合规 | A1~A9 零严重错误（含 A6 路径语法 0 错） | 一票否决 | 0 错误 |
| 可渲染性 | 独立 OFD 渲染器全量渲染成功（有 Java 时 ofdrw 同过） | 一票否决 | 100% 成功 |
| 页面正确性 | 页数一致、尺寸误差 | 一票否决 | ≤ 0.1mm |
| 文本完整性 | 矢量方案缺失字符数 | 一票否决 | 0 |
| 叠绘 | 非法 `DeltaX` / 字符叠绘数 | 一票否决 | 0 |
| 几何保真 | 匹配行中心距 | 30 | 中位数 ≤ 0.5mm，P95 ≤ 1.5mm |
| 像素保真 | 144 DPI 像素差异占比 | 30 | 优秀 < 1%，合格 < 5%（含字体光栅化差异） |
| 文本可搜索 | 可提取文本比例 | 15 | ≥ 95% |
| 文件体积 | 相对 PDF 倍数 | 10 | 合理范围（记录基线与优化对比） |
| 导出耗时 | 单模板导出耗时 | 15 | ≤ 5s |

## 5. 候选技术方案对比

| 方案 | 做法 | 优点 | 缺点 | 浏览器可行 |
| --- | --- | --- | --- | --- |
| **A. 现状基线** | 现行 `export-ofd` | 可对比回归 | 存在 `B` 闭合符 Bug、无旋转/虚线/圆角/透明度、UTF-16 代理对风险 | 是 |
| **A′. 完整矢量修复** | 修复 `B→C`；码点化 `DeltaX`；旋转 `CTM`；虚线 `DashPattern` / 圆角 `B` / `Alpha`；`Charset="unicode"`；`fontkit` 真 `cmap` 缺字检测（Node/有 parser 时）；补齐 `dom-probe` 表格边框与旋转提取 | 文本 100% 可搜索复制、矢量缩放清晰、GB/T 33190 严格合规、改动可控 | 渐变/滤镜等复杂 CSS 需告警或降级 | 是 |
| **C. 整页位图** | 启用 `renderMode: 'bitmap'`，每页转为高 DPI PNG 写入 `ImageObject` | 复杂 CSS 视觉 1:1 兜底 | 不可搜索/复制、放大模糊、文件大 | 是 |
| **D. 混合策略** | 默认走 A′ 完整矢量；对 `fallbackToBitmap` / `renderMode: 'bitmap'` 提供整页位图兜底，并提供 `UNSUPPORTED_STYLE` 告警指引 | 兼顾常规单据 100% 矢量可搜索与极端复杂 CSS 兜底 | 需保持两种路径的页面尺寸契约完全一致 | 是 |

## 6. 实施阶段与本轮执行计划

| 阶段 | 内容 | 交付物 |
| --- | --- | --- |
| **P0** | 搭建 `testing/harnesses/ofd-lab/` 完整工具链（语料、Chromium 生成器、GB/T 33190 严格 reader、独立 Canvas 渲染器、可选 Java ofdrw 渲染器、PDF 读取器、三重 diff、报告器）并配置根 `package.json` 脚本 `ofd:lab` | `testing/harnesses/ofd-lab/` 可一条命令跑通 |
| **P1** | 运行现状基线 A（优化前），量化记录现存全部缺陷（含 `B` 闭合符、旋转缺失、虚线/圆角/透明度缺失等） | `testing/harnesses/ofd-lab/reports/report-baseline.md` & `.json` |
| **P2** | 实施 **方案 A′ + D**：修复 `svg-vector.ts`（`B→C`）、`dom-probe.ts`（码点 `DeltaX`、CSS `transform` 旋转、圆角 `borderRadius`、虚线 `borderStyle`、透明度 `opacity`）、`ofd-xml.ts`（`CTM`、`DashPattern`、`Alpha`、`Charset="unicode"`、圆角贝塞尔路径、码点估算）、`exporter.ts`（完整透传与内置 TTF `cmap` 轻解析缺字校验） | `marketplace/plugins/export-ofd` 源码与构建产物 |
| **P3** | 复跑全量 16 项语料 + 负面用例对比矩阵（A′ 矢量 vs C 位图 vs PDF），生成对比报告与决策结论；同时补齐 `export-ofd` 单元测试 | `report-compare.md`、`decision.md`、逐页渲染图、单测全绿 |

## 7. 风险与应对

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 缺少 Java/Maven 环境导致无法跑 ofdrw | 缺少像素级验证 | 内置 `ofd-canvas-renderer.ts` 严格按 GB/T 33190 在 Chromium Canvas 独立渲染，零 Java 依赖；有 JDK+Maven 时自动叠加 `ofdrw-converter` 交叉验证 |
| `Range` 测量在代理对 / 组合字符下错位 | `DeltaX` 数量不等于码点数 - 1 | 统一按 `Array.from(text)` 码点切分并加单测与 A2 自动守卫 |
| 旋转元素在 OFD 坐标系中的 `Boundary` 与 `CTM` 偏差 | 旋转后位置偏移 | 明确 `Boundary` 为包围盒、对象局部坐标围绕中心或基点施加标准 2D 仿射 `CTM`，并用旋转用例像素比对验证 |
| 浏览器侧不能直接引入 Node 专属 `fontkit` | 浏览器打包失败 | 在 `export-ofd` 内置轻量零依赖 TTF `cmap`（Format 4 / Format 12）解析器，浏览器与 Node 均零额外依赖、毫秒级运行 |

## 8. 交付与验收标准（硬性门槛，不打折扣）

1. **文档**：本设计文档位于 `docs/superpowers/history/2026-12-10-ofd-export-optimization/2026-12-10-ofd-export-optimization-design.md`。
2. **工具链**：`npm run ofd:lab`（及 `--reader-only`）可一键复现运行，覆盖全部 8 个真实模板 + 8 个合成边界用例 + 3 个负面用例。
3. **产物合规**：A′ 方案在全部 16 个正向语料上 **A1~A9 异常数为 0**（包括 A6 `AbbreviatedData` 语法 0 错误、A2 `DeltaX` 0 错误、A4 `cmap` 缺字 0 漏检、A5 `MaxUnitID` 0 偏差）。
4. **同源对照**：与 PDF 导出逐页比对页数 100% 一致、尺寸误差 ≤ 0.1mm、文本缺失字符为 0，输出逐页 OFD/PDF/Diff PNG 与完整量化报告（`report-baseline.md`、`report-compare.md`、`decision.md`）。
5. **插件构建与单元测试**：`@worm-print-platform/plugin-export-ofd` 构建成功（ESM + DTS + i18n），全量单元测试 100% 通过。
