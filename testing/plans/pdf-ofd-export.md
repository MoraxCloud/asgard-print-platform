# PDF / OFD 导出验收测试方案

> 状态：规范层唯一真源（v1.1，2026-12-13 增补 A7 像素对照判据；v1.0，2026-12-13）。本文回答「测什么、怎么判、何时必须跑」；
> 执行入口见文末「追溯与运行」。验收要求源自 `.agents/skills/worm-print-acceptance/SKILL.md` 发布前全量门禁。

## 1. 范围与触发面

以下路径为本文覆盖范围与发布前全量门禁关注面；改动命中时开发期按需自测，发布前由 `worm-print-acceptance` 执行全部门禁档用例：

- `marketplace/plugins/export-pdf/`、`marketplace/plugins/export-ofd/`（含 `dist` 漂移）
- `packages/core/src/render/`（转子 `css-builder`、`html-generator`、分页、`types.ts` 纸张/出纸尺寸）
- `packages/core/src/print/`（`pipeline.ts`、`multi-template.ts`、`pdf-spec.ts` 等导出参数组装）
- `services/render/`（服务端出纸）

不在本文范围：设计器编辑态交互（见 canvas 轨）、真机打印机物理出纸（L5 人工抽验，另立证据）。

## 2. 测试分级

| 级 | 内容 | 载体 | 环境 | 频率 |
| --- | --- | --- | --- | --- |
| L0 | 单元：转子矩阵、坐标换算、命令生成 | 各插件 `src/__tests__/*.spec.ts`（node） | 无 DOM | 每次提交 |
| L1 | DOM 探测：旋转继承、文本行提取、回退路径 | `dom-probe.spec.ts` 等 | happy-dom（仅测回退逻辑） | 每次提交 |
| L2 | 集成：真实 Chromium 出产物，字节级断言 | harness 直接导出轨 | Playwright headless | 门禁 |
| L3 | 基线对照：同一打印 HTML 的浏览器打印引擎产物 vs L2 产物（A7 像素对照即在此级：指标对照 + 栅格化连通域偏移，见 §4.3、§5 第 8 步） | harness 双路径轨 | Playwright headless | 门禁 |
| L4 | 语料回归：全模板 × 双格式几何/像素/文本 diff | `npm run ofd:lab` | Playwright headless | 发版 |
| L5 | 三端与真机：render 服务端 PDF、client 静默打印、实体出纸 | 在线时并入 harness 扩展列 / 人工 | 实际环境 | 发版抽验，离线必须记录「未覆盖」 |

**分层原则**：happy-dom 无真实排版，L1 全绿不能证明几何正确；凡涉及页尺寸、旋转、文本布局的结论必须出自 L2/L3 的真实 Chromium 产物。

## 3. 固定样例（等价类，缺一不可）

| ID | 样例 | 模板真源 | 入选理由（覆盖的等价类） |
| --- | --- | --- | --- |
| S-MIX | 纵横混排 · 销售订单确认单 | `demos/templates/template-multipage-mixed-orientation.json` | 多页逐页方向切换（纵/横/纵）、277mm 版心、重复表头、小计/合计、跨页页脚；转子缺陷历史复现载体 |
| S-HEALTH | 健康体检报告 | `demos/templates/template-health-report.json`（源：`skills/worm-print/assets/templates/health-report.template.json`） | A4 纵向多页报告、表格切片分页、`{pageIndex}/{totalPages}`、图片随表格下推、`{list.field}` 列绑定 |
| S-CONT | 连续纸（针式三联） | `demos/templates/template-dot-matrix-triplicate.json` | 连续纸无转子语义（core 规定连续纸不输出转子） |
| S-TILE | 拼版 a4-tile | harness 内以 S-MIX 数据 + `layoutMode:'a4-tile'` 合成 | 拼版×旋转组合（ROTATION-REPORT 遗留不确定点 1） |

门禁档 = S-MIX + S-HEALTH；S-CONT / S-TILE 为发版档（full）。

## 4. 用例矩阵与判据

### 4.1 旋转档组合设计

不做全组合，按 pairwise + 历史缺陷强制项：

| 档 ID | 设置 | 必测理由 |
| --- | --- | --- |
| R0 | outputRotation=0 基线 | 对照组，且是 A3 的基线来源 |
| L90 / L270 | 横向页 90°/270° | 页尺寸交换，历史缺陷主形态 |
| L180 | 横向页 180° | **页尺寸不变，最易漏检**（ROTATION-REPORT §5） |
| P90 | 纵向页 90° | 证明缺陷与混排无关（单页纵向同样触发） |

