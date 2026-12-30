# 技能驱动的自动打印接入设计（统一主技能 + 渐进式披露）

- 日期：2026-12-10
- 状态：已优化（遵循 `AGENTS.md` 全部仓库铁律）
- 范围：`skills/worm-print/`（分发真源）、旧技能薄兼容入口、`packages/skills`、`README.md`、`scripts/sync-agent-skills.mjs`

## 1. 意图与核心目标

让 AI 在仅获得本开源仓库地址（Gitee / GitHub）后，能够**只读探测宿主项目 → 逐个澄清未决业务需求 → 自动完成 worm-print-platform 的最小化接入与真实验收**。

核心设计目标：

1. **单一主技能统一收口（`worm-print`）**：将宿主集成（integration）、MCP 画布与模板操作（mcp）、国际化（i18n）、安全体检（security）与全部官方插件能力，统一收口到单一主技能 `skills/worm-print/`；用户与 AI 只需安装并加载一个技能。
2. **严格三层渐进式披露（Progressive Disclosure）**：主文只做路由与门禁，专题与插件文档严格按宿主技术栈、用户勾选范围和运行时探测结果按需加载，避免一次性灌入无关文档污染上下文。
3. **每插件一独立文档（1:1 映射）**：`marketplace/marketplace.json` 中的每一个正式官方插件，在主技能 `references/plugins/<plugin-id>.md` 下拥有独立文档（当前 4 个：`echarts.md`、`data-preview.md`、`export-pdf.md`、`export-ofd.md`），仅在使用或命中该插件时按需读取。
4. **先澄清、后自动推进**：可从源码查出的工程事实（框架、构建器、包管理器、已有依赖与请求封装）由 AI 只读探测；业务决策（打印链路、插件选型、国际化、模板管理落库边界）严格按「逐个提问」铁律向用户澄清，确认后自动推进可逆改码、构建与验收。
5. **平滑兼容存量技能名**：保留 `worm-print-platform-integration`、`worm-print-platform-mcp`、`worm-print-platform-i18n`、`worm-print-platform-security` 四个旧名称作为**零正文复制的薄兼容入口**，明确路由至 `worm-print` 对应专题。

## 2. 必须遵守的仓库铁律（映射为技能硬门禁）

本方案及后续落地实现的每一条规则，均直接对齐 `AGENTS.md` 铁律，不得违背：

| 仓库铁律 | 在本方案中的落地约束 |
| --- | --- |
| **简体中文与逐个提问** | 技能指令与交互全程简体中文；向用户澄清需求时**一次只问一个问题**，优先使用 Agent 的结构化提问工具，不批量罗列纯文本问卷 |
| **单一真源与禁改派生产物** | 技能分发真源位于 `skills/`；`.agents/skills/` 为 `npm run skills:sync` 生成镜像，**严禁直接手改镜像**；文档/提示词引用真实包名与真源路径 |
| **单位铁律（禁 `px`）** | 接入生成的模板数据与打印样式一律使用 `mm`（几何/布局）与 `pt`（字号/边框），禁止在模板模型与打印纸面输出中写入 `px` |
| **分层与单向边界** | 严守 `core → plugin-kit → canvas → 宿主` 单向依赖；Vue 3 优先 `/vue3` 门面，其他宿主走 `<print-designer>` 原生 Custom Element；跨包引用一律走 `exports` 子路径 |
| **插件同权与源优先级** | 新增或接入插件一律走注册表（`import` 即注册）或市场 CLI，严禁在宿主/核心硬编码插件分支；安装/更新插件严格遵循 **npm → Gitee → GitHub** 优先级 |
| **安全与同构** | 严禁生成 `eval` / `new Function` / 未净化危险 HTML；打印渲染必须复用 `core` 同构管线，禁止单端私有补丁破坏三端一致 |

## 3. 非目标与反目标

- 不新增会克隆或自动执行任意第三方宿主代码的外部扫描 CLI。
- 不把所有框架、链路、MCP 与插件细节塞进 `skills/worm-print/SKILL.md` 主文，禁止“一次加载全部 references”。
- 不在未获用户确认前擅自替宿主新增服务端、数据库表、认证密钥、桌面客户端部署或可选插件依赖。
- 不改变 `@worm-print-platform/core`、`canvas`、`plugin-kit`、MCP 协议或任何插件包的运行时行为。
- 不以静态类型检查或源码阅读冒充真实预览/打印链路验收。

