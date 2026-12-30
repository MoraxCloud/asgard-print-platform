---
name: worm-print-template-authoring
description: 用于生成、校验和检测 worm-print-platform 打印模板 JSON（面单、标签、小票、单据、体检报告、网格登记表等），以及排查模板叠压、越界和图片错位问题。
---

# 打印模板 JSON 生成与校验

把用户的打印需求编译成一份可被设计器「导入模板」直接载入的 JSON 文件，用户无需手写坐标与骨架字段。

## 何时使用

- 用户描述一个打印场景（面单/标签/小票/单据/体检报告/网格登记表）并要求生成模板
- 用户给出字段列表或样例数据，要「做成能打印的版式」
- 用户已有模板 JSON，要求检查能否安全出纸、为什么溢出/分页不对

## 收集输入（缺失时按默认假设推进，不要卡住）

| 需要 | 缺失时的默认 |
|---|---|
| 场景与内容区块 | 按同类场景配方补（`references/topics/template-layout-recipes.md`） |
| 纸张 | 单据 A5、标签 `LABEL_60X40`、小票 `THERMAL_80`、面单自定义 100×150 |
| 字段与数据 | 按场景造一份合理的静态示例数据，字段路径用业务语义（如 `order.no`、`goods.name`，数组不加下标） |
| 是否拼版 | 标签默认不开；用户说「一张 A4 打多枚」才开 |
| 条码/二维码 | 需要扫码就加；条码默认 `code128` + `printerDpi: 203` |

模板只描述版式、**不含数据**：字段用 `{order.no}` 绑定，另出一份同名 `.data.json` 供宿主预览。

### 字段全路径与数据源规范（新建/升级模板强制）

- **代际标记**：新建或升级的模板顶层显式写 `"dataSourceVersion": 2`；历史模板（无该标记）保持兼容，不批量改写。
- **数据源表达式**：布局容器、表格、流式列表的 `dataSource` 一律写 `{expr}` 表达式（如 `"{goods}"`、`"{groups.lines}"`），不写裸 key `"goods"`；流式列表必须显式声明数据源（`dataSource: "{drugs}"`），不依赖 `fields[0]` 或「数据里第一个数组」兜底。
- **字段绑定全路径**：`formatter` / `src` / `checked` / 表格单元格等绑定表达式一律写完整路径：
  - 根级字段：`{order.no}`、`{prescNo}`（根级本身就是全路径）。
  - 循环/嵌套优先用**不带写死下标的相对全路径**：`{groups.usage}`、`{groups.lines.name}`；表格 data 行内写 `{goods.name}`，随当前循环项求值。
  - 只有确需固定引用某一分组/某一行时才写 `[n]` 数值 Key：`{groups[1].usage}`；禁止循环写死 `[0]` 导致只出第一组。
  - 聚合用列表全路径：`{SUM(goods.amount)}`、`{MONEY(SUM(goods.amount))}`。
  - 严禁 `{name}`、`{usage}` 等脱离当前项语义的裸短字段。
- **弹窗一致**：表达式弹窗字段列表只展示、插入、复制不带下标的相对全路径；固定引用 `[n]` 在输入框手写。
- **路径解析**：三端同构统一走 `core` 的路径编译（`packages/core/src/render/path.ts`），不写单端专用写法。

> `assets/templates/` 里的成品模板是历史兼容样例（无 `dataSourceVersion`，部分仍用旧短字段写法）；复制它们作为新模板时，必须按上述规范改写字段与数据源并补 `dataSourceVersion: 2`。

### 表格与容器嵌套简化规范（强制）

- **单字段禁嵌套**：表格中，当使用单个字段或很简单的一个字段时，严禁使用任何容器嵌套。单个字段或静态文案直接写进单元格 `formatter`（样式写在单元格自身的 `fontFamily` / `fontSize` / `align` / `valign` 等字段上，多行用 `\n`，单元格 `wordWrap` 默认开启会按 `pre-wrap` 落纸），并删除该格的 `children`（契约禁止单元格同时有 `formatter` 与子元素）。
- **能直用不嵌套文本**：能直接使用表格、单元格或裸元素（顶层 `text` / `longText`）解决的，严禁嵌套 `text` 元素。纯文本容器只包一个 `text` 时，改回该 `text` 本身（坐标与尺寸沿用容器或子元素对应值）。
- **最小必要嵌套**：仅多选项循环（`div(dataSource) → cell → checkboxLabel`）、多控件组合（如勾选框 + 文本）或确需容器布局时，才允许最小必要嵌套；不得再为单个字段额外包一层 `cell` / `text`。选项循环因契约要求 `cell` 作为 `checkboxLabel` 的父级，属于允许的例外。

