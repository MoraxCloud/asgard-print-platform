# Round 4：单人可用性走查报告（文档 / 契约校验 / 预设 / 文案 / 诊断）

> 执行者：Orca worker `task_3af8aaa4542c`（单代理）
> 仓库：`/Users/worm/worm/worm-print-platform`（master，当前工作区）
> 前置：R2 `round-2-report.md`（引擎语义）、R3 `round-3-report.md`（集成链路）；本轮只补充新证据，不重复已有结论，不修源码
> 约束：只新增临时探针文件，运行后删除；未改源码、未装依赖、未提交。两次探针后 `git status --porcelain` 均为空

## 1. 契约校验探针摘要

| 项 | 值 |
| --- | --- |
| 探针文件 | `packages/contract/src/__tests__/dynamic-rules.usability.probe.test.ts`（运行后已删除） |
| 命令 | `cd packages/contract && npx vitest run src/__tests__/dynamic-rules.usability.probe.test.ts` |
| 用例 | 25（21 个契约项 + 4 个渲染期复核） |
| 结果 | 25 通过 / 0 失败 |
| 分类统计 | 拦得住 12、漏网 6、误杀 **0**、合法边界 3 |

说明：每个契约项同时断言「是否被拦截」与「错误路径是否指到具体规则/键」。漏网项再在同一探针里调用 core 的公开函数复核渲染期表现（`evaluateRuleCondition` / `evaluateDynamicRules` / `assertDynamicOptionValue` / `isPostLayoutSafeKey` / `isValidDynamicTargetKey`）。

### 1.1 逐项结果

| 项 | 输入 | 校验结果 | 错误信息 / 定位 | 分类 |
| --- | --- | --- | --- | --- |
| 1a | `when.op:'bogus'` | 拒绝 | `rules[0].when: Invalid input`（英文，未指到 op） | 拦得住 |
| 1b | `op` 缺失 | 拒绝 | `rules[0].when: Invalid input`（同上） | 拦得住 |
| 1c | `in` 的 `value:'A,B'`（非数组） | **通过** | 仅 `unit` warning；渲染期 `evaluateRuleCondition` 返回 false，无异常 | **漏网** |
| 2a | 条件组嵌套 6 层 | 拒绝 | `rules[0].when: Invalid input`（不说明是深度） | 拦得住 |
| 2b | `conditions:'x'`（非数组） | 拒绝 | `rules[0].when: Invalid input` | 拦得住 |
| 3 | 单元素 51 条规则 | 拒绝 | `rules: Too big: expected array to have <=50 items`（英文） | 拦得住 |
| 4a | `set.id` | 拒绝 | `rules[0].set.id: 不支持的动态目标属性：id` | 拦得住 |
| 4b | `set.type` | 拒绝 | `rules[0].set.type: 不支持的动态目标属性：type` | 拦得住 |
| 4c | `set.tableRows` | 拒绝 | `rules[0].set.tableRows: 不支持的动态目标属性：tableRows` | 拦得住 |
| 4d | `set.nope`（未知键） | **通过** | 渲染期 `evaluateDynamicRules` 产出 `{key:'nope'}` 补丁，`isValidDynamicTargetKey('nope','text')=false` → 到 `resolveElementLogic` 才报「非法动态属性」 | **漏网** |
| 5a | `set.fontSize:'12'` | **通过** | 渲染期「属性类型错误：fontSize 需要 number」 | **漏网** |
| 5b | `set.opacity:2` | **通过** | 渲染期「属性值大于上限：opacity」 | **漏网** |
| 5c | `set.color:'red;background:url(x)'` | **通过** | 渲染期「不安全的颜色值：color=red;background:url(x)」 | **漏网** |
| 6a | `dynamic.visible:false`（非字符串） | 拒绝 | `dynamic.visible: Invalid input: expected string, received boolean` | 拦得住 |
| 6b | `dynamic.visible:'pageIndex === 1'` | **通过** | 流式元素渲染期被 `isPostLayoutSafeKey('visible', false)=false` 拒绝；非流式允许 | **漏网** |
| 7a | `enabled:'yes'` | 拒绝 | `rules[0].enabled: Invalid input: expected boolean, received string` | 拦得住 |
| 7b | `stopOnMatch:'yes'` | 拒绝 | `rules[0].stopOnMatch: Invalid input: expected boolean, received string` | 拦得住 |
| 7c | `when:{}` | 拒绝 | `rules[0].when: Invalid input` | 拦得住 |
| 8a | 恰好 50 条规则 | 通过 | 仅 `unit` warning | 合法边界 |
| 8b | 4 层组 + 叶子 | 通过 | 仅 `unit` warning | 合法边界 |
| 8c | `set.fontSize:'=amount*2'` | 通过 | 仅 `unit` warning | 合法边界 |

