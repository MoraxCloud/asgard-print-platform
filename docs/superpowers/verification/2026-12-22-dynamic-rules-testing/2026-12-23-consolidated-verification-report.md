# 动态规则引擎测试报告综合验证（合并版）

- 被合并的 6 份报告：`round-1..4-report.md`、`final-test-report.md`、`final-improvement-report.md`
- 验证日期：2026-12-23；基线：`master` @ `03ee0c8`（报告归档提交，涵盖被测代码 `02a709f` 之后仅文档/记忆变更）
- 验证方式：逐条对照当前源码做静态复核 + 运行期复核（安装依赖后跑 core/contract 定向测试与分页测试，并用临时探针复现 BUG，见第六节）；R1 的 demos HTML 实测未跑（需要 Playwright + Vite，且本机 Node 18 不满足 Playwright 的 Node ≥ 20）

## 一、总结论

1. 六份报告互不矛盾：R1 基线、R2 单元对抗、R3 集成、R4 可用性，两份 final 是四轮结果（含 R1 总览）的去重归纳。
2. 报告中 7 条 BUG 级结论，我逐条对照当前源码抽验，**全部仍然成立**，未被后续提交修复。
3. 报告的最大价值不在 BUG 数量，而在结论「能跑、安全，但用错时难以被发现」：静默错误 3 处（对象等值、`visible` 绕过校验、缺行高整表消失）是真正的风险点。
4. 局限：Playwright 相关的实测（R1 demos、render 服务分页集成、`export:lab`、真实浏览器交互）本机无法运行（Node 18 < Playwright 要求的 20）；这些结论只能信原报告并结合源码抽验。

## 二、我对关键结论的独立复核（静态）

| 结论 | 源码证据（当前 HEAD） | 复核结果 |
| --- | --- | --- |
| BUG-01 任意两对象 `eq` 为 true | `packages/core/src/render/dynamic-rules.ts:361-366`：同类型非空值走 `String(a) === String(b)` | 成立：两对象都变 `[object Object]`；数组按逗号串比较 |
| BUG-02 `in/notIn` 非数组双 false | `dynamic-rules.ts:403-404`：`Array.isArray(expected) && ...` | 成立：非数组时两者均为 false，不互补 |
| BUG-03 表格行/格 `visible` 跳过值校验 | `dynamic-rules.ts:488,504`：`if (k !== 'visible') assertDynamicOptionValue(...)` | 成立：两处特判仍在，字符串 `'no'` 会原样入补丁 |
| BUG-04 `extraAllowedKeys` 与插件键互斥 | `dynamic-rules.ts:158-167`：先 `return extraAllowedKeys.has(key)`，插件 `optionMeta` 分支不可达 | 成立：确实是「覆盖」而非「并集」 |
| BUG-05 `a[i]` 不求值下标 | `parser.ts:180-199` 把下标名静态写入 `property`；`evaluator.ts:134-143` 直接 `obj[property]` | 成立：计算下标只取字面标识符名，求值器无二次求值 |
| R3-BUG-01 缺 `measuredRowHeights` 整表消失 | `pagination-engine.ts:1146,1168`：`?? []` 后 `Math.min(bodyRows.length, bodyHeights.length)`；`render/types.ts:371` 该字段可选 | 成立：缺失时 `rowCount=0`，静默输出空表体 |
| R4-BUG-01 表格「+ 自定义」默认隐藏整表 | `canvas/src/shell/rule-defaults.ts:164-165,190`：table 作用域 `emphasis` 退化为 `{visible:false}` | 成立：table 目标只有 visible/width，`backgroundColor`、`opacity` 均不支持 |
| 契约上限常量双份维护 | `packages/contract/src/schema/element.ts:7-8` 自行定义 50/5；core `dynamic-rules.ts:28-29` 另有一份 | 成立：值一致但存在漂移风险 |
| 设计器预览只用首条数据 | `canvas/src/shell/elements.ts:582` 等多处 `designData?.[0] ?? DEFAULT_DEMO_DATA` | 成立：与文档「用两条数据分别预览」确实矛盾 |

补充观察：

- 契约与 core 的深度上限语义（`element.ts:77` 的 `depth >= MAX` 构图 vs `dynamic-rules.ts:374` 的 `depth > MAX` 求值）经推算结果一致（均为 4 层组 + 叶子），不算新缺陷。
- 新发现一处契约与运行时不一致：契约 `conditions` 数组要求 `.min(1)`（`element.ts:86`），而 core 允许空条件组并给出真空真值（and=true / or=false，R2 USE-14）。即空组在契约层被拒、在直接调用 core 时被接受，文档未说明。归入 P2（语义一致性）。

## 三、合并去重后的问题清单

### P0（会静默出错或误导，建议先修）

