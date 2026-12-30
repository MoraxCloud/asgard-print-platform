# 安全扫描技能（worm-print-platform-security）设计

日期：2026-12-08
状态：待批准
相关：`docs/superpowers/history/2026-12-08-security-scan-skill/ledger.md`（P2/P3 席位回执）

## 1. 意图与为什么

接入方把设计器、render 服务、桌面客户端接进自己的系统后，默认配置往往带着「案例级」假设直接上线：桌面客户端安全开关默认关闭、render 密钥缺省 `dev-render-key`、dev server 监听 `0.0.0.0`、密钥被 dev 代理注入进前端产物。这些不是库的 bug，而是接入配置问题，目前只能靠接入方自己碰运气发现。

本设计新增一个官方技能，让 AI Agent 在接入方项目里按 web 暴露面做一次只读体检，给出带证据的分级发现与最小修复建议；同时把「生产推荐开启桌面客户端鉴权」写进现有接入技能，避免默认关闭被误读为生产建议。

## 2. 目标

1. 新增官方技能 `skills/worm-print-platform-security/`，纯 Markdown（`SKILL.md` + `references/`），不发布可执行脚本。
2. 支持两种模式。**主场景是宿主工程**；本仓自检是给维护者用的次场景，技能正文先讲宿主，再讲自检。
   - 宿主工程模式（默认）：扫接入方项目本体与其部署配置。
   - 本仓自检模式：扫 `packages/`、`services/`、`clients/`、`marketplace/`、`scripts/`；`docs/` 只查密钥/token 真实值泄漏；**demos 始终不作为扫描目标**。
3. 默认静态核验；主动探测**只允许回环**，执行前必须向用户声明目标与命令并获确认。非回环目标一律不探测，由用户在其服务器本机执行或标 `unknown`。
4. 发现分四级：高危 / 中危 / 低危 / 提示；每条含位置、证据、影响、最小修复、验证方法、误报边界。
5. 报告给出上线建议（可上线 / 修复后上线 / 信息不足），不是单纯发现列表。
6. 接入技能补「生产推荐开启鉴权」，明确「demos 不开鉴权仅为测试便利，不作生产范例」。
7. 分发链路登记完整，并补一条防漏登记的回归测试。

## 3. 非目标

- 不把 demos 作为扫描对象，也不因 demos 默认关闭鉴权而报漏洞。
- 不做 §6 方案 C 的绕过验证：不伪造 Origin、不爆破/枚举 token、不做时序侧信道、不做 SSRF/路径穿越利用。
- 不做依赖 CVE 扫描、通用 SAST、合规评分或 CVSS 报告；这些与 `npm audit` 和既有扫描器重叠。
- 不自动修改宿主代码或配置。
- 不把 render 当生产安全基线；它是可运行的案例。
- 不新增运行脚本、不安装依赖、不打印测试页。

## 4. 反目标（做了就算失败）

- 把本仓的「案例默认值」当成接入方漏洞上报，技能越界成本仓发难。
- 把「目标不可达 / 服务未启动」判为「通过」。
- 把「无密钥请求返回 401」当作「密钥强度合格」的证据。
- 文档出现「默认开启鉴权」之类与 `security.ts` 实现矛盾的表述。
- 报告回显配对 token、`RENDER_API_KEY` 明文或业务数据。
- 扫描动作触发真实出纸、写业务文件或向非回环目标发请求。

## 5. 约束（已验证事实）

- `clients/client/src/main/config.ts:35`：`securityEnabled: false` 默认关闭；`port` 默认 17521，占用时自动递增。
- `clients/client/src/main/security.ts:20`：关闭即直接放行；`25-31` 白名单非空才校验 Origin。
- `clients/client/src/main/mcp-host.ts:67`：`/mcp` 恒要求 Bearer token，与安全开关无关。
- `clients/client/src/main/ws-server.ts`：仅绑 `127.0.0.1`，校验 `Host`。
- 接入方 SDK 是 `@worm-print-platform/core/client` 的 `PrintClient`；`@worm-print-platform/client` 是私有 Electron 包，不会出现在宿主依赖里。
- `services/render/src/server.ts:38`：`RENDER_API_KEY || 'dev-render-key'`；`:42-49` 鉴权在体校验之前；`:53` `/health` 无鉴权；默认端口 `3001`。
- 现成 canary：`npm run test:security:canary`，覆盖 render 与 client。
- 官方技能镜像白名单硬编码于 `scripts/sync-agent-skills.mjs:19-23`；预提交只 `git add` 三个目录（`.githooks/pre-commit:10-12`）；同步测试断言三个技能（`scripts/sync-agent-skills.test.mjs:76-82`）。
- 分发文档至少 8 处含「三个技能」或安装命令：`skills/README.md:3,31-32,50`、根 `README.md:79,294-296,300-305`、`packages/skills/README.md:74-79`、`docs/guide/01-getting-started.md:43-58,122`、`docs/guide/AGENTS.md:45-47`。
- `SECURITY.md` 已存在，需加交叉链接。
- CI 仅 `workflow_dispatch` 手动触发，不能作为强制门禁；强制点在预提交与本地验收。
- 技能随 git 分发、不参与 npm 发布；安装器按 `skills/<name>` 稀疏检出，无需改代码。

