# 针式打印机（点阵）出纸优化专题

用户说明纸张是**针式 / 点阵 / 多联 / 241 系列 / 三联单 / 复写纸 / 连续纸**，或正在编辑的模板
`paperSize` 为 `DOT_FULL` / `DOT_HALF` / `DOT_THIRD` 时，在改任何元素属性之前先读完本篇。

## 1. 先建立一个事实：针式不会因为换了纸型就自动变好

出纸端**不按纸型分支**：针式纸与 A4 走的是同一套 HTML 渲染管线，`paperSize` 只影响纸幅尺寸、
分页与分联，**不改变任何字体、线宽、内边距的落纸表现**。因此：

- 不要把「选了针式纸」当成优化完成，优化必须逐个属性落到元素上。
- 针式的约束来自成像原理：打印头按针脚撞击色带，每行只有有限的点；常见 24 针机型横向
  **180dpi**（或 360dpi 半速），1 个横向打印点 ≈ 25.4/180 ≈ **0.141mm**。凡是小于约 2 个点的
  笔画、或落在两个点之间的半像素，都会被打印机各自取整成「打 / 不打」，结果是**断续、忽粗忽细**。

下面所有档位都是在这个物理约束下定的下界，不是审美偏好。

## 2. 单位口径（写错单位比写错数值更常见）

| 字段 | 单位 | 契约约束 | 针式注意事项 |
|---|---|---|---|
| `fontSize` | pt | 无上下限 | 小于 8pt 开始不可控 |
| `lineHeight` | **pt（数值）** | 无上下限 | **不填不会继承字号倍率**：`longText` 缺省按 1.5 倍率，`text` 缺省走 UA normal。针式要稳定行距必须显式写 pt 值 |
| `letterSpacing` | pt | 无上下限 | 针式建议 0，字距拉大在低 dpi 下会放大点阵缝 |
| `borderWidth`、`borders.*.width` | pt | ≥ 0（0 = 无边框） | 见 §4 线宽档位 |
| `tableDefaultPadding`、`padding`、`contentPadding*` | **mm** | 无上下限 | 别按 pt 填，1.5 表示 1.5mm |
| `tableDefaultFontSize` | pt | 无上下限 | 与 `fontSize` 同口径 |
| 单元格 `fontSize` / `fontWeight` / `lineHeight` / `color` | 同元素同名字段 | 未设时继承 `tableDefault*` | 单元格是独立渲染单元，**不继承元素级 `lineHeight`** |
| `barWidth` | 模块倍率 | 2~8 | 见 §6 |
| `barQuietZone`、`qrQuietZone` | 模块数 | 整数 | 见 §6 |
| `barHeight`、`maxWidth`、`maxHeight` | mm | — | 条高的折算粒度是「每模块宽」，不是任意 mm |
| `printerDpi` | 点/英寸 | **只校验 `min:1`，没有枚举** | **这是最容易写错的一项**，见 §6 |

## 3. 文本类元素档位（text / longText / flowList 单元 / 页眉页脚文本）

| 场景 | `fontSize` | `fontWeight` | `lineHeight` | 说明 |
|---|---|---|---|---|
| 单据正文、字段值 | **10.5** | 不写或 `normal` | 字号 × 1.5 ≈ **15.75** | 五号字在 180dpi 下笔画完整，是针式最稳的正文档 |
| 单据标题、公司名 | **12** | `bold` | **18** | 加粗只在 ≥10pt 时使用，小字加粗必糊 |
| 密排小字段（列多的明细表） | **9** | 不写 | **13.5** | 下限档，需在预览里确认笔画完整 |
| 需要放大的抬头 | **14** | `bold` | **21** | 再大请用 `outputRotation` 或调版式，不要靠加字号硬撑 |
| 表格单元格 | 继承 `tableDefaultFontSize` 即可 | 表头 `bold`，数据行不写 | 单元格行高由 `height` 承担（见 §5） |

**字号吸附到 9 / 10.5 / 12 / 14pt 四档。** 用户给的任意值（如 11pt、10pt）在针式上并不会产生
更细腻的效果，只会让字宽落在非整数点位上、行内字距忽宽忽窄；给出建议档并说明原因。

**`lineHeight` 必须显式写**。设 `fontSize: 10.5` 而不设 `lineHeight` 时，多行文本的行距由 UA 与
字体度量决定，针式下相邻两行的点阵可能粘连或跳空；显式写 `15.75`（pt）后画布、预览与出纸一致。

