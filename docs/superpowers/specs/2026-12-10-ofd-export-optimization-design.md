# OFD 导出插件全面优化方案（设计文档）

- 日期：2026-12-10
- 状态：待评审
- 范围：`marketplace/plugins/export-ofd`（判据与工具链涉及 `tools/ofd-lab` 拟建目录）
- 关联：`@worm-print-platform/plugin-export-pdf`、`demos/templates/*`、GB/T 33190-2016
- 本轮交付：仅本文档，不修改插件源码

## 1. 背景与问题

OFD 插件是官方三款导出插件之一，当前采用「HTML 探测 → 矢量对象 → 纯 JS 打包」的实现。它能出文件、有 20 个单测，但**没有任何独立判据证明产物“看起来是对的”**：

- 单测断言的是 XML 片段、告警码和函数返回值，不是渲染结果；
- 真实业务模板只有 `template-purchase-receipt.json` 一个用例；
- 没有和 PDF 导出做同源对照，也没有用独立 OFD 阅读器打开过；
- 上一次修正的 `DeltaX` 叠字问题说明：**只有真正读取 OFD 产物才能发现这类缺陷**，靠看生成代码发现不了。

用户要求：AI 能真实读取生成的 OFD，与 PDF 导出比对，检查明显异常；允许推翻现有技术方案；同时测试验证多种方案，**以生成的 OFD 文件效果为准**。

## 2. 目标与非目标

### 2.1 目标

- G1 建立可被 AI 与 CI 重复执行的 OFD 产物读取与评估工具链：结构化解析 + 独立渲染 + 与 PDF 三重比对。
- G2 用同一评测矩阵验证至少三种技术路线（矢量文本、文本转路径、整页位图，及混合策略），以 OFD 实际渲染效果为最终判据。
- G3 产出基线报告、方案对比报告与择优结论；若数据支持，明确推翻现有方案。
- G4 给出可执行的分阶段实施计划与验收门槛。

### 2.2 非目标

- 不追求 OFD 数字签名 / 签章合规（现有 `Signatures.xml` 仅为占位）。
- 不改变 `@worm-print-platform/core` 的渲染与分页契约。
- 不把服务端 Java 链路作为插件默认实现（仅作为对照基线）。
- 本轮不写生产代码、不改插件源码。

## 3. 现状盘点（已核实）

### 3.1 现有管线

`HTML`（core 同构渲染或宿主 `pages[].html`）→ 隐藏 iframe（注入 `@font-face`）→ `probeDocument` 生成 `DrawCommand`（`rect` / `textLine` / `image` / `svg`）→ `renderProbedPageToOfdObjects` → OFD XML（`OFD.xml`、`Document.xml`、`PublicRes.xml`、`DocumentRes.xml`、`Pages/Page_N/Content.xml`）→ `fflate` 打包 ZIP。

### 3.2 现有能力

- 页面：`PhysicalBox` 按毫米 1:1 写入；混纸型 `PageArea` 取全部页面最大宽高。
- 文本：`TextObject` + `TextCode`；`DeltaX` 由字符级 `Range` 左边界推导，无测量时按全角 1em / 半角 0.5em 估算。
- 路径：`PathObject`（`AbbreviatedData`），覆盖边框与线条；SVG 的 `rect` / `path` / `text` 可转矢量对象。
- 图片：`ImageObject` + `MultiMedia`（PNG / JPG）。
- 字体：整包嵌入 `Doc_0/Res/`，`PublicRes.xml` 声明 `Font` / `FontFile`；缺字可告警或严格阻断。
- 位图回退：`renderMode: 'bitmap'` 或 `fallbackToBitmap`，由宿主提供逐页位图。
- 宿主 HTML 复用、core 同构回退、纯 Node 回退。

### 3.3 已核实的缺口

1. **文本属性不全**：`FontFile` 无 `FormatType`，`Font` 无 `Charset`；`TextObject` 无 `CTM` / `DrawParam`；无文字装饰；`DeltaX` 按 UTF-16 下标处理，代理对与组合字符会错位。
2. **旋转未还原**：模板元素 `rotation`（0/90/180/270）与 `watermark.rotate` 在 HTML 中是 `transform`，探测层未读取 transform，OFD 中会画成正的。
3. **路径属性有限**：无虚线、线帽/线接、圆角、裁剪路径；渐变 / 阴影 / 滤镜只发 `UNSUPPORTED_STYLE` 告警。
4. **字体**：整包嵌入（文件偏大）；TTC / OTF 未验证；字形覆盖依赖外部 `fontGlyphChecker`。
5. **图片 / SVG**：无透明度组；SVG 内文本只能按估算步进落位。
6. **无结构校验器**：XML 是否符合 GB/T 33190 完全依赖阅读器的宽容度。
7. **无独立渲染判据**：没有 parity / 视觉测试，无法回答“到底像不像”。

