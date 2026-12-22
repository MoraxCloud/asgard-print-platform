# 动态规则引擎综合测试报告

- 仓库：`worm-print-platform`，分支 `master`，基线提交 `02a709f`（2026-12-22）
- 测试对象：声明式逻辑引擎（`dynamic` 表达式 + `rules` 规则），覆盖 core 引擎、canvas 设计器外壳、contract 契约、渲染管线
- 委托方式：Orca orchestration → OpenCode worker（`opencode2`），4 轮顺序执行，每轮由控制端独立验收后进入下一轮
- 证据目录：`.superpowers/sdd/dynamic-rules-testing/`（`round-1..4-report.md` + 本轮报告）

## 一、总结论

1. **基线稳定**：既有自动化测试 39 + 269 用例全部通过，无跳过、无 flaky。
2. **主链路可用**：文档 `docs/guide/12-logic-engine.md` 的验收场景在真实 `bindData → paginate → generateHtml` 链路上逐一复现（负数红色粗体 14pt、正数 12pt、隐藏行汇总 100、隐藏单元格汇总 70、行上下文、`printOn` 两阶段、多页模板、单边边框）。
3. **安全面通过**：未发现原型污染或表达式逃逸；颜色/CSS/URL 注入均被拦截，危险值不进入最终 HTML。
4. **主要问题集中在语义歧义与诊断质量**：跨 4 轮去重后共 7 条 BUG 级问题（6 条规则引擎自身 + 1 条分页集成）、8 条文档缺口、约 19 条易用性问题。没有崩溃或数据破坏类缺陷。
5. **单人使用最大的摩擦**：多规则报错无法定位到具体规则；文档缺运算符表、单位说明和端到端最小示例。

## 二、四轮测试总览

| 轮次 | 类型 | 执行内容 | 用例规模 | 结果 |
| --- | --- | --- | --- | --- |
| R1 | 基线回归 | demos HTML 实测 + core/contract/canvas 既有套件 | 39 | 全绿 |
| R2 | 单元对抗 | 独立探针覆盖 A–H 八组语义/边界/安全 | 41 组 / 373 断言 | 5 BUG、6 DOC-GAP、16 USABILITY |
| R3 | 集成 | 7 个既有集成文件 + 端到端探针 I1–I10 | 269 + 18 | 基线全绿；探针 17/18（1 BUG、2 DOC-GAP、3 USABILITY） |
| R4 | 可用性走查 | 契约校验探针 + 预设实测 + 文档/三语文案 | 25 + 31 | 契约：拦得住 12 / 漏网 6 / 误杀 0；收敛出 P0 3、P1 16、P2 21 |

每轮控制端（我）的独立复核：
- R1：复跑 core 10、contract 7、canvas 15，全部通过；`git status` 干净。
- R2：逐条核对源码，BUG-01/02/03/04 在 `dynamic-rules.ts` 对应行号成立；BUG-05 在 `parser.ts:180-199` + `evaluator.ts:134-143` 成立。
- R3：R3-BUG-01 在 `pagination-engine.ts:1146,1168`（`Math.min(bodyRows.length, bodyHeights.length)`）与 `types.ts:371`（可选字段）成立。
- R4：契约上限常量双份维护（`packages/contract/src/schema/element.ts:7-8`）、设计器始终取 `designData[0]`（`packages/canvas/src/shell/elements.ts:582`）等关键证据抽查成立。

四轮结束后 `git status --porcelain` 均为空；所有临时探针文件均已删除；未修改任何源码。

## 三、BUG 级发现（7 条）

| ID | 严重度 | 位置 | 描述 |
| --- | --- | --- | --- |
| BUG-01 | 中 | `packages/core/src/render/dynamic-rules.ts:360-366` | `looseEquals` 对同类型非空值退化为 `String()` 比较：任意两个普通对象都相等（`{a:1} eq {b:2}` → true），数组按逗号串比较（`[1,2] eq ["1","2"]` → true），等值规则会静默误命中 |
| BUG-02 | 低 | `dynamic-rules.ts:403-404` | `in/notIn` 在 `value` 非数组时同为 false，不互补；配置写错（如逗号字符串）时静默不命中且无报错；契约层同样放行 |
| BUG-03 | 中 | `dynamic-rules.ts:488,504` | 表格行/单元格作用域对 `visible` 跳过值校验：`visible:'no'` 会作为字符串真值写入补丁，与其他属性的严格校验不一致 |
| BUG-04 | 中 | `dynamic-rules.ts:158-167` | 调用方传入 `extraAllowedKeys` 时，不再查询插件 `optionMeta`；注释声称二者都支持，实际互斥 |
| BUG-05 | 低（跨模块） | `packages/core/src/parser.ts:180-199`、`evaluator.ts:134-143` | 计算下标不求值：`a[i]` 取的是 `a['i']` 而不是 `a[context.i]`；规则表达式条件同样受影响 |
| R3-BUG-01 | 中 | `packages/core/src/render/pagination-engine.ts:1146,1168`；`types.ts:371` | `measuredRowHeights` 是可选字段，但缺失时表格分页行数为 0，最终输出空 `<tbody>`，整表静默消失，无告警无兜底 |
| R4-BUG-01 | 中 | `packages/canvas/src/shell/rule-defaults.ts:164-165,190`；`dynamic-editor.ts:458` | 「+ 自定义」不是空白规则：表格作用域下 custom 预设的 set 退化为 `{visible:false}`，点一次即隐藏整表 |

