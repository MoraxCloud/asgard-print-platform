# OFD A2 修复（方案 A+B）· 实施报告

## 0. 结论（是否修复、export:lab 前后对比）

- **已修复**。方案 A（两个插件的行盒按 `left` 回退断行，含长文本二分分支）根治误合并；方案 B（OFD `toCharAdvancesMm` 非正步兜底 + `DELTA_X_FALLBACK` 告警）作为安全网。未放宽 `ofd-reader` 的 A2 判据，未改 core / testing / AGENTS.md。
- `export:lab` 全矩阵由 **15/18 → 18/18 PASS**（修复前 3 条 A6 均为 `EXP-HEALTH-*-ofd` 的 A2 `TextObject ID=27`；修复后 18 例异常 0 条，门禁档 12/12 全绿）。
- 产物级复核：体检报告第 1 页原单对象 27 字（DeltaX 含 0）已拆为 `ID=27`「…请及时」24 字（23 步全正）与 `ID=28`「就诊。」3 字（DeltaX `2.919 2.923`），与浏览器打印的两行一致；正常用例未触发 `DELTA_X_FALLBACK` 告警，说明 A 已覆盖，B 仅作兜底。

## 1. 改动文件与要点

| 文件 | 要点 |
| --- | --- |
| `marketplace/plugins/export-pdf/src/dom-probe.ts` | 新增 `firstBacktrackingChar()`：对 `[pos,end)` 逐码点比较相邻 Range `left`，回退超过 `max(1, 字高×0.5)` 即返回断行索引；在 `extractTextLineBoxes` 的线性/二分分支**统一之后**截断 `end`，两路都生效；每行仍独立 `spanRect` 计算行盒。 |
| `marketplace/plugins/export-ofd/src/dom-probe.ts` | 同一断行逻辑（按代理对步进兼容 surrogate）；`toCharAdvancesMm` 导出并支持 `fontSizePx` + `onFallback`：非正步优先取相邻正步中位数、其次取本行正步中位数、最后按字号估计，绝不输出 0/负数，发生兜底时回调一次；`probeDocument` 内新增 `warnDeltaFallback(pageIndex, elementId)`，按「页+元素」去重，通过 `emitWarning` 发 `DELTA_X_FALLBACK`。 |
| `marketplace/plugins/export-ofd/src/types.ts` | `OfdExportWarning.code` 增加 `'DELTA_X_FALLBACK'`。 |
| `marketplace/plugins/export-ofd/src/i18n/{zh-CN,en-US}.json` | 新增 `export-ofd.warning.deltaXFallback` 文案，避免硬编码。 |
| `marketplace/plugins/export-ofd/src/index.ts` | 导出 `toCharAdvancesMm`、`extractTextLineBoxes` 供单测。 |
| 两插件 `dist/`（`index.js` / OFD 的 `index.d.ts` / `i18n/*.json`） | `npm run build -w ...` 重建，未手改。 |
| 两插件 `src/__tests__/dom-probe.spec.ts` | 新增可控 Range 桩与 5 条测试（见第 2 节）。 |

未触碰 `marketplace/plugins/export-pdf/src/exporter.ts`、`export-ofd/src/exporter.ts`；无 `git add -A`、无提交、未重启 dev server。

## 2. 新增/更新测试与结果

| 测试 | 覆盖 | 结果 |
| --- | --- | --- |
| PDF `dom-probe.spec.ts`：软换行（线性分支） | `ABCDEFGHIJKL`，第 8 码点 `left` 回退、top 仅差 2px → 拆成 `ABCDEFGH` / `IJKL` | PASS |
| PDF `dom-probe.spec.ts`：长文本二分分支 | 80 字符，第 70 码点回退 → 拆成 70 / 10 字符两行 | PASS |
| OFD `dom-probe.spec.ts`：软换行 + 步进 | 同一 Range 桩经 `probeDocument` → 两个 `textLine`，每行 `charAdvancesMm` 全为正，且**不**发 `DELTA_X_FALLBACK` | PASS |
| OFD `dom-probe.spec.ts`：长文本二分分支 | 同 PDF，80 字符回退点 70 → 70 / 10 | PASS |
| OFD `dom-probe.spec.ts`：`toCharAdvancesMm` 兜底 | `[0,10,5,15]` 的 -5px 步替换为相邻正步中位数 10px（=2.6458mm），告警回调恰好 1 次；`[0,0,0,0]` 全非正时按字号 12px 估计为 3.175mm，6 项断言通过 | PASS |

命令与结果：

- `npm test -w @worm-print-platform/plugin-export-pdf` → 退出码 **0**，12 文件 / **59** 用例全绿（原 57 + 新增 2）。
- `npm test -w @worm-print-platform/plugin-export-ofd` → 退出码 **0**，10 文件 / **58** 用例全绿（原 55 + 新增 3）。中途一次失败系测试自身把 3 个 left 误写成 3 个步（应为 2），已改为 4 个 left；非产品代码问题。
- `npm run build -w @worm-print-platform/plugin-export-pdf` → 退出码 **0**；`npm run build -w @worm-print-platform/plugin-export-ofd` → 退出码 **0**（首次因 `warnDeltaFallback` 误用循环内 `pageIndex` 触发 TS2304，改为显式传参后通过）。

## 3. export:lab 全矩阵结果（逐用例）

命令：`npm run export:lab -- --report ofd-a2-fix-full --keep-artifacts`，退出码 **0**；报告 `testing/harnesses/export-lab/reports/ofd-a2-fix-full.{md,json}`；汇总 **18/18 PASS，异常 0 条**（门禁档 12/12）。

