# OFD 导出实验室评测报告（方案 A_PRIME）

- 生成时间：2026-12-13T14:49:20.399Z
- 模式：完整三重比对（144 DPI）
- 语料总数：17（真实模板 9 + 合成边界 8）
- 结构体检全通（A1~A9 错误 = 0）：**17 / 17**（总错误数：0，其中 A6 路径语法错误：0，A2 DeltaX 错误：0）
- 负面用例通过：**3 / 3**

## 1. 全量语料矩阵结果

| 语料 | 页数 | A1~A9 错误 | 文本/描边/填充/图 | 缺失字 | 几何中位(mm) | 像素差异(%) | OFD体积(KB) | 耗时(ms) | 状态 |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 真实1：综合示例 (`template-comprehensive-showcase`) | 2 | 0 | 85/0/58/8 | 0 | 0.572 | 1.664% | 9530.9 | 1251 | PASS |
| 真实2：针式三联单 (`template-dot-matrix-triplicate`) | 3 | 0 | 36/22/3/0 | 0 | 0.667 | 0.124% | 1102.2 | 152 | PASS |
| 真实3：多页混排 (`template-multipage-mixed-orientation`) | 3 | 0 | 100/2/19/0 | 0 | 0.572 | 0.154% | 1102.0 | 128 | PASS |
| 真实4：分页边界 (`template-pagination-edge`) | 7 | 0 | 93/4/3/0 | 0 | 0.578 | 0.18% | 1107.1 | 160 | PASS |
| 真实5：付款申请单 (`template-payment-request`) | 2 | 0 | 70/80/16/0 | 0 | 0.572 | 0.344% | 1100.8 | 129 | PASS |
| 真实6：采购收货单 (`template-purchase-receipt`) | 2 | 0 | 29/65/4/0 | 0 | 0.578 | 0.347% | 1099.4 | 121 | PASS |
| 真实7：采样登记表 (`template-sampling-form`) | 1 | 0 | 129/362/0/0 | 0 | 0.579 | 0.744% | 1103.5 | 131 | PASS |
| 真实8：统一字体分页 (`template-unified-font-pagination`) | 2 | 0 | 85/0/58/8 | 0 | 0.572 | 0.824% | 1121.6 | 190 | PASS |
| 真实9：健康体检报告 (`template-health-report`) | 2 | 0 | 101/2/8/0 | 0 | 0.612 | 0.428% | 1101.9 | 148 | PASS |
| 合成1：中英混排自动换行与代理对码点 (`synth-cjk-wrap-surrogate`) | 1 | 0 | 5/0/0/0 | 0 | 0.579 | 0.064% | 1097.3 | 114 | PASS |
| 合成2：跨页表格与虚线/实线边框 (`synth-table-multipage-dashed`) | 2 | 0 | 95/365/5/0 | 0 | 0.572 | 1.675% | 1102.3 | 120 | PASS |
| 合成3：条码与二维码 SVG 矢量化（检验 C 闭合） (`synth-barcode-qrcode`) | 1 | 0 | 2/0/3/0 | 0 | 3.749 | 0.235% | 1101.7 | 116 | PASS |
| 合成4：SVG 复杂路径（圆弧/贝塞尔/闭合） (`synth-svg-path-arcs`) | 1 | 0 | 1/3/0/0 | 0 | 0.762 | 0.058% | 1097.0 | 125 | PASS |
| 合成5：PNG 图片与透明度 Alpha (`synth-images-opacity`) | 1 | 0 | 1/0/0/2 | 0 | 0.762 | 2.882% | 1097.1 | 113 | PASS |
| 合成6：旋转元素 90/180/270 与水印 (`synth-rotation-watermark`) | 1 | 0 | 4/0/0/0 | 0 | 0.671 | 0.01% | 1096.9 | 108 | PASS |
| 合成7：圆角卡片与点虚线边框 (`synth-rounded-dashed-card`) | 1 | 0 | 1/1/0/0 | 0 | 0.761 | 0.093% | 1096.9 | 105 | PASS |
| 合成8：多页混纸型宿主分页 (`synth-mixed-paper`) | 2 | 0 | 2/0/0/0 | - | - | - | 1097.3 | 105 | PASS |

## 2. 负面验收用例

| 用例 | 结果 | 详情 |
| --- | --- | --- |
| `neg-undeclared-font` | PASS | 正确阻断 FONT_UNDECLARED |
| `neg-font-load-failed` | PASS | 正确阻断 FONT_LOAD_FAILED |
| `neg-missing-glyph` | PASS | MISSING_GLYPH告警=true, strictGlyphs阻断=true |
