# SDD ledger — plan: docs/superpowers/2026-12-29-layer-stable-numbering/2026-12-29-layer-stable-numbering-plan.md

Pre-flight: Task 1 产出 `OPTION_META.layerNo` 与 `panels.layerNumbered`；Task 2 产出 `ensureLayerNumbers(pages: TemplateData[])`；Task 3 消费 `layerNo` 与 `panels.layerNumbered`；接口签名一致，无冲突。
Pre-flight: 分支策略按仓库 AGENTS.md「默认在 master 分支直接开发」，不另建分支。
Task 1: Ruling: 契约 count 元数据仅保证数值下界，为严格校验正整数在 STRUCTURED_OVERRIDES 增加 layerNo: z.number().int().positive()，避免影响其他 count 字段 — 代价是契约多一处覆盖项。
Task 1: Ruling: core/i18n 子路径走 dist，新增键后需 npm run i18n:keys -w core、npm run i18n:bundle 与 npm run build -w core，测试 translate 方能命中 — 代价是开发期需重建 core。
Task 1: complete (commits 3581bdd..8b3013a, tests: bash -c 'npx vitest run --root packages/contract src/__tests__/option-meta.test.ts && npx vitest run --root packages/canvas src/shell/__tests__/i18n-shell.spec.ts && npm run verify:i18n' → exit 0 — 语言包验证全部通过 (log: task-1-tests.log))
Task 2: Ruling: 剪贴板副本在 copy() 时剥离 layerNo，避免粘贴/原地复制沿用原编号；由 ensureLayerNumbers 分配独立新号 — 代价是剪贴板不再保留原编号（视觉上无需保留）。
Task 2: complete (commits 8b3013a..ef04f0e, tests: bash -c 'npm test -w @worm-print-platform/canvas' → exit 0 —    Duration  100.29s (transform 3.74s, setup 15.66s, collect 67.62s, tests 233.42s, environment 116.00s, prepare 29.92s) (log: task-2-tests.log))
Task 3: complete (commits ef04f0e..ef04f0e, tests: bash -c 'npm test -w @worm-print-platform/canvas && npm test -w @worm-print-platform/contract && npm run verify:i18n' → exit 0 — 语言包验证全部通过 (log: task-3-tests.log))
Final review: subagent (general-purpose, reasoning)
Final: fixed Critical 1 多页装载重号 — 多页旧模板装载与整页复制后同上类型编号全模板唯一 RED→GREEN，suite 1056/1056
Final: fixed Critical 2 整页复制重号 — ensureLayerNumbers 按类型 seen 去重，suite 1056/1056
Final: fixed Important 3 Alt+拖拽克隆重号 — Alt+拖拽克隆副本获得独立新编号 RED→GREEN，suite 1056/1056
Final: Ruling: 设计文档「已有合法值原样保留」仅适用于全模板唯一的合法编号；重复出现的合法编号按缺失处理并重新分配，确保全模板唯一 — 代价是手工构造的重复编号模板保存时会重排重复项。
Final: Ruling: 嵌套对象引用问题（Minor 4）不成立 — resolveInitialPages 在 toRuntimePool 前经 normalizeTemplateUnits 深拷贝，打开含嵌套子元素的旧模板不改写传入对象，已有测试通过。
Final: minor (deferred): layer-numbering.ts 使用 as never 绕过 collectLayerTree 入参类型检查，可后续收敛为 TemplateLike 类型。
Final: minor (deferred): layer-prompt.spec.ts 新增用例标题提及面包屑，但未直接断言 scopePathLabel 的中英文编号；可后续补直接回归。
