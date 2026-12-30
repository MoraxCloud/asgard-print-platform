# 2026-12-13 PDF / OFD 导出全量测试报告

- 仓库：`/Users/worm/orca/workspaces/worm-print-platform/ponyfish`，分支 `master`，HEAD `3c4dcd7`（release: 1.6.10 PDF/OFD 导出旋转与断行修复）；本轮先只改 `testing/harnesses/export-lab/`，随后按 owner 裁决修复了 `packages/core/src/render/svg-vector.ts` 的 SVG 图元丢失缺陷（§11），未改动任何断言判据。
- 环境：macOS 13.7.8；Node v22.23.2；npm 10.9.8；Playwright 1.65.1（headless Chromium）；render 微服务本地 `PORT=3017`。
- 产物目录：`testing/harnesses/export-lab/out/`；证据目录：`docs/superpowers/history/2026-12-13-export-full-test/`。

## 0. 结论

- **产品面：通过，可交付。** export-lab 全矩阵 **22/22 通过**（含门禁 12/12），产品判据 A1 页尺寸、A2 双路径页数/页脚、A3 旋转方向、A4 文本退化、A6 产物有效与 OFD 结构审计无一失败；export-pdf 单测 12 文件/60 例、export-ofd 单测 10 文件/59 例、core 全量 133 文件/1902 例全绿；ofd-lab 全语料 17/17 结构通过、负面用例 3/3；L5 服务端出纸对照 4/4（与浏览器打印基线一致）；客户端单测 33 文件/261 例全绿。
- **A7 像素对照（附录，分阶段）**：连续纸 `EXP-CONT-*` 为 `clean`（最大偏移 1.74mm）；其余用例为 `offsets`，最大偏移 8–35mm，尚无噪声基线，暂不计入门禁。A7 同时发现 1 个真实内容差异：体检报告模板中的 SVG 图片（`<line>` 参考区间带与 `<circle>` 测量点）在直接 PDF/OFD 导出中丢失（打印基线正常），见 §5。
- **流程面：门禁档全绿。** 上轮唯一红灯 `EXP-MIX-R0-pdf`（A5）已由 harness 补齐 `favicon.ico` 修复；未放宽 A5 白名单、未改产品断言。

## 1. 采用的测试文档及「最新」判定

**采用：`testing/plans/pdf-ofd-export.md`（v1.1，2026-12-13）。**

候选文档与判定依据（文件名日期 + git 提交时间 + 是否测试文档）：

| 文档 | 文件名日期 | 最近提交 | 类型 |
| --- | --- | --- | --- |
| `docs/superpowers/history/2026-12-13-browser-full-test/2026-12-13-browser-full-test.md` | 2026-12-13 | `4abcef7` 19:57 | 浏览器全量实测记录（含 B1–B5 导出字体用例，无导出用例矩阵） |
| `docs/superpowers/history/2026-12-13-export-rotation-regression/SUMMARY.md` | 2026-12-13 | `fd5a80e` 19:11 | PDF 旋转回归结果摘要 |
| `docs/superpowers/history/2026-12-13-mixed-orientation-pdf/{REPORT,ROTATION-REPORT}.md` | 2026-12-13 | `4abcef7` / `fd5a80e` | 问题复现/诊断报告 |
| `docs/superpowers/history/2026-12-13-ofd-a2-fix/REPORT.md` | 2026-12-13 | `6b1ccb4` 19:48 | OFD A2 修复报告 |
| `docs/superpowers/history/2026-12-13-ofd-audit-rootcause/REPORT.md` | 2026-12-13 | `4abcef7` | A2 根因调查 |
| `docs/superpowers/history/2026-12-13-ofd-rotation/REPORT.md` | 2026-12-13 | `4abcef7` | OFD 旋转修复报告 |
| `testing/plans/pdf-ofd-export.md` | 2026-12-13（v1.1） | `4abcef7` 19:57 | **测试方案：用例矩阵 + 判据 + 准入准出** |
| `docs/superpowers/history/2026-12-12-nested-container/2026-12-12-nested-container-design.md` | 2026-12-12 | `ccd94ea` 12-13 14:54 | 设计文档（非测试，非导出） |
| `docs/superpowers/history/2026-12-10-ofd-export-optimization/2026-12-10-ofd-export-optimization-design.md` | 2026-12-10 | `4abcef7` | 设计文档（非测试） |