### 3.4 与 PDF 插件对比

PDF 插件使用 `pdf-lib` + `fontkit` 做字体子集嵌入，输出真实文本对象，并有与同构分页一致的 parity 慢测；OFD 插件缺少对应的对照测试与视觉判据。

## 4. 评测体系（本方案核心）

### 4.1 设计原则

- **以产物为准**：任何结论必须来自对生成 OFD 的解析与渲染，不能以“生成的 XML 看起来对”为依据。
- **多独立判据**：自研 reader（结构真值）+ ofdrw（独立开源实现渲染）+ WPS（人工终裁，本机已装）。
- **可复现**：固定语料、固定字体、固定参数，报告落盘可回溯。
- **一条命令**：`npm run ofd:lab` 产出报告，Java 渲染步骤可标记 `slow`，CI 可跳过。

### 4.2 工具链（拟建 `tools/ofd-lab/`）

| 组件 | 职责 | 技术选型 |
| --- | --- | --- |
| `corpus.ts` | 语料库清单：模板、打印数据、字体、边界用例 | 引用 `demos/templates/*` 与仓库内 TTF |
| `generate.mjs` | 逐语料生成 OFD 与 PDF 产物 | Playwright 真实 Chromium + `exportToOfd` / `exportToPdf` |
| `ofd-reader.ts` | **AI 真实读取 OFD**：解包并解析全部 XML 为结构化模型 | `fflate` + 轻量 XML 解析 |
| `render-ofd/` | 独立渲染 OFD 为逐页图片 | Java + ofdrw-converter 2.5.4（Maven，本机 Maven 3.9 / JDK 25 已具备） |
| `pdf-reader.ts` | 读取 PDF 文本层并渲染逐页图片 | `pdfjs-dist`（仓库已有） |
| `diff-text.ts` | 文本序列比对（归一化后字符级 diff） | 自研 |
| `diff-geometry.ts` | 文本行 / 对象几何比对（中心距、宽高差、IoU） | 自研 |
| `diff-pixel.ts` | 同 DPI 像素比对（容差、差异占比、最大差异区） | `pngjs`（仓库已有） |
| `report.ts` | 汇总 JSON 与 Markdown 报告、渲染图落盘 | 自研 |

OFD Reader 解析内容：文档元信息、`PublicRes` 字体表（ID → 名称 / 字体文件）、`DocumentRes` 媒体表、逐页 `PhysicalBox`、每个对象的类型、`Boundary`、`TextCode`（X/Y/DeltaX/文本）、路径数据、颜色、`Stroke/Fill/LineWidth`、图片 `ResourceID/CTM`。

### 4.3 异常检测清单

#### A. OFD 内部结构异常（不需 PDF 对照，reader 即可判定）

| # | 检查项 | 判据 |
| --- | --- | --- |
| A1 | 页数与页面尺寸 | 与模板/分页结果一致；`PhysicalBox` 误差 ≤ 0.1mm |
| A2 | 字符叠绘 | 同一 `TextObject` 内按 `DeltaX` 推算的相邻字符框重叠 > 30%；或不同对象边界重叠且文本相同 |
| A3 | 文本越界 | `TextCode` 起点 + 估算宽度超出 `Boundary` 或页面 |
| A4 | 缺字 | 文本含嵌入字体 `cmap` 之外的字符（`fontkit` 读取） |
| A5 | 字体引用 | Font ID 悬空；`FontFile` 缺失或不可解析；同族多 ID |
| A6 | 路径 | `AbbreviatedData` 解析失败；坐标 NaN；`Stroke` 与 `Fill` 均为 false |
| A7 | 图片 | `ResourceID` 悬空；`MediaFile` 不存在 |
| A8 | 颜色 | 分量越界；缺省 `FillColor` 导致黑块 |
| A9 | ZIP 结构 | 必需条目齐全、无重复条目、全部 XML 可解析 |