### 1.2 探针结论

1. **契约只做结构校验，不做值校验**：`set` 的键只查结构黑名单/路径安全（`packages/contract/src/schema/element.ts:93-113,192`），值一律 `z.unknown()`，所以 5a/5b/5c 全部漏到渲染期；这与 R2 DOC-04 一致，本轮补上了契约侧的可执行证据。
2. **同类错误的定位质量差异明显**：`set.id` 能精确指到 `rules[0].set.id` 并给中文原因；而 op 非法、条件组超深、`when:{}` 都塌缩成同一句英文 `Invalid input`，只指到 `rules[0].when`（zod union 丢掉了内层原因）。单用户改错时无法从错误信息判断是哪一种。
3. **契约层中英混杂**：自定义 refine 文案是中文（「不支持的动态目标属性」），zod 默认文案是英文（`Invalid input`、`Too big: expected array to have <=50 items`、`expected boolean, received string`）。同一份 `issues` 数组里两种语言并存，宿主无法按语言统一展示。
4. **`in` 非数组既不拦也不报**：契约放行，运行时返回 false（与 R2 BUG-02 一致），用户看到的是「规则永远不命中」。
5. **无一处误杀**：合法边界 8a/8b/8c 全部通过；黑名单键、原型链字段、非字符串 dynamic 都被正确拒绝。
6. **上限常量双份维护**：`packages/contract/src/schema/element.ts:7-8` 自己定义了 `MAX_RULES_PER_ELEMENT = 50` / `MAX_CONDITION_DEPTH = 5`，没有复用 `packages/core/src/render/dynamic-rules.ts:28-29` 的导出常量；当前值一致，但存在漂移风险。

## 2. 预设与默认值实测结果

探针 `packages/canvas/src/shell/__tests__/rule-presets.usability.probe.spec.ts`（运行后已删除）：`cd packages/canvas && npx vitest run src/shell/__tests__/rule-presets.usability.probe.spec.ts` → 31 通过 / 0 失败。

### 2.1 各场景预设输出

| 场景（RuleContext） | 预设（按生成顺序） |
| --- | --- |
| `text` + 绑定 `{order.amount}` | negative、threshold、highlight、dim、empty、fallback、custom |
| `text` 无字段 | negative(`amount`)、threshold(`amount`)、empty(`status`)、fallback(`status`)、custom(`status notEmpty`) |
| `text` 非流式（页眉页脚/固定） | 同上 + firstPage、lastPage |
| `code` | dim、empty、custom |
| `image` | dim、empty、custom |
| `checkbox` 有布尔字段 | check、negative、threshold、highlight、dim、empty、fallback、custom |
| `checkbox` 无布尔字段 | empty、fallback、custom（**没有 check**） |
| `row`（数据行） | stripe、last、negative、threshold、highlight、empty、custom |
| `row`（表头行） | negative、threshold、highlight、empty、custom |
| `cell` | negative、threshold、highlight、dim、empty、fallback、custom |
| `mediaCell` | highlight、dim、empty、custom（**没有 fallback**，尽管 formatter 是允许目标） |
| `table` | empty、custom（custom 的 set 是 `visible:false`） |
| `general` | dim、empty、custom |

目标属性矩阵（`targetsFor`）：