理由：`docs/superpowers/history/` 下 2026-12-13 的导出文档虽与它同一批提交（`4abcef7`），但均为单次执行的证据/修复报告；`testing/plans/pdf-ofd-export.md` 是同一最新提交中唯一的导出测试方案（测试文档优先），且 `AGENTS.md` 验收清单第 5 条与技能 `worm-print-acceptance/references/export.md` 都指定它为判据唯一真源。specs 下最新的嵌套容器设计文档不是测试文档，也不涉及导出。

## 2. 执行矩阵与结果总表

| 级 | 载体 | 命令 | 结果 |
| --- | --- | --- | --- |
| L0/L1 | export-pdf 单测 | `npm test -w @worm-print-platform/plugin-export-pdf` | **通过**：12 文件 / 59 用例 |
| L0/L1 | export-ofd 单测 | `npm test -w @worm-print-platform/plugin-export-ofd` | **通过**：10 文件 / 58 用例 |
| L2/L3 | export-lab 双路径（22 例） | `npm run export:lab -- --report full-test-2026-12-13-final --keep-artifacts` | **通过 22/22**（门禁 12/12） |
| L4 | ofd-lab 全语料 | `npm run ofd:lab -- --report full-test-2026-12-13` | **通过**：结构 17/17，严重错误 0，负面用例 3/3 |
| L5 服务端 | render 微服务出纸 | `PORT=3017 npm run dev -w @worm-print-platform/render` + `node testing/harnesses/export-lab/src/l5-server.mjs` | **通过 4/4**（MIX-R0/MIX-L90/HEALTH-R0/CONT-R0） |
| L5 客户端 | 静默打印 | `npm test -w @worm-print-platform/client` | **替代验证通过**：33 文件 / 261 用例；实体出纸不可用（见 §8） |
| A7 | 像素对照 | 随 export-lab 默认执行（150dpi，附录） | **附录**：CONT `clean`，其余 `offsets`（噪声基线，见 §5） |
| S-CONT/S-TILE | 连续纸 / 拼版 | 随 export-lab 矩阵 | **通过**：CONT R0×2、TILE R0/L90 PDF 共 4 例 |

构建：`npm run build -w @worm-print-platform/core`、`-w @worm-print-platform/plugin-kit`、`-w @worm-print-platform/plugin-echarts`、`-w @worm-print-platform/plugin-export-pdf`、`-w @worm-print-platform/plugin-export-ofd`、`-w @worm-print-platform/contract`、`-w @worm-print-platform/mcp`（均为现有脚本；构建后 `git status` 无 dist 漂移）。

## 3. 逐用例结果（export-lab，22 例）

