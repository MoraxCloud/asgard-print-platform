## 结论

推荐默认 A（静态核验 + 清单 + 人工确认），B 限定在回环合成靶标内可选复测，C 直接排除。`verified/preference`
- 只有 A 与「只读审计 + 建议」天然相容；B 离开本地合成环境即产生副作用，C 需要绕过鉴权，超出用户授权范围。`verified/inferred`
- 文档改动应聚焦 `skills/worm-print-platform-integration/references/silent-print.md`：生产建议开启鉴权，demos 不开鉴权仅作测试便利、不作生产范例。`preference`

## 证据

- 文件/路径/行号：客户端默认 `securityEnabled: false`（`clients/client/src/main/config.ts:29-41`）；鉴权仅校验 token，白名单为空时跳过 Origin（`clients/client/src/main/security.ts:20-33`）；WS 仅监听 `127.0.0.1` 并校验 Host（`clients/client/src/main/ws-server.ts:158-181`）；token 走查询参数（`ws-server.ts:220-226`）；MCP 恒要求 Bearer 且独立于 `securityEnabled`（`clients/client/src/main/mcp-host.ts:67-73`）；render 默认密钥 `dev-render-key`（`services/render/src/server.ts:38`），X-Render-Key 校验（`:42-49`），`/health` 无鉴权（`:53-61`），单请求 30s（`:40`）；demos 靠 Vite 代理注入密钥（`demos/apps/vue3/src/render-client.js:2-3`）；插件运行时安装且 `dist` 随宿主提交（`skills/worm-print-platform-integration/SKILL.md:17-18`）；技能同步白名单只有三项（`scripts/sync-agent-skills.mjs:18-23`）；现成 canary：`package.json:35`、`scripts/security-canary.mjs:10-13,71-88`、`scripts/security-canary/config.mjs:22-36`、`services/render/security-canary/render-canary.test.ts:62-78`、`clients/client/security-canary/client-canary.test.ts:43-51`。
- 命令与输出摘要：本席位禁止其他 CLI 与写操作，**未执行任何命令**；以上均为 Read 工具实际返回内容，未做运行时验证。
- 标注：文件内容为 `verified`；失败模式为 `inferred`；方案取舍为 `preference`；分发与授权范围为 `assumption`。

## 风险

### 1. 三档失败反例（Q1）

- **A**：只能看到源码，看不到部署态。反例：生产未设 `RENDER_API_KEY`，实际使用 `dev-render-key`（`server.ts:38`），A 读源码只会看到「有鉴权中间件」而判安全。`verified/inferred`
- **A**：跨仓库/运行时代码缺席。反例：用户项目通过市场安装插件，源码不在本仓（`SKILL.md:17-18`）；或 demo 前端无密钥但代理注入（`render-client.js:2-3`），A 会报假阳性。`verified`
- **B**：目标不可达。反例：客户端在收银工位、技能在开发机运行，`127.0.0.1:17521`（`ws-server.ts:171`）指向错误主机；render 在 Docker 内未发布端口（`services/render/README.md:110-114`）。`verified/inferred`
- **B**：鉴权阻断或探测需副作用。反例：无 token 时 render 直接 401（`server.ts:42-49`）、MCP 直接 401（`mcp-host.ts:67-73`）；canary 的外传证据依赖 POST 事件与假密钥（`canary-server.mjs:19-59,71-77`），纯 GET 探测看不到。`verified`
- **C**：绕过鉴权即越权访问，且可触发真实出纸（`silent-print.md:3`、`ws-server.ts:312`）；现成 canary 用 UUID + 假密钥 + 临时目录 + 进程树清理来杜绝这一点（`security-canary.mjs:71-88`），C 与这套边界相反。`verified/inferred`

### 2. 「只读审计 + 建议」隐藏前提（Q2）

- 前提「读是可安全的」：`config.json` 含配对 token（`config.ts:17-20,128-131`），报告必须脱敏，不得回显。`verified`
- 前提「渲染一次不算执行」：canary 用 `renderPdf` 执行不可信 HTML（`render-canary.test.ts:62-78`），载荷含远程脚本/POST/文件读取（`payloads.mjs:20-43`）；任何以渲染为手段的核验都是主动执行。`verified`
- 前提「范围可控」：demos 为独立 npm 工程，需显式排除名单；路径启发式易误伤 `demos/templates`。`inferred`
- 前提「技能可分发」：新增技能若不进 `SYNC_SKILL_NAMES`，写到 `.agents/skills/` 不会被同步/发布（`sync-agent-skills.mjs:18-23`），`skills:sync:check` 会失败（`package.json:18`）。`verified`
- 前提「建议可执行」：只开 `securityEnabled` 而白名单为空仍不校验 Origin（`security.ts:25`）；不开 `pair(token)` 会全部 `UNAUTHORIZED`（`silent-print.md:112,173`）；token 在 URL 查询串中有泄露面（`ws-server.ts:222-226`）。`verified`

### 3. B 档最小安全边界（Q3）

- 仅回环 + 合成目标 + 假密钥 + 临时目录 + UUID runId + 超时 + 进程树清理 + 不打印/不写业务数据；现成实现即边界样板（`config.mjs:22-36`、`security-canary.mjs:71-88`、`canary-server.mjs:112-114`）。`verified/preference`
- 只探测本仓非 demos 代码；目标非回环、需真实凭据或需绕过鉴权时立即停止并上报，不降级试探。`inferred`
- 不向生产 `/render/pdf` 提交攻击载荷：该端点启动浏览器且 30s 超时（`server.ts:40,65,98`），有可用性风险。`verified`

### 4. 更简单方案（Q4）

- 有：复用现成 canary 套件 + 文档清单，不写新扫描器。`package.json:35` 已提供 `test:security:canary`，一次覆盖 render 与 client（`security-canary.mjs:10-13`）。`verified/preference`
- 代价：canary 需 Chromium/Electron 与超时预算（`services/render/README.md:36-40`、`client-canary.test.ts:43-51`）；纯文档改动时先做静态清单即可，把 canary 作为显式可选复测。`inferred`

## 未决

- 是否允许运行 `npm run test:security:canary`（需浏览器/Electron，非纯只读）。`verified`
- demos 排除的精确路径口径，以及新技能是否加入 `SYNC_SKILL_NAMES` 与 `publish:npm`。`assumption`
- 授权边界：B 是否仅限本地合成靶标；C 是否明确禁止（建议明确禁止）。`preference`

元数据：
```
seat: adversarial
role: red-team
agent: inline
dispatch_id: inline
phase: P2
time: 2026-12-08 HH:MM 未取（仅有会话 env 日期，无时钟工具）
skills_loaded: multi-agent-requirements（仅读 references/seat-report.md、seat-brief.md 契约）
```
