# 项目记忆协议

> `.memory/` 是本仓 AI 编程代理的项目知识库：跨会话记住规则、决策、踩坑、会话轨迹与「业务词 → 代码坐标」。事实源是 `.memory/**/*.md`，SQLite FTS5 索引（`.memory/.index/memory.db`）只是派生数据，可随时重建。
> 设计来源：`docs/superpowers/history/2026-12-05-memory-system/2026-12-05-memory-system-design.md`。

## 目录结构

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
├── code-index/
│   ├── INDEX.md                               关键词路由表 + 多义词消歧表
│   └── <域>.md                                按需积累
└── .index/memory.db                           派生物，.gitignore 排除
```

## 条目格式

正文条目统一：

```
### YYYY-MM-DD HH:MM (工具) 简短标题
- 内容行，可多条
- 证据链：`path:line` / 命令 / 提交号，必须有；推断须标注「推断」
```

会话摘要写在 `INDEX.md`「最近 7 天」段顶部，同格式。`*-INDEX.md` 行格式（`align` 依赖行首日期定位）：

```
- YYYY-MM-DD HH:MM (工具)：标题（L<起>-<止>）——一句钩子
```

生成契约：追加正文条目后跑 `node scripts/memory.mjs entries <正文>`，把输出按上式誊入对应 `*-INDEX.md`（日期分组段内，新条目在上）；`L` 区间禁止凭记忆手写。正文后续追加导致偏移漂移时跑 `npm run memory:align` 重定位。`*-INDEX.md` 抬头写 `> 正文约 N 行（日期 实测）`，N 在更新时顺手改。

## 读写协议

### 会话开始（读取）

1. 读 `.memory/INDEX.md` 了解记忆状态（≤120 行，可整本读）。
2. 读 `projects/worm-print-platform/rules.md` 获取项目规则。
3. 需要更早会话摘要时，按 INDEX 指针读 `sessions/<日期>-<主题>.md`。
4. `decisions.md` / `pitfalls.md` 变大后整本不可读：先用 `node scripts/memory.mjs search "<关键词>"` 拿片段与**当前真实行号**，再 `Read(offset, limit)` 取段；禁止整读整写。

### 关键节点即写（不必等会话结束）

一旦达成决策、定位根因或发现项目规则，立即写回并重建索引：

1. 新项目规则 → `rules.md`
2. 重要决策 → `decisions.md`
3. 踩坑记录 → `pitfalls.md`
4. 更新 `.memory/INDEX.md`：新会话摘要写在「最近 7 天」顶部；某条超出 7 天窗口或文件逼近 120 行时，把最旧一天**整段逐字**搬进 `sessions/<日期>-<主题>.md`（抬头写源行区间与条目数），INDEX 只留「一行指针 + 一句钩子」；搬完用条目计数做守恒断言，不删内容、不摘要压缩、不改写历史结论。
5. 正文文件只追加不删除；发现记录与现状不符时保留原文，另起一条「⚠️ 复核注」附证伪命令与结论。
6. **证据链**：每条至少带一处可核验坐标（`path:line`、命令、表名、提交号或会话分片）；没有证据的结论不写入，推断显式标注「推断」。
7. 正文写完后跑 `npm run memory:index`，再跑 `npm run memory:check` 确认无失准。
8. 长时间无进展的探索也留一行「试过 X，失败原因 Y」，避免后续会话重复踩坑。

## CLI 契约

| 子命令 | 签名 | 行为 |
| --- | --- | --- |
| `index` | `memory.mjs index` | 全量重建 FTS5 库；扫描 `.memory/**/*.md`，排除 `.index/` 与 `*-INDEX.md` |
| `search` | `memory.mjs search <query> [-n <k>] [--path <前缀>] [--width <n>] [--rebuild]` | 按 rank 返回 `path:L起-止` + 标题 + 片段；库不存在或 `--rebuild` 时先建库 |
| `entries` | `memory.mjs entries <file> [--grep <词>]` | 列出标题块行区间，供生成 `*-INDEX.md` |
| `check` | `memory.mjs check` | 四项校验，任一失败 exit 1 并指明修复命令 |
| `align` | `memory.mjs align [--write]` | 按条目日期/时间回正文重定位偏移，默认 dry-run |

全局参数 `--root <dir>`：仓库根，缺省为脚本所在仓库根，测试与子目录运行用。退出码：`search` 未命中返回 0 且输出空；`check` 校验失败返回 1；其余异常返回 2。

切片与分词：块边界 `^(#{1,4})\s+`；CJK 逐字成 token，非 CJK 整词保留；查询多词 AND；行内 `` `代码` `` 先屏蔽再识别 `L<行号>`。

## check 四项校验与修复

| # | 校验 | 失败时修复 |
| --- | --- | --- |
| 1 | `INDEX.md` 行数 ≤ 120 | 把最旧一天整段下沉到 `sessions/`，INDEX 留指针 |
| 2 | `*-INDEX.md` 中 `L<起>` 必须落在正文标题行 | `npm run memory:align`（先 dry-run 看报告） |
| 3 | `*-INDEX.md` 抬头行数与正文实测差 ≤ 20 | 更新抬头 `正文约 N 行` |
| 4 | `code-index` 引用的仓库相对路径真实存在 | 修正路径或删除失效词条 |

## code-index 维护与降级检索

- 词表人工维护：业务词 → 入口文件/目录。路径相对仓库根书写；目录以 `/` 结尾；豁免 npm 包名、URL、绝对路径。
- `check` 只校验第 4 项；路径失效时必须修正，不要留死链。
- 降级检索：`node:sqlite` 不可用时（Node < 22.5）改用 `rg` 在 `.memory/` 内搜关键词，再按行号取段；正常环境一律走 CLI。

## 常用命令

```bash
npm run memory:index                 # 重建索引
node scripts/memory.mjs search "分页 表脚"   # 检索
node scripts/memory.mjs search "Nginx 502" --path .memory/projects/worm-print-platform/pitfalls.md
node scripts/memory.mjs entries .memory/projects/worm-print-platform/decisions.md --grep 容器
npm run memory:check                 # 校验
npm run memory:align                 # 偏移重定位（--write 落盘）
npm run test:memory                  # CLI 单元测试
```