| 作用域 | 可写目标 |
| --- | --- |
| text | visible、color、backgroundColor、fontWeight、fontStyle、fontSize、opacity、borderRadius、borders.bottom.color、width、height、formatter |
| code | visible、opacity、borderRadius、width、height、formatter |
| image | visible、opacity、borderRadius、width、height |
| checkbox | 同 text + checked |
| general | visible、opacity、borderRadius、width、height |
| table | visible、width |
| row | visible、color、backgroundColor、fontWeight、fontStyle、height |
| cell | visible、color、backgroundColor、fontWeight、fontStyle、fontSize、opacity、borders.bottom.color、formatter |
| mediaCell | visible、backgroundColor、opacity、borders.bottom.color、formatter |

### 2.2 实测发现

- **「+ 自定义」不是空白规则**：按钮取 `presets[presets.length - 1]`（`rule-defaults.ts:190` 的 `custom`，`dynamic-editor.ts:458`）。在 `table` 作用域，custom 的 set 退化为 `{visible:false}`（`rule-defaults.ts:164-165`），即「点一下自定义就把整张表默认隐藏」。text 作用域则是复制 negative 的条件、改写成背景色。
- **日期区间标色无法用结构化条件表达**：`gt/gte/lt/lte` 走 `Number()`，实测 `day:'2026-06-15'` 对 `value:'2026-01-01'` 的 eq/gt/gte/lt/lte 全为 false（`evaluateRuleCondition`）。预设里也没有日期场景；只能改用表达式条件。
- **设计态「隔行底色」永远显示未命中**：`designRowContext` 固定 `$rowIndex: 0`（`dynamic-editor.ts:71`），而 stripe 的条件是 `$rowIndex % 2 === 1`；`$isLast` 又按数据源总条数计算（只有单条明细时才为 true），两个预设的真实行为都无法在设计器里验证。
- **图片作用域没有 `src` 目标**：`targets` 根本没有 `src`（`rule-defaults.ts:26-40`），所以「字段为空时换占位图」这类常见需求在可视化编辑器里做不到；文档也只承诺「隐藏/半透明」。
- **单边边框只有下边框色**：targets 只有 `borders.bottom.color`，而运行时与契约支持四边（R3 I9 的 `borders.left.color` 只能用 JSON 写）。
- **`mediaCell` 的 fallback 缺失**：`formatter` 在 mediaCell 目标里，但 fallback 预设只对 text/cell/checkbox 生成（`rule-defaults.ts:183-185`）。
- **复选框没有布尔字段时静默少一个预设**：`check` 只在存在 boolean 字段时生成（`rule-defaults.ts:170-172`），下拉里不会出现禁用的占位项，用户不知道有这个能力。
- **绑定字段识别过窄**：只有 formatter 恰好是单个 `{field}` 时才把绑定字段排到首位（`rule-defaults.ts:82`）；`金额：{amount}`、`{amount:0.00}` 这类常见写法不被识别。`ruleFields` 还会跳过所有数组字段（`:88`）并封顶 150 个字段（`:86`）。
- **字段缺失时默认停用成立**：无字段时新预设规则得到 `enabled:false`，头部状态为「已停用」（`.pd-rule-state.disabled`），底部有「使用占位字段的规则默认停用」提示；有示例字段时同一预设直接启用并显示「示例命中」。页码预设（firstPage/lastPage）不因缺字段停用，符合预期。
- **停用提示的显眼程度**：`disabled` 与 `missed`/`noSample` 共用同一灰色胶囊样式（`designer.css:836-843` 只为 matched/invalidValue 做了区分），主要靠未勾选的复选框和底部 hint，不刺眼但也不至于漏看。
- **列表输入符合文档**：中英文逗号、换行都支持；字符串字段保留前导零（`001，002` → `['001','002']`），数字字段会转成数字（→ `[1,2]`）；空项被过滤；全空或含非法数字时返回 undefined，UI 走「请检查输入值」。
- **默认动作值合理**：`defaultAction` 对 width 的 0 值不覆盖，fontSize 沿用当前值，opacity 默认 0.5，visible 默认 false，均与属性类型匹配。

## 3. 文档与文案走查

### 3.1 从零完成一条规则：每一步必须知道但文档没说的信息