1. 缺 `measuredRowHeights` 时表格整块静默消失（R3-BUG-01）。
2. 表格行/格 `visible` 绕过类型与范围校验（BUG-03）。
3. 普通对象/数组等值误判（BUG-01）。
4. （可选并入）`in/notIn` 非数组静默不命中（BUG-02）。

### P1（排错与语义一致性）

- 规则错误无 `ruleId`/序号/键名；契约 `when` 错误塌缩为 `Invalid input`（USE-02、R3-USE-01、R4）。
- 非法 `when` 抛原始英文 TypeError（USE-01）。
- `contains/startsWith/endsWith` 缺省值恒真（USE-03）；比较运算在 NaN/缺失时四项全 false（USE-04）；表达式缺失字段抛错而结构化条件返回 false（USE-16）。
- 页码规则一键非法整条丢弃（USE-07）。
- `extraAllowedKeys` 与插件键互斥、`a[i]` 不求值（BUG-04/05）。
- 文档缺运算符表、单位表、作用域目标矩阵与端到端最小示例（DOC-01..06、R3-DOC-01/02、R4-DOC-01..08）。
- 运行期错误硬编码中文，无法本地化（R4）。
- 契约 `set` 值不做类型/范围校验，错误拖到渲染期（R4 5a-5c）。

### P2（体验打磨）

R4 汇总 21 条，重点：契约中英混杂、`empty` 语义未定义、`var(--brand)` 被拒、`fontWeight:700` 被拒、诊断携带危险原始值、`paginate` 原地改写 `_renderRows`、预设覆盖缺口、设计态 stripe 恒未命中。

## 四、与原报告不同的地方

无被推翻的结论。六份报告中可静态验证的断言均与当前源码一致；未发现夸大或过时之处。复核时新增一处原报告未记录的差异：契约拒绝空条件组（`.min(1)`）而 core 接受（真空真值）。边界说明：R1 的 39 个用例、R3 的 269 个既有用例等运行期数字本次未能复跑，属于「未独立验证」而非「被推翻」。

## 五、建议

1. 按《综合改进报告》批次执行：B1 修 P0（含回归：core 全量、`test:pagination`、`test:table-compat`）→ B2 诊断结构 → B3 文档与契约 → B4 设计器预设。
2. 修复 P0-2（`visible` 校验）前先确认存量模板是否依赖字符串真值；这是唯一会从「静默生效」变「报错」的兼容性变化。
3. 补一个聚合脚本 `test:dynamic-rules:all`，并把 `demos/dynamic-rules/test-results/` 从 Git 跟踪中移除（R1 已发现跑完即脏）。

## 六、运行期验证（2026-12-23，本机 Linux / Node 18.20.4）

依赖通过 `npm install` 安装（824 个包，45s；`package-lock.json` 的改动已还原）。结果：

| 项 | 命令 | 结果 |
| --- | --- | --- |
| core 规则测试 | `npx vitest run src/render/dynamic-rules-engine.test.ts src/render/dynamic-rules.test.ts src/render/dynamic-rules.business.test.ts src/render/expression-eval.test.ts tests/logical-expression.test.ts` | 5 文件 / **143 用例全部通过** |
| contract 规则测试 | `npx vitest run src/__tests__/dynamic-rules.test.ts src/__tests__/kinds-dynamic.test.ts` | 2 文件 / **14 用例全部通过** |
| core 分页 | `npm run test:pagination -w @worm-print-platform/core` | 10 文件 / **257 用例全部通过** |
| render 服务分页集成 | `npm run test:pagination -w @worm-print-platform/render` | **无法运行**：Playwright 在 Node 18 下直接退出（要求 Node ≥ 20），非代码失败 |
| BUG 复现探针 | 临时文件 `packages/core/src/render/__verify-probe.test.ts`（已删除） | 6 条断言全部命中 BUG 行为 |

探针实测（全部通过，即「BUG 确实存在」）：

1. `{a:1} eq {b:2}` → **true**；`[1,2] eq ["1","2"]` → **true**（BUG-01）。
2. `in` / `notIn` 对 `value:'A,B'` 均返回 **false**（BUG-02）。
3. 表格作用域 `visible:"'no'"` → 补丁为字符串 `'no'`，**无错误**（BUG-03）。
4. `a[i]`（`a={i:1,x:2}`、`i='x'`）→ **1**，而非 2（BUG-05）。
5. 表格只给 `measuredHeight`、不给 `measuredRowHeights` → 分页切片 `startRow:0,endRow:0`（R3-BUG-01）。

重要推论：**既有 143 + 14 + 257 个用例全绿，却一个都没覆盖上述 BUG**，说明当前测试套件无法防止这些问题回归；修复时必须同时补回归用例。

说明：`vitest` 的默认 reporter 在 Node 18 下打印失败信息时会因 `Map.groupBy` 缺失而崩溃，因此契约测试改用 `--reporter=dot`；这同样是环境限制，不是测试失败。