### 禁用动态属性与规则替代（强制）

- 新建或升级模板**不得写入 `dynamic` 属性表达式**：元素 `options.dynamic`、表格行 `tableRows[i].dynamic`、单元格 `cell.dynamic` 以及模板/页面级 `dynamic` 一律禁用。设计器已隐藏「② 动态绑定」JSON 与属性旁 `fx` 入口；`dynamic` 仅保留给存量模板渲染兼容，不主动批量改写历史模板。
- 所有属性动态变更统一用声明式 `rules`（`when` + `set`）：`when` 可为结构化条件或表达式字符串，`set` 默认写字面值、以 `=` 开头的值按表达式求值；始终生效的属性映射写 `"when": "true"`，多条规则按数组顺序执行并支持 `stopOnMatch`、`enabled`。
- 内容类动态仍用 `formatter` / `src` / `checked` / `dataSource` 表达式，不落进 `dynamic`。

```jsonc
// 禁止：
"dynamic": { "color": "amount < 0 ? '#dc2626' : '#333333'", "visible": "urgent === true" }

// 替代（始终生效的表达式映射 + 条件动作）：
"rules": [
  { "when": "true", "set": { "color": "=amount < 0 ? '#dc2626' : '#333333'" } },
  { "when": { "field": "urgent", "op": "eq", "value": true }, "set": { "visible": true } }
]
```

### 页面级规则：缺少关键元素时整页隐藏（强制口径）

- 页面级字段写在单页模板顶层，或多页模板的 `pages[i]`：`visible`（布尔）、`rules`（`DynamicRule[]`）；不得写页面级 `dynamic`。
- 页面规则目标仅允许 `visible`、`pageBackground`、`watermark.color`、`watermark.text`、`watermark.visible`、`watermark.opacity`；动作字面值按类型、范围与安全颜色校验，以 `=` 开头按表达式求值。
- 「关键元素全部缺失时隐藏」用 `logic: "and"` + `op: "empty"`，「任一缺失时隐藏」用 `logic: "or"`；固定 id 用 `page-key-elements`，便于设计器再次写入时原位替换而不覆盖手工规则：

```jsonc
{
  "rules": [
    {
      "id": "page-key-elements",
      "name": "关键元素缺失隐藏页面",
      "enabled": true,
      "when": {
        "logic": "and",
        "conditions": [
          { "field": "prescNo", "op": "empty" },
          { "field": "patientName", "op": "empty" }
        ]
      },
      "set": { "visible": false },
      "stopOnMatch": false
    }
  ]
}
```

- 命中隐藏的物理页整页不出纸且不残留空白页；页眉页脚、页码/总页数与续页表格切片只按最终可见页输出（表格不重新分页，保留其余切片与表头重复）。依赖 `pageIndex` / `totalPages` 的规则在分页后按候选物理页求值、移除隐藏页后重排页码。
- 全部页面都被隐藏时抛 `NO_PRINTABLE_PAGE`（服务端 422、客户端失败记录同码），不生成文档；批量中跳过无可见页的份，全部无可见页才抛错。无页面规则的存量模板行为不变；仅元素级隐藏仍保留空白页语义。

```jsonc
// 页面背景/水印动态规则（页面级目标）：
{
  "rules": [
    { "when": { "field": "urgent", "op": "eq", "value": true },
      "set": { "pageBackground": "#fff7ed", "watermark.text": "加急件", "watermark.visible": true } }
  ]
}
```

设计器入口：属性台「规则」页签 →「页面规则」→「关键元素缺失隐藏页面」，勾选关键元素/字段与组合模式即可写入，无需手改 JSON。

## 工作流

1. **确认场景与纸张**：无法判断时选最接近的常见场景，并在回复中说明假设。
2. **算版心与安全线**：`内容宽 = 纸宽 − 左右边距`，`内容高 = 纸高 − 上下边距 − 页眉 − 页脚`；
   固定纸的内容底边必须离版心底边 **≥ 2mm**（分页引擎内建安全余量，贴边会溢出到第二页）。
