# 单元格首个布局容器 · 验收报告

日期：2026-12-21
计划：`docs/superpowers/history/2026-12-21-cell-first-layout-container/2026-12-21-cell-first-layout-container-plan.md`（Task 1–11）
需求：`docs/superpowers/history/2026-12-21-cell-first-layout-container/2026-12-21-cell-first-layout-container-requirements.md`
原型：`docs/superpowers/history/2026-12-21-cell-first-layout-container/2026-12-21-cell-first-layout-container.html`

## 1. 结论

- 第二轮复审后，自动化验收矩阵全部退出码 0；canvas 用例数由 913 增至 915。
- 真实 Chromium 复审 21/21 断言通过，已修复步骤条落点、700×600 布局与右键菜单夹紧。
- 未执行任何 Git 提交；工作区改动保留待用户决定。

## 2. 第二轮实际修复

| 审核项 | 修复 | 文件 |
| --- | --- | --- |
| 1 步骤条落点 | 步骤条从 `renderCanvasArea` 移出，改由 `print-designer.ts` 在页签与 `.designer-body` 之间渲染为 shell 级全宽横条；`.canvas-area` 不再与步骤条横向争宽 | `packages/canvas/src/print-designer.ts`、`packages/canvas/src/shell/canvas.ts` |
| 2 700×600 响应式 | `@media (max-width:760px)`：`.designer-body` 改为 `132px + minmax(0,1fr)` 网格、属性台下移到第二行 180px；`@media (max-width:520px)` 隐藏素材台 | `packages/core/src/styles/designer.css` |
| 3 右键菜单裁切 | 菜单位置按视口夹紧，`maxHeight = innerHeight - top - 8` 且 `overflowY:auto`，所有菜单项可达 | `packages/canvas/src/shell/table.ts` |
| 4 临时脚本 | 最终已删除，仓库根无 `.tmp.mjs` | — |
| 5 验收口径 | 新增舞台宽度、画布宽度、属性台下移、步骤条不在画布内、菜单最大高度等可观察断言，不以单纯 `scrollWidth` 结案 | 本轮临时 Playwright 脚本与下文截图 |

## 3. 自动化验收命令与结果

| # | 命令 | 退出码 | 关键输出 |
| --- | --- | --- | --- |
| 1 | `npm test -w @worm-print-platform/core` | 0 | 150 个测试文件、2053 个用例全过 |
| 2 | `npm run i18n:check -w @worm-print-platform/core` | 0 | 1064 个键，三语 parity |
| 3 | `npm test -w @worm-print-platform/canvas` | 0 | 106 个测试文件、915 个用例全过（含 `pretest` typecheck） |
| 4 | `npm run typecheck -w @worm-print-platform/canvas` | 0 | `tsc --noEmit` 通过 |
| 5 | `npm run build -w @worm-print-platform/core` | 0 | core dist 生成成功 |
| 6 | `npm run build -w @worm-print-platform/contract` | 0 | contract dist 生成成功 |
| 7 | `npm run test:table-compat` | 0 | A1–A7 全 PASS |
| 8 | `npm run test:tokens` | 0 | 6 个用例全过 |
| 9 | `npm run styles -w @worm-print-platform/canvas` 后 `npm run test:tokens` | 0 | 派生 766 条规则 / 107.6 kB；令牌测试全过 |
| 10 | `npm run build` | 0 | 根全量构建成功 |
| 11 | `npm run verify:i18n` | 0 | “语言包验证全部通过” |
| 12 | `git diff --check` | 0 | 无空白错误 |

## 4. 真实 Chromium 对照验收

- 方式：一次性 Playwright 脚本加载 `packages/canvas/dist/canvas.js` 与 `canvas.css`，通过 `print-designer.template` 公开 setter 注入固定模板；脚本验收后已删除。
- 结果：`RESULT 21/21 passed`，退出码 0。
- 截图：`1280-cfl2-fixed.png`、`700-cfl9-fixed.png`、`1280-final-fixed.png`；上一轮截图保留作对比。

### 4.1 CFL 结果（复审）

| 用例 | 断言 | 结果 |
| --- | --- | --- |
| CFL-1 | 首层 `div` 0 继承几何、`padding = 0`；撤销一次整体移除 | PASS |
| CFL-2 | 步骤条不在 `.canvas-area` 内；舞台宽度 > 可用画布宽度 80%；区域名、空态与 3 个快捷按钮可见 | PASS |
| CFL-3 | 作用域第 4 步 current；整页空单元格第 2 步 current；next 动作正确 | PASS |
| CFL-4 | 菜单 `overflowY:auto`、`maxHeight <= innerHeight`；全部菜单项在 DOM；Escape 关闭 | PASS |
| CFL-5 | 空单元格双击表达式编辑器；锁定表格双击只选中、不进作用域 | PASS |
| CFL-6 | 单元格 → `div` 进入；返回上级；退出整页 | PASS |
| CFL-7 | `div` 作用域同级添加两个区块；再加 `div` 被拒绝 | PASS |
| CFL-8 | 菜单 ArrowDown 焦点移动；舞台直接子节点 Enter 进入容器 | PASS |
| CFL-9 | 700×600：画布宽度 ≥ 400px、属性台在画布下方、无页面横向溢出；舞台宽度 ≥ 400px、空态可见 | PASS |

### 4.2 700×600 可观察结果

`700-cfl9-fixed.png` 人工核对：素材台约 132px 且页签换行可读；画布/舞台占据主要宽度；步骤条全宽、文案完整；属性台下沉到画布下方；空态标题、说明与三个快捷按钮完整可见；无横向溢出。

## 5. 固定测试模板

普通表格 A（2×2）：空单元格 `(0,0)`、已有文本 `(0,1)`、已有 `div`（内含可进入区块与锁定区块）`(1,0)`、合并从属格 `(1,1)`；独立表格 B 设 `options.locked = true`。未写 `cell.locked`。模板由脚本通过 `print-designer.template` 注入，完整 JSON 与上一轮相同，不再重复。

## 6. 偏差与未覆盖

1. **画布内部滚动**：100% 缩放下纸张宽于窄视口，`.canvas-area` 内部可滚动与原型 `canvas-scroll{overflow:auto}` 一致；CFL-9 断言页面/外壳无横向布局溢出，并额外断言画布宽度、属性台下移与舞台可读。
2. **已有 `div` 的菜单原因**：嵌套子节点会覆盖单元格右键命中，浏览器脚本改验证属性台等价入口的禁用与原因；菜单项原因映射由 `scope-reasons` 与 `scope-panel` 单元测试覆盖。
3. **嵌套表格普通单元格分支**：保留代码分支，未加浏览器用例（fixture 中嵌套表格在单元格内渲染为静态空表，无法命中其 `td`）。
