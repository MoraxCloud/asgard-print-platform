# DeepSeek Flash AI 代理服务 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用独立的 `services/ai-proxy/` 替代旧 demo 代理，使 Vue3 AI 助手通过本地配置文件接入 DeepSeek Flash。

**Architecture:** 保留旧代理的 Node HTTP 转发与 SSE 透传实现，迁入 `services/ai-proxy/`；新增本地 `config.json`（git 忽略）与 `config.example.json`，启动时读取配置并对 `/v1/chat/completions` 强制改写模型为 `deepseek-flash`。Vite 现有 `/v1 → 127.0.0.1:8787` 代理不变。

**Tech Stack:** Node 原生 `node:http` / `node:test`，无新依赖；npm workspaces（`services/*`）。

**Spec:** `docs/superpowers/specs/2026-11-28-deepseek-ai-proxy-design.md`

## Global Constraints

- 必须用简体中文回复、提交信息与文档；代码标识符保留英文。
- 字符编码 UTF-8、无 BOM；单次写入不超过 500 行。
- 最小实现：不重构无关代码，不新增需求外功能。
- `services/ai-proxy/config.json` 必须被 `.gitignore` 忽略，不得提交密钥。
- 旧代理目录 `demos/ai-assistant-proxy/` 最终必须删除，根脚本不得残留旧路径。
- 服务默认端口 8787，默认上游 `https://api.deepseek.com`，默认模型 `deepseek-flash`。

## Review Focus

- 缺少/占位 `apiKey` 时启动必须立即失败，并提示编辑 `config.json`：Task 2 加 `loadConfig` 默认值/缺键测试。
- 请求体不是合法 JSON 时必须返回 400 且不访问上游：Task 2 加非法 JSON 测试。
- 请求体缺少 `model` 字段时仍须改写为配置模型：Task 2 加缺字段测试。
- `config.json` 被误提交会泄露密钥：Task 1 更新 `.gitignore`，Task 3 用 `git status` 验证。
- 旧脚本残留导致 `npm test` 引用已删除目录：Task 3 运行 `npm run test:ai-proxy` 验证。

---

### Task 1: 迁移代理服务骨架

**Files:**
- Create: `services/ai-proxy/package.json`
- Create: `services/ai-proxy/server.mjs`（内容取自 `demos/ai-assistant-proxy/server.mjs`）
- Create: `services/ai-proxy/server.test.mjs`（内容取自 `demos/ai-assistant-proxy/server.test.mjs`）
- Create: `services/ai-proxy/config.example.json`
- Create: `services/ai-proxy/config.json`（本地文件，不入库）
- Create: `services/ai-proxy/README.md`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: 旧代理 `createProxyServer(options)` 的现有行为与 8 个测试。
- Produces: `services/ai-proxy/server.mjs` 继续导出 `createProxyServer(options)`；`config.example.json` 给出全部配置字段。

- [ ] **Step 1: 迁移实现与测试**

把 `demos/ai-assistant-proxy/server.mjs`、`server.test.mjs` 原样复制到 `services/ai-proxy/`，不改行为。

- [ ] **Step 2: 创建服务清单与配置模板**

`services/ai-proxy/package.json`：`name` 为 `@worm-print-platform/ai-proxy`、`private: true`、`type: "module"`，`scripts` 含 `dev`（`node server.mjs`）与 `test`（`node --test server.test.mjs`）。

`config.example.json` 与本地 `config.json` 均使用 spec 中的配置结构，`apiKey` 占位值为 `replace-with-your-deepseek-key`。

`README.md` 写清：复制模板为 `config.json`、填 key、运行 `npm run dev:ai-proxy`、端口 8787。

- [ ] **Step 3: 忽略本地配置**

在 `.gitignore` 末尾追加 `services/ai-proxy/config.json`。

- [ ] **Step 4: 验证迁移未破坏行为**

Run: `node --test services/ai-proxy/server.test.mjs`
Expected: 8 个测试全部 PASS。

- [ ] **Step 5: 提交**

`git add` 新服务文件与 `.gitignore` 后提交：`feat: 新增 DeepSeek AI 代理服务骨架`。

---

### Task 2: 配置加载与模型改写

**Files:**
- Create: `services/ai-proxy/config.mjs`
- Modify: `services/ai-proxy/server.mjs`
- Test: `services/ai-proxy/server.test.mjs`