| 步骤 | 必须知道的信息 | 文档现状 | 新增 / 重复 |
| --- | --- | --- | --- |
| 0 准备数据 | 宿主如何把示例数据传给设计器（`design-data` 属性 / `designData` property），数组信封取首条 | `12-logic-engine.md:5` 只说「宿主传入的首条设计数据」，没有 API；实际说明只在 `docs/guide/02-vue3.md:135` | **新增**（跨文档缺口） |
| 1 打开面板 | 「高级设置 → 逻辑引擎」；同一面板里还有「属性表达式（JSON）」 | `:9` 有操作路径，`:27` 提了 dynamic 与 rules 的顺序 | **新增**：两个入口各自的语义（dynamic 的值永远是表达式；rules 默认字面量、`=` 开头才求值）与编辑位置没有并列说明 |
| 2 加预设 | 预设是「添加时快照」，切换示例数据不重写 | `:20` 已写 | 重复（已覆盖） |
| 3 改条件 | 13 个运算符的清单、各自的值类型、`in` 需要数组、`contains` 的缺省值行为、eq 严格而比较运算转数字 | 只在 `:23` 零散提到「属于列表」「为空/非空」；`:34` 示例用 lt | **新增**（语义细节部分与 R2 DOC-01 重复） |
| 4 改动作 | 每个作用域可写的目标属性矩阵；数值单位（mm/pt）；表达式与固定值的切换 | `:24` 只写 fx 切换；`:11-18` 只给场景；没有目标清单与单位 | **新增** |
| 5 多条件/条件组 | 可视化编辑器只能编辑顶层组；嵌套组以只读 JSON 呈现；`not` 只能看不能改 | `:42` 只说 when 接受条件组 | **新增** |
| 6 表格行/格 | 先选整表再点格；多选先定单格；网格行没有编辑器 | `:25` 已写 | 重复（已覆盖） |
| 7 页码/页眉 | printOn 适用元素；分页后处理；哪些属性允许改 | `:45` 已写适用元素与限制 | 重复（R2 DOC-05 指出 1 基页码未声明） |
| 8 手写 JSON | 示例是 `options` 片段而非完整模板；需要元素外壳与几何字段 | `:27-40` 只有片段 | 重复（R3-DOC-02）但本轮补充：片段缺 `options` 外层、`id/type/printElementType/left/top/width/height` |
| 9 验证 | 「用两条数据分别预览」怎么做 | `:49` 要求两条数据分别预览，`:5` 又说预览只用首条；代码里设计器始终取 `designData[0]`（`elements.ts:582`、`table.ts:483`、`dynamic-editor.ts:1146`） | **新增**（文档自相矛盾） |
| 10 排错 | `_dynamicDiagnostics` 的形状、错误码、是否带 ruleId；设计器画布的错误徽标 | `:53` 只有一句「可查看 `_dynamicDiagnostics`」；实际形状 `{code:'DYNAMIC_EVAL_FAILED', elementId, message}`（R3 I6），画布另有 `.dynamic-error-badge`（`elements.ts:634-637`） | **新增**（诊断字段与入口） |

### 3.2 三语与文案

- **key 齐全**：`dynamicEditor.*` 相关键在 zh/en/th 三个文件各 91 个，key 集合逐字一致（`diff` 为空）；预设、运算符、目标属性（含 `formatter`）都有译文。Thai 是真实译文而非回退英文。
- **术语一致性**：文档「逻辑引擎」= UI「逻辑引擎」（`shell-zh.ts:370,376`）；「规则」「命中即停」一致；但文档「条件组」在 UI 是「条件组合」（`dynamicEditor.logic`，`:428`），且 UI 的「且 (AND) / 或 (OR)」与文档的 `and`/`or` 没有对照说明。
- **中文硬编码在运行期错误里**：`packages/core/src/render/dynamic-rules.ts` 的所有错误文案都是中文字面量（如 `:179`、`:411`、`:437`、`:529-530`），不经过 `core/i18n`；切到 en/th 界面后，规则错误仍显示中文，宿主无法本地化。
- **契约层中英混杂**：zod 默认消息为英文，自定义 refine 为中文（见 §1.2）。
- **危险值原样进文案**：`不安全的颜色值：color=red;background:url(x)`（R3-USE-02），宿主直接展示诊断时会把注入载荷带出。

