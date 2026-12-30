# 2026-12-13 浏览器全量实测：表格网格与字体回退/图表矢量导出

- 仓库：`/Users/worm/orca/workspaces/worm-print-platform/corbina`，分支 `master`，HEAD `29cda0054512e8d1008bc3d163bf7080638f1892`
- 被测提交：`c02b6ee` / `af4cf79`（!11 表格网格）、`1a71c37`（采样登记表示例）、`29cda00`（图表矢量导出与系统字体回退）
- 环境：macOS 13.7.8；Orca 1.4.304 内置浏览器（可见窗口，非 headless）；Demo `http://localhost:9331/table-grid-sampling/`（Vite dev server）
- 依据：`docs/superpowers/history/2026-12-12-print-capability-unified/2026-12-12-print-capability-unified-design.md` §2–§8、`docs/superpowers/history/2026-12-12-table-grid-cell/2026-12-12-table-grid-cell-design.md`、`docs/superpowers/history/2026-12-10-sample-registration-unified/fixture.md` §4

## 方法与限制

- 全部用例在 Orca 内置可见浏览器中完成：`orca snapshot` 读取无障碍树判断内容与页数，`orca screenshot` 保存 PNG，`orca click/fill/upload/dialog` 操作界面。
- 证据目录：`/private/var/folders/39/6rt7hq197qgf52v6_xv8p1gc0000gn/T/opencode/worm-print-tests/`（`snaps/`、`shots/`、`exports/`、`fixtures/`、`data/`）。
- 限制一：截图仅作为人工复核证据保存；本次运行无法对 PNG 做可靠的视觉判读，通过/失败主要依据无障碍快照与导出产物解析。
- 限制二：本机没有 OFD 阅读器；OFD 产物用仓库 `testing/harnesses/ofd-lab/src/ofd-reader.mjs`（纯 Node，不涉及浏览器）做结构、字体与字形审计。PDF 用 macOS `qlmanage`（PDFKit）实际打开生成缩略图，并用 `pdfjs-dist` 提取文本。

## 总览

| 分组 | 通过 | 失败 | 部分 | 结论 |
| --- | --- | --- | --- | --- |
| A 表格网格 | 7 | 1（A7 的界面 PDF 导出） | 0 | 网格排版/分页/空槽/边界均正确；官方示例的 PDF 导出被字体校验阻断 |
| B 字体与图表 | 2（B3、B5） | 2（B1、B2） | 1（B4） | 图表矢量导出通过；未设置字体时 PDF/OFD 导出失败（Demo 未启用 system-fallback，且浏览器 Local Font Access 被拒绝） |

合计 13 项：9 项通过、3 项失败、1 项部分通过。

---

# A. 表格网格

## A1 网格行按组横向排版（PASS）

- 步骤：加载官方采样登记表示例（`grid-fixed-base`，40 条数据），读取画布与预览的表格结构。
- 配置：7 列 = 1 前缀列 + 3 组 × 2 格（`tableGridPrefixColumns=1`，`tableGridCellsPerRecord=2`）。
- 结果：每物理行依次为 `前缀 | 组1格1 组1格2 | 组2格1 组2格2 | 组3格1 组3格2`，例如第 1 行：`样品信息 | E1001 S001 | E1002 S002 | E1003 S003`。
- 证据：`snaps/A0-sample-40.json`、`shots/A0-sample-40-loaded.png`。
- 结论：按组横向展开正确，组内格始终相邻。

## A2 按页控制行数（PASS，注意字段名）

