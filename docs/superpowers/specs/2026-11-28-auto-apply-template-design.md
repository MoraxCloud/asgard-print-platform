# AI 方案自动生成即写回设计（2026-11-28）

## 意图

用户希望 AI 助手给出画布修改方案后直接修改画布，不再弹出「确认应用」让人二次确认。当前实现会把方案存为 `pending` 并显示差异卡，等待点击 `确认应用` 才调用 `applyTemplate`。

## 目标

- AI 返回模板修改工具调用后，立即解析方案、计算新模板并写回画布。
- 移除确认/取消按钮、差异卡和 `pending` 状态；方案摘要与差异统计改为助手消息文本展示。
- 保留 `baseRevision` 并发校验：请求期间画布已变化时提示失败、不写回。
- 写回成功后照旧调用 `onTemplateApplied` 同步宿主；用户仍可用设计器撤销。
- 插件 `dist` 随源码重建并提交（demo 通过 `file:` 软链直接消费 dist）。

## 非目标

- 不增加自动应用开关或可配置策略。
- 不改变工具调用协议、模板变更操作语义和宿主 API。

## 约束

- 仓库语言规范：中文回复/文档/提交信息；UTF-8 无 BOM；单次写入不超过 500 行。
- 插件测试使用 Vitest + happy-dom，位于 `src/__tests__/ui.spec.ts`。
- `marketplace/plugins/ai-assistant/dist/**` 需入库，修改源码后必须重建 dist。
- 最小改动：不重构无关逻辑，不改动代理服务或 demo 的 Vite 配置。

## 方案取舍

| 方案 | 做法 | 取舍 |
| --- | --- | --- |
| **A 生成即写回（已选）** | 去掉确认卡与按钮，工具调用后直接应用 | 符合「不再询问」；错误方案直接进画布，靠撤销回退 |
| B 保留差异卡但自动点确认 | 卡片短暂显示后自动应用 | UI 语义混乱，确认/取消按钮无意义 |
| C 加 autoApply 开关 | 宿主可配置 | 超出需求，增加配置面 |

## 设计

- `ui.ts`：删除 `PendingProposal` 类型、`pending` 状态、`renderProposal()`、`confirmProposal()`、差异卡 DOM 及相关样式；移除 `sendButton.disabled` 中的 `!!pending` 条件。
- 在 `sendMessage()` 收到工具调用后：解析 proposal → `applyTemplateChanges` → 调用 `designer.applyTemplate(nextTemplate, { baseRevision: requestSnapshot.revision })`；失败时把 `result.message` 作为错误消息展示；成功时把摘要/差异写进助手消息并调用 `onTemplateApplied`。
- `styles.ts`：删除 `wpa-ai-proposal*` 相关 CSS 规则。
- `ui.spec.ts`：把「确认后写回」测试改为「生成后自动写回」，断言无需点击即可调用 `applyTemplate` 且参数正确；保留画布变化作废测试；新增断言确认按钮不再存在。
- 重建 dist：`npm run build -w @worm-print-platform/plugin-ai-assistant`，并验证 demo 构建通过。

## 验证

1. `npm test -w @worm-print-platform/plugin-ai-assistant` 全部通过。
2. `npm run build -w @worm-print-platform/plugin-ai-assistant` 生成的新 dist 被提交。
3. `npm run build --prefix demos/apps/vue3` 构建通过。
4. 浏览器实测：发送一条修改指令，方案生成后画布立即变化，面板无确认按钮。
