# OFD 导出实验室评测报告（方案 A）

- 生成时间：2026-12-10T01:47:30.783Z
- 模式：完整三重比对（144 DPI）
- 语料总数：16（真实模板 8 + 合成边界 8）
- 结构体检全通（A1~A9 错误 = 0）：**11 / 16**（总错误数：57，其中 A6 路径语法错误：57，A2 DeltaX 错误：0）
- 负面用例通过：**2 / 3**

## 1. 全量语料矩阵结果

| 语料 | 页数 | A1~A9 错误 | 文本/描边/填充/图 | 缺失字 | 几何中位(mm) | 像素差异(%) | OFD体积(KB) | 耗时(ms) | 状态 |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 真实1：综合示例 (`template-comprehensive-showcase`) | 2 | 24 | 85/0/58/8 | 0 | 0.572 | 4.58% | 9530.9 | 1227 | FAIL |
| 真实2：针式三联单 (`template-dot-matrix-triplicate`) | 3 | 3 | 36/22/3/0 | 0 | 0.667 | 0.422% | 1102.2 | 174 | FAIL |
| 真实3：多页混排 (`template-multipage-mixed-orientation`) | 3 | 0 | 100/2/19/0 | 0 | 0.572 | 0.035% | 1101.9 | 170 | PASS |
| 真实4：分页边界 (`template-pagination-edge`) | 8 | 3 | 93/4/3/0 | 4 | 0.578 | 0.263% | 1107.6 | 193 | FAIL |
| 真实5：付款申请单 (`template-payment-request`) | 2 | 0 | 70/80/16/0 | 0 | 0.572 | 0.113% | 1100.8 | 150 | PASS |
| 真实6：采购收货单 (`template-purchase-receipt`) | 2 | 0 | 29/65/4/0 | 0 | 0.578 | 0.336% | 1099.3 | 158 | PASS |
| 真实7：采样登记表 (`template-sampling-form`) | 1 | 0 | 129/362/0/0 | 33 | 0.578 | 1.656% | 1103.5 | 186 | FAIL |
| 真实8：统一字体分页 (`template-unified-font-pagination`) | 2 | 24 | 85/0/58/8 | 0 | 0.572 | 3.601% | 1121.5 | 188 | FAIL |
| 合成1：中英混排自动换行与代理对码点 (`synth-cjk-wrap-surrogate`) | 1 | 0 | 5/0/0/0 | 0 | 0.579 | 0.071% | 1097.3 | 137 | PASS |
| 合成2：跨页表格与虚线/实线边框 (`synth-table-multipage-dashed`) | 2 | 0 | 95/365/5/0 | 0 | 0.572 | 1.597% | 1102.2 | 143 | PASS |
| 合成3：条码与二维码 SVG 矢量化（检验 C 闭合） (`synth-barcode-qrcode`) | 1 | 3 | 2/0/3/0 | 0 | 3.749 | 1.273% | 1101.7 | 148 | FAIL |
| 合成4：SVG 复杂路径（圆弧/贝塞尔/闭合） (`synth-svg-path-arcs`) | 1 | 0 | 1/3/0/0 | 0 | 0.762 | 0.047% | 1096.9 | 134 | PASS |
| 合成5：PNG 图片与透明度 Alpha (`synth-images-opacity`) | 1 | 0 | 1/0/0/2 | 0 | 0.762 | 2.883% | 1097.1 | 141 | PASS |
| 合成6：旋转元素 90/180/270 与水印 (`synth-rotation-watermark`) | 1 | 0 | 4/0/0/0 | 0 | 0.671 | 0.01% | 1096.9 | 189 | PASS |
| 合成7：圆角卡片与点虚线边框 (`synth-rounded-dashed-card`) | 1 | 0 | 1/1/0/0 | 0 | 0.761 | 0.072% | 1096.9 | 160 | PASS |
| 合成8：多页混纸型宿主分页 (`synth-mixed-paper`) | 2 | 0 | 2/0/0/0 | - | - | - | 1097.2 | 127 | PASS |

## 2. 负面验收用例

| 用例 | 结果 | 详情 |
| --- | --- | --- |
| `neg-undeclared-font` | PASS | 正确阻断 FONT_UNDECLARED |
| `neg-font-load-failed` | PASS | 正确阻断 FONT_LOAD_FAILED |
| `neg-missing-glyph` | FAIL | MISSING_GLYPH告警=false, strictGlyphs阻断=false |

## 3. 检出的严重异常明细（前 30 条）

- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=55 AbbreviatedData 语法错误：操作符 "B" 缺少参数（期望 6 个，实际 0 个）
- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=56 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=57 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=64 AbbreviatedData 语法错误：操作符 "B" 缺少参数（期望 6 个，实际 0 个）
- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=65 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=66 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=73 AbbreviatedData 语法错误：操作符 "B" 缺少参数（期望 6 个，实际 0 个）
- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=74 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=75 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=82 AbbreviatedData 语法错误：操作符 "B" 缺少参数（期望 6 个，实际 0 个）
- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=83 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 1 页 PathObject ID=84 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=122 AbbreviatedData 语法错误：操作符 "B" 缺少参数（期望 6 个，实际 0 个）
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=123 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=124 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=131 AbbreviatedData 语法错误：操作符 "B" 缺少参数（期望 6 个，实际 0 个）
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=132 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=133 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=140 AbbreviatedData 语法错误：操作符 "B" 缺少参数（期望 6 个，实际 0 个）
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=141 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=142 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=149 AbbreviatedData 语法错误：操作符 "B" 缺少参数（期望 6 个，实际 0 个）
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=150 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-comprehensive-showcase][A6]` 第 2 页 PathObject ID=151 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-dot-matrix-triplicate][A6]` 第 1 页 PathObject ID=6 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-dot-matrix-triplicate][A6]` 第 1 页 PathObject ID=9 AbbreviatedData 语法错误：操作符 "B" 缺少参数（期望 6 个，实际 0 个）
- `[template-dot-matrix-triplicate][A6]` 第 1 页 PathObject ID=10 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-pagination-edge][A6]` 第 1 页 PathObject ID=42 AbbreviatedData 语法错误：操作符 "B" 缺少参数（期望 6 个，实际 0 个）
- `[template-pagination-edge][A6]` 第 1 页 PathObject ID=43 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
- `[template-pagination-edge][A6]` 第 1 页 PathObject ID=45 AbbreviatedData 语法错误：操作符 "B" 第 1 个参数非数字："M"
