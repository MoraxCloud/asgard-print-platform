# 模板会话实时刷新实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用户在设计器内切换模板后，MCP 的列表与读取无需重连即可返回最新模板名。

**Architecture:** `template.get` 响应已带实时 `templateName`。客户端注册表在 get 时回写会话元数据；列表工具在 bridge 支持时并行刷新所有会话（单会话 2s 上限），失败保留旧值。协议不变。

**Tech Stack:** TypeScript、Vitest、Node/Electron 主进程、MCP SDK。

**Spec:** `docs/superpowers/history/2026-12-20-template-session-live-refresh/2026-12-20-template-session-live-refresh-design.md`

## Global Constraints

- 模板数据与纸面样式禁用 `px`：本改动不涉及几何/单位。
- 不新增协议消息，不修改 `packages/core`。
- `packages/mcp` 不依赖 Electron；bridge 由宿主注入。
- 刷新是只读操作，绝不写回模板。
- 保留既有会话结构字段，不新增返回字段。

## Review Focus

- 页面在刷新期间关闭/断开：不抛错、不丢会话，保留旧名。
- 浏览器不响应 `template.get`：单会话 2s 上限，列表整体仍返回。
- 宿主未实现 `refreshSessions`：退化为 `listSessions`，行为与现在一致。
- `template.get` 未返回 `templateName`：保留 attach 时的旧名，不写空串。
- 同会话正在 get/apply：刷新排进串行链，不插队、不破坏 revision 语义。

---

### Task 1: MCP 列表工具支持刷新

**Files:**
- Modify: `packages/mcp/src/template-session-tools.ts:41-56`（`TemplateSessionBridge`）、`:109-116`（`print_list_open_templates`）
- Test: `packages/mcp/src/__tests__/desktop-session-tools.test.ts`

**Interfaces:**
- Consumes: `OpenTemplateSession`（`packages/mcp/src/template-session-tools.ts:19-27`）
- Produces: `TemplateSessionBridge.refreshSessions?(): Promise<OpenTemplateSession[]>`；工具入参 `{ refresh?: boolean }`

- [ ] **Step 1: 写失败用例**

在 `desktop-session-tools.test.ts` 的 `describe('模板会话工具 print_list_open_templates')` 内追加：

```ts
it('refresh 默认开启：调用 refreshSessions 并返回刷新结果', async () => {
  const refreshed = [session({ sessionId: 'refresh1', templateName: '新模板' })]
  const refreshSessions = vi.fn(async () => refreshed)
  const tools = createTemplateSessionTools(makeBridge([session({ templateName: '旧模板' })], { refreshSessions }))
  const t = tools.find(x => x.name === 'print_list_open_templates')!
  const r = await t.handler({})
  expect(refreshSessions).toHaveBeenCalledTimes(1)
  expect(JSON.parse(firstText(r)).sessions[0].templateName).toBe('新模板')
})

it('refresh:false 时不刷新', async () => {
  const refreshSessions = vi.fn(async () => [])
  const tools = createTemplateSessionTools(makeBridge([session()], { refreshSessions }))
  const t = tools.find(x => x.name === 'print_list_open_templates')!
  await t.handler({ refresh: false })
  expect(refreshSessions).not.toHaveBeenCalled()
})

it('刷新抛错时回退 listSessions', async () => {
  const refreshSessions = vi.fn(async () => { throw new Error('boom') })
  const tools = createTemplateSessionTools(makeBridge([session({ templateName: '旧模板' })], { refreshSessions }))
  const t = tools.find(x => x.name === 'print_list_open_templates')!
  const r = await t.handler({})
  expect(r.isError).toBeFalsy()
  expect(JSON.parse(firstText(r)).sessions[0].templateName).toBe('旧模板')
})
```

- [ ] **Step 2: 运行并确认失败**

Run: `npm test -w @worm-print-platform/mcp -- src/__tests__/desktop-session-tools.test.ts`
Expected: FAIL（`refreshSessions` 未被调用 / 返回旧名）

- [ ] **Step 3: 实现**

`TemplateSessionBridge` 增加可选方法：

```ts
  /** 可选：列表前并行刷新各会话的实时元数据；失败时保留旧值 */
  refreshSessions?(): Promise<OpenTemplateSession[]>
```

`print_list_open_templates` 改为：

```ts
      inputSchema: schemaOf(z.object({
        refresh: z.boolean().optional().describe('默认 true：列出前并行刷新各页面最新模板名；false 直接返回缓存清单。'),
      })),
      handler: async (args): Promise<ToolResult> => {
        const refresh = (args as { refresh?: boolean }).refresh ?? true
        if (refresh && bridge.refreshSessions) {
          try {
            return asText({ sessions: await bridge.refreshSessions() })
          } catch {
            // 刷新失败不拖垮列表：回退缓存的会话清单
          }
        }
        return asText({ sessions: bridge.listSessions() })
      },
```

- [ ] **Step 4: 运行确认通过**

Run: `npm test -w @worm-print-platform/mcp -- src/__tests__/desktop-session-tools.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add packages/mcp/src/template-session-tools.ts packages/mcp/src/__tests__/desktop-session-tools.test.ts
git commit -m "feat(mcp): 列表工具支持刷新模板会话元数据"
```

---