## 4. 三层渐进式披露架构（L0 → L1 → L2）

```text
skills/
  worm-print/                           # 【唯一主技能 · 分发真源】
    SKILL.md                            # L0：常驻路由与编排主文（硬上限 ≤ 250 行）
    agents/openai.yaml                  # Agent Skills 元数据
    references/
      topics/                           # L1：场景专题（按识别/勾选结果按需单篇加载）
        host-vue3.md                    #   Vue 3 宿主接入（/vue3 门面）
        host-vue2.md                    #   Vue 2.7 宿主接入（Custom Element）
        host-react.md                   #   React 18+ 宿主接入
        host-vanilla.md                 #   jQuery / 原生 JS 宿主接入
        print-browser.md                #   链路 A：浏览器同构打印
        print-server-pdf.md             #   链路 B：服务端 PDF（services/render）
        print-silent.md                 #   链路 C：桌面客户端静默打印
        template-crud.md                #   打印模板管理（CRUD 与落库契约）
        mcp.md                          #   MCP 实时读写画布与模板契约
        i18n.md                         #   多语言包生成、校验与三端接入
        security.md                     #   只读安全体检与报告模板
        plugin-update-flow.md           #   插件更新判断与 npm→Gitee→GitHub 安装流
        plugin-authoring-guide.md       #   如何基于源码为新插件生成/更新独立文档
        troubleshooting.md              #   常见故障排查
      plugins/                          # L2：插件独立文档（每插件 1 文件，1:1 对应 marketplace.json）
        echarts.md                      #   百度图表元素（element，npm 兼容镜像 + 市场 CLI）
        data-preview.md                 #   数据源预览（functional，市场 CLI）
        export-pdf.md                   #   纯前端矢量 PDF 导出（export，市场 CLI）
        export-ofd.md                   #   GB/T 33190 OFD 导出（export，市场 CLI）
  worm-print-platform-integration/      # 薄兼容入口（仅 15~25 行，指向 worm-print）
  worm-print-platform-mcp/              # 薄兼容入口（指向 worm-print#mcp）
  worm-print-platform-i18n/             # 薄兼容入口（指向 worm-print#i18n）
  worm-print-platform-security/         # 薄兼容入口（指向 worm-print#security）
```

### 4.1 层级加载规则（强制）

| 层级 | 加载时机 | 上下文预算 | 禁止事项 |
| --- | --- | --- | --- |
| **L0（`SKILL.md`）** | 命中任何 worm-print 任务时自动加载 | ≤ 250 行 | 禁止写具体框架示例代码、完整模板 JSON Schema 或单个插件 API 详情 |
| **L1（`references/topics/*.md`）** | 仅在阶段 1 探测命中对应框架，或阶段 2 用户明确勾选对应能力（链路/模板管理/MCP/i18n/安全）后按需读取 | 单次接入仅读 2~4 篇命中专题 | 禁止读取未命中的框架篇或未勾选的链路篇 |
| **L2（`references/plugins/<id>.md`）** | 仅在用户勾选该插件、宿主 `package.json`/`.worm-print/plugins.json` 检出该插件，或 MCP `print_element_kinds` 返回对应 `kind` 时读取 | 按命中插件 1:1 加载 | 禁止未启用插件时预读其文档；禁止在无文档时臆测字段 |

## 5. 自动接入编排状态机（澄清优先 → 自动实施 → 真实验收）

主技能 `skills/worm-print/SKILL.md` 固化以下五阶段状态机：

### 阶段 1 · 只读探测宿主项目（零改码、不问已知事实）

AI 只读检查宿主仓库的 `package.json`（及锁文件）、构建配置（Vite / Webpack / Rsbuild 等）、源码目录与现有代码风格、请求封装、UI 组件库、已装 `@worm-print-platform/*` 版本与 `.worm-print/plugins.json`。

输出简明「只读探测结果」（框架与版本、构建器、包管理器、已有打印/请求/UI 设施、已装插件、未知项），并用 **1 个问题**请用户确认或纠正；探测不到的标「未知」，严禁猜测。

### 阶段 2 · 逐个澄清业务需求（严格一次一题，未确认不动手）

按 `AGENTS.md`「逐个提问」铁律，优先调用结构化提问工具，逐个确认（已从用户原始指令明确回答的项直接跳过，不重复问）：

