# 文本类元素内容自适应宽度与最大宽度（checkboxLabel / text）（设计）

> 状态：**实现基本完成（2026-12-14，按 TDD 完成 §12 第 1–8、11 步与 text/checkbox 属性台；core/canvas/contract/OFD/render/client 全量通过，build 通过。2026-12-14 修订：checkboxLabel 空标签也参与自动宽度，收敛到方框宽只显示方框。待补：§10.4 render/client Playwright 集成断言与采样夹具 JSON。TDD 可行性验证 14/14 见 §10.0）**
> 创建日期：2026-12-12
> 修订日期：2026-12-14（owner 决定把 `text` 元素纳入同一能力）
> 能力标识：`auto-width-v1`
> 适用范围：内置 `checkboxLabel` 与 `text` 元素（`longText`、`table`、`flowList` 不在此列）
> 关联：`docs/print-template-requirements/sample-registration-form.pdf`（动物类别视觉目标）、`docs/superpowers/history/2026-12-10-checkbox-element-and-cell-container/2026-12-10-checkbox-element-and-cell-container-design.md`、`docs/superpowers/history/2026-12-10-sample-registration-unified/2026-12-10-sample-registration-unified-design.md`
> 评审：codex-cli 0.177.3 评审共 13 项（6 项阻断/高、7 项中低），逐项处理见 §2.2

## 0 文档定位与术语

本文是「文本类元素（`checkboxLabel`、`text`）宽度随内容单行伸缩、可设最大宽度」的唯一规范来源，定义数据模型、Core 纯逻辑测量与截断口径、出纸/OFD/画布生效路径、设计器交互、契约与测试。实现不得在任一渲染端另写测量或截断公式。

| 术语 | 含义 |
| --- | --- |
| 自动宽度 | `autoWidth: true` 时元素总宽由内容单行宽度决定；`checkboxLabel` 空标签仍按方框宽投影（只显示方框），`text` 空文本不参与 |
| 最大宽度 | `maxWidth`（mm），自动宽度下元素总宽上限，含元素边框与内边距；固定构件优先 |
| 实际宽度 | `options.width`，当前画布帧与落纸使用的元素总宽 |
| 固定构件 | 元素左右边框 + 左右内边距；`checkboxLabel` 另加方框边长 + 标签间距 |
| 内容 | `checkboxLabel` 的标签或 `text` 的文本，来源统一为 `formatter ?? testData` |
| 单行裁剪 | Core `truncateTextToWidthMm` 返回单行可见文本（可带 `…`）；CSS `text-overflow` 仅作视觉兜底 |
| 设计态投影 | 设计器 store 用当前设计态内容调用 Core，把结果写回 `options.width` |
| 绑定后宽度 | data-binder 用求值后的内容调用 Core，写入绑定副本的 `width` |
| 渲染端 | HTML/PDF/client（`html-generator` 管线）与 OFD 导出；四者共用 Core 可见文本 |
| 采样行 | 采样登记表「动物类别」四行勾选项（`checkboxLabel` 用例）：种/蛋/肉；猪/种猪/仔猪/育肥猪/商品猪；鸡/鸭/鹅/鸽子/野鸟；奶牛/其他牛/羊 |

## 1 目标与非目标

### 1.1 目标

1. `checkboxLabel` 与 `text` 都可开启自动宽度：宽度 = 内容单行宽 + 固定构件（`checkboxLabel` 为方框 + 间距 + 内边距 + 元素边框；`text` 为内边距 + 元素边框），单行裁剪，可设最大宽度。
2. 设计态与出纸共用同一 Core 纯 TS 测量与截断口径；浏览器预览、`services/render` PDF、`clients/client` 静默打印、OFD 导出都消费 Core 返回的可见文本，不依赖各端 DOM 测量。
3. `maxWidth` 是模板权威上限；`width` 保留为当前实际宽度，旧渲染器仍可渲染存量模板。
4. 自动宽度默认关闭，新元素与存量模板的自动宽度行为不变（OFD 边框/字重口径修正见 §6.3，独立于开关）；作者在属性台显式开启。
5. 属性台可开启/关闭、设置最大宽度、恢复不限制，并有帮助提示说明 W 的语义变化。
6. 采样登记表「动物类别」的每个选项可作为独立 `checkboxLabel` 排成四行，框与标签紧贴，视觉对齐参考 PDF。
7. OFD 与 HTML/PDF/client 使用同一截断结果；OFD 不画元素级边框的既有行为不变，但文本可用宽按同一内容盒扣减。
8. `checkboxLabel` 与 `text` 共用 `autoWidth`/`maxWidth` 字段、同一套 Core 结算与截断函数；`longText` 等其余类型不参与。

### 1.2 非目标

- 不折行、不缩字、不多行；内容始终单行，换行符按空格处理。
- 不做自动排版/流式重排：只改元素自身宽度，不移动相邻元素；相邻元素仍由作者绝对定位。
- 不做 DOM 测量、字体度量校准或 Canvas measureText；不按字体族精确测量。
- 不把自动宽度扩展到 `longText`/`table`/`flowList` 等其他类型（`text` 与 `checkboxLabel` 在范围内）。
- 不改 `text` 的多行排版能力：开启自动宽度后 `text` 固定单行，`wordWrap`/`keepLineBreaks` 等选项不生效（§7.4）。
- 不新增单元格容器/流式容器；不改变表格单元格布局。
- 不修复 OFD 页码复选框不替换页码的既有局限。
- 不把画布 `dynamic` 规则纳入自动宽度：`dynamic` 仍只影响画布预览；出纸按静态/绑定 options（§11）。
- 不承诺旧版 strict 契约接受新键：旧渲染器忽略未知键，旧 strict 校验会报错（§9）。
- 不实现「自动宽度 + 自动换行/自动高度」的组合。
- 不引入 px；模板与纸面仍只用 mm/pt。

### 1.3 约束

- 单位：几何 mm、字号与边框宽度 pt；CSS px 仅限设计器 DOM 量测与面板 UI，且必须经 `packages/core/src/unit-system.ts` 换算回 mm（`packages/core/src/unit-system.px-rule.test.ts`）。
- 分层：`core` 纯逻辑 → `plugin-kit` → `canvas` → 宿主；本能力是内置元素，测量/截断函数在 `core`，canvas 只消费。
- 同构：测量与截断判据在 `core` 单点维护，禁止在 html-generator、canvas、OFD 各写一份；HTML/canvas 的 CSS 省略号只作视觉兜底。
- 单一真源：文本宽度系数与截断算法只在 `packages/core/src/render/text-width.ts`；`flow-list.ts` 保留旧导出，不复制系数。
- 契约：新增 option 键同步 `packages/contract/src/option-meta.ts`（`Record<OptionKey, Meta>` 编译期闸门）与 `kinds.ts`。
- i18n：属性台标签走 `propertyPanel`，长提示走 `propertyTips`（与 `ap-long-text-indent` 同文件），三语同步，不硬编码中英文。
- 安全：不引入 `eval`/`new Function`/未净化 HTML；标签仍按现有文本节点输出，截断结果沿用现有转义。
- 最小实现、外科手术式修改；不顺手重构无关代码。

## 2 决策与评审处理

### 2.1 用户决策记录

| 决策点 | 结论 | 理由 |
| --- | --- | --- |
| Q1 自动宽度在哪端生效 | 出纸按数据实时自适应；测量与截断全部用 Core 纯 TS 实现 | 数据驱动标签长度在出纸时才确定；各端同一口径，避免 DOM 测量差异 |
| Q2 超过最大宽度 | 单行裁剪：宽度 = min(内容宽 + 方框 + 间距 + 内边距, 最大宽度)，标签单行、超限裁剪（可带省略号） | 保持行高与字号稳定；折行会破坏采样行版式，缩字不可读 |
| Q3 默认启用范围 | 新元素与存量模板全部默认关闭，作者在属性台手动开启 | 自动宽度层面存量模板零行为变化（OFD 边框/字重口径修正单独见 §6.3）；自动宽度是作者显式选择 |
| Q4 自动模式 W 与缩放 | W 输入框的值即最大宽度；画布仍显示实际宽度；W 旁加帮助图标说明 | 避免「设计宽度/实际宽度」两套字段；帮助图标消除 W 值小于可视帧宽的疑惑 |
| Q5 `text` 是否纳入 | 纳入：与 `checkboxLabel` 同一能力、同一字段与同一套 Core 函数 | 2026-12-14 owner 明确「`text` 元素也可以可变宽度」是唯一正确口径；`longText` 等仍不扩展 |

补充边界（评审后明确，2026-12-14 修订）：Q2 的「裁剪」由 Core 返回可见文本，不是只靠 CSS；`checkboxLabel` 空标签也参与自动宽度（收敛到方框宽，只显示方框），`text` 空文本不参与；`maxWidth` 小于固定构件时固定构件优先；自动模式 W 提供「恢复不限制」。

### 2.2 codex 评审逐项处理

| # | 评审问题 | 本版修订 |
| --- | --- | --- |
| 1 | OFD 没有截断/省略号，三端同构不成立 | 新增 Core `truncateTextToWidthMm`；HTML/canvas/OFD 都消费其返回文本；OFD 的 `cw/ch` 扣元素边框；补 OFD 用例 |
| 2 | 空标签 `width=height` 忽略 `maxWidth`、内边距、边框 | 自动宽度对空标签也生效：宽度收敛到方框 + 内边距 + 元素边框（gap=0、无文本），保持纯方框几何；`maxWidth` 参与；属性台 W 可用 |
| 3 | 类型判断只认 `printElementType.type` | 新增 `resolveElementType(el)`（`el.type \|\| el.printElementType?.type`），data-binder/withPageNumbers/html-generator/canvas 统一使用 |
| 4 | 画布 `dynamic` 与 store 静态投影分叉 | store 与出纸按静态/绑定 options；画布 `renderDesignElement` 在 dynamic 解析后用同一 Core 函数算显示宽度，仅影响该元素预览；多选/吸附仍按 store 静态宽，§11 标注 |
| 5 | 旧 strict 契约把未知 `autoWidth` 判 error | 兼容承诺限定为「旧渲染器忽略」；旧 strict 会报未知键，模板需升级或走 legacy/非 strict；§9 写明 |
| 6 | 验收缺 render/client 与文本裁切断言 | §10.4 增加 render/client 测试、Playwright `getBoundingClientRect` 裁切断言；说明 `parity:cross-end` 只比 MediaBox |
| 7 | 自动模式仍暴露会被忽略的 shrink/换行选项 | §7.1：auto 下隐藏/禁用 `textFit`、`shrinkMinFontSize`、`wordWrap`、`keepLineBreaks`，固定 clip/nowrap |
| 8 | 属性搜索缺 `autoWidth`，`ps-width` 不含最大宽度 | §7.3：新增 `cb-auto-width`；`ps-width` 关键词补「最大宽度/maxwidth」；补搜索命中测试 |
| 9 | 长提示放错 `propertyPanel` 命名空间 | 标签留 `propertyPanel.k361`；提示改 `propertyTips.cb-auto-width` / `propertyTips.ps-width-auto`，三语 + `locale-keys.json` |
| 10 | 粗体口径漏 `bolder` 与数值字符串 | 复用/导出 `normalizeFontWeight`（`bold`/`bolder` → 700、数值 ≥600、`lighter` → 400）；估算与 OFD 共用，补五组用例 |
| 11 | `maxWidth` 向上取整可能突破上限 | 封顶时保留 cap 原值，不再 ceil；仅未封顶时向上取整 0.01mm；补 `12.001` 用例 |
| 12 | 「不限宽」与首次提交不可达 | 自动模式 W 增加 reset（清空 `maxWidth` 即不限制）；`text` 空内容 W 禁用，checkboxLabel 空标签 W 可用；补交互测试 |
| 13 | 少量行号漂移 | 全文以函数名/文件为准，行号仅辅助；§5.5 标注 |