- 动态模式 `tableGridMode=dynamic`、`tableGridRowsPerPage=3`（40 条）：预览 5 页，每页 3 行，第 5 页只剩 2 行（E1037–E1040），末页不补齐。证据：`snaps/A2-preview-r3.json`、`shots/A2-dynamic-r3.png`。
- `tableGridRowsPerPage=14`（40 条）：预览 1 页。证据：`snaps/A2-preview-r14.json`。
- 固定模式 `tableGridMode=fixed`、3 行（40 条）：5 页，末页固定 3 行并补一整行空白。证据：`snaps/A2-preview-fixed3.json`、`shots/A2-fixed-3rows-padding.png`。
- 旧字段对照：动态 3 行 + `tablePagination.enabled=true, rowsPerPage=2`（40 条）仍然是 5 页、每页 3 行，说明表格网格块不使用 `tablePagination.rowsPerPage`，只认 `tableGridRowsPerPage`（与 `2026-12-12-table-grid-cell-design.md` 一致）。证据：`snaps/A2-preview-r3-pagination-on.json`。
- 结论：行数控制生效；任务描述里的 `tablePagination.rowsPerPage` 是旧草案字段，现行实现按 `tableGridRowsPerPage` 控制。

## A3 页组不可拆分（PASS）

- 尾格用例：`tableGridPrefixColumns=1, tableGridCellsPerRecord=2`、4 列（剩余 1 列空槽）、7 条数据；每行 `前缀 | title | name | 空`，任何记录的 2 个格子都出现在同一行。
- 跨页用例：43 条时分页落在行边界，第 1 页恰好 42 条，第 2 页首行为 `E1043 S043`（整组）。
- 证据：`snaps/A3-tail-k2p1c4-preview.json`、`snaps/A5-43records-preview.json`。
- 结论：组不跨行、不跨页拆分。

## A4 空槽补足（PASS）

- 40 条：末行 1 组 + 2 个空组（固定模式补齐 14 行）。
- 80 条：第 2 页第 13 行 2 组 + 1 空组，第 14 行整行空，共 4 个空组，与验收样例「80→2 页 4 空槽」一致。
- 固定 3 行模式：末页整行补齐；动态模式末页不补齐（见 A2）。
- 证据：`snaps/A5-80records-preview.json`、`snaps/A2-preview-fixed3.json`。

## A5 验收样例（PASS）

| 数据量 | 期望 | 实测 |
| --- | --- | --- |
| 40 条 | 1 页 14 行，末行 1 组 + 2 空 | 1 页 14 行，末行 `E1040 S040` + 2 空组 |
| 43 条 | 2 页 | 2 页：第 1 页 42 条，第 2 页首行 1 条 |
| 0 条 | 1 页空网格 | 1 页，14 行空行 |
| 80 条 | 2 页 4 空槽 | 2 页，第 2 页 E1043–E1080，4 个空组 |

- 证据：`snaps/A5-43records-preview.json`、`shots/A5-43-preview.png`、`snaps/A5-0records-preview.json`、`shots/A5-0-preview.png`、`snaps/A5-80records-preview.json`。
- 说明：0 条时画布显示原始表达式（编辑态），预览为真正的空网格。

## A6 翻页与边界（PASS）

- 页数边界：0 条→1 页；1 条→1 页；40 条→1 页；42 条（刚好满页）→1 页，没有多余空页；43 条→2 页；80 条→2 页；动态 3 行→5 页（末页不满）。
- 单页模板的画布 `←`/`→` 按钮均为 disabled（本示例为单页模板，按钮是模板页导航，不随数据分页）。
- 证据：`snaps/A6-42records-preview.json`、`snaps/A6-1record-preview.json`、`snaps/A5-43records-preview.json`。

## A7 三端一致（FAIL，PDF 端被字体校验阻断）

- 43 条数据下：
  - 画布：15 行（表头 + 14 行），第 1 页 E1001–E1042。
  - HTML 预览：2 页，第 1 页 E1001–E1042，第 2 页 `E1043 S043` + 2 空组。
  - PDF：**通过界面导出失败**（见下）。在可见浏览器内用同一导出插件、补上宿主字体后导出：2 页；第 1 页文本 E1001–E1042，第 2 页 E1043/S043，与预览一致。产物：`exports/grid43-grid-fixed-base.pdf`（50,872 B）。
- 界面导出失败原文（官方表格网格示例，`sample-grid` 使用 SimSun）：
  `PDF 导出失败：PDF 导出字体校验失败（1 项）：[FONT_UNDECLARED] 第 1 页元素（sample-grid）使用了未声明字体「SimSun」，请在模板 fonts 中添加该字体声明或通过 aliases 映射`