3. **写简写描述** `scene.json`：只写纸张、边距、元素列表（见下方简写 schema）。
4. **编译**：`python3 scripts/template/build_template.py scene.json -o <名称>.template.json`
   （骨架字段、元素 `id`、`printElementType`、表格合并占位格、顶层 `dataSourceVersion: 2` 由脚本补齐；
   表格 `source` 若不是 `{...}` 会自动包成数据源表达式 `"{...}"`）。
5. **校验**：`python3 scripts/template/validate_template.py <名称>.template.json`，修到 0 ERROR 再交付。
   ERROR 会给出可执行的修法（越界多少 mm、安全余量差多少、拼版最多几列）。
   页面级 `visible` 与页面 `rules`（目标白名单、字面值类型/范围/安全颜色、条件树）也在脚本校验范围内；strict 模板写页面级 `dynamic` 仍报 ERROR，改用页面 `rules`。
   含 `dataSource` 表格或图片/固定元素时，再跑 `python3 scripts/template/detect_overlap.py <名称>.template.json`
   （自动读取同名 `.data.json`）：它会按数据展开表格，并模拟可分页元素被下推后的落位。
6. **交付**：同时给出 `<名称>.template.json` 与 `<名称>.data.json`，并说明导入路径：
   设计器顶栏「导入模板」→ 选 `.template.json`。

需要精细控制（手写原生 options）时，元素里直接写 `"options": {...}` 即原样透传，不做简写映射。

## 简写 schema（scene.json）

```jsonc
{
  "paper": "LABEL_60X40",                 // 或 {"size":"CUSTOM","width":100,"height":150}
  "orientation": "portrait",
  "margins": [2, 2, 2, 2],                // [上,右,下,左]；也可 {"top":2,...} 或单个数字
  "header": 0, "footer": 0,               // 页眉/页脚高度 mm
  "tiling": {                             // 可选：一张纸排多枚标签
    "sheet": "A4", "columns": 3, "gapX": 2, "gapY": 2, "sheetMargin": [10, 10, 10, 10]
  },
  "elements": [
    { "type": "text",    "box": [0, 0, 56, 4.2], "text": "{shop.name}",
      "size": 8, "weight": "bold", "align": "center", "valign": "middle", "color": "#444" },
    { "type": "barcode", "box": [0, 20, 56, 8], "text": "{product.barcode}",
      "code": "code128", "barWidth": 2, "dpi": 203 },
    { "type": "qrcode",  "box": [23, 52, 28, 28], "text": "{order.no}", "level": "M" },
    { "type": "hline",   "box": [0, 19, 56, 0.2], "border": [0.4, "#9a9a9a"] },
    { "type": "table",   "box": [0, 23, 128, 30], "cols": [40, 20, 20, 20, 14, 14],
      "source": "{goods}", "size": 8, "padding": 1, "rows": [
        { "type": "header", "height": 8, "repeatOnPage": true,
          "cells": [{"text": "品名", "align": "center"}, {"text": "金额", "colspan": 2, "align": "right"}] },
        { "type": "data", "height": 8,
          "cells": [{"text": "{goods.name}"}, {"text": "{MONEY(goods.amount)}", "colspan": 2, "align": "right"}] },
        { "type": "summary", "height": 7,
          "cells": [{"text": "合计", "colspan": 4, "align": "right"},
                    {"text": "{MONEY(SUM(goods.amount))}", "colspan": 2, "align": "right", "weight": "bold"}] }
      ] }
  ]
}
```

简写键映射（完整对照见 `references/topics/template-schema.md`）：