## 6. 方案对比

| 方案 | 做法 | 代价 | 失败模式 | 结论 |
| --- | --- | --- | --- | --- |
| A 纯文档 + 探测命令 | 清单与判据写进 references，回环探测以命令给出，Agent 在用户确认后执行 | 需靠 Agent 守纪律，证据强度弱于脚本 | Agent 误改命令、漏掉三态结果 | **选中** |
| B 文档 + 探针脚本 | 随技能发布 200–300 行 Node 探针，`--probe` 开启 | 新增运行代码、测试、信任面与维护成本 | 脚本被误用于生产、守卫缺失 | 未选：当前收益不抵成本 |
| C 纯静态清单 | 不含任何探测命令 | 无 | 无法核验鉴权是否真的生效 | 未选：首接入体检核心价值落空 |
| D 只改接入文档 + 复用 canary | 不新增技能 | 最小 | 无法对宿主项目逐项体检，用户诉求落空 | 未选：用户明确要扫描技能 |

选择理由（用户 2026-12-08 决策）：A 同时满足证据要求与分发/审查模型。C 档在本设计中特指上表方案 C；正文首次出现处必须带此定义，避免读者卡住。

## 7. 技能结构

```text
skills/worm-print-platform-security/
├── SKILL.md
└── references/
    ├── checklist.md          # 检查项、判据、级别、修复、验证、误报边界
    ├── probe-commands.md     # 回环探测命令与守卫
    └── report-template.md    # 报告结构与脱敏要求
```

不提供 `agents/openai.yaml`：现有三个官方技能只有 integration 有，缺它不构成约定破坏。

### 7.0 模式判定与适用面

- 本仓自检：仓库根 `package.json` 的 `name` 为 `worm-print-platform`，且同时存在 `packages/core`、`clients/client`、`services/render`。只有用户明确说「扫本仓」或满足该特征时才切本仓模式。
- 宿主工程：以实际使用到的链路决定适用面，不适用整组跳过，并在报告「未覆盖项」写明原因：
  - 客户端组：源码或依赖出现 `@worm-print-platform/core/client` 的 `PrintClient`、`print.submitHtml`/`print.submit` 调用，或配置了桌面客户端地址。
  - render 组：调用 `/render/*`、配置 `RENDER_API_KEY`、或自带 render 部署。
  - 静态设计器组：使用 `<print-designer>`、`canvas/vue3` 或 UMD `canvas.js`。
  - dev server 组与供应链提示组：任何工程都跑。
- 模式不是命令行开关：技能是纯文档，由 Agent 判定并向用户复述「模式 + 范围 + 跳过的组」。

### 7.1 SKILL.md

- frontmatter：`name: worm-print-platform-security`；description 覆盖宿主工程/本仓自检、四个暴露面、分级报告、只读边界、demos 例外。
- 正文流程：
  1. 判定模式与范围（默认宿主；本仓需显式确认），复述给用户。
  2. 只读收集事实：依赖版本、Vite/构建配置、render 部署与反代、客户端配置、构建产物。
  3. 按 `checklist.md` 逐项核对，标注 `verified` / `inferred` / `unknown`。
  4. 需要运行时事实时，先展示 `probe-commands.md` 中对应命令与目标，获用户确认后执行；只允许回环。
  5. 输出报告：默认对话摘要；用户要求时按 `report-template.md` 落盘 `security-report.md`。
  6. 给出最小修复与验证判据，不自动改文件。
- 明确禁止：C 档、demos 目标、回显密钥、非回环请求、真实出纸、带 `X-Render-Key` 的探测。

### 7.2 checklist.md

按暴露面分组，每项固定字段：编号、适用模式、级别、判据、证据要求、修复建议、验证方法、误报边界。

