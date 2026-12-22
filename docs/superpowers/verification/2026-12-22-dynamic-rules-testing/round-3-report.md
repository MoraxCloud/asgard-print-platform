# Round 3：渲染管线集成测试报告（绑定 → 分页 → 出纸 HTML）

> 执行者：独立探针（单代理，Orca worker `task_cec1a3cda00b`）
> 仓库：`/Users/worm/worm/worm-print-platform`（master，当前工作区）
> 被测链路：`bindData` → `paginate` → `generateHtml` / `renderFinalPages` / `composeMultiPageDocument`
> 对照文档：`docs/guide/12-logic-engine.md`
> 约束：只新增临时探针文件，未修改任何源码、未安装依赖、未提交；探针运行后已删除

## 1. 第一步：既有集成测试基线

命令（仓库根目录）：

```bash
npm test -w @worm-print-platform/core -- src/render/data-binder.dynamic.test.ts src/render/data-binder.test.ts src/render/html-generator.dynamic.test.ts src/render/html-generator.test.ts src/render/dynamic-layout.test.ts src/render/dynamic-rules.test.ts src/render/dynamic-rules.business.test.ts
```

| 项 | 值 |
| --- | --- |
| 前置 i18n 校验 | 通过，1165 个键（含三语 parity） |
| 测试文件 | 7 通过 / 0 失败 |
| 用例 | 269 通过 / 0 失败 / 0 跳过 |
| 耗时 | 总 1.05s（tests 183ms，transform 763ms，collect 2.64s） |

结论：基线全绿，可以进入第二步。

## 2. 第二步：独立集成探针摘要

探针文件：`packages/core/src/render/dynamic-rules.integration.probe.test.ts`（运行后已删除）
命令：`cd packages/core && npx vitest run src/render/dynamic-rules.integration.probe.test.ts`

| 项 | 值 |
| --- | --- |
| `it()` 用例 | 18（I1×2、I2×2、I3×2、I4×2、I5×1、I6×1、I7×2、I8×3、I9×1、I10×1、X1×1） |
| 通过 | 17 |
| 失败 | 1（X1，额外发现的 BUG，见第 4 节） |
| 耗时 | 总 878ms（tests 44ms） |

说明：I1–I10 全部按文档验收描述断言具体产物（HTML 片段、行数据、分页结果），全部通过；X1 是探针过程中发现的额外缺陷，按「期望行为」断言后失败，失败即证据。

## 3. I1–I10 逐项结果

### I1 文档示例：dynamic fontSize + rules 标红加粗

- 场景：文本元素 `dynamic:{fontSize:"amount < 0 ? 14 : 12"}` + `rules:[{when:{field:'amount',op:'lt',value:0}, set:{color:'#dc2626',fontWeight:'bold'}, stopOnMatch:true}]`。
- 断言：amount=-30 时最终 HTML 同时含 `font-size:14pt`、`font-weight:bold`、`color:#dc2626`；amount=100 时为 `font-size:12pt`，不含 `#dc2626`、不含内联 `font-weight:bold`（基础 CSS 中是带空格的 `font-weight: bold;`，已区分）。
- 实际产物（-30）：
  ```html
  <div class="print-element" style="position:absolute;left:0mm;top:10mm;width:80mm;height:10mm;font-size:14pt;font-weight:bold;color:#dc2626;" data-element-id="amount-text">金额</div>
  ```
  实际产物（100）：`style="...;font-size:12pt;"`，无颜色与字重声明。
- 结论：通过，与文档第 49 行验收描述一致。

### I2 文档汇总断言：隐藏负数行 100 / 只隐藏负数单元格 70

- 场景：真实表格模板（表头 + 数据行 + `summary` 行 `{SUM(amount)}`），数据 `[{amount:-30},{amount:100}]`。
- 断言与产物：
  - 行规则 `visible:false` 隐藏负数行：`_renderRows` 只剩表头 + 1 条数据行；`_summaryRows` 为 `[["合计","","100"]]`；最终 HTML 汇总行 `<td ...>100</td>`。
  - 单元格规则 `visible:false` 只隐藏负数格：2 条数据行都在；`_summaryRows` 为 `[["合计","","70"]]`；最终 HTML 汇总行 `<td ...>70</td>`。