### Task 2: 客户端注册表回写实时模板名并提供刷新

**Files:**
- Modify: `clients/client/src/main/template-sessions.ts:182-211`（`getTemplate`），新增 `refreshSessions`
- Test: `clients/client/src/main/local-server-mcp.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `TemplateSessionBridge.refreshSessions?()` 形状；`TemplateGetResponsePayload.templateName`（`packages/core/src/client/protocol.ts:248`）
- Produces: `TemplateSessionRegistry.refreshSessions(timeoutMs?: number): Promise<OpenTemplateSession[]>`

- [ ] **Step 1: 写失败用例**

先扩展 `fakeBrowser` 的 behavior（`local-server-mcp.test.ts:109-158`）：加 `templateName?: string` 与 `getHang?: boolean`，并在 `TEMPLATE_GET` 分支：

```ts
    if (frame.type === MESSAGE_TYPES.TEMPLATE_GET) {
      behavior.events?.push('get-req')
      if (behavior.getHang) return
      reply({
        sessionId: 'unknown',
        revision: current(),
        templateJson: { placeholder: true },
        ...(behavior.templateName ? { templateName: behavior.templateName } : {}),
      })
      return
    }
```

再追加用例：

```ts
it('get 回写实时模板名：无需重连，列表与 get 同步更新', async () => {
  const { port, registry } = await buildStack()
  const ws = await fakeBrowser(port, { templateName: '采样登记表 · 容器嵌套' })
  expect((await attach(ws, { sessionId: 'name01', name: '页面', url: 'http://x/', templateName: '旧模板' })).ok).toBe(true)
  expect(registry.listSessions()[0]!.templateName).toBe('旧模板')

  const got = await registry.getTemplate('name01')
  expect(got.session.templateName).toBe('采样登记表 · 容器嵌套')
  expect(registry.listSessions()[0]!.templateName).toBe('采样登记表 · 容器嵌套')
})

it('刷新超时保留旧名且不挂起', async () => {
  const { port, registry } = await buildStack()
  const ws = await fakeBrowser(port, { getHang: true })
  expect((await attach(ws, { sessionId: 'hang01', name: '页面', url: 'http://x/', templateName: '旧模板' })).ok).toBe(true)

  const started = Date.now()
  const sessions = await registry.refreshSessions(50)
  expect(Date.now() - started).toBeLessThan(1000)
  expect(sessions[0]!.templateName).toBe('旧模板')
})

it('刷新失败（页面已断开）不抛错，保留剩余会话', async () => {
  const { port, registry } = await buildStack()
  const ws = await fakeBrowser(port)
  expect((await attach(ws, { sessionId: 'gone02', name: '页面', url: 'http://x/', templateName: '旧模板' })).ok).toBe(true)
  ws.close()

  const sessions = await registry.refreshSessions(50)
  expect(sessions).toHaveLength(0)
})
```

- [ ] **Step 2: 运行并确认失败**

Run: `npm test -w @worm-print-platform/client -- src/main/local-server-mcp.test.ts`
Expected: FAIL（`refreshSessions` 不存在；get 后仍为旧名）

- [ ] **Step 3: 实现**

`getTemplate` 内，拿到 `result` 后、构造返回值前回写：

```ts
      if (typeof result.templateName === 'string' && result.templateName.trim()) {
        s.templateName = result.templateName.slice(0, NAME_LIMIT)
      }
```

并让返回的 `session.templateName` 使用 `s.templateName`（现有写法不变，回写后自然为新值）。

新增常量与方法和超时助手：

```ts
const LIST_REFRESH_TIMEOUT_MS = 2_000

/** 超时返回 undefined，不取消底层请求 */
function settleWithin<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(undefined), ms)
    timer.unref?.()
    p.then(
      v => { clearTimeout(timer); resolve(v) },
      () => { clearTimeout(timer); resolve(undefined) },
    )
  })
}
```

```ts
  /**
   * 并行刷新全部会话的实时元数据（列表工具用）：
   * 单会话最多等 timeoutMs，失败/超时保留旧值；底层 get 仍会在串行链上完成并回写。
   */
  async refreshSessions(timeoutMs = LIST_REFRESH_TIMEOUT_MS): Promise<OpenTemplateSession[]> {
    await Promise.allSettled(
      [...this.sessions.keys()].map(id => settleWithin(this.getTemplate(id), timeoutMs)),
    )
    return this.list()
  }
```

- [ ] **Step 4: 运行确认通过**

Run: `npm test -w @worm-print-platform/client -- src/main/local-server-mcp.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add clients/client/src/main/template-sessions.ts clients/client/src/main/local-server-mcp.test.ts
git commit -m "feat(client): 模板会话回写实时名称并支持列表刷新"
```

---

### Task 3: 组合验收

- [ ] **Step 1: 包级回归**

Run:
```bash
npm test -w @worm-print-platform/mcp
npm test -w @worm-print-platform/client
npm run typecheck -w @worm-print-platform/client
```
Expected: 全部通过

- [ ] **Step 2: 真实会话验证**

通过 `print_list_open_templates`（默认 refresh）读取当前打开的设计器页面，确认返回的 `templateName` 与页面实际模板一致；切换模板后再调用一次，确认名称随切换更新（不再需要重连）。
