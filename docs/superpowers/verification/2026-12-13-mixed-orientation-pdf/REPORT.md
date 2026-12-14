# 纵横混排导出 PDF 异常 · 复现与诊断报告

## 0. 结论（是否复现、异常类别、一句话根因/假设）

**未复现。** 在当前已就绪的 Vue3 dev server（`http://localhost:9331/`）与仓库自带 Playwright/Chromium 环境下，打开 `multipage-mixed-orientation` 示例并通过真实 UI 点击「导出 PDF」，成功下载 PDF：无报错、无 alert、无 pageerror，3 页方向/尺寸与模板定义完全一致，逐页文本与页码齐全，视觉渲染无错位、缺页或串页。额外验证「重复导出」「批量 3 份」「强制表格分页到 5 页」三种变体，结果均正确。

异常类别：**不属于任务列出的四类**——非导出失败、非页尺寸/方向错误、非内容错位/缺页/串页、亦非可见的字体/资源阻断（唯一 console error 是本机打印客户端 WebSocket 探测失败，与导出链路无关）。

一句话假设：当前工作树的逐页方向链路（core `composeMultiPageDocument` 产出 `pagePaperMm` → export-pdf `probeDocument` 按页取尺寸 → `drawProbedPages` 落盘）在本次全部测试路径中行为正确；用户所报「异常」更可能依赖**未提供的原始症状/特定数据或环境差异**，现有证据不足以定位到任何一层代码缺陷，故不猜测根因。

## 1. 模板与期望

- 示例模板真源：`demos/templates/template-multipage-mixed-orientation.json`；示例登记：`demos/apps/vue3/src/templates.js:9114`（`id: 'multipage-mixed-orientation'`）；路由解析见 `demos/apps/vue3/src/sample-url.js:6-18`，直达地址 `http://localhost:9331/multipage-mixed-orientation/`。
- `pages` 共 3 页，均为 A4：

| 物理页 | name | orientation | 期望尺寸 | 主要内容 |
| --- | --- | --- | --- | --- |
| 1 | 封面 | portrait | 210 × 297 mm | 标题、客户/订单信息表、合计、说明长文、签署行 |
| 2 | 明细 | landscape | 297 × 210 mm | 277mm 版心明细表（15 条数据、重复表头、小计/合计/制单行） |
| 3 | 条款 | portrait | 210 × 297 mm | 四条款长文、说明、盖章行 |

- 页脚期望：`{order.no}　第 {pageIndex} 页 / 共 {totalPages} 页` 跨页连续（1/3、2/3、3/3），右侧分别标注「纵向封面」「横向明细 · 277mm 版心」「纵向条款」。
- 设计器实际载入模板与 JSON 真源结构一致：逐页方向相同、元素数相同（8/2/6）、页脚元素数相同（2/2/2）；仅有的差异是设计器归一化把封面信息表高度写为 44.19（JSON 为 44），并注入了 `guides` 字段，均不影响出纸。

## 2. 复现步骤（命令、脚本路径、退出码）

- 一次性脚本（均在临时目录，未入库）：
  - 主脚本：`/private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/pr11/mixed-orientation-investigation/repro.mjs`
  - 辅助：`probe.mjs` / `probe2.mjs`（定位导出按钮）、`dumptext.mjs`（逐页文本）、`splitpdf.mjs` + `qlmanage`（逐页视觉）、`inspectpdf.mjs`（MediaBox/Rotate）、`dumptpl.mjs`（比对模板）、`variants.mjs`（变体）、`paginate.mjs`（强制分页）、`serverpdf.mjs`（服务端链路状态）。
- 执行命令与结果：
  - `node repro.mjs > run.log 2>&1` → **退出码 0**，日志见同目录 `run.log`，结构化证据见 `evidence.json`。
  - `node variants.mjs > variants.log 2>&1` → 退出码 0。
  - `node paginate.mjs > paginate.log 2>&1` → 退出码 0。
