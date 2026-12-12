# checkboxLabel 内容自适应宽度与最大宽度（设计）

> 状态：**设计定稿（待实现）**
> 创建日期：2026-12-12
> 能力标识：`checkbox-auto-width-v1`
> 适用范围：内置 `checkboxLabel` 元素
> 关联：`docs/print-template-requirements/sample-registration-form.pdf`（动物类别视觉目标）、`docs/superpowers/specs/2026-12-10-checkbox-element-and-cell-container-design.md`、`docs/superpowers/specs/2026-12-10-sample-registration-unified-design.md`

## 0 文档定位与术语

本文是「checkboxLabel 宽度随标签内容单行伸缩、可设最大宽度」的唯一规范来源，定义数据模型、Core 纯逻辑测量口径、出纸/OFD/画布生效路径、设计器交互、契约与测试。实现不得在任一渲染端另写测量或裁剪公式。

| 术语 | 含义 |
| --- | --- |
| 自动宽度 | `autoWidth: true` 时元素总宽由标签单行内容决定 |
| 最大宽度 | `maxWidth`（mm），自动宽度下元素总宽上限，含元素边框与内边距 |
| 实际宽度 | `options.width`，当前画布帧与落纸使用的元素总宽 |
| 固定构件 | 元素左右边框 + 左右内边距 + 方框边长 + 标签间距 |
| 设计态投影 | 设计器 store 用当前设计态标签调用 Core，把结果写回 `options.width` |
| 绑定后宽度 | data-binder 用求值后的标签调用 Core，写入绑定副本的 `width` |
| 采样行 | 采样登记表「动物类别」四行勾选项：种/蛋/肉；猪/种猪/仔猪/育肥猪/商品猪；鸡/鸭/鹅/鸽子/野鸟；奶牛/其他牛/羊 |

## 1 目标与非目标

### 1.1 目标

1. `checkboxLabel` 可开启自动宽度：宽度 = 标签单行内容宽 + 方框 + 间距 + 内边距 + 元素边框，单行裁剪，可设最大宽度。
2. 设计态与出纸共用同一 Core 纯 TS 测量口径；浏览器预览、`services/render` PDF、`clients/client` 静默打印、OFD 导出不依赖各端 DOM 测量。
3. `maxWidth` 是模板权威上限；`width` 保留为当前实际宽度，旧运行时仍可渲染存量模板。
4. 自动宽度默认关闭，新元素与存量模板行为不变；作者在属性台显式开启。
5. 属性台可开启/关闭、设置最大宽度，并有帮助提示说明 W 的语义变化。
6. 采样登记表「动物类别」的每个选项可作为独立 `checkboxLabel` 排成四行，框与标签紧贴，视觉对齐参考 PDF。

### 1.2 非目标

- 不折行、不缩字、不多行；标签始终单行，换行符按空格处理。
- 不做自动排版/流式重排：只改元素自身宽度，不移动相邻元素；相邻元素仍由作者绝对定位。
- 不做 DOM 测量、字体度量校准或 Canvas measureText；不按字体族精确测量。
- 不把自动宽度扩展到 `text`/`longText`/`table`/`flowList` 等其他类型。
- 不新增单元格容器/流式容器；不改变表格单元格布局。
- 不实现 OFD 的省略号裁剪、OFD 的 checkboxLabel 元素级边框。
- 不修复 OFD 页码复选框不替换页码的既有局限。
- 不实现「自动宽度 + 自动换行/自动高度」的组合。
- 不引入 px；模板与纸面仍只用 mm/pt。

### 1.3 约束

- 单位：几何 mm、字号与边框宽度 pt；CSS px 仅限设计器 DOM 量测与面板 UI，且必须经 `packages/core/src/unit-system.ts` 换算回 mm（`packages/core/src/unit-system.px-rule.test.ts`）。
- 分层：`core` 纯逻辑 → `plugin-kit` → `canvas` → 宿主；本能力是内置元素，测量函数在 `core`，canvas 只消费。
- 同构：测量与裁剪判据在 `core` 单点维护，禁止在 html-generator、canvas、OFD 各写一份。
- 单一真源：文本宽度系数只在 `packages/core/src/render/text-width.ts`；`flow-list.ts` 保留旧导出，不复制系数。
- 契约：新增 option 键同步 `packages/contract/src/option-meta.ts`（`Record<OptionKey, Meta>` 编译期闸门）与 `kinds.ts`。
- i18n：属性台文案与提示走 `packages/core/src/i18n`，三语同步，不硬编码中英文。
- 安全：不引入 `eval`/`new Function`/未净化 HTML；标签仍按现有文本节点输出。
- 最小实现、外科手术式修改；不顺手重构无关代码。

## 2 用户决策记录

| 决策点 | 结论 | 理由 |
| --- | --- | --- |
| Q1 自动宽度在哪端生效 | 出纸按数据实时自适应；测量与裁剪全部用 Core 纯 TS 实现 | 数据驱动标签长度在出纸时才确定；三端同一口径，避免 DOM 测量差异 |
| Q2 超过最大宽度 | 单行裁剪：宽度 = min(内容宽 + 方框 + 间距 + 内边距, 最大宽度)，标签单行、超限裁剪（可带省略号） | 保持行高与字号稳定；折行会破坏采样行版式，缩字不可读 |
| Q3 默认启用范围 | 新元素与存量模板全部默认关闭，作者在属性台手动开启 | 存量模板零行为变化；自动宽度是作者显式选择 |
| Q4 自动模式 W 与缩放 | W 输入框的值即最大宽度；画布仍显示实际宽度；W 旁加帮助图标说明 | 避免「设计宽度/实际宽度」两套字段；帮助图标消除 W 值小于可视帧宽的疑惑 |