- 证据：`snaps/A5-43records-preview.json`、`shots/A7-canvas-43.png`。
- 结论：画布与 HTML 预览一致；PDF 的排版与预览一致，但官方示例无法从界面直接导出 PDF，属于缺陷（见「缺陷」一节）。

## A8 示例页实际操作（PASS）

- 步骤：从示例库加载「采样登记表」，通过「自定义字段与数据」修改数据（0/1/40/42/43/80 条），打开预览、切换模板变体。
- 选中表格后属性台显示：「网格行数（固定行数/动态行数）」「每页固定行数 14」「前缀列数 1」「每组格数 2」，与示例配置一致。
- 证据：`snaps/_step.json` 中的属性台快照。

---

# B. PDF/OFD 未设置字体时的系统内置字体

## B1 PDF 未设置字体（FAIL）

- 步骤：导入 `font-unset`（无任何 `fontFamily`、无 `fonts` 声明）→ 点「导出 PDF」。
- 实际：弹出 alert，导出中止，没有产物：
  `PDF 导出失败：PDF 导出字体校验失败（2 项）：[FONT_UNDECLARED] 第 1 页元素（font-text）未显式声明字体，请在模板 fonts 中声明带在线 URL 的字体并绑定到元素；[FONT_UNDECLARED] 第 1 页元素（font-table）未显式声明字体，请在模板 fonts 中声明带在线 URL 的字体并绑定到元素`
- 对照（同一模板的 HTML 预览）：2 页，中文、符号、数字、拉丁全部正常显示（浏览器自身字体栈）。证据：`snaps/B1-html-preview.json`、`shots/B1-html-preview-font-unset.png`。
- 根因（代码定位，未修改）：
  - `demos/apps/vue3/src/export-plugins.js` 只在 `renderHtmlPages` 传 `{ fontPolicy: 'system-fallback' }`（第 38 行），`buildPluginOptions` 没有把 `fontPolicy`/`systemFontProvider` 传给导出插件；
  - `marketplace/plugins/export-pdf/src/exporter.ts:544`：`const fontPolicy = options.fontPolicy ?? 'online-only'`，因此界面导出默认是 online-only。
- 补充：即使强制 `fontPolicy: 'system-fallback'`（在可见页面里用 `orca eval` 调同一插件），本浏览器 `navigator.permissions.query({name:'local-fonts'})` 为 `denied`，`queryLocalFonts()` 返回 0 个字体，系统字体提供器拿不到任何本机字体，仍然失败：`[FONT_NO_ONLINE_URL] 字体「Noto Sans SC」缺少在线 URL，且本机未找到同名系统字体` / `[FONT_UNDECLARED] …本机未找到可用兜底字体`。
- 结论：未设置字体时 PDF 没有回退到系统内置字体，任务期望不成立。

## B2 OFD 未设置字体（FAIL）

- 步骤：同一 `font-unset` 模板 → 点「导出 OFD」。
- 实际：
  `OFD 导出失败：OFD 导出字体校验失败（2 项）：[FONT_UNDECLARED] 第 1 页元素（font-text）未显式声明字体，请在模板 fonts 中声明带在线 URL 的字体并绑定到元素；[FONT_UNDECLARED] 第 1 页元素（font-table）未显式声明字体，请在模板 fonts 中声明带在线 URL 的字体并绑定到元素`
- 根因同 B1（`marketplace/plugins/export-ofd/src/exporter.ts:982` 同样缺省 `online-only`）。
- 结论：OFD 同样没有系统字体回退。

## B3 图表矢量导出（PASS）