**不要用 `textFit: 'shrink'` 来解决针式排不下**：自动缩小会把字号压到 `shrinkMinFontSize`
（缺省 **6pt**）附近，而 6pt 在 180dpi 下中文字形只剩 1~2 个点高，出纸即糊。针式的正确做法是
**减列、缩内容或换更宽的纸**，不是缩字。真要用，必须同时显式写 `shrinkMinFontSize: 9`。

**表格单元格的缺省行为就是自动缩小**：单元格未设 `textFit` 时按「`wordWrap: false` → 截断，
否则 → 自适应行高」判定，而列宽是固定的（按 `tableColWidths`），超宽内容会被压字缩到 6pt。
针式明细表里这一项极易触发，**不要以为单元格会像普通文本一样截断**；内容偏长时应当加宽列、
拆分字段或显式设 `wordWrap: false` 走截断，而不是让字号被悄悄压小。

**字号最终保留两位小数**（渲染与回写同一口径），所以 15.75、10.5 这类值不会被截断成整数；
反之也不要指望 10.555 这样的值能精确落纸。

**`fontFamily` 保持缺省，或在候选里选点阵友好的字体。** 针式驱动通常内置的点阵字库（宋体/黑体类）
与矢量字体（楷体、思源、Noto、各种网页字体）走的是不同的字形管线：矢量字体在 180dpi 下会被
**重采样成点阵**，笔画多的字（"款""额""鑫"）容易糊成一团。除非用户明确要求某种字体，不要主动
写 `fontFamily`；确需指定时优先宋体/黑体类，并提醒用户用真机确认生僻字与笔画密集字。

**`color` 只写深色，不写灰。** 针式只有「打 / 不打」二值，`#999`、`#ccc` 这类浅色会被阈值化成
断续的点或整片消失。建议统一 `#000000`（或保持 `#333333`），不要用灰阶表达层级；层级靠字号与
加粗表达。`backgroundColor` 同理：针式打不了底色，写了只会让编辑器看起来有块而纸上没有。

**`textDecoration`、`keepLineBreaks`、`wordWrap` 可以放心用**：它们只改变排版位置，不引入半像素笔画。
但 `textDecoration: underline` 的下划线厚度由字体渲染决定，针式下可能断——需要稳定下划线时用
`hline` 显式画线（见 §4）。

## 4. 线宽档位（hline / vline / rect / oval / 元素边框 / 表格边框）

针式下 1 个点 ≈ 0.141mm，所以换算关系是：**0.5pt ≈ 0.176mm ≈ 1.25 个点**，
**0.75pt ≈ 0.265mm ≈ 1.9 个点**，**1pt ≈ 0.353mm ≈ 2.5 个点**。

| 场景 | 字段与建议值 | 理由 |
|---|---|---|
| 表格外框 | `tableDefaultBorders` 四边 `width: 0.75` | 约 2 个点，稳定不虚 |
| 表格内线（行/列线） | `tableDefaultBorders` 四边 `width: 0.5` | 1.25 个点，再细（如 0.4）会随机落到 1 个点、出现断续 |
| `hline` 分隔线 | `borderWidth: 0.75`，`height` 保持 ≥ 0.2 | 与表格外框同一视觉重量 |
| `vline` 竖线 | `borderWidth: 0.75`，`width` 保持 ≥ 0.2 | 同上 |
| `rect` / `oval` 框线 | `borderWidth: 0.75` | 圆角与斜线在低 dpi 下会锯齿，尽量用直角矩形 |
| 装饰细线（强调用） | 不要低于 **0.5** | 低于 0.5 即进入随机断续区 |

**`borderStyle` 一律用 `solid`。** `dashed` / `dotted` 的间隙在针式下会被本身就不均匀的点阵放大，
呈现为「本意是虚线、打出来是断线」，用户会误判为打印机故障。需要虚线效果请显式告知用户
「针式下虚线不可控」并建议改实线。

**线宽 `< 0.25mm`（≈ 0.7pt）是断线的高发区**，现有 A4 默认的 `hline` / `vline` 用的是 **0.75pt**，
恰好卡在上限边缘——针式场景**不要直接沿用默认值**，按上表写死。

## 5. 表格与间距