> 2026-12-14 补充：`text` 扩展是 owner 在评审之后的决定，上表 13 项只针对 `checkboxLabel` 主体；`text` 分支的字段、渲染、属性台与测试见 §3.5、§6、§7.4、§10，需另行复核。

## 3 数据模型

### 3.1 字段

在 `packages/core/src/designer/types.ts` 的 `ElementOptions` 新增/复用：

| 字段 | 类型 | 缺省 | 语义 |
| --- | --- | --- | --- |
| `autoWidth` | `boolean` | `false` | 是否按内容自动计算元素总宽；`checkboxLabel` 与 `text` 消费，其他类型忽略；内容为空时不生效 |
| `maxWidth` | `number`（mm） | `undefined` | 自动宽度且内容非空时的元素总宽上限；含元素边框与内边距；`undefined`/非正数 = 不限制；固定构件优先 |
| `width` | `number`（mm） | 必填（工厂 20） | 当前实际宽度；自动模式下由 Core 投影/绑定写入 |

`autoWidth` 放入 checkboxLabel 字段区（`types.ts:468-499`）与 text 字段区（文本选项字段区，见 `types.ts:357-386`）；`maxWidth` 复用已有字段（`types.ts:429`），更新注释说明对 `checkboxLabel`/`text` 是「自动宽度元素总宽上限（固定构件优先）」，对 image/barcode/qrcode 仍是「内容最大宽」。

### 3.2 字段职责与向后兼容

- 模板以 `maxWidth` 为权威上限，`width` 不再承担上限职责。原因：若把首次投影后的 `width` 当上限，后续换成更长内容会被棘轮锁死，无法再变宽。
- 作者在属性台开启自动宽度时，若 `maxWidth` 已是正数则保留（不低于 W 最小值），否则把当前 `width` 写入 `maxWidth`；之后上限只由 `maxWidth` 决定。
- 手写 JSON 只给 `autoWidth: true` 不给 `maxWidth`：按内容宽输出，不封顶；属性台 W 显示当前实际宽度，改变数值或点 reset 才写入/清空 `maxWidth`。
- 空内容：`text` 空文本时 `autoWidth` 不生效，元素保持作者固定 `width` 与几何；属性台 W 禁用。`checkboxLabel` 空标签仍参与自动宽度：宽度收敛到方框 + 内边距 + 元素边框（gap=0、无文本），只显示方框，`maxWidth` 仍封顶，属性台 W 可用（2026-12-14 修订）。
- `text` 与 `checkboxLabel` 适用同一套兼容规则；`longText` 等类型上的 `autoWidth` 被忽略（不参与投影、不改变输出）。
- 旧渲染器读到未知 `autoWidth`：按 `width` 固定宽渲染，模板仍可出纸；旧版 strict 契约（`packages/contract/src/validate.ts:284`）会把未知键判 error，模板作者需升级或使用 legacy/非 strict 校验。新运行时读旧模板：无 `autoWidth`，按固定宽渲染，自动宽度相关输出逐字不变；OFD 边框/字重口径修正见 §6.3，与该开关无关。
- 自动模式的 `width` 会持久化为投影值；重新加载时 store 再投影一次，结果幂等；`maxWidth` 不因投影改变。
- 单位：`maxWidth` 与 `width` 都是 mm；模板必须显式 `unit: 'mm'`（契约/加载归一化既有要求）。

### 3.3 与 image/barcode 的 maxWidth 区别

`maxWidth` 是共享键，但语义按类型解释：

- image/barcode/qrcode：内容（图片/条码/二维码）的最大宽，元素盒宽仍由 `width` 决定；属性台 `cd-max-width`（`property-panel.ts:370-373`，i18n `propertyPanel.k262`）。
- checkboxLabel 自动宽度：元素总宽上限（含元素边框、内边距、方框、间距、标签），属性台 W 字段读写，不再显示 `cd-max-width`；空标签时仍生效（上限针对方框宽）。
- text 自动宽度：元素总宽上限（含元素边框、内边距与文本），属性台 W 字段（`ps-width`）读写，不显示 `cd-max-width`；空文本时不生效。
- 不在同一个元素上同时出现两种语义；属性台按类型分支，契约 `OPTION_META` 仍只登记键类型。

### 3.4 契约与类型

- `packages/contract/src/option-meta.ts`：`OPTION_META` 的 flag 组（`:46-48`）加 `'autoWidth'`；`maxWidth` 已在 mm 组（`:36`）。
- `packages/contract/src/kinds.ts:29`：`checkboxLabel` 与 `text` 的 `notes` 补「`autoWidth` 开启后 `maxWidth` 为元素总宽上限，内容超出单行裁剪；`text` 空文本不参与，`checkboxLabel` 空标签仍按方框宽投影」；`requiredOptionKeys` 不变（`width` 仍必填，作为当前实际宽度）。
- `packages/contract/src/__tests__/checkbox.test.ts` 与文本契约测试：接受 `autoWidth: true`，拒绝字符串；`maxWidth` 非数字拒绝（沿用 mm 组）。
- 不新增持久化「测量宽度」字段；`width` 即投影结果，避免模板出现两套宽度真源。

### 3.5 元素差异（checkboxLabel / text）

| 维度 | `checkboxLabel` | `text` |
| --- | --- | --- |
| 固定构件 | 左右元素边框 + 左右内边距 + 方框边长 + 标签间距 | 左右元素边框 + 左右内边距 |
| 内容来源 | `formatter ?? testData`（标签） | `formatter ?? testData`（文本） |
| 空内容 | 不参与自动宽度，W 禁用 | 同左 |
| 自动模式下的文本选项 | 隐藏 `textFit`/`shrinkMinFontSize`/`wordWrap`/`keepLineBreaks` | 同左 |
| `maxWidth` 语义 | 元素总宽上限 | 同左 |
| 属性台 W 位置 | 复选框组的 W 字段 | 通用位置组 `ps-width`（`elementPane` 顶部） |

两者共用 `autoWidth`/`maxWidth`/`width` 字段、`normalizeAutoWidthLabel`、`resolveElementAutoWidthMm` 与 `truncateTextToWidthMm`；差异只在固定构件与面板入口。

## 4 Core 测量与截断口径

### 4.1 函数与模块

在 `packages/core/src/render/text-width.ts`（新文件）：

```ts
export interface TextWidthOptions {
  bold?: boolean
  letterSpacingPt?: number
}
export interface TextFitResult {
  text: string
  truncated: boolean
}
export function estimateTextWidthMm(text: string, fontSizePt?: number, options?: TextWidthOptions): number
export function truncateTextToWidthMm(
  text: string,
  maxWidthMm: number,
  fontSizePt?: number,
  options?: TextWidthOptions,
): TextFitResult
```

- `estimateTextWidthMm` 从 `packages/core/src/render/flow-list.ts:144-168` 迁入实现，保留旧签名与旧行为；`flow-list.ts` 改为从 `text-width.ts` 引入并继续导出，现有调用与 `flow-list.spec.ts` 断言不变。
- `truncateTextToWidthMm` 是新函数：先算整串宽度，若不超限原样返回；超限时按码点（`Array.from`）切分，二分查找最长前缀 + `…`，保证 `estimate(prefix + '…') <= maxWidthMm`；`maxWidthMm <= 0` 返回空串；`…` 本身都放不下时也返回空串。纯函数、无 DOM，HTML/canvas/OFD 共用。
- 系数：CJK/全角 1em；大写字母与数字 0.6em；小写字母 0.5em；半角 ASCII 标点 0.4em；空格 0.28em；其余 0.75em；`em = pointsToMm(fontSizePt ?? 12)`。
- `bold`：仅对 ASCII 字母/数字乘 1.04；CJK 不加宽（避免采样汉字被误判超宽）。
- `letterSpacingPt`：按码点数（`Array.from(text).length`）乘 `pointsToMm(letterSpacingPt)`；负值原样参与，结果由下游 `max(fixed, …)` 兜底。
- 不做字体族分支；CJK 按 1em 与常见宋体/黑体一致，拉丁为近似值。

在 `packages/core/src/render/checkbox.ts`（新增）：

```ts
export interface CheckboxAutoWidthInput extends CheckboxSizingFields {
  readonly fontWeight?: string
  readonly letterSpacing?: number
  readonly labelGap?: number
  readonly labelPosition?: CheckboxLabelPosition
  readonly borderWidth?: number
  readonly borderStyle?: string
  readonly borderColor?: string
  readonly borders?: ElementOptions['borders']
  readonly maxWidth?: number
}
export function resolveCheckboxAutoWidthFixedMm(o: CheckboxAutoWidthInput, label: string): number
export function resolveCheckboxAutoWidthMm(o: CheckboxAutoWidthInput, label: string): number | null
```

在 `packages/core/src/render/auto-width.ts`（新文件，`checkboxLabel` 与 `text` 共用）：

```ts
export interface AutoWidthInput {
  readonly fontWeight?: string
  readonly letterSpacing?: number
  readonly fontSize?: number
  readonly borderWidth?: number
  readonly borderStyle?: string
  readonly borderColor?: string
  readonly borders?: ElementOptions['borders']
  readonly contentPaddingLeft?: number
  readonly contentPaddingTop?: number
  readonly contentPaddingRight?: number
  readonly contentPaddingBottom?: number
  readonly maxWidth?: number
}
export function normalizeAutoWidthLabel(label: unknown): string
export function resolveTextAutoWidthFixedMm(o: AutoWidthInput): number
export function resolveTextAutoWidthMm(o: AutoWidthInput, label: string): number | null
export function resolveElementAutoWidthFixedMm(el: RuntimeElement, label: string): number
export function resolveElementAutoWidthMm(el: RuntimeElement, label: string): number | null
```

