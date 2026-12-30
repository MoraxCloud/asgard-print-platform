# 第 5 轮 · 复选框契约与落纸计划

## 目标主张

来自 §6.3、§6.5：

- `checked` 契约是 `boolean | string`，不接受数字/对象/null。
- `checkedStyle` 只接受 `check / cross / fill`；`labelPosition` 只接受 `left / right` 且只属于 `checkboxLabel`。
- `checkedPadding / checkboxRadius / labelGap` 为 mm，`checkedLineWidth / borderWidth` 为 pt。
- `checkbox` 的框、圆角、背景与勾都在外层；`checkboxLabel` 外层只铺背景，方框在内层且恒为 `height × height`。
- `borderStyle === 'none'` 或 `borderWidth <= 0` 不输出边框，但背景色仍由本分支输出。
- 标签宽度、间距与顺序复用 §6.5 排版结果；`S <= 0` 返回退化计划。

## 红 → 绿

- 新增 `checkbox-render.test.ts`（8 例）与 `checkbox-contract.test.ts`（6 例），先得到模块缺失失败。
- 实现 `harness/src/checkbox-render.ts`、`harness/src/checkbox-contract.ts` 后 14/14 通过（累计 71/71）。
- `npx tsc -p harness/tsconfig.json --noEmit` 通过。

## 发现

- 「外层只铺背景」与「方框自带边框」在计划结构上可同时成立：`checkboxLabel.outer` 只有 `backgroundColor`，`box.border` 独立。
- `labelGap` 在 `checkbox` 上被契约拒绝，与 §6.3「仅 checkboxLabel」一致。
- 数值契约只校验有限数字，不额外限制正负；负内边距等业务范围设计稿未规定，未擅自加规则。

## 文档改动

- 无。