## 3 数据模型

### 3.1 字段

在 `packages/core/src/designer/types.ts` 的 `ElementOptions` 新增/复用：

| 字段 | 类型 | 缺省 | 语义 |
| --- | --- | --- | --- |
| `autoWidth` | `boolean` | `false` | 是否按标签内容自动计算元素总宽；仅 `checkboxLabel` 消费 |
| `maxWidth` | `number`（mm） | `undefined` | 自动宽度下元素总宽上限；含元素边框与内边距；`undefined`/非正数 = 不限制 |
| `width` | `number`（mm） | 必填（工厂 20） | 当前实际宽度；自动模式下由 Core 投影/绑定写入 |

`autoWidth` 放入 checkboxLabel 字段区（`types.ts:468-499`）；`maxWidth` 复用已有字段（`types.ts:429`），更新注释说明对 checkboxLabel 是「元素总宽上限」，对 image/barcode/qrcode 仍是「内容最大宽」。

### 3.2 字段职责与向后兼容

- 模板以 `maxWidth` 为权威上限，`width` 不再承担上限职责。原因：若把首次投影后的 `width` 当上限，后续换成长标签会被棘轮锁死，无法再变宽。
- 作者在属性台开启自动宽度时，一次性把当前 `width` 写入 `maxWidth`（不低于 W 最小值），之后上限只由 `maxWidth` 决定。
- 手写 JSON 只给 `autoWidth: true` 不给 `maxWidth`：按内容宽输出，不封顶；属性台 W 显示当前实际宽度，首次提交才写入 `maxWidth`。
- 旧运行时读到未知 `autoWidth`：按 `width` 固定宽渲染；模板仍可用。新运行时读旧模板：无 `autoWidth`，按固定宽渲染，逐字不变。
- 自动模式的 `width` 会持久化为投影值；重新加载时 store 再投影一次，结果幂等；`maxWidth` 不因投影改变。
- 单位：`maxWidth` 与 `width` 都是 mm；模板必须显式 `unit: 'mm'`（契约/加载归一化既有要求）。

### 3.3 与 image/barcode 的 maxWidth 区别

`maxWidth` 是共享键，但语义按类型解释：

- image/barcode/qrcode：内容（图片/条码/二维码）的最大宽，元素盒宽仍由 `width` 决定；属性台 `cd-max-width`（`property-panel.ts:370-373`，i18n `propertyPanel.k262`）。
- checkboxLabel 自动宽度：元素总宽上限（含元素边框、内边距、方框、间距、标签），属性台 W 字段读写，不再显示 `cd-max-width`。
- 不在同一个元素上同时出现两种语义；属性台按类型分支，契约 `OPTION_META` 仍只登记键类型。

### 3.4 契约与类型

- `packages/contract/src/option-meta.ts`：`OPTION_META` 的 flag 组（`:46-48`）加 `'autoWidth'`；`maxWidth` 已在 mm 组（`:36`）。
- `packages/contract/src/kinds.ts:29`：`checkboxLabel` 的 `notes` 补「`autoWidth` 开启后 `maxWidth` 为元素总宽上限，标签超出单行裁剪」；`requiredOptionKeys` 不变（`width` 仍必填，作为当前实际宽度）。
- `packages/contract/src/__tests__/checkbox.test.ts`：接受 `autoWidth: true`，拒绝字符串；`maxWidth` 非数字拒绝（沿用 mm 组）。
- 不新增持久化「测量宽度」字段；`width` 即投影结果，避免模板出现两套宽度真源。

## 4 Core 测量口径

### 4.1 函数与模块

在 `packages/core/src/render/text-width.ts`（新文件）：

```ts
export interface TextWidthOptions {
  bold?: boolean
  letterSpacingPt?: number
}
export function estimateTextWidthMm(text: string, fontSizePt?: number, options?: TextWidthOptions): number
```

- 从 `packages/core/src/render/flow-list.ts:144-168` 迁入实现，保留旧签名与旧行为；`flow-list.ts` 改为从 `text-width.ts` 引入并继续导出 `estimateTextWidthMm`，现有调用与 `flow-list.spec.ts` 断言不变。
- 系数：CJK/全角 1em；大写字母与数字 0.6em；小写字母 0.5em；半角 ASCII 标点 0.4em；空格 0.28em；其余 0.75em；`em = pointsToMm(fontSizePt ?? 12)`。
- `bold`：仅对 ASCII 字母/数字乘 1.04；CJK 不加宽（避免采样汉字被误判超宽）。
- `letterSpacingPt`：按码点数（`Array.from(text).length`）乘 `pointsToMm(letterSpacingPt)`；负值原样参与，结果由下游 `max(fixed, …)` 兜底。
- 不做字体族分支；CJK 按 1em 与常见宋体/黑体一致，拉丁为近似值。