**Interfaces:**
- Consumes: Task 1 的 `createProxyServer(options)`。
- Produces: `loadConfig(configPath?)` 返回合并默认值的配置对象；`createProxyServer(options)` 新增可选 `model` 字段，存在时覆盖请求体的 `model`。

- [ ] **Step 1: 写失败测试（模型改写）**

在 `server.test.mjs` 增加：上游 mock 记录请求体；`createProxyServer({ upstreamBaseUrl, apiKey, model: 'deepseek-flash' })` 收到 `{ model: 'gpt-4.1-mini', messages: [], stream: false }` 后，断言上游收到的 `model === 'deepseek-flash'` 且其余字段不变。

- [ ] **Step 2: 写失败测试（缺 model 字段）**

同上，请求体不含 `model`，断言上游收到的 `model === 'deepseek-flash'`。

- [ ] **Step 3: 写失败测试（非法 JSON）**

向 `/v1/chat/completions` POST `body: '{bad'`，断言返回 400 且上游未被调用。

- [ ] **Step 4: 写失败测试（配置加载）**

`loadConfig(path)` 读取一个临时 JSON 文件，断言合并结果：`apiKey` 来自文件、`baseUrl`/`model`/`port` 等缺省值符合 spec；再断言缺少 `apiKey` 时抛出包含 `config.json` 的错误。

- [ ] **Step 5: 运行测试确认失败**

Run: `node --test services/ai-proxy/server.test.mjs`
Expected: 新增 4 个测试 FAIL。

- [ ] **Step 6: 实现 `loadConfig` 与模型改写**

`config.mjs` 导出 `DEFAULTS` 与 `loadConfig(configPath)`：读取 JSON、深合并默认值、`apiKey` 为空或占位值时抛错。

`server.mjs` 中：对 `/v1/chat/completions` 先 `readBody`，若 `options.model` 存在则解析 JSON 并覆盖 `model` 后重新序列化；解析失败返回 400。其余转发逻辑不变。启动入口改为 `loadConfig()` 的结果传给 `createProxyServer`。

- [ ] **Step 7: 运行测试确认通过**

Run: `node --test services/ai-proxy/server.test.mjs`
Expected: 12 个测试全部 PASS。

- [ ] **Step 8: 提交**

提交信息：`feat: 代理按配置改写模型并读取本地配置`。

---

### Task 3: 切换入口并清理旧代理

**Files:**
- Modify: `package.json`（`dev:ai-proxy`、`test:ai-proxy`）
- Delete: `demos/ai-assistant-proxy/`（整个目录）
- Modify: `demos/apps/vue3/src/App.vue`（默认 model）
- Modify: `demos/apps/vue3/README.md`、`demos/README.md`（启动说明）

**Interfaces:**
- Consumes: Task 2 的 `server.mjs` 启动入口与 `config.json`。
- Produces: 根命令 `npm run dev:ai-proxy` / `npm run test:ai-proxy` 指向新服务。

- [ ] **Step 1: 切换根脚本并删除旧目录**

`dev:ai-proxy` 改为 `node services/ai-proxy/server.mjs`；`test:ai-proxy` 改为 `node --test services/ai-proxy/server.test.mjs`。删除 `demos/ai-assistant-proxy/`。

- [ ] **Step 2: 更新宿主默认模型**

把 `demos/apps/vue3/src/App.vue` 中 `import.meta.env.VITE_AI_MODEL || 'gpt-4.1-mini'` 的默认值改为 `'deepseek-flash'`。

- [ ] **Step 3: 更新文档**

在两个 README 中补充：先填 `services/ai-proxy/config.json` 的 DeepSeek key，再 `npm run dev:ai-proxy`，最后启动 demo。

- [ ] **Step 4: 验证脚本与构建**

Run: `npm run test:ai-proxy`
Expected: 12 个测试 PASS。

Run: `npm run build --prefix demos/apps/vue3`
Expected: Vite 构建成功。

- [ ] **Step 5: 本地联调（mock 上游）**

临时把本地 `config.json` 的 `baseUrl` 指向本机 mock SSE 服务、`apiKey` 填任意值；启动 `npm run dev:ai-proxy`，在浏览器点击「AI 助手」并发送一条指令，确认收到流式回复；结束后恢复 `config.json` 占位值。

- [ ] **Step 6: 检查工作区并提交**

Run: `git status --short`
Expected: 不出现 `services/ai-proxy/config.json`，无无关改动。

提交信息：`chore: 切换到 DeepSeek Flash 代理并移除旧代理`。
