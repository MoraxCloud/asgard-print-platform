# 体检报告首页被分页引擎拆页：定位与解决方案

> 日期：2026-12-07
> 影响版本：v1.6.6 之后（PR #3 合入 master 起）
> 结论：分页引擎回归；已在 `packages/core` 修复，首页表格长高时优先下推同列下方内容，续页契约保持不变。

## 一、现象

体检报告模板（`demos/apps/print-demo` 的 `healthReport`）共 5 个设计页。打印时第一页「封面与总检结论」被拆成两页：

- 第 1 页：`hr-1`、`hr-6`、`hr-7` ~ `hr-11`、`hr-15` 表格前 5 行；
- 第 2 页：`hr-15` 表格最后 1 行 + `hr-16` 备注。

设计上 `hr-15` 与 `hr-16` 只差 4mm，首页内容区高度 245mm，表格实际底部约 211mm，`hr-16` 下移到 215mm 仍完全放得下，不应拆页。

## 二、版本对比与根因

### 2.1 同一模板、同一数据

`v1.6.6` 与当前 `master` 的体检报告第一页模板、`abnormals` 数据完全一致：

- `hr-15`：`top=156`、设计高 `23mm`、行结构 `header/data/summary`；
- `hr-16`：`top=183`、高 `6mm`；
- `abnormals`：5 条。

### 2.2 两版引擎输出不同

用真实 Chromium 跑完整「测量 → 分页 → HTML」链路：

| 版本 | 总页数 | 第一页结果 |
| --- | --- | --- |
| `v1.6.6` | **5** | `hr-15` 为 `flow-group[0,6)`，`followElementIds: ["hr-16"]`，表格与备注同页 |
| 当前 `master` | **12** | `hr-15[0,5)` 一页，`hr-15[5,6)` + `hr-16` 另起一页 |

GitHub Pages 线上 `print-demo` 资源包版本标识为 `1.6.6`，与 `v1.6.6` 引擎行为一致。

### 2.3 触发提交与代码位置

回归来自：

- `6a17379 fix: 表格下方元素保持设计坐标并增加末页预检`（2026-12-03，v1.6.6 之后）；
- 随后随 PR #3 合入 master（merge `0afd608`）。

该提交移除了 `flow-group` 跟随区，改为：

- `packages/core/src/render/pagination-engine.ts` 的 `anchorTailIds` / `tailTopFor` 尾元素预检；
- 表格末片会压住尾元素时，把**最后一个行组移到新页**，而不是把尾元素下推。

体检报告首页正好命中：表格按 5 条真实数据从设计 `23mm` 长高到约 `55mm`，压过 `hr-16` 的 `183mm`，于是被拆出一张几乎空白的续页。

## 三、解决方案

### 3.1 总体思路

在**首页**（本次分页尚未发生换页）表格长高时，恢复 WYSIWYG 语义：把设计上位于表格下方、与表格横向相交的整段内容统一下推，保持原有设计间隙；只要整页仍放得下，就不拆行、不换页。

续页契约在 2026-12-09 调整（见 3.4）：与表格横向相交的尾元素不再固定按设计 top 落位，而是贴合末片实底并保持设计间隙；与表格横向不相交的尾元素（如另一列的页底签名）仍按设计 top 落位。

### 3.2 安全条件

只有同时满足以下条件才下推：

1. 当前分页尚未换页（`pageBroken === false`）；
2. 表格实际底部未超过内容区（并扣除底部 `repeatOnEveryPage` 保留区）；
3. 汇总行/表脚仍能与本页最后一片同页；
4. 所有被下推元素的实际底边在下推后仍位于内容区内。

任一条件不满足，仍走原有「末尾行组移到新页」逻辑。

### 3.3 实现要点

`packages/core/src/render/pagination-engine.ts`：

- 新增 `pageShiftById`：记录首页锚点长高后，后续元素的统一下推量；
- 新增 `planSuffixShift()`：
  - 只处理锚点之后、与锚点横向相交、设计上位于锚点底边下方的元素；
  - 统一增加位移，保持设计间隙；
  - 越界时返回 `false`，调用方回退旧逻辑；
- `anchorLanding()`：首页锚点自身也应用已登记的位移；
- `tailTopFor()`：尾元素判定使用下推后的有效 `top`；
- `paginateNonTable()` / `paginateUnit()`：落位与让位记账应用位移；
- 表格收尾：先尝试 `planSuffixShift()`，成功则保留完整切片，失败才执行原末尾行组回退。

### 3.4 2026-12-09 补充：续页末片变短时尾元素贴合实底

问题：表格跨页后，末页切片常短于整表设计高度；尾元素按设计 top 落位会在表格与说明/签名之间留下整段空白。

调整：`paginateTable` 收尾时把最后一片的页内实底（`lastSliceTop + lastSliceH`）记入 `anchorRenderedBottom`；续页上 `anchorTailIds` 命中的尾元素（单元素与显式编组）按 `设计 top + (实底 − 锚点设计底边)` 落位，即保持原设计间隙地贴合实底；与锚点横向不相交的尾元素不受影响。既有 3 个用例的期望值同步改为“实底 + 设计间隙”。

## 四、测试与验证

### 4.1 TDD 红灯

