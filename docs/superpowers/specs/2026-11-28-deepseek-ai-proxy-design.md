# DeepSeek Flash AI 代理服务设计（2026-11-28）

## 意图

Vue3 demo 的 AI 助手插件已经可以挂载和交互，但模型请求经由 Vite 的 `/v1` 代理转发到 `127.0.0.1:8787` 时，旧的 `demos/ai-assistant-proxy` 只支持环境变量、默认指向 OpenAI，且本机没有配置密钥，导致请求一律 500。需要一个独立、带本地配置文件（不入库）的 Node 服务，按 DeepSeek Flash 配置，让 AI 助手在本机真正可用。

## 目标

- 新建独立服务 `services/ai-proxy/`，替代并删除 `demos/ai-assistant-proxy/`。
- 服务读取本地 `config.json`（git 忽略），提供 `config.example.json` 作为模板；密钥只存在本地文件中。
- 默认上游 `https://api.deepseek.com`，模型 `deepseek-flash`；强制把请求体里的 `model` 改为配置值，避免宿主仍传 `gpt-4.1-mini`。
- 保持 `/v1/chat/completions`、`/v1/models` 路径与 SSE 流式透传；保留来源白名单、请求体大小限制、流超时等既有防护。
- 端口默认 8787，Vite 现有代理配置无需改动；根脚本 `dev:ai-proxy` / `test:ai-proxy` 指向新服务。
- 迁移旧代理的 8 个测试到新服务目录，并补充「模型被改写为配置值」的测试。

## 非目标

- 不改插件 UI 逻辑、不新增前端功能。
- 不实现密钥申请、密钥加密或多租户配置；本地文件明文保存即可。
- 不发布新服务到 npm；它只是开发/演示用的本地服务。

## 约束

- 仓库是 npm workspaces，`services/*` 已在 workspaces 中；新服务需自带 `package.json`（private）。
- 根 `test` 脚本当前直接调用 `test:ai-proxy`，迁移时不能漏掉。
- `demos/apps/vue3/src/App.vue` 里 `model` 默认值是 `gpt-4.1-mini`，仅改展示默认值不够，服务端必须改写请求体。
- 字符编码 UTF-8、无 BOM；单次写入不超过 500 行。

## 方案取舍

| 方案 | 做法 | 取舍 |
| --- | --- | --- |
| A 新建独立服务，保留旧代理 | `services/ai-proxy/` 与旧代理并存 | 改动小，但两套代理并存，入口混乱 |
| B 改造旧代理读配置文件 | 不新建目录 | 不满足「单独创建一个 server」 |
| **C 新建并替换（已选）** | 新建 `services/ai-proxy/`，删除旧目录并同步脚本/测试 | 链路唯一、职责清晰；需要迁移测试与脚本，改动面稍大 |

## 设计

### 目录与文件

```
services/ai-proxy/
  package.json            # private, type: module, scripts: dev / test
  config.example.json     # 入库模板，占位值
  config.json             # 不入库，用户填真实 key
  server.mjs              # 导出 createProxyServer(options)，可独立启动
  server.test.mjs         # 从旧代理迁移并扩展
  README.md               # 配置与启动说明
```

`.gitignore` 增加 `services/ai-proxy/config.json`。

### 配置结构

```json
{
  "apiKey": "replace-with-your-deepseek-key",
  "baseUrl": "https://api.deepseek.com",
  "model": "deepseek-flash",
  "port": 8787,
  "host": "127.0.0.1",
  "allowedOrigins": ["http://localhost:9331", "http://127.0.0.1:9331"],
  "maxBodyBytes": 2097152,
  "streamTimeoutMs": 120000
}
```

- `createProxyServer(options)` 仍接受显式参数，便于测试；启动入口把 `config.json` 读入并合并默认值。
- 缺少 `apiKey` 时启动即报错退出，错误信息提示编辑 `config.json`。

### 请求处理

- 路径映射沿用现有规则：`/v1/chat/completions` → `${baseUrl}/chat/completions`，`/v1/models` → `${baseUrl}/models`。
- 对 `/v1/chat/completions`：解析请求体 JSON，把 `model` 覆盖为 `config.model`，再原样转发；解析失败返回 400。
- 转发时注入 `Authorization: Bearer <apiKey>`，保留 `content-type` / OpenAI 组织与项目头；响应头与 SSE 流逐块透传，不改写事件内容。
- 保留既有防护：来源白名单（403）、体积限制（413）、上游错误原样透传、流超时中止。

### 脚本与引用

- 根 `package.json`：`dev:ai-proxy` → `node services/ai-proxy/server.mjs`，`test:ai-proxy` → `node --test services/ai-proxy/server.test.mjs`。
- 删除 `demos/ai-assistant-proxy/`（含 `.env.example`、`server.mjs`、`server.test.mjs`）。
- `demos/apps/vue3/src/App.vue`：默认 model 从 `gpt-4.1-mini` 改为 `deepseek-flash`，使面板显示与实际调用一致。
- `demos/apps/vue3/README.md` / `demos/README.md`：补一句启动代理的步骤（先 `npm run dev:ai-proxy`，再启动 demo）。

### 验证

1. `npm run test:ai-proxy` 全部通过，含新增的模型改写测试。
2. 用本地 mock 上游 + 临时 `config.json` 启动服务，浏览器实测 AI 助手发送指令、收到流式回复；不填真实密钥时不访问外网。
3. `npm run build -w @worm-print-platform/canvas` 后 demo 构建通过（确认设计器桥接 API 在 dist 中）。
4. `git status` 检查：`config.json` 不入库，无其他无关改动。
