# 第 8 轮 · 流式复合项数据模型与排布算法

## 目标主张

来自 §8.3–§8.4：

- 复合项字段与缺省：`row`、4 列、`gapX=4`、`gapY=0`、不跨列、项高 `flowItemHeight ?? flowRowHeight ?? 8`。
- 列数 1–12、`gapX` 0–50、`flowRowHeight` 3–100 沿用现有钳制口径。
- 项模板白名单 8 类；`flowList/table/html/longText` 被拒；几何键按子类型必填；`[]` 合法。
- 模板存在即复合模式，`formatter` 不再参与渲染。
- 进入编辑态不主动写入 `[]`，首次添加子元素才创建。
- 项框 `border-box`、`overflow:hidden`、圆角裁切；背景铺满边框盒，内容盒扣四边边框。
- 列宽、跨列公式、行排布、`column` 方向、末行不补足、`colW<=0` 兜底与诊断。

## 红 → 绿

- 新增 `flow-model.test.ts`（13 例）与 `flow-layout.test.ts`（12 例），先得到模块缺失失败。
- 实现 `harness/src/flow-composite.ts`、`harness/src/flow-layout.ts` 后 25/25 通过（累计 132/132）。
- `npx tsc -p harness/tsconfig.json --noEmit` 通过。

## 发现

- 现有 `resolveFlowGapX` 缺省为 4mm（`packages/core/src/render/flow-list.ts:102`），不是 0；本轮按该口径建模。
- `flowItemWidth` 是跨列需求宽而非最终宽：跨列项框可以比需求更宽，符合 §8.4 的说明。
- `column` 方向必须先把列数压成 1、横向间距压成 0，否则列宽公式仍会按 row 的参数算。
- `flowGapY` 文档未规定钳制，本轮按非负有限值处理；`flowItemHeight` 也未规定上下限。

## 未验证 / 边界

- 未接入真实 `resolveFlowColumns/resolveFlowGapX/resolveFlowMaxSpan`（core 未导出子路径），harness 镜像了同一钳制常量，存在实现漂移风险。
- 未验证真实 DOM 中的圆角裁切、项模板命名字号回写与分页测量。
- `createDefaultOptions('flowList')` 与 `element-factory.spec.ts` 快照未在隔离环境更新，需实现侧同步。

## 文档改动

- 无。
