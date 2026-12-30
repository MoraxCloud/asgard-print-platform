# 第 7 轮 · 单元格容器渲染裁剪与迁移

## 目标主张

来自 §7.3–§7.6：

- 容器 HTML 为 `relative / 100% / overflow: hidden / border-box`，子元素按 `mm` 绝对定位。
- 子元素不输出 `data-measure-id / data-element-id / data-fit`。
- 子元素表达式作用域与单元格 formatter 相同：当前行优先、数据根兜底、页码最后覆盖。
- 动态数据行的多份实例中，只有设计态首份可交互。
- 绝对定位子元素不撑高表格行；字号回写只索引三区顶层。
- 原格内容按类型迁移为子元素，父格被搬走的键清空；完全为空时不生成子元素。
- 复制、粘贴、`duplicatePage` 时子元素 id 与 `options.groupId` 递归重映射。

## 红 → 绿

- 新增 `cell-render.test.ts`（8 例）与 `cell-migration.test.ts`（8 例），先得到模块缺失失败。
- 实现 `harness/src/cell-render.ts`、`harness/src/cell-migration.ts` 后 16/16 通过（累计 107/107）。
- `npx tsc -p harness/tsconfig.json --noEmit` 通过。

## 发现

- 迁移后的父格键采用删除而非保留 `undefined`：`toMatchObject({ key: undefined })` 会要求键存在，测试已改为 `not.toHaveProperty(key)`，断言更强且不绑定内部表示。
- image 的 `src` 为空时由 `formatter` 兜底，因此 `formatter` 也被视为已消费并清空。
- 行高只由文本流与 `min-height` 决定，绝对定位子元素即使超出内容区也不参与分页预算。
- 只索引顶层 `fit`，避免单元格子元素的字号被 `applyTextSizes` 二次覆盖。

## 未验证 / 边界

- 真实 Shadow DOM 下的裁剪与选中态覆盖层只做了纯函数建模，未启动设计器。
- 撤销、`duplicatePage`、contract/inspect/MCP 的 children 路径留给第 10 轮或实现侧核对。

## 文档改动

- 无。
