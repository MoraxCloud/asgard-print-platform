# SDD ledger — plan: docs/superpowers/plans/2026-12-29-layer-stable-numbering.md

Pre-flight: Task 1 产出 `OPTION_META.layerNo` 与 `panels.layerNumbered`；Task 2 产出 `ensureLayerNumbers(pages: TemplateData[])`；Task 3 消费 `layerNo` 与 `panels.layerNumbered`；接口签名一致，无冲突。
Pre-flight: 分支策略按仓库 AGENTS.md「默认在 master 分支直接开发」，不另建分支。
Task 1: Ruling: 契约 count 元数据仅保证数值下界，为严格校验正整数在 STRUCTURED_OVERRIDES 增加 layerNo: z.number().int().positive()，避免影响其他 count 字段 — 代价是契约多一处覆盖项。
Task 1: Ruling: core/i18n 子路径走 dist，新增键后需 npm run i18n:keys -w core、npm run i18n:bundle 与 npm run build -w core，测试 translate 方能命中 — 代价是开发期需重建 core。
Task 1: complete (commits 3581bdd..8b3013a, tests: bash -c 'npx vitest run --root packages/contract src/__tests__/option-meta.test.ts && npx vitest run --root packages/canvas src/shell/__tests__/i18n-shell.spec.ts && npm run verify:i18n' → exit 0 — 语言包验证全部通过 (log: task-1-tests.log))
Task 2: Ruling: 剪贴板副本在 copy() 时剥离 layerNo，避免粘贴/原地复制沿用原编号；由 ensureLayerNumbers 分配独立新号 — 代价是剪贴板不再保留原编号（视觉上无需保留）。
Task 2: complete (commits 8b3013a..ef04f0e, tests: bash -c 'npm test -w @worm-print-platform/canvas' → exit 0 —    Duration  100.29s (transform 3.74s, setup 15.66s, collect 67.62s, tests 233.42s, environment 116.00s, prepare 29.92s) (log: task-2-tests.log))
Task 3: complete (commits ef04f0e..ef04f0e, tests: bash -c 'npm test -w @worm-print-platform/canvas && npm test -w @worm-print-platform/contract && npm run verify:i18n' → exit 0 — 语言包验证全部通过 (log: task-3-tests.log))