| 组 | 代表项（非穷举） |
| --- | --- |
| 桌面客户端 | 安全开关未开（生产）；开关开但 `allowedOrigins` 为空；token 进仓库/前端/日志/URL；MCP 开启但 token 泄漏；WS 绑定非回环 |
| render 服务 | `RENDER_API_KEY` 未设置、为空、等于 `dev-render-key` 或弱值；密钥进前端 bundle/dev 代理；`/render/*`、`/health` 公网暴露；缺反代与限流（提示）；模板远程 URL/`file://` 取回面 |
| 静态设计器 / 宿主 | `uploadImage` 无类型/大小限制；`baseUrl`/`fontBaseUrl` 接受任意 URL；模板 JSON 无来源校验与越权（IDOR）；CDN 无 SRI；缺 CSP（提示）；20MB HTML 直提链路 |
| dev server | `host: 0.0.0.0` / `allowedHosts: true`；proxy 明文注入密钥；`server.fs.allow` 放宽 |
| 供应链（提示） | 插件 `dist` 随宿主提交、来源校验；依赖锁文件与版本锁定；core/canvas/plugin-kit 版本不一致 |

级别口径：高危 = 未授权即可造成打印/数据外泄或远程取回；中危 = 需要本机或弱前提但可放大；低危 = 信息暴露或加固缺失；提示 = 最佳实践。

判级前提：同一配置在开发/本地环境与生产环境含义不同。桌面客户端安全开关关闭，在只跑本地 demo 的工程里记「提示」，在对外交付或含真实业务数据的部署里记「高危」；报告必须写明判级依据，判不了环境的项标 `unknown` 并给出用户自查方法。宿主未安装对应链路时整组跳过，不按「未启用」记漏洞。

**本仓自检基线例外表**（固定章节，仅自检模式生效，宿主模式按正常判级）：

| 位置 | 现象 | 自检判级 | 理由 |
| --- | --- | --- | --- |
| `clients/client/src/main/config.ts:35` | `securityEnabled: false` | 提示 | 产品设计默认，文档已要求生产开启 |
| `services/render/src/server.ts:38` | `dev-render-key` 兜底 | 提示 | render 是案例，生产必须覆盖 |
| `services/render/src/server.ts:53` | `/health` 无鉴权 | 低危 | 仅暴露池状态，部署应内网 |
| `services/render/src/server.ts:44` | 密钥明文比较 | 提示 | 本仓改进项，不构成接入方漏洞 |
| `scripts/security-canary/electron-main.mjs:59` | `webSecurity:false` | 例外 | 隔离的金丝雀控制窗口 |
| `docs/commands.md:204` 等 | 示例密钥字面量 | 例外 | 文档示例，非运行配置 |

自检模式首跑必须命中该表且不产生高危；出现表外高危即视为技能误报，先修技能再交付。

### 7.3 probe-commands.md

探测前置：

1. 确认目标为 `127.0.0.1` 或 `localhost`；否则不探测，记录 `unknown` 并说明「请在被测服务器本机执行」。
2. 从项目配置读取实际端口；客户端默认 17521 起自动递增，render 默认 3001。
3. 向用户展示命令全文，确认后执行；单条命令 5 秒超时。

命令（三平台）：

- 端口监听：
  - macOS：`lsof -nP -iTCP:<port> -sTCP:LISTEN`
  - Linux：`ss -ltnp 'sport = :<port>'`
  - Windows：`netstat -ano | findstr :<port>`
  - 必须用 PID 接 `ps -p <pid> -o command=`（Windows `tasklist /FI "PID eq <pid>"`）确认进程是打印客户端；仅「端口有监听」不得判定为客户端。
- render 鉴权存在性：`curl --max-time 5 -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:<port>/render/pdf -H 'content-type: application/json' -d '{}'`，期望 401。
  - 该结果**只证明鉴权中间件存在**，不证明密钥强度；禁止据此写「密钥合格」。
  - 禁止添加 `X-Render-Key`，禁止携带 `templateJson` 或任何非空业务体。
- `/health`：`curl --max-time 5 -s -o /dev/null -w '%{http_code}' http://127.0.0.1:<port>/health`。
- 产物泄漏：
  - 有 ripgrep：`rg -n --hidden -g '!node_modules' -g '!.agents/skills' -g '!docs' '<真实token值>' <dist>`
  - 无 ripgrep：`grep -RIn --exclude-dir=node_modules '<真实token值>' <dist>`（Windows：`Select-String -Path <dist>\* -Pattern '<真实token值>' -Recurse`）
  - 只搜真实 token/密钥值或高熵字符串；不得用 `dev-render-key|pairingToken` 这类字段名/源码常量做模式，否则会把服务源码与设计文档自身判成泄漏。拿不到真实值时标 `unknown`，交人工确认。
  - 扫描范围排除 `.agents/skills/`、`docs/`、报告自身。