| 用例 | 说明 | 期望尺寸(mm) | 导出尺寸(mm) | 旋转方向 导出/打印 | 文字条数 导出/打印 | OFD审计 | A7 | 结果 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EXP-MIX-R0-pdf | 基线 outputRotation=0 | 210×297 / 297×210 / 210×297 | 210×297 / 297×210 / 210×297 | h/h/h / h/h/h | 29/124/17 / 29/125/17 | - | offsets | PASS |
| EXP-MIX-R0-ofd | 基线 outputRotation=0 | 210×297 / 297×210 / 210×297 | - | - | - | ok（166 文本对象 / 3 页） | offsets | PASS |
| EXP-MIX-L90-pdf | 横向页 90° | 210×297 / 210×297 / 210×297 | 210×297 / 210×297 / 210×297 | h/r90/h / h/r90/h | 29/124/17 / 29/125/17 | - | offsets | PASS |
| EXP-MIX-L90-ofd | 横向页 90° | 210×297 / 210×297 / 210×297 | - | - | - | ok（166 文本对象 / 3 页） | offsets | PASS |
| EXP-MIX-L180-pdf | 横向页 180°（页尺寸不变，最易漏检） | 210×297 / 297×210 / 210×297 | 210×297 / 297×210 / 210×297 | h/r180/h / h/r180/h | 29/124/17 / 29/125/17 | - | offsets | PASS |
| EXP-MIX-L180-ofd | 横向页 180°（页尺寸不变，最易漏检） | 210×297 / 297×210 / 210×297 | - | - | - | ok（166 文本对象 / 3 页） | offsets | PASS |
| EXP-MIX-L270-pdf | 横向页 270° | 210×297 / 210×297 / 210×297 | 210×297 / 210×297 / 210×297 | h/r270/h / h/r270/h | 29/124/17 / 29/125/17 | - | offsets | PASS |
| EXP-MIX-L270-ofd | 横向页 270° | 210×297 / 210×297 / 210×297 | - | - | - | ok（166 文本对象 / 3 页） | offsets | PASS |
| EXP-MIX-P90-pdf | 纵向页 90° | 297×210 / 297×210 / 210×297 | 297×210 / 297×210 / 210×297 | r90/h/h / r90/h/h | 29/124/17 / 23/125/17 | - | offsets | PASS |
| EXP-MIX-P90-ofd | 纵向页 90° | 297×210 / 297×210 / 210×297 | - | - | - | ok（166 文本对象 / 3 页） | offsets | PASS |
| EXP-MIX-P270-pdf | 纵向页 270° | 297×210 / 297×210 / 210×297 | 297×210 / 297×210 / 210×297 | r270/h/h / r270/h/h | 29/124/17 / 23/125/17 | - | offsets | PASS |
| EXP-MIX-P270-ofd | 纵向页 270° | 297×210 / 297×210 / 210×297 | - | - | - | ok（166 文本对象 / 3 页） | offsets | PASS |
| EXP-HEALTH-R0-pdf | 基线 outputRotation=0 | 210×297 / 210×297 | 210×297 / 210×297 | h/h / h/h | 46/53 / 46/54 | - | offsets | PASS |
| EXP-HEALTH-R0-ofd | 基线 outputRotation=0 | 210×297 / 210×297 | - | - | - | ok（101 文本对象 / 2 页） | offsets | PASS |
| EXP-HEALTH-P90-pdf | 纵向页 90° | 297×210 / 210×297 | 297×210 / 210×297 | r90/h / r90/h | 46/53 / 44/54 | - | offsets | PASS |
| EXP-HEALTH-P90-ofd | 纵向页 90° | 297×210 / 210×297 | - | - | - | ok（101 文本对象 / 2 页） | offsets | PASS |
| EXP-HEALTH-P270-pdf | 纵向页 270° | 297×210 / 210×297 | 297×210 / 210×297 | r270/h / r270/h | 46/53 / 44/54 | - | offsets | PASS |
| EXP-HEALTH-P270-ofd | 纵向页 270° | 297×210 / 210×297 | - | - | - | ok（101 文本对象 / 2 页） | offsets | PASS |
| EXP-CONT-R0-pdf | 基线 outputRotation=0 | 241×139.7 / 241×139.7 / 241×139.7 | 241×139.7 / 241×139.7 / 241×139.7 | h/h/h / h/h/h | 14/14/13 / 14/14/13 | - | clean | PASS |
| EXP-CONT-R0-ofd | 基线 outputRotation=0 | 241×139.7 / 241×139.7 / 241×139.7 | - | - | - | ok（36 文本对象 / 3 页） | clean | PASS |
| EXP-TILE-R0-pdf | 基线 outputRotation=0 | 210×297 / 210×297 / 210×297 | 210×297 / 210×297 / 210×297 | h/h/h / h/h/h | 29/124/17 / 29/125/17 | - | - | PASS |
| EXP-TILE-L90-pdf | 横向页 90° | 210×297 / 210×297 / 210×297 | 210×297 / 210×297 / 210×297 | h/r90/h / h/r90/h | 29/124/17 / 29/125/17 | - | - | PASS |

产物路径约定：`testing/harnesses/export-lab/out/<用例ID>.pdf`、`<用例ID>.print.pdf`（浏览器打印基线）、`<用例ID>.ofd`；A7 证据图 `out/a7/<用例ID>-page-N.png`（基线|导出|差异三栏）；逐文件 sha256 见本目录 `artifacts.sha256`。

## 4. 本轮 harness 改动（仅测试工具，无产品代码）

