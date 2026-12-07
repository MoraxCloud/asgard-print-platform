# AI 代理项目记忆能力设计

> 设计日期 2026-12-05。来源：对同级目录 `worm-base-ai` 记忆体系的逐文件探查 + 七轮结构化裁决。
> 蓝本：`/Users/worm/worm-base-ai/.memory/` 与 `scripts/memory.py`、`AGENTS.md` 记忆协议。

## 一、背景与意图

当前 `worm-print-platform` 没有任何记忆设施：每个会话从零开始，跨会话的项目规则、架构决策、踩坑记录只能重读仓库或重复踩坑。

`worm-base-ai`（私有仓）已跑通一套轻量方案：`.memory/` 目录入 Git + `scripts/memory.py`（FTS5 检索 + 行偏移校验）+ `AGENTS.md` 读写协议。本项目要把这套机制移植过来，但有几处硬差异：

| 差异 | worm-base-ai | worm-print-platform |
| --- | --- | --- |
| 仓库可见性 | 私有仓 | GitHub/Gitee 开源，七包发 npm |
| 业务性质 | 自研业务系统（8 域、几十万行） | 跨框架打印设计器 monorepo |
| 工具链 | Python + Java + Vue | 全 Node（`type: module`、`scripts/*.mjs`） |
| CI Node | 未涉及 | `ci.yml` / `npm-dist-tag.yml` / `deploy-pages.yml` = 20，`publish-npm.yml` = 24，本机 v24.21 |
| 检索依赖 | `sqlite3`（Python 标准库） | `node:sqlite`（Node ≥ 22.5，已实测含 FTS5） |

意图：让 AI 编程代理在本仓跨会话记住「规则 / 决策 / 踩坑 / 会话轨迹 / 业务词→代码坐标」，检索结果带行号可直接定位到 `read(offset,limit)`，而不是整本读大文件或全仓 grep。

## 二、目标

1. `.memory/` 目录骨架入库，结构、格式、读写协议与蓝本一致。
2. 仓库根新增纯 Node CLI，零新依赖，覆盖 `index` / `search` / `entries` / `check` / `align` 五个子命令。
3. 中文按单字建 FTS5 token，多词 AND 语义与蓝本一致（已实测通过）。
4. `check` 能挡住四类失准：INDEX 超行数上限、`*-INDEX.md` 行偏移不在标题行、抬头行数与实测偏差超容差、code-index 引用的文件路径已失效。
5. CLI 有自动化测试并接入根 `npm test`，CI 随 `npm test` 自动覆盖。
6. `.memory/.index/memory.db` 等派生物不入库。

## 三、非目标与反目标

- **不做产品内对话记忆**：`demos/shared/template-session.ts`、`clients/client/src/main/*` 的 AI 助手通道与本次无关，不动。
- **不做 `append` 写入子命令**：条目由代理手写，CLI 只负责索引与校验，避免 CLI 被用来改写历史条目。
- **不做分层加权检索**：目录加权需自造排序规则、另写测试，初期记忆量小，收益不成立。
- **不引入 Python 运行时**：CI 未装 Python，且本仓工具链全 `.mjs`。
- **不新建 `packages/memory` 包**：避免进入 npm 发布链与构建链。
- **不复刻 `scripts/standards.py` 元数据索引体系**：本仓已有 skills 安装器与 MCP 画布链路，属重复建设。
- 反目标：CLI 沦为「又一个全仓 grep 包装」。中文不分词的纯 ripgrep 方案已被否决。

## 四、方案选型（Approaches）

| 编号 | 方案 | 取舍 | 结论 |
| --- | --- | --- | --- |
| A | 单库全文索引：`.memory/**/*.md` 切块入单一 FTS5 库，`bm25` 默认排序 | 实现简单、与蓝本行为一致、`check`/`align` 只管一种块结构；老会话可能压低新决策排名 | **选定** |
| B | 分层索引 + 目录加权（rules/decisions/pitfalls 权重 3，code-index 2，sessions 1） | 新规则不被历史会话淹没；但 FTS5 不支持按目录加权，需在 `path` 上二次排序，排序与测试口径自造 | 否决 |
| C | 不建索引，直接 ripgrep | 零维护；中文无分词只能整串匹配，丢失核心检索能力 | 否决 |

