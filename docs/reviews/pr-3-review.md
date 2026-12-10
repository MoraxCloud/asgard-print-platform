# PR #3 评审记录：表格表脚、repeatOnEveryPage 保留区与下方元素分页修复

> 评审时间：2026-12-04
> 评审对象：GitHub PR #3 `feat: 表格表脚、repeatOnEveryPage 保留区与下方元素分页修复`
> 作者 / 分支：mrcaipeng · `feat/table-footer` → `master`
> 基线：master `95bff5d`，补丁 +1253/−1261，4 个 commit（eb6ab4b / 6a17379 / 2f9151b / 4226e73）
> PR 状态：`MERGEABLE` / `CLEAN`，无 review、无 CI checks
> 结论：**功能与测试质量过关，建议先修 P1、P2-1 后合并；P2-2 需产品/契约侧拍板**

## 一、改动范围

1. **表格新增 `footer` 行类型**
   - 整块原子切片（不拆行），支持多行多列 / rowspan / colspan；
   - `repeatOnPage` 为真时每片重复，为假时只出现在末片；
   - 高度取实测行高之和，并从本页行预算中扣除；
   - 表脚放不下时抛 `diagnostic.pagination.tableFooterOverflow`。
2. **`repeatOnEveryPage` 元素拆顶部组 / 底部组**
   - 底部组定义为「设计 `top` 严格大于所有锚点设计底边最大值」的元素，保留设计坐标，每页扣除 `bottomReserve = contentHeight − 组顶边`；
   - 表格分页停在底部组上方。
3. **删除 flow-group 跟随区机制**
   - 移除 page section 的 `flow-group`、HTML 渲染分支、`collectFollowMemberIds`、`PageSection.groupTop/followElementIds`；
   - 改为「设计尾元素」在首页与续页都保持设计 `top`，表格末片若压住尾元素，只把最后一个行组移到新页。

## 二、实测验证

在隔离 worktree 中执行（master `95bff5d` + `gh pr diff 3` 完整应用），避免污染主仓：

| 范围 | 结果 |
| --- | --- |
| `packages/core` | **1637 / 1637 通过**（与 PR 描述一致） |
| `packages/contract` | **116 / 116 通过** |
| `services/render`（真实 Chromium） | **74 / 74 通过**，含新增签名落位与表脚 E2E |
| `packages/canvas` | 539 / 545，6 条失败与本 PR 无关 |
| i18n | `scripts/gen-locale-keys.mjs --check` 通过（827 键，三语 parity 完整） |

补充的行为级核对：

- 30 行数据 + 表头 + 两条脚行 → 3 页，切片 `[0,13) / [13,25) / [25,31)`，每片 `footer:true`；
- PDF 三页文本分别 12 / 12 / 6 行，且每页都含脚行文本；
- 续页表尾元素（签名）保持设计 `top = 100.21mm`；
- `extent` / `bottomReserve` 扣除计算与设计值一致，未发现预算漏算。

canvas 的 6 条失败属于环境与本 PR 无关，记录备查：

- `src/__tests__/store.spec.ts:95/214/235`：`Error: vi.spyOn() can only spy on a function. Received undefined.`（`vi.spyOn(window, 'alert')`），PR 未改 `store.ts` / `format.ts`；
- `src/shell/__tests__/expression-copy.spec.ts`、`chinese-key-hint.spec.ts`：断言 `'已复制'` 实得 `'Copied'`，canvas 侧缺少中文语言基线（render 侧已在 `vitest.setup.ts` 锁定 `navigator.language`）。

## 三、待处理问题

### P1 公开 API 破坏性变更未配套版本口径

`@worm-print-platform/core` 删除了 `collectFollowMemberIds` 导出，`PageSection` 同时移除 `flow-group` / `groupTop` / `followElementIds`。该包已按 **1.6.6 次版本**发布，却做了需要 major 的删除；目前仅在 PR 描述中一句话标注，下游（含 `worm-vue3-print` 同源分叉仓）会在编译期失败。

建议：保留 `collectFollowMemberIds` 的 `@deprecated` 空实现（返回 `[]`）到下一个 major；或在变更说明中明确「下次发布按 major 处理」，并在 changelog 中单列破坏项。

### P2 表脚超页 `throw` 与既有告警口径不一致

