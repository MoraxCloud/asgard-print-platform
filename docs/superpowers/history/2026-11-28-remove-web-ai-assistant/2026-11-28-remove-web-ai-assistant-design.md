# 移除网页端 AI 助手插件、代理与 canvas 桥接 API 设计（2026-11-28）

## 意图

用户要求彻底删除网页端 AI 助手：插件、本地代理服务，以及为它加入的 canvas 桥接 API；桌面客户端 MCP AI 助手通道保留不变。

## 目标

- 删除 `marketplace/plugins/ai-assistant/`、`services/ai-proxy/` 整个目录。
- 删除 Vue3 demo 的网页 AI 按钮、插件调用、`/v1` 代理、依赖、README 说明与 lock 条目。
- 删除市场索引、catalog 生成物与根脚本/锁文件中所有 AI 助手插件和代理引用。
- 把 canvas 的宿主契约回滚到插件加入前：契约版本 1.5.0 → 1.4.0，移除 `DesignerSnapshot` / `DesignerApply*` 类型、`getDesignerSnapshot` / `subscribeDesignerState` / `applyTemplate` 方法，`designer-snapshot.ts`、`designer-bridge.spec.ts` 与 store 中对应方法；重建 canvas dist。
- 删除本次会话新增的 AI 相关 specs/plans（保留历史提案文档与桌面 MCP 技能/文档）。
- 提交并推送到 `origin/master`。

## 非目标

- 不删除桌面 MCP：`clients/client`、`packages/mcp`、`demos/shared/template-session.ts`、各 demo 的 `mcp-session.js` 与「桌面 AI」状态。
- 不删除 `docs/proposals/01-ai-session-panel.html` 等历史提案与 skills 文档。

## 约束

- 中文回复/文档/提交信息；UTF-8 无 BOM；单次写入不超过 500 行。
- 删除是不可逆操作，已获用户明确确认；工作区提交前必须验证。
- canvas 相关无后续改动，可安全恢复到 `f41548e^` 状态；dist 不入库但需重建供 demo 使用。
- 全仓 grep 不得残留 `plugin-ai-assistant`、`ai-proxy`、`wpa-ai-`、`getDesignerSnapshot`、`subscribeDesignerState`（桌面 MCP 文案「AI 助手」保留）。

## 方案取舍

| 方案 | 做法 | 取舍 |
| --- | --- | --- |
| **A 彻底删除并回滚契约（已选）** | 删目录 + 回滚 canvas 到插件前状态 | 干净无残留；canvas 契约版本回退，需确认无其他消费者（已确认仅插件使用） |
| B 仅隐藏入口 | 保留代码仅删按钮 | 不满足「全部删除代码」 |
| C 同时删桌面 MCP | 连桌面链路一起移除 | 用户明确要求保留桌面 MCP，排除 |

## 设计

1. 用 `git show f41548e^:<path>` 恢复根目录 `package.json`/`package-lock.json`/`.gitignore`、demo 的 `App.vue`/`package.json`/`package-lock.json`/`vite.config.js`/两个 README、市场索引与 catalog 源码/dist、canvas 的 `host-contract.ts`/`print-designer.ts`/`core/store.ts`/`index.ts`/两个 spec；删除 `designer-snapshot.ts` 与 `designer-bridge.spec.ts`。
2. 删除 `marketplace/plugins/ai-assistant/`、`services/ai-proxy/` 与本次新增的 AI 相关 specs/plans。
3. 重新构建 `canvas` 与 `marketplace`，运行 `npm test` 与 demo 构建。
4. 全仓 grep 确认无残留；提交并推送。

## 验证

- `npm test` 全绿；`npm run build` 通过；demo 构建通过。
- `git status` 干净；推送成功；桌面 MCP 相关文件未被删除。
