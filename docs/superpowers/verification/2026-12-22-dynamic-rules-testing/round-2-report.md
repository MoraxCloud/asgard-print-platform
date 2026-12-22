# Round 2：规则引擎单元语义与边界对抗测试报告

> 执行者：独立探针（单代理）
> 仓库：`/Users/worm/worm/worm-print-platform`（master，当前工作区）
> 被测：`packages/core/src/render/dynamic-rules.ts`（571 行）+ `expression-eval.ts` 依赖面
> 约束：只新增临时探针文件，未修改任何源码、未提交、未安装依赖

## 1. 探针运行摘要

| 项 | 值 |
| --- | --- |
| 探针文件 | `packages/core/src/render/dynamic-rules.probe.test.ts`（运行后已删除） |
| 命令 | `cd packages/core && npx vitest run src/render/dynamic-rules.probe.test.ts` |
| `it()` 用例组 | 41（A7 / B5 / C3 / D6 / E8 / F5 / G3 / H4） |
| 断言总数 | 373 条（A96 / B44 / C14 / D32 / E73 / F23 / G38 / H53） |
| 带期望的断言 | 320 条，全部通过 |
| 仅记录实际值的断言 | 53 条（`RECORD`） |
| 探针失败 | 0 |
| 耗时 | 631ms（其中 tests 49ms） |

说明：探针把「从源码读出的实际语义」编码为期望，因此运行层面 0 失败；下面的发现来自对这些通过用例的语义审查（每条都在探针里输出了「输入 / 期望 / 实际」）。未用 `npm test -w core`，按任务要求直接跑 vitest，避免夹带 i18n 检查。

语义发现合计：**BUG 5 条、DOC-GAP 6 条、USABILITY 16 条**（无安全逃逸，见 G 组）。

## 2. 按 A–H 分组的用例表（关键行）

### A. 叶子条件运算

| 用例 | 输入 | 期望（依据直觉/文档） | 实际 | 分类 |
| --- | --- | --- | --- | --- |
| A1 对象等值 | `{x:{a:1}}` eq `{b:2}` | false（对象内容不同） | **true**（按 `String()` 都是 `[object Object]`） | BUG-01 |
| A1 类型强制 | `1` eq `"1"`、`0` eq `"0"`、`false` eq `0` | 若称「宽松等值」则应为 true | 全部 false（typeof 不同直接 false） | DOC-01 |
| A1 特殊值 | `NaN` eq `NaN`、`-0` eq `0`、`null` eq `null`、`null` eq `undefined` | true / true / true / false | 一致；eq 与 neq 严格互补 | 正常 |
| A2 空值比较 | x=`undefined`，expected=5 | `lt`=true 或 `gte`=true（互补） | gt/gte/lt/lte **全 false** | USE-04 |
| A2 数字串 | x=`"10"`，expected=`"5"` | 按数值比较 | gt/gte=true，lt/lte=false | 正常 |
| A3 非数组 expected | x=`'A'`，expected=`'A,B'` | `notIn` 与 `in` 互补 | in=**false**、notIn=**false** | BUG-02 |
| A3 数组 | 命中 / 未命中 | true/false 互补 | 一致；`in` 用严格相等（`"1"` 不命中 `[1]`） | 正常 |
| A4 空 expected | x=`'abc'`，contains 的 expected 为 `null` / `undefined` / `''` | 缺省比较值不应全命中 | **全部 true** | USE-03 |
| A4 空 actual | x=`null`，contains 任意值 | false | false | 正常 |
| A5 空值集合 | `" "`、`0`、`false`、`{}` | 直觉上可能算「空」 | empty **全为 false**；`" "`、`[0]` 等非空 | DOC-03 |
| A6 非法字段 | `__proto__.x` / `a..b` / `constructor` / `.a` / `fn` 为函数 / 继承的 `toString` | 全部拒绝 | 全部抛「非法条件字段…」；`items.0.name` 合法 | 正常 |
| A7 未知运算符 | `op:'bogus'` / 缺省 / `'eq '` | 抛错 | 「未知条件运算符：bogus / undefined / eq 」 | 正常 |

### B. 条件组与表达式条件