在 `packages/core/src/render/checkbox.ts`（新增）：

```ts
import type { ElementOptions } from '../designer/types.js'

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
export function resolveCheckboxAutoWidthMm(o: CheckboxAutoWidthInput, label: string): number
```

- 两个函数都是纯函数：只依赖入参与 `unit-system`/`element-border`/`element-padding`/`checkbox` 既有几何函数；不读 DOM、store、Vue。
- `CheckboxAutoWidthInput` 复用 `CheckboxSizingFields`（`checkbox.ts:79-90`）的四边内边距与尺寸字段，避免重复定义；`ElementOptions` 只作类型引用。
- 从 `packages/core/src/index.ts` 与 `packages/core/src/designer/index.ts` 导出，canvas 走 `@worm-print-platform/core/designer` 子路径引入（既有 checkbox 函数同路径）。

### 4.2 标签归一化

```ts
const raw = String(label ?? '')
const normalized = raw.replace(/\s+/g, ' ').trim()
const empty = normalized.length === 0
```

- 换行、制表、连续空格折叠为单空格；首尾 trim。Q2 明确不支持折行。
- 空标签走纯方框分支（§4.5），不参与文本估算。
- 标签来源与出纸一致：`String(options.formatter ?? options.testData ?? '')`；设计态与绑定后使用同一来源，避免「画布显示 A、纸面印 B」。

### 4.3 固定构件

```text
borderLeft  = elementBorderSideMm(o, 'left')
borderRight = elementBorderSideMm(o, 'right')
padLeft     = resolveContentPadding(o).left
padRight    = resolveContentPadding(o).right
boxSize     = resolveCheckboxBoxSizeFromOptions('label', tempWidth(o)).edgeMm
gap         = empty ? 0 : (Number.isFinite(o.labelGap) ? o.labelGap! : 1.5)
fixed       = borderLeft + borderRight + padLeft + padRight + boxSize + gap
```

- 元素边框：`resolveElementBorder('checkboxLabel', o)` 返回 `ElementBordersCss | null`；逐边取 `border?.edges[side] ?? border?.all`，`borderWidth` 是 `${width}pt` 字符串，`parseFloat` 后 `pointsToMm`；`style === 'none'` 或宽度 ≤0 记 0（与 `parseBorder` 同判据）。
- 内边距：`resolveContentPadding(o)` 返回每边 mm；未设/负数按 0（`element-padding.ts:29-36`）。
- 方框：`resolveCheckboxBoxSizeFromOptions('label', o)` 与出纸同口径；label 变体的方框边长在正常字号下与 `width` 无关（显式 `checkboxSize` → 字号 → 内容盒高度）。为避免字号非法回退到 `min(width,height)` 时读取投影宽度形成自反馈，调用前把临时 `width` 提升为 `max(o.width ?? 0, (o.height ?? 0) + padLeft + padRight)`；正常模板结果不变。
- 间距：标签为空时 0，否则 `labelGap ?? 1.5`；与 `resolveCheckboxLabelLayout` 的 gap 判据一致。
- 元素盒是 `border-box`：`width` 含左右边框与内边距，因此固定构件必须把左右边框加回，否则标签会被边框宽度裁掉。

### 4.4 文本宽度

```text
textWidth = estimateTextWidthMm(normalized, o.fontSize ?? 12, {
  bold: isBold(o.fontWeight),
  letterSpacingPt: Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0,
})
```

- `isBold`：`fontWeight === 'bold'` 或数值 ≥600 视为粗体；`'normal'`/未设/非法视为常规。OFD 只识别 `bold`，HTML 支持数值；估算对两者都按同一规则加宽，避免端差。
- 字号：`o.fontSize ?? 12`（`CHECKBOX_DEFAULT_FONT_SIZE_PT = 12`）；≤0 用 12。
- `letterSpacing` 单位 pt（与 `textStyle` 输出一致）；按码点数计，末尾也计，略偏保守，保证不误裁。
- 估算不读字体族与实际字体度量；拉丁字符为近似，若实际字体更宽可能出现省略号（§11 已知限制）。

### 4.5 宽度结算

```text
measured = fixed + textWidth
cap      = Number.isFinite(o.maxWidth) && o.maxWidth! > 0 ? o.maxWidth! : Infinity
width    = empty ? (finiteHeight > 0 ? height : 3.5)
                 : Math.max(fixed, Math.min(measured, cap))
return Math.ceil(width * 100) / 100
```

- 非空标签：`width` 不小于固定构件；`maxWidth < fixed` 时取 `fixed`，标签可用宽归零，方框/间距/内边距不被裁。属性台 W 最小值相应取 `max(4, ceil(fixed * 2) / 2)`。
- 空标签：`width = height`（正方形纯方框），`maxWidth` 不参与，避免把方框裁成非正方；`height` 非法/≤0 时用 3.5mm（工厂默认）。
- 舍入：向上取整到 0.01mm，避免 0.004mm 级不足触发省略号；不使用 px。
- 非法值：`maxWidth` 为 NaN/≤0 视为不限制；`fontSize` ≤0 用 12；`letterSpacing` 非有限数用 0；`label` 非字符串先 `String`。所有兜底都不改变正常模板结果。
- 不依赖 `checked`/`checkedStyle`/`checkedColor`/`checkboxRadius`/`boxBorder*`；这些只影响方框内部绘制，不影响宽度。

