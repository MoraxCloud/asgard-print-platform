# 模板会话实时刷新设计（切换模板后列表/读取立即取到最新名）

## 背景与意图

浏览器设计器页面只在 `template.attach` 时上报一次 `templateName`（`clients/client/src/main/template-sessions.ts:117`）。
用户在同一页面内切换模板不会重新 attach，桌面端注册表仍保留旧名，`print_list_open_templates` 返回过期信息，
AI 可能基于旧模板名做出错误判断（本次对话已实际发生：列表先是「付款申请单」，切换后才是「采样登记表 · 容器嵌套」）。

`template.get` 的响应本来就携带实时 `templateName`（`packages/core/src/client/protocol.ts:248`，
浏览器侧在 `demos/shared/template-session.ts:170` 返回），但 `TemplateSessionRegistry.getTemplate`
丢弃了它，仍返回 attach 时的旧值（`clients/client/src/main/template-sessions.ts:201`）。

目标：切换模板后，无需刷新页面或重连，在下一次 MCP 读取/列表时即可拿到最新模板名。
非目标：新增推送/订阅协议、改变 attach 语义、修改模板内容。

## 方案（已选定 2+3）

1. **get 回写**：`getTemplate()` 收到响应后用 `result.templateName` 更新 `BoundSession.templateName`
   （`trim` 后截断到 `NAME_LIMIT`），返回值同步使用新值。
2. **list 刷新**：`TemplateSessionBridge` 增加可选方法 `refreshSessions()`，
   `print_list_open_templates` 在存在该方法时默认先刷新再列出，支持入参 `refresh: false` 跳过。
   注册表实现为：对每个会话并行发起一次 `template.get`，单会话最多等待 2s，
   失败或超时保留旧值，绝不因单个页面拖垮整个列表。

## 接口

```ts
// packages/mcp/src/template-session-tools.ts
export interface TemplateSessionBridge {
  listSessions(): OpenTemplateSession[]
  /** 可选：列表前并行刷新各会话的实时元数据；失败时保留旧值 */
  refreshSessions?(): Promise<OpenTemplateSession[]>
  getTemplate(sessionId: string): Promise<GetOpenTemplateResult>
  applyTemplate(input: { /* 不变 */ }): Promise<{ /* 不变 */ }>
}
```

- `print_list_open_templates` 入参：`{ refresh?: boolean }`，默认 `true`。
- bridge 未实现 `refreshSessions` 时退化为 `listSessions()`（向后兼容）。
- `refreshSessions()` 抛错时工具回退 `listSessions()`，不返回错误（列表本身仍可用）。

```ts
// clients/client/src/main/template-sessions.ts
/** 并行刷新全部会话的实时模板名，单会话 2s 上限；返回刷新后的清单 */
async refreshSessions(): Promise<OpenTemplateSession[]>
```

## 行为细节

- 单会话刷新上限 `LIST_REFRESH_TIMEOUT_MS = 2_000`；用 `Promise.race` 控制，超时后底层请求仍会在串行链上完成并回写名字（尽力而为）。
- 刷新只更新 `templateName` 与 `lastActiveAt`，不改变会话结构、不新增字段。
- `print_get_open_template` 返回的 `session.templateName` 与列表走同一回写路径，保持一致。
- 刷新是只读操作（`template.get`），不触碰模板内容。

## 测试（TDD）

- `packages/mcp/src/__tests__/desktop-session-tools.test.ts`
  - list 在 bridge 提供 `refreshSessions` 时调用它并返回其结果；
  - `refresh: false` 时不调用；
  - bridge 无该方法或刷新抛错时回退 `listSessions`。
- `clients/client/src/main/local-server-mcp.test.ts`
  - attach 旧名 → 浏览器 get 返回新名 → get 之后 `listSessions()` 即为新名；
  - `print_list_open_templates` 无需重连即可返回新名；
  - 刷新超时/失败时保留旧名且列表仍返回。

## 影响面

- `packages/mcp/src/template-session-tools.ts`
- `clients/client/src/main/template-sessions.ts`
- 上述两个测试文件
- `clients/client/src/main/mcp-host.ts` 无需改动：注册表实例已作为 `TemplateSessionBridge` 注入，新增方法自动满足可选接口。

不涉及打印、分页、渲染、PDF/OFD 导出与模板写回；无协议变更。