| 字段 | A4 默认 | 针式建议 | 理由 |
|---|---|---|---|
| `tableDefaultPadding` | 1（mm） | **1.5**（mm） | 针式行高本就低，内边距过小会让相邻行的点阵贴近，复写时上下联串墨 |
| `tableDefaultFontSize` | 10 | **10.5** | 与正文同档，避免同页两种字号视觉打架 |
| 表格行 `height` | 按内容 | ≥ 字号 × 1.5 折算后的 mm（10.5pt ≈ 3.7mm → **行高 ≥ 5.6mm**） | 行高是 `min-height` 语义，写小了内容会撑高但分页预算按小的算，跨页时行被切断 |
| 单元格文字防压缩 | — | 长内容加宽列或设 `wordWrap: false` | 单元格缺省会自动缩小字号到 6pt，针式下等同糊字（见 §3） |
| `tableColWidths` | — | 各列宽之和 = 元素 `width` | 不相等时设计器会回写实测宽度，跨页列对齐会错位（详见 layout-recipes 避坑 4） |
| `contentPadding*`（元素内边距） | 不设 | 与表格同一思路，建议 **1.5**（mm）起 | 文字贴线在针式下极易与边框点粘连 |

**多联纸（复写）额外注意**：

- 行高与内边距宁大勿小。复写靠物理击打压力，行距过密时下联的笔画像素会相互挤压，越往下的联越难认。
- 避免大面积 `backgroundColor` 与密集 `rect` 填充，实心块在针式上会变成「每行都全点打印」，显著拖慢出纸并加速色带磨损。

## 6. 条码与二维码（`printerDpi` 必须按针式填）

- **`printerDpi` 填针式机的实际分辨率：常见 `180`，高速档 `360`；不要填热敏惯用的 203 / 300。**
  契约对 `printerDpi` 只校验 `min: 1`，填 203 不会报错，但会让条宽按错误的点阵取整，
  出纸后条宽忽宽忽窄、扫码率下降。**用户说不清机型时，问一句「打印机铭牌上的 DPI 是多少」，
  不要猜。**
- `barWidth` 用 **3** 起步（契约取 2~8）。每模块首选宽 = `barWidth/2 × 0.25mm`，会给到
  0.375mm ≈ 2.7 个点；针式下每模块 ≥ 0.254mm（10mil）是扫码率的下界，`barWidth: 2`（0.25mm）
  本身就卡在下限之下。
- `barQuietZone` 保持缺省 **10**（一维码码制静区下限）。针式打不出浅色过渡，静区被压窄后
  「条→空→条」的跳变会直接失效，宁可牺牲条宽也不要动它。
- `barHeight` 写 **≥ 10mm**，并注意它只能落「每模块宽」的整数倍——写 10 实际可能落 10.05。
  框高不够时由条高让位、条宽绝不压缩，所以**先保证宽度够，再谈高度**。
- 二维码：针式下 `qrQuietZone` 建议显式写 **4**（ISO/IEC 18004 推荐静区），缺省 0 时码面铺满
  元素框，四周没有白纸当静区，针式的点阵扩散会让边缘模块粘连。码面边长建议 **≥ 20mm**。
- `LINE_OVER_CODE`（error）：`hline` / `vline` 横穿条码或二维码必定破坏识读，针式下更严重，
  `print_inspect_layout` 报出后必须清零，不要用「针式打不出这么细的线」作为理由保留。

## 7. 改写边界

用户在真实设计器里编辑模板时，按下面两条执行，不要越界：

- **可以直接改（表现层，改完在回复里列出来即可）**：`fontSize`、`fontWeight`、`lineHeight`、
  `letterSpacing`、`color`、`backgroundColor`、`borderWidth`、`borderStyle`、`borderColor`、
  `borders`、`tableDefaultFontSize`、`tableDefaultPadding`、`tableDefaultBorders`、
  `contentPadding*`、`textFit` 与 `shrinkMinFontSize`、`printerDpi`、`barWidth`、`barQuietZone`、
  `qrQuietZone`、`barHeight`。
- **必须先说明再改（几何层，会影响业务排版）**：元素 `left` / `top` / `width` / `height`、
  `tableColWidths`、表格行 `height`、`margins`、`paperSize`、`orientation`、`header` / `footer` 高度、
  `tablePagination`、`repeatOnEveryPage`、`fixed`、`rotate`、`outputRotation`。说明要写清：
  改哪个元素、从多少改到多少、会影响哪些相邻元素或分页结果。
- **永远不动**：`formatter` / `styler` / `dataSource` 里的表达式与业务字段、用户未要求修改的布局、
  插件元素专有属性。
- 用户只说了「用针式机打」而没指定细节时，按本篇档位**直接改表现层**并告知改了什么；
  除非几何层必须动，否则不要反问一整轮。

## 8. 改完必须过的自检清单

逐条过，任何一条命中就回去改，不要直接交付：

