# 图表元素导出告警实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PDF 与 OFD 导出插件遇到图表元素时发出明确的 `CHART_UNSUPPORTED` 结构化告警，同时保留现有可还原输出，不阻断导出。

**Architecture:** 只在两个市场插件内部改动：DOM 实测路径识别图表容器 `.echarts-canvas-element`；Node 回退路径按图表专属 options 键识别。告警按元素去重，文案走 `core/i18n`。不改 core 导出契约，不让导出插件依赖 echarts 插件。

**Tech Stack:** TypeScript、tsup、Vitest、happy-dom、@worm-print-platform/core。

**Spec:** 本次会话已批准的短设计（2026-12-10，图表元素导出告警）。

## Global Constraints

- 仅矢量模式告警；`renderMode: 'bitmap'` 或 `fallbackToBitmap: true` 时不告警。
- 不改变现有绘制行为，不跳过图表元素。
- 每个元素每次导出最多告警一次。
- 告警码统一为 `CHART_UNSUPPORTED`。
- 新增文案必须在 `src/i18n/zh-CN.json` 与 `en-US.json` 同时提供。
- 跨包引用只走 `@worm-print-platform/core` 的 `exports` 子路径。
- 不手工修改 `dist/`；由包构建生成。

## Review Focus

- 图表元素在页眉/页脚或多页重复出现时是否只告警一次。
- 位图回退模式下是否错误告警。
- DOM 路径中图表容器缺少 `data-element-id` 时是否仍能稳定去重且不误告警其他 SVG。

---

### Task 1: PDF 导出插件图表告警

**Files:**
- Modify: `marketplace/plugins/export-pdf/src/types.ts`
- Modify: `marketplace/plugins/export-pdf/src/dom-probe.ts`
- Modify: `marketplace/plugins/export-pdf/src/exporter.ts`
- Modify: `marketplace/plugins/export-pdf/src/i18n/zh-CN.json`
- Modify: `marketplace/plugins/export-pdf/src/i18n/en-US.json`
- Modify: `marketplace/plugins/export-pdf/README.md`
- Test: `marketplace/plugins/export-pdf/src/__tests__/dom-probe.spec.ts`
- Test: `marketplace/plugins/export-pdf/src/__tests__/export-pdf.spec.ts`

**Interfaces:**
- Produces: `PdfExportWarning['code']` 新增 `'CHART_UNSUPPORTED'`。
- Produces: i18n 键 `export-pdf.warning.chartUnsupported`，参数 `{ id }`。
- Produces: 内部判定 `isChartElement(type: string, options: Record<string, unknown>): boolean`。

- [ ] **Step 1: 写失败测试（DOM 路径）**

在 `dom-probe.spec.ts` 增加用例：`.print-element[data-element-id="chart-1"]` 内放 `.echarts-canvas-element > svg`，断言：
- `warnings` 含 `{ code: 'CHART_UNSUPPORTED', elementId: 'chart-1' }`；
- 同页仍产出该元素的 `kind: 'svg'` 命令（保留部分输出）；
- 重复两页同一 id 时只告警一次。

- [ ] **Step 2: 运行并确认失败**

Run: `npm test -w @worm-print-platform/plugin-export-pdf -- dom-probe.spec.ts`
Expected: FAIL，`CHART_UNSUPPORTED` 不存在或没有告警。

- [ ] **Step 3: 写失败测试（回退路径）**

在 `export-pdf.spec.ts` 增加用例：`pages: []`，模板含一个 `type: 'barChart'`、`options.chartOption` 与 `chartValueFields` 的图表元素，外加一个文本元素；断言：
- `res.warnings` 含 `CHART_UNSUPPORTED` 且 `elementId` 为图表 id；
- 文本元素仍正常出图（页面内容流包含文本）。

- [ ] **Step 4: 运行并确认失败**

Run: `npm test -w @worm-print-platform/plugin-export-pdf -- export-pdf.spec.ts`
Expected: FAIL，没有 `CHART_UNSUPPORTED` 告警。

- [ ] **Step 5: 实现**

