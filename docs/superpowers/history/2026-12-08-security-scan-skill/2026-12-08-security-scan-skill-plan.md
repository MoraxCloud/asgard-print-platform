# 安全扫描技能（worm-print-platform-security）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新增官方技能 `worm-print-platform-security`，对宿主工程与本仓做只读安全体检，并把「生产推荐开启桌面客户端鉴权」写进接入文档。

**Architecture:** 技能是纯 Markdown（`SKILL.md` + 三份 `references/`），不新增运行脚本；分发表现在 `skills/`，由 `scripts/sync-agent-skills.mjs` 镜像到 `.agents/skills/`；唯一代码改动是同步白名单与一条防漏登记的回归测试。

**Tech Stack:** Markdown、Node.js 内置 `node:test`、npm workspaces 脚本。

**Spec:** `docs/superpowers/history/2026-12-08-security-scan-skill/2026-12-08-security-scan-skill-design.md`

## Global Constraints

- 文件编码 UTF-8、无 BOM；单次写入不超过 500 行。
- 新技能目录只允许 `SKILL.md` 与 `references/*.md`，不新增可执行脚本。
- 不修改 `demos/` 以外的宿主代码；`demos/` 只加一行文档警示。
- 全文禁止「默认开启鉴权」表述；demos 例外必须在技能与 `demos/README.md` 各出现一次。
- 探测只允许 `127.0.0.1` / `localhost`；禁止 `X-Render-Key`、禁止非空业务体。
- 报告中的密钥、token、业务数据必须脱敏。
- 提交信息用中文。

## Review Focus

1. 宿主只用 `core/client` 的 `PrintClient`、未依赖私有包 → 客户端组必须命中，不能整组跳过。
2. 同一份 `securityEnabled: false` 在本地 demo 与生产交付中判级不同 → 报告必须写明判级依据，判不了标 `unknown`。
3. 产物中同时存在服务源码常量与真实 token → 只报真实值或高熵串，不报字段名。
4. 回环端口被无关进程占用 → 必须用 PID 核验进程，不得判定为打印客户端。
5. 远端 render 或探测无权限 → `unknown`，不得计入通过。

---

### Task 1: 技能主体 `SKILL.md`

**Files:**
- Create: `skills/worm-print-platform-security/SKILL.md`

**Interfaces:**
- Consumes: 无
- Produces: frontmatter `name: worm-print-platform-security`；正文引用 `references/checklist.md`、`references/probe-commands.md`、`references/report-template.md` 三个固定文件名。

- [ ] **Step 1: 写 frontmatter 与触发说明**

description 必须含：宿主工程、本仓自检、桌面客户端鉴权、render 密钥、静态设计器、dev server、分级报告、demos 例外。name 固定为 `worm-print-platform-security`。

- [ ] **Step 2: 写模式判定节**

写死两条判据：本仓自检需 `package.json` 的 `name === 'worm-print-platform'` 且同时存在 `packages/core`、`clients/client`、`services/render`；否则按宿主工程。列出四组适用面判据（`@worm-print-platform/core/client` 的 `PrintClient`、`/render/*` 或 `RENDER_API_KEY`、`<print-designer>`/`canvas/vue3`/UMD、dev server 与供应链）。主场景写宿主工程，自检写次场景。

- [ ] **Step 3: 写流程与禁止项**

六步流程：判定并复述模式范围 → 只读收集事实 → 按清单核对并标 `verified|inferred|unknown` → 需要运行时事实时展示探测命令并获确认 → 输出报告（默认对话、按需落 `security-report.md`）→ 给最小修复与验证。禁止项单列：C 档绕过、demos 目标、回显密钥、非回环请求、真实出纸、带 `X-Render-Key` 的探测。

- [ ] **Step 4: 核验结构与关键词**

Run: `head -5 skills/worm-print-platform-security/SKILL.md && grep -c "worm-print-platform-security" skills/worm-print-platform-security/SKILL.md`
Expected: 首行 `---`，第 2 行 `name: worm-print-platform-security`；计数 ≥1。

