# 表格斜线表头（单斜线两分区）设计

日期：2026-11-26
状态：待评审（仅方案，不含实现）

## 意图与背景

用户希望在表格表头格里画一条左上角到右下角的对角线，并把两段文字分别贴在斜线两侧（典型形态：`品名 / 规格`、`项目 / 日期`），用于单据与表单表头。

现状：数据模型、设计器属性台、画布渲染、出纸渲染四层都没有斜线通道。`TableCellBorders` 只有 `top/right/bottom/left`；`TableCellType` 只有 `text/barcode/qrcode/image`；出纸端 `matrixCellStyle()` 只输出有限的内联样式，不输出 `background-image`。契约的 `tableCellSchema` 虽然用了 `.catchall(z.unknown())`，但渲染端不读取未知字段，所以手写 JSON 也不会出纸。

本次做**原生能力**：新增一种单元格内容类型，让设计器可配置、画布可预览、出纸可打印，三端一致。

## 目标 / 非目标 / 反目标

**目标**
1. 新增 `cellType: 'diagonal'`，一格内一条斜线 + 左上/右下两个文字区。
2. 两段文字都支持 `{field}` 表达式，沿用现有表达式编辑器与绑定注册表。
3. 斜线线宽（pt）、线型（solid/dashed/dotted/double）、颜色可配置，与现有单元格边框同口径。
4. 设计器画布、预览、出纸 PDF 三处视觉一致；跨页重复表头时斜线随表头重复。
5. 补齐契约校验、i18n、PARITY、测试。

**非目标**
- 双斜线 / 三线三分区表头。
- 反向斜线（右上→左下）。
- 表级斜线默认值（`tableDefaultDiagonalLine` 之类）。
- 改变现有 `text` / `barcode` / `qrcode` / `image` 单元格的任何行为。
- 图片规避方案（用 `cellType: 'image'` 铺一张斜线图）不作为替代交付。

**反目标**
- 不绕过契约校验用未知字段承载语义。
- 不引入第三方依赖。
- 不破坏 `core → contract → plugin-kit → canvas → 宿主` 的分层。

##  Approaches（已决策）

建模层由用户选定 **C：新增 `cellType` 枚举**——语义最强、属性台最清晰，代价是要改枚举并牵动契约、i18n、PARITY 与类型专属 UI 分支。若选「复用 `formatter` + 换行拆两段」，虽然少改字段，但引入隐式分隔符约定，属性台也无法给出两个明确输入框，与用户选择的「语义最强」不符。

绘制层由实现者决定（用户未就绘制手段表态），采用 **内联 SVG 覆盖层**：

- `viewBox="0 0 100 100" preserveAspectRatio="none"`，`<line x1="0" y1="0" x2="100" y2="100">`，线随单元格任意宽高比始终连接两只对角。
- `vector-effect="non-scaling-stroke"` 让描边宽度不受 viewBox 拉伸影响；pt → 96dpi CSS px 换算与现有 1pt=1.333px 口径一致。
- 备选的 CSS `linear-gradient` 被否决：线宽是 CSS 像素且受渐变插值影响，无法精确对应 pt，也做不出虚线/点线；项目水印回归还专门禁止了 `background-image` 通道。
- 出纸链路已有内联 SVG 先例（`inlineCodeSvgHtml` 用于条码/二维码），风险可控。

##  数据模型

`packages/core/src/designer/types.ts`

```ts
export type TableCellType = 'text' | 'barcode' | 'qrcode' | 'image' | 'diagonal'

export interface TableCell {
  // ……现有字段不变……

  /** 仅 cellType='diagonal' 生效：左上区文字（{field} 表达式模板） */
  diagonalTop?: string
  /** 仅 cellType='diagonal' 生效：右下区文字（{field} 表达式模板） */
  diagonalBottom?: string
  /** 仅 cellType='diagonal' 生效：斜线线宽(pt)/线型/颜色，结构沿用 TableCellBorder */
  diagonalLine?: TableCellBorder
}
```

设计决定：用两个专属字符串字段而不是复用 `formatter` + 换行拆分。理由：属性台能给出「左上文字 / 右下文字」两个明确输入框，无需隐式分隔符约定；`formatter` 保持为空，避免与现有文本求值、按值合并、页码重算逻辑相互污染。方向固定为左上→右下（反向为明确非目标）。

