# 移除网页端 AI 助手 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 彻底删除网页端 AI 助手插件、本地代理与 canvas 桥接 API，保留桌面 MCP 通道，提交并推送。

**Architecture:** 以 `f41548e^` 为基准恢复所有被 AI 助手改动过的受版本控制文件，删除插件/代理目录与本次新增文档，重建 canvas/marketplace dist，最后全仓残留检查与测试。

**Tech Stack:** git 文件恢复、npm workspaces、Vitest、Vite。

**Spec:** `docs/superpowers/history/2026-11-28-remove-web-ai-assistant/2026-11-28-remove-web-ai-assistant-design.md`

## Global Constraints

- 中文回复/文档/提交信息；UTF-8 无 BOM；单次写入不超过 500 行。
- 删除不可逆，已获用户明确确认；提交前必须验证。
- 桌面 MCP 相关文件（`clients/client`、`packages/mcp`、`demos/shared/template-session.ts`、各 demo `mcp-session.js`）不得删除。
- canvas 契约版本必须回到 `1.4.0`，`PRINT_DESIGNER_METHODS` 不含三个桥接方法。

## Review Focus

- 桌面 MCP 必须继续可用：Task 3 grep 确认 `mcp-session.js` / `template-session.ts` / `aiSession` 仍在，且相关测试通过。
- 契约回退必须完整：Task 1 用恢复后的 `host-contract.spec.ts` / `i18n.spec.ts` 断言版本 1.4.0 与方法列表。
- 市场索引/catalog 不得残留 AI 助手条目：Task 2 恢复市场文件，Task 3 运行 marketplace 测试。
- Vue3 构建不得再引用插件：Task 2 恢复 demo 文件，Task 3 运行 demo 构建并 grep `plugin-ai-assistant`。
- 全仓残留字符串检查：Task 3 grep 排除桌面 MCP 文案与历史提案后应为 0。

---

### Task 1: 回滚 canvas 桥接 API

**Files:**
- Restore: `packages/canvas/src/host-contract.ts`
- Restore: `packages/canvas/src/print-designer.ts`
- Restore: `packages/canvas/src/core/store.ts`
- Restore: `packages/canvas/src/index.ts`
- Restore: `packages/canvas/src/__tests__/host-contract.spec.ts`
- Restore: `packages/canvas/src/__tests__/i18n.spec.ts`
- Delete: `packages/canvas/src/designer-snapshot.ts`
- Delete: `packages/canvas/src/__tests__/designer-bridge.spec.ts`

**Interfaces:**
- Consumes: `f41548e^` 中上述文件的内容（插件加入前状态）。
- Produces: 契约版本 1.4.0、无 `DesignerSnapshot` / `DesignerApply*` 与三方法。

- [ ] **Step 1: 确认恢复前测试为 RED**

这些文件当前断言 1.5.0 与桥接方法；直接运行 `npm test -w @worm-print-platform/canvas -- src/__tests__/host-contract.spec.ts src/__tests__/i18n.spec.ts`，记录当前行为。

- [ ] **Step 2: 恢复到插件加入前状态**

用 `git show f41548e^:<path> > <path>` 恢复 6 个文件；删除 `designer-snapshot.ts` 与 `designer-bridge.spec.ts`。

- [ ] **Step 3: 验证 canvas 测试**

Run: `npm test -w @worm-print-platform/canvas`
Expected: 全部 PASS，契约版本 1.4.0，无桥接方法断言。

- [ ] **Step 4: 提交本任务**

`git add` 上述文件并提交：`refactor: 回滚 canvas 桥接 API 至插件前契约`。

---

### Task 2: 删除插件、代理与全部引用

**Files:**
- Delete: `marketplace/plugins/ai-assistant/`（整个目录）
- Delete: `services/ai-proxy/`（整个目录）
- Restore: `package.json`、`package-lock.json`、`.gitignore`
- Restore: `demos/apps/vue3/src/App.vue`、`package.json`、`package-lock.json`、`vite.config.js`、`README.md`、`demos/README.md`
- Restore: `marketplace/marketplace.json`、`packages/marketplace/src/catalog.generated.ts`、`packages/marketplace/src/index-data.test.ts`
- Restore: `packages/marketplace/dist/chunk-IUPV3BWX.js`、`cli.js`、`index.js`、`install-GAO58ijj.d.ts`
- Delete: 本次会话新增的 AI 相关 specs/plans（deepseek-ai-proxy、auto-apply-template、remove-ai-launcher）

**Interfaces:**
- Consumes: Task 1 的回滚结果。
- Produces: 仓库中不再有网页 AI 插件/代理代码与引用；桌面 MCP 文件保留。

- [ ] **Step 1: 删除目录与文档**

删除 `marketplace/plugins/ai-assistant/`、`services/ai-proxy/` 及指定 specs/plans。

- [ ] **Step 2: 恢复受版本控制文件**

用 `git show f41548e^:<path> > <path>` 恢复上述根、demo、市场文件（这些文件在 `f41548e..HEAD` 的改动均为 AI 相关，已核对无其他后续改动）。

- [ ] **Step 3: 构建 marketplace 与 canvas 产物**

Run: `npm run build -w @worm-print-platform/marketplace && npm run build -w @worm-print-platform/canvas`
Expected: 构建成功；若生成的 dist 与恢复文件有差异，以重新生成结果为准。

- [ ] **Step 4: 提交本任务**

提交删除与恢复：`chore: 删除网页 AI 助手插件与 DeepSeek 代理服务`。

---

### Task 3: 验证、提交并推送

**Files:** 无新增；验证与集成。

**Interfaces:**
- Consumes: Task 1/2 的删除与回滚结果。
- Produces: 全仓测试与构建通过、无残留、远端同步。

- [ ] **Step 1: 全仓残留检查**

执行 grep 检查 `plugin-ai-assistant`、`ai-proxy`、`wpa-ai-`、`getDesignerSnapshot`、`subscribeDesignerState`、`/v1/chat/completions`；允许保留桌面 MCP 的「AI 助手」文案与历史提案文档。Expected: 无匹配（除允许项）。

- [ ] **Step 2: 完整验证**

Run: `npm test`
Run: `npm run build`
Run: `npm run build --prefix demos/apps/vue3`
Expected: 全部通过。

- [ ] **Step 3: 检查工作区并提交计划/设计文档**

Run: `git status --short`
提交本计划与设计文档：`docs: 记录网页 AI 助手移除方案`。

- [ ] **Step 4: 推送**

Run: `git push origin master`
Expected: 推送成功，本地与远端一致。

- [ ] **Step 5: 确认桌面 MCP 未受影响**

确认 `demos/shared/template-session.ts`、四个 demo 的 `mcp-session.js`、`clients/client/src/main/template-sessions.ts` 均存在且未修改。