- `resolveTextAutoWidthFixedMm`：`elementBorderSideMm(o,'left') + elementBorderSideMm(o,'right') + resolveContentPadding(o).left + .right`；`text` 没有方框与间距。
- `resolveTextAutoWidthMm`：与 §4.5 同一结算公式，只把固定构件换成 `resolveTextAutoWidthFixedMm`；空文本返回 `null`。
- `resolveElementAutoWidthMm` 按 `resolveElementType(el)` 分派：`checkboxLabel` → `resolveCheckboxAutoWidthMm`；`text` → `resolveTextAutoWidthMm`；其他 → `null`。`resolveElementAutoWidthFixedMm` 同理返回固定构件（用于 W 最小值）。所有投影/绑定/渲染调用元素级函数，不各自 switch 类型。

- 上述函数都是纯函数：只依赖入参与 `unit-system`/`element-border`/`element-padding`/`checkbox` 既有几何函数；不读 DOM、store、Vue。
- `normalizeAutoWidthLabel` 实现 §4.2 的归一化，供宽度结算与 HTML/canvas/OFD 可见文本共用，避免各渲染端各自 trim/折叠空白。
- `packages/core/src/render/element-border.ts` 新增 `elementBorderSideMm(opts, side): number`：按 `resolveElementBorder` 的 `edges[side] ?? all` 口径取单边，`borderWidth` 的 `${width}pt` 解析后 `pointsToMm`，`style === 'none'` 或宽度 ≤0 记 0；`resolveCheckboxAutoWidthFixedMm`、`resolveTextAutoWidthFixedMm` 与 OFD 共用。
- `resolveCheckboxAutoWidthMm` 对空内容返回 `null`，调用方跳过投影/绑定，保留固定宽度；`resolveCheckboxAutoWidthFixedMm` 仍返回固定构件宽度，供属性台 W 最小值使用。
- 粗体判定复用 `packages/core/src/print/fonts.ts` 的数值字重解析：把 `parseNumericWeight` 导出为 `normalizeFontWeight(raw: unknown): number`，`bold`/`bolder` → 700、数值 ≥600 视为粗体、`lighter`/`normal` → 400；`text-width` 与 OFD 共用。
- 新增 `packages/core/src/designer/utils/element-type.ts`：`resolveElementType(el) = el.type || el.printElementType?.type || 'text'`，供 data-binder、withPageNumbers、html-generator、canvas 统一判断。
- 从 `packages/core/src/index.ts` 与 `packages/core/src/designer/index.ts` 导出新函数（`normalizeAutoWidthLabel`、`resolveTextAutoWidth*`、`resolveElementAutoWidth*`、`resolveCheckboxAutoWidth*`），canvas 走 `@worm-print-platform/core/designer` 子路径引入（既有 checkbox 函数同路径）。

### 4.2 内容归一化

```ts
const raw = String(label ?? '')
const normalized = raw.replace(/\s+/g, ' ').trim()
const empty = normalized.length === 0
```

- 换行、制表、连续空格折叠为单空格；首尾 trim。Q2 明确不支持折行；`text` 原本支持多行，开启自动宽度后同样折叠为单行。
- 归一化只在 `autoWidth === true` 且内容非空时参与；非自动模式保持原文逐字不变，归一化层面存量模板零行为变化（OFD 边框/字重口径修正见 §6.3，与开关无关）。
- `text` 空内容不参与自动宽度（§4.5），保持作者固定宽度；`checkboxLabel` 空标签仍参与（收敛到方框宽，只显示方框）。
- 内容来源与出纸一致：`String(options.formatter ?? options.testData ?? '')`；设计态与绑定后使用同一来源，避免「画布显示 A、纸面印 B」。

### 4.3 固定构件与可用宽（checkboxLabel / text）

```text
borderLeft  = elementBorderSideMm(o, 'left')
borderRight = elementBorderSideMm(o, 'right')
padLeft     = resolveContentPadding(o).left
padRight    = resolveContentPadding(o).right
boxSize     = resolveCheckboxBoxSizeFromOptions('label', tempWidth(o)).edgeMm
gap         = empty ? 0 : (Number.isFinite(o.labelGap) ? o.labelGap! : 1.5)
fixed       = borderLeft + borderRight + padLeft + padRight + boxSize + gap
labelWidth  = max(0, width - fixed)
```

- 元素边框：`resolveElementBorder('checkboxLabel', o)` 返回 `ElementBordersCss | null`；逐边取 `border?.edges[side] ?? border?.all`，`borderWidth` 是 `${width}pt` 字符串，`parseFloat` 后 `pointsToMm`；`style === 'none'` 或宽度 ≤0 记 0（与 `parseBorder` 同判据）。
- 内边距：`resolveContentPadding(o)` 返回每边 mm；未设/负数按 0（`element-padding.ts:29-36`，以函数名为准）。
- 方框：`resolveCheckboxBoxSizeFromOptions('label', o)` 与出纸同口径；label 变体的方框边长在正常字号下与 `width` 无关（显式 `checkboxSize` → 字号 → 内容盒高度）。为避免字号非法回退到 `min(width,height)` 时读取投影宽度形成自反馈，调用前把临时 `width` 提升为 `max(o.width ?? 0, (o.height ?? 0) + padLeft + padRight)`；正常模板结果不变。
- 间距：标签为空时 0，否则 `Number.isFinite(labelGap) ? labelGap : 1.5`。正常值与 `resolveCheckboxLabelLayout` 的 `labelGap ?? 1.5` 一致；非有限值时宽度端按 1.5 兜底，布局端保持既有行为（非法模板不在本次修正范围）。
- 元素盒是 `border-box`：`width` 含左右边框与内边距，因此固定构件必须把左右边框加回，否则标签会被边框宽度裁掉。
- 标签可用宽 `labelWidth = width - fixed`；与 `resolveCheckboxLabelLayout({ width: width - borderLeft - borderRight - padLeft - padRight, ... }).labelWidth` 等值，截断与布局共用这一口径。

`text` 分支：

```text
borderLeft  = elementBorderSideMm(o, 'left')
borderRight = elementBorderSideMm(o, 'right')
padLeft     = resolveContentPadding(o).left
padRight    = resolveContentPadding(o).right
fixed       = borderLeft + borderRight + padLeft + padRight
labelWidth  = max(0, width - fixed)
```

- `text` 没有方框与标签间距，`fixed` 只含元素边框与内边距；`width` 同样是 border-box 外边宽。
- 其余口径（边框解析、内边距钳制、可用宽扣减）与 `checkboxLabel` 完全一致，不另写一份。

### 4.4 文本宽度与粗体

```text
weight     = normalizeFontWeight(o.fontWeight)          // bold/bolder=700, lighter/normal=400
textWidth  = estimateTextWidthMm(normalized, o.fontSize ?? 12, {
  bold: weight >= 600,
  letterSpacingPt: Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0,
})
```

- 粗体口径统一走 `normalizeFontWeight`：`'bold'`、`'bolder'`、数值 ≥600、字符串 `'700'` 都算粗体；`'normal'`、`'lighter'`、未设/非法不算。OFD 文本样式也用它判定粗体，不再只认 `'bold'`。
- 字号：`o.fontSize ?? 12`（`CHECKBOX_DEFAULT_FONT_SIZE_PT = 12`）；≤0 用 12。
- `letterSpacing` 单位 pt（与 `textStyle` 输出一致）；按码点数计，末尾也计，略偏保守，保证不误裁。
- 估算不读字体族与实际字体度量；拉丁字符为近似，若实际字体更宽可能出现省略号（§11 已知限制）。
- `truncateTextToWidthMm` 使用同一 `estimateTextWidthMm` 与同一粗体/字距参数，保证「测多宽、裁多宽」一致。

### 4.5 宽度结算

```text
normalized = normalizeAutoWidthLabel(label)
// text 空内容 → null（保持作者固定宽）；checkboxLabel 空标签继续往下算，只算固定构件（方框）

fixed     = resolveElementAutoWidthFixedMm(el, normalized)
textWidth = estimateTextWidthMm(normalized, fontSize, { bold, letterSpacingPt })
measured  = fixed + textWidth
cap       = Number.isFinite(o.maxWidth) && o.maxWidth! > 0 ? o.maxWidth! : undefined

width = cap !== undefined
  ? Math.max(fixed, Math.min(measured, cap))   // 固定构件优先；cap 原值不放大
  : Math.max(fixed, measured)
rounded = Math.ceil(width * 100 - 1e-9) / 100   // 向上取整 0.01mm
return cap !== undefined && cap >= fixed
  ? Math.min(rounded, cap)                     // 取整后仍不突破 cap；封顶保留 cap 原值
  : rounded                                    // 未封顶，或 cap < fixed（固定构件优先）
```

- 非空内容：`width` 不小于固定构件；`maxWidth < fixed` 时取 `fixed`，可用宽归零，方框/间距/内边距/元素边框不被裁。属性台 W 最小值相应取 `max(4, ceil(fixed * 2) / 2)`。
- 该公式对 `checkboxLabel` 与 `text` 相同，只有 §4.3 的固定构件不同；元素级入口是 `resolveElementAutoWidthMm`。
- 封顶：`maxWidth = 12.001` 且内容更宽时，`width = 12.001`（不是 12.01），确保不突破上限；未封顶时向上取整 0.01mm，避免 0.004mm 级不足触发省略号。
- 空内容（2026-12-14 修订）：`checkboxLabel` 空标签仍走本公式——`fixed` 里 gap=0、`textWidth=0`，结果收敛到方框 + 内边距 + 元素边框（只显示方框），`maxWidth` 仍封顶；`text` 空文本返回 `null`，调用方跳过、保持作者固定 `width`（§8）。
- 非法值：`maxWidth` 为 NaN/≤0 视为不限制；`fontSize` ≤0 用 12；`letterSpacing` 非有限数用 0；`label` 非字符串先 `String`。所有兜底都不改变正常模板结果。
- 不依赖 `checked`/`checkedStyle`/`checkedColor`/`checkboxRadius`/`boxBorder*`；这些只影响方框内部绘制，不影响宽度。
- 标签可见文本由 `truncateTextToWidthMm(normalized, max(0, width - fixed), fontSize, { bold, letterSpacingPt })` 得到；HTML/canvas/OFD 都消费它，CSS 省略号只是兜底。

### 4.6 样例宽度

条件：`fontSize 10pt`、`height 6mm`、`checkboxSizeMode: 'fontSize'`、`labelGap 1.5`、无元素边框/内边距。