### 4.6 样例宽度

条件：`fontSize 10pt`、`height 6mm`、`checkboxSizeMode: 'fontSize'`、`labelGap 1.5`、无元素边框/内边距。

- `boxSize = pointsToMm(10) = 3.5278mm`；`fixed = 3.5278 + 1.5 = 5.0278mm`。
- 1 个汉字（种/蛋/肉/猪/鸡/鸭/鹅/羊）：`5.0278 + 3.5278 = 8.5556 → 8.56mm`。
- 2 个汉字（种猪/仔猪/鸽子/野鸟/奶牛）：`5.0278 + 7.0556 = 12.0834 → 12.09mm`。
- 3 个汉字（育肥猪/商品猪/其他牛）：`5.0278 + 10.5834 = 15.6112 → 15.62mm`。
- 元素边框 0.75pt 左右各一：`+2 × 0.2646 = +0.5292mm` → `9.09 / 12.62 / 16.15mm`。
- `maxWidth = 12`：3 字标签宽 12，标签可用宽 `12 − 5.0278 = 6.9722mm`，单行裁剪（带省略号）。
- `maxWidth = 4`（< fixed）：宽 5.03mm，标签可用宽 0；属性台 W 最小值 5.5mm（`ceil(5.0278 × 2) / 2`）。
- 采样四行：第 1 行 3 个 1 字标签；第 2 行 1 字 + 2 字 + 2 字 + 3 字 + 3 字；第 3 行 1 字 ×3 + 2 字 ×2；第 4 行 2 字 + 3 字 + 1 字。各元素按上表宽度绝对定位，行内间距由作者设定；自动宽度只保证每个框与标签紧贴。

## 5 生效路径与数据流

### 5.1 出纸绑定（data-binder）

`packages/core/src/render/data-binder.ts:162-234 bindElement` 是绑定后统一落实际宽度的单点：

- `cloned = { ...el, options: { ...el.options } }`；不修改模板原对象。
- checkboxLabel 先 `migrateCheckboxLegacyOptions`（`:170-172`）；formatter 求值（`:177-192`）：引用页码 → `rawFormatter`；否则 `evaluateTemplate(raw, data, example)`，`example` 取 `exampleValue` 或 `getDefaultExampleValue(type)`。
- 求值 `checked`（`:195-197`）、处理 image/table/flowList/插件 binding（`:213-232`）之后，若 `cloned.printElementType.type === 'checkboxLabel'` 且 `cloned.options.autoWidth === true`：
  - `label = String(cloned.options.formatter ?? cloned.options.testData ?? '')`；
  - `cloned.options.width = resolveCheckboxAutoWidthMm(cloned.options, label)`。
- 放在函数末尾保证插件/表格等后续写入不会覆盖宽度；内置 checkboxLabel 无插件 binding，顺序仍按此约束。
- `rawFormatter` 时 formatter 仍是原始表达式，宽度是设计态近似；`withPageNumbers` 按页重算（§5.2）。绑定失败回退 example 时，宽度与打印标签同源，不会出现「宽度按真实数据、文字按示例」的分叉。

### 5.2 页码重算（withPageNumbers）

`packages/core/src/render/html-generator.ts:353-369 withPageNumbers` 遍历 `template.elements/header/footer`，对 `options.rawFormatter` 为 string 的元素返回 `{ ...el, options: { ...el.options, formatter: evaluateTemplate(raw, pageVarsContext(vars)) } }`。

- 在此 return 前，若 `type === 'checkboxLabel'` 且 `autoWidth === true`，用新 `formatter` 调 `resolveCheckboxAutoWidthMm` 覆盖 `options.width`。
- 页码标签（如 `{pageIndex}`）在每页宽度可能不同；HTML/PDF/client 走该函数逐页一致。
- OFD 导出当前不替换页码（既有局限），页码复选框的 OFD 宽度按绑定时的 `width`；设计不修复，文档标注（§11）。

### 5.3 设计器投影（store）

`packages/canvas/src/core/store.ts` 用同一 Core 函数把设计态实际宽度投影回 `options.width`，画布帧、选中框、吸附、多选联合框继续读 `options.width`，零改动：

- `resolveInitialPages`（`:72-84`）在 `toRuntimePool(normalizeTemplateUnits(p))` 之后遍历 `page.elements`（`toRuntimePool:34-54` 已把 content/header/footer 三区摊平并打 zone 标），对 auto 元素投影。覆盖构造与 `loadTemplate`。
- 构造函数（`:127-134`）另外 append `initialElements`，append 后对这批元素再投影一次（`resolveInitialPages` 未覆盖）。
- `updateElement`（`:415-422`）：`recordHistory → Object.assign(el.options, patch) → syncTableElementSize → emit`；投影插在 `Object.assign` 后、`emit` 前，不额外 `recordHistory`。
- `updateElements`（`:425-458`）：过滤 locked、钳 width/height、table 分支 `scaleTableMatrix`、其余 `Object.assign`；循环后、`emit` 前投影；auto 元素的 width 被重算回内容宽。
- `livePatch`（`:342-347`）只写 live 层；对 auto 元素按 live options 投影 `width`，保证纵向缩放预览宽度随高度实时变化。
- `commitLive`（`:350-360`）：`recordHistory → Object.assign(target.options, el.options) → clear → emit`；assign 后投影，兜底 live 横向宽度。
- 投影直接写 `options.width`（不 emit、不递归），随后的 `emit` 统一通知；`geoSig`（`:411-413`）含 width，订阅方自然刷新。
- 设计态标签取 `formatter ?? testData` 原始值（页码表达式按原文估算），与画布显示的文字一致；数据预览/打印用绑定后的标签，宽度随数据变化。

