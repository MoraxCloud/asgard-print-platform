Detected 2 skill name conflicts across sources. Run /skills to inspect.
## 结论

1. **扫描对象是「接入方的宿主工程」，不是本库源码**（`inferred`：用户原话说「根据相关 web 技术暴露的安全漏洞进行扫描核验」，且补充「Render 的定位是提供案例，具体实现需要用户完善」）。本库自身默认值应作为**基线知识**写进技能，而不是被扫目标。
2. **接入方需被扫出的高危项（按分组）**：
   - 桌面客户端（链路 C）：宿主前端 `PrintClient` 连接未带 token（`securityEnabled` 关闭即裸端口可被本机任意网页连）；`allowedOrigins` 留空；`mcpEnabled` 开启但宿主 Agent 配置把 token 写进仓库；`config.json` 明文 `pairingToken` 被提交/备份。证据：`clients/client/src/main/config.ts:35`（`securityEnabled: false` 默认）、`security.ts:20`（关闭即直接 `ok`）、`README.md:209`。
   - render 服务（链路 B）：`RENDER_API_KEY` 沿用默认 `dev-render-key`；密钥出现在前端源码/构建产物/dev 代理配置里被打包；`/health` 无鉴权且对公网暴露；3001 直接对浏览器暴露而非同源代理。证据：`services/render/src/server.ts:38`（默认值）、`server.ts:53`（`/health` 无 `authMiddleware`）、`server-render.md:51`（「生产必须改」）。
   - 静态设计器 / 宿主前端：`uploadImage` 无类型/大小限制；模板 `baseUrl`/`fontBaseUrl` 接受任意用户可控绝对 URL（配合 `print.submitHtml` 的 20MB HTML 直提交链路，宿主若把外部字符串当 HTML 提交即等于放开取回面）；模板 JSON 落库无来源校验。证据：`README.md:199-203`、`README.md:223`（远程 URL 与 `file://` 会真实取回）。
   - dev server：`server.host: true` 内网可访问 + `proxy` 明文注入密钥 + `server.fs.allow` 放宽到仓库根。证据：`demos/apps/vue3/vite.config.js:31-39`（属 demos，按用户要求**不扫**，但同类写法出现在宿主工程即为高危项）。
3. **成功标准**：产出一份只读体检报告，每条 finding 含「命中位置 file:line + 风险等级 + 一句话修复 + 现场验证方法」，接入方**不改代码即可 5 分钟内跑完**；现场验证判据三条——(a) 桌面客户端开启安全开关后无 token 连接被拒（`ws-server.ts:42` 的 `4401` 关闭码可作客观信号），带 token 成功出纸；(b) 不带 `x-render-key` 请求 `/render/pdf` 返回 401；(c) 前端构建产物 `grep` 不到密钥字符串。
4. **非目标（不该做）**：不真实出纸、不打印测试页；不做 token 爆破/Origin 伪造/时序侧信道等绕过验证（C 档）；不做依赖 CVE 扫描与通用 SAST（与 `npm audit`、既有扫描器重叠，收益低噪音高）；不改写用户任何文件、不自动「修复」；不扫 `demos/`。做了反而伤接入体验的是：C 档的绕过尝试会在客户现场留下异常连接与日志告警，且可能被甲方安全团队判定为攻击行为；自动改配置会让接入方失去对 token 的掌控。
5. **推荐 B 档（静态核验 + 非破坏性主动探测）**，并保留降级到 A 的开关。B 的主动部分只做三件无副作用探测：127.0.0.1 端口 17521~17540 是否在听、`GET /health`、不带密钥的 `POST /render/pdf` 期望 401。这三件合计秒级，且**只有 B 档能给出「客户端到底开没开鉴权」的运行时事实**——A 档静态读不到用户现场配置，首接入体检的核心价值会落空。

## 证据