Run: `grep -n "core/client\|PrintClient" skills/worm-print-platform-security/SKILL.md`
Expected: 命中客户端组判据。

Run: `grep -n "127.0.0.1\|localhost" skills/worm-print-platform-security/SKILL.md && grep -n "demos" skills/worm-print-platform-security/SKILL.md`
Expected: 两处都命中。

- [ ] **Step 5: Commit**

```bash
git add skills/worm-print-platform-security/SKILL.md
git commit -m "docs(skills): 新增安全扫描技能主体"
```

---

### Task 2: 检查清单 `references/checklist.md`

**Files:**
- Create: `skills/worm-print-platform-security/references/checklist.md`

**Interfaces:**
- Consumes: Task 1 的 `SKILL.md` 引用。
- Produces: 固定编号 `CLI-*`、`RND-*`、`DSN-*`、`DEV-*`、`SUP-*`，供报告引用；固定字段「编号/适用模式/级别/判据/证据要求/修复建议/验证方法/误报边界」。

- [ ] **Step 1: 写五组检查项**

桌面客户端（CLI-*）：安全开关未开的生产场景、开关开但 `allowedOrigins` 空、token 进仓库/前端/日志/URL、MCP token 泄漏、WS 绑定非回环。
render（RND-*）：`RENDER_API_KEY` 未设/空/`dev-render-key`/弱值、密钥进前端 bundle 或 dev 代理、`/render/*` 与 `/health` 公网暴露、缺反代限流（提示）、模板远程 URL 与 `file://` 取回面。
静态设计器/宿主（DSN-*）：`uploadImage` 无类型大小限制、`baseUrl`/`fontBaseUrl` 任意 URL、模板 JSON 无来源校验与 IDOR、CDN 无 SRI、缺 CSP（提示）、20MB HTML 直提。
dev server（DEV-*）：`host: 0.0.0.0`/`allowedHosts: true`、proxy 明文注入密钥、`server.fs.allow` 放宽。
供应链（SUP-*）：插件 `dist` 随宿主提交、来源校验、依赖锁、core/canvas/plugin-kit 版本不一致。

- [ ] **Step 2: 写级别口径与判级前提**

四级定义照 spec §7.2；必须写明「开发/生产同配置判级不同，判不了标 `unknown` 并给自查方法」；写明「宿主未安装对应链路整组跳过，不按未启用记漏洞」。

- [ ] **Step 3: 写本仓自检基线例外表**

照 spec §7.2 表格逐行落：`config.ts:35` 提示、`server.ts:38` 提示、`server.ts:53` 低危、`server.ts:44` 提示、`electron-main.mjs:59` 例外、`docs/commands.md:204` 示例例外。表头固定「位置/现象/自检判级/理由」。

- [ ] **Step 4: 核验覆盖与判级词**

Run: `grep -c "^### \|^| CLI-\|^| RND-\|^| DSN-\|^| DEV-\|^| SUP-" skills/worm-print-platform-security/references/checklist.md`
Expected: ≥5。

Run: `grep -n "unknown\|开发\|生产\|基线例外" skills/worm-print-platform-security/references/checklist.md`
Expected: 每类关键词至少命中一次。

- [ ] **Step 5: Commit**

```bash
git add skills/worm-print-platform-security/references/checklist.md
git commit -m "docs(skills): 新增安全扫描检查清单"
```

---

### Task 3: 探测命令 `references/probe-commands.md`

**Files:**
- Create: `skills/worm-print-platform-security/references/probe-commands.md`

**Interfaces:**
- Consumes: Task 2 的编号；报告引用。
- Produces: 三平台命令与守卫条款，固定结果三态 `pass|fail|unknown`。

- [ ] **Step 1: 写前置与守卫**