- `boxSize = pointsToMm(10) = 3.5278mm`；`fixed = 3.5278 + 1.5 = 5.0278mm`。
- 1 个汉字（种/蛋/肉/猪/鸡/鸭/鹅/羊）：`5.0278 + 3.5278 = 8.5556 → 8.56mm`。
- 2 个汉字（种猪/仔猪/鸽子/野鸟/奶牛）：`5.0278 + 7.0556 = 12.0834 → 12.09mm`。
- 3 个汉字（育肥猪/商品猪/其他牛）：`5.0278 + 10.5834 = 15.6112 → 15.62mm`。
- 元素边框 0.75pt 左右各一：`+2 × 0.2646 = +0.5292mm` → `9.09 / 12.62 / 16.15mm`。
- `maxWidth = 12`：3 字标签宽 12，标签可用宽 `12 − 5.0278 = 6.9722mm`；3 字原宽 10.5834 超限，Core 截断为 `育…`（1 字 3.5278 + `…` 2.6458 = 6.1736mm ≤ 6.9722mm），2 字 + `…` 的 9.70mm 放不下。
- `maxWidth = 4`（< fixed）：宽 5.03mm，标签可用宽 0；属性台 W 最小值 5.5mm（`ceil(5.0278 × 2) / 2`），手动 JSON 低于下限时按固定构件兜底。
- `maxWidth = 12.001` 且 3 字标签：宽 12.001mm，不向上取整，标签可用宽 `6.9732mm`。
- 空标签（`autoWidth: true`）：自动宽度收敛到方框 + 内边距 + 元素边框（gap=0、无文本），宽约 3.53mm（10pt 字号）；纯方框几何不变；属性台 W 可用。`maxWidth` 小于该宽度时仍按固定构件优先。
- 采样四行：第 1 行 3 个 1 字标签；第 2 行 1 字 + 2 字 + 2 字 + 3 字 + 3 字；第 3 行 1 字 ×3 + 2 字 ×2；第 4 行 2 字 + 3 字 + 1 字。各元素按上表宽度绝对定位，行内间距由作者设定；自动宽度只保证每个框与标签紧贴。

`text` 样例（`fontSize 10pt`、无元素边框）：

- 无内边距，3 个汉字：`10.5834 → 10.59mm`。
- 左右内边距各 1mm：`fixed = 2mm`，3 字标签 `12.59mm`。
- 同上且 `maxWidth = 9`：宽 9mm，可用宽 7mm；`育…` 6.1736mm 放得下，`育肥…` 9.70mm 放不下，可见文本 `育…`。
- 空文本（`autoWidth: true`）：自动宽度不生效，保持作者固定宽度；W 禁用。

## 5 生效路径与数据流

### 5.1 出纸绑定（data-binder）

`packages/core/src/render/data-binder.ts:162-234 bindElement` 是绑定后统一落实际宽度的单点：

- `cloned = { ...el, options: { ...el.options } }`；不修改模板原对象。
- 类型判断统一用 `resolveElementType(cloned)`，覆盖顶层 `type` 与 `printElementType.type`；checkboxLabel 先 `migrateCheckboxLegacyOptions`（`:170-172`）；formatter 求值（`:177-192`）：引用页码 → `rawFormatter`；否则 `evaluateTemplate(raw, data, example)`，`example` 取 `exampleValue` 或 `getDefaultExampleValue(type)`。
- 求值 `checked`（`:195-197`）、处理 image/table/flowList/插件 binding（`:213-232`）之后，若 `resolveElementType(cloned)` 是 `checkboxLabel` 或 `text`，且 `cloned.options.autoWidth === true`：
  - `label = String(cloned.options.formatter ?? cloned.options.testData ?? '')`；
  - `const width = resolveElementAutoWidthMm(cloned, label)`；`width !== null` 时 `cloned.options.width = width`；空内容返回 `null`，保留原宽。
- 放在函数末尾保证插件/表格等后续写入不会覆盖宽度；两个内置类型都无插件 binding，顺序仍按此约束。
- `rawFormatter` 时 formatter 仍是原始表达式，宽度是设计态近似；`withPageNumbers` 按页重算（§5.2）。绑定失败回退 example 时，宽度与打印标签同源，不会出现「宽度按真实数据、文字按示例」的分叉。

### 5.2 页码重算（withPageNumbers）

`packages/core/src/render/html-generator.ts:353-369 withPageNumbers` 遍历 `template.elements/header/footer`，对 `options.rawFormatter` 为 string 的元素返回 `{ ...el, options: { ...el.options, formatter: evaluateTemplate(raw, pageVarsContext(vars)) } }`。

- 在此 return 前，若 `resolveElementType(el)` 是 `checkboxLabel` 或 `text` 且 `autoWidth === true`，用新 `formatter` 调 `resolveElementAutoWidthMm` 覆盖 `options.width`（空内容不覆盖）。
- 页码标签（如 `{pageIndex}`）在每页宽度可能不同；HTML/PDF/client 走该函数逐页一致；可见文本仍由渲染分支用同一 Core 截断函数按新宽度计算。`text` 与 `checkboxLabel` 同入口。
- OFD 导出当前不替换页码（既有局限），页码复选框的 OFD 宽度按绑定时的 `width`；设计不修复，文档标注（§11）。

### 5.3 设计器投影（store）

`packages/canvas/src/core/store.ts` 用同一 Core 函数把设计态实际宽度投影回 `options.width`，画布帧、选中框、吸附、多选联合框继续读 `options.width`，零改动：

- `resolveInitialPages`（`:72-84`）在 `toRuntimePool(normalizeTemplateUnits(p))` 之后遍历 `page.elements`（`toRuntimePool:34-54` 已把 content/header/footer 三区摊平并打 zone 标），对 `autoWidth` 且内容非空的元素（`checkboxLabel` / `text`）投影；空内容跳过。覆盖构造与 `loadTemplate`。
- 构造函数（`:127-134`）另外 append `initialElements`，append 后对这批元素再投影一次（`resolveInitialPages` 未覆盖）。
- `updateElement`（`:415-422`）：`recordHistory → Object.assign(el.options, patch) → syncTableElementSize → emit`；投影插在 `Object.assign` 后、`emit` 前，不额外 `recordHistory`。
- `updateElements`（`:425-458`）：过滤 locked、钳 width/height、table 分支 `scaleTableMatrix`、其余 `Object.assign`；循环后、`emit` 前投影；auto 元素的 width 被重算回内容宽。
- `livePatch`（`:342-347`）只写 live 层；对 auto 元素按 live options 投影 `width`，保证纵向缩放预览宽度随高度实时变化。
- `commitLive`（`:350-360`）：`recordHistory → Object.assign(target.options, el.options) → clear → emit`；assign 后投影，兜底 live 横向宽度。
- 投影直接写 `options.width`（不 emit、不递归），随后的 `emit` 统一通知；`geoSig`（`:411-413`）含 width，订阅方自然刷新。
- 设计态标签取 `formatter ?? testData` 原始值（页码表达式按原文估算），与画布静态显示的文字一致；数据预览/打印用绑定后的标签，宽度随数据变化。
- `dynamic`：store 投影只读静态 options，不解析 `dynamic`（`dynamic` 目前是画布 `renderDesignElement` 的预览规则，出纸 data-binder 不消费）；画布预览的显示宽度在 `renderDesignElement` 内单独算（§6.2），持久 `width` 仍为静态投影。多选联合框/吸附读静态宽，动态预览可能与联合框略有差异，§11 标注。

### 5.4 数据流

```text
模板: autoWidth=true, maxWidth, formatter, fontSize, height, ...
  ├─ 设计器
  │   resolveInitialPages / updateElement / updateElements / livePatch / commitLive
  │     → resolveElementAutoWidthMm(设计态内容) → options.width
  │     → 画布帧 / 选中框 / 吸附 / 多选联合框
  │   renderDesignElement(dynamic) → 预览显示宽度（仅预览）
  └─ 出纸
      bindElement → formatter 求值 → resolveCheckboxAutoWidthMm(绑定标签) → bound.options.width
        → html-generator（HTML/PDF/client） → truncateTextToWidthMm → span 可见文本
        → export-ofd → truncateTextToWidthMm → textLine 可见文本
      withPageNumbers → 对 rawFormatter 逐页重算 width → html-generator
```

### 5.5 宽度消费者与写入时机

自动宽度不新增排布真源：所有消费方最终都读 `options.width`，只是写入时机不同。行号仅辅助，定位以函数名为准（评审 #13）。

| 消费方 | 定位（函数名优先） | 写入/读取 | 说明 |
| --- | --- | --- | --- |
| 设计器装载/换模板 | `packages/canvas/src/core/store.ts` `resolveInitialPages`（`toRuntimePool` 之后） | 写 `options.width` | 覆盖 content/header/footer 三区；空内容跳过 |
| 构造追加初始元素 | 同文件构造函数（append `initialElements` 之后） | 写 | 这批元素不在 `resolveInitialPages` 内，需单独投影 |
| 单元素编辑 | `store.ts` `updateElement` | 写 | `Object.assign` 后、`emit` 前 |
| 批量/多选编辑 | `store.ts` `updateElements` | 写 | 循环后、`emit` 前；auto 元素（`checkboxLabel`/`text`）覆盖批量 W |
| 横向缩放预览 | `store.ts` `livePatch` | 写 live 层 | 只写 live，不记历史 |
| 提交缩放 | `store.ts` `commitLive` | 写 | assign 后、clear 前投影 |
| 动态预览 | `packages/canvas/src/shell/elements.ts` `renderDesignElement` | 读/写临时预览对象 | 不写 store；只影响该元素显示 |
| 出纸绑定 | `packages/core/src/render/data-binder.ts` `bindElement` | 写 `cloned.options.width` | formatter/checked/插件 binding 之后 |
| 逐页页码 | `packages/core/src/render/html-generator.ts` `withPageNumbers` | 写返回副本 | 每页按页码变量重算 |
| HTML/PDF/client | `html-generator` 的 `checkboxLabel` / `text` 分支 | 读 `width`，算可见文本 | `truncateTextToWidthMm` |
| OFD | `marketplace/plugins/export-ofd/src/exporter.ts` 复选框/文本分支 | 读绑定 `width`，算可见文本 | 同上；`cw/ch` 扣元素边框与内边距 |
| 画布元素 | `packages/canvas/src/shell/elements.ts` `checkboxLabelContent` / `text` 渲染器 | 读 `width`，算可见文本 | 与 HTML 同口径 |
| 属性台 | `packages/canvas/src/shell/property-panel.ts` `elementPane` | 读/写 `maxWidth` | W 字段（复选框组 / `ps-width`）；`width` 由投影写 |
| 吸附/多选联合框 | store `options.width` | 读 | 静态投影；动态预览不参与 |

除属性台外，所有写入都调 `resolveElementAutoWidthMm`；没有任何一端自己测量 DOM。`options.width` 是唯一排布真源，`maxWidth` 只在属性台与契约层出现。

## 6 渲染

### 6.1 HTML（HTML/PDF/client 共用）

`packages/core/src/render/html-generator.ts` 的 `checkboxLabel` 非空分支（`resolveCheckboxLabelLayout`、`boxStyle`、`labelStyle`、`labelHtml`）在 `autoWidth === true` 时改为：