`displayName` 不新增；语言包负责展示名。

##  数据绑定与渲染中间层

`packages/core/src/render/types.ts` — `RenderCell` 增加：

```ts
diagonalTopContent?: string
diagonalBottomContent?: string
rawDiagonalTop?: string
rawDiagonalBottom?: string
diagonalLine?: RenderCellBorder
```

`content` 对 diagonal 格为 `''`（保留必需字段，不承载语义）。

`packages/core/src/render/data-binder.ts`

- `resolveCellText(cell, ctx)` 扩展为可指定字段：`resolveCellText(cell, ctx, key = 'formatter')`，对 `diagonalTop` / `diagonalBottom` 分别求值。
- `referencesPageNumbers()` 同时检查两个新字段；含页码表达式的原文进 `rawDiagonalTop` / `rawDiagonalBottom`，由最终趟按当前页重算（与 `rawFormatter` 同机制）。
- `makeRenderRow()` 的字段白名单必须加入上述五个字段。该文件已有注释警告「漏一个就只在设计器生效、出纸静默按缺省」，新字段同样适用。
- `subtotal` / `summary` 行的 `keepRaw` 分支同步扩展到两个新字段。

##  出纸渲染

`packages/core/src/render/html-generator.ts`

- `renderMatrixRows()` 的 `cellType` 分支增加 `'diagonal'`，输出结构：

```html
<td style="…matrixCellStyle…">
  <div style="position:relative;width:100%;height:100%;overflow:hidden">
    <svg style="position:absolute;inset:0;width:100%;height:100%" viewBox="0 0 100 100"
         preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" y1="0" x2="100" y2="100" vector-effect="non-scaling-stroke"
            stroke="…color…" stroke-width="…pt*96/72…" [stroke-dasharray=…] />
    </svg>
    <span style="position:absolute;top:0;left:0;…">左上文字</span>
    <span style="position:absolute;bottom:0;right:0;…">右下文字</span>
  </div>
</td>
```

- 两段文字必须走 `esc()`（与现有文本单元格同口径），防止表达式结果里的尖括号破坏 HTML。
- span 的 `padding` 取单元格 `padding`（mm），字号/字体/颜色/字重沿用 `matrixCellStyle()` 的同一派生口径，避免属性台设置只在普通格生效。
- 线型映射：`solid` 无 dasharray；`dashed` → `stroke-dasharray:4 2`；`dotted` → `stroke-dasharray:1 2` + `stroke-linecap:round`；`double` → 两条平行线（各偏移半个线宽）。`none` 时只出文字不出线。
- `matrixCellStyle()` 本身不改：四边边框、`background-color` 继续输出，文字排版属性对绝对定位 span 无效但保留，不破坏现有结构。

**已知限制**（写入文档供评审）：绝对定位的 span 不撑高行，长文字可能压到斜线。本期靠 `overflow:hidden` 防止溢出单元格，不做 `clip-path` 裁剪；行高由用户保证，属性台提示「斜线格建议行高 ≥ 10mm」。

##  设计器

`packages/canvas/src/shell/table.ts`

- `cellContent()` 增加 `cellType === 'diagonal'` 分支：同步构造 holder `div` + SVG + 两个 span（`SVG_NS_CONST` 已导入），与 `cellCodeNode()` / `cellImageNode()` 同构；设计态用 `DEFAULT_DEMO_DATA` 求值（`cellImageSrc()` 的既有口径）。
- 设计态 ghost border 继续由 `td` 边框承担，不与斜线冲突。

`packages/canvas/src/shell/table-props.ts`

- `radioGroup('cell-type')` 增加 `{ value: 'diagonal', label: tr(ctx, 'tableProps.k450') }`。
- 新增 `isDiagonalCell` 派生（多选时沿用 `resolveSharedCellType` 的既有规则）。
- 类型专属区（仅 diagonal 出现）：
  - 两个输入框「左上文字 / 右下文字」，各自带 `resetButton`；双击走表达式编辑器，fire 参数扩展为 `{ elementId, r, c, cellId, field: 'diagonalTop' | 'diagonalBottom' }`（`field` 可选，默认 `formatter`，向后兼容）。
  - 「斜线样式」三控件：线型（`BORDER_LINE_STYLES`）、宽度（stepper 0.25–5pt）、颜色（`colorTrigger`），存 `cellGroupDraft.values.diagonalLine`。不复用四边边框的 border 草稿，避免污染。
  - 隐藏通用「内容」输入框（diagonal 格不使用 `formatter`）。
