# PDF / OFD 导出验收报告（export-lab）

- 生成时间：2026-12-13T14:46:07.739Z
- 判据规范：testing/plans/pdf-ofd-export.md
- 用例：2（门禁档 2）· 异常：1 条
- 结论：**FAIL（EXP-HEALTH-R0-pdf）**

| 用例 | 说明 | 期望尺寸(mm) | 导出尺寸(mm) | 旋转方向 导出/打印 | 文字条数 导出/打印 | OFD审计 | 结果 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| EXP-HEALTH-R0-pdf | 基线 outputRotation=0 | 210×297 / 210×297 | 210×297 / 210×297 | h/h / h/h | 46/53 / 46/54 | - | **FAIL**（A7） |
| EXP-HEALTH-R0-ofd | 基线 outputRotation=0 | 210×297 / 210×297 | - | - | 101 | ok | PASS |

## A7 像素对照（附录，分阶段接入，不计退出码）

| 用例 | 判定 | 页 | 匹配域 | 最大偏移(mm) | P95偏移(mm) | 偏移超限 | 丢失域/面积(mm²) | 新增域/面积(mm²) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EXP-HEALTH-R0-pdf | offsets | 2 | 93 | 14.63 | 6.52 | 9 | 1/5.22 | 66/710.08 |
| EXP-HEALTH-R0-ofd | offsets | 2 | 99 | 45.62 | 7.46 | 9 | 0/0.00 | 67/807.48 |

## 异常明细

- [A7] EXP-HEALTH-R0-pdf：A7 丢失域面积 5.22mm² 超过阈值 0mm²（像素对照发现内容丢失）

## 未覆盖项

- 服务端 PDF（render 微服务）未纳入本 harness，属 L5 三端对照
- 客户端静默打印未纳入本 harness，属 L5 三端对照
- OFD 文字旋转方向未做与浏览器打印的 transform 对照（OFD @Transform 语义不同，判据 A3/A4 不硬套）