### 5.4 数据流

```text
模板: autoWidth=true, maxWidth, formatter, fontSize, height, ...
  ├─ 设计器
  │   resolveInitialPages / updateElement / updateElements / livePatch / commitLive
  │     → resolveCheckboxAutoWidthMm(设计态标签) → options.width
  │     → 画布帧 / 选中框 / 吸附 / 多选联合框
  └─ 出纸
      bindElement → formatter 求值 → resolveCheckboxAutoWidthMm(绑定标签) → bound.options.width
        → html-generator（HTML/PDF/client） / export-ofd
      withPageNumbers → 对 rawFormatter 逐页重算 width → html-generator
```

### 5.5 宽度消费者盘点

以下均直接读 `options.width`，投影/绑定后自动生效，不需要改：

- `packages/core/src/designer/interactions/adsorb.ts:31 computeUnionRect`、`:77 computeAdsorb`、`:238 computeResizeAdsorb`。
- `packages/core/src/designer/interactions/useAlign.ts:11 resolveElementBoxes(element.options).margin`。
- `packages/canvas/src/shell/canvas.ts:98` 多选联合框、`:115` 多选联合手柄。
- `packages/canvas/src/print-designer.ts:1131/1533/1760-1831`。
- `packages/canvas/src/core/store.ts:411-413 geoSig`。
- `packages/canvas/src/print-designer.ts:741 getGeometryWarnings/collectPrintWarnings`。

## 6 渲染结构

### 6.1 HTML 出纸

非自动模式逐字不变。自动模式改 `packages/core/src/render/html-generator.ts:620-685` 复选框分支：

- `fit = 'clip'`：忽略 `textFit: 'shrink'`；不输出 `data-fit`/`fitAttrs`（`:495-499` 跳过）。
- 标签容器保留 `flex:1;min-width:0;align-self:stretch;overflow:hidden;` + `textStyle` + gap margin；`labelPosition` 决定先后。
- 容器内再包一层 span，标签文本放进 span：

```html
<span style="display:block;width:100%;min-width:0;flex:none;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;">标签</span>
```

- 原因：`textStyle` 在 `verticalAlign` 时给容器输出 `display:flex;align-items:…`（`:413-450`），`text-overflow` 对 flex 容器的匿名文本项不生效；span 是块级、`width:100%`、`flex:none`，省略号才生效。span 继承外层字号/字重/字距/颜色/`text-align`；外层继续负责垂直对齐与 `textAlign` 的 flex 对齐。
- `white-space:nowrap;text-overflow:ellipsis` 同时落在 span 与外层容器的 `whiteSpaceStyle`/`elementFitStyle` 上不会冲突；自动模式不依赖 `wordWrap` 设置，始终单行。
- 纯方框（标签为空）仍走 `:634` 的纯方框分支，不产生 span；auto 宽度此时等于 height，方框正方形。

### 6.2 画布

`packages/canvas/src/shell/elements.ts:223-298 checkboxLabelContent` 与出纸同构：

- 标签容器保留 `textLikeStyle` + `width:auto;flex:1 1 0;min-width:0` + gap margin。
- 自动模式在容器内加同样的 span；`fitDataset(el)`（`:315-323`）在 auto 时返回空对象，画布不挂 `data-fit` 探针。
- 画布帧宽来自 store 投影的 `options.width`；选中框/手柄同样读 `options.width`，无需单独测量。
- 非自动模式 DOM 结构不变，存量视觉零变化。

### 6.3 OFD 导出

`marketplace/plugins/export-ofd/src/exporter.ts:515-593`：

- 只消费 data-binder 写入的 `o.width`；`wMm = Number(o.width)` 即自动/固定后的实际宽。
- `padding = resolveContentPadding(o)`；`cw = wMm - padding.left - padding.right`；`ch` 同理；`boxEdgeMm = resolveCheckboxBoxSizeFromOptions(isEmpty ? 'box' : 'label', o).edgeMm`；`layout = resolveCheckboxLabelLayout({ width: cw, height: ch, label, labelGap, labelPosition, boxEdgeMm })`；`textLine.widthMm = layout.labelWidth`。
- OFD 不画 checkboxLabel 元素边框（`exporter.ts:488-512` 只画 hline/vline/rect/oval 自身边框），而自动宽含边框：OFD 的文本可用宽比 HTML 多出左右边框宽，不会裁切，可能略松；接受该端差。
- OFD 文本对象按 `boundary=[x,y,max(widthMm,1),max(heightMm,sizeMm)]` 落盘（`:818-848`），不做省略号/字符裁剪；封顶时文本可能溢出元素边界。本次不实现 OFD 省略号（§11）。
- 页码复选框不做页码替换（既有），宽度按绑定时的 `width`。

## 7 设计器交互

### 7.1 属性台