1. **字号**：所有文本 `fontSize` 在 9 / 10.5 / 12 / 14 四档之内；没有 `< 8` 的值。
2. **字重**：`fontWeight` 只有缺省、`normal`、`bold` 三种写法；没有 `500` / `600` / `800` 这类中间档。
   `bold` 只出现在 `fontSize ≥ 10.5` 的元素上。
3. **行高**：所有多行文本（`longText`、会换行的 `text`）显式写了 `lineHeight`，且 ≈ `fontSize × 1.5`。
4. **线宽**：所有 `borderWidth` / `borders.*.width` / `tableDefaultBorders.*.width` 均 `≥ 0.5`；
   表格外框与 `hline` / `vline` 为 `0.75`。**没有 `< 0.25mm`（≈0.7pt）的线**。
5. **线型**：`borderStyle` 没有 `dashed` / `dotted`（针式下等于断线）。
6. **颜色**：`color` 是深色且不是灰阶（`#999`、`#ccc`、`gray` 等一律改 `#000000`）；
   `backgroundColor` 已清空或改为不写。
7. **表格**：`tableDefaultPadding ≥ 1.5`（mm）；`tableColWidths` 之和等于元素 `width`；
   任何单元格没有被压到 6pt 的风险（长内容已加宽列或 `wordWrap: false`）。
8. **条码**：`printerDpi` 是 180 或 360（不是 203 / 300）；`barWidth ≥ 3`；`barQuietZone` 为缺省 10；
   `barHeight ≥ 10`（mm）。二维码 `qrQuietZone: 4`、边长 ≥ 20mm。
9. **遮挡**：`print_inspect_layout` 的 `LINE_OVER_CODE` 为 0 条。
10. **视觉回读**：已经用 `print_preview_template` 附足量样例数据看过渲染图（低 dpi 的糊与断在静态
    体检里检不出来，只能看图）。注意预览是屏幕渲染，**它是必要条件不是充分条件**——交付时
    说明「建议真机试打三张确认」。
11. **单位复核**：`lineHeight` / `fontSize` / `borderWidth` 是 pt，`tableDefaultPadding` / `contentPadding*`
    是 mm，没有把 pt 值填进 mm 字段（或反之）。
12. **没越界**：几何层改动都已在回复里明说（改哪个元素、从多少到多少、影响哪些相邻元素或分页）。

## 9. 症状 → 属性反查表

用户拿着出纸问题来问时，先按症状定位要改的字段，不要盲目调字号。

| 出纸症状 | 首查字段 | 处理 |
|---|---|---|
| 表格竖线/横线断续、缺段 | `tableDefaultBorders.*.width`、`borderWidth` | 提到 ≥ 0.5；外框 0.75 |
| 分隔线只在部分行出现 | `hline` / `vline` 的 `borderWidth` 或 `height` / `width` | 线宽 ≥ 0.75，厚度 ≥ 0.2mm |
| 小字糊成一团、缺笔画 | `fontSize`、`fontWeight` | 提到 ≥ 9pt；去掉 `bold` |
| 数字/字母忽宽忽窄、字距不匀 | `fontSize` 不在四档、`letterSpacing` 非 0 | 吸附字号，`letterSpacing` 归 0 |
| 相邻行文字粘连 | `lineHeight` 缺省、表格行 `height` 偏小 | 显式写 `fontSize × 1.5`，行高 ≥ 5.6mm |
| 文字整体比设计小很多 | 单元格走过去字号缩小的缺省行为 | 加宽列或 `wordWrap: false`，必要时 `shrinkMinFontSize: 9` |
| 浅色文字/底色没打出来 | `color`、`backgroundColor` | 改 `#000000`，清掉背景色 |
| 虚线打成了断线 | `borderStyle` | 改 `solid` |
| 条码扫不出、条宽不均 | `printerDpi`、`barWidth` | `printerDpi` 改 180/360，`barWidth ≥ 3` |
| 二维码边缘粘连、扫不出 | `qrQuietZone`、元素尺寸 | `qrQuietZone: 4`，码面 ≥ 20mm |
| 多联纸越往下越难认 | 行高、内边距、实心填充 | 行高与内边距放大，去掉大面积实心块 |
| 出纸速度明显变慢 | 大面积 `rect` 填充、满宽深色块 | 去填充，改线框 |

**拿不准机型时问用户打印机铭牌上的 DPI，不要猜；能给出「改了什么 + 为什么 + 建议真机试打」三件事的
回答，比长篇解释有价值。**
