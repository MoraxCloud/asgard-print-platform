# 采样登记表选项数组化与固定列位需求（方案 1）

日期：2026-12-21
状态：用户已确认实施方案 1
范围：`demos/templates/template-sampling-form-nested.json`、采样登记表示例数据与字段清单、`services/render` 集成测试。

## 1. 目标

按 `docs/print-template-requirements/sample-registration-form.pdf` 的选项分组，优化采样登记表容器嵌套版：

1. 样品类型绑定单数组 `sampleTypes`，固定每行 3 个（3/3/3）。
2. 场点类别绑定单数组 `siteTypes`，固定每行 2 个（2/2/2）。
3. 采自动物绑定单数组 `animalSources`，固定每行 1 个（共 2 行）。
4. 动物类别保持现有结构：每行一个数组（`animalTypesRow1..4`），行内项数 3/5/5/3，数据格式与布局不变。

全部选项数组元素格式统一为 `{ "name": string, "checked": boolean }`。

## 2. 技术方案

复用现有 `div` 布局容器的固定列位模式（`columns > 0`，CSS Grid 等宽列）：

- 样品类型：`ct-c4-loop` 的 `columns` 由 `0` 改为 `3`。
- 场点类别：删除 `cb-r1-c2` 下静态绝对定位的 6 个 `checkboxLabel`，改为单个 `div[dataSource="siteTypes"][columns=2] → cell(childLayout: flow, autoWidth: true) → checkboxLabel(formatter: "{name}", checked: "{checked}")`。
- 采自动物：删除 `cb-r1-c4` 下静态绝对定位的 2 个 `checkboxLabel`，改为单个 `div[dataSource="animalSources"][columns=1] → cell → checkboxLabel`。
- 保留当前模板字号 9pt、`labelGap: 1`、`checkboxSizeMode: "fontSize"` 与现有间距/内边距风格；新 div 使用 `padding: 0.8`、`gapX: 0.5`、`gapY: 0.5`，与原先静态坐标的行列节奏一致。
- 不改动 `packages/core`、`packages/canvas`、`packages/contract` 生产代码；不改表格列宽、字号、整体版式坐标。

## 3. 数据与演示

- `testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json` 增加 `siteTypes`（6 项，全部 `checked: false`）与 `animalSources`（2 项，全部 `checked: false`）。
- `demos/apps/vue3/src/templates.js` 的 `sampling-form-nested` 数据同步增加两组数组，并在 `fields` 中登记 `siteTypes`、`animalSources` 及 `.name` / `.checked`。
- 运行 `npm run samples:demos` 同步 Vue2 / React / jQuery 宿主示例文件。
- 选项文案以原始模板/需求为准：
  - `siteTypes`：种畜/禽场、商品代饲养场户、散养户、屠宰场、市场、其他。
  - `animalSources`：健康动物、发病动物。

## 4. 验收标准

1. 真实 Chromium DOM（`isMeasurementPass: true` HTML）测量：
   - 样品类型按行 3/3/3，顺序与 `sampleTypes` 一致；
   - 场点类别按行 2/2/2，顺序与 `siteTypes` 一致；
   - 采自动物按行 1/1，顺序与 `animalSources` 一致；
   - 动物类别保持 3/5/5/3，共 16 项；
   - 所有标签未截断（`scrollWidth <= clientWidth + 1`，同理高度），复选框盒落在单元格内。
2. 数据驱动断言：使用修改后的数组（修改文案、调整项数）渲染时，输出随数组变化且仍严格按 `columns` 分行（如 5 项 `siteTypes` 输出 2/2/1，3 项 `animalSources` 输出 1/1/1）。
3. 既有 PDF 集成测试保持通过：单页 A4、需求字段全部进入文本层、40 条明细完整。
4. 模板校验与叠压检测 0 ERROR / 0 叠压。
5. 回归命令全部通过：`core`、`contract`、`render`、`canvas` 单测、`test:table-compat` A1–A7、`test:tokens`、根 `build`。
6. 不改 core/canvas/contract 生产代码；不执行 git commit / push。