| 用例 | 输入 | 期望 | 实际 | 分类 |
| --- | --- | --- | --- | --- |
| B1 空条件组 | `{logic:'and', conditions:[]}` / `or` | 应有明确定义 | and=**true**、or=**false**（真空真值） | USE-14 |
| B2 not | 组上 `not:true`（命中/未命中/嵌套） | 取反 | 一致 | 正常 |
| B3 深度 | 4 层组 + 叶子 | 通过 | true | 正常 |
| B3 深度 | **5 层组 + 叶子** | 任务直觉：5 层应通过 | 抛「规则条件嵌套深度超限（>5）」 | DOC-02 |
| B3 深度 | 6 层组 + 叶子 | 抛错 | 同上 | 正常 |
| B3 文案 | `conditionReferencesPageNumbers` 5 层 | 同一文案 | 「规则条件嵌套深度超限」（**无 `>5`**） | DOC-02 |
| B4 表达式 | `amount < 0`（amount=-30） | true | true | 正常 |
| B4 缺失字段 | `missing > 0` | 与结构化条件一致：false | **抛「未定义的标识符: missing」** | USE-16 |
| B4 函数 | CASE / IN / CONTAINS / MATCH(`a.*`) | 正常求值 | 一致 | 正常 |
| B4 MATCH | 模式 `a*b*` | 按文档「不支持多个可变重复段」→ false | false，但与「不匹配」不可区分 | USE-15 |
| B4 MATCH | `(x)+`、反向引用、65 字符模式、1025 字符输入 | 拦截 | 全部 false | 正常 |
| B5 语法错误 | `1 +` / `foo(` / 空表达式 / 未闭合字符串 | 指明位置 | 「表达式意外结束」/「字符串未闭合」（**无位置**） | USE-05 |
| B5 语法错误 | `a..b` | 指明位置 | 「位置 2: 成员访问需要属性名」 | 正常（唯一带位置） |

### C. resolveRuleSetValue 与 set 语义