CLI 语言与落点：`scripts/memory.mjs`（纯 Node + `node:sqlite`，零依赖）。发布包全部 `files: ["dist"]`，脚本天然不进 npm 包。否决 `packages/memory` 独立包与 `scripts/memory.py` 两条路。

## 五、裁决清单

| 编号 | 决策 |
| --- | --- |
| D1 | 记忆定位 = AI 编程代理的项目知识库，非产品内对话记忆。 |
| D2 | `.memory/` **全量入库**（rules/decisions/pitfalls/sessions/user/code-index），与蓝本一致。敏感内容由使用者自律，不在机制层做脱敏。 |
| D3 | CI 三个 workflow 的 `node-version: 20` 抬到 **24**，与 `publish-npm.yml` 及本机一致。这是 `node:sqlite` 的硬前提。 |
| D4 | 目录范围 = 项目级（rules/decisions/pitfalls/sessions）+ code-index/。**不含** `user/preferences.md`、`user/style.md`（跨项目偏好留在各代理自身环境，不随本仓分发）。 |
| D5 | code-index 采用**手工词表 + CLI 校验**：词表人工维护，`check` 校验其中引用的文件路径是否真实存在。 |
| D6 | CLI = 仓库根 `scripts/memory.mjs`，纯 Node + `node:sqlite`，零新依赖。 |
| D7 | 协议文档 = `AGENTS.md` 加短段（入口与硬约束）+ `docs/memory.md` 写全文。 |
| D8 | 子命令 = `index` / `search` / `entries` / `check` / `align`，无 `append`。 |
| D9 | 首次入库**只放骨架与格式约定**，不预录现有项目知识；按会话逐步积累。 |
| D10 | 检索层 = 方案 A 单库全文索引。 |
| D11 | 写 `scripts/memory.test.mjs`（`node --test` 风格）并接入根 `npm test`。 |

## 六、目录结构

```
.memory/
├── INDEX.md                                   ≤120 行；最近 7 天会话摘要 + 下沉指针
├── projects/worm-print-platform/
│   ├── rules.md                               项目规则，只追加
│   ├── decisions.md                           架构决策，只追加
│   ├── pitfalls.md                            踩坑记录，只追加
│   ├── decisions-INDEX.md                     行偏移表，由 CLI 生成，禁手写
│   ├── pitfalls-INDEX.md                      行偏移表，由 CLI 生成，禁手写
│   └── sessions/                              下沉归档，<日期>-<主题>.md
│       └── .gitkeep                           首次空目录占位
├── code-index/
│   ├── INDEX.md                               关键词路由表 + 多义词消歧表
│   └── .gitkeep                               域文件按后续积累创建
└── .index/                                    派生物，.gitignore 排除
    └── memory.db
```

## 七、条目格式

正文条目统一：

```
### YYYY-MM-DD HH:MM (dsh) 简短标题
- 内容行，可多条
- 证据链：`path:line` / 命令 / 提交号，必须有；推断须标注「推断」
```

会话摘要写在 `INDEX.md` 的「最近 7 天」段顶部，同格式。

`*-INDEX.md` 行格式（与蓝本一致，`align` 依赖该行首日期定位）：

```
- YYYY-MM-DD HH:MM (dsh)：标题（L<起>-<止>）——一句钩子
```

生成契约：代理追加正文条目后跑 `entries <正文>`，把输出按上式誊入对应 `*-INDEX.md`（日期分组段内，新条目在上）；`L` 区间禁止凭记忆手写。正文后续追加导致偏移漂移时跑 `align --write` 重定位。`*-INDEX.md` 抬头写 `> 正文约 N 行（日期 实测）`，N 由代理在更新时顺手改。

## 八、CLI 契约

### 8.1 子命令与参数