| 用例 | 期望尺寸→导出(mm) | 文字方向 导出/打印 | 文字条数 导出/打印 | OFD 审计 | 结果 |
| --- | --- | --- | --- | --- | --- |
| EXP-MIX-R0-pdf | 210×297/297×210/210×297 → 同 | h/h/h / h/h/h | 29/124/17 / 29/125/17 | — | PASS |
| EXP-MIX-R0-ofd | 同上 → 210×297/297×210/210×297 | — | 166 | ok | PASS |
| EXP-MIX-L90-pdf | 210×297/210×297/210×297 → 同 | h/r90/h / h/r90/h | 29/124/17 / 29/125/17 | — | PASS |
| EXP-MIX-L90-ofd | 同上 | — | 166 | ok | PASS |
| EXP-MIX-L180-pdf | 210×297/297×210/210×297 → 同 | h/r180/h / h/r180/h | 29/124/17 / 29/125/17 | — | PASS |
| EXP-MIX-L180-ofd | 同上 | — | 166 | ok | PASS |
| EXP-MIX-L270-pdf | 210×297/210×297/210×297 → 同 | h/r270/h / h/r270/h | 29/124/17 / 29/125/17 | — | PASS |
| EXP-MIX-L270-ofd | 同上 | — | 166 | ok | PASS |
| EXP-MIX-P90-pdf | 297×210/297×210/210×297 → 同 | r90/h/h / r90/h/h | 29/124/17 / 23/125/17 | — | PASS |
| EXP-MIX-P90-ofd | 同上 | — | 166 | ok | PASS |
| EXP-MIX-P270-pdf | 297×210/297×210/210×297 → 同 | r270/h/h / r270/h/h | 29/124/17 / 23/125/17 | — | PASS |
| EXP-MIX-P270-ofd | 同上 | — | 166 | ok | PASS |
| EXP-HEALTH-R0-pdf | 210×297/210×297 → 同 | h/h / h/h | 46/53 / 46/57 | — | PASS |
| EXP-HEALTH-R0-ofd | 210×297/210×297 → 同 | — | **101**（修复前 100） | ok | PASS |
| EXP-HEALTH-P90-pdf | 297×210/210×297 → 同 | r90/h / r90/h | 46/53 / 44/57 | — | PASS |
| EXP-HEALTH-P90-ofd | 同上 | — | **101** | ok | PASS |
| EXP-HEALTH-P270-pdf | 297×210/210×297 → 同 | r270/h / r270/h | 46/53 / 44/57 | — | PASS |
| EXP-HEALTH-P270-ofd | 同上 | — | **101** | ok | PASS |

备注：体检 OFD 文本对象数由 100 → 101，正是「时…」与「就诊。」拆行的预期 +1，远未触及 A4「条数≈字符数」的退化阈值；PDF 轨条数完全未变，说明 A 的断行只在 OFD 侧改变对象拆分，不影响双路径方向/条数判据。体检 OFD 仍有既有 `MISSING_GLYPH`（²/↑）告警，属字体字形覆盖问题，A2 审计 `miss=0`，与本次改动无关。

## 4. ofd:lab 体检语料结果

命令：`npm run ofd:lab -- --corpus template-health-report --report ofd-a2-fix-health`，退出码 **0**。

- 结构体检 **1/1** 通过，A1~A9 错误 **0**（A2 DeltaX 错误 **0**，A6 路径语法错误 0），负面用例 **3/3** 通过。
- 指标：2 页，文本/描边/填充/图 = **101/0/6/0**，缺失字 **0**，几何中位 0.612mm，像素差异 **1.694%**，OFD 体积 1101.5KB，耗时 236ms。
- 报告：`testing/harnesses/ofd-lab/reports/ofd-a2-fix-health.{md,json}`。
- 与修复前对比：同一语料 `ofd-a2-round3` 为 `ok=false err=1`（ID=27 DeltaX=0），本次 `ok=true err=0`。像素差异 1.622% → 1.694% 属拆行后字盒定位变化，仍在 ofd-lab 既有容差内且结构审计全绿。

## 5. 未覆盖与风险

1. **B 的线上路径未被真实用例触发**：`DELTA_X_FALLBACK` 仅由单测直接调用验证；正常导出中 A 已消除回退，告警通道端到端未产出该告警，需依赖后续异常模板检验。
2. **断行阈值 `max(1, 字高×0.5)` 的边界**：极端字体/缩放下同一行的字符 left 可能因字距调整产生小幅回退而被误断为两行；当前 export:lab 18 例与 ofd-lab 全语料几何 diff 未发现，但不排除长表格/水印/旋转特殊字形的边缘场景。
3. **代理对处理**：OFD 的 `firstBacktrackingChar` 按代理对步进，PDF 仍按码元步进（与其 `charRectAt` 一致）；含 emoji/生僻字且恰好在回退点附近时，两插件断行位置可能相差一个码元，本轮未构造该语料。
4. **字体缺字（²/↑）未处理**：体检报告仍发 3 条 `MISSING_GLYPH`，不触发 A2 阻断，但阅读器可能显示替代字形；属独立字体覆盖议题。
5. **服务端 PDF / 客户端静默打印**未纳入本轮验收（L5 缺口），本轮只覆盖浏览器直出 + 打印引擎双路径与 ofd-lab。
6. **harness 产物**：`testing/harnesses/export-lab/out/` 与两份新报告由验收命令生成（前者 git-ignored）；未修改 testing/ 下任何源码、判据或 harness 配置，未清理并发会话文件。
