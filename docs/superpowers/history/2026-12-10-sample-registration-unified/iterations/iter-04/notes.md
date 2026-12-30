# 第 4 轮 · 复选框求值与几何

## 目标主张

来自 §6.4–§6.5、§6.7：

- `checked` 为 true 才勾选；false / 缺省 / 空串为空框。
- 表达式结果只认 `true / 'true' / 1 / '1' / 'Y' / '是'`，其余判假；求值失败或缺字段判假。
- `S = min(width, height) - 2 × checkedPadding`；`checkboxLabel` 方框恒为 `height × height`。
- 线宽 pt → mm 后映射到 100 单位视口：`stroke-width = checkedLineWidth(mm) / S × 100`。
- SVG 只用 `path` / `rect`，描边写标签属性；`S <= 0` 不画勾并诊断。
- 标签为空时间距为 0；`labelPosition` 缺省 left；拖宽不改变方框形状。
- 默认值与 §6.7 表格一致。

## 红 → 绿

- 新增 `harness/tests/checkbox.test.ts`，先得到模块缺失失败。
- 实现 `harness/src/checkbox.ts` 后 18/18 通过（累计 57/57）。
- `npx tsc -p harness/tsconfig.json --noEmit` 通过。

## 发现

- 线宽换算直接调用 `@worm-print-platform/core` 的公共导出 `pointsToMm`，0.6pt = 0.211666…mm；在 S=2.3mm 时视口线宽约 9.203，数值量级合理。
- `S <= 0` 的边界是 `height <= 2 × checkedPadding`；默认 3.5mm / 0.6mm 尚有余量，但用户可把内边距调到吃掉整格，诊断必要。
- 判真集合对大小写敏感：`'Y'` 为真、`'y'` / `'YES'` 为假，与设计稿列出的字面量一致。

## 文档改动

- 无。本轮所有主张与设计副本一致。
