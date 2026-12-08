# P4 自进化：复盘建议 + 人工审批

> 本文件是 `SKILL.md`「自进化（P4 复盘）」的完整契约。所有技能修改必须经此流程，禁止席位或主 Agent 绕过。统计用 `scripts/ma-report.py --evolution`。

## 不变量（不可通过进化改动）

以下四条是演进边界，任何 pending 条目若建议修改它们，一律 `rejected`：

1. 席位只读：禁止写文件、跑写命令、嵌套派发。
2. 主 Agent 是唯一写文档者；席位只输出结论与证据。
3. design 获批前不写 plan；plan 获批前不实施。
4. 技能修改必须人工审批 + 绑定最终 diff/commit + bump 版本。

一条建议若同时命中「改善指标」与「削弱不变量」，以不变量为准。

## 触发阈值

满足任一条件才允许生成 pending 条目；单场讨论结束只回填 ledger，不改技能：

- 累计完成 ≥3 场需求讨论（以 feature 目录下存在 `ledger.md` 且至少一行 `verdict=ok` 计）。
- 累计出现 ≥3 次异常事件（`verdict` 为 `timeout` / `auth-fail` / `malformed` / `degraded`）。

统计口径：扫描 `docs/superpowers/*/ledger.md`，同一 feature 同一 phase 只计一次。

## 证据坐标（强制）

每条 pending 必须至少引用一个可核验坐标，格式二选一：

- `docs/superpowers/<feature>/ledger.md:<行号>` —— 指向具体派发行。
- `docs/superpowers/<feature>/seats/<file>.md:<行号>` —— 指向具体回执段。

无坐标、坐标失效（文件被删除或移动）、坐标与描述不符，三者任一即 `rejected`。

## 三个可算指标

只认这三个；指标未恶化不得提出流程变更（可提事实修正）。

| 指标 | 口径 | 目标 | 恶化信号 |
|------|------|------|----------|
| 席位回执一次合格率 | 首轮即四段合规的回执 / 总派发次数 | ≥80% | 连续 3 场低于 80% |
| `采纳` 列回填完整率 | 已回填采纳的 `ok` 行 / 全部 `ok` 行 | 100% | 任一场低于 100% |
| design 批准后重大缺口次数 | P3 或实施阶段发现「设计本身缺失」的次数 | 0 | 单场 ≥1 |

计算方式：主 Agent 扫描 ledger 与回执计数，在 pending 条目里写分子/分母与坐标，不写主观评价。

## pending 条目字段

文件位置：`docs/superpowers/evolution/pending.md`。每条为一个二级标题，字段固定：

```markdown
### <条目 id：EV-YYYYMMDD-NN>

- 类型: gate | flow | template | transport | registry | 术语 | 索引 | 事实修正
- 触发指标: <指标名 + 分子/分母 或 次数>
- 证据坐标: <ledger.md:行号 或 seats/*.md:行号，可多条>
- 问题: <一句话，不含主观评价>
- 建议: <具体改哪个文件的哪一段，怎么改>
- 不变量检查: <说明未触碰四条不变量，或说明为何不构成削弱>
- 状态: pending | approved | rejected | applied
- 审批人: <用户标识 + 审批日期；pending 写「待」>
- 最终 diff/commit: <approved/applied 必填，空则视为无效审批>
- 目标版本: <x.y.z；门禁/契约 minor，措辞/锚点 patch>
```

## 审批与落地

1. 主 Agent 逐条呈现 pending（不批量），每条附证据摘要与指标数据。
2. 用户逐条裁决 `approved` / `rejected`；`approved` 必须同时记录审批人、日期、最终 diff 或 commit。
3. 只有 `approved` 条目可落地；落地时主 Agent 修改技能文件，并把状态改为 `applied`。
4. 落地后 bump `SKILL.md` frontmatter 的 `metadata.version` 与 `metadata.updated`。
5. `rejected` 条目保留在文件中，不删除，用于证明「进化不是无脑采纳」。

## 事实修正的快速通道（无需 pending）

仅以下两类可直接改，改后立即在 ledger 或注册表 changelog 留痕，**不需要**走 pending 审批：

- 后端实测不可用（认证失败、二进制缺失、worker 启动失败）→ 注册表标记不可用并下调 priority，`transport.md` 同步。
- 版本号、路径、行号锚点漂移 → 按实机结果修正，备注写核验命令。

边界：**安全降级即时生效，能力扩张必须审批**。新增后端入池、放宽只读约束、修改四条不变量，均不属于快速通道。

## 回滚

落地后若指标恶化或出现新失败模式：

- 用 `最终 diff/commit` 定位并 revert 该次技能改动，版本 bump 为 patch 并备注「回滚」。
- 原 pending 条目状态改为 `rejected`，备注写回滚原因与坐标。
- 不回滚已产出的需求文档（design/plan），它们与技能版本无关。

## 反模式

- 单场讨论的直接感想（「这次感觉 X 更好」）写成 pending，无坐标无指标。
- 把席位的一致意见当作指标恶化证据。
- 一次改多个字段，无法用 diff 回滚。
- 为「让技能更聪明」而削弱只读、审批或版本约束。
- 把快速通道当作绕过审批的入口（如借「锚点漂移」改门禁条款）。