#### B. OFD 与 PDF 对照异常（同一模板、同一数据、同一字体）

| # | 检查项 | 判据 |
| --- | --- | --- |
| B1 | 文本内容 | 归一化后字符级 diff：缺失 / 多出 / 替换 / 顺序错 |
| B2 | 文本几何 | 匹配行中心距中位数与 95 分位；宽高相对差 |
| B3 | 像素差异 | 同 DPI（建议 144）渲染后差异占比与最大差异区 |
| B4 | 页面 | 页数、每页尺寸逐页比对 |
| B5 | 字体集合 | 两边声明的字体族集合差异 |
| B6 | 对象统计 | 文本 / 路径 / 图片对象数量对比（解释差异来源） |

### 4.4 语料库

- **真实模板**：`demos/templates/` 全部 8 个（综合示例、点阵三联、多页混排、分页边界、付款申请、采购收货、采样登记、统一字体分页）。
- **合成边界用例**：
  - 中英混排长文本与自动换行；
  - 表格多行跨页（含表头重复）；
  - 条码 / 二维码；
  - SVG 图标；
  - PNG / JPEG 图片；
  - 旋转元素 90/180/270；
  - 多页混纸型；
  - 负面用例：缺字、未声明字体、空模板。
- **字体**：只用仓库内 TTF（`demos/assets/fonts/` 3 个），在线字体走 `fontLoader` mock，保证离线可复现。

### 4.5 评分卡与门槛

| 维度 | 指标 | 权重 | 门槛 |
| --- | --- | --- | --- |
| 可打开性 | ofdrw 渲染成功 + WPS 抽检可开 | 一票否决 | 必须 |
| 页面正确性 | 页数、尺寸误差 | 一票否决 | ≤ 0.1mm |
| 文本完整性 | 缺失字符数 | 一票否决 | 0 |
| 叠绘 | 重叠字符对比例 | 一票否决 | 0 |
| 几何保真 | 匹配行中心距 | 30 | 中位数 ≤ 0.3mm，95 分位 ≤ 1mm |
| 像素保真 | 差异占比 | 30 | 优秀 < 0.5%，合格 < 2% |
| 文本可搜索 | 可提取文本比例 | 15 | ≥ 95% |
| 文件体积 | 相对 PDF 倍数 | 10 | ≤ 3× |
| 导出耗时 | 单模板秒数 | 15 | ≤ 5s |

决策规则：先过一票否决项，再比较加权得分；若现有方案 A 未达标而 B/D 达标，则按数据推翻 A。

## 5. 候选技术方案

| 方案 | 做法 | 优点 | 缺点 | 浏览器可行 | 风险 |
| --- | --- | --- | --- | --- | --- |
| **A. 矢量文本修复**（保留现有架构） | 修复 OFD 属性、`DeltaX` 码点化、旋转 `CTM`、路径参数、字体子集化 | 文本可搜索、体积小、改动渐进 | 保真度受阅读器字体渲染影响 | 是 | 中 |
| **B. 文本转路径** | 用字体轮廓把文本转 `PathObject`（`opentype.js` 等浏览器可用解析器） | 视觉 1:1、无字体依赖、无阅读器差异 | 不可搜索 / 复制、体积大、实现重 | 是 | 中 |
| **C. 整页位图** | 每页渲染为 PNG 放入 `ImageObject`（已有 `renderMode: 'bitmap'`） | 视觉最稳、实现最简 | 不可搜索、体积大、打印分辨率依赖渲染 DPI | 是 | 低 |
| **D. 混合策略** | 文本走 A；SVG / 条码 / 图标走路径；A 无法保真的元素降级 B 或 C；提供「可搜索优先 / 保真优先」开关 | 兼顾保真与可搜索 | 决策逻辑复杂、需逐元素判定 | 是 | 中 |
| **E. 对照架构**（不默认采用） | 浏览器先生成 PDF，再用 ofdrw-converter 在服务端转 OFD | 复用成熟 PDF 管线，保真可能最高 | 引入 Java 服务依赖，违背浏览器纯 JS 定位 | 否（服务端） | 高 |

方案 B 的关键可行性问题是浏览器内字体轮廓解析：`fontkit` 偏 Node，`opentype.js` 可在浏览器运行；若字形轮廓解析不可行，B 退化为「按元素整块位图」。

## 6. 实验矩阵与决策

### 6.1 矩阵

