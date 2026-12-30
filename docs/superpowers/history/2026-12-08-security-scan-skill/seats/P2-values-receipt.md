Detected 2 skill name conflicts across sources. Run /skills to inspect.
## 席位报告（values / desktop-services-expert / P2）

> 注：`docs/superpowers/history/2026-12-08-security-scan-skill/seat-report.md` 不存在（读取报 File does not exist），四段按通用「结论/证据/非目标/推荐」结构输出。`verified`=已读源码确认；`inferred`=由源码推断；`assumption`=需现场确认；`preference`=价值判断。

### 一、接入方真正需要被扫出的高危项（按分组）

**桌面客户端（本仓自身已具备防御，扫描对象是接入方配置）**
1. 安全开关未开（`securityEnabled:false` 默认值）+ 同机存在不可信网页 → 任意本地页面可静默出纸/提交 HTML。`verified`：config.ts:35 默认关闭；security.ts:20 `!cfg.securityEnabled` 直接放行。
2. 开了开关但 `allowedOrigins` 为空 → 只校验 token，不校验 Origin，配对 token 泄漏面扩大。`verified`：security.ts:25-32。
3. MCP 开启但 token 复用/泄漏（`/mcp` 恒要求 Bearer pairingToken，与安全开关解耦）。`verified`：client README.md:219-221。

**render 服务**
4. `RENDER_API_KEY` 未改，仍为默认 `dev-render-key`。`verified`：server.ts:38。
5. 密钥进前端 bundle（接入方反模式，静态扫宿主源码可查）。`verified`：server-render.md:29 明文禁止。
6. `/health` 无鉴权暴露池状态（信息量小，属低危提示项）。`verified`：server.ts:53-61。
7. 服务端 key 比较非常量时间（`key !== RENDER_KEY`，server.ts:44）——本仓自身可改进项，非接入方问题，扫描口径应区分。`verified`。

**静态设计器/宿主**
8. 宿主把 `{templateJson, printData, baseUrl}` 接口未鉴权、printData 越权可枚举他人单据数据（IDOR 类，属宿主业务层）。`inferred`：SKILL.md:70-78 后端契约无任何鉴权要求。
9. UMD 直挂宿主从 CDN 引 `dist/canvas.js` 无 SRI。`inferred`：installation.md 直挂节存在 CDN 用法。

**dev server**
10. Vite dev 配置 `allowedHosts:true`/`host:0.0.0.0` 带业务数据进内网/公网。`inferred`：属宿主工程常见错误配置，静态可读。

### 二、成功标准与现场验证

- 标准：扫出的每条高危都满足「有源码/配置证据 + 有明确修复动作 + 修复不破坏打印链路」；零误报优先于覆盖率（价值轨判断）。`preference`
- 现场验证：客户端侧开安全开关后无 token 连接被拒 `UNAUTHORIZED`（README.md:290 真机清单已有此项，扫描技能可直接复用其判据）；render 侧用默认 key 请求 `/render/pdf` 应 401、错误 key 也应 401（server.ts:44-48）。`verified`
- 5 分钟体检判据：无需起服务、无需浏览器，纯读源码+配置即可产出前 4 项结论。`inferred`

### 三、非目标（做了反而伤接入体验）

- 不做渗透式攻击：绕过验证（C 档）会在客户现场产生「扫描器自己在攻击我」的观感，且与用户「只读审计+建议」定位冲突。`preference`，与已知上下文一致
- 不扫 demos（用户明示）；不把 render 定位成生产安全基线——它是案例，密钥管理由用户完善（用户明示）。`verified`（上下文原话）
- 不做破坏性主动探测：对客户端 WS 端口发畸形帧会触发 `BUSY`/断开重连，干扰工位正在进行的打印。`inferred`（README.md:186 串行锁）
- 不输出 CVSS 评分/合规报告类噪音：接入方要的是「改哪一行」，不是评分表。`preference`

### 四、三档深度对比与推荐

| 档 | 首次接入 5 分钟体检 | 说明 |
|---|---|---|
| A 仅静态 | 可达标 | 上述 1-5、8-10 全部静态可判，覆盖绝大多数真实事故面 |
| B 静态+非破坏探测 | 勉强达标 | 探测仅两条：GET `/health`（server.ts:53）+ 默认 key 试一次 `/render/pdf` 取 401 指纹；客户端 17521 端口只 TCP 探测不握手——一旦 hello 失败会写客户端日志，产生噪音 |
| C +绕过验证 | 不可达标 | 时序/暴力类探测单条就超 5 分钟，且违反只读定位 |

**推荐 B，但探测面收缩到 render 两条 HTTP 检查，客户端侧坚持纯静态**（默认关开关是文档化设计而非漏洞，主动探测它没有信息增量，反而要教会接入方区分「设计默认」与「配置缺陷」）。`preference`。若用户认为「5 分钟」是硬指标，A 即可交付全部核心结论，B 的增量仅是「默认 key 是否真的还在用」这一条现场事实。`preference`

---
证据文件：`clients/client/src/main/security.ts`、`config.ts`、`template-window.ts`（沙箱 WebPreferences:1-6，本仓自身合规）、`clients/client/README.md`、`services/render/src/server.ts`、`skills/worm-print-platform-integration/SKILL.md`、`references/silent-print.md`、`references/server-render.md`。未修改任何文件。