## 四、文档缺口（8 条去重）

| ID | 来源 | 描述 |
| --- | --- | --- |
| DOC-01 | R2 | `eq` 不做数值强制，而 `gt/gte/lt/lte` 走 `Number()`；文档未说明两套类型语义并存 |
| DOC-02 | R2 | 「条件树最多 5 层」含叶子：4 层组 + 叶子通过，5 层组 + 叶子即抛错；两处入口文案不一致 |
| DOC-03 | R2 | `empty` 未定义：空白串、`0`、`false`、`{}` 都算非空 |
| DOC-04 | R2/R4 | `evaluateDynamicRules` 与契约层都不做键/值校验，只有 `resolveElementLogic`/`evaluateScopedDynamicPatches` 才校验，职责未声明 |
| DOC-05 | R2 | `printOn`/页码变量使用 1 基页码未声明；传 0 基时 `firstPage` 永不命中且第 1 页被判为偶数页 |
| DOC-06 | R2 | 颜色正则接受无效的 5/7 位十六进制与空串；未知键静默通过 |
| R3-DOC-01 | R3 | `_dynamicLayout.originals` 记录的是规则求值后的几何，不是设计稿原始值；字段名有歧义且文档未提 |
| R3-DOC-02 | R3/R4 | `docs/guide/12-logic-engine.md` 没有端到端最小示例（import、完整模板、`measuredRowHeights`、`_summaryRows` 均缺），照文档拼不出可用管线 |

R4 新增的细节缺口（并入上述 DOC-02/04 与 P1 项）：运算符清单与值类型表、目标值单位（mm/pt）、各作用域可写目标矩阵、嵌套条件组只读、`dynamic` 与 `rules` 两入口语义差异、`_dynamicDiagnostics` 字段与画布错误徽标。另有 R4-DOC-01：文档第 5 行说预览只用首条数据，第 49 行又要求「两条数据分别预览」，与实现（始终 `designData[0]`）矛盾。

## 五、易用性发现（去重摘要，完整 46 条见 R2/R4）

高优先级：
- 非法 `when`（undefined/数字/null/`{}`）抛原始英文 TypeError，无规则序号（R2 USE-01）。
- 规则错误只有消息字符串，没有 `ruleId`/规则序号/set 键名；`_dynamicDiagnostics` 也只到 `elementId`（R2 USE-02、R3-USE-01）。
- `contains/startsWith/endsWith` 缺省比较值时恒真（R2 USE-03）。
- 比较运算在缺失/NaN 时四项全 false，`lt` 与 `gte` 不互补（R2 USE-04）。
- 页码规则只要一个键非法，整条规则被丢弃，合法键也不生效（R2 USE-07）。
- 表达式条件缺失字段抛错，而结构化条件返回 false（R2 USE-16）。
- 契约报错中英混杂，`when` 的多种错误塌缩为同一句 `Invalid input`（R4）。
- 运行期规则错误硬编码中文，en/th 宿主无法本地化（R4）。

其他：语法错误大多不带位置；`=` 开头的字面量无转义；空条件组 and=true/or=false；`fontWeight:700` 被拒；CSS 变量 `var(--brand)` 被拒；MATCH 被拒与不匹配不可区分；`applyDynamicPatchValue` 静默丢弃未知路径且原地修改；`dynamic:{}` 返回副本；诊断文案携带原始危险值；`paginate` 原地改写 `_renderRows`；预设覆盖缺口（图片无 `src`、mediaCell 无 fallback 等）。

## 六、安全结论

- 原型链路径（`__proto__`/`constructor`/`prototype`）在结构化条件与表达式两层均被拦截；`({}).polluted` 保持 undefined。
- 危险 CSS/URL 注入值被拒绝，未进入最终 HTML。
- 唯一相关的非安全问题：诊断文案会原样携带危险载荷（R3-USE-02），宿主展示前需转义。

## 七、覆盖范围与局限

已覆盖：引擎全部导出函数、条件运算、条件组、表达式沙箱、安全路径/值校验、规则聚合、表格行/单元格作用域、元素级入口、绑定/分页/出纸集成、多页模板、`printOn`、契约校验、预设输出、三语文案。

未覆盖（建议后续补）：
- 设计器真实浏览器交互（属性台点选、拖拽、错误徽标视觉）仅做了结构/单元级审查。
- 完整分页回归矩阵（`npm run test:pagination`）与 PDF/OFD 导出实验室（`npm run export:lab`）未在本轮执行。
- 全部 10 类插件元素与 Vue3 门面。
- 性能/超大数据量（规则数量 50、行数上千）压测。

## 八、结论

规则引擎的核心语义、安全防护与集成链路均达到可用标准，文档中的验收场景全部可复现。当前风险不在「能不能用」，而在「用错时能不能被发现」：对象等值误判、`visible` 绕过校验、缺行高整表消失都会静默出错；多规则排错缺乏定位信息。建议按《综合改进报告》的 P0 → P1 顺序处理，并优先补文档的运算符表、单位表与端到端示例。