新增单测：

`packages/core/src/render/pagination-engine.test.ts`  
`表格首片长高但整页放得下时，尾元素随表格下推而不是拆页`

修复前运行：

```bash
cd packages/core
npx vitest run src/render/pagination-engine.test.ts -t "表格首片长高"
```

结果：失败，实际 2 页，期望 1 页。失败原因与线上现象一致。

### 4.2 修复后测试

| 范围 | 命令 | 结果 |
| --- | --- | --- |
| core 分页专项 | `npx vitest run src/render/pagination-engine.test.ts src/render/pagination-engine.2d.test.ts src/render/pagination-engine.edge.test.ts src/render/pagination-rotation.test.ts` | **106 / 106 通过** |
| core 全量 | `cd packages/core && npx vitest run` | **1647 / 1647 通过**（116 个测试文件） |
| canvas 全量 | `npm test -w @worm-print-platform/canvas` | **565 / 565 通过**（60 个测试文件） |
| render 全量（真实 Chromium） | `npm test -w @worm-print-platform/render` | **82 / 82 通过**（18 个测试文件） |
| contract 全量 | `npm test -w @worm-print-platform/contract` | **119 / 119 通过**（11 个测试文件） |

新增真实 Chromium 集成用例：

`services/render/src/table-tail-position.integration.test.ts`  
`首页表格长高但整页放得下时，尾元素下推，不拆出续页`

断言：

- 只输出 1 页；
- 表格切片包含全部 6 个正文行 + 汇总；
- `note` 位于第 0 页，且 DOM 底边在表格实际底边之下。

### 4.3 体检报告实测

使用 `demos/apps/print-demo` 的真实 `healthReport` 模板与数据，经 `prepareDocument`（真实 Chromium 测量 + 分页 + HTML）验证：

```text
pageCount 5
0 hr-1@0, hr-6[0,4)@8, hr-7@44, hr-8@52, hr-9@102, hr-10@110, hr-11@148, hr-15[0,6)@156, hr-16@214.996...
1 hr-26@0, hr-29[0,7)@8, hr-30@67.997, ..., hr-35[0,6)@133.996, ...
2 hr-47@0, hr-51[0,11)@8, ...
3 hr-66@0, hr-70[0,12)@8, ...
4 hr-84@0, hr-87[0,8)@8, hr-91[0,5)@83.996, ...
```

DOM 校验：

```text
notePageIndex: 0
noteTopMm: 238.989...
tableBottomMm: 234.987...
```

`hr-16` 位于首页、在表格实际底部之下 4mm，与设计间隙一致；总页数从 12 恢复为 5。

### 4.4 PDF 端到端

用 `renderPdf`（真实 Chromium 测量 + 分页 + PDF 输出）生成体检报告 PDF，再用 `pdfjs-dist` 读取：

```text
pdf pages 5
page1 has doctor/reviewer: true
```

确认首页为完整内容页，不是只有最后一行的空白续页。

## 五、强制验证入口（分页引擎变更后必跑）

根目录新增：

```bash
npm run test:pagination
```

执行内容：

1. 构建 `@worm-print-platform/core`，确保 render 集成测试使用最新分页产物；
2. core 分页强制回归：
   - `pagination-engine.test.ts`
   - `pagination-engine.2d.test.ts`
   - `pagination-engine.edge.test.ts`
   - `pagination-rotation.test.ts`
   - `table-merge-pagination.test.ts`
   - `dynamic-layout.test.ts`
   - `html-generator.test.ts`
   - `html-generator.dynamic.test.ts`
   - `__tests__/flow-list-pagination.spec.ts`
3. render 真实 Chromium 分页回归：
   - `table-tail-position.integration.test.ts`（含本次首页尾元素下推用例）
   - `flow-list-dynamic.integration.test.ts`
   - `repeat-on-every-page.integration.test.ts`
   - `subtotal.integration.test.ts`
   - `continuous.integration.test.ts`
   - `multipage.integration.test.ts`

约束同步：

- `AGENTS.md` 验收清单新增第 4 条：分页引擎或分页行为变更必须执行 `npm run test:pagination` 且全绿；
- `.github/workflows/ci.yml` 的 render job 新增「分页引擎强制回归」步骤；
- `packages/core/src/render/pagination-engine.ts` 文件头写明修改后必须执行该命令。

当前基线：

```text
core   test:pagination  9 个文件 / 224 项通过
render test:pagination  6 个文件 / 17 项通过
```

## 六、行为变更说明

- 首页表格长高时，下方同列内容整体下推，不再出现「为了避开下方备注而拆出单行续页」。
- 续页行为保持不变：表格跨页后，末片下方元素仍按设计坐标落位，放不下才回退行组；相关既有测试继续通过。
- 单测 `上表按数据长高越过下方元素` 的期望已按新口径更新：由「2 页、最后一行移到新页」改为「1 页、下方内容整体下推 40mm」。

## 七、风险与回滚

- 影响面集中在 `packages/core/src/render/pagination-engine.ts` 的首屏锚点分页路径；
- 续页、底部保留区、表脚/汇总、固定元素、重复元素等既有测试全部通过；
- 若需回滚，仅回退本文件与对应测试即可，数据格式与公开 API 无变化。