在 `packages/canvas/src/shell/property-panel.ts:253-308` 勾选分组顶部（标签内容之后、几何之前）加开关：

- 控件：`switchField`（`:68-76`）标签「宽度随内容」（i18n k361），带 tip（k362）；`reset` 为 `patch({ autoWidth: undefined })`。
- 开启：`patch({ autoWidth: true, maxWidth: Math.max(o.width ?? 0, Math.ceil(fixedMm * 2) / 2, 4) })`，`fixedMm` 由 Core `resolveCheckboxAutoWidthFixedMm` 算；关闭：`patch({ autoWidth: false })`，保留 `maxWidth` 供再次开启。
- 位置尺寸组 W（`:130`）在自动模式改为 `fieldHelp` + `stepper`（`numField` 不支持 tip，不能直接用），显示 `o.maxWidth ?? o.width`，`onCommit` 写 `patch({ maxWidth: v })`；`min = Math.max(4, Math.ceil(fixedMm * 2) / 2)`，`step: 0.5`；无 reset（`stepper` 空输入恢复当前值，不会提交 `undefined`，UI 不能清空 `maxWidth`）。
- W 的 tip（k363）说明「最大宽度；标签超出时单行裁剪；数值不小于方框、间距与内边距之和」。
- 固定模式 W 行为不变：`numField(o.width, v => patch({ width: v }), { min: 4 })`。
- 多选属性台（`multiElementPane:697-722`）：W 批量（`:709`）写 shared `width`；auto 元素投影会覆盖，等于无效。本次不提供多选批量 `maxWidth`，作者逐个设置。
- 属性搜索：开关标签可搜索；tip 不进搜索文本。

### 7.2 缩放与手柄

- 单选 auto 元素：手柄只保留 `n`/`s`（`RESIZE_POINTS` 在 `packages/core/src/designer/interactions/useResize.ts:23`，渲染在 `elements.ts:469-478`）；横向手柄隐藏，避免用户拖了宽度又被投影拉回。
- 横向缩放：`print-designer.ts:1862-1936` 在 `livePatch` 前过滤 auto 元素的横向分量（`width`/`left` 保持 origin，纵向 `top`/`height` 保留）；`commitLive`（`:1957`）后 store 再投影。
- 纵向缩放：高度变化 → 投影宽度随方框/字号/内容盒高度变化；`livePatch` 已实时投影，预览不跳。
- 多选：联合手柄保留（`canvas.ts:115`）；auto 元素忽略横向分量，跟随纵向；其他元素正常缩放。
- 吸附/对齐/联合框读取投影后的 `options.width`，无需改。

### 7.3 i18n

新增三键（当前 shell 末键 `propertyPanel.k360`，下一可用 k361+）：

| 键 | zh | en | th |
| --- | --- | --- | --- |
| `propertyPanel.k361` | 宽度随内容 | Width fits content | ความกว้างตามเนื้อหา |
| `propertyPanel.k362` | 开启后宽度随标签文字自动伸缩，上方 W 变为最大宽度；标签超出时单行裁剪。 | When enabled, the width follows the label text and W becomes the maximum width. Overflowing labels are clipped on one line. | เมื่อเปิดใช้ ความกว้างจะปรับตามข้อความป้าย และ W จะเป็นความกว้างสูงสุด ข้อความที่เกินจะถูกตัดในบรรทัดเดียว |
| `propertyPanel.k363` | 最大宽度：标签超出时单行裁剪；数值不小于方框、间距与内边距之和。 | Maximum width: overflowing labels are clipped on one line. The value cannot be smaller than the box, gap, and padding. | ความกว้างสูงสุด: ข้อความที่เกินจะถูกตัดในบรรทัดเดียว ค่าต้องไม่น้อยกว่าผลรวมของกล่อง ช่องว่าง และระยะขอบ |

- 同步 `packages/core/src/i18n/messages/shell-zh.ts`/`shell-en.ts`/`shell-th.ts` 与 `packages/core/src/i18n/locale-keys.json`；三语键集一致（`__tests__/locale-keys.spec.ts`、`bundle.spec.ts`）。
- 所有属性台文案走 `t()`；不硬编码中英文。

## 8 错误处理与边界

- `maxWidth` 为 NaN/≤0/未设：不封顶（`Infinity`）。
- `maxWidth < fixed`：宽度取 `fixed`，标签可用宽 0；属性台最小值阻止正常编辑进入该区间，手写 JSON 也能安全渲染。
- 空标签：宽度 = height；`maxWidth` 不参与；属性台 W 显示但 dormant，切回固定宽/填写标签后恢复语义。
- `autoWidth: true` 但无 `maxWidth`：按内容宽不封顶；属性台 W 首次提交写入 `maxWidth`。
- 标签含换行/连续空格：按单行归一化（`\s+ → ' '` + trim），不会撑高；不折行。
- 字号非法：文本估算用 12pt；方框沿用 `resolveCheckboxBoxSizeFromOptions` 的兜底；属性台正常范围不触发。
- 字体族/实际字体比估算宽：拉丁字符可能出现省略号；建议用显式 `fontSize`/`maxWidth` 校正；CJK 按 1em 与常见宋体一致。本次不加安全边距，保持与 `flow-list` 同一估算口径（§11）。
- 页码：`rawFormatter` 的设计态宽度是近似；HTML/PDF/client 由 `withPageNumbers` 逐页重算；OFD 页码复选框按绑定宽度，既有局限。
- 旧运行时：忽略 `autoWidth`，按持久化的 `width` 渲染；模板不损坏。
- 保存/加载：`width` 随模板保存为投影值；`maxWidth` 权威；重新加载投影幂等；不新增迁移。
- 递归/历史：投影直接赋值、不 emit；`recordHistory` 仍在变更前执行，撤销恢复旧 options；无额外历史。
- 单位：所有计算在 mm；`fontSize`/`letterSpacing`/边框宽度先由 pt 转 mm；不产生 px；`unit-system.px-rule.test.ts` 守门。