### 3.3 最小示例能否只靠文档拼出来

**不能。** 只读 `12-logic-engine.md` 无法拼出 `bindData → paginate → generateHtml` 的可运行片段，缺：

1. 任何 import（包名、函数从哪个子路径导出）；
2. 完整模板对象（`paperSize/margins/header/footer/elements`）与元素必填字段（`id/type/printElementType/options.left/top/width/height`）；
3. 三个函数的签名与参数：`bindData(template, data)`、`paginate` 需要的实测行高（`measuredRowHeights`，缺失时整表消失，见 R3-BUG-01）、`generateHtml` 的返回形态；
4. 表格汇总行的读取位置（`_summaryRows`）与分页后 `_renderRows` 被抽离的事实；
5. 设计器预览数据（`design-data`）与真实打印数据的切换方式。

文档里唯一提到 `bindData` 的是 `docs/guide/10-data-transform.md:15`（一句带过），`docs/guide` 全目录没有 `paginate` / `generateHtml` 的代码示例。

### 3.4 新增缺口与重复缺口

**新增（R4 首次记录）**

- R4-DOC-01：`:5` 与 `:49` 的预览数据矛盾（首条 vs 两条分别预览）。
- R4-DOC-02：运算符清单与类型语义表缺失。
- R4-DOC-03：规则目标值的单位（mm/pt）未说明。
- R4-DOC-04：各作用域可写目标矩阵未说明（row 无 width、cell 无 height、image 无 src 等）。
- R4-DOC-05：嵌套条件组只读、`not` 不可编辑的可视化限制未说明。
- R4-DOC-06：`dynamic` 与 `rules` 两个入口的语义差异（前者永远表达式，后者默认字面量）未并列说明。
- R4-DOC-07：未注入 `designData` 时画布回退 `DEFAULT_DEMO_DATA`（`elements.ts:582`）。
- R4-DOC-08：`_dynamicDiagnostics` 的字段、错误码与画布错误徽标。

**重复（R2/R3 已记录，本轮仅补充证据）**

- R2 DOC-01：eq 与比较运算两套类型强制。
- R2 DOC-02：条件深度口径（5 层含叶子；两处错误文案不同）。
- R2 DOC-03：empty 语义。
- R2 DOC-04：`evaluateDynamicRules` 不做键值校验（本轮契约探针补充：契约也不做）。
- R2 DOC-05：printOn/页码 1 基。
- R2 DOC-06：颜色正则接受 `#ffff`/空串。
- R3-DOC-01：`_dynamicLayout.originals` 是求值后几何。
- R3-DOC-02：无端到端最小示例（本轮补充具体缺项，见 §3.3）。

## 4. 单人使用便利性改进清单（P0/P1/P2）

优先级口径沿用任务定义：P0 = 会误导用户或静默出错；P1 = 排错成本高；P2 = 体验打磨。「本轮修」只在 P0 给出建议。

### P0（3 条，建议立刻修）

| ID | 问题 | 证据 | 对单个用户的影响 | 建议做法 | 风险 | 本轮修 |
| --- | --- | --- | --- | --- | --- | --- |
| P0-1 | 对象等值判等退化为 `String()`，任意两个普通对象都相等 | R2 BUG-01；`packages/core/src/render/dynamic-rules.ts:360-366` | 配置时：对象字段的 eq/neq 静默误命中；排错时：HTML 结果与预期不符且无报错 | `looseEquals` 对 object/array 改为结构比较（或引用相等 + 明确文档），并补单测 | 结构比较会改变既有模板行为，需要迁移说明 | 是 |
| P0-2 | 表格行/单元格的 `visible` 绕过值校验，`visible:'no'` 会原样写入补丁 | R2 BUG-03；`dynamic-rules.ts:488,504` | 配置时：写错类型不报错；排错时：字符串真值导致元素该隐藏却显示 | 删掉两处 `key !== 'visible'` 特判，统一走 `assertDynamicOptionValue`，并允许布尔/字符串表达式结果 | 现网若有人依赖字符串真值，会从「静默显示」变成报错 | 是 |
| P0-3 | `measuredRowHeights` 缺失时表格分页行数为 0，整表静默消失 | R3-BUG-01；`packages/core/src/render/pagination-engine.ts:1146,1168`；`types.ts:371` | 接入时：自定义宿主/测试直接调 `paginate` 得到空表；排错时无告警无兜底 | 缺字段时按设计行高兜底，或抛出带元素 id 的明确错误 | 兜底可能与真实行高不符，需在文档说明 | 是 |