1. `raw = String(opts.formatter ?? opts.testData ?? '')`；`label = normalizeAutoWidthLabel(raw)`；`layout` 用归一化后的 `label`。空标签走原纯方框分支，不受影响。
2. `labelWidth = Math.max(0, width - resolveCheckboxAutoWidthFixedMm(opts, label))`；`width` 是元素外边宽（`opts.width`），`fixed` 含左右元素边框、内边距、方框与间距，与 §4.3 同口径。不要用 `layout.labelWidth` 直接截断：它按 `width` 扣方框/间距，未扣元素边框与内边距。
3. `visible = truncateTextToWidthMm(label, labelWidth, fontSize, { bold: normalizeFontWeight(opts.fontWeight) >= 600, letterSpacingPt: ... })`；`labelHtml` 的文本用 `esc(visible.text)`，不再直接 `esc(label)`。
4. 标签样式强制单行：`white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`；跳过 `whiteSpaceStyle(opts)` 与 `elementFitStyle(fit, opts)`，跳过 `fitAttr`（不输出 `data-fit`）。`flex:1;min-width:0;align-self:stretch;overflow:hidden;` 与 `margin` 保持。
5. 外层 `style` 的 `box-sizing:border-box`、元素边框、`padding` 不变；方框 `boxStyle`、`gap`、`layout.order` 不变；`contentPadding` 仍只对 text/longText/checkboxLabel 生效。

非自动模式逐字保持原输出：`label` 不归一化、不截断、不跳 `data-fit`，`textFit`/`wordWrap`/`keepLineBreaks` 照旧。

CSS 的 `text-overflow:ellipsis` 只是兜底：Core 已把可见文本裁到估算宽度内；若实际字体更宽，浏览器可能再省略，但不会越出元素盒。

`text` 分支（`renderElement` 的 default 文本返回）：

1. `autoWidth === true` 且内容非空时：`raw = String(opts.formatter ?? opts.testData ?? '')`；`label = normalizeAutoWidthLabel(raw)`；`labelWidth = Math.max(0, width - resolveTextAutoWidthFixedMm(opts))`；`visible = truncateTextToWidthMm(label, labelWidth, fontSize, { bold: normalizeFontWeight(opts.fontWeight) >= 600, letterSpacingPt: ... })`。
2. 文本用 `esc(visible.text)`；样式追加 `white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`，跳过 `whiteSpaceStyle(opts)` 与 `elementFitStyle(fit, opts)`，不输出 `fitAttr`。
3. 元素边框、`padding`、位置样式不变；空内容走原文本分支，不归一化、不截断。
4. 非自动模式逐字保持原输出。

### 6.2 画布（原生 Custom Elements）

`packages/canvas/src/shell/elements.ts`：

- `checkboxLabelContent(el, host?)`（`:223-298`）的标签分支：`autoWidth === true` 时先 `normalizeAutoWidthLabel`，`layout` 用归一化标签；`labelWidth` 用 `widthMm - resolveCheckboxAutoWidthFixedMm(o, label)`；`visible = truncateTextToWidthMm(...)`。标签节点 `text` 改为 `visible.text`。标签节点样式在现有 `...textStyle, width:'auto', flex:'1 1 0', minWidth:'0', ...margin` 上追加 `whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis'`；`dataset` 不再取 `fitDataset(el)`（不输出 `data-fit`）。非自动模式仍用原文与 `fitDataset(el)`。
- 空标签分支（`:230-254`）仍走纯方框；auto 模式在判空前先归一化，归一化后为空（含纯空白）走该分支；宽度由投影收敛到方框宽，`maxWidth` 参与封顶。
- `renderDesignElement`（`:452-502`）在 `resolveDynamicDesignElement` 返回后，对 `autoWidth === true` 且 `resolveElementType(resolved.el)` 是 `checkboxLabel` 或 `text` 的元素先构造预览副本 `previewEl = { ...resolved.el, options: { ...resolved.el.options } }`（无 `dynamic` 或 hidden 时 `resolveDynamicDesignElement` 返回 store 元素本身，不克隆会写进 store）；非 auto 元素仍 `previewEl = resolved.el`。再对副本：
  - `label = normalizeAutoWidthLabel(previewEl.options.formatter ?? previewEl.options.testData ?? '')`；
  - `const w = resolveElementAutoWidthMm(previewEl, label)`；`w !== null` 时写 `previewEl.options.width = w`；
  - 只改预览副本，不写 store；克隆是必须的，不是「未来返回共享对象」的防御。
- 预览的元素框、内容、选中框都用 `previewEl`，所以 dynamic 解析出的标签会得到正确显示宽度；多选联合框、吸附、store 持久宽度仍读静态投影（§11）。
- `textLikeStyle`（`:110-154`）的 `nowrap`/`ellipsis` 逻辑保留给非自动元素；自动元素由上面的标签样式显式强制，不依赖 `resolveElementNowrap(o)`。
- `text`：`BUILTIN_CONTENT_RENDERERS.text` 在 `autoWidth === true` 时用 `normalizeAutoWidthLabel` 归一化，按 `resolveElementAutoWidthMm` 得到的宽度与 `truncateTextToWidthMm` 输出可见文本；样式追加 `whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis'`，`dataset` 不再取 `fitDataset(el)`。非自动模式仍用原文与 `fitDataset(el)`。
- 画布缩放只做 mm→px 的视口变换，不把 px 写回模型；自动宽度仍是 Core mm。

### 6.3 OFD

`marketplace/plugins/export-ofd/src/exporter.ts` 的复选框分支（`:515-593`）：

1. `raw = String(o.formatter ?? o.testData ?? '')`；`label = o.autoWidth === true ? normalizeAutoWidthLabel(raw) : raw`；`isEmpty = label.trim() === ''`。空标签保持纯方框。
2. `padding = resolveContentPadding(o)`；新增左右/上下元素边框：`borderLeft/right/top/bottom = elementBorderSideMm(o, side)`（与 §4.3 同一 Core 口径）。`cw = Math.max(0, wMm - borderLeft - borderRight - padding.left - padding.right)`；`ch` 同理扣上下边框与内边距。此前 `cw/ch` 只扣内边距，元素边框会挤压内容区，与 HTML 的 `box-sizing:border-box` 不一致（评审 #1/#2）。
3. `layout = resolveCheckboxLabelLayout({ width: cw, height: ch, label, labelGap, labelPosition, boxEdgeMm })`；`boxX/boxY/boxW/boxH` 用扣减后的内容盒；元素背景/方框背景/勾选 SVG 不变。
4. `autoWidth === true` 时 `visible = truncateTextToWidthMm(label, layout.labelWidth, fontSize, { bold: normalizeFontWeight(o.fontWeight) >= 600, letterSpacingPt: ... })`；`textLine.text` 用 `visible.text`，`widthMm` 保持 `layout.labelWidth`。OFD 不按 boundary 自动截断，必须在 Core 先裁。
5. `fontWeight` 改为 `normalizeFontWeight(o.fontWeight)`，不再只认 `o.fontWeight === 'bold'`；`textLine` 的 `weight` 仍按 `>= 600` 落样式。
6. `textLine`（`:818-848`）的 `deltaX` 用 `estimateCharAdvancesMm(visible.text, sizeMm)`，长度与文本一致；`bw = Math.max(widthMm, 1)`、`bh`、`baselineMm` 不变。
7. OFD 仍不绘制元素边框（既有实现）；本设计只把边框宽度从内容区扣掉，保证标签可用宽与 HTML 一致，不新增边框绘制。

非自动模式：不归一化、不截断；`textLine` 文本不变。`fontWeight` 按 §4.4 的 `normalizeFontWeight` 统一（`bold`/`bolder`/数值 ≥600 视为粗体，与 HTML 一致，评审 #10）；此前 OFD 只认 `bold`，存量模板若用 `bolder` 会由 400 变 700，属字重口径修正，与自动宽度开关无关。`cw/ch` 的边框扣减是几何修正，对无元素边框的存量模板结果不变（0 扣减）；带元素边框的模板会与 HTML 的 `border-box` 口径对齐，属评审 #1/#2 的修正，与自动宽度开关无关。

`text` 分支（`pushEl` 的 text/longText 文本行分支）：

1. `autoWidth === true` 时，在既有页码替换之后、`split(/\r?\n/)` 之前 `label = normalizeAutoWidthLabel(rawText)`，只输出一行；空内容保持原多行分支（不投影）。
2. 已有 `textPadding = resolveContentPadding(o)`；新增左右元素边框 `borderLeft/right = elementBorderSideMm(o, side)`，`contentWidth = max(0, wMm - borderLeft - borderRight - padding.left - padding.right)`，`contentX = xMm + borderLeft + padding.left`。
3. `visible = truncateTextToWidthMm(label, contentWidth, fontSizePt, { bold: normalizeFontWeight(o.fontWeight) >= 600, letterSpacingPt: ... })`；`textLine.text` 用 `visible.text`，`widthMm` 保持 `contentWidth`；`deltaX` 按可见文本。
4. `fontWeight` 统一走 `normalizeFontWeight`（与复选框同口径）。
5. 非自动模式逐字保持原输出（多行、空行过滤不变）。

## 7 属性台

### 7.1 开关与 W 字段

位置：`packages/canvas/src/shell/property-panel.ts` `elementPane` 的复选框组（标签位置/间距之后、文本样式之前）。`type` 判断统一改为 `resolveElementType(el)`（`el.type || el.printElementType?.type`），覆盖顶层 `type` 模板（评审 #3）。

- **开关**：`switchField(ctx, tr('propertyPanel.k361'), o.autoWidth === true, onCommit, undefined, tr('propertyTips.cb-auto-width'))`。`k361` 为「自动宽度」标签；长说明走 `propertyTips.cb-auto-width`，不新增 `propertyPanel.k362/k363` 长文案（评审 #9）。
- **开启**：
  ```
  const label = normalizeAutoWidthLabel(o.formatter ?? o.testData ?? '')
  const fixed = resolveCheckboxAutoWidthFixedMm(o, label)
  const wMin  = Math.max(4, Math.ceil(fixed * 2) / 2)
  const cap   = typeof o.maxWidth === 'number' && o.maxWidth > 0 ? o.maxWidth : o.width
  patch({ autoWidth: true, maxWidth: Math.max(cap, wMin) })
  ```
  已有正数 `maxWidth` 保留；没有则把当前 `width` 作为上限；低于 W 最小值时抬到最小值。空标签也允许开启，W 可用、宽度按方框宽投影；输入标签后自动加上文本宽。
- **关闭**：`patch({ autoWidth: false })`；保留 `width` 与 `maxWidth`（避免丢配置），文本选项重新出现；若作者想彻底清除上限，用 W 的 reset。
- **W 字段**（自动模式）：值 `typeof o.maxWidth === 'number' && o.maxWidth > 0 ? o.maxWidth : o.width`（`maxWidth` 为 0/负数/NaN 按未设置，显示当前实际宽），标签仍为 `W`（`propertyPanel.k329`），min 为 `wMin`，step `0.5`，`onCommit: v => patch({ maxWidth: v })`。用 `fieldHelp` 在 W 旁挂 `propertyTips.ps-width-auto` 帮助图标；帮助文案说明「W 即最大宽度，画布显示实际宽度，reset 清空上限」。
  - `text` 空文本：`stepper` 的 `disabled: true`，值显示 `o.width`，帮助图标提示「内容为空，自动宽度不生效」。`checkboxLabel` 空标签：W 可用，值读写 `maxWidth`，宽度按方框宽投影（只显示方框）。
  - 非自动模式：继续现有 `numField(..., o.width, v => patch({width:v}), {min:4})`，不显示最大宽度语义。
