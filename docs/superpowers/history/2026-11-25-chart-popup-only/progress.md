# SDD ledger — plan: docs/superpowers/history/2026-11-25-chart-popup-only/2026-11-25-chart-popup-only-plan.md

Pre-flight: Task 1 produces required `ctx.openExpression`; Task 2 consumes it — aligned（契约必填后 Task 2 的守卫与无条件调用成立）。
Task 1: Ruling: 不创建 git worktree — 延续上一计划，AGENTS.md 约定默认在 master 直接开发，用户未要求隔离 — 代价：改动落在当前工作区。
Task 1: Ruling: 提交步骤暂缓 — 工作区已有大量未提交的既有改动，提交会混入非本次内容；用户未要求提交 — 代价：改动留在工作区由用户决定何时提交。
Task 1: Ruling: 计划 Step 1 的 RED 命令不工作 — 类型声明来自 packages/plugin-kit/dist/index.d.ts（旧），改 src 不立即生效，且 tsc 另有 4 处存量错误（i18n.test.ts:103、label.test.ts:62、ui.test.ts:65/249）— 决定先构建 plugin-kit 让声明生效，验证标准改为「openExpression 相关错误消失」而非「0 错误」 — 代价：额外构建 plugin-kit，存量类型错误不在本次范围不处理。
Task 1: Ruling: 9 个 ui.test.ts 测试在本任务后失败 — 契约必填使 `if (ctx.openExpression)` 恒真，旧下拉框测试分支不再可达，而这些测试本就在 Task 2 的删除清单里 — 决定把 Task 1 完成标准定为「openExpression 类型错误清零」，把这 9 个失败作为 Task 2 的 RED 起点 — 代价：中间状态测试不绿，Task 2 完成后恢复全绿。
Task 2: Ruling: Step 4 的「类型检查 0 错误」不可达 — 改动前就有 4 处存量类型错误（i18n.test.ts:103×2、label.test.ts:62、ui.test.ts:255），与本次无关 — 决定验证标准改为「ui.ts 无类型错误 + 全量测试通过」 — 代价：4 处存量错误留在工作区，建议单独处理。
Final review: self-review (no subagent tool) — 无 Critical/Important；无产品代码 Minor。
Final: Ruling: 保留本计划 workspace 目录 — 改动未提交，git 历史不是记录，ledger 是 Rulings 的唯一持久记录 — 代价：保留一个 git-ignored 临时目录。
Final: minor (deferred): 三个 i18n key（echarts.panel.current / defaultFirstArray / optionDefault）在源码中已无引用，仅留在三种语言 JSON 中；删除需改 3 个语言文件并重建产物，本次不做。
Task 1: complete (commits 904316e..904316e, tests: bash -c 'cd marketplace/plugins/echarts && test "$(npx tsc -p tsconfig.json 2>&1 | grep -c openExpression)" = "0"' → (no output))
Task 2: complete (commits 904316e..904316e, tests: bash -c 'cd marketplace/plugins/echarts && npx vitest run' →    Duration  2.77s (transform 1.69s, setup 1.06s, import 6.47s, tests 1.98s, environment 655ms))
Task 3: complete (commits 904316e..904316e, tests: bash -c 'cd /Users/worm/worm-print-platform/marketplace/plugins/echarts && npx vitest run && cd /Users/worm/worm-print-platform/packages/canvas && npx vitest run src/__tests__/plugin-chart-like.spec.ts' →    Duration  2.14s (transform 523ms, setup 123ms, collect 645ms, tests 891ms, environment 246ms, prepare 77ms))