| 简写 | 原生 | 简写 | 原生 |
|---|---|---|---|
| `box` | left/top/width/height | `text` | `formatter` |
| `size` | `fontSize` | `weight` | `fontWeight` |
| `align` | `textAlign` | `valign` | `verticalAlign` |
| `bg` | `backgroundColor` | `border` | `borderWidth/Style/Color` |
| `code` | `barcodeType` | `dpi` | `printerDpi` |
| `level` | `qrCodeLevel` | `cols`/`rows`/`source` | 表格三件套（`source` 写 `{数组路径}` 数据源表达式） |
| `quiet` | `qrQuietZone`（二维码静区白边，模块 0~8，缺省 0＝码面铺满元素框） | `barQuiet` | `barQuietZone`（条形码左右白边，模块 0~20，缺省 10＝码制下限；越小条越粗） |
| `barHeight` | `barHeight`（条形码**条区高度 mm，不含下方文字**；缺省按 30 模块。条宽优先：粒度＝每模块物理宽，框高不足时条高让位、条宽不动） | | |
| `indent` | `longTextIndent`（长文本首行缩进，**单位 em＝字符数**，仅 `longText` 消费） | `anchor` | `objectPosition`（图片裁剪锚点，**建议写 `<x>% <y>%`**，如 `50% 0%` 取图顶端；`center 20%` 等等价写法也吃） |
| `fixed` | `fixed`（每页固定，保留首页设计坐标，不参与正文分页） | `repeat` | `repeatOnEveryPage`（每页重复，续页归一到页眉下方） |
| `pageable` | `pagination.pageable`（false＝不参与分页、固定设计坐标，**不是每页固定**） | `keepWithNext` | `pagination.keepWithNext` |
| `padding` | `contentPadding*`（内容内边距 mm，仅 text/longText/checkboxLabel 消费；flowList 走 `flowPadding*`） | `fitScale` | `fitScale`（图片剪裁放大比例 100~400，仅 cover 消费） |
| `columns` / `rowHeight` / `layout`（flowList） | `flowColumns` / `flowRowHeight` / `flowLayoutMode`（fixed 缺省 / dynamic） | | |
| `gridMode` / `prefixColumns` / `cellsPerRecord` / `rowsPerPage` / `allowSpan` | 表格网格：`tableGridMode` / `tableGridPrefixColumns` / `tableGridCellsPerRecord` / `tableGridRowsPerPage` / `tableGridAllowSpan` | | |

**排版三项的版本与判据**（生成模板前先看宿主用的是哪个包版本）：

- `align: justify`、`indent`、`anchor` 与「`fit` 真的落纸」都是 **1.3.7 起**的行为；`fitScale`（裁剪放大比例）与「属性台锚点行只在剪裁档出现」是 **1.3.8 起**；1.3.6 及更早里 `fit` 只影响画布显示、`text-indent` 不出纸、`justify` 与 `valign` 同时给会静默退成左对齐、单元格 `align: justify` 只在多行时部分生效。
- 本项目的 `justify` 口径是**撑满行宽含末行**（打印设计器同行形态，非 Word 的「两端对齐」）：渲染端成对输出 `text-align:justify;text-align-last:justify`。判据：出纸 HTML 里只出现 `text-align:justify` 而没有 `text-align-last:justify`，单行文本必然不生效——CSS 的 `justify` 永不拉伸段落末行。表格单元格 `align: justify` 同口径（`<td>` 上无需 flex 改造，只有末行这一条规则），生成模板时两者可共用同一判据。
- 判据（对着出纸 HTML 量，不靠猜）：长文本那层 `div.print-element` 的 `style` 里应出现 `text-indent:<N>em`；被裁切的 `<img>` 应出现 `object-fit:cover;object-position:50% 0%`，且它前面有 `width:100%;height:100%`（独立图片元素与 `cover` 档的图片单元格都如此，没有这组撑满就没有可裁余量）。
- **图片单元格的锚点只在 `fit: cover` 时生效**：cover 会把图片外框钉在可用框高（所跨行高之和扣内边距与塌陷边框）、`<img>` 撑满该盒，于是与独立元素同构地裁得动（真 Chromium 实测：取顶打出图顶端红带、取底打出底端蓝带）；代价是**含图单元格的出纸行高不再被图片撑高**，写 cover 前要把行高给够，否则画面被裁没。缺省／`contain`／`fill` 等档保持原状——行高仍由内容决定、图按内在尺寸占位，锚点在这些档位上没有视觉后果。
- 余量按缩放模式**逐轴**算，两轴都可以写：`cover` 等比铺满后贴满框的那一轴没有余量（填 0 与 100 出纸相同），竖图进 35×45mm 框只有垂直能动（上下 7.5mm）、横图进同框只有水平能动（左右 32.5mm）；`contain`／`none`／`scale-down` 在图比框小时挪的是框内空位，两轴都可能有余量；`fill` 两轴都钉死。属性台锚点行只在剪裁档出现（1.3.8 起）；有自然尺寸时只列能动的轴，两轴都能动才出九宫格，其余缩放档不再显示这一行。
- 边界豁免：`anchor` 含 `;`、引号、`url()`、括号（含 `calc()`）等字符时**整条不输出**（防往 style 里追加声明），此时按上面判据查不到属正常，不是丢了配置；属性台遇到这类存量写法会选中「自定义」并保留原值，用户一动档位/数字框即整体替换成 `<x>% <y>%`。`indent` 写在普通 `text` 元素上不生效也属设计口径。

