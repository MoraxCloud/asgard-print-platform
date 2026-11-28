# 移除 AI 助手悬浮按钮 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 删除 AI 助手插件自带的悬浮入口，只保留宿主顶部「AI 助手」按钮。

**Architecture:** 移除 `ui.ts` 中 launcher 的 DOM、引用、显隐切换与监听，以及 `styles.ts` 中的对应 CSS；重建 dist 供 demo 使用。面板开关完全由 `AIAssistantHandle.open()/close()` 和宿主顶部按钮驱动。

**Tech Stack:** TypeScript、Vitest + happy-dom、原生 DOM。

**Spec:** `docs/superpowers/specs/2026-11-28-remove-ai-launcher-design.md`

## Global Constraints

- 中文回复/文档/提交信息；UTF-8 无 BOM；单次写入不超过 500 行。
- `marketplace/plugins/ai-assistant/dist/**` 需入库，源码改动后必须重建并提交 dist。
- 最小改动，不重构无关逻辑，不改变面板交互与宿主 API。

## Review Focus

- 面板关闭后宿主顶部按钮必须能再次打开：Task 1 改造「关闭后可重新打开」测试，用 `handle.open()` 验证。
- 页面不得残留悬浮入口 DOM：Task 1 断言 `.wpa-ai-launcher` 为 null。
- 样式与 dist 不得残留 launcher 选择器：Task 1 对 `dist/ui.js`、`dist/styles.js` 做 grep 计数为 0。
- `dispose()` 幂等清理不能被破坏：Task 1 保留原有 dispose 断言。
- dist 未重建会导致 demo 仍显示悬浮按钮：Task 1 重建 dist 并验证 demo 构建与浏览器表现。

---

### Task 1: 删除悬浮入口

**Files:**
- Modify: `marketplace/plugins/ai-assistant/src/ui.ts`
- Modify: `marketplace/plugins/ai-assistant/src/styles.ts`
- Test: `marketplace/plugins/ai-assistant/src/__tests__/ui.spec.ts`
- Rebuild: `marketplace/plugins/ai-assistant/dist/**`（构建生成，必须提交）

**Interfaces:**
- Consumes: 现有 `mountAIAssistant(options)` 与 `AIAssistantHandle.open()/close()/dispose()`。
- Produces: 无 launcher DOM/样式/监听；开关仅经 handle API 与宿主按钮。

- [ ] **Step 1: 写失败测试**

把 `ui.spec.ts` 中「关闭后可重新打开，dispose 幂等清理全部浮层」改为：`mounted.close()` 后断言面板 `is-hidden`，调用 `mounted.open()` 后面板恢复；并断言 `document.querySelector('.wpa-ai-launcher')` 为 null；保留 dispose 两次与浮层清理断言。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/plugin-ai-assistant`
Expected: 该测试 FAIL（仍能查到 launcher）。

- [ ] **Step 3: 实现删除**

`ui.ts` 删除 launcher 按钮 DOM、`launcher` 查询、`open()`/`close()` 中对 `launcher.hidden` 的赋值、`launcher.addEventListener('click', open)`；`styles.ts` 删除 `.wpa-ai-launcher` 规则。

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test -w @worm-print-platform/plugin-ai-assistant`
Expected: 全部 PASS（35 个测试）。

- [ ] **Step 5: 重建 dist 并验证构建**

Run: `npm run build -w @worm-print-platform/plugin-ai-assistant`
断言 `grep -c 'wpa-ai-launcher' marketplace/plugins/ai-assistant/dist/ui.js` 与 `dist/styles.js` 均为 0。
Run: `npm run build --prefix demos/apps/vue3`
Expected: 构建成功。

- [ ] **Step 6: 浏览器实测**

在已运行的 Vue3 demo 中刷新并点击顶部「AI 助手」打开面板 → 点击关闭 → 再次点击顶部按钮打开；断言页面无悬浮按钮。

- [ ] **Step 7: 提交**

提交源码、测试、dist 与本计划/设计文档：`feat: 移除 AI 助手悬浮按钮，仅保留宿主入口`。
