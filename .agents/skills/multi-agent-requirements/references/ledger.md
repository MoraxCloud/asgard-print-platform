# ledger 模板

放在 `docs/superpowers/<日期>-<feature>/ledger.md`，一场需求讨论一份。本文件是 `采纳` 的唯一事实源；席位回执不写采纳，避免双份记账漂移。

| phase | seat | role | agent | dispatch | verdict | 采纳 | 证据 | 备注 |
|-------|------|------|-------|----------|---------|------|------|------|

## 填写规则

- `phase`：P1 / P2 / P3；计划自审与 P4 不写行。
- `seat`：`values` / `architecture` / `adversarial`；中文名只用于正文与 brief，不写进文件名。
- `role`：注册表角色 id；降级自检写 `inline`。
- `agent`：`orca:opencode/<model>`、`orca:codex/config`、`orca:claude/default`、`cli:<agent>/<model>` 或 `inline`。
- `dispatch`：Orca 回执里的 `dispatchId`；CLI 派发写 `cli`；降级写 `inline`。
- `verdict`：`ok` / `timeout` / `auth-fail` / `malformed` / `degraded`。
- `采纳`：`adopted` / `partial` / `rejected` + 一句理由，由主 Agent 回填。
- `证据`：回执文件路径（`seats/P2-adversarial.md`）或关键命令。
- `备注`：换家原因、重派次数、独立性说明、技能缺失。
- 同一席位重派保留旧行并追加新行，不覆盖。
- 全部后端不可用时，至少写一行 `agent=inline`、`verdict=degraded`，备注写「独立性不足」。
- dispatch 状态（`failed` / `stopped` / `dispatched`）不作为完成证据，只认回执内容与 git 证据。
- P4 复盘统计以本表的 `verdict` 与 `采纳` 为数据源；`adopted` / `partial` / `rejected` 未回填计入「采纳列回填完整率」的分母。