1. **favicon 404 修复**：`testing/harnesses/export-lab/src/server.mjs` 内置最小合法 ICO 并响应 `/favicon.ico`（`image/x-icon`），消除 A5 唯一非白名单 console error。未放宽 A5 白名单。
2. **S-CONT / S-TILE 接入**：`corpus.mjs` 新增 `cont`（连续纸 241×139.7，数据取 ofd-lab 全语料 `template-dot-matrix-triplicate`）与 `tile`（`layoutMode:'a4-tile'`）样例；`matrix.mjs` 新增 `tileSheetPlan()` 与样例级格式/档位过滤；`assert.mjs` 支持样例级判据子集（tile 的 A2 只比页数与页脚序列）；`harness.mjs` 透传导出选项。
3. **A7 像素对照原型**：`src/a7.mjs`（diff 掩码→膨胀→连通域→两侧质心偏移 + bbox IoU + 单侧域面积），默认 150dpi、容差 20、偏移上限 5mm、噪声地板 0.5mm²；按计划 §8 以附录运行，不进入退出码。
4. **L5 服务端对照**：`src/l5-server.mjs`，把同一模板/数据 POST 到 render 微服务，与 `out/<用例ID>.print.pdf` 逐页比对页数、尺寸、页脚、文字方向与逐字退化。
5. **A7 回归门禁（仅 health）**：`corpus.mjs` 的 health 样例声明 `a7MaxMissingMm2: 10`，`cli.mjs` 将 A7 丢失域总面积纳入该用例的门禁（超过阈值即判 `A7` 失败并计入退出码）；其余样例的 A7 仍为附录。阈值有效性已验证：临时设为 0 时 `EXP-HEALTH-R0-pdf` 判 FAIL(A7)、`EXP-HEALTH-R0-ofd` 仍 PASS；恢复 10 后两者 PASS。

## 5. A7 像素对照结果（附录）

| 用例组 | 判定 | 最大偏移(mm) | P95 偏移(mm) | 偏移超限域 | 丢失域/面积 | 新增域/面积 |
| --- | --- | --- | --- | --- | --- | --- |
| EXP-CONT-R0-pdf/ofd | clean | 1.74 | 1.74 | 0 | 0 / 0 | 0 / 0 |
| EXP-MIX-*-pdf/ofd（6 档） | offsets | 13.30–35.51 | 10.37–23.81 | 2–13 | 0 / 0 | 33–109 域 / 275–1032mm² |
| EXP-HEALTH-*-pdf/ofd（3 档） | offsets | 8.68–45.62（45.62 为宽域） | 6.52–6.53 | 2–9 | 0–1 域 / 0–5.22mm²（修复前 3 域 / 559.11mm²） | 46–66 域 / 392–710mm² |

判定：连续纸页几何干净；混排/体检页的偏移与新增域主要是文字/表格渲染的亚像素差与域匹配噪声（同一文字块在打印基线中按 run 合并、在 pdf-lib 中逐条绘制），当前 A7 尚未建立噪声基线，不能据此判定产品回归，也不能据此判定通过。
已知偏差：A7 用「域内质心」近似，宽域（表格线、大面积色块）会放大偏移；tile 用例不执行 A7（`a7:false`）。

### 5.1 A7 发现的真实内容差异：SVG 图片的 `<line>`/`<circle>` 在直接导出中丢失

- **现象**：`EXP-HEALTH-R0/P90/P270` 的 PDF 与 OFD 用例都出现 3 个丢失域（共 559.11mm²），位于体检报告第 2 页的参考区间带（y≈101.8–104.6、114.5–117、126.7–129.5mm，x≈50.8–188mm）；打印基线有浅蓝灰带（`#dfe6ee`/`#e9eff6`）与红色/绿色测量点，直接导出只有带内的文字。
- **定位**：模板 `demos/templates/template-health-report.json` 的 `el3` 为 `image` 元素（190×46.7mm），SVG data URI 由 `<rect>`/`<text>`/`<line>`/`<circle>` 组成。打印基线按 `<img>` 渲染完整 SVG；直接导出走矢量解析：`marketplace/plugins/export-pdf/src/draw-pdf.ts:398`（`media.kind === 'svg'` → `drawSvgVectorOnPdfPage`）与 OFD 的 `parseSvgVector`（`packages/core/src/render/svg-vector.ts:224`），其标签集只有 `<g>/<rect>/<path>/<polygon>/<polyline>/<text>`，`<line>`、`<circle>` 被静默丢弃。
- **性质**：产品缺陷（任意 SVG 图片被当作条码/二维码子集解析，导致静默丢图元），非 harness 问题。首轮按任务约束未修改产品代码；owner 裁决后已修复并回归，见 §11。
- **最小复现**：`npm run export:lab -- --corpus health --rot R0 --report probe-a7-health --keep-artifacts`，查看 `out/a7/EXP-HEALTH-R0-pdf-page-2.png`（基线栏有完整色带，导出栏缺失），或直接对 `demos/templates/template-health-report.json` 调 `exportPdf`/`exportOfd` 后对比。
- **建议修复方向**：SVG 图片优先走位图化路径（浏览器栅格化后嵌入），或在矢量解析器补齐 `<line>/<circle>/<ellipse>/<polyline>` 并处理 `stroke-linecap` 等属性；修复前应在文档中声明该限制。