- 方案维度：A（现状基线）、A′（修复后）、B、C、D。
- 语料维度：8 个真实模板 + 8 个合成边界用例。
- 判据维度：ofdrw（全量）、PDF 对照（全量）、WPS（仅对进入决赛的方案抽检）。
- 每个组合重复 3 次（字体加载时序可能影响 `Range` 测量），取中位数。

### 6.2 执行顺序

1. P1 先跑现状 A 得基线报告。
2. 对每个方案在同一语料上跑矩阵，产出指标表与逐页渲染图。
3. 按 4.5 决策规则淘汰，剩下 1–2 个方案做 WPS 人工终裁。
4. 终裁只看渲染图与阅读器行为，不回头看实现偏好。

### 6.3 预期产出

- `report-baseline.md` / `report-baseline.json`
- `report-compare.md`：方案 × 语料的指标矩阵
- `render/<方案>/<模板>/<页>.png`：OFD 与 PDF 并排图
- `decision.md`：择优结论、被推翻方案的证据

## 7. 分阶段实施计划（后续批准后执行）

| 阶段 | 内容 | 交付物 | 预估 |
| --- | --- | --- | --- |
| P0 | 工具链：语料、生成器、OFD reader、ofdrw 渲染、PDF reader、三重 diff、报告 | `tools/ofd-lab/` 可一条命令跑通 | 2–3 人日 |
| P1 | 现状基线：全语料跑 A，人工复核异常 | 基线报告与异常清单 | 1 人日 |
| P2 | 多方案实验：A′ 修复原型、B、C、D 各跑矩阵 | 方案对比报告与渲染图 | 3 人日 |
| P3 | 择优落地：按决策实现插件改动，补单测与告警 | 插件改动 + 单测 | 3–5 人日 |
| P4 | 回归与文档：全量矩阵复跑、README / changelog、验收证据 | 回归报告 | 1 人日 |

每阶段验收：报告文件存在、命令可复现、指标达到 4.5 门槛或写明差距。

## 8. 风险与应对

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| ofdrw 对不规范 OFD 过于宽容 | 假绿 | 双判据：reader 结构检查 + WPS 抽检 |
| `Range` 逐字符测量在代理对 / 组合字符下错位 | 几何误判 | 按码点切分；单元测试覆盖 emoji 与组合字符 |
| 像素比对受抗锯齿影响 | 误报 | 容差 + 结构相似度，阈值分级，并保留并排图人工复核 |
| 系统字体授权不明确 | 语料不可复现 | 只用仓库内 TTF |
| Java 环境缺失 | 渲染步骤不可跑 | 标记 slow / 可选；报告降级为 reader-only |
| 方案 B 浏览器不可行 | 实验缺项 | 先做可行性 spike，再决定是否进入矩阵 |
| OFD 阅读器行为差异大 | 结论不通用 | 至少两个渲染器，最终以 WPS 人工终裁 |

## 9. 交付物与验收

本方案文档验收：

- 章节完整覆盖：判据工具链、异常清单、多方案、实验矩阵、决策规则、实施阶段、风险。
- 文中命令、路径、依赖均已在仓库或本机核实（见 3.3、4.2、4.4）。
- 未修改任何插件源码。

后续实验验收：基线 / 对比 / 决策三份报告齐全，渲染图可复现，结论有数据支撑。

## 10. 附录

### 10.1 拟建目录结构

```
tools/ofd-lab/
  README.md
  package.json
  src/
    corpus.ts
    generate.mjs
    ofd-reader.ts
    pdf-reader.ts
    diff-text.ts
    diff-geometry.ts
    diff-pixel.ts
    report.ts
  render-ofd/
    pom.xml
    src/main/java/OfdToPng.java
  out/            # 忽略提交
```

### 10.2 命令草案

```bash
# 生成全部产物并比对（慢）
npm run ofd:lab

# 只跑 reader 结构检查（快，CI 可跑）
npm run ofd:lab -- --reader-only

# 指定方案与语料
npm run ofd:lab -- --approach A --corpus purchase-receipt
```

### 10.3 参考资料

- GB/T 33190-2016 电子文件存储与交换格式 版式文档
- ofdrw 官方文档（`org.ofdrw:ofdrw-converter:2.5.4`，OFD 转 PDF / 图片 / HTML / 文本）
- pdf.js 文本层 API（`getTextContent`）与 Canvas 渲染