| 子命令 | 签名 | 行为 |
| --- | --- | --- |
| `index` | `memory.mjs index` | 全量重建 FTS5 库到 `.memory/.index/memory.db`；扫描 `.memory/**/*.md`，排除 `.index/` 与 `*-INDEX.md`（偏移表是正文复述，纳入会重复命中且随 align 漂移） |
| `search` | `memory.mjs search <query> [-n <k>] [--path <glob>] [--width <n>] [--rebuild]` | 按 rank 返回 `path:L起-止` + 标题 + 片段；库不存在或 `--rebuild` 时先建库 |
| `entries` | `memory.mjs entries <file> [--grep <词>]` | 列出该文件标题块的行区间，供生成 `*-INDEX.md` |
| `check` | `memory.mjs check` | 四项校验，任一失败 exit 1 并指明修复命令 |
| `align` | `memory.mjs align [--write]` | 按条目日期/时间回正文重定位 `*-INDEX.md` 偏移，默认 dry-run |

全局参数 `--root <dir>`：仓库根目录，缺省为脚本所在仓库根（`import.meta.url` 上溯两级）。用于测试指向临时目录，以及在子目录里运行。所有子命令统一接受该参数，`.memory/` 与 `.index/memory.db` 路径均由 `--root` 推导。

退出码：`search` 未命中返回 0 且输出空（不视为错误）；`check` 校验失败返回 1；其余异常返回 2。

### 8.2 切块与分词

- 块边界：`^(#{1,4})\s+`，取本节文字 + 起止行号。
- CJK 范围：`[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]`。
- 分词：CJK 逐字成 token（以空格连接），非 CJK 按空白/标点切分后保留整词。
- 查询：按空白分词后逐词 token 化，各词作为短语以 `AND` 连接。
- `mask_code()`：屏蔽行内 `` `代码` `` 内容，避免 `L60` 之类代码被误判为行号锚点。

已实测（Node v24.21，sqlite 3.53.4）：`跨模块派车`、`分页 表脚`、`Nginx 502` 均正确命中。

### 8.3 check 四项校验

1. `INDEX.md` 行数 ≤ 120，超出提示下沉最旧一天。
2. `*-INDEX.md` 中每个 `L<起>-<止>` 的起始行必须落在正文的标题行（`^#{1,4}\s+`），偏移失准提示 `align --write`。
3. `*-INDEX.md` 抬头声明的正文行数与实测之差的绝对值 ≤ 20（沿用蓝本容差，避免正文只追加时抬头滞后就必红）。
4. code-index 各域文件引用的文件路径真实存在。识别规则：只认以仓库根为基准的相对路径形态，即以 `packages/`、`clients/`、`services/`、`marketplace/`、`scripts/`、`docs/`、`demos/`、`skills/`、`.github/` 开头且含 `/` 的片段；目录（以 `/` 结尾）、npm 包名（`@scope/name`）、URL（`http(s)://`）、绝对路径（`/` 开头）一律豁免。首版 code-index 只有表头，此规则随条目积累再收紧。

## 九、写入协议（AGENTS.md 短段 + docs/memory.md 全文）

`AGENTS.md` 新增「七、项目记忆」短段，只写硬约束与入口：

1. `.memory/` 是本项目的代理记忆库，正文入 Git，`.memory/.index/` 不入库。
2. 会话开始：读 `.memory/INDEX.md` + `rules.md`；需要检索时一律走 CLI。
3. 关键节点：立即追加记忆并跑 `npm run memory:index`。
4. 会话结束：补 `INDEX.md` 摘要与下沉，跑 `npm run memory:check`。
5. `decisions.md` / `pitfalls.md` 正文只追加；超尺寸后禁整读整写，经 `*-INDEX.md` 行偏移取段。
6. `*-INDEX.md` 的 `L` 区间一律由 CLI 生成或校正，禁手写。
7. 全文协议见 `docs/memory.md`。

`docs/memory.md` 承载完整协议：目录结构、条目格式、INDEX ≤120 行与 7 天窗口、下沉「整段逐字 + 条目计数守恒 + 不摘要压缩」、`check` 四项校验含义与修复路径、code-index 维护与降级检索、常用命令清单。

## 十、npm 脚本与 CI

