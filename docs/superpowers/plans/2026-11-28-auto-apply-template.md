# AI 方案自动生成即写回 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 AI 助手生成模板修改方案后立即写回画布，不再显示确认卡等待用户点击。

**Architecture:** 在插件 `ui.ts` 的 `sendMessage()` 收到模板修改工具调用后直接计算并调用 `designer.applyTemplate`，移除 `pending` 确认状态与相关 DOM/样式；摘要改走助手消息展示。重建插件 dist 供 demo 消费。

**Tech Stack:** TypeScript、Vitest + happy-dom、原生 DOM。

**Spec:** `docs/superpowers/specs/2026-11-28-auto-apply-template-design.md`

## Global Constraints

- 中文回复/文档/提交信息；UTF-8 无 BOM；单次写入不超过 500 行。
- 最小改动，不重构无关逻辑，不改变工具调用协议与宿主 API。
- `marketplace/plugins/ai-assistant/dist/**` 需入库，改源码后必须重建并提交 dist。
- 保留 `baseRevision` 并发校验与 `onTemplateApplied` 宿主同步。

## Review Focus

- 请求期间画布变化 → 写回必须被拒绝、给出「画布已变化」提示且不调用 `applyTemplate`：Task 1 保留并改造「画布状态重绘不清空草稿」后的作废测试。
- `applyTemplate` 返回 `ok: false` → 必须展示错误、不触发 `onTemplateApplied`：Task 1 新增失败写回测试。
- 模型只回文本、无工具调用 → 不得写回画布：Task 1 新增纯文本回复测试。
- 工具参数非法解析失败 → 不得写回、显示可读错误：Task 1 新增非法参数测试。
- dist 未重建导致 demo 仍显示旧确认卡 → Task 1 重建 dist 并断言 dist 中不再含 `wpa-ai-confirm`。

---

### Task 1: 方案生成即写回

**Files:**
- Modify: `marketplace/plugins/ai-assistant/src/ui.ts`
- Modify: `marketplace/plugins/ai-assistant/src/styles.ts`
- Test: `marketplace/plugins/ai-assistant/src/__tests__/ui.spec.ts`
- Rebuild: `marketplace/plugins/ai-assistant/dist/**`（构建生成，必须提交）

**Interfaces:**
- Consumes: 现有 `mountAIAssistant(options)`、`designer.applyTemplate(template, { baseRevision })`、`onTemplateApplied`。
- Produces: 无确认交互；工具调用后立即写回；失败/作废走消息与错误区展示。

- [ ] **Step 1: 写失败测试（自动生成即写回）**

把 `ui.spec.ts` 中「流式方案显示差异卡，确认后按 baseRevision 写回」改为：点击发送后等待 `applyTemplate` 被调用（不点击任何确认按钮）；断言调用参数、模板标题为「新标题」、`onTemplateApplied` 已调用、`.wpa-ai-confirm` 不存在。

- [ ] **Step 2: 写失败测试（写回失败）**

增加：让 `applyTemplate` 返回 `{ ok: false, message: '写入被拒绝' }`，断言错误文本包含「写入被拒绝」且 `onTemplateApplied` 未被调用。

- [ ] **Step 3: 写失败测试（纯文本无工具调用）**

增加：mock SSE 只返回文本 delta 与 `[DONE]`，断言 `applyTemplate` 未被调用。

- [ ] **Step 4: 写失败测试（非法工具参数）**

增加：工具 `arguments` 为 `{ bad: true }`，断言不调用 `applyTemplate`、错误文本非空。

- [ ] **Step 5: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/plugin-ai-assistant`
Expected: 新/改造的 4 个测试 FAIL，其余 PASS。

- [ ] **Step 6: 实现自动写回并清理确认 UI**

`ui.ts`：删除 `PendingProposal`、`pending`、`renderProposal()`、`confirmProposal()`、差异卡 DOM 与相关 query/按钮监听；`renderBusy()` 不再因 `pending` 禁用发送；在工具调用分支解析后用 `applyTemplateChanges` 得到 `nextTemplate`，调用 `designer.applyTemplate(nextTemplate, { baseRevision: requestSnapshot.revision })`，失败时把 `result.message` 写入错误区与助手消息，成功时把摘要/差异写入助手消息并触发 `onTemplateApplied`。`styles.ts` 删除 `wpa-ai-proposal*` 规则。

- [ ] **Step 7: 运行测试确认通过**

Run: `npm test -w @worm-print-platform/plugin-ai-assistant`
Expected: 全部 PASS（含原有画布变化作废测试）。

- [ ] **Step 8: 重建 dist 并验证 demo 构建**

Run: `npm run build -w @worm-print-platform/plugin-ai-assistant`
然后确认 `grep -c 'wpa-ai-confirm' marketplace/plugins/ai-assistant/dist/ui.js` 为 0。
Run: `npm run build --prefix demos/apps/vue3`
Expected: 构建成功。

- [ ] **Step 9: 浏览器实测**

在已运行的 Vue3 demo 中发送一条简单修改指令；断言面板无「确认应用」按钮且模板立即变化。

- [ ] **Step 10: 提交**

提交源码、测试、dist 与本计划/设计文档：`feat: AI 修改方案生成后自动写回画布`。