1. `types.ts`：`PdfExportWarning['code']` 增加 `'CHART_UNSUPPORTED'`。
2. `i18n/zh-CN.json`：`"export-pdf.warning.chartUnsupported": "图表元素（{id}）暂不支持导出，已保留可还原的部分内容"`。
3. `i18n/en-US.json`：`"export-pdf.warning.chartUnsupported": "Chart element ({id}) is not supported for export yet; any recoverable content was kept"`。
4. `dom-probe.ts`：从 `@worm-print-platform/core/i18n` 引入 `t`；在 `probeDocument` 内建 `warnedChartIds`；walk 到带 `echarts-canvas-element` 类的节点时按 `elementId` 去重发 `CHART_UNSUPPORTED`，随后继续原有遍历。
5. `exporter.ts`：实现 `isChartElement`（`type.endsWith('Chart')` 或 options 含 `chartOption` / `chartDataSource` / `chartCategoryField` / `chartValueFields` / `chartSeriesField` / `chartBubble`）；在 `pushElementCommands` 中按 `el.id` 去重告警，不 `return`，保持原输出路径。
6. `README.md`：在「特性与边界」补一条「暂不支持图表元素」。

- [ ] **Step 6: 运行测试**

Run: `npm test -w @worm-print-platform/plugin-export-pdf`
Expected: 全部通过。

- [ ] **Step 7: 构建**

Run: `npm run build -w @worm-print-platform/plugin-export-pdf`
Expected: 构建成功。

---

### Task 2: OFD 导出插件图表告警

**Files:**
- Modify: `marketplace/plugins/export-ofd/src/types.ts`
- Modify: `marketplace/plugins/export-ofd/src/dom-probe.ts`
- Modify: `marketplace/plugins/export-ofd/src/exporter.ts`
- Modify: `marketplace/plugins/export-ofd/src/i18n/zh-CN.json`
- Modify: `marketplace/plugins/export-ofd/src/i18n/en-US.json`
- Modify: `marketplace/plugins/export-ofd/README.md`
- Test: `marketplace/plugins/export-ofd/src/__tests__/dom-probe.spec.ts`
- Test: `marketplace/plugins/export-ofd/src/__tests__/export-ofd.spec.ts`

**Interfaces:**
- Consumes: Task 1 的告警码命名与识别口径（本包独立实现，不跨包共享）。
- Produces: `OfdExportWarning['code']` 新增 `'CHART_UNSUPPORTED'`；`OfdExportWarning` 新增可选 `elementType?: string`。
- Produces: i18n 键 `export-ofd.warning.chartUnsupported`，参数 `{ id }`。

- [ ] **Step 1: 写失败测试（DOM 路径）**

在 `dom-probe.spec.ts` 增加与 Task 1 同构的用例，断言 `CHART_UNSUPPORTED`、`elementId`、SVG 仍被探测、同一 id 只告警一次。

- [ ] **Step 2: 运行并确认失败**

Run: `npm test -w @worm-print-platform/plugin-export-ofd -- dom-probe.spec.ts`
Expected: FAIL。

- [ ] **Step 3: 写失败测试（回退路径）**

在 `export-ofd.spec.ts` 增加 `pages: []` 的图表模板用例，断言告警存在且其他文本元素仍写入 `Content.xml`。

- [ ] **Step 4: 运行并确认失败**

Run: `npm test -w @worm-print-platform/plugin-export-ofd -- export-ofd.spec.ts`
Expected: FAIL。

- [ ] **Step 5: 实现**

1. `types.ts`：告警码增加 `'CHART_UNSUPPORTED'`，告警对象增加 `elementType?: string`。
2. i18n 中英文各补 `export-ofd.warning.chartUnsupported`。
3. `dom-probe.ts`：与 Task 1 相同的 `.echarts-canvas-element` 去重告警。
4. `exporter.ts`：同样实现 `isChartElement`；`buildNodeFallbackPages` 增加 `emitWarning` 参数并在调用处传入，按 `el.id` 去重告警，不改变输出。
5. `README.md`：在「特性与限制」补一条「暂不支持图表元素」。

- [ ] **Step 6: 运行测试**

Run: `npm test -w @worm-print-platform/plugin-export-ofd`
Expected: 全部通过。

- [ ] **Step 7: 构建**

Run: `npm run build -w @worm-print-platform/plugin-export-ofd`
Expected: 构建成功。

---

### Task 3: 联合验收

- [ ] **Step 1: 两个插件联合测试**

Run: `npm test -w @worm-print-platform/plugin-export-pdf && npm test -w @worm-print-platform/plugin-export-ofd`
Expected: 全绿。

- [ ] **Step 2: 根构建**

Run: `npm run build`
Expected: 构建成功。

- [ ] **Step 3: 人工验证提示**

在 vue3 demo（:9331）中放入图表元素，分别导出 PDF 与 OFD，确认：
- 其余元素正常；
- 返回结果 `warnings` 含 `CHART_UNSUPPORTED`；
- 位图回退模式不出现该告警。