- **reset（恢复不限制）**：`resetButton({ target: o, base: FACTORY, propKey: 'maxWidth', tipOverride: tr('propertyTips.ps-width-auto'), write: () => patch({ maxWidth: undefined }) })`。仅当 `o.maxWidth !== undefined` 时显示为脏；点击后上限清空，宽度按内容、画布与出纸实时变宽。首次数值未变化就回车不会写 `maxWidth`（`stepper` 只在值变化时 commit），reset 是显式的「不限制」入口（评审 #12）。
- **多选 W**：`multiElementPane` 的 `patchAll({ width: v })` 保持不变；选中的 auto 元素会在 `updateElements` 末尾被投影覆盖，因此批量 W 对 auto 无效。不新增混合类型禁用分支，§11 标注限制。
- `cd-max-width`（`property-panel.ts:370-373`，`propertyPanel.k262`）仍只用于 image/barcode/qrcode；checkboxLabel 的自动模式不显示该行，`maxWidth` 由 W 字段承担。

### 7.2 自动模式下隐藏的文本选项

`autoWidth === true` 的 checkboxLabel 不渲染以下行（`property-panel.ts:217-228` 附近）：

- `ap-text-fit`（`textFit`）；
- `ap-shrink-min`（`shrinkMinFontSize`，仅 `textFit === 'shrink'` 时出现）；
- `ap-word-wrap`（`wordWrap`）；
- `ap-keep-line-breaks`（`keepLineBreaks`）。

原因：自动模式固定单行截断，这些选项不会生效；留着会让作者以为可调。属性值仍保留在模板里，关闭自动宽度后原样恢复。渲染端（§6）也忽略这些字段，手写 JSON 同时给 `autoWidth: true` 与 `textFit: 'shrink'` 时以自动宽度为准，不缩字、不折行。

### 7.3 属性搜索与 i18n

- `packages/core/src/designer/utils/property-search.ts`：
  - checkbox 组新增 `{ key: 'cb-auto-width', keywords: ['宽度随内容', '自动宽度', '内容宽度', 'autowidth'], tipKey: 'propertyTips.cb-auto-width' }`，与 `cb-checked`…`cb-box-bg-color` 同组（`:91-109`）。
  - `ps-width`（`:33`）关键词补 `'最大宽度'`、`'maxwidth'`、`'上限'`；`tipKey` 仍为 `propertyTips.ps-width`，不把通用 W 的提示改成自动专用。
- i18n：
  - `propertyPanel.k361` =「自动宽度」（`packages/core/src/i18n/messages/shell-zh.ts`、`shell-en.ts`、`shell-th.ts` 三语同步；`k360` 已是内边距说明，`k361` 空闲）。
  - `propertyTips.cb-auto-width`：开关长说明（按标签内容算总宽、W 为上限、超限单行裁剪、空标签时按方框宽只显示方框）。
  - `propertyTips.ps-width-auto`：W 字段帮助（自动模式 W 即最大宽度、画布显示实际宽度、reset 清空上限）。
  - 三份语言包 `packages/core/src/i18n/locales/propertyTips-zh-CN.json`、`-en-US.json`、`-th-TH.json` 同步新增；按 `packages/core/scripts/gen-locale-keys.mjs` 重新生成/登记 `packages/core/src/i18n/locale-keys.json`，不手改派生文件。
  - 界面与提示不硬编码中英文；属性搜索的 `tipKey` 语义仍是 `propertyTips.<key>`（`property-search.ts:10-11`）。

### 7.4 text 元素的属性台

- **开关**：文本组（`ap-text-fit` 之前，仅 `resolveElementType(el) === 'text'` 显示）新增 `switchField(ctx, tr('propertyPanel.k361'), o.autoWidth === true, …, tr('propertyTips.tx-auto-width'))`；`k361` 与复选框共用「自动宽度」文案。
- **W 字段**：通用位置组的 `ps-width`（`elementPane` 顶部，现为 `numField(…, o.width, v => patch({ width: v }), { min: 4 })`）在 `resolveElementType(el) === 'text' && o.autoWidth === true` 时改为读写 `maxWidth`：值 `typeof o.maxWidth === 'number' && o.maxWidth > 0 ? o.maxWidth : o.width`，min `max(4, ceil(fixed * 2) / 2)`，step `0.5`，`onCommit: v => patch({ maxWidth: v })`；帮助图标 `propertyTips.ps-width-auto`；`maxWidth` 有值时显示 reset（`patch({ maxWidth: undefined })`）。
- **空内容**：W `disabled`，显示 `o.width`，帮助提示「内容为空，自动宽度不生效」。
- **隐藏选项**：`autoWidth === true` 时不渲染 `ap-text-fit`、`ap-shrink-min`、`ap-word-wrap`、`ap-keep-line-breaks`；字段值保留，关闭后恢复。
- **关闭**：`patch({ autoWidth: false })`，保留 `width` 与 `maxWidth`。
- **多选 W**：与复选框同，对 auto 元素无效（`updateElements` 投影覆盖）。
- i18n：新增 `propertyTips.tx-auto-width`；W 帮助复用 `propertyTips.ps-width-auto`；`propertyPanel.k361` 复用。

## 8 边界与异常

| 场景 | 行为 |
| --- | --- |
| checkboxLabel 空标签/纯空白 | 自动宽度收敛到方框 + 内边距 + 元素边框；纯方框几何不变；`maxWidth` 参与；属性台 W 可用 |
| text 空文本 | 自动宽度不生效；`width` 保持作者固定值；属性台 W 禁用 |
| `maxWidth < fixed` | `width = fixed`；标签可用宽 0；可见文本为空；方框、间距、内边距、元素边框完整可见（固定构件优先） |
| `maxWidth` 为 NaN/≤0/undefined | 视为不限制；按内容宽输出 |
| `maxWidth = 12.001` | 宽 12.001，不向上取整；取整后若超过 cap 也夹回 cap |
| 未封顶 | 向上取整 0.01mm，避免 0.004mm 级不足触发省略号 |
| `fontSize` 缺失/≤0/非有限 | 用 12pt |
| `letterSpacing` 非有限 | 按 0；负值原样参与，宽度由 `max(fixed, …)` 兜底 |
| 标签含换行/制表/连续空格 | 自动模式下折叠为单空格并 trim；非自动模式原文不变 |
| 极长标签 | 二分最长前缀 + `…`；`…` 都放不下时可见文本为空，方框保留 |
| 粗体 `bold`/`bolder`/数值 ≥600/字符串 `'700'` | 视为 700；`normal`/`lighter`/非法视为 400；CJK 不加粗宽度 |
| 元素边框/内边距 | `fixed` 全部计入；HTML 用外边宽减 `fixed`；OFD 的 `cw/ch` 先扣边框与内边距 |
| 方框尺寸随字号/高度变化 | 用 `resolveCheckboxBoxSizeFromOptions('label', tempWidth)`，临时宽避免读投影宽形成自反馈；正常模板不变 |
| `height` 很小 | 只影响方框/布局与垂直裁剪，不改变宽度公式；不自动增高层高 |
| `labelPosition` 左/右 | 只改 `layout.order` 与 margin，不影响总宽 |
| `checked`/勾选样式 | 只影响方框内部绘制，不影响宽度 |
| `autoWidth` 非 `true` | 一律按固定宽；`'true'` 字符串、1 等不生效；契约按 boolean 拒绝 |
| 只有 `maxWidth` 没有 `autoWidth` | `checkboxLabel`/`text` 忽略；image/barcode 仍按既有内容最大宽语义 |
| `autoWidth + textFit/shrink/wordWrap/keepLineBreaks` | 自动宽度优先；渲染端忽略这些字段，属性台隐藏；不缩字、不折行 |
| `text` 空文本 | 自动宽度不生效；`width` 保持作者固定值；属性台 W 禁用 |
| `text` 多行内容 | 自动模式折叠为单行；非自动模式原多行与空行过滤不变 |
| `text` 的 `maxWidth < fixed` | `width = fixed`；可见文本为空；内边距与元素边框完整可见 |
| `longText`/`table`/`flowList` 带 `autoWidth` | 忽略该键；不投影、不截断，输出不变 |
| `formatter` 为页码表达式 | 设计态按原文估算；出纸 `withPageNumbers` 逐页重算；OFD 页码仍不替换（§11） |
| HTML 转义 | 先截断再 `esc`；不引入未净化 HTML |
| 画布缩放 | 只做 mm→px 视口变换；模型始终 mm，无 px 写回 |
| 旧模板/旧运行时 | 无 `autoWidth` 按固定宽，自动宽度相关输出逐字不变（OFD 边框/字重修正见 §6.3）；旧运行时读到新键按固定宽渲染；旧 strict 契约会报未知键（§9） |
| 多选 W | 写 `width` 后被 auto 投影覆盖，对 auto 无效；非 auto 元素正常 |

## 9 契约与兼容

- `packages/contract/src/option-meta.ts`：`OPTION_META` 的 flag 组（`:46-48`）加入 `'autoWidth'`；`maxWidth` 已在 mm 组（`:36`），不重复登记。
- `packages/contract/src/kinds.ts:29`：`checkboxLabel` 与 `text` 的 `notes` 补「`autoWidth` 开启后 `maxWidth` 为元素总宽上限，内容超出单行裁剪；`text` 空文本不参与，`checkboxLabel` 空标签仍按方框宽投影」；`requiredOptionKeys` 不变（`width` 仍必填，作为当前实际宽度）。
- `packages/contract/src/__tests__/checkbox.test.ts` 与文本契约测试：接受 `autoWidth: true`，拒绝字符串/数字；`maxWidth` 非数字拒绝（沿用 mm 组）。
- 模板 JSON：`autoWidth` 可选 boolean，缺省 false；`maxWidth` 可选 number（mm）；`width` 仍必填。模板必须显式 `unit: 'mm'`（既有归一化要求）。
- 旧运行时：不认识的 `autoWidth` 不参与布局，按 `width` 固定宽渲染；`maxWidth` 是既有共享键，不报错。旧 strict 契约（`packages/contract/src/validate.ts:284`）会把 `autoWidth` 判未知键 error；模板作者需升级契约或走 legacy/非 strict 校验。本设计不承诺旧 strict 接受新键（评审 #5）。
- 新运行时读旧模板：无 `autoWidth`，按固定宽渲染，自动宽度相关输出逐字不变（OFD 边框/字重口径修正见 §6.3）；`maxWidth` 在 `checkboxLabel`/`text` 且非自动时忽略。
- 不新增持久化「测量宽度」字段；`width` 即当前实际宽度，避免两套真源。自动投影写回的 `width` 会随模板保存；旧运行时看到的就是这个实际宽，视觉不会跳。
- `migrateCheckboxLegacyOptions` 不处理 `autoWidth`（不是旧字段迁移）；`normalizeTemplateUnits` 照常把 `maxWidth` 归一为 mm。
- 能力标识：`auto-width-v1`（覆盖 `checkboxLabel` 与 `text`）；不升模板 schema 版本，不强制迁移。新增元素默认 `autoWidth: false`，存量模板保持关闭（Q3）。
- OFD 插件、render、client 只消费 core 的 `width` 与可见文本；不新增跨包字段；旧版客户端不认识 `autoWidth` 时按固定宽出纸。

