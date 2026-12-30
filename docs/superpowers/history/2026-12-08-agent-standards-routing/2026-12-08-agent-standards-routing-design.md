# AGENTS.md 结构重构与规范技能路由设计（2026-12-08）

## 意图

`AGENTS.md` 现在 76 行，第五节「项目结构」把包职责、边界约定、开发命令与 npm 发布清单混写，
与 `worm-print-architecture-standards` 的 ARC-08/09/25 重复，且随包增加持续膨胀。
五份代码规范技能（architecture / typescript / vue3 / web-component / units）实际存在，但：

- 四份标着 `status: draft-for-review`，正文写「评审通过前不落地 ESLint/Prettier，也不改动存量代码」——
  代理读到后合理地不把它当约束；
- 除 units 外没有任何入口告诉代理「什么时候读哪份」。

用户要求：优化项目结构模块；增加代码规范技能清单并**必须遵守**；**渐进式加载技能**（清单常驻，
正文按需加载）。

## 目标 / 非目标

- 目标：AGENTS.md 变成「薄索引 + 强制清单 + 路由表」；五份规范技能转正为 mandatory；
  规范技能单一真源迁入 `skills/` 并纳入镜像同步；第五节瘦身，发布清单下沉到
  `.agents/skills/index.md`。
- 非目标：不落地 ESLint/Prettier（转正只改声明，不改工具链）；不做机器校验代理是否真的读了技能；
  不改渲染管线、单位系统与任何产品代码；不做全仓格式化；不改 `@worm-print-platform/skills`
  安装器的检索路径。

## 约束

- 已确立约定：`skills/` 是技能唯一源码真源，`.agents/skills/<name>/` 是镜像，`npm run skills:sync`
  与 pre-commit 钩子维护（见 `docs/superpowers/history/2026-12-08-agent-skills-sync/2026-12-08-agent-skills-sync-design.md`）。
- `.agents/skills/` 除同步白名单外的目录（superpowers 插件、前端设计、需求讨论、发版等）归上游
  所有，同步脚本不得读写。
- `packages/skills` 安装器按 `skills/<name>/` 稀疏检出安装；规范技能读的仍是仓库根文件，
  迁入 `skills/` 后相对引用路径不成立，必须改为仓库路径口径。
- UTF-8 无 BOM、中文书写、单次写入不超过 500 行。

## 方案对比

1. **全部内联进 AGENTS.md**：压缩后仍可见，但每轮都读 1500+ 行规范，违背渐进式加载，且与技能双份维护会漂移。
2. **只加路由表、技能不动**：最省，但四份仍标草案，与「必须遵守」直接矛盾，代理会合法地不执行。
3. **路由表 + 结构重构（采纳）**：AGENTS.md 声明强制清单与路由表；技能转正并统一真源；
   第五节瘦身为地图。唯一能兑现「必须遵守」同时保持渐进式的方案。

## 设计

### 1. AGENTS.md 新结构

| 节 | 内容 |
| --- | --- |
| 头部引用块 + 导语 | 不变 |
| 一、语言与回复 | 不变 |
| 二、文件写入规范 | 不变 |
| 三、编码原则 | 「编码前准备」改写为：先查下方「四、代码规范清单」路由表，加载命中技能，按技能要求开场声明遵循的规范编号；移除可变的技能路径，单位铁律改为指向技能名 |
| 四、代码规范清单与路由（新增） | 五份技能锁定为 mandatory；「强制」表 + 路径路由表 + 「任务类型兜底」表 + 优先级/冲突规则 |
| 五、项目结构 | 「一包一行」地图 + 三行约定 + 开发命令；发布清单移入 `.agents/skills/index.md` |
| 六、协作约定 | 不变 |
| 验收清单 | 分页强制回归保留 |

路由表的匹配方式（路径为主、任务类型兜底）：

