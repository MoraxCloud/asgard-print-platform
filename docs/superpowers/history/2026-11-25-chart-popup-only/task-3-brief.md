### Task 3: 同步产物与最终验证

**Files:**
- Modify: `marketplace/plugins/echarts/dist/*`（构建生成）
- Modify: `packages/echarts/dist/*`、`demos/apps/vue3/.worm-print/plugins/echarts/dist/marketplace.js`
- Test: 插件全量 + canvas 宿主链路

**Interfaces:**
- Consumes: Task 1/2 的源码改动
- Produces: 与源码一致的 dist / 兼容镜像 / demo 副本

- [ ] **Step 1: 重建并同步**

Run: `cd marketplace/plugins/echarts && npm run build`，然后把 `dist/marketplace.js` 复制到 `demos/apps/vue3/.worm-print/plugins/echarts/dist/marketplace.js`。
Expected: build 成功；`grep -rn 'echarts-dropdown-trigger' dist` 无结果；dist 与兼容镜像一致。

- [ ] **Step 2: 全量验证**

Run: `npx vitest run`（插件）与 `cd packages/canvas && npx vitest run src/__tests__/plugin-chart-like.spec.ts`
Expected: 全部通过。
