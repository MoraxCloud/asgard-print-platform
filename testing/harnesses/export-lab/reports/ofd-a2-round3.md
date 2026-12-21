# PDF / OFD 导出验收报告（export-lab）

- 生成时间：2026-12-13T11:31:39.471Z
- 判据规范：testing/plans/pdf-ofd-export.md
- 用例：3（门禁档 2）· 异常：3 条
- 结论：**FAIL（EXP-HEALTH-R0-ofd, EXP-HEALTH-P90-ofd, EXP-HEALTH-P270-ofd）**

| 用例 | 说明 | 期望尺寸(mm) | 导出尺寸(mm) | 旋转方向 导出/打印 | 文字条数 导出/打印 | OFD审计 | 结果 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| EXP-HEALTH-R0-ofd | 基线 outputRotation=0 | 210×297 / 210×297 | - | - | 100 | FAIL | **FAIL**（A6） |
| EXP-HEALTH-P90-ofd | 纵向页 90° | 297×210 / 210×297 | - | - | 100 | FAIL | **FAIL**（A6） |
| EXP-HEALTH-P270-ofd | 纵向页 270° | 297×210 / 210×297 | - | - | 100 | FAIL | **FAIL**（A6） |

## 异常明细

- [A6] EXP-HEALTH-R0-ofd：OFD 结构审计错误 1 条：A2:第 1 页 TextObject ID=27 存在非正/NaN DeltaX 导致字符叠绘
- [A6] EXP-HEALTH-P90-ofd：OFD 结构审计错误 1 条：A2:第 1 页 TextObject ID=27 存在非正/NaN DeltaX 导致字符叠绘
- [A6] EXP-HEALTH-P270-ofd：OFD 结构审计错误 1 条：A2:第 1 页 TextObject ID=27 存在非正/NaN DeltaX 导致字符叠绘

## 未覆盖项

- 服务端 PDF（render 微服务）未纳入本 harness，属 L5 三端对照
- 客户端静默打印未纳入本 harness，属 L5 三端对照
- OFD 文字旋转方向未做与浏览器打印的 transform 对照（OFD @Transform 语义不同，判据 A3/A4 不硬套）
