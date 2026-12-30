### Task 1: openExpression 改为契约必填

**Files:**
- Modify: `packages/plugin-kit/src/types.ts:53-57`
- Modify: `marketplace/plugins/echarts/src/__tests__/i18n.test.ts:126,151,177,209`
- Modify: `marketplace/plugins/echarts/src/__tests__/ui.test.ts:51-71`（helper）
- Test: `marketplace/plugins/echarts/tsconfig.json`（含测试文件，strict）

**Interfaces:**
- Consumes: `ElementUIPropertyContext`（`types.ts:37`），当前 `openExpression?: (target, onApply) => void`
- Produces: `openExpression: (target, onApply) => void`（去掉 `?`）；所有 `renderProperty` 调用点均传入

- [ ] **Step 1: 改契约并验证 RED**

在 `types.ts` 去掉 `openExpression` 的 `?` 并更新注释为「必填」。运行：
`cd marketplace/plugins/echarts && npx tsc -p tsconfig.json`
Expected: FAIL，报 5 处 `openExpression` 缺失（i18n.test.ts 4 处 + ui.test.ts helper 1 处）。

- [ ] **Step 2: 补齐所有调用点**

- `i18n.test.ts` 4 处上下文各加 `openExpression: () => {}`。
- `ui.test.ts` 的 `renderProperty` helper：保留可选形参 `openExpression?: OpenExpression`，构造上下文时传 `openExpression: openExpression ?? (() => {})`。

- [ ] **Step 3: 验证 GREEN**

Run: `cd marketplace/plugins/echarts && npx tsc -p tsconfig.json` 然后 `npx vitest run`
Expected: 类型检查 0 错误；全量测试 116/116 通过（行为未变）。

---
