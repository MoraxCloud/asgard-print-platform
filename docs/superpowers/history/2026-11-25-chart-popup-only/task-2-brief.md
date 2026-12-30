### Task 2: 移除回退分支、候选改为 fields 权威

**Files:**
- Modify: `marketplace/plugins/echarts/src/ui.ts:176-234, 243-270, 399-430, 678-812`
- Test: `marketplace/plugins/echarts/src/__tests__/ui.test.ts:287-421`

**Interfaces:**
- Consumes: Task 1 的必填 `ctx.openExpression`；`ctx.fields?: readonly PrintBusinessField[]`
- Produces: 无下拉框分支；候选仅来自 `ctx.fields`；宿主缺 API 时 `renderPropertyInner` 抛错

- [ ] **Step 1: 写失败测试**

在 `ui.test.ts` 的 `describe('数据源/字段下拉选择')` 内：
- 删除下拉框断言测试：「数据源是下拉，候选来自示例数据的数组键」「类目/数值字段是下拉…」「绑定的数据源不在示例数据里时…」「示例数据缺数据源时…」「业务列表字段存在时以 fields 为权威…」「不在候选里的已有值保留为选项」「业务字段有中文名时…」「选中选项后写回并把面板收起」。
- 改写保留「图表绑定字段通过字段表达式弹框选择并回写原始 key」：`fields` 扩为 4 项——`goodsDetails`(list)、`name`、`value`、`region`(非 list)；断言 `requests[0].target.fields` 为 `['goodsDetails']`，`requests[1..3].target.fields` 为 `['name','value','region']`。
- 新增「候选不混入 demo 数据键」：传 `data:[{ goods:[{ name:'demo' }] }]`、`fields:[{fieldKey:'goodsDetails',fieldType:'list'...}]`，点第一个 picker，断言弹框候选不含 `goods`。
- 新增「宿主缺 openExpression 时抛错」：直接 `ui.renderProperty!({ element, data, fields, update, repaint } as any)`，断言 `toThrow(/openExpression/)`。
- 新增「历史值不在 fields 时仍显示裸 key」：`options.chartDataSource='legacySource'`、fields 为空，断言 `.echarts-field-current` 文本为 `legacySource`。
- 新增「绑定数据源后行字段优先取带前缀的字段」：`chartDataSource='goods'`、fields 含 `goods.name`、`other.name`，点第二个 picker，断言候选只含 `goods.name` 不含 `other.name`。
- 保留「数据源保留自动模式」（仍传 `() => {}` 作 openExpression）。

- [ ] **Step 2: 运行确认 RED**

Run: `cd marketplace/plugins/echarts && npx vitest run src/__tests__/ui.test.ts`
Expected: FAIL（旧代码无报错逻辑、候选含 demo 键）。

- [ ] **Step 3: 修改 ui.ts**

- 删除 `dataSourceCandidates`、`dataRowFields`、`dropdownOptions`、`dropdownSelect` 四个函数。
- `renderPropertyInner` 入口加守卫：`if (!ctx.openExpression) throw new Error('[echarts] 图表属性面板需要宿主提供 openExpression')`。
- 候选改为（确切规则）：
  ```
  const allFields = ctx.fields ?? []
  const sourceFields = allFields.filter(f => f.fieldType === 'list')
  const bound = String(options.chartDataSource ?? '')
  const prefixed = bound ? allFields.filter(f => f.fieldKey.startsWith(`${bound}.`)) : []
  const rowFields = prefixed.length > 0 ? prefixed : allFields.filter(f => f.fieldType !== 'list')
  ```
- 数据源 / 类目 / 值字段 / 系列字段四处删掉 `if (ctx.openExpression) … else …`，无条件用 `fieldPicker`；`fieldPicker` 内 `ctx.openExpression?.()` 改为 `ctx.openExpression()`。
- `optionLabel` / `fieldLabelMap` 保留（`fieldPicker` 显示用）；`allowAuto` 清空按钮保留。

- [ ] **Step 4: 验证 GREEN**

Run: `cd marketplace/plugins/echarts && npx tsc -p tsconfig.json && npx vitest run`
Expected: 类型检查 0 错误；全量测试通过（数量随删除/新增测试变化）。

---