- `hint` 常驻一行：行高建议与「两段文字分别编辑」说明。

`packages/canvas/src/print-designer.ts`

- `table-cell-dblclick` 的 arg 与派发的 `detail` 增加可选 `field`，透传表达式编辑器。
- 画布双击斜线格无法区分落在哪一侧，默认打开「左上文字」；精确编辑走属性台两个输入框。
- `getTableCellBindings()` 增加可选 `cellType` 参数：`diagonal` 时返回两条 binding，分别指向 `options.tableRows[r].cells[c].diagonalTop` / `.diagonalBottom`，否则维持现状。绑定来源是 `packages/core/src/designer/utils/binding-registry.ts`。

##  契约校验

`packages/contract/src/schema/element.ts`

- `tableCellSchema.cellType` 的 `z.enum(...)` 增加 `'diagonal'`。
- 显式声明 `diagonalTop: z.string().optional()`、`diagonalBottom: z.string().optional()`。
- `STRUCTURED_OVERRIDES` 增加 `diagonalLine: bordersSchema 的同构单边对象`（即 `{ width: number, style: enum, color: string }`，非四边对象），避免 strict 模式放行任意结构。

##  i18n 与同步文档

- `packages/core/src/i18n/messages/shell-zh.ts` / `shell-en.ts`：从 `tableProps.k450` 起新增「斜线表头 / 左上文字 / 右下文字 / 斜线样式 / 行高提示」等键；沿用现有编号连续分配，不复用语义不同的旧键。
- `zh-CN.ts` / `en-US.ts`：仅当引入新的诊断或常量文案时同步。
- `packages/canvas/PARITY.md`：表格条目补一句 diagonal 类型的 UI 与事件形状，保持与 Vue 3 轨的逐字 parity 口径。

##  测试

| 层 | 文件 | 覆盖点 |
|---|---|---|
| 契约 | `contract/src/__tests__/validate.test.ts` | `cellType:'diagonal'` 通过；非法 `diagonalLine` 结构报错 |
| 绑定 | `core/src/designer/utils/__tests__/binding-registry.spec.ts` | diagonal 格返回两条目标路径 |
| 求值 | `core/src/render/data-binder.test.ts` | 两段文字求值、页码表达式保留并最终趟重算 |
| 出纸 | `core/src/render/html-generator.test.ts` | SVG 线输出、两段文字转义、线型映射、分页后字段不丢 |
| 设计器 | `canvas/src/shell/__tests__/table.spec.ts`、`table-font.spec.ts`、`table-cell-reset.spec.ts` | 画布渲染、字体继承、重置 |
| 事件 | `canvas/src/__tests__/expression-dblclick.spec.ts` | 带 `field` 的写回、默认 formatter 的向后兼容 |

##  验收

1. `git diff` 审查：命名、包边界、类型约定，确认无无关重构。
2. `npm run build`；按改动范围跑 `core` / `contract` / `canvas` workspace 测试。
3. 设计器实测：新建斜线格 → 填两段文字 → 改线型/宽度/颜色 → 保存 → 重新打开 → 预览，确认保存往返一致。
4. 跨页实测：带斜线表头的长表跨页，续页重复表头的斜线与两段文字都在。
5. `npm run test -w @worm-print-platform/render`（涉及出纸渲染管线）。

##  风险与待验证

- `vector-effect="non-scaling-stroke"` 在 Playwright Headless Chromium 与热敏出纸上的实际表现需实测；若热敏灰度把细线渲成虚灰，需回退到实线 + 提高线宽。
- 文字压线是已知限制（见上），本期不做文字区裁剪。
- 新增 `cellType` 会影响所有遍历枚举的分支（求值、渲染、属性台、绑定注册表、契约）；测试需覆盖每一处，避免只在设计器生效。

##  留给实现者的决定

- 斜线 `double` 线型的具体像素偏移（建议两条线各偏移半个线宽）。
- 属性台斜线控件放在「边框」分组之前还是之后（建议之前，紧随字体/颜色）。
- i18n 键号从 `k450` 起分配；若现已占用则顺延到空闲段。
