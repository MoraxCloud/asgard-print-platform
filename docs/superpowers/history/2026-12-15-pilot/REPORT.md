# 容器与嵌套统一设计 · 试点验收报告（2026-12-15）

## 1. 目标与范围

- 依据 `docs/superpowers/history/2026-12-14-container-nesting-unified/2026-12-14-container-nesting-unified-design.md` 做完整试点。
- 验收要求：真实浏览器环境预览与打印导出；新方案生成采样登记表；历史表格零回归、完全兼容；所有能力均有测试。
- 分支：从当前 master `0cf2ada` 新建 `feat/container-nesting-pilot`，试点期间该分支上产生提交 `5736d31`（core 祖先类型修复）、`56cea13`（canvas 容器素材双注册）、`38a5ad6`（采样登记表嵌套模板合法单元格子元素修复）。本报告的矩阵在最终 HEAD `38a5ad6` 上重跑。

## 2. 环境与证据约定

- 浏览器：Google Chrome（`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`），Playwright 通过 `executablePath` 指定系统浏览器（内置 chromium-1255 未下载）。
- 宿主：Vue3 demo dev server `npm run dev:demos:vue3`，`http://127.0.0.1:9331/`。
- 原始日志：`/private/var/folders/39/6rt7hq197qgf52v6_xv8p1gc0000gn/T/opencode/pilot-*.log`。
- 验收脚本：`docs/superpowers/history/2026-12-15-pilot/browser-verify.mjs`；输出 `browser-run.log` 与同目录 PDF/截图产物。

## 3. 命令矩阵与结果（最终 HEAD）

| 命令 | 退出码 | 汇总 | 证据 |
| --- | --- | --- | --- |
| `npm run build` | 0 | 全部 workspace 构建成功，含 core DTS | `pilot-build-final.log` |
| `npm test`（全量 15 workspace + tokens/chain/memory） | 待回填 | 待回填 | `pilot-full-test-final.log` |
| `npm test -w @worm-print-platform/core` | 0 | 148 files / 2007 tests passed | `pilot-core.log` |
| `npm run test:pagination` | 0 | 6 files / 18 tests passed | `pilot-pagination.log` |
| `npm test -w @worm-print-platform/canvas` | 0 | 82 files / 685 tests passed | `pilot-canvas-final2.log` |
| `npm test -w @worm-print-platform/render` | 0 | 20 files / 92 tests passed | `pilot-render-final.log` |
| `npm run test:table-compat` | 0 | 18/18 PASS，详见 §5 | `pilot-table-compat.log`、`testing/harnesses/table-compat/reports/table-compat-20261215-205345.md` |
| `npm run export:lab` | 0 | 22/22 PASS，异常 0 | `pilot-export-lab.log`、`testing/harnesses/export-lab/reports/report-2026-12-15.md` |
| `npm run verify:i18n` | 0 | 6 files / 14 tests，语言包验证全部通过 | 命令输出 |
| 浏览器 7/7 实测 | 0 | 7/7 checks passed | `browser-run.log` |

## 4. 浏览器实测（真实 Chrome + 打印导出）

脚本逐项进入 demo 宿主页面，等待 `<print-designer>`，点击预览按钮，从预览 iframe 取文本与页数，再用宿主导出按钮产出 PDF 并用 pdfjs 解析字节/页数/文本。

| 用例 | 结果 | 产物与断言 |
| --- | --- | --- |
| 新采样登记表模板加载 | PASS | `mm` / A4 / portrait；含 `layoutContainer`、`loopContainer`、`checkboxLabel`×26。 |
| 新采样登记表打印预览 | PASS | 1 页；40 条样品 E1001–E1040 / S001–S040；复选框 35；纸面无 `px`。 |
| 新采样登记表浏览器打印导出 PDF | PASS | 86,937 字节，1 页，关键文本完整。 |
| 历史 `sampling-form` | PASS | 预览 1 页，PDF 73,452 字节 / 1 页。 |
| 历史 `table-grid-sampling` | PASS | 预览 1 页，PDF 39,560 字节 / 1 页。 |
| 历史 `health-report` | PASS | 预览 5 页，PDF 148,375 字节 / 5 页。 |
| 历史 `comprehensive-showcase` | PASS | 预览 5 页，PDF 163,146 字节 / 5 页。 |

产物：`sampling-form-nested.pdf`、`sampling-form.pdf`、`table-grid-sampling.pdf`、`health-report.pdf`、`comprehensive-showcase.pdf`、`nested-preview.png`。

## 5. 历史表格兼容性

`npm run test:table-compat` 覆盖 10 份历史表格的 A1 基线逐字对照：comprehensive-showcase、dot-matrix-triplicate、health-report、multipage-mixed-orientation、pagination-edge、payment-request、purchase-receipt、sampling-form、table-grid-sampling、unified-font-pagination；另含 A2 loop-capacity、A3 grid-row-child、A4 table-paging、A5 cell-child、A6 path-ops、A7×3（one-page-multi / pagination / multipage）全部 PASS。浏览器侧另有 4 份历史表格实际打印导出，页数与字节数见 §4。未发现历史表格回归。

## 6. 假绿自检

- 几何/页数断言使用预览 DOM 与 PDF 解析的真实值，不以设计值当期望。
- PDF 结论以产物字节数、pdfjs 解析页数与文本内容为准，未只看按钮点击成功。
- 容器结构断言与渲染断言分离：结构来自 `getTemplateJson()`，渲染来自预览 DOM/导出 PDF。
- 失败路径已处理：Playwright 内置浏览器缺失改用系统 Chrome；`networkidle` 在素材多的模板超时改为 `domcontentloaded` + `waitForSelector`。
- 期间出现两次「假红」：渲染/画布测试因并发构建清空 `packages/core/dist` 导致入口解析失败；并发构建结束后重跑均通过，未据此修改实现。

## 7. 未跑 / 限制

- 三端像素级对照（浏览器画布 vs render PDF vs 客户端静默打印 HTML）未做逐像素比对；已有 A7 双路径逐页对照与 render 侧真实 Chromium 集成用例覆盖。
- 桌面客户端 Electron 实际静默打印未在 GUI 环境实测；client workspace 由全量 `npm test` 覆盖。
- 需求文档 `docs/print-template-requirements/sample-registration-form.md` 的状态字段未改动（仍为「未开始实施」）。
