# PDF / OFD 导出验收报告（export-lab）

- 生成时间：2026-12-13T11:17:14.337Z
- 判据规范：testing/plans/pdf-ofd-export.md
- 用例：1（门禁档 1）· 异常：0 条
- 结论：**PASS**

| 用例 | 说明 | 期望尺寸(mm) | 导出尺寸(mm) | 旋转方向 导出/打印 | 文字条数 导出/打印 | OFD审计 | 结果 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| EXP-HEALTH-R0-pdf | 基线 outputRotation=0 | 210×297 / 210×297 | 210×297 / 210×297 | h/h / h/h | 46/53 / 46/57 | - | PASS |

## 未覆盖项

- 服务端 PDF（render 微服务）未纳入本 harness，属 L5 三端对照
- 客户端静默打印未纳入本 harness，属 L5 三端对照
- OFD 文字旋转方向未做与浏览器打印的 transform 对照（OFD @Transform 语义不同，判据 A3/A4 不硬套）