- 关键操作细节：
  - 视口用 **1920×900**。1440 宽时「导出 PDF」按钮被顶栏折叠逻辑（`App.vue` 的 `initTopbarOverflow` / `data-overflow-unit="export-pdf"`）隐藏，Playwright `getByRole` 找不到；1920 宽时按钮可见可点（这一点本身不是缺陷）。
  - 等待 `print-designer.getTemplateJson()` 返回 `pages.length === 3` 后再点按钮，确保示例已载入。
  - 通过 `page.on('download')` + `download.saveAs()` 落盘产物；`page.on('dialog')` 捕获 alert；`page.on('console'/'pageerror')` 捕获错误。

## 3. 实际结果与证据（报错原文、PDF 路径与字节数、逐页宽高）

- HTTP 状态：200；设计器内模板逐页方向确认为 `portrait / landscape / portrait`。
- **console error（20 条，均与导出无关）**：原文 `WebSocket connection to 'ws://127.0.0.1:17521/' failed: Error in connection establishment: net::ERR_CONNECTION_REFUSED`（端口 17521–17540 递增），位置 `http://localhost:9331/@fs/Users/worm/worm-print-platform/packages/core/dist/client/index.js:193`。来源为本机打印客户端自动探测。
- **pageerror：0 条；dialog/alert：0 条；requestfailed：0 条。**
- 下载产物：`封面.pdf`（文件名取模板首页 name），保存路径 `downloaded-封面.pdf`，**80,047 字节**，`failure: {}`（无失败）。
- PDF 头 `%PDF-1.7`；`pdf-lib` 解析 **3 页**，`/Rotate` 均为 none：

| 页 | MediaBox (pt) | 换算 (mm) | 方向 |
| --- | --- | --- | --- |
| 1 | 595.28 × 841.89 | 210 × 297 | portrait |
| 2 | 841.89 × 595.28 | 297 × 210 | landscape |
| 3 | 595.28 × 841.89 | 210 × 297 | portrait |

- 逐页文本（pdfjs 抽取，字符数 374 / 657 / 379）：
  - 第 1 页含「销售订单确认单」「客户名称 杭州云栖智造有限公司」「共 109 件商品 合计 ¥ 1,193.90」「SO2026111700286 第 1 页 / 共 3 页 纵向封面」。
  - 第 2 页含 15 条明细、「合计数量：109 件 合计金额：¥ 1,193.90」「制单：… 客户确认：…」「第 2 页 / 共 3 页 横向明细 · 277mm 版心」。
  - 第 3 页含四条款全文、签署行、「第 3 页 / 共 3 页 纵向条款」。
- `qlmanage` 逐页缩略图目视核对：三页版式、表格列对齐、页脚位置均正常，无裁切或错位。
- 变体结果（`variants.log` / `paginate.log`）：
  - 重复导出：80,047 字节，3 页，尺寸序列同上。
  - 批量 3 份：124,810 字节，9 页，尺寸 `210×297 / 297×210 / 210×297` 重复三次。
  - 自定义数据把明细增至 45 条：108,893 字节，5 页，尺寸 `210×297 / 297×210 / 297×210 / 297×210 / 210×297`；逐页页脚为「第 1–5 页 / 共 5 页」，小计/制单行仅出现在明细末页，符合预期。

## 4. 根因分析（缩小到层，附代码路径）

本次未定位到缺陷层；逐页方向相关代码链路在测试证据中均表现正确，逐层核对如下：