### P1（16 条，排错成本高）

| ID | 问题 | 证据 | 影响（配置/排错/接入） | 建议做法 | 风险 |
| --- | --- | --- | --- | --- | --- |
| P1-1 | 规则错误没有 ruleId、规则序号或 set 键名；契约错误又塌缩成 `Invalid input` | R2 USE-02、R3-USE-01、R4 §1.2；`dynamic-rules.ts:434-458,527`、`data-binder.ts:100-102`、`packages/contract/src/schema/element.ts:76-89` | 排错：多规则元素只能逐条禁用 | 错误对象改为 `{code, ruleId, ruleIndex, key, message}`；契约对 when 用 discriminated union 保留内层错误 | 诊断结构变更影响宿主消费方，需保留 message 兼容 |
| P1-2 | 非法 `when`（undefined/数字/null/true/`{}`）抛原始英文 TypeError | R2 USE-01；`dynamic-rules.ts:440-457,381` | 排错：看到 `Cannot use 'in' operator...` 不知道是哪条规则 | 进入求值前做形状校验，抛带规则序号的领域错误 | 无 |
| P1-3 | `contains/startsWith/endsWith` 缺省比较值时恒真 | R2 USE-03；`dynamic-rules.ts:405-407` | 配置时：漏填值即全命中，静默 | 缺省值时报错或返回 false；UI 在值为空时提示 | 现有模板可能依赖恒真，需检查 |
| P1-4 | `in/notIn` 的 value 非数组时两者都 false，且契约不拦 | R2 BUG-02、R4 1c；`dynamic-rules.ts:403-404`、`element.ts:67-74` | 配置时：字符串写法静默不命中 | 契约要求 `in/notIn` 的 value 为数组；运行时对非数组报错 | 手工 JSON 模板可能需要迁移 |
| P1-5 | 比较语义三处不一致：eq 不强制类型、NaN 时四个比较全 false、表达式缺失字段抛错而结构化条件返回 false | R2 DOC-01/USE-04/USE-16；`dynamic-rules.ts:360-366,399-402`、`evaluator.ts:69` | 配置时：同一字段换写法结果不同 | 统一数值/缺失值语义并写进文档；表达式缺失字段与结构化一致返回 undefined | 改变既有求值结果 |
| P1-6 | 页码规则只要一个键非法，整条规则被丢弃，合法键也不生效 | R2 USE-07；`dynamic-rules.ts:556-559` | 配置时：`{color,width}` 里 color 也不生效 | 逐键校验、逐键入 `_postLayoutRules`，非法键单独报错 | 与「整条规则原子」的现有假设冲突，需确认 |
| P1-7 | 表达式语法错误大多不带位置 | R2 USE-05；`parser.ts` 相关报错 | 排错：长表达式难定位 | 统一带「位置 n」与片段 | 无 |
| P1-8 | 导出的 `evaluateDynamicRules` 不校验键/值；契约也不做 | R2 DOC-04、R4 5a-5c；`dynamic-rules.ts:430-459` | 接入：第三方宿主直接调用会得到非法补丁 | 在函数注释与文档声明职责；或提供 `evaluateAndValidateRules` | 改默认行为会影响直接调用方 |
| P1-9 | `extraAllowedKeys` 与插件 optionMeta 互斥；表达式计算下标 `a[i]` 不求值 | R2 BUG-04/BUG-05；`dynamic-rules.ts:158-167`、`parser.ts:180-199`、`evaluator.ts:134-143` | 接入：插件属性动态控制失效；配置：`a[i]` 取到错误值 | 两者取并集；计算下标求值后再取属性 | 下标求值需保持原型链防护 |
| P1-10 | 文档没有端到端最小可运行示例 | R3-DOC-02、R4 §3.3；`docs/guide/12-logic-engine.md:27-40` | 接入：照文档拼不出管线 | 在 12 章加「从模板 JSON 到 HTML」的完整片段（含 `measuredRowHeights`、`_summaryRows`） | 需与真实 API 同步维护 |
| P1-11 | 「用两条数据分别预览」与实现（始终 `designData[0]`）矛盾 | R4 §3.1 第 9 步；`12-logic-engine.md:5,49`、`elements.ts:582` | 配置：第二组数据无法验证 | 文档改为「调换 designData 顺序或使用真实打印预览」，或设计器加数据切换 | 若加切换控件，改动在设计器 |
| P1-12 | 文档缺运算符表、单位与作用域目标矩阵 | R4-DOC-02/03/04；`12-logic-engine.md:23,42` | 配置：不知道能写什么、单位是什么 | 在 12 章补三张小表（运算符、单位、作用域矩阵），由 `rule-defaults.ts` 生成或人工同步 | 表格易与代码漂移，最好加守卫测试 |
| P1-13 | 「+ 自定义」在表格作用域默认生成隐藏整表的规则 | R4 §2.2；`rule-defaults.ts:164-165,190`、`dynamic-editor.ts:458` | 配置：误点即隐藏 | custom 预设改为中性动作（如仅条件、不设 set）或按作用域给安全默认 | 无 |
| P1-14 | 日期区间标色无法用结构化运算符表达 | R4 §2.2；`dynamic-rules.ts:399-402` | 配置：日期字符串的 gt/lt 永远 false | 增加日期比较语义或 `between` 运算符与日期预设；文档给出表达式写法 | 需要定义日期解析与格式 |
| P1-15 | 嵌套条件组在可视化编辑器只读，`not` 无法设置 | R4 §2.2；`dynamic-editor.ts:220-233,370-374,423` | 配置：只能手写 JSON | 增加组编辑器（嵌套、取反开关）或文档明确「高级条件需手写 JSON」 | 递归 UI 复杂度 |
| P1-16 | 运行期规则错误硬编码中文，无法本地化 | R4 §3.2；`dynamic-rules.ts:179,411,437,529-530` | 接入：en/th 宿主也显示中文 | 错误改为错误码 + 参数，由宿主/外壳 i18n 渲染；保留中文兜底 | 需要迁移现有 message 消费方 |