## 10 测试与验收

### 10.0 TDD 可行性验证（spike，2026-12-14）

进入正式实现前，按 superpowers/TDD 流程先用尖刺测试验证设计口径是否自洽、能否直接复用现有 helper。这不是生产实现，也不替代 §10.1 的正式单测。

- 文件：`packages/core/src/render/auto-width-feasibility.test.ts`（14 例）。
- 命令：`cd packages/core && npx vitest run src/render/auto-width-feasibility.test.ts`。
- 结果：**14/14 通过**（2026-12-14）。
- 复用确认：`pointsToMm`、`flow-list.ts` 的 `estimateTextWidthMm`、`resolveCheckboxBoxSizeFromOptions`、`resolveContentPadding`、`resolveElementBorder` 均可直接复用；§4.1 的系数与现有 `flow-list` 逐字一致，迁移可保持存量断言不变。
- 已验证：1/2/3 字 8.56/12.09/15.62mm；0.75pt 左右边框 +0.5292mm→9.09/12.62/16.15mm；`maxWidth=12` 封顶且可见文本 `育…`；`maxWidth=4` 固定构件优先、可见文本空；`12.001` 不被取整突破；空/纯空白返回 `null`；`bolder`/`'700'` 粗体口径；`text` 10.59/12.59mm 与 `maxWidth=9`→`育…`；空白归一化与 emoji 不拆代理对。
- **口径修正（实现须注意）**：`ElementOptions.borderWidth` 是 number（pt）；`resolveElementBorder` 输出的 `ElementBorderCss.borderWidth` 才是 `${n}pt` 字符串。`elementBorderSideMm` 取 `edges[side] ?? all` 后 `parseFloat(borderWidth)` 再 `pointsToMm`（§4.3 行文易误读为「输入即字符串」，尖刺已验证正确口径）。
- 后续：正式实现已落地（2026-12-14，§12 第 1–4、7 步），正式单测见 `text-width.test.ts`、`checkbox-auto-width.test.ts`、`auto-width.test.ts`、`auto-width-bind.test.ts`、`auto-width-render.test.ts`、`element-type.test.ts` 与 contract 的 `checkbox.test.ts`。本尖刺保留为「设计可行性」的可执行记录，不再作为生产逻辑来源。

### 10.1 core 单元

- `packages/core/src/render/text-width.test.ts`（新）：
  - `estimateTextWidthMm`：1/2/3 个汉字；ASCII 字母/数字/标点/空格；粗体只加宽 ASCII；`bolder`；`letterSpacing`；默认 12pt 与非法字号；空串 0。
  - `truncateTextToWidthMm`：不超限原样；恰好等宽；超限截断并带 `…`；`maxWidth <= 0` 返回空串；`…` 放不下返回空串；`truncated` 标志；`12.001` 边界；代理对/emoji 不拆码点。
  - `flow-list.spec.ts` 现有断言不变（迁移后仍从 `flow-list.ts` 导出旧函数）。
- `packages/core/src/render/checkbox.test.ts`：
  - `resolveCheckboxAutoWidthMm` 空标签返回方框宽（非 null）；1/2/3 字样例宽；`maxWidth` 封顶；`maxWidth < fixed` 固定构件优先；无 `maxWidth`；`12.001` 不越界；`0.01` 取整；`bolder`/`'700'`；`letterSpacing`；0.75pt 左右边框；内边距；方框尺寸；`labelPosition` 左右；`height`；临时宽不自反馈。
  - `resolveCheckboxAutoWidthFixedMm` 与 `normalizeAutoWidthLabel` 的单元断言。
- `packages/core/src/render/auto-width.test.ts`（新）：
  - `resolveTextAutoWidthFixedMm`：无边框/内边距为 0；0.75pt 左右边框；左右内边距；上下内边距不计入宽度。
  - `resolveTextAutoWidthMm`：空文本 `null`；1/2/3 字宽；`maxWidth` 封顶；`maxWidth < fixed`；`12.001`；`bolder`/`'700'`；`letterSpacing`；非 `checkboxLabel`/`text` 类型由 `resolveElementAutoWidthMm` 返回 `null`。
  - `resolveElementAutoWidthMm` 按 `resolveElementType` 分派到复选框/文本。
- `packages/core/src/render/checkbox-render.test.ts`：
  - 自动模式 HTML 的可见文本已截断（如 `育…`）；标签 `span`/`div` 文本正确；无 `data-fit`；无 `shrink`；CSS `nowrap/ellipsis`；空标签纯方框；自动关闭输出逐字不变；顶层 `type`；元素边框/内边距；HTML 转义。
- `packages/core/src/render/data-binder.test.ts`：顶层 `type` 与 `printElementType.type` 两种夹具；formatter 求值后写宽；checkboxLabel 空标签按方框宽投影、text 空文本跳过；`rawFormatter`；example 回退；`checkboxLabel` 与 `text` 都投影；`longText` 不受影响。
- `packages/core/src/render/html-generator.test.ts`：`withPageNumbers` 每页按 `pageIndex` 重算宽；header/footer；自动关闭不变；页码标签可见文本；`text` 与 `checkboxLabel` 同入口。
- `packages/core/src/render/text-render.test.ts`：`text` 自动模式可见文本已截断（如 `育…`）；CSS `nowrap/ellipsis`；无 `data-fit`；空文本不截断；元素边框/内边距；顶层 `type`；HTML 转义；非自动输出逐字不变。
- `packages/core/src/designer/utils/element-type.test.ts`（新）：顶层、嵌套、缺省 `'text'`。

### 10.2 canvas 单元

- `store`：初始/`loadTemplate` 投影；`initialElements` append 后投影；`updateElement`/`updateElements` 投影；`livePatch`/`commitLive`；静态宽被内容覆盖；空内容跳过；`checkboxLabel` 与 `text` 都投影；无 `autoWidth` 不变。
- `elements`：`checkboxLabelContent` 自动标签截断、`data-fit` 缺失、空标签方框；`text` 渲染器自动截断与 `data-fit` 缺失；`renderDesignElement` 的 dynamic 预览宽度（两种类型）；选中框随预览宽；多选联合框/吸附仍静态。
- `property-panel`：auto 开关开启写 `maxWidth`；关闭保留；W 读写 `maxWidth`（复选框组 / `text` 的 `ps-width`）；W min/step；reset 清空；空内容 disabled；`textFit`/`shrinkMinFontSize`/`wordWrap`/`keepLineBreaks` 隐藏（两种类型）；多选 W 对 auto 无效。
- `property-search`：命中 `cb-auto-width` 与 `ps-width` 的「最大宽度/maxwidth」；`tipKey` 正确。
- `packages/canvas/src/__tests__/format-checkbox.spec.ts`：自动元素改字号/字重后投影更新 `width`；`autoWidth`/`maxWidth` 不被工具栏覆盖；非 auto 输出不变。

### 10.3 契约、OFD、i18n

- `packages/contract/src/__tests__/checkbox.test.ts`：`autoWidth` boolean；字符串/数字拒绝；`maxWidth` 数字；`kinds` notes；严格模式接受新键。
- `marketplace/plugins/export-ofd/src/__tests__/export-ofd.spec.ts`：自动模式 `textLine.text` 截断；`cw/ch` 扣元素边框；`fontWeight` 认 `bolder`；空标签；`deltaX` 长度；非自动、无元素边框且未使用 `bolder`/数值粗体的输出不变；带元素边框时仅 `cw/ch` 扣减修正（与 HTML 对齐）；`bolder`/数值粗体按 §6.3 统一为 700；OFD 不画元素边框的既有行为不被改变；`text` 分支自动模式单行截断、边框/内边距扣减、`deltaX` 按可见文本、非自动多行输出不变。
- i18n：三份 `propertyTips-*.json` 含 `cb-auto-width`/`tx-auto-width`/`ps-width-auto`；`locale-keys.json` 有登记；三份 `shell-*.ts` 的 `propertyPanel.k361` 同步；无硬编码中英文。

### 10.4 render/client 集成与同构

- `services/render`：新增/扩展 `*.integration.test.ts`，用 auto 模板渲染 HTML/PDF；Playwright 加载生成 HTML 后对标签与方框取 `getBoundingClientRect()`，断言：
  - 元素外宽 ≤ `maxWidth`（允许 0.01mm 取整容差）；
  - 标签可见文本等于 Core 截断结果；
  - 标签不越出内容盒，方框/间距不被裁。
- `clients/client`：`print-engine.test.ts` 的 `prepareDocument` 路径，断言 auto 元素 `width` 与可见文本；无 Electron 环境时至少覆盖 `prepareDocument` 与 core 共用函数。
- `parity:cross-end`：现有 `services/render/src/cross-end.parity.mjs` 只比 MediaBox，不覆盖文本；本设计不改该脚本，以 core 单测 + render/client 集成断言保证同构，§11 标注该脚本的覆盖边界（评审 #6）。
- 采样夹具：新增 `demos/templates/checkbox-auto-width-sample.json`，按采样登记表「动物类别」四行（第 1 行 3 个 1 字；第 2 行 1+2+2+3+3 字；第 3 行 1×3+2×2 字；第 4 行 2+3+1 字）绝对定位；契约校验通过；渲染 HTML 快照与手工对照 PDF。
- `text` 集成：新增 `demos/templates/text-auto-width-sample.json`（含元素边框/内边距/`maxWidth` 各一例），render/client 断言宽度与可见文本；Playwright 对 text 标签同样取 `getBoundingClientRect()`。

### 10.6 TDD 实现测试覆盖（2026-12-14）

按 §12 实施顺序逐步 RED→GREEN，新增正式单测（均通过）：

- core：`text-width.test.ts`（估算/截断）、`checkbox-auto-width.test.ts`（复选框固定构件/结算/边框/字重）、`auto-width.test.ts`（text/元素级分派/归一化）、`element-type.test.ts`；出纸链路 `auto-width-bind.test.ts`（bindData 投影）、`auto-width-render.test.ts`（HTML 可见文本 + withPageNumbers 逐页重算）。
- canvas：`auto-width-store.spec.ts`（6 处投影时机）、`auto-width-elements.spec.ts`（可见文本/单行样式/dynamic 预览宽）、`auto-width-property-panel.spec.ts`（开关/W/reset/隐藏选项/空内容禁用）。
- contract：`checkbox.test.ts` 增 `autoWidth` flag 断言。
- OFD：`auto-width-ofd.spec.ts`（可见文本截断；非自动逐字不变）。
- 全量：core 139 文件/1968 例、canvas 76/662、contract 13/145、OFD 11/61、render 19/89、client 33/261 全绿；`npm run build` 通过；i18n 三语 parity 922 键通过。
- 2026-12-14 空标签修订（checkboxLabel 空标签也按方框宽投影、只显示方框；text 空文本仍跳过）：`resolveCheckboxAutoWidthMm` 不再对空标签返回 null，`settleAutoWidthMm` 返回类型收敛为 number；更新 core（checkbox/auto-width/bind/render）与 canvas（store/property-panel/elements）断言全绿。