| 用例 | 输入 | 期望 | 实际 | 分类 |
| --- | --- | --- | --- | --- |
| C1 字面量 | 字符串/数字/布尔/null/对象/数组 | 原样（对象数组原引用） | 一致 | 正常 |
| C2 表达式 | `=1+2`、`=amount*2`（amount=5） | 3、10 | 3、10 | 正常 |
| C2 空表达式 | `=` | 明确错误 | 「表达式意外结束」 | 正常（文案含糊） |
| C2 双等号 | `==` | 明确错误 | 「不允许赋值」 | 正常 |
| C3 转义 | `\=abc`、` =abc` | 若有转义应是 `=abc` | 原样保留 `\` 与空格 | USE-06 |
| C3 无转义 | `=abc` | 字面量 | 当表达式，抛「未定义的标识符: abc」 | USE-06 |

### D. evaluateDynamicRules 聚合语义

| 用例 | 输入 | 期望 | 实际 | 分类 |
| --- | --- | --- | --- | --- |
| D1 | 第一条 `enabled:false` | 跳过 | 只产出第二条补丁 | 正常 |
| D2 | 第一条命中且 `stopOnMatch` | 后续不执行 | 只有 r1 补丁 | 正常 |
| D3 | 同 key 两条规则 | 顺序 a→b，后者覆盖 | patches `[a,b]`，应用后为 b 值 | 正常 |
| D4 | 50 / 51 条 | 50 通过；51 报错且不执行 | 50 条 50 补丁；51 条 0 补丁 +「单元素规则数量超限（51 > 50）」 | 正常 |
| D4 文案 | 同上 vs `resolveElementLogic` | 文案一致 | 后者只有「单元素规则数量超限」（无数字） | USE-13 |
| D5 | 条件抛错的规则 + 正常规则 | 后者继续 | 后者补丁存在，错误被收集 | 正常 |
| D5 | `set:{color:'=missing', backgroundColor:'#123456'}` | 错误 + 另一键生效 | 一致 | 正常 |
| D5 | `stopOnMatch` 且 set 全失败 | 仍短路 | 后续规则未执行 | 正常（命中即停） |
| D6 | `when` 为 `undefined`、`5`、`null`、`true` | 友好诊断 | `Cannot use 'in' operator to search for 'logic' in ...` | USE-01 |
| D6 | `when: {}` | 友好诊断 | `Cannot read properties of undefined (reading 'split')` | USE-01 |
| D6 | `enabled:false` 且 `when:undefined` | 跳过不校验 | 无错误 | 正常 |
| D5/D6 定位 | 错误数组 | 应能定位规则/键 | 只有字符串消息，**没有 ruleId**（patch 项却有 `ruleId`） | USE-02 |
| D 导出契约 | 直接调用 `evaluateDynamicRules` | 是否校验目标键/值应明确 | **完全不校验**键与值（`tableRows`、非法颜色都会原样返回） | DOC-04 |

### E. resolveElementLogic 元素级入口

| 用例 | 输入 | 期望 | 实际 | 分类 |
| --- | --- | --- | --- | --- |
| E1 | 无 dynamic/rules | 原引用 | `options === source` | 正常 |
| E1 | `dynamic: {}` | 原引用 | **副本**（空对象为真值） | USE-08 |
| E2 | `id/type/tableRows/rules/a.__proto__.x/nope` | 全部拒绝 | 「非法动态属性：<key>」，未写入 | 正常 |
| E2 | 插件 `optionMeta.themeColor` | 允许 | 允许；非插件元素拒绝 | 正常 |
| E3 边界 | rotate 360、opacity 0/1 | 通过 | 通过 | 正常 |
| E3 越界 | rotate 361、opacity 2/-1、fontSize `"12"`、textAlign `middle` | 拒绝且不写入 | 一致 | 正常 |
| E3 字重 | `fontWeight: 700`（数字） | CSS 合法字重 | **拒绝：需要 string** | USE-12 |
| E4 | color `var(--brand)` | 合理用法应允许 | **拒绝：不安全的颜色值** | USE-09 |
| E4 | color 注入 / `expr(ssion)` / `javascript:` / `data:text/html` | 拒绝 | 一致 | 正常 |
| E4 | src `data:image/png;base64,...` | 允许 | 允许并写入 | 正常 |
| E5 | 页码规则 set color | 延迟到分页后 | 进入 `_postLayoutRules`，未立即写入 | 正常 |
| E5 | 页码规则 set width | 报错 | 「页码条件不允许修改属性：width」 | 正常 |
| E5 | 页码规则 set `{color, width}` | 合法键 color 仍应生效 | **整条规则被丢弃**，仅 1 条错误 | USE-07 |
| E5 | 流式 visible / 非流式 visible、printOn | 前者拒绝、后者允许 | 一致 | 正常 |
| E6 | dynamic color + rules color | rules 覆盖 | `#222222` | 正常 |
| E6 | dynamic/rule `visible:false` | `hidden === true` | 一致；后写 true 可恢复 | 正常 |
| E7 | `borders.left.color` | 补齐 width/style 默认值 | `{width:0.75, style:'solid', color}`，已有 top 保留 | 正常 |
| E8 | 32/33 层 AST | 32 通过、33 报错 | 「表达式嵌套深度超限（33 > 32）」 | 正常 |

### F. evaluateScopedDynamicPatches（表格行/单元格）

| 用例 | 输入 | 期望 | 实际 | 分类 |
| --- | --- | --- | --- | --- |
| F1 | `{foo:'1'}` | 跳过并上报 | 「非法表格动态属性：foo」 | 正常 |
| F1 | `{color: 123}`（非字符串） | 类型错误文案 | 同一句「非法表格动态属性：color」 | USE-11 |
| F2 | 行 color / 行 width / 格 fontSize / 格 width | 合法/非法 | 合法写入，非法上报 | 正常 |
| F3 | `borders.top.width`，allowBorderPaths=true/false | 允许/拒绝 | 允许并补齐 style/color；false 时上报 | 正常 |
| F4 | 格 opacity 5 | onError | 「属性值大于上限：opacity」 | 正常 |
| F4 | `visible: '"no"'` | 应类型错误或转布尔 | **patch.visible = `'no'`，无错误**（visible 被跳过校验） | BUG-03 |
| F5 | dynamic color + rules color；visible 两者 | rules 后写覆盖 | 一致 | 正常 |

### G. 安全

