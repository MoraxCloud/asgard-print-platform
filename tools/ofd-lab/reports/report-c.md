# OFD 导出实验室评测报告（方案 C）

- 生成时间：2026-12-10T01:52:45.645Z
- 模式：仅结构体检（--reader-only）
- 语料总数：16（真实模板 8 + 合成边界 8）
- 结构体检全通（A1~A9 错误 = 0）：**16 / 16**（总错误数：0，其中 A6 路径语法错误：0，A2 DeltaX 错误：0）
- 负面用例通过：**3 / 3**

## 1. 全量语料矩阵结果

| 语料 | 页数 | A1~A9 错误 | 文本/描边/填充/图 | 缺失字 | 几何中位(mm) | 像素差异(%) | OFD体积(KB) | 耗时(ms) | 状态 |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 真实1：综合示例 (`template-comprehensive-showcase`) | 2 | 0 | 0/0/0/2 | - | - | - | 9539.5 | 1074 | PASS |
| 真实2：针式三联单 (`template-dot-matrix-triplicate`) | 3 | 0 | 0/0/0/3 | - | - | - | 1131.3 | 203 | PASS |
| 真实3：多页混排 (`template-multipage-mixed-orientation`) | 3 | 0 | 0/0/0/3 | - | - | - | 1156.1 | 170 | PASS |
| 真实4：分页边界 (`template-pagination-edge`) | 8 | 0 | 0/0/0/8 | - | - | - | 1267.6 | 266 | PASS |
| 真实5：付款申请单 (`template-payment-request`) | 2 | 0 | 0/0/0/2 | - | - | - | 1118.0 | 152 | PASS |
| 真实6：采购收货单 (`template-purchase-receipt`) | 2 | 0 | 0/0/0/2 | - | - | - | 1119.5 | 140 | PASS |
| 真实7：采样登记表 (`template-sampling-form`) | 1 | 0 | 0/0/0/1 | - | - | - | 1117.8 | 151 | PASS |
| 真实8：统一字体分页 (`template-unified-font-pagination`) | 2 | 0 | 0/0/0/2 | - | - | - | 1130.1 | 146 | PASS |
| 合成1：中英混排自动换行与代理对码点 (`synth-cjk-wrap-surrogate`) | 1 | 0 | 0/0/0/1 | - | - | - | 1117.8 | 155 | PASS |
| 合成2：跨页表格与虚线/实线边框 (`synth-table-multipage-dashed`) | 2 | 0 | 0/0/0/2 | - | - | - | 1119.5 | 176 | PASS |
| 合成3：条码与二维码 SVG 矢量化（检验 C 闭合） (`synth-barcode-qrcode`) | 1 | 0 | 0/0/0/1 | - | - | - | 1117.8 | 131 | PASS |
| 合成4：SVG 复杂路径（圆弧/贝塞尔/闭合） (`synth-svg-path-arcs`) | 1 | 0 | 0/0/0/1 | - | - | - | 1117.7 | 116 | PASS |
| 合成5：PNG 图片与透明度 Alpha (`synth-images-opacity`) | 1 | 0 | 0/0/0/1 | - | - | - | 1117.8 | 173 | PASS |
| 合成6：旋转元素 90/180/270 与水印 (`synth-rotation-watermark`) | 1 | 0 | 0/0/0/1 | - | - | - | 1117.8 | 152 | PASS |
| 合成7：圆角卡片与点虚线边框 (`synth-rounded-dashed-card`) | 1 | 0 | 0/0/0/1 | - | - | - | 1117.8 | 161 | PASS |
| 合成8：多页混纸型宿主分页 (`synth-mixed-paper`) | 2 | 0 | 0/0/0/2 | - | - | - | 1113.9 | 119 | PASS |

## 2. 负面验收用例

| 用例 | 结果 | 详情 |
| --- | --- | --- |
| `neg-undeclared-font` | PASS | 正确阻断 FONT_UNDECLARED |
| `neg-font-load-failed` | PASS | 正确阻断 FONT_LOAD_FAILED |
| `neg-missing-glyph` | PASS | MISSING_GLYPH告警=true, strictGlyphs阻断=true |