新增根脚本：

```json
"memory:index": "node scripts/memory.mjs index",
"memory:check": "node scripts/memory.mjs check",
"memory:align": "node scripts/memory.mjs align --write",
"test:memory": "node --test scripts/memory.test.mjs"
```

根 `test` 末尾追加 `&& npm run test:memory`。

CI：`ci.yml`、`npm-dist-tag.yml`、`deploy-pages.yml` 的 `node-version: 20` → `24`。CI 不改步骤，靠 `npm test` 覆盖。

Node 版本口径同步（`node:sqlite` 需 Node ≥ 22.5，本仓统一按 24 口径）：

- `CONTRIBUTING.md` 的「需要 Node.js 20+ 与 npm 9+」改为「Node.js 24+ 与 npm 10+」。
- 根 `package.json` 新增 `"engines": { "node": ">=24" }`。
- `npm run test:memory` 在 Node < 22.5 时硬失败（用户已否决运行时降级方案），由 `engines` 提前拦截。

`.gitignore` 追加：

```
# 记忆检索派生索引，可随时由 npm run memory:index 重建
.memory/.index/
```

## 十一、测试策略

`scripts/memory.test.mjs` 用 `node:test` + `node:assert/strict`，与 `scripts/security-canary.test.mjs` 风格一致。用例：

- 分词：CJK 逐字、中英混合、标点剥离、`mask_code()` 屏蔽行内代码。
- 切块：多级标题边界、无标题文件、行号正确。
- 检索：单串 CJK 命中、多词 AND、英文命中、未命中返回空、`--path` 过滤、`-n` 截断。
- `entries`：行区间与标题行对齐。
- `check`：超 120 行报错、偏移失准报错、抬头行数不符报错、code-index 路径失效报错。
- `align`：dry-run 不写盘，`--write` 后偏移与正文一致。
- 端到端：临时目录造 `.memory` 骨架 → `index` → `search` → `check` 全绿。

## 十二、交付物清单

| 文件 | 动作 |
| --- | --- |
| `scripts/memory.mjs` | 新增 |
| `scripts/memory.test.mjs` | 新增 |
| `.memory/INDEX.md` | 新增（骨架 + 结构约束） |
| `.memory/projects/worm-print-platform/rules.md` | 新增（抬头 + 格式约定） |
| `.memory/projects/worm-print-platform/decisions.md` | 新增（抬头 + 首条：记忆能力落地决策） |
| `.memory/projects/worm-print-platform/pitfalls.md` | 新增（抬头 + 格式约定） |
| `.memory/projects/worm-print-platform/decisions-INDEX.md` | 新增（由 CLI 生成） |
| `.memory/projects/worm-print-platform/pitfalls-INDEX.md` | 新增（由 CLI 生成） |
| `.memory/projects/worm-print-platform/sessions/.gitkeep` | 新增 |
| `.memory/code-index/INDEX.md` | 新增（路由表头） |
| `.memory/code-index/.gitkeep` | 新增 |
| `AGENTS.md` | 新增「七、项目记忆」短段 |
| `docs/memory.md` | 新增（全文协议） |
| `docs/README.md` | 「其他文档」表追加 `docs/memory.md` 一行 |
| `package.json` | 新增 4 个脚本，`test` 追加 `test:memory`，新增 `engines.node >=24` |
| `CONTRIBUTING.md` | Node.js 20+ → 24+（npm 9+ → 10+） |
| `.gitignore` | 追加 `.memory/.index/` |
| `.github/workflows/ci.yml` | `node-version: 20` → `24`（2 处） |
| `.github/workflows/npm-dist-tag.yml` | `node-version: 20` → `24` |
| `.github/workflows/deploy-pages.yml` | `node-version: 20` → `24` |

## 十三、验收

1. `npm run test:memory` 全绿。
2. `npm run memory:index` 重建库成功，`node scripts/memory.mjs search "记忆"` 返回带行号片段。
3. `npm run memory:check` 退出码 0。
4. `npm run build && npm test` 全绿。
5. `git status` 确认 `.memory/.index/` 未被跟踪。