表格行类型：`header`（表头）、`data`（明细，按 `source` 迭代）、`grid`（网格循环）、`subtotal`（本页小计）、`footer`（表脚，整块原子不切片）、`summary`（总计）。
表头行 `repeatOnPage` 按表头区**末尾连续后缀**续页重复：可只让末尾一行或连续多行开启（例如 4 行表头仅第 4 行标 `true`，续页只重复第 4 行；第 3、4 行标 `true` 则重复两行）。多级表头由 rowspan/合并单元格连接时，会自动向上纳入被依赖的主格行，不会把表头切半截；旧模板零散标记（如 `[true, false]`）仍按整个表头区重复兼容。
`colspan`/`rowspan` 的占位格由脚本自动补齐。多页面模板用 `{"pages": [scene, scene]}`。

### 表格网格行（采样登记表这类「多列记录」）

```jsonc
{ "type": "table", "box": [15.86, 30, 176.01, 130.8], "cols": [17.7, 28.3, 23.8, 27.2, 25.7, 27.2, 26.1],
  "source": "{samples}",
  "gridMode": "fixed", "prefixColumns": 1, "cellsPerRecord": 2,
  "rows": [
    { "type": "header", "height": 8.72, "repeatOnPage": true, "cells": [...] },
    { "type": "grid",   "height": 8.72, "cells": [ {"text": "样品信息"}, {"text": "{samples.earTag}"}, {"text": "{samples.sampleNo}"} ] },
    { "type": "footer", "height": 8, "repeatOnPage": true, "cells": [...] }
  ] }
```

- 行顺序固定 `header* → grid* → footer*`；`data` 行与 `grid` 行不要混用。
- `fixed` 模式（缺省）：每行 grid 都是模板，行数＝每页行数；`dynamic` 模式：只能 1 行模板，每页行数由 `rowsPerPage` 给。
- `prefixColumns` 是左侧不循环的前缀列；`cellsPerRecord` 是每条记录占几列；两者之和不得超过列数，循环区最好整除。
- grid 区不允许 `colspan`/`rowspan`/`mergeSameValue`/`mergeSameValueMode`（前缀列除外）；`repeatOnPage` 在 grid 行会被忽略，要每页重复用 footer 行或整表 `repeat`。
- `allowSpan` + 单元格 `gridMaxSpan` 只在「每记录 1 格、文本单元格」时生效。
- 成品参考：`assets/templates/table-grid-sampling.template.json`。

### 图片定位与分页（体检报告踩过的坑）

图片「位置不准」先分清是坐标、分页还是缩放问题：

| 现象 | 根因 | 修法 |
|---|---|---|
| 表格按数据长高后，图片压住标题/表格 | 图片设了 `pagination.pageable:false`：它不参与分页，始终停在设计坐标；表格展开只下推可分页元素 | 删除该配置（缺省即可分页）。要每页固定用 `fixed:true`，要每页重复用 `repeatOnEveryPage:true` |
| 图片在框内偏上/偏下/偏左 | `fit:contain` 会在元素框内等比居中，框宽高比与图片不一致时四周留白不对称 | 按图片宽高比收窄元素框，或改 `fit:cover` + `objectPosition` 指定锚点、必要时 `fitScale` 放大 |
| 图片比预期小且居中 | 给了 `maxWidth`/`maxHeight`，图片被上限约束后居中 | 直接调整元素框尺寸，少用 max 限制 |
| 图片整体偏移 | 元素带 `margin*` 外边距：`left/top` 是外边距盒坐标，不是边框盒 | 去掉 margin，或把 margin 计入坐标 |
| 文字类元素内容偏移 | 设了 `contentPadding*`（仅 text/longText/checkboxLabel 消费） | 图片不消费内边距；文本类按需减去 padding |