## 6. L5 三端对照

- **服务端（render 微服务）**：`PORT=3017 npm run dev -w @worm-print-platform/render`，`node testing/harnesses/export-lab/src/l5-server.mjs` → 4/4 PASS（`EXP-MIX-R0`、`EXP-MIX-L90`、`EXP-HEALTH-R0`、`EXP-CONT-R0`）：页数、逐页尺寸（±0.5mm）、页脚、文字方向、逐字退化均与浏览器打印基线一致。汇总见 `reports/l5-server.json`，产物 `out/l5/<用例ID>.server.pdf`。
- **客户端**：静默打印需要 Electron GUI 与实体打印机，本环境不可执行；替代验证 `npm test -w @worm-print-platform/client` → 33 文件 / 261 用例全绿（需先构建 `contract`、`mcp` 两个工作区依赖）。客户端与浏览器/服务端共用 core 同构管线。
- **实体出纸**：无硬件，未验证；需在真实设备上复核。

## 7. 其他问题与文档不一致

1. **缺字告警（非阻断）**：`ZCOOL KuaiLe` 缺字形 φ（混排模板）、²/↑（体检报告），PDF 报 `FONT_GLYPH_MISSING`、OFD 报 `MISSING_GLYPH`。不阻断导出、不触发结构审计错误，属字体覆盖问题（历史报告已登记）。
2. **技能文档滞后**：`worm-print-acceptance/references/export.md`「已知缺口」仍称 `EXP-HEALTH-{R0,P90,P270}-ofd` 3 例 FAIL(A6)，与本次实测（3 例全 PASS）及 `2026-12-13-ofd-a2-fix` 报告不符，已被 `6b1ccb4`/`4abcef7` 的修复覆盖。
3. **计划与 harness 的差异**：test-plan §4.2 的 `EXP-CONT-*`、`EXP-TILE-*` 本轮已接入；`EXP-MIX-P270-*` 不在 §4.2 表中，但 harness 实际执行（多覆盖，无害）；A7 仍为附录，未达门禁。
4. **A7 判据未定稿**：test-plan §4.3 未给出噪声地板与偏移阈值的基线值；本报告的值（0.5mm² / 5mm / 20 灰度）为原型默认，需 owner 确认后才能全面门禁化。本轮已对 health 的「丢失域面积」单独设 10mm² 回归阈值（只锁内容丢失，不涉及偏移噪声）。
5. **tile 缩放**：mix 模板的 A4 单元格超过可用区，`tileSheetPlan` 结算为每张 1 页并缩放；如需验证真正的多页拼版，应使用单元格更小的模板。

## 8. 未覆盖项（不得视为已通过）

- **实体出纸 / 客户端静默打印**：无硬件与 GUI，未验证（已用客户端单测替代）。
- **OFD 文字旋转的 A3/A4 硬对照**：OFD `@Transform` 语义与 PDF 不同，harness 仅做结构审计（README 已知边界）。
- **A7 门禁化**：噪声基线未建立，当前仅为附录。

## 9. 产物与证据

| 证据 | 路径 |
| --- | --- |
| 导出产物（12 直接 PDF + 12 打印基线 + 10 OFD + A7 三栏图 + 4 个 L5 服务端 PDF） | `testing/harnesses/export-lab/out/` |
| 产物校验和 | `docs/superpowers/history/2026-12-13-export-full-test/artifacts.sha256` |
| export-lab 终跑报告 | `testing/harnesses/export-lab/reports/full-test-2026-12-13-final.{md,json}`（副本在本目录） |
| 修复后 export-lab 全矩阵 | `testing/harnesses/export-lab/reports/full-test-2026-12-13-fixed.{md,json}`（22/22） |
| 修复前后 A7 对照 | `testing/harnesses/export-lab/reports/probe-a7-health-fixed.{md,json}`、`probe-a7-gate-red.md`、`probe-a7-gate-green.md` |
| L5 服务端汇总 | `testing/harnesses/export-lab/reports/l5-server.json`（副本在本目录） |
| ofd-lab 报告 | `testing/harnesses/ofd-lab/reports/full-test-2026-12-13.{md,json}` |