- 补充事实：`paginate` 会把 summary/subtotal/footer 行从 `_renderRows` 中抽离写回（`pagination-engine.ts:1148-1166`），汇总行只在出纸时按 `section.summary` 注入；绑定结果里要读 `_summaryRows` 才能看到汇总模板。
- 结论：通过，100 / 70 与文档第 44、49 行完全一致。

### I3 行上下文 `$rowIndex` / `$rowCount` / `$isFirst` / `$isLast`

- 场景：3 条明细，数据行规则分别用四个变量控制下划线、加粗、隔行底色、斜体。
- 断言：表头行不产生任何行上下文样式；第一条数据行 `$rowIndex=0`、`$isFirst=true`、`$rowCount=3`；第二条 `$rowIndex=1` 命中隔行底色；第三条 `$isLast=true` 加粗。
- 实际分页：`{elementId:"tbl3",type:"table-slice",startRow:0,endRow:4,...}`；HTML 中第二行 `style="font-style:italic;background-color:#f8fafc;..."`，且 `background-color:#f8fafc` 全文只出现 1 次。
- 另一用例：先隐藏 `$rowIndex===0` 的行，再隔行着色，剩下两条中原 index=1 的行仍有底色、原 index=2 的行没有——`$rowIndex` 按原始明细计数，不因隐藏而重排。
- 结论：通过；行号从 0 起、表头不计入、按原始明细计数。

### I4 顺序与短路

- 场景：同一元素两条规则都写 `color`。
- 断言：第二条带 `stopOnMatch:true` 时最终 `color:#111111`，HTML 不含 `#222222`；去掉 `stopOnMatch` 时最终 `color:#222222`，HTML 不含 `#111111`。
- 结论：通过，顺序执行、命中即停、后写覆盖的语义都成立。

### I5 dynamic 与 rules 同 key

- 场景：元素设计几何 `top:10,width:20`，`dynamic:{top:'30',width:'40'}`，规则再 `set:{width:50}`。
- 断言：绑定后 `top=30`、`width=50`（rules 后写覆盖 dynamic）；入参模板仍是 `top:10,width:20`（深拷贝不污染）。
- 实际 `_dynamicLayout.originals.t5`：
  ```json
  {"left":0,"top":30,"width":50,"height":10,"fixed":false,"repeat":false,"type":"text","marginTop":0,"marginRight":0,"marginBottom":0,"marginLeft":0}
  ```
- 结论：通过；但 `originals` 记录的是**求值后的几何**（30/50），不是设计稿几何（10/20）。字段名有歧义、文档未说明，记为 DOC-GAP。

### I6 `_dynamicDiagnostics` 结构与可定位性

- 场景：非法键、类型错误、绑定阶段使用页码变量、同元素两条规则同类错误。
- 实际诊断：
  ```json
  [{"code":"DYNAMIC_EVAL_FAILED","elementId":"bad-key","message":"非法动态属性：nope"},
   {"code":"DYNAMIC_EVAL_FAILED","elementId":"bad-type","message":"属性类型错误：width 需要 number"},
   {"code":"DYNAMIC_EVAL_FAILED","elementId":"page-var","message":"页码条件不允许修改属性：visible"},
   {"code":"DYNAMIC_EVAL_FAILED","elementId":"multi-rule","message":"不安全的颜色值：color=bad;color"},
   {"code":"DYNAMIC_EVAL_FAILED","elementId":"multi-rule","message":"不安全的颜色值：color=bad;color"}]
  ```
- 断言：每条诊断的键严格为 `code` / `elementId` / `message`；同一元素两条规则报错文案完全相同。
- 结论：通过（结构符合），但**无法定位到具体规则**：没有 ruleId、规则序号或 set 键名。单规则元素可靠 `elementId` 定位，多规则元素只能逐条禁用排查。

### I7 页眉/页脚 `printOn` 与两阶段页码