- 步骤：示例库 → 图表 → 「图表元素（canvas 宿主）」→ 使用该模板；预览后检查 HTML；再导出 PDF/OFD 并检查操作符。
- HTML：预览 iframe 内 2 个 `<svg>`、37 个图形/文本节点，0 个 `<canvas>`、0 个 `<img>`。
- PDF：`exports/chart.pdf`（7,799 B）第 1 页有 24 个 `constructPath` 矢量路径操作、16 段文本、**0 个图像操作**，文件内无 `/Subtype /Image`。
- OFD：`exports/chart.ofd`（6,375,392 B）1 页，8 个描边路径 + 8 个填充路径、0 个图像，审计 0 错误 0 警告。
- 证据：`shots/B3-chart-canvas.png`。
- 结论：图表以矢量导出，不是位图。

## B4 设置字体与不设置字体对照（部分 PASS）

- 设置字体（`KaiTi`，宿主提供 Noto Sans SC 字节）：PDF 与 OFD 均导出成功。
  - PDF：`exports/font5-set-kaiti.pdf`，1 页，文本完整（中文、①②③ ¥ ± × ÷ ° ℃ ‰ → ← ↔、数字、标点、拉丁、表格 5 条），BaseFont `NotoSansSC-Thin-2555`，含 `FontFile2` 内嵌字体；`qlmanage` 可实际打开并生成缩略图。
  - OFD：`exports/font5-set-kaiti.ofd`，1 页，内嵌 Noto Sans SC 与 KaiTi 两个字体（fontkit 可解析），29 个文本对象。
- 不设置字体：PDF/OFD 均失败（B1/B2）。
- 结论：两种情形对照成立，但行为与期望相反——「未设置」时没有回退；只有设置了字体（且宿主提供字体字节）才能导出。

## B5 产物实际打开检查

- PDF：用 macOS Quick Look/PDFKit（`qlmanage -t`）实际打开并生成缩略图成功（`renders/font-set-kaiti.pdf.png`），并用 `pdfjs-dist` 提取文本，无缺字乱码。
- OFD：本机无 OFD 阅读器；用仓库 `testing/harnesses/ofd-lab/src/ofd-reader.mjs` 解包审计（页面、文本、字体 cmap、字形），未发现缺字。此项只能算结构级验证，不能替代人工目视出纸。

---

# 缺陷与观察（未修改任何代码）

1. **Demo 导出链路未启用 system-fallback**：`demos/apps/vue3/src/export-plugins.js` 的 `buildPluginOptions` 不传 `fontPolicy`/`systemFontProvider`，导出插件缺省 `online-only`，导致任何没有 `fonts` 声明的模板（包括官方表格网格示例和图表示例）都无法导出 PDF/OFD。
2. **浏览器环境无本机字体权限**：Orca 内置浏览器中 `local-fonts` 权限为 `denied`，`queryLocalFonts()` 返回 0，系统字体回退在此环境无法真正工作。
3. **官方表格网格示例无法导出 PDF**：`sample-grid` 使用 SimSun 但模板没有字体声明，界面导出报 `FONT_UNDECLARED`。
4. **OFD 字符叠绘告警**：`TextObject` 中连续两个空格时出现 `DeltaX = 0`，`ofd-reader` 报 A2 错误（`exports/font5-set-kaiti.ofd`、`exports/font-set-kaiti.ofd`）。不影响可见文本，但不符合 OFD 规范对 DeltaX > 0 的要求。
5. **OFD 产物体积**：OFD 按声明全量嵌入字体（每个 10.6 MB，非子集化），1 页双字体文档约 21 MB。
6. **Demo 字体加载失败会被永久缓存**：`loadDemoFontBytes` 缓存的是 Promise；字体 404（`public/fonts` 未拷贝时返回 index.html）后即使补上字体也需要刷新页面才能恢复。`demos/apps/vue3/public/fonts/` 不存在时错误信息为 `Unknown font format`，不易定位。

# 复现要点

- 启动：`npm run dev -w @worm-print-platform/demo-vue3`（9331 端口）。
- 字体用例需先把 `demos/assets/fonts/NotoSansSC-Regular.ttf` 拷到 `demos/apps/vue3/public/fonts/`（本次测试已临时拷贝，测试后删除）。
- 数据通过「自定义字段与数据」注入，格式必须是对象（如 `{ "samples": [...] }`），数组会被拒绝。