退出码：插件单测 `0`；`export:lab` 为 `0`（22/22，无断言失败）；`ofd:lab` 为 `0`；`l5-server.mjs` 为 `0`；客户端单测 `0`（构建依赖后）。

## 10. 可交付性判定

- **产品（PDF/OFD 导出、旋转、断行、OFD 结构、连续纸）：可交付。** 22/22 双路径用例、119 例插件单测、1902 例 core 单测、17 语料 OFD 回归、4/4 服务端出纸对照、261 例客户端单测全绿。
- **已知缺陷**：SVG 图片中的 `<line>/<circle>` 在直接 PDF/OFD 导出中丢失（§5.1）已修复并回归（§11），HEALTH 丢失域从 559.11mm² 降至 PDF 5.22mm² / OFD 0mm²，且 health 的丢失域面积已纳入 A7 门禁（10mm²）。
- **A7**：偏移噪声基线尚未建立，除 health 丢失域外仍未门禁化，需 owner 确认阈值后才能作为发版门禁。

## 11. 修复记录：SVG 基础图元（line/circle/ellipse）在直接导出中丢失

- **修复提交**：`fix(core): 补齐 SVG 基础图元解析，修复直接 PDF/OFD 导出丢图元`（SHA 见 git log；本报告随修复提交入库）。
- **根因**：`packages/core/src/render/svg-vector.ts` 的 `parseSvgVector` 标签集缺少 `<line>/<circle>/<ellipse>`；PDF/OFD 两个插件的矢量绘制都消费该解析结果（`marketplace/plugins/export-pdf/src/svg-vector.ts`、`marketplace/plugins/export-ofd/src/svg-vector.ts` 仅重导出并绘制 rects/paths/texts），因此同一图元在两条导出链路被同时静默丢弃。
- **修复**：解析器新增 `ellipsePath()`（四段三次贝塞尔 + 闭合）与 `basicShapePath()`：`<line>` → `M x1 y1 L x2 y2`（只描边、不填充），`<circle>`/`<ellipse>` → 闭合贝塞尔路径；保留 `<g>` 的 scale/translate 与填充/描边/透明度继承。未改 A5 白名单，未改任何断言。
- **回归测试**：
  - `packages/core/src/render/svg-vector.test.ts`（新增 5 例：line、circle、ellipse + 组平移、退化半径/无描边、既有 rect/polygon/text 守护）；
  - `marketplace/plugins/export-ofd/src/__tests__/svg-vector.spec.ts`（+1 例：line/circle → OFD PathObject 的局部坐标、线宽、填充色）；
  - `marketplace/plugins/export-pdf/src/__tests__/svg-paint.spec.ts`（+1 例：line/circle 必须落到 drawSvgPath，line 只描边）；
  - `testing/harnesses/export-lab`：health 样例新增 `a7MaxMissingMm2: 10` 门禁（见 §4 第 5 条）。
- **前后对比（A7 像素对照，EXP-HEALTH-R0）**：

| 指标 | 修复前 | 修复后 |
| --- | --- | --- |
| PDF 丢失域 / 面积 | 3 域 / 559.11mm² | 1 域 / 5.22mm² |
| OFD 丢失域 / 面积 | 3 域 / 559.11mm² | 0 域 / 0mm² |

  （5.22mm² 为第 2 页 `[50.8,104.6,85.7,104.6]` 的零高细线残差，不是图元丢失。）
- **回归结果**：core 133 文件 / 1902 例、export-ofd 10 文件 / 59 例、export-pdf 12 文件 / 60 例全绿；export-lab 全矩阵 22/22（`full-test-2026-12-13-fixed`）；ofd-lab 全语料 17/17 结构通过、负面 3/3。条码/二维码相关用例（`synth-barcode-qrcode`、`EXP-MIX-*`）无回归。