- `clients/client/src/main/config.ts:35`：`securityEnabled: false`；`security.ts:20` `if (!cfg.securityEnabled) return { ok: true }` —— 默认对同源回环任意网页放行。`verified`
- `clients/client/src/main/security.ts:22`：token 走 sha256 摘要 + `timingSafeEqual`；`security.ts:25-31` 白名单非空才校验 Origin —— 技能应把「白名单留空」列为中危而非忽略。`verified`
- `clients/client/src/main/template-window.ts:1-6`：`sandbox: true / contextIsolation: true / nodeIntegration: false / webSecurity: true` —— 本库隐藏窗口基线已达标，应写为「接入方自建 Electron/iframe 时的对照基线」，不是待修项。`verified`
- `services/render/src/server.ts:38` `process.env.RENDER_API_KEY || 'dev-render-key'`；`42-49` 明文 `!==` 比较（与客户端常量时间口径不一致，属本库可提的改进，不影响扫描结论）；`53` `/health` 未过 `authMiddleware`。`verified`
- `services/render/src/server.ts:36`：body 上限 10MB、`91-95` 单请求 30s 超时（有界，不构成 DoS 面）。`verified`
- `skills/worm-print-platform-integration/SKILL.md:125-126,143`、`references/server-render.md:29,120,126`、`references/silent-print.md:112,173`：现有文档已有零散安全提示，但**没有一处给出可执行的核验步骤与判据**——新技能应补齐，且「桌面客户端接入文档增加推荐开启鉴权」的落点即 `silent-print.md` 第 110-112 节「安全配对」。`verified`
- `clients/client/README.md:221`：仅接受 `127.0.0.1:<端口>` Host（防 DNS rebinding）——技能应把「Host 头校验」列为本库已具备、接入方代理层需保持的能力。`verified`
- `demos/apps/vue3/vite.config.js:31,39`：`host: true` + 明文 dev 密钥，按用户口径不扫 demos。`verified`
- 版本基线 `clients/client/package.json:2` = `1.6.7`，与 `SKILL.md:16` 一致。`verified`
- 单次体检耗时估算「静态 <30s + 主动探测 <5s」为 `assumption`：未实测扫描器实现，仅有探测目标数量与既有超时上限（30s 为 render 请求超时，非探测预算）可参照。

## 风险

- 失败模式：B 档端口探测在客户内网被安全软件/EDR 拦下或触发告警，体检变成事故；缓解是探测前先声明只读+仅回环，并提供 `--static-only` 退回 A。
- 失败模式：静态 `grep` 密钥字面量误报（示例代码、测试夹具、`.env.example` 均含 `dev-render-key`），噪音高会让接入方直接关掉技能；缓解是命中后要求上下文（是否在构建入口/import 图内）再定级。
- 反例：若把本库源码当扫描目标，会报出 `dev-render-key` 默认值、`/health` 无鉴权、明文 `!==` 比较三条「库的问题」，与用户「Render 是案例，实现由用户完善」的定位冲突，且技能越界成对本仓的发难。
- 边界与前提：技能无法读取客户现场运行中的 `config.json`（不在仓库内），故「桌面客户端是否真开了鉴权」只能靠回环探测间接判定，判定不了的项必须显式标 `unknown` 而非默认通过。
- 边界与前提：主动探测默认目标端口起点 17521、扫描上限 20（`ws-server.ts:71`），若接入方改过 `port` 配置，探测窗口需可配置，否则会误报「客户端未运行」。

## 未决

1. B 档的主动探测是否需要**默认关闭、显式 `--probe` 才开**（更保守，但首接入体验退化成 A），还是默认开、提供 `--no-probe`？请定一个。
2. 探测范围是否允许含「宿主 render 服务的公网地址」（即非回环目标）？回环与同源代理探测低风险，打公网地址属于对外系统发起请求，需用户授权口径。
3. 技能的落地形态：顶层 `skills/` 新增独立技能目录，还是作为 `worm-print-platform-integration` 的一个 `references/security-audit.md` + SKILL.md 一节？影响 `skills` 包发布清单。
4. 是否同时把本库自身两处基线问题（`RENDER_API_KEY` 默认值、`/health` 无鉴权）记为待办，还是仅在文档中提示？

```text
seat: values
role: desktop-services-expert
agent: cli:qoder/Qwen3.8-Flash
dispatch_id: inline
phase: P2
time: 2026-12-08 00:00
skills_loaded: worm-print-platform-integration(仅阅读文档，未作为流程加载)
```