## 9 契约与兼容

- `types.ts`：新增 `autoWidth?: boolean`；更新 `maxWidth` 注释（image/barcode/qrcode 内容最大宽；checkboxLabel 自动宽元素总宽上限）。
- `option-meta.ts`：flag 组加 `autoWidth`；`maxWidth` 留在 mm 组。
- `kinds.ts`：`checkboxLabel.notes` 补自动宽/单行裁剪；`requiredOptionKeys` 不变。
- 模板 JSON：`checkboxLabel` 仍要求 `width`；`autoWidth` 可选布尔；`maxWidth` 可选 mm 数字；`unit: 'mm'`。
- 默认值：工厂不写 `autoWidth`/`maxWidth`，行为与今天一致；`migrateCheckboxLegacyOptions` 不涉及这两个键。
- 元素能力：`fixedHeight: true` 不变；`defaultTextFit: 'clip'` 不变；自动模式在渲染时忽略 shrink，不改能力表。
- 不新增元素类型、不新增插件、不改 `packages/contract` 的 schema 结构（只登记 option 键）。
- 旧模板/旧运行时双向兼容；新模板在旧运行时至少按 `width` 固定宽渲染，不静默消失。

## 10 测试与验收

### 10.1 Core

- `packages/core/src/render/__tests__/text-width.spec.ts`（新）：CJK 1em、ASCII 大写/小写/数字/标点/空格、`bold` +4%、`letterSpacingPt` 按码点、空串、字号缺省 12、与旧 `flow-list` 断言一致。
- `packages/core/src/render/checkbox.test.ts`（扩展）：`resolveCheckboxAutoWidthFixedMm` 的边框/内边距/方框/间距；`resolveCheckboxAutoWidthMm` 的 1/2/3 汉字（8.56/12.09/15.62）、`maxWidth` 封顶（12→12）、`maxWidth < fixed`（4→5.03）、空标签=height、元素边框 0.75pt（+0.53）、labelPosition right 同宽、无 maxWidth 不封顶、换行/多空格归一化、字号/字距/粗体、`fixed` 与 `resolveCheckboxLabelLayout` 一致。
- `packages/core/src/render/checkbox-render.test.ts`（扩展）：auto 时标签 HTML 含 span 的 `text-overflow:ellipsis`/`white-space:nowrap`；无 `data-fit`（即使 `textFit:'shrink'`）；纯方框无 span；非 auto 输出逐字不变。
- `packages/core/src/render/__tests__/data-binder.test.ts`（扩展）：formatter `{name}` + `autoWidth` + `maxWidth` 绑定后 `width` 等于 Core 期望；模板原 width 不被改写；空标签=height；rawFormatter 保留 `rawFormatter`。
- `packages/core/src/render/__tests__/html-generator.test.ts`（扩展）：`withPageNumbers` 对 rawFormatter 的 auto 元素逐页宽度不同；非页码元素宽度不变。

### 10.2 Canvas

- `packages/canvas/src/__tests__/store.spec.ts`（扩展）：`updateElement` 改 formatter/fontSize 后 width 投影；`updateElements` 批量；`loadTemplate` 投影；`commitLive` 投影；撤销恢复旧 width；历史不额外增加。
- `packages/canvas/src/__tests__/checkbox-element.spec.ts`（扩展）：auto 标签含 span；无 data-fit；纯方框无 span；非 auto 结构不变。
- `packages/canvas/src/__tests__/snap-multiresize.spec.ts`（扩展）：单选 auto 手柄仅 n/s；横向拖拽 width/left 不变；多选 auto 元素忽略横向、跟随纵向；联合框读投影宽。
- `packages/canvas/src/__tests__/format-checkbox.spec.ts`（扩展）：勾选分组有「宽度随内容」开关；开启写入 autoWidth/maxWidth；W 在 auto 模式有 `.pd-help` 且提交写 maxWidth；关闭保留 maxWidth；三语键存在。

### 10.3 契约与 OFD

- `packages/contract/src/__tests__/checkbox.test.ts`（扩展）：`autoWidth: true` 通过；字符串拒绝；`maxWidth` mm 数字通过/非数字拒绝。
- `marketplace/plugins/export-ofd/src/__tests__/export-ofd.spec.ts`（扩展）：auto + maxWidth 绑定后 OFD textLine 的 widthMm/文本位置随绑定宽度变化；不画元素边框的既有行为不变。

### 10.4 命令与人工验收

```bash
npm run build
npm test -w @worm-print-platform/core
npm test -w @worm-print-platform/canvas
npm test -w @worm-print-platform/contract
npm test -w @worm-print-platform/plugin-export-ofd
npm run test:pagination   # 宽度影响分页布局，保守回归
```