### P2（21 条，体验打磨）

| ID | 问题 | 证据 | 影响 | 建议做法 | 风险 |
| --- | --- | --- | --- | --- | --- |
| P2-1 | 超限文案两套、表格动态属性错误含糊、MATCH 被拒与不匹配同值 | R2 USE-11/13/15；`dynamic-rules.ts:437,552,481-483`、`expression-eval.ts:98-107` | 排错 | 统一文案与错误码；MATCH 被拒时返回可区分结果或诊断 | 无 |
| P2-2 | 契约层中英混杂 | R4 §1.2；`packages/contract/src/schema/element.ts` | 接入/展示 | 为 zod 错误配置中文 locale 或统一英文 + 错误码 | 文案变更影响断言 |
| P2-3 | empty 语义未定义（空白、0、false、{} 都不算空） | R2 DOC-03；`dynamic-rules.ts:408-409` | 配置 | 文档写明，并考虑 `trim` 选项 | 改变语义会破坏模板 |
| P2-4 | printOn/页码 1 基未声明 | R2 DOC-05；`dynamic-rules.ts:342-358` | 配置 | 文档与 JSDoc 注明 | 无 |
| P2-5 | 颜色正则接受 `#ffff` 与空串 | R2 DOC-06；`dynamic-rules.ts:84,105-112` | 配置 | 收紧为 3/4/6/8 位并拒绝空串，或文档说明 | 存量模板可能用空串 |
| P2-6 | 空条件组 and=true、or=false | R2 USE-14；`dynamic-rules.ts:382-385` | 配置 | 文档说明，或对空组报错 | 改变求值结果 |
| P2-7 | `dynamic:{}` 返回副本而非原引用 | R2 USE-08；`dynamic-rules.ts:523` | 接入 | 空对象也走原引用 | 无 |
| P2-8 | 颜色白名单拒绝 CSS 变量 `var(--brand)` | R2 USE-09；`dynamic-rules.ts:84,117` | 配置 | 允许受控的 `var(--name)` 形式 | 放开需防注入 |
| P2-9 | `applyDynamicPatchValue` 静默丢弃未识别路径、原地修改 target | R2 USE-10；`dynamic-rules.ts:237-266` | 接入 | 未识别路径报错；注释与实现一致（或改为不可变） | 内部 API 行为变更 |
| P2-10 | `fontWeight:700`（数字）被拒 | R2 USE-12；`dynamic-rules.ts:44,105-112` | 配置 | 接受数字字重并归一为字符串 | 无 |
| P2-11 | 以 `=` 开头的字面量无转义方式 | R2 USE-06；`dynamic-rules.ts:416-422` | 配置 | 支持 `\\=` 转义或改用 `{expr:...}` 结构 | 语法扩展 |
| P2-12 | `_dynamicLayout.originals` 记录的是求值后几何 | R3-DOC-01；`data-binder.ts:85-92,104-118` | 接入 | 改名为 `resolved` 或文档说明 | 字段重命名破坏兼容 |
| P2-13 | 诊断文案携带原始危险值 | R3-USE-02；R3 I10 | 接入 | 增加独立的原始值字段并转义展示 | 宿主需适配 |
| P2-14 | `paginate` 原地改写 `_renderRows` | R3-USE-03；`pagination-engine.ts:1166` | 接入 | 返回新对象或文档声明 | 性能与兼容 |
| P2-15 | 预设覆盖缺口：图片无 src、mediaCell 无 fallback、复选框无布尔字段无 check、单边边框仅下边 | R4 §2.2；`rule-defaults.ts:26-40,170-185` | 配置 | 补齐目标与预设；无可用字段时给禁用占位项 | 目标增加需运行时白名单同步 |
| P2-16 | 设计态 stripe 恒「未命中」 | R4 §2.2；`dynamic-editor.ts:71` | 配置 | 设计态用多行示例数据或提示「按原始明细计算」 | 需设计器数据模型支持 |
| P2-17 | 绑定字段识别过窄、数组字段被跳过、字段封顶 150 | R4 §2.2；`rule-defaults.ts:82,86,88` | 配置 | 解析混合 formatter 与格式串；为数组提供 `$count` 类字段 | 需定义数组字段语义 |
| P2-18 | 规则 id 用 `Date.now()`，同毫秒可重复 | R4；`dynamic-editor.ts:357` | 排错（未来 ruleId 落地后） | 加随机后缀或递增序号 | 无 |
| P2-19 | 契约重复定义 50/5 上限常量 | R4 §1.2；`element.ts:7-8` vs `dynamic-rules.ts:28-29` | 接入 | 从 core 导入 | contract 对 core 的依赖已存在 |
| P2-20 | 术语「条件组」vs「条件组合」；无 designData 回退 demo 数据未写；dynamic/rules 两入口差异未写 | R4 §3.2/3.4；`shell-zh.ts:428`、`elements.ts:582`、`property-panel.ts:1140-1169` | 配置 | 统一术语并补三段说明 | 无 |
| P2-21 | 「已停用」状态无独立样式 | R4 §2.2；`designer.css:836-843` | 配置 | 给 disabled 一个区别于 missed 的样式 | 视觉回归需评估 |

## 5. 结论：若只能做三件事

1. **P0-3 表格分页缺行高时兜底或显式报错**：这是唯一会让整块内容静默消失的问题，且没有任何提示，单用户几乎无法自救。
2. **P0-2 统一 `visible` 的值校验**：两行特判造成的类型不一致，是「配置看起来对、输出却不对」的典型来源，修复面小。
3. **P1-1 给规则错误加 ruleId/规则序号/set 键名，并让契约保留 when 的内层错误**：单人模式下最大的摩擦不是写规则，而是多规则排错；这条同时改善设计器、`_dynamicDiagnostics` 与契约报错三处。

P0-1（对象等值）是紧接着的第四件；其余 P1 可按「文档类」与「运行期语义类」分批。全程未改源码，两个临时探针文件已删除，`git status --porcelain` 为空。
