# 页面级关键元素显隐规则实施计划

1. **文档**：落盘设计（已建）与本计划。
2. **失败测试（core）**：
   - 新增页面可见性纯函数单测（`page-visibility.spec.ts`）。
   - 扩展 `pipeline.spec.ts` / `dynamic-pipeline.business.spec.ts` / `multi-template.spec.ts` / `batch-compose.spec.ts` / `tile-compose.spec.ts` / `errors.spec.ts`。
3. **core 实现**：
   - `errors.ts` 增加 `NO_PRINTABLE_PAGE`。
   - 三语 `service.noPrintablePage` 文案并生成 `locale-keys.json`。
   - 新增 `print/page-visibility.ts`（复用 `evaluateDynamicRules`、`ruleReferencesPageNumbers`、`expressionReferencesPageNumbers`、`assertSafeExpressionDepth`、`safeEval`）。
   - `pipeline.ts` 接入单模板/多页/批量/拼版过滤、两阶段求值、零页语义与错误码保留。
   - `multi-template.ts` 隐藏模板空 layouts 对齐、`composeMultiPageDocument` 跳过空 layouts 并按可见页计页码/纸型。
4. **契约与技能校验**：`packages/contract` 页面 schema 与页面规则目标白名单；`validate_template.py` 页面规则校验与技能测试；`npm run skills:sync`。
5. **设计器**：
   - `rule-defaults.ts` 单页开放 `visible`/`hidePage`，新增关键元素候选与规则生成/解析 helper 及单测。
   - `ShellState` 草稿状态与 `rules-tab.ts` 关键元素 UI（页面选择、多选、缺失模式、实时预览、JSON 预览、写入/撤销）。
   - 三语 shell 文案并生成键清单；更新/新增 `rules-tab.spec.ts`。
6. **三端错误映射**：
   - `services/render` 抽错误映射并单测 422 `NO_PRINTABLE_PAGE`。
   - `packages/core/src/client/protocol.ts` 增加 `ServerErrorCode`；`clients/client` 的 `print-engine` / `template-renderer` / `preview-geometry` 映射与测试；MCP 工具文案与测试。
7. **文档与记忆**：更新 `docs/guide/12-logic-engine.md`、模板编写/契约技能文档、`.memory/` 记录。
8. **验证与提交**：运行 core/canvas/contract/render/client/mcp 相关测试、`npm run build`、`npm test`、`npm run test:pagination`、`npm run verify:i18n`、技能测试；中文分步提交并推送双远端；Gitee Issue 回复与关闭。