| 用例 | 输入 | 期望 | 实际 | 分类 |
| --- | --- | --- | --- | --- |
| G1 | `__proto__.polluted`、`constructor.prototype.x`、`a.prototype.b`、单段 `__proto__`/`constructor` | 抛「非法路径」 | 全部抛错 | 正常 |
| G1 | `a.b` | 写入或报错 | **静默丢弃** | USE-10 |
| G1 | `pagination.foo` | 键白名单应拒绝 | **直接写入** `{pagination:{foo:true}}` | USE-10 |
| G1 | 注释「不可变写入」 | 不修改入参 | target 被**原地修改** | USE-10 |
| G2 | `constructor`、`__proto__`、`a.constructor.constructor`、`a.__proto__`、`a.prototype`、`Math.constructor`、`name.constructor`、`"".constructor`、`[].constructor`、`({}).constructor`、`a["constructor"]` | 不得逃逸 | 全部被拦截（lexer/evaluator 两层） | 正常 |
| G2 | data 自带 `constructor` 函数 | 可能被取出 | lexer 直接拒绝「禁止访问: constructor」 | 正常（更严） |
| G2 | `a[i]`（a={i:1}, i='x'） | a['x'] | **a['i'] = 1**（计算下标不求值） | BUG-05 |
| G3 | 执行后 `({}).polluted` / `Object.prototype.polluted` | undefined | undefined | 正常 |

### H. 上限与常量

| 用例 | 输入 | 期望 | 实际 | 分类 |
| --- | --- | --- | --- | --- |
| H1 | 恰好 32 / 33 层 | 通过 / 报错 | 一致 | 正常 |
| H1 | 40 层括号 | 直觉上很深 | **AST 深度仍为 1**，通过（括号不入 AST） | 正常（口径为 AST） |
| H1 | 5001 层 `+` 链 | 友好报错 | 「表达式嵌套深度超限（5001 > 32）」 | 正常 |
| H2 | 六种模式 + undefined，页码 1..3 | 按 1 基 | 全部正确 | 正常 |
| H2 | pageIndex=0 | 若 0 基则 firstPage 应为 true | firstPage=false、oddPages=false、**evenPages=true** | DOC-05 |
| H3 | `borders.top.width`、`pagination.pageable`、`tablePagination.enabled` | true | true | 正常 |
| H3 | `borders.middle.width`、`pagination.other` | false | false | 正常 |
| H3 | extraAllowedKeys + 插件键 | 两者都生效 | **传 extraAllowedKeys 后插件键失效** | BUG-04 |
| H4 | borders 合法；方向/属性/数组/null 非法 | 分别通过/拒绝 | 「边框方向错误」「边框属性错误」「边框格式错误」 | 正常 |
| H4 | 颜色 `#fff`、`#ffffff80`、`rgb(1,2,3)`、`hsl(1 2% 3%)`、`red` | 通过 | 通过 | 正常 |
| H4 | 颜色 `red;`、`url(x)`、`expression(x)` | 拒绝 | 拒绝 | 正常 |
| H4 | 颜色 `#ffff`、`''` | 拒绝（5 位十六进制无效；空串无意义） | **均通过** | DOC-06 |

## 3. 发现清单

### BUG（5）

| ID | 严重级别 | 证据 | 描述 |
| --- | --- | --- | --- |
| BUG-01 | 中 | `dynamic-rules.ts:360-366` | `looseEquals` 对同类型非空值退化为 `String()` 比较：任意两个普通对象都相等（`{a:1} eq {b:2}` → true），数组按逗号串比较（`[1,2] eq ["1","2"]` → true）。等值判断会误命中。 |
| BUG-02 | 低 | `dynamic-rules.ts:403-404` | expected 非数组时 `in` 与 `notIn` 同为 false，不互补；配置写错（如传逗号字符串）时 `notIn` 静默不命中，也不报错。 |
| BUG-03 | 中 | `dynamic-rules.ts:488, 504` | 表格行/单元格作用域对 `visible` 跳过 `assertDynamicOptionValue`，`visible:'no'` 会原样写入补丁（字符串真值），与其他属性的严格校验不一致。 |
| BUG-04 | 中 | `dynamic-rules.ts:158-167` | 只要调用方传入 `extraAllowedKeys`，单段键就不再查询插件 `optionMeta`；文档注释声称二者都支持，实际是互斥（后者覆盖前者）。 |
| BUG-05 | 低（跨模块） | `parser.ts:180-199`、`evaluator.ts:134-143` | 计算下标的属性名没有求值：`a[i]` 取的是 `a['i']` 而不是 `a[context.i]`；字符串下标 `a['constructor']` 正常。规则表达式条件同样受影响。 |