- 场景：A4 三页文档（页眉/页脚各 10mm），页眉含 `firstPage` / `lastPage` / `oddPages` / `evenPages` / 每页常显 / 引用 `pageIndex===totalPages` 的规则元素；页脚含 `firstPage` / `lastPage`；正文另有一个用页码改 `visible` 的流式元素。
- 断言（逐页）：
  - 第 1 页：首页页眉、奇数页眉、首页页脚可见；末页页眉、偶数页眉、末页页脚不可见。
  - 第 2 页：偶数页眉可见；奇数页眉、首页页眉、末页页眉不可见。
  - 第 3 页：末页页眉、奇数页眉、末页页脚可见；偶数页眉不可见。
  - 引用页码的规则只在末页生效：第 1、2 页无 `#2563eb`，第 3 页 `style="...;color:#2563eb;"`。
- 几何核对：`generateHtml` 前后 `bound.elements` 的 id/top/left/width/height 快照逐字相同；再次 `paginate` 结果与首次 `toEqual`；12 个正文元素每个恰好落在 1 页。
- 作用域核对：流式正文元素 `bad-flow` 用页码改 `visible` 被拒绝并进诊断，`_postLayoutRules` 为空；页眉元素 `h-rule` 的 `_postLayoutRules` 长度为 1（延迟到最终页趟）。
- 结论：通过；`printOn` 按 1 基页码、正文几何不受最终趟规则影响。

### I8 多页模板 `dynamic.visible`

- 场景：封面页 `dynamic:{visible:'hasCover'}`、正文页、条款页 `rules:[{when:{field:'withTerms',op:'eq',value:false}, set:{visible:false}}]`。
- 断言：`isPageTemplateVisible` 对两页分别为 false/true、false/true；`normalizeTemplate({pages})` 返回 3 页；两页都隐藏时 `composeMultiPageDocument` 只出正文 1 页且 HTML 不含封面/条款内容；两页都显示时 `pageCount=3`、`pageLayouts=0,1,2`，三种内容都在 HTML 中。
- 结论：通过。

### I9 单边边框

- 场景：文本元素规则 `set:{'borders.left.color':'#ff0000'}`。
- 断言：`options.borders` 等于 `{left:{width:0.75, style:'solid', color:'#ff0000'}}`（兄弟默认值补齐）；最终 HTML 含 `border-left:0.75pt solid #ff0000`。
- 结论：通过。

### I10 安全：规则写入危险值

- 场景：规则写入 `color:'red;background:url(x)'`、dynamic 写入同样颜色、规则写入 `src:'javascript:alert(1)'`。
- 断言：两个颜色元素保留原 `#000000`，图片保留 `safe.png`；诊断 3 条（2 条颜色 + 1 条资源地址）；最终 HTML 不含 `background:url(x)`、不含 `javascript:`。
- 实际诊断：
  ```json
  ["不安全的颜色值：color=red;background:url(x)","不安全的颜色值：color=red;background:url(x)","不安全的资源地址：src"]
  ```
- 结论：通过；危险值未进入 HTML，但会原样出现在诊断文案里（见 USABILITY）。

## 4. 发现清单