结果三态：`pass` / `fail` / `unknown`（不可达、无权限、无法确认进程）。`unknown` 不得计入通过。

### 7.4 report-template.md

报告语言跟随用户；默认中文。默认只在对话输出摘要；用户要求落盘时写到项目根 `security-report.md`，同名已存在则追加时间戳后缀。密钥、token、业务数据一律脱敏（只留前后各 2 位或 `<已配置>`）。

```text
# 安全体检报告
模式 / 范围 / 时间
## 结论
- 上线建议：可上线 / 修复后上线 / 信息不足
- 统计：高危 n / 中危 n / 低危 n / 提示 n / unknown n
- 必须先处理：<编号列表或「无」>
## 发现
### [级别] <标题>（<位置>）
证据：<file:line 或命令输出摘要，密钥脱敏>
影响：
最小修复：
验证：
误报边界：
## 未覆盖项
<不适用链路 / 非回环未探测 / 无法判定环境>
## 声明
render 为案例实现；本报告不构成渗透测试。
```

## 8. 接入文档改动

1. `skills/worm-print-platform-integration/references/silent-print.md`「安全配对」节新增：
   - 生产推荐开启 `securityEnabled`、设置非空 `allowedOrigins`、token 不入库不入日志。
   - demos 不开启鉴权仅为本地测试便利，不作为生产范例。
   - 指向 `worm-print-platform-security` 做体检。
2. `skills/worm-print-platform-integration/SKILL.md` 在链路 C 与验收节各加一句指针，不复制细节。
3. `skills/worm-print-platform-integration/references/mcp-host-integration.md` 只补一句「MCP 恒要求 Bearer，token 管理见安全配对」，不展开鉴权开关语义。
4. `demos/README.md` 加一行警示：demos 默认关闭桌面客户端鉴权仅为测试便利，生产接入必须开启。
5. `clients/client/README.md` 安全节加一句指向新技能，保持口径一致。
6. `SECURITY.md` 加交叉链接：接入方体检见 `worm-print-platform-security`。

## 9. 分发与一致性登记

新增技能名 `worm-print-platform-security` 后必须同步：

1. `scripts/sync-agent-skills.mjs` 的 `SYNC_SKILL_NAMES`。
2. `.githooks/pre-commit` 的 `git add .agents/skills/...` 追加新目录。
3. `scripts/sync-agent-skills.test.mjs` 的「默认白名单」断言；并新增守卫：`skills/worm-print-platform-*` 目录必须全部在 `SYNC_SKILL_NAMES` 内，防止漏登记时 `skills:sync:check` 静默通过。
4. `skills/README.md`：`:3` 计数、`:31-32` 安装示例、`:50` 花括号镜像名、技能表。
5. 根 `README.md`：`:79` 提示词、`:294-296` 技能表、`:300-305` 快捷安装。
6. `packages/skills/README.md:74-79` 技能表。
7. `docs/guide/01-getting-started.md:43-58` 技能表与安装命令、`:122` 提示词。
8. `docs/guide/AGENTS.md:45-47` 安装块。
9. 本地执行 `npm run skills:sync` 生成 `.agents/skills/worm-print-platform-security/`。

`agent-roles.json` 不需要登记：它不是角色，`extra_required_skills` 只在需要强制加载时使用。

## 10. 验收

1. `npm run skills:sync:check` 通过，镜像与源一致。
2. `npm run test:skills-sync` 通过，新增的目录子集守卫有效（故意删一个白名单项应失败）。
3. `SKILL.md` frontmatter 合法，description 含触发场景。
4. 全文无「默认开启鉴权」表述；demos 例外在技能与 `demos/README.md` 中各出现一次。
5. 自检模式跑一次（排除 demos）：命中基线例外表，无表外高危；报告密钥全部脱敏；上线建议有明确取值。
6. 三平台探测命令齐全，产物搜索不含字段名/源码常量模式。
7. `git diff` 审查：无脚本新增、无宿主代码改动、无无关重构；文件 UTF-8 无 BOM。

## 11. 留给实现者

- 各级别的具体阈值与文案。
- `checklist.md` 的具体条数与稳定编号（按暴露面编号，便于报告引用）。
- 是否在根 `AGENTS.md` 验收清单加 `skills:sync:check`（本设计建议加，但属仓库治理，需批准）。
- 是否补 `agents/openai.yaml`（可选，不影响约定）。