1. **打印链路（可多选）**：A 浏览器打印（零基础设施默认推荐）/ B 服务端 PDF / C 桌面静默打印。
2. **可选插件（可多选，对应 L2 独立插件文档）**：
   - `echarts`（百度图表元素打印）
   - `data-preview`（数据源预览弹窗）
   - `export-pdf`（纯前端矢量 PDF 导出）
   - `export-ofd`（GB/T 33190 OFD 导出）
   - 暂不需要任何插件
3. **国际化配置**：是否需要多语言切换（命中则加载 `topics/i18n.md`）。
4. **模板管理与落库方式**：是否需要创建/改造打印模板管理 CRUD 页面，以及模板 JSON 与业务元信息的存储方式（命中则加载 `topics/template-crud.md`）。
5. **可选增值场景（仅当用户提及或仓库存在相关信号时追问）**：MCP 实时读写画布 / 只读安全体检。

### 阶段 3 · 按需安装技能并渐进加载文档（门控）

1. 在宿主项目根目录安装**唯一主技能**：
   ```bash
   npx @worm-print-platform/skills worm-print --force
   ```
   （默认 GitHub → Gitee 回退；若 `worm-print` 尚未发布到当前 npm/远端，按仓库 `skills/` 源码路径回退读取。）
2. 仅加载 L0 主文 + 阶段 1/2 命中的 L1 专题 + 命中的 L2 插件独立文档。
3. 输出简洁「接入方案与已读规范确认」（命中文档列表 + 拟装包与版本 + 拟改文件清单 + 最小验收路径），无高风险项时直接进入阶段 4；涉及数据库迁移、新增基础设施或破坏性改动时先获确认。

### 阶段 4 · 最小化自动实施

- **依赖安装**：`core` + `canvas` + `plugin-kit` 严格同版本号同批安装并更新锁文件；插件严格遵循 **npm → Gitee → GitHub** 源优先级（`echarts` 优先兼容镜像 `@worm-print-platform/echarts` 或市场 CLI；`data-preview`、`export-pdf`、`export-ofd` 通过 `npx @worm-print-platform/marketplace install <id> --force` 安装）。
- **最小侵入代码集成**：复用宿主现有路由、请求封装、权限与 UI 组件库，不引入额外 UI 库；严禁调用文档之外的虚构组件方法/事件；模板 JSON（`elements`）与宿主业务元信息分离存储。
- **可逆操作不反复停顿**：在已获确认的接入范围内，自主完成代码编写、依赖安装、构建与类型检查；仅遇缺凭据、真实设备/服务不可达、跨越安全边界或需求歧义时暂停并一次询问一个决策。

### 阶段 5 · 真实链路验收（不打折扣）

验收必须区分「已验证」与「环境受限未验证」，严禁拿 `tsc` 通过冒充打印验收：

- 构建与类型检查通过（命令标注 `cwd`）；
- 设计器保存模板 JSON 后刷新/重开可完整回填；
- 真实业务数据驱动最小打印链路跑通（预览 → 打印/导出）；
- 每个已勾选的插件均按其 L2 独立文档中的「验收步骤」逐项验证（如 `echarts` 图表可见、`data-preview` 弹窗可开、`export-pdf`/`export-ofd` 导出文件非空且可解析）。

## 6. 插件独立文档规范（L2：`references/plugins/<plugin-id>.md`）

### 6.1 覆盖范围与 1:1 映射约束

`marketplace/marketplace.json` 中注册的**每一个正式插件**，在 `skills/worm-print/references/plugins/` 下均对应一份同名独立文档：

| 插件 ID | 类别 | 独立文档路径 | 分发与安装口径 |
| --- | --- | --- | --- |
| `echarts` | `element` | `references/plugins/echarts.md` | 兼容镜像 `@worm-print-platform/echarts`（npm）或市场 CLI `install echarts`；`import '@worm-print-platform/echarts/ui'` 即注册 |
| `data-preview` | `functional` | `references/plugins/data-preview.md` | 市场 CLI `npx @worm-print-platform/marketplace install data-preview --force`；提供 `openDataPreview()` API，由宿主挂载入口 |
| `export-pdf` | `export` | `references/plugins/export-pdf.md` | 市场 CLI `install export-pdf --force`；`import` 即注册；严格在线字体声明校验，复用宿主 HTML |
| `export-ofd` | `export` | `references/plugins/export-ofd.md` | 市场 CLI `install export-ofd --force`；`import` 即注册；GB/T 33190 矢量输出、内置 TTF `cmap` 缺字校验 |