三种分页语义别混（真实案例：体检报告第 2 页 BMI 图片曾设 `pageable:false`，表格长高后标题被下推、图片不动，三层叠压）：

- `pagination.pageable:false`：**不参与分页，固定落首页/设计坐标**（不是每页固定！编组含它则整组锁首页）。只给必须钉死的元素，普通正文图片一律不要用。
- `fixed:true`：**每页固定**，保留首页设计坐标，不参与正文分页结算；未设 `zIndex` 时自动浮于正文上方。骑缝章、水印、每页验证码用它。
- `repeatOnEveryPage:true`：**每页重复**；续页整组归一到页眉下方并扣减正文预算。整张表/动态列表重复用它，表头行重复用表格行的 `repeatOnPage`。

真正的页眉页脚内容优先放模板的 `header`/`footer` 区，不要用 `fixed` 模拟。

## 参考资源

- `references/topics/template-schema.md` — 完整字段规范：纸张表、元素选项、表格模型、拼版几何、表达式函数
- `references/topics/template-layout-recipes.md` — 六类场景版式配方 + 16 条避坑清单
- `assets/templates/` — 10 份可直接导入的成品模板（含配套 `.data.json` 与 `manifest.json`）：
  采购收货单、销售出库单、快递电子面单、综合示例模板、称签打印、价签打印（拼版）、资产/设备标签（拼版）、零售小票、采样登记表（网格行）、健康体检报告。
  新需求与某份相近时，复制改名后微调比从零排更快。

## 校验输出解读

- `❌ ERROR`：必须修（结构缺字段、元素越界、表达式不配对、拼版列数/高度溢出）
- `⚠️ WARN`：建议修（贴 2mm 安全线、列宽/行高和与元素尺寸不符——设计器会回写尺寸、`pagination.pageable=false` 写在普通正文上、图片 `fit` 档位非法）
- 退出码 0 = 无 ERROR；加 `--json` 输出机器可读结果

### 已知误报（交叉验证时先排除）

- **rotate 元素**：`rotate: 90/270` 的元素按未旋转盒判越界会误报（真实案例：80×5 的盒旋转后只占 5×80，并未越界）。按视觉占位核算。
- **表格列数**：不要用「原始单元格数 ≠ 列数」下结论。`colspan` 主格后会跟 `merged: true` 的占位格（渲染器跳过它），`rowspan` 还会跨行覆盖后续行的列。正确算法：跳过 merged 占位、计入 colspan 跨度、跨行追踪 rowspan 覆盖。

## 运行时几何检测（detect_overlap.py）

静态校验通过 ≠ 落纸不叠压：表格绑定数据后按行展开，声明 30mm 的表实际可能占 118mm+，盖住下方元素。真实案例：销售出库单明细表 12 条数据展开后覆盖金额大写/备注/制单人/仓管员/签字 5 个文本，而契约校验与 `validate_template.py` 全部通过。

    python3 scripts/template/detect_overlap.py <模板.json | 目录> [--data <数据.json>] [--zone all] [--json]

- 数据来源：`--data` 优先，其次同目录同名 `.data.json`（兼容 `X.template.json` + `X.data.json`）；都没有时数据行按 1 行估算。
- 同一区域内两两求交：表格按数据行/网格行展开后的估算高度参与，rotate 按视觉占位，列校验按 merged/rowspan 规则。
- 可分页元素会按「被上方表格展开下推」后的位置核算；`pageable:false` 与 `fixed` 元素停在设计坐标，`fixed` 元素不参与叠压判定。
- 输出 `❌/✅` 逐文件汇总；`ℹ️` 为数据展开/下推提示（不计入失败）；退出码 1 = 存在交叠/越界/列不匹配。
- 交叠是风险提示而非定论：分页引擎会把表格切片、把后续流元素排到表后，但设计稿坐标落在表格展开区内仍可能出错（曾实测到表格合计行压住流元素），建议以真机预览复核。

## 回归测试

    python3 -m unittest discover -s tests -v

覆盖：二维码盒与分割线/文本叠压、表格展开下的 `pageable`/`fixed` 语义、数据文件自动发现、示例库全量校验与叠压不回归、新简写编译。