前置三条：目标必须是 `127.0.0.1`/`localhost`；从配置读实际端口（客户端 17521 起递增，render 默认 3001）；展示命令并获确认，单条 5 秒超时。守卫单列：禁止 `X-Render-Key`、禁止 `templateJson` 或非空业务体、禁止真实出纸、结果三态且 `unknown` 不计通过、排除 `.agents/skills/`、`docs/`、报告自身。

- [ ] **Step 2: 写三平台命令**

端口：macOS `lsof -nP -iTCP:<port> -sTCP:LISTEN`；Linux `ss -ltnp 'sport = :<port>'`；Windows `netstat -ano | findstr :<port>`。必须用 PID 接 `ps -p <pid> -o command=`（Windows `tasklist /FI "PID eq <pid>"`）确认进程。

render 鉴权存在性：`curl --max-time 5 -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:<port>/render/pdf -H 'content-type: application/json' -d '{}'`，期望 401；必须写明「401 只证明鉴权中间件存在，不证明密钥强度」。

`/health`：`curl --max-time 5 -s -o /dev/null -w '%{http_code}' http://127.0.0.1:<port>/health`。

产物泄漏：`rg -n --hidden -g '!node_modules' -g '!.agents/skills' -g '!docs' '<真实token值>' <dist>`；无 rg 用 `grep -RIn --exclude-dir=node_modules`，Windows 用 `Select-String -Path <dist>\* -Pattern '<真实token值>' -Recurse`。

- [ ] **Step 3: 写误报边界**

写明：不得用 `dev-render-key|pairingToken` 等字段名/源码常量做搜索模式；拿不到真实值标 `unknown`；端口有监听不等于客户端；远端 render 不探测、请在服务器本机执行。

- [ ] **Step 4: 核验命令与禁止词**

Run: `grep -c "127.0.0.1" skills/worm-print-platform-security/references/probe-commands.md && grep -n "netstat\|ss -ltnp\|lsof" skills/worm-print-platform-security/references/probe-commands.md`
Expected: 三平台命令齐全。

Run: `grep -n "X-Render-Key\|不证明密钥强度\|unknown" skills/worm-print-platform-security/references/probe-commands.md`
Expected: 三类都在。

Run: `grep -n "ps -p\|tasklist\|真实token值" skills/worm-print-platform-security/references/probe-commands.md`
Expected: 进程核验与真实值搜索模式都命中。

- [ ] **Step 5: Commit**

```bash
git add skills/worm-print-platform-security/references/probe-commands.md
git commit -m "docs(skills): 新增安全探测命令与边界"
```

---

### Task 4: 报告模板 `references/report-template.md`

**Files:**
- Create: `skills/worm-print-platform-security/references/report-template.md`

**Interfaces:**
- Consumes: Task 2 编号、Task 3 三态。
- Produces: 报告结构，含「上线建议」三选一与脱敏规则。

- [ ] **Step 1: 写模板与落盘规则**

默认对话输出；按需写项目根 `security-report.md`，同名存在追加时间戳。语言跟随用户，默认中文。密钥/token/业务数据脱敏（前后各 2 位或 `<已配置>`）。

- [ ] **Step 2: 写报告骨架**

照 spec §7.4：模式/范围/时间；结论（上线建议三选一、统计、必须先处理）；发现（级别/位置/证据/影响/修复/验证/误报边界）；未覆盖项；声明（render 是案例、非渗透测试）。

- [ ] **Step 3: 核验结构**

Run: `grep -n "上线建议\|可上线\|修复后上线\|信息不足" skills/worm-print-platform-security/references/report-template.md`
Expected: 三类取值都出现一次。

Run: `grep -n "脱敏\|security-report.md" skills/worm-print-platform-security/references/report-template.md`
Expected: 两处命中。

- [ ] **Step 4: Commit**

```bash
git add skills/worm-print-platform-security/references/report-template.md
git commit -m "docs(skills): 新增安全体检报告模板"
```

---

### Task 5: 接入文档补「生产推荐开启鉴权」