### 6.2 插件独立文档统一模板

每份 `references/plugins/<plugin-id>.md` 必须包含以下固定章节（每条非显然结论必须标注源码/契约证据位置，未经运行验证标「静态推断」，需宿主/设备确认标「待运行确认」）：

1. **身份与元数据**：`id`、`type`（`element` / `functional` / `export`）、`minCoreVersion`、唯一真源路径。
2. **安装方式与源优先级**：明确 npm 与 `worm-print-marketplace` 命令（严守 `npm → Gitee → GitHub`）。
3. **公开入口与能力契约**：导出符号、`import` 注册方式；元素类附 `kind` / `requiredOptionKeys`（供 MCP 路由复用）；导出类附 `exportFormats` 与输入输出契约；功能类附 API 签名与宿主挂载点。
4. **必需配置、默认值与约束**：字体/资源 `baseUrl`、宿主框架注意事项、已知不支持样式或告警码。
5. **最小接入示例**：不超过 30 行的最小可运行代码片段（不耦合特定业务后端）。
6. **验收步骤**：安装后必做的 2~3 条可观测验证项。
7. **证据来源与未知项**：指向 `plugin.json`、`package.json`、`src/` 关键导出文件路径。

### 6.3 新插件演进与文档守卫

- 后续在 `marketplace/plugins/` 新增正式插件并写入 `marketplace.json` 时，必须同步新增 `skills/worm-print/references/plugins/<plugin-id>.md`，并在 `skills/worm-print/SKILL.md` 的 L2 索引表补充一行路由。
- 在 `scripts/sync-agent-skills.mjs` 或对应单测中增加轻量静态守卫：
  1. 校验 `skills/worm-print/SKILL.md` 行数 ≤ 250 行（防止主文膨胀破坏渐进披露）；
  2. 校验 `marketplace/marketplace.json` 中的每个插件 ID 均存在对应的 `skills/worm-print/references/plugins/<id>.md`；
  3. 校验旧技能兼容入口不复制专题正文且均显式指向 `worm-print`；
  4. 校验 `npm run skills:sync:check` 通过（`skills/` 与 `.agents/skills/` 镜像严格一致）。

## 7. 变更范围与实施计划

| 阶段 | 工作内容 | 交付物 |
| --- | --- | --- |
| **P0（本轮）** | 优化本设计文档与根 `README.md`「快速接入」提示词 | `docs/superpowers/history/2026-12-10-skills-auto-integration/2026-12-10-skills-auto-integration-design.md`、`README.md` |
| **P1** | 搭建 `skills/worm-print/`（L0 `SKILL.md` + L1 `references/topics/*.md` + L2 4 份 `references/plugins/*.md`），并将 4 个旧技能转为薄兼容入口 | `skills/worm-print/**`、4 个兼容入口、`skills/README.md` |
| **P2** | 适配 `packages/skills` 安装器默认推荐 `worm-print` 与旧名兼容提示；运行 `npm run skills:sync` 更新 `.agents/skills/` 镜像并同步 `AGENTS.md` 技能索引 | `packages/skills/**`、`.agents/skills/**`、`AGENTS.md` |
| **P3** | 补充文档守卫测试（L0 行数上限、插件 1:1 映射、薄兼容入口校验、`skills:sync:check`），并同步更新 `docs/guide/01-getting-started.md` | 守卫测试全绿 + 文档一致 |

## 8. 验收标准

1. **文档规范验收**：本设计文档覆盖单一主技能、三层渐进披露、每插件独立文档、逐个澄清优先于自动接入、仓库铁律映射与守卫测试；`README.md`「快速接入」提示词与本方案完全对齐。
2. **后续实施验收**：
   - `npm run skills:sync:check` 与 `npm run test:skills-sync` 全绿；
   - `npm test -w @worm-print-platform/skills` 全绿；
   - 新增守卫测试验证 `SKILL.md` ≤ 250 行、`marketplace.json` 与 `references/plugins/*.md` 1:1 对应；
   - 用一个真实开源前端仓库演练完整「只读探测 → 逐个澄清 → 按需加载 → 自动接入 → 真实验收」闭环，确认未加载无关框架与未勾选插件的文档。
