# 第 6 轮 · 单元格容器白名单与寻址

## 目标主张

来自 §7.1–§7.2：

- 白名单 11 类：text、longText、checkbox、checkboxLabel、barcode、qrcode、image、rect、oval、hline、vline；table/flowList/pageNumber/html/插件类型被拒。
- `children` 存在即容器模式，忽略父格 `formatter/cellType`；`children: []` 合法。
- 子元素 id 在本格内唯一，跨格允许重复。
- `textFit` 在容器内强制 clip，`autoHeight/shrink` 记诊断。
- ElementPath 三层形状：顶层 / 单元格 / 子元素；子元素必须带 `cell`，禁止全局按 id 定位。
- 选中态 `cellChildSelection` 与 `selectedIds`、`tableSelection` 互斥；属性台顺序为子元素 → 单元格 → 顶层 → 页面。

## 红 → 绿

- 新增 `cell-container.test.ts`（10 例）与 `cell-addressing.test.ts`（10 例），先得到模块缺失失败。
- 实现 `harness/src/cell-container.ts`、`harness/src/cell-addressing.ts` 后 20/20 通过（累计 91/91）。
- `npx tsc -p harness/tsconfig.json --noEmit` 通过。

## 发现

- 跨格重复 `childId` 只有配合 `cell` 坐标才能区分；`{ elementId, childId }` 被明确判为 `path.invalid`，与「dataset 不参与 querySelector 定位」同一原则。
- `children: []` 与 `children` 不存在必须区分：前者是容器，后者是旧叶子格；用 `children === undefined` 判定即可。
- 内容区在 padding 吃掉整格时若不钳制会出现负宽高，因此本轮补充了 0 下限。

## 文档改动

- §7.1 补充内容区宽高公式与 0 下限。