### 4.2 用例清单（ID 规则：EXP-{样例}-{旋转档}-{格式}，双路径共用一个 ID）

| 用例 ID | 门禁档 | 断言 |
| --- | --- | --- |
| EXP-MIX-R0-PDF / EXP-MIX-R0-OFD | ✅ | A1 A2 A4 A5 A6 A7 |
| EXP-MIX-L90-PDF / -OFD | ✅ | 同上 + A3 |
| EXP-MIX-L180-PDF / -OFD | ✅ | 同上 + A3 |
| EXP-MIX-L270-PDF / -OFD | full | 同上 + A3 |
| EXP-MIX-P90-PDF / -OFD | full | 同上 + A3 |
| EXP-HEALTH-R0-PDF / -OFD | ✅ | A1 A2 A4 A5 A6 A7 |
| EXP-HEALTH-P90-PDF / -OFD | ✅ | 同上 + A3 |
| EXP-HEALTH-P270-PDF / -OFD | full | 同上 + A3 |
| EXP-CONT-R0-PDF / -OFD | full | A1 A2 A4 A5 A6 A7（不得出现转子） |
| EXP-TILE-R0-PDF / EXP-TILE-L90-PDF | full | A1 A2 A5 A7（拼版页尺寸按格计算） |

**A7 适用范围**：有浏览器打印基线的用例——门禁档（EXP-MIX-R0 / L90 / L180、EXP-HEALTH-R0 / P90 的 PDF 与 OFD 轨）与发版档全矩阵（含 EXP-CONT、EXP-TILE）均适用。两个前置现状：
1. OFD 用例当前不产浏览器打印基线——harness 须为每个 OFD 用例产同名 `.print.pdf` 基线，或复用同场景 `-PDF` 用例基线（同一次运行内同一 HTML，二者等价，实现时二选一并在 harness 注释写明）。
2. 分阶段接入（owner 2026-12-13 已确认）：**第一阶段门禁档 ✅ 用例先挂 A7，发版档随全矩阵跟进**。理由：A7 依赖的连通域匹配算法不存在（现有 `diffPixels` 只出差异率，见 §5 第 8 步），跨渲染引擎（OFD Canvas 渲染器 vs Chromium）的系统性排版噪声需先实测建立噪声基线再正式门禁，避免首月误报疲劳；噪声基线建立期间 A7 结果以报告附录输出、暂不计入退出码（时限与解除条件在 harness 实现任务中约定）。

### 4.3 判据（每条可断言，禁止「看起来正常」）

| ID | 判据 | 阈值 | 来源 |
| --- | --- | --- | --- |
| A1 | 逐页 MediaBox vs 模板期望（含旋转交换） | 误差 ≤ 0.5mm | 既有报告实践 |
| A2 | 页数、`/Rotate`、逐页页脚「第 n 页 / 共 N 页」连续一致 | 精确 | 同上 |
| A3 | 旋转页文字 transform 方向 class（h/r90/r180/r270）与浏览器打印产物一致 | 精确 | L90 根因判读法 |
| A4 | 文本退化防护：产物文字**条数 ≈ 字符数**即判红（历史缺陷特征 530 条/553 字；健康整行时应远小于）。不用「导出/打印条数比值」判定——Chromium 断行与探测整行是两种排版，跨引擎比值噪声大（实测 29 vs 23 曾误报）。另含「打印有文字而导出为 0」硬判 | 绝对特征 | run.mjs 实践 + export-lab 实测修正 |
| A5 | 无异常：pageerror / alert / 下载 failure = 0；console 仅白名单噪声（`ws://127.0.0.1:175xx` 探测被拒） | 精确 | 报告实践 |
| A6 | 产物有效：PDF 头 `%PDF-1.`、字节 > 0；OFD 可被 ofd-reader 解析且结构审计 0 严重错误 | 精确 | 字节校验约定 |
| A7 | **像素对照**：同一用例以浏览器打印 PDF（`page.pdf({ preferCSSPageSize: true })` 产物，即 Web 端文件）为基线，直接导出 PDF 产物与 OFD 产物分别与它逐页栅格化做差异图。同页差异图中每个差异连通区域视为一个「元素」：任一元素相对基线的位置偏移 ≤ **5mm**；元素在两侧一一匹配——只在产物侧出现算「新增」、只在基线侧出现算「丢失」，均判红。栅格化口径、差异判定算法与失败输出见 §5 第 8 步 | 单元素最大偏移 ≤ 5mm（精确，不得收紧或放宽）；新增/丢失元素数 = 0 | owner 2026-12-13 决策 |

