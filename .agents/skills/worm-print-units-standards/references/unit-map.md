# 单位字段映射

## 公共常量与函数

唯一实现：`packages/core/src/unit-system.ts`

| 名称 | 含义 |
| --- | --- |
| `MM_PER_INCH` | 每英寸毫米数，25.4 |
| `PT_PER_INCH` | 每英寸点数，72 |
| `PX_PER_INCH` | 每英寸 CSS 像素数，96 |
| `MICROMETERS_PER_INCH` | 每英寸微米数，25400 |
| `MICROMETERS_PER_MM` | 每毫米微米数，1000 |
| `MM_PER_PT` | 每 pt 毫米数 |
| `PT_PER_MM` | 每毫米 pt 数 |
| `MM_PER_PX` | 每 CSS px 毫米数 |
| `PX_PER_MM` | 每毫米 CSS px 数 |

函数：

- `mmToPoints()` / `pointsToMm()`
- `mmToPixels()` / `pixelsToMm()`
- `millimetersToMicrometers()` / `mmToMicrometers()` / `micrometersToMillimeters()`
- `millimetersToInches()` / `inchesToMillimeters()`
- `micrometersToInches()` / `inchesToMicrometers()`

## 模板字段

| 字段 | 单位 | 备注 |
| --- | --- | --- |
| `left/top/width/height` | mm | 元素边框盒坐标与尺寸 |
| `marginTop/marginRight/marginBottom/marginLeft` | mm | 元素四向外边距 |
| `fontSize` | pt | 所有文本元素 |
| `lineHeight` / `letterSpacing` | pt | 字体排版 |
| `shrinkMinFontSize` | pt | 自动缩小下限 |
| `borderWidth` / `borders.*.width` | pt | 元素与单元格边框 |
| `contentPadding*` | mm | 内容内边距 |
| `watermark.tileWidth/tileHeight` | mm | 水印瓦片尺寸；`tileUnit` 缺省按 px 解析并迁移 |
| `tableColWidths` / 行高 / cell padding | mm | 表格几何 |
| `barWidth` / `barQuietZone` / `qrQuietZone` | module | 条码模块体系 |
| `barHeight` | mm | 条码条区高度 |
| `printerDpi` | dots/in | 点阵吸附 |
| `rotate` | deg | 元素旋转 |
| `fitScale` | % | 图片裁剪放大 |
| `longTextIndent` | em | 随字号缩放 |

## 纸张与协议

| 场景 | 单位 |
| --- | --- |
| 模板 `customWidth/customHeight` | mm |
| `PaperMm` / `MarginsMm` | mm |
| `ViewportPx` / `RawMeasurement` | CSS px |
| 桌面打印 `PrintOptions.paperSize/margins` | μm |
| 浏览器预渲染 `paperMm` | mm |

## 输出链路

| 输出 | 内部单位 | 规则 |
| --- | --- | --- |
| HTML/CSS | mm + pt | 几何用 mm，字体和边框用 pt |
| Chromium / Playwright PDF | mm | `page.pdf()` 宽高与边距使用 mm 字符串 |
| Electron `printToPDF` | in | `millimetersToInches()` 转英寸 |
| 纯前端 PDF 插件 | pt | `mmToPoints()` 转 pt，PDF 原点在左下角 |
| OFD 插件 | mm | 输入 pt 通过 `pointsToMm()` 转 mm |
| Excel 插件 | pt + Excel 宽度单位 | 行高 mm→pt；列宽是启发式映射，不是物理单位 |
| ECharts | CSS px | 通过 `mmToPx()` 生成逻辑像素画布 |

## 条码

```text
barWidth = 模块倍率
静区 = 模块数
barHeight = mm
每模块基础宽 = 0.25mm
推荐最小模块宽 = 0.254mm
printerDpi 下的每毫米点数 = dpi / MM_PER_INCH
```

条宽优先，条高让位；在任何缩放前先按 dpi 吸附到整数打印点。

## 常见错误

- 把 `opts.borderWidth` 当 mm 写入 PDF/OFD。它始终是 pt。
- 把 `barWidth` 当 mm。它是模块倍率。
- 把桌面协议微米值直接当 mm。
- 在设计器精确坐标换算中误用会取整的 `@worm-print-platform/core` `mmToPx()`。
- 在 PDF 插件中直接调用 `mm * 72 / 25.4`，而不是 `mmToPoints()`。
- 为“统一”而修改模板字段公开单位，制造模板迁移与兼容性破坏。