### DOC-GAP（6）

| ID | 严重级别 | 证据 | 描述 |
| --- | --- | --- | --- |
| DOC-01 | 中 | `dynamic-rules.ts:360-366` vs `399-402` | `eq` 不做数值强制（`"100" eq 100` false），而 `gt/gte/lt/lte` 用 `Number()`（`"100" gte 100` true）。文档只写「等于/大于」，未说明两套类型语义并存。 |
| DOC-02 | 中 | `dynamic-rules.ts:316-321, 369-386` | 「条件树最多 5 层」的层数包含叶子：4 层组 + 叶子通过，5 层组 + 叶子即抛错；且两条入口的错误文案不同（`（>5）` vs 无后缀）。 |
| DOC-03 | 低 | `dynamic-rules.ts:408-409` | `empty` 未定义语义：空白串、`0`、`false`、`{}` 都算非空；`notEmpty` 恰好是补集。文档未说明。 |
| DOC-04 | 中 | `dynamic-rules.ts:430-459` | 导出的 `evaluateDynamicRules` 不做目标键/值校验，也不做安全路径检查，`tableRows`、原型链键都会原样出现在补丁里；只有 `resolveElementLogic` / `evaluateScopedDynamicPatches` 才校验。API 契约未在注释或文档中说明。 |
| DOC-05 | 低 | `dynamic-rules.ts:342-358`；调用点 `html-generator.ts:125` | `resolvePrintOnVisibility` 自身未声明 pageIndex 从 1 开始；若调用方传 0 基（布局层常见），`firstPage` 永不命中且第 1 页会被判为 `evenPages`。 |
| DOC-06 | 低 | `dynamic-rules.ts:84, 105-112, 171-230` | 颜色正则允许 3–8 位十六进制（含无效的 5/7 位）且空串提前返回；`assertDynamicOptionValue` 对未知键静默通过。文档未说明。 |

### USABILITY（16）

| ID | 严重级别 | 证据 | 描述 |
| --- | --- | --- | --- |
| USE-01 | 高 | `dynamic-rules.ts:440-457, 381` | 非法 `when`（undefined/数字/null/true/空对象）抛出原始英文 TypeError（`Cannot use 'in' operator...`、`Cannot read properties of undefined (reading 'split')`），无诊断编号，最终直接进入 errors。 |
| USE-02 | 中 | `dynamic-rules.ts:434-458, 527` | 规则错误只有消息字符串，没有 ruleId、规则序号或 set 键名；同一规则多个错误无法区分。补丁项却带 `ruleId`，信息不对等。 |
| USE-03 | 中 | `dynamic-rules.ts:405-407` | `contains/startsWith/endsWith` 把 `null/undefined` 的 expected 当空串：对任何非空 actual 恒真。漏写 `value` 会全命中。 |
| USE-04 | 中 | `dynamic-rules.ts:399-402` | NaN/undefined actual 时四个比较全为 false，`lt` 与 `gte` 不互补；缺失字段既不算小于也不算大于等于。 |
| USE-05 | 中 | `parser`（`1 +` → 「表达式意外结束」等） | 语法错误大多不带位置；只有成员访问错误带「位置 2」。长表达式难定位。 |
| USE-06 | 低 | `dynamic-rules.ts:416-422` | 以 `=` 开头的字面量没有转义方式；想要字面 `=abc` 只能改成 ` =abc`（会保留前导空格）或非字符串。 |
| USE-07 | 中 | `dynamic-rules.ts:556-559` | 页码规则只要有一个键不允许（如 width），整条规则被丢弃，同一 set 中合法的 color 也不生效，且只报一个错误。 |
| USE-08 | 低 | `dynamic-rules.ts:523` | `dynamic: {}` 因对象为真值而返回副本，破坏「无需处理时返回原引用」的直觉。 |
| USE-09 | 低 | `dynamic-rules.ts:84, 117` | 颜色白名单拒绝 `var(--brand)` 等 CSS 变量，主题化场景容易踩坑。 |
| USE-10 | 低 | `dynamic-rules.ts:237-266` | `applyDynamicPatchValue` 对未识别的点号路径（`a.b`）静默丢弃、对 `pagination.foo` 又直接写入；注释写「不可变写入」但实际原地修改 target。 |
| USE-11 | 低 | `dynamic-rules.ts:481-483` | 非字符串表达式与不允许的键共用「非法表格动态属性：<key>」，用户无法知道是类型问题还是白名单问题。 |
| USE-12 | 低 | `dynamic-rules.ts:44, 105-112` | `fontWeight` 只接受 string，CSS 合法的数字 `700` 被拒绝。 |
| USE-13 | 低 | `dynamic-rules.ts:437` vs `552` | 规则数量超限文案不一致：一处带「（51 > 50）」，一处只有标题。 |
| USE-14 | 低 | `dynamic-rules.ts:382-385` | 空条件组 and=true、or=false（真空真值），单独看很反直觉，容易误判「没有条件就不会命中」。 |
| USE-15 | 低 | `expression-eval.ts:98-107` | MATCH 对不安全模式与普通不匹配都返回 false，无法区分「被安全策略拒绝」与「确实不匹配」。 |
| USE-16 | 中 | `dynamic-rules.ts:377-379` vs `391-402`；`evaluator.ts:69` | 表达式条件引用缺失字段会抛「未定义的标识符」，而结构化条件取缺失字段得到 undefined 并返回 false；同一 `when` 的两种写法行为不同。 |