浏览器打印轨自身还充当「相对基线」：A3/A4 的对照物是**同一份打印 HTML** 经 `page.pdf({ preferCSSPageSize: true })` 的产物，而非跨版本 golden——避免浮点与环境抖动误报。A7 沿用同一基线定义：`.print.pdf` 即「Web 端文件」，PDF 轨与 OFD 轨产物都与它做像素对照。

## 5. 执行规程（双路径，harness = `testing/harnesses/export-lab`）

1. 样例模板入库 `demos/templates/`（S-HEALTH 源为技能资产，带来源注释）；printData fixture 版本化在 `testing/harnesses/export-lab/fixtures/`（S-HEALTH 用官方配套 `health-report.data.json`，S-MIX 从 demo 示例库抽取）。
2. 旋转档通过**深拷贝模板 JSON 注入 `pages[i].outputRotation`** 实现——UI 设旋转的全部效果就是写该字段（等价性已由 `2026-12-13-export-rotation-regression/run.mjs` 的 `templateAfter` 快照证明），渲染与导出链路对来源无感；导出 harness 不拉入 canvas 设计器 UI（属设计器面，正交）。
3. 在 headless Chromium 内以 core `renderHtmlPages`（`@worm-print-platform/core/browser`，浏览器内量测分页，与服务端/宿主同构口径）产出**唯一一份**打印 HTML 与 `pagePaperMm[]`。
4. **直接导出轨**：该 HTML 按宿主 HTML 分支喂 `exportToPdf` / `exportToOfd`，产物落 `testing/harnesses/export-lab/out/`。
5. **浏览器打印轨**：同一份 HTML 经 harness 静态服务器 `/__print/<case>.html` 路由回吐（不用 `setContent`——about:blank 基址会破坏 `@font-face` 相对 URL 造成环境性字体回退误报），`emulateMedia({ media: 'print' })` + `page.pdf({ preferCSSPageSize: true })`。
6. node 侧指标抽取：pdf-lib（MediaBox/`/Rotate`）+ pdfjs legacy `getTextContent`（transform class、命令数）；OFD 用 ofd-reader 审计。按 §4.3 断言。
7. 字体供给：`/fonts → demos/assets/fonts` 映射 + `normalizeTemplateFontsForOffline` 离线重映射（复用 `testing/harnesses/ofd-lab/src/corpus.mjs` 真源），禁止外链字体。
8. **A7 像素对照出图**（规范先行，harness 实现另行任务；本节只定义口径，引用路径均为仓库现有真源）：
   - 两侧图像在同一 headless Chromium 会话内产出：
     - 基线侧（Web 端文件）：浏览器打印轨 `.print.pdf`（`out/` 内既有产物）→ 复用 `testing/harnesses/ofd-lab/src/pdf-reader.mjs` 的 `readAndRenderPdf(page, bytes, baseUrl, dpi)`（Chromium + pdfjs）出逐页 PNG；
     - 直接导出 PDF 侧：`out/<caseId>.pdf` → 同一 `readAndRenderPdf` 出图；
     - OFD 侧：`out/<caseId>.ofd` → `readAndAuditOfd` 解包 + `testing/harnesses/ofd-lab/src/ofd-canvas-renderer.mjs` 的 `renderOfdPagesToPng(page, audit, dpi)` 出图。`testing/harnesses/ofd-lab/render-ofd/` 的 Java `OfdToPng`（ofdrw）仅作人工复核交叉渲染器，不参与门禁判定。
   - 栅格化口径：三方共用同一 `dpi` 参数（可配置，**默认 150 DPI 起步**，历史 ofd-lab 轨为 144，噪声基线实测后可调，但像素口径必须两侧一致）；mm→px 统一 `px = mm × dpi / 25.4`；按页号逐页对齐，不做亚像素配准——5mm 容差本身即为吸收未配准噪声。
   - 差异判定算法：① 逐像素颜色距离（通道最大绝对差）> 阈值 → diff mask，阈值初值 20（沿用 ofd-lab `src/diff.mjs` 的 `diffPixels` 既有约定）；② 形态学膨胀（半径 ≈ 1px）吸收抗锯齿/字体 hinting 细缝；③ 连通域标注；④ 产物侧与基线侧连通域按「包围盒 IoU + 面积」贪心匹配，匹配域质心差换算 mm 即偏移量。判红条件：任一匹配域偏移 > 5mm；未匹配域（仅一侧出现）且面积 ≥ 噪声下限 → 新增/丢失。噪声下限与膨胀半径、IoU 阈值属实现参数，首轮噪声基线实测后固化进 harness 并在报告元数据记录。
   - 失败输出：页号、两侧连通域包围盒（mm）、偏移量（mm）、匹配方式、diff 三联图与两侧单页 PNG 路径（沿用 `out/` 约定，`--keep-artifacts` 保留；A7 判红用例自动保留）。
   - 现有能力边界：ofd-lab `src/diff.mjs` 的 `diffPixels` 只产逐像素差异率与三联图，**无连通域匹配与偏移量测量**——A7 断言不可复用其结论，需在 export-lab 新增 `src/pixel-diff.mjs`（出图编排 + 连通域匹配 + 偏移测量），`assert.mjs` 增加 A7 分支；render 函数跨 harness 复用 ofd-lab 真源，判据只存在于本文件与 assert 实现两处（`testing/README.md` 第 3 步约定）。