**Files:**
- Modify: `skills/worm-print-platform-integration/references/silent-print.md`（「安全配对」节）
- Modify: `skills/worm-print-platform-integration/SKILL.md`（链路 C 与验收节）
- Modify: `skills/worm-print-platform-integration/references/mcp-host-integration.md`（Bearer 段落）

**Interfaces:**
- Consumes: Task 1 技能名。
- Produces: 三处互相指向的文案。

- [ ] **Step 1: 改 `silent-print.md` 安全配对节**

加：生产推荐 `securityEnabled: true`、`allowedOrigins` 非空、token 不入库不入日志；「demos 不开启鉴权仅为本地测试便利，不作为生产范例」；指向 `worm-print-platform-security`。

- [ ] **Step 2: 改 `SKILL.md` 两处指针**

链路 C 与验收节各加一句「生产鉴权与体检见…」，不复制细节。

- [ ] **Step 3: 改 `mcp-host-integration.md`**

Bearer 段落加一句「token 管理见安全配对」，不展开开关语义。

- [ ] **Step 4: 核验措辞**

Run: `grep -n "demos" skills/worm-print-platform-integration/references/silent-print.md`
Expected: 命中测试便利说明。

Run: `grep -rn "默认开启鉴权" skills/worm-print-platform-integration/`
Expected: 无输出。

- [ ] **Step 5: Commit**

```bash
git add skills/worm-print-platform-integration
git commit -m "docs(skills): 接入文档推荐生产开启鉴权"
```

---

### Task 6: demos 与客户端/安全文档留痕

**Files:**
- Modify: `demos/README.md`（开头说明区）
- Modify: `clients/client/README.md`（安全节）
- Modify: `SECURITY.md`（交叉链接）

**Interfaces:**
- Consumes: Task 1 技能名。
- Produces: 三处一致的「demos 例外 + 生产开启 + 体检入口」。

- [ ] **Step 1: demos 警示**

在 `demos/README.md` 合适位置加一行：demos 默认关闭桌面客户端鉴权仅为测试便利，生产接入必须开启。

- [ ] **Step 2: 客户端 README 指针**

安全节加一句：生产部署与体检见 `worm-print-platform-security` 技能。

- [ ] **Step 3: SECURITY.md 交叉链接**

加链接指向新技能，不重复内容。

- [ ] **Step 4: 核验**

Run: `grep -n "生产" demos/README.md | head -5 && grep -n "worm-print-platform-security" clients/client/README.md SECURITY.md`
Expected: demos 命中警示；两个文件各命中技能名。

- [ ] **Step 5: Commit**

```bash
git add demos/README.md clients/client/README.md SECURITY.md
git commit -m "docs: 标注 demos 鉴权例外并补充安全体检入口"
```

---

### Task 7: 同步白名单与防漏登记测试

**Files:**
- Modify: `scripts/sync-agent-skills.mjs:19-23`
- Modify: `.githooks/pre-commit:10-12`
- Modify: `scripts/sync-agent-skills.test.mjs`（白名单断言 + 新增守卫测试）

**Interfaces:**
- Consumes: `SYNC_SKILL_NAMES`（已导出）。
- Produces: 四技能白名单；守卫测试 `skills/worm-print-platform-*` 必须全部在白名单内。

- [ ] **Step 1: 先写失败测试**

在 `scripts/sync-agent-skills.test.mjs` 顶部补 `readdirSync` 与 `fileURLToPath` 导入；把「默认白名单为三个官方技能」改为四项并改名为「默认白名单为四个官方技能」；新增：

```js
test('skills/ 下所有官方技能都登记在同步白名单', () => {
  const repoRoot = fileURLToPath(new URL('../', import.meta.url))
  const dirs = readdirSync(join(repoRoot, 'skills'), { withFileTypes: true })
    .filter(e => e.isDirectory() && e.name.startsWith('worm-print-platform-'))
    .map(e => e.name)
  for (const name of dirs) {
    assert.ok(SYNC_SKILL_NAMES.includes(name), `${name} 未登记 SYNC_SKILL_NAMES`)
  }
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npm run test:skills-sync`
Expected: FAIL，提示 `worm-print-platform-security 未登记 SYNC_SKILL_NAMES`。