## 4. 单人使用观察

- **错误定位**：`resolveElementLogic` / `evaluateScopedDynamicPatches` 只回传字符串数组。D5 中「条件错误」与「set 值错误」的消息完全相同（`未定义的标识符: missing`），没有规则 ID、序号或键名；`data-binder` 的 `_dynamicDiagnostics` 也只到 elementId。多规则模板排错基本靠逐条禁用。
- **无诊断编号**：全部错误都是自然语言，没有稳定错误码，宿主无法分类展示或做国际化映射（文案本身是中文硬编码）。
- **必须记文档的默认值与边界**：条件深度把叶子算一层；MATCH 出现两个 `*+?` 即拒绝；`contains` 的缺省 value 恒真；`in/notIn` 非数组双 false；`empty` 不把空白/0/false 当空；`printOn` 用 1 基页码；颜色正则接受 `#ffff` 与空串。
- **相邻两套 set 语义相反**：`dynamic` 的值永远是表达式（字面字符串要写成 `"'#fff'"`），而 `rules.set` 的值默认是字面量，只有以 `=` 开头才求值。同一个模板里两种写法并存，探针里多次需要包两层引号，容易写错且错误提示是「未定义的标识符: #fff」这类间接信息。
- **API 职责不齐**：`evaluateDynamicRules` 是导出的底层求值器但不校验键值；`resolveElementLogic` 才做键与安全校验；`evaluateScopedDynamicPatches` 又对 `visible` 单独放行。选 API 前需要读源码。
- **探针编写体验**：`packages/core` 下直接跑 vitest 很快（631ms），`expect.soft` 适合批量记录；对象/数组断言需要用 `toEqual` 而非身份比较。

## 5. 结论

1. **安全面通过**：G 组未发现原型污染或表达式逃逸。原型链路径、危险属性、CSS/URL 注入均被拦截；G3 污染检查为 undefined。
2. **主要问题不是崩溃，而是语义歧义与诊断质量**：5 条 BUG 中 BUG-01（对象等值）、BUG-03（visible 绕过校验）、BUG-04（extraAllowedKeys 与插件键互斥）最值得优先修；USE-01/USE-02（原始 TypeError、无规则定位）是日常排错最大的摩擦。
3. **文档需补齐**：eq 与比较运算的类型强制差异、条件深度口径、empty 语义、`evaluateDynamicRules` 的校验职责、printOn 的 1 基契约。
4. **无阻断性缺陷**：第 1 轮基线行为与本轮主路径均正常，上述问题可在后续迭代按严重级别处理。
