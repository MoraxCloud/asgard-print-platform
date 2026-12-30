# 第 2 轮 · 页组不可拆、设计底部与 textFit 约束

## 目标主张

来自 §5.7–5.8：

- 14 行页组不可拆：首屏只剩 13 行高度时必须整组下移，不能 13+1。
- 新页仍放不下整组时给出 overflow 诊断，不静默溢出。
- `tableDesignBottom` 必须按 binder 展开的 14 行计算，而不是单条模板行高。
- 表后元素不得与页组重叠，放不下时顺延。
- 样品数据格必须显式 `shrink` 或 `clip`，禁止 `autoHeight`；含子元素只能用 `clip`。

## 红 → 绿

- 新增 `harness/tests/page-group.test.ts`，先得到 `Cannot find module '../src/page-group'`。
- 实现 `harness/src/page-group.ts` 后 13/13 通过（累计 23/23）。
- `npx tsc -p harness/tsconfig.json --noEmit` 通过。

## 发现

- 原型最初允许同一页塞入两个 14 行页组，与「每页固定 14 行」冲突。修正为「一个页组独占一页表格切片」后才与设计一致。
- 这是设计可以更明确的地方，已写入 `working/design.md` §5.7。

## 文档改动

- §5.7 新增一条：一个页组独占一页表格切片，即使剩余高度足够也另起一页。
