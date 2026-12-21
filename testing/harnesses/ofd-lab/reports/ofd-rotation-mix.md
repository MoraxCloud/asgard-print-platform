# OFD 导出实验室评测报告（方案 A_PRIME）

- 生成时间：2026-12-13T11:21:00.598Z
- 模式：完整三重比对（144 DPI）
- 语料总数：1（真实模板 1 + 合成边界 0）
- 结构体检全通（A1~A9 错误 = 0）：**1 / 1**（总错误数：0，其中 A6 路径语法错误：0，A2 DeltaX 错误：0）
- 负面用例通过：**3 / 3**

## 1. 全量语料矩阵结果

| 语料 | 页数 | A1~A9 错误 | 文本/描边/填充/图 | 缺失字 | 几何中位(mm) | 像素差异(%) | OFD体积(KB) | 耗时(ms) | 状态 |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 真实3：多页混排 (`template-multipage-mixed-orientation`) | 3 | 0 | 100/2/19/0 | 0 | 0.572 | 0.599% | 1102.0 | 324 | PASS |

## 2. 负面验收用例

| 用例 | 结果 | 详情 |
| --- | --- | --- |
| `neg-undeclared-font` | PASS | 正确阻断 FONT_UNDECLARED |
| `neg-font-load-failed` | PASS | 正确阻断 FONT_LOAD_FAILED |
| `neg-missing-glyph` | PASS | MISSING_GLYPH告警=true, strictGlyphs阻断=true |