## 6. 准入 / 准出

- **准入**：`npm test -w <插件包>` 全绿；`npm run build` 后 `git status` 无 dist 漂移。
- **准出（改动提交）**：§4.2 门禁档 ✅ 用例全绿，报告落盘。
- **准出（发版）**：全矩阵 + L4 语料回归 + L5 抽验；服务端/客户端链路离线时必须在报告中写「未覆盖 + 原因」，不得默认通过。
- **A7 档位与失败处理**：A7 对门禁档 ✅ 用例是门禁判据、对发版档全矩阵是发版判据（接入阶段按 §4.2 的分阶段安排：噪声基线建立期内先附录输出、暂不计退出码，解除条件由 harness 实现任务约定并回填本节）。A7 判红时**不得放宽 5mm 阈值、不得裁剪差异区域或降采样绕开判定**——先按失败输出定位根因：属导出/转子真实缺陷即修复并重跑全矩阵；属跨引擎系统性渲染噪声记录实测数据、提请 owner 决策后才允许调整实现参数（颜色阈值/膨胀半径/噪声下限），偏移阈值 5mm 本身不动。

## 7. 证据规范

每轮执行在 `docs/superpowers/<日期>-<主题>/` 留：命令与退出码、逐用例结果表（模板见 `docs/superpowers/history/2026-12-13-export-rotation-regression/SUMMARY.md`）、产物指标 JSON；产物字节放临时目录不入库。A7 判红用例的 diff 三联图与两侧单页 PNG 必须拷入证据目录（`out/` 会被清理，截图是事后定位的唯一依据）。

## 8. 追溯与运行

| 层 | 位置 |
| --- | --- |
| 强制入口 | `.agents/skills/worm-print-acceptance/SKILL.md` 发布前全量门禁 |
| 执行路由 | `.agents/skills/worm-print-acceptance/references/export.md` |
| L2/L3 自动化 | `npm run export:lab`（`testing/harnesses/export-lab/`）；用例 ID 与本文件 §4.2 同构（`EXP-{样例}-{档}-{格式}`），报告落 `testing/harnesses/export-lab/reports/` |
| L0/L1 既有用例 | `export-pdf`：`rotor.spec.ts`（矩阵数学）、`dom-probe.spec.ts`（探测回退）等 12 spec；`export-ofd` 对称 9 spec |
| L4 | `npm run ofd:lab`（S-MIX 已登记「真实3」；S-HEALTH 已登记「真实9」） |
| A7 像素对照 | 需求来源：owner 2026-12-13 决策（PDF/OFD 产物 vs Web 端浏览器打印 PDF 逐像素对照，单元素最大偏移 ≤ 5mm）。判据已定义于 §4.3 / §5 第 8 步，**harness 未实现**——后续任务：export-lab 新增 `src/pixel-diff.mjs` + `assert.mjs` A7 分支 + OFD 用例打印基线配对；建立跨引擎噪声基线后按 §6 转门禁。实现前 A7 以本文件为规范真源 |
| 历史缺陷 | 任务 14（PDF 转子不继承，已修复，`2026-12-13-export-rotation-regression/` 人工回归 + harness 固化）；任务 15（OFD 旋转填充色，harness 覆盖不到，需像素轨——A7 即该像素轨判据，实现后应验证任务 15 场景可被 A7 红出）；任务 16（OFD DeltaX 叠绘，harness 首现，2026-12-13 `full.md`）；L5 缺口对应 tasks.md 验收缺口 5 |