- 人工：Vue3 demo、`services/render` PDF、Electron 客户端、OFD 导出各放一份采样四行模板（每个选项独立 checkboxLabel，`fontSize 10`、`height 6`、`labelGap 1.5`、`autoWidth: true`、`maxWidth: 20`），对照 `docs/print-template-requirements/sample-registration-form.pdf` 检查框/标签紧贴、行内不重叠、超长标签单行省略；再改 `maxWidth: 12` 验证 3 字标签裁剪。
- 单位守卫：`packages/core/src/unit-system.px-rule.test.ts` 必须绿；模板与样式中不出现 px。
- 不修改 `demos/templates/template-sampling-form.json` 的既有字形夹具；采样四行可另建演示模板/测试模板，避免污染契约夹具。

## 11 已知限制与后续观察

- 字体估算为纯 TS 近似：CJK 按 1em 与常见宋体一致；拉丁字符用平均系数，实际字体更宽时可能出现省略号。本次不加安全边距，保持与 `flow-list` 同口径；若验收出现误裁，再单独评估安全边距，不混入本次。
- OFD 不做文本省略号与元素级边框：封顶时文本可能溢出边界，OFD 文本可用宽略大于 HTML。要完全一致需另加 Core 截断函数与 OFD 文本裁剪，属独立任务。
- OFD 页码复选框不替换页码：既有局限，本次不修复；页码自动宽在 OFD 上按绑定宽度。
- 绝对布局不重排：自动宽度只改元素自身宽度，不改相邻元素位置；数据变化导致标签变长时可能重叠，作者用 `maxWidth` 或固定文案/间距控制。
- 自动宽度不参与 `autoHeight`/折行：行高固定；多行标签按单行归一化。
- 多选 W 批量对 auto 元素无效；横向缩放手柄隐藏；作者通过 W（maxWidth）调整上限。
- 属性台没有「清空最大宽度」入口：`stepper` 空输入恢复当前值；需要不限宽时手写 JSON 删除 `maxWidth`，或后续单独加「不限制」开关。
- 旧运行时忽略 `autoWidth`：按持久化 `width` 渲染；升级后重新投影。
- 默认 `fontSize` 为 12pt（未显式设置时），页面/主题默认字号不参与估算；模板应显式设字号以获得精确宽度。

## 12 实施顺序

1. `packages/core/src/render/text-width.ts`：迁入估算 + bold/letterSpacing + 单测；`flow-list.ts` 改为 re-export，旧测试全绿。
2. `packages/core/src/render/checkbox.ts`：`resolveCheckboxAutoWidthFixedMm` / `resolveCheckboxAutoWidthMm` + 单测；`index.ts`/`designer/index.ts` 导出。
3. `types.ts`/`option-meta.ts`/`kinds.ts`/契约测试；i18n k361-k363 三语 + locale-keys.json。
4. `data-binder.ts` 写绑定宽度 + `html-generator.ts withPageNumbers` 重算 + 测试。
5. `html-generator.ts` 自动模式 span/clip；`canvas/shell/elements.ts` 同构 span + fitDataset 守卫；测试。
6. `store.ts` 投影（resolveInitialPages/constructor/updateElement/updateElements/livePatch/commitLive）+ 测试。
7. `print-designer.ts` 横向过滤/手柄；`property-panel.ts` 开关/W/帮助；测试。
8. OFD 测试、`npm run build`、各 workspace 测试、`npm run test:pagination`、人工三端/采样验收。

## 13 影响面清单

| 文件 | 改动 |
| --- | --- |
| `packages/core/src/render/text-width.ts` | 新增估算模块，迁入 `estimateTextWidthMm`，支持 bold/letterSpacing |
| `packages/core/src/render/flow-list.ts` | 改为从 text-width 引入并 re-export，行为不变 |
| `packages/core/src/render/checkbox.ts` | 新增 `resolveCheckboxAutoWidthFixedMm` / `resolveCheckboxAutoWidthMm` |
| `packages/core/src/index.ts`、`packages/core/src/designer/index.ts` | 导出新函数 |
| `packages/core/src/designer/types.ts` | 新增 `autoWidth`，更新 `maxWidth` 注释 |
| `packages/core/src/render/data-binder.ts` | 绑定后写 `width` |
| `packages/core/src/render/html-generator.ts` | 自动模式 span + clip；`withPageNumbers` 重算 |
| `packages/canvas/src/core/store.ts` | 投影（初始化/更新/live/commit） |
| `packages/canvas/src/shell/elements.ts` | 画布 span；auto 跳 `data-fit` |
| `packages/canvas/src/print-designer.ts` | 横向缩放过滤、手柄过滤 |
| `packages/canvas/src/shell/property-panel.ts` | 开关、W→maxWidth、帮助提示 |
| `packages/core/src/i18n/messages/shell-{zh,en,th}.ts`、`locale-keys.json` | k361-k363 |
| `packages/contract/src/option-meta.ts`、`kinds.ts` | 注册 autoWidth / notes |
| 各包测试文件 | 见 §10 |
| `marketplace/plugins/export-ofd/src/__tests__/export-ofd.spec.ts` | 自动宽度用例 |