- [ ] **Step 3: 改白名单与预提交**

`SYNC_SKILL_NAMES` 追加 `'worm-print-platform-security'`；`.githooks/pre-commit` 的 `git add` 追加 `.agents/skills/worm-print-platform-security`。

- [ ] **Step 4: 运行确认通过**

Run: `npm run test:skills-sync`
Expected: PASS，全部用例通过。

- [ ] **Step 5: 同步镜像**

Run: `npm run skills:sync && npm run skills:sync:check`
Expected: 两条命令均退出 0；`.agents/skills/worm-print-platform-security/SKILL.md` 存在。

- [ ] **Step 6: Commit**

```bash
git add scripts/sync-agent-skills.mjs scripts/sync-agent-skills.test.mjs .githooks/pre-commit .agents/skills/worm-print-platform-security
git commit -m "chore(skills): 登记安全技能并加防漏登记测试"
```

---

### Task 8: 八处技能计数与安装命令

**Files:**
- Modify: `skills/README.md:3,31-32,50` 与技能表
- Modify: `README.md:79,294-296,300-305`
- Modify: `packages/skills/README.md:74-79`
- Modify: `docs/guide/01-getting-started.md:43-58,122`
- Modify: `docs/guide/AGENTS.md:45-47`

**Interfaces:**
- Consumes: Task 1 技能名与安装名。
- Produces: 全部文档从「三个技能」改为「四个技能」，并补安装命令。

- [ ] **Step 1: 更新三份 README**

`skills/README.md`、根 `README.md`、`packages/skills/README.md` 的计数、技能表、快捷安装、镜像花括号名补入 `worm-print-platform-security`。

- [ ] **Step 2: 更新 docs/guide**

`01-getting-started.md` 技能表、安装命令、提示词；`AGENTS.md` 安装块。

- [ ] **Step 3: 核验无残留「三个技能」**

Run: `grep -rn "三个技能\|三个官方技能" README.md skills/README.md packages/skills/README.md docs/guide/`
Expected: 无输出。

Run: `grep -rn "worm-print-platform-security" README.md skills/README.md packages/skills/README.md docs/guide/ | wc -l`
Expected: ≥8。

- [ ] **Step 4: Commit**

```bash
git add README.md skills/README.md packages/skills/README.md docs/guide
git commit -m "docs: 技能清单补入安全扫描技能"
```

---

### Task 9: 全量验收

**Files:**
- 无新增；只读核验与必要修补。

**Interfaces:**
- Consumes: Task 1–8 全部产物。
- Produces: 验收记录，写入提交说明或 plan 勾选。

- [ ] **Step 1: 跑技能同步与测试**

Run: `npm run skills:sync:check && npm run test:skills-sync`
Expected: 均退出 0。

- [ ] **Step 2: 自检模式实跑**

按 `skills/worm-print-platform-security/SKILL.md` 对本仓跑一次（排除 `demos/`）：确认命中基线例外表、无表外高危、报告密钥脱敏、上线建议有明确取值。

- [ ] **Step 3: 文档一致性**

Run: `grep -rn "默认开启鉴权" skills/ clients/ demos/ SECURITY.md README.md`
Expected: 无输出。

Run: `grep -c "demos" skills/worm-print-platform-security/SKILL.md demos/README.md`
Expected: 两个文件各 ≥1。

- [ ] **Step 4: 编码与改动面**

Run: `git diff --stat` 与 `git status --porcelain`
Expected: 只有本计划涉及的文件；无新增可执行脚本；无 `demos/` 代码改动。

- [ ] **Step 5: Commit（如有修补）**

```bash
git add -A
git commit -m "chore: 安全扫描技能验收修补"
```