`packages/core/src/render/pagination-engine.ts` 在表脚高度超过首页可用高度时直接 `throw new Error(tr('diagnostic.pagination.tableFooterOverflow', ...))`，整份模板渲染中断；而重复表头超页一直走 `warnings` 口径。同类「配置写不下」的错误一个中断、一个告警。

建议：统一为 warning + 溢出输出，或在文档中明确「表脚必须能放进一页」。需产品与契约侧确认口径。

### P2 `insertRow` 对 footer 不继承 `repeatOnPage`

`packages/core/src/designer/utils/table-matrix.ts` 的 `insertRow` 中：

```ts
const type: TableRowType = ref.type === 'data' ? 'header' : ref.type
```

只有表头分支继承相邻行的 `repeatOnPage`，footer 分支未跟上。结果：新插入的脚行属性面板显示「表脚每页重复」为关，但 `countRepeatFooter` 使用 `rows.some(...)` 判断，整块仍每页重复，UI 与实际行为不一致。

建议：footer 分支同样继承相邻同类行，或在 `createDefaultTable` / `insertRow` 统一按「同类相邻行」继承。

### P3 `.agents/skills/` 安装副本未同步

`skills/` 源文档已将「表格下方跟随区」改写为普通元素口径，但 `.agents/skills/**/references/*.md` 仍在讲跟随区。属 master 上的存量不一致，非本 PR 引入；PR 改变语义后建议一并清理。

## 四、复现与验证命令

```bash
# 1. 取补丁并建立隔离工作区
gh pr diff 3 > /tmp/pr3.diff
git worktree add --detach /tmp/wpp-pr3 master
cd /tmp/wpp-pr3 && git apply /tmp/pr3.diff

# 2. 软链依赖（worktree 内 root 与各包 node_modules 指回主仓）
# 3. 构建 core（否则 node 侧用例缺 dist）
cd packages/core && npx tsup && node scripts/gen-i18n-json.mjs && node scripts/copy-styles.mjs

# 4. canvas 需先生成样式/图标/版本，否则整包测试因缺少 ./styles/designer.css?inline 全挂
cd packages/canvas && node scripts/gen-styles.mjs && node scripts/gen-icons.mjs && node scripts/gen-version.mjs

# 5. services/render 需指向 worktree 内的 core，否则解析到主仓旧 dist，新增 E2E 必失败
mkdir -p services/render/node_modules/@worm-print-platform
ln -sfn /tmp/wpp-pr3/packages/core services/render/node_modules/@worm-print-platform/core

# 6. 运行
cd packages/core && npx vitest run
cd packages/contract && npx vitest run
cd services/render && npx vitest run

# 7. 清理
git worktree remove /tmp/wpp-pr3 --force
```

排查经验：worktree 内反复修改同一测试文件后，若出现「只在原文件名下失败、复制成新文件名即通过」，是本机 vitest 缓存污染，清 `node_modules/.vite` 与 `node_modules/.vitest-cache` 后重跑即可，不要误判为 PR 缺陷。

## 五、后续处理（2026-12-07，master）

分支已合入 master（merge `0afd608`），并按评审结论在主分支完成修复：

- **P1 已修**：`collectFollowMemberIds` 以 `@deprecated` 空实现保留（恒返回空集合），`PageSection` 恢复 `flow-group` 类型与 `groupTop` / `followElementIds` 可选字段，全部标注 `@deprecated`，保留到下一个 major；兼容面由 `packages/core/src/render/__tests__/deprecated-compat.spec.ts` 锁定。
- **P2-2 已修**：`insertRow` 对 footer 行同样继承相邻同类行的 `repeatOnPage`；画布「表脚每页重复」开关改读整块状态，与 `countRepeatFooter` 的 `some` 口径一致，见 `packages/canvas/src/shell/__tests__/table-row-repeat.spec.ts`。
- **P2-1 复核后不改代码**：master 上重复表头超页同样是 `throw`（`diagnostic.pagination.repeatHeaderOverflow`），表脚 `throw` 与既有的表格行段口径一致。原文「重复表头一直走 warnings」不成立——`warnings` 目前只承载旋转元素页首裁切提示。是否把两类行段溢出统一降级为 warning，仍需产品/契约侧拍板，另立任务。
- **P3 未处理**：`.agents/skills/` 安装副本与 `skills/` 源的跟随区口径差异属存量问题，另行清理。