| 路径 / 条件（宽 → 具体） | 加载技能 |
| --- | --- |
| 任何 `packages/**`、`services/**`、`clients/**`、`marketplace/**` 下的 `.ts` 改动，及评审 | `worm-print-typescript-standards` |
| `packages/canvas/**`（`src/vue3/**` 除外） | ＋`worm-print-web-component-standards` |
| `packages/canvas/src/vue3/**`、`demos/apps/vue3/**`、文档中的 Vue 3 示例 | ＋`worm-print-vue3-standards` |
| 涉及 mm/pt/px/μm/英寸/DPI、纸张、条码模块、PDF/OFD/XLSX 输出 | ＋`worm-print-units-standards` |
| 新增包 / 子路径 / 跨包依赖 / `exports` / 插件契约 | ＋`worm-print-architecture-standards` |
| 无单一路径：评审、设计方案、影响面评估 | 兜底按任务类型：代码评审→typescript（命中范围再加对应专项）；新增包/子路径/调依赖→architecture；改类型/跨包导出→typescript；样式/主题/i18n 单一真源→architecture；宿主接口/Vue 示例→vue3 |

优先级：更具体者优先；AGENTS.md 跨切面规则（语言、单位铁律核心、分页回归、验收清单）始终优先。
多份技能同一条冲突时，以更具体技能为准，并在提交说明写明。

单位铁律核心一行留在 AGENTS.md（禁止 px、mm/pt 口径、换算入口），细节指向路由表与技能。
分页强制回归留在验收清单（零成本、漏了代价最大）。

### 2. 技能转正

四份技能的 `metadata.status: draft-for-review` 删除；引用块 `> **状态**：草案…` 改为
`> **状态**：mandatory（自 2026-12-08 起强制）`；正文内「评审通过」相关措辞改为无条件生效
（如 typescript「7. 工具映射（评审通过后落地）」→「（尚未落地为 ESLint/Prettier）」；
「评审通过后先只对新增/修改文件执行格式检查」保留，因为那是工具落地顺序，不是是否生效）。
每份末尾新增「## 开场声明」，要求代理在开始改动前声明读到的规范编号，例如：

> 开场声明：本任务遵循 worm-print-typescript-standards TS-01/TS-10/…（列出本次实际相关编号）。

该段的规范化文本先写入 `skills/` 源，再整体镜像。

### 3. 单一真源迁移

- 五份规范技能从 `.agents/skills/` 移入 `skills/`（units 本来就两面有，迁入后只留 `skills/` 一份）。
- 相对引用改写：四份技能头部「**先读**」里的 `../../../AGENTS.md`、`../../../CONTRIBUTING.md`、
  `../../../README.md` 全部改为反引号仓库路径（``根 `AGENTS.md` `` 等）；不再出现指向仓库外的相对链接。
- 同步白名单拆分：`scripts/sync-agent-skills.mjs` 导出
  `SYNC_SKILL_NAMES`（四个宿主集成技能，保持不变）与新增
  `STANDARDS_SKILL_NAMES`（五份规范技能），默认同步集合为两者拼接；
  `.githooks/pre-commit` 的 `git add` 列表同步加上五个目录。
- `scripts/sync-agent-skills.test.mjs` 增加：规范技能在白名单内、`skills/` 下五个规范技能目录存在、
  同步后 `.agents/skills/` 精确镜像。

### 4. `.agents/skills/index.md`

新建仓库级技能索引，含：五份规范技能（强制）与四个宿主技能（按需）的用途/入口/版本；
从 AGENTS.md 第五节迁入的 **npm 发布清单**（七个正式包、`publish:*` 命令、`contract`/`mcp`/`render`/`client`
不发布、插件市场分发口径）；镜像同步说明。该文件属 `skills/` 源（`skills/README.md` 保持给 npx 用户，
不承载仓库内部发布细节），随同步镜像到 `.agents/skills/index.md`。

### 5. 受影响文档

- `AGENTS.md` 第三节单位铁律路径指向 `skills/worm-print-units-standards/SKILL.md`（仓库真源）。
- `skills/README.md`：技能表增加五份规范技能一节，说明它们是仓库内部强制规范，npx 安装可选。
- `packages/skills/README.md`：补一句规范技能可安装。
- `CHANGELOG.md`：在 `## 未发布` 下记一条。

## 留给实现者

任务拆分与具体文案在计划文档中给出；本设计只锁定结构、路由语义、迁移范围与转正口径。