保留 `auto-width-feasibility.test.ts` 作为设计可行性可执行记录（§10.0）。

### 10.5 验收命令

```bash
npm run build
npm test -w @worm-print-platform/core
npm test -w @worm-print-platform/canvas
npm test -w @worm-print-platform/contract
npm test -w @worm-print-platform/plugin-export-ofd
npm test -w @worm-print-platform/render
npm test -w @worm-print-platform/client
```

- 本设计不改 `packages/core/src/render/pagination-engine.ts`，不改变分页规则；若实施中发现宽度投影影响分页流（表格切片、尾元素落位、连续纸等），按 AGENTS.md 验收清单补跑 `npm run test:pagination` 与 core 全量。
- 提交前按 `worm-print-acceptance` 技能做 `git diff` 审查：无 px 写回模型、无 `eval`/`new Function`、无未净化 HTML、无跨包 `src` 相对路径、无硬编码文案。

## 11 已知限制

- **dynamic 预览与静态投影**：画布 dynamic 解析后的显示宽度只影响该元素预览；多选联合框、吸附、store 持久宽度仍按静态 options。动态标签变化时，联合框可能与预览宽略有差异。
- **旧 strict 契约**：旧版 `packages/contract` 会把 `autoWidth` 判未知键 error；模板需升级或走 legacy/非 strict。旧渲染器则忽略该键，按固定宽出纸。
- **OFD 页码**：OFD 导出不替换页码表达式，页码复选框的 OFD 宽度按绑定时的 `width`；HTML/PDF/client 用 `withPageNumbers` 逐页重算。既有局限，本设计不修复。
- **OFD 元素边框**：OFD 仍不绘制元素边框；本设计只把边框宽度从内容区扣掉，保证标签可用宽一致，视觉上 OFD 无边框、HTML 有边框。
- **字体度量近似**：`estimateTextWidthMm` 不读实际字体族；拉丁字符为近似，实际字体更宽时浏览器 CSS 省略号可能再裁一点；更窄时可能提前留白。CJK 按 1em 与常见宋体/黑体一致。
- **emoji/其他字符**：按 0.75em 估算；代理对按码点计，不拆；极端 emoji 宽度可能偏差。
- **单行与不折行**：Q2 明确不支持折行；超长标签只截断，不缩字、不增高。`height` 不足以容纳一行时垂直裁剪由既有样式决定。
- **标签归一化仅自动模式**：自动模式折叠空白；非自动模式保持原文。作者若需要保留多空格，关闭自动宽度。
- **多选 W**：批量 W 对 auto 元素无效（投影覆盖）；不新增混合状态 UI。
- **text 空文本**：W 禁用；要调宽度需先输入文本或关闭自动宽度。**checkboxLabel 空标签**：W 可用，`maxWidth` 对方框宽封顶；无文字时只显示方框。
- **`maxWidth` 共享语义**：同一键在 image/barcode/qrcode 是内容最大宽，在 checkboxLabel 自动模式是元素总宽上限；属性台按类型分支，契约只登记类型。
- **设计态页码**：设计器按 `rawFormatter` 原文估算宽度，出纸按实际页码变量重算；设计态与实际可能不同。
- **撤销/历史**：投影不额外 `recordHistory`；撤销标签/宽度修改后，投影会在恢复的 options 上重算，历史里不出现单独的「自动宽度」步骤。
- **性能**：每个 auto 元素每次绑定/投影做一次 O(n) 估算，截断为二分 O(n log n)；标签短，开销可忽略；画布每帧只对可见元素投影，未引入 DOM 测量。
- **旧客户端**：未升级的 client/render 不认识 `autoWidth`，按固定 `width` 出纸；模板在旧端视觉可能偏宽/偏窄，属预期。
- **`text` 的范围**：只扩展 `text`；`longText`（多行长文本）仍不支持自动宽度。
- **`text` 单行化**：自动模式强制单行；作者需要多行时关闭自动宽度。

## 12 实施顺序

1. **core 文本测量**：新增 `text-width.ts`，迁移 `flow-list.ts` 的估算，补 `truncateTextToWidthMm` 与测试；`flow-list` 旧导出不变。
2. **core 类型判定**：新增 `element-type.ts` + 测试；data-binder/withPageNumbers/html-generator/canvas 改用 `resolveElementType`（嵌套 `printElementType.type` 行为不变；顶层 `type` 模板由 data-binder/withPageNumbers 原来的漏判变为与 html-generator 一致，属修正）。
3. **core 复选框自动宽**：`auto-width.ts` 新增 `normalizeAutoWidthLabel`；`checkbox.ts` 新增 `resolveCheckboxAutoWidthFixedMm`/`resolveCheckboxAutoWidthMm`，导出；补单测（含 12.001、bolder、空标签）。
4. **core 出纸链路**：data-binder 绑定后投影；withPageNumbers 逐页重算；html-generator 的复选框分支用 Core 截断文本、强制单行、去 `data-fit`；补测试。
5. **canvas store**：`resolveInitialPages`/构造函数/`updateElement`/`updateElements`/`livePatch`/`commitLive` 投影；补 store 测试。
6. **canvas 元素与属性台**：`checkboxLabelContent` 截断；`renderDesignElement` dynamic 预览宽；`elementPane` 开关/W/reset/隐藏选项；`multiElementPane` 保持；`property-search` 与 i18n；补测试。
7. **contract**：`OPTION_META`、`kinds` notes、契约测试；确认新 strict 接受。
8. **OFD**：`cw/ch` 扣边框；`textLine` 截断；`normalizeFontWeight`；补 OFD 测试。
9. **集成与验收**：render/client 集成；Playwright 裁切断言；采样夹具；`npm run build` + 各 workspace 测试；手工对照 PDF。
10. **文档与提交**：设计文档、能力标识、限制说明；中文提交信息；按验收清单收尾。
11. **text 元素扩展**：`auto-width.ts` 的 `resolveTextAutoWidth*`/`resolveElementAutoWidth*`；data-binder/withPageNumbers/store 改用元素级入口；HTML/canvas/OFD 的 `text` 分支；属性台 `ps-width` 与开关；契约 notes 与测试；采样夹具。可与第 3–8 步的 checkbox 主体分批合并，`autoWidth` 默认 false 保证存量输出不变。

每步独立可构建、可测试；`autoWidth` 默认 false，前 7 步除第 2 步顶层 `type` 判定修正外，不改变存量模板输出，可分批合并。第 8 步 OFD 的 `cw/ch` 边框修正会让带元素边框的存量 checkboxLabel 内容盒与 HTML 对齐（无边框模板不变），`fontWeight` 的 `bolder`/数值粗体口径也会让存量模板的 OFD 字重与 HTML 对齐，需随该步单独验收。

## 13 影响面与风险

| 区域 | 文件/模块 | 改动 | 风险 |
| --- | --- | --- | --- |
| core 文本 | `packages/core/src/render/text-width.ts`（新）、`flow-list.ts` | 迁移估算、新增截断 | 系数与旧 `flow-list` 必须逐字一致；测试兜底 |
| core 复选框 | `packages/core/src/render/checkbox.ts`、`fonts.ts` | 自动宽、固定构件、`normalizeFontWeight` | 固定构件/边框口径易错；样例与单测覆盖 |
| core 类型 | `packages/core/src/designer/utils/element-type.ts`（新）、`data-binder.ts`、`html-generator.ts` | 统一类型判定 | 顶层 `type` 模板由漏判变为正确；补修正测试 |
| core 出纸 | `data-binder.ts`、`html-generator.ts` | 绑定/逐页投影、HTML 截断、去 `data-fit` | 非自动输出必须逐字不变；快照/逐字断言 |
| canvas | `packages/canvas/src/core/store.ts`、`src/shell/elements.ts`、`property-panel.ts` | 投影、画布截断、dynamic 预览、属性台 | 投影时机/历史；多选与吸附仍静态 |
| canvas i18n/搜索 | `packages/core/src/i18n/*`、`property-search.ts` | 新 key、提示、关键词 | 三语同步；派生 `locale-keys.json` 不手改 |
| contract | `option-meta.ts`、`kinds.ts`、测试 | flag、notes、严格校验 | 旧 strict 不兼容，文档写明 |
| OFD | `marketplace/plugins/export-ofd/src/exporter.ts` | 边框扣减、文本截断、字重 | 不改边框绘制；非自动、无元素边框且未用 `bolder`/数值粗体时结果不变，带边框为 `cw/ch` 修正 |
| render/client | `services/render`、`clients/client` 测试 | 集成/Playwright 断言 | 仅测试；真实出纸一致性 |
| core 文本元素 | `packages/core/src/render/auto-width.ts`（新）、`text-width.ts` | text 固定构件/结算、元素级分派 | 与 checkbox 共用公式；样例与单测覆盖 |
| canvas text | `packages/canvas/src/shell/elements.ts`、`property-panel.ts` | 文本截断、W 字段、隐藏选项 | 通用 W 字段按类型分支；非自动输出不变 |
| OFD text | `marketplace/plugins/export-ofd/src/exporter.ts` | 文本行截断、边框/内边距扣减 | 非自动多行输出必须逐字不变 |
| 分页 | `pagination-engine.ts` | 不改 | 宽度变化若影响分页流，补跑分页回归 |
| 依赖/分层 | 无新依赖 | core 纯 TS；canvas 走 `core/designer` 子路径 | 不引入 Vue/React/Lit；无 px 写回 |

**性能**：自动宽度只在投影/绑定/渲染时对单个元素做一次文本估算与截断；无 DOM 测量、无新依赖、无每帧全局扫描。采样四行规模可忽略。

**回滚**：`autoWidth` 默认 false；关闭开关即恢复固定宽与原有文本选项；模板删除 `autoWidth`/`maxWidth` 后与旧模板一致。代码层第 3–7 步可独立回退，不影响存量输出；第 2 步回退会恢复 data-binder/withPageNumbers 对顶层 `type` 的漏判；第 8 步回退会恢复 OFD 旧边框/字重口径（与 HTML 不一致），需单独决策。

**待复核点**：本版按 codex 评审 13 项修订，并含 2026-12-14 owner 的 `text` 扩展；重点复核 §4.5 取整不越界、§5.5 写入时机、§6.1/§6.3 可见文本同构、§7.1/§7.4 W/reset 交互、§10.4 render/client 断言。复核通过后再进入 writing-plans。