1. **demo 导出参数层**：`demos/apps/vue3/src/export-plugins.js:35-44` 的 `resolveExportPages` 调用 core `renderHtmlPages`，用 `pagePaperMm[index] ?? paperMm` 为**每个物理页**写 `widthMm/heightMm`，仅第 0 页带完整 HTML；`:67-84` 的 `exportDocument` 把 pages 交给插件并触发下载。实测该层产出的 3 个尺寸与模板一致。
2. **core 多页组合层**：`packages/core/src/print/pipeline.ts:94-122` 对多页模板走 `prepareMultiCopy` + `composeMultiPageDocument`；`packages/core/src/print/multi-template.ts:145-157` 为每页生成命名 `@page mt-N` 与 `.mt-N.print-page` 几何 CSS；`:190-202` 按每个 layout 用 `getOutputPaperDimensions` 展开 `pagePaperMm`。`packages/core/src/render/types.ts:422-440` 的 `getPaperDimensions` 在 landscape 时交换宽高，`:449-465` 的 `getOutputPaperDimensions` 处理出纸旋转。实测 `pagePaperMm` 序列正确。
3. **export-pdf 页面尺寸读取层**：`marketplace/plugins/export-pdf/src/exporter.ts:592-612` 走宿主 HTML 分支，`pageSizesMm` 直接取 `input.pages[].widthMm/heightMm`；`:697-712` 调 `probeDocument` 时把 `pageSizesMm` 作为 `pagePaperMm` 传入；`src/dom-probe.ts:425-435` 逐页**优先**用 `pagePaperMm[pageIndex]` 定宽高，命令坐标再按 DOM 实测换算；最终 `drawProbedPages` 按 probed 页尺寸落盘。实测 MediaBox 序列正确、无 `/Rotate` 干预。

**证据缺口（无法定论的原因）**：
- 任务登记只写「导出 PDF 异常」，未给出具体症状（失败/方向错/内容缺）、浏览器版本、是否开启批量或改过数据、原始报错截图。
- 服务端 PDF 链路未验证：打印输出弹窗显示「渲染服务离线」，「服务端 PDF」按钮禁用；`buildPdfTargetSpec`（`packages/core/src/print/pdf-spec.ts`）经 Playwright 出纸的路径无法覆盖。
- demo 未给插件传 `onWarning`，因此导出期间的插件告警（如字体回退、`UNSUPPORTED_STYLE`）未进入 console，无法从本次运行判断是否曾产生告警。
- 字体回退在不同机器行为可能不同；本次 headless 环境未触发任何字体告警或 `PDF_FONT_VALIDATION_ERROR`。

## 5. 影响面与建议下一步

- 影响面：在本次覆盖的客户端插件导出路径中，默认单份、重复导出、批量 3 份、明细表分页到 5 页均正常；未观察到用户报告的问题，因此尚不能界定真实影响面。
- 建议下一步（均需 coordinator/用户配合，本轮未执行）：
  1. 请用户补充原始症状、浏览器与构建版本、数据是否改动、是否开启批量，并提供报错截图或具体异常页码。
  2. 在 `onExportFile` 临时接入插件 `onWarning`，并把 `resolveExportPages` 的 `pageCount` 与 `pagePaperMm` 打到 console，在用户环境复现时对比序列。
  3. 启动 render 微服务后补测服务端 PDF 链路（多页命名 `@page` 是否被 Playwright 正确逐页应用）。
  4. 用用户原始数据与同一浏览器版本复跑本报告的 `repro.mjs`（仅改 URL/视口与数据入口），以区分「环境问题」与「代码问题」。
- 本轮为只读调查：未修改、创建或删除仓库内任何文件；未重启或杀掉 9331 dev server；未提交任何内容；未写修复补丁。

## 6. 仍不确定的点

1. 用户「异常」的确切定义未知——现有证据只能证明当前构建在多种场景下导出正确，不能证明用户看到的现象不存在。
2. 用户环境与本次环境是否同版本构建未知；dev server 可能已被更新，历史缺陷可能已修复。
3. 服务端 PDF（render 微服务）链路因服务离线未覆盖。
4. 插件内部告警未采集，无法判断是否存在「非阻断但异常」的字体/样式警告。
5. OFD 导出不在本任务范围，未测试（仓库 `testing/harnesses/ofd-lab/reports/*` 的历史记录显示该模板 OFD 曾 PASS）。