| ID | 分类 | 严重级别 | 证据 | 描述 |
| --- | --- | --- | --- | --- |
| R3-BUG-01 | BUG | 中 | `pagination-engine.ts:1146,1168`；`types.ts:371`；X1 用例 | `MeasuredElement.measuredRowHeights` 在类型上是可选字段，但表格分页用 `const rowCount = Math.min(bodyRows.length, bodyHeights.length)` 计算行数：只给 `measuredHeight`、不给 `measuredRowHeights` 时 `rowCount=0`，分页输出 `startRow=0,endRow=0`，最终 HTML `<tbody>` 为空——整张表静默消失，无告警无兜底。真实管线（`print/measure.ts`、export-pdf/ofd）总会提供该字段，故主要影响直接调用 `paginate` 的自定义宿主/测试。期望：按设计行高兜底或抛出明确错误。 |
| R3-DOC-01 | DOC-GAP | 低 | `data-binder.ts:85-92,104-118`；I5 用例 | `_dynamicLayout.originals` 记录的是 dynamic + rules 求值**之后**的几何（top=30、width=50），不是设计稿原始值（10/20）。字段名 `originals` 与直觉相反，文档（`12-logic-engine.md`）完全未提该字段。 |
| R3-DOC-02 | DOC-GAP | 中 | `docs/guide/12-logic-engine.md:49,53`；I2/X1 用例 | 文档只给设计器操作与 options JSON，没有「bindData → paginate → generateHtml」的最小端到端示例，也没说明表格分页依赖实测行高、汇总行会从 `_renderRows` 抽离到 `_summaryRows`。照文档拼管线会得到空表或看不到汇总模板。 |
| R3-USE-01 | USABILITY | 中 | I6 用例；`data-binder.ts:100-102`；`types.ts:61-65` | 诊断只有 `{code, elementId, message}`，没有 ruleId、规则序号或 set 键名。同一元素上两条规则产生完全相同的报错文案，无法区分是哪条规则出错（Round 2 USE-02 在集成链路上复现）。 |
| R3-USE-02 | USABILITY | 低 | I10 用例 | 安全诊断把原始危险值拼进 message（`color=red;background:url(x)`）。这既是有用的排错信息，也意味着宿主若直接展示/上报诊断，会把注入载荷带出；没有单独的「原始值」字段可供转义处理。 |
| R3-USE-03 | USABILITY | 低 | `pagination-engine.ts:1166`（代码观察，未单独验证） | `paginate` 原地改写绑定模板：`opts._renderRows = bodyRows`（抽走 summary/subtotal/footer）。分页后同一个 `bound` 再被检查或二次分页时，看到的已不是绑定时的完整行集合。 |

## 5. 单人使用观察

- **从最终 HTML 反查规则**：单元素单规则时可行——`data-element-id` + 行内样式（如 `font-size:14pt;font-weight:bold;color:#dc2626`）能直接对上 `dynamic`/`rules`。同一属性被多条规则写时，HTML 只剩最终值，必须回到诊断或逐条禁用；诊断本身也没有规则定位（R3-USE-01）。
- **诊断是否足够**：够定位「哪个元素、哪类错误」（非法属性、类型错误、页码作用域错误、不安全值），不够定位「哪条规则、哪个 set 键」。错误文案是中文自然语言，没有稳定错误码之外的分类字段。
- **跑一次真实出纸要多少命令**：没有单独 CLI，必须自己组装 `bindData → paginate → generateHtml` 三步；探针一条 `npx vitest run` 即可跑，但写探针前必须先读源码才知道表格分页要 `measuredRowHeights`、汇总要读 `_summaryRows`。设计器路径可一键预览，但从模板 JSON 到 HTML 的最小脚本没有文档示例（R3-DOC-02）。
- **必须读源码才能理解的默认值/顺序/作用域**：
  1. 表格分页必须给 `measuredRowHeights`，否则整表输出为空且无提示（R3-BUG-01）；
  2. `$rowIndex` 从 0 起、表头不计入、隐藏行不重排（文档只写了「从零开始」「按原始明细」）；
  3. `_dynamicLayout.originals` 是求值后的几何（R3-DOC-01）；
  4. `paginate` 会原地改写 `_renderRows`，汇总行在 `_summaryRows`；
  5. `printOn` / 页码规则用 1 基页码，且只有页眉/页脚/fixed/repeat 才能按页改 `visible`；
  6. `dynamic` 的值是表达式，`rules.set` 默认字面量、以 `=` 开头才求值；
  7. 汇总只聚合「可见行」：隐藏行会剔除，隐藏单元格不会（I2 的 100 / 70 正是这两种口径）。

## 6. 结论

- I1–I10 在真实绑定、分页、出纸 HTML 链路上全部通过，文档第 44、49 行的验收描述（负数红色粗体 14pt、正数 12pt、汇总 100/70、行上下文、printOn 两阶段、多页模板、单边边框、安全拦截）均可复现。
- 未发现动态规则语义在集成层的新增错乱；Round 2 的单元级语义问题（诊断无规则定位等）在集成链路上同样存在。
- 新增 1 个集成层 BUG：缺 `measuredRowHeights` 时表格静默变空（R3-BUG-01），建议至少加兜底或显式报错；另有 2 条文档缺口与 3 条易用性问题。
- 全程只新增临时探针文件并已删除，`git status --porcelain` 为空；未修改源码、未提交、未推送。
