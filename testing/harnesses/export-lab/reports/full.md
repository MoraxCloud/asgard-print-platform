# PDF / OFD 导出验收报告（export-lab）

- 生成时间：2026-12-13T11:18:59.665Z
- 判据规范：testing/plans/pdf-ofd-export.md
- 用例：18（门禁档 12）· 异常：5 条
- 结论：**FAIL（EXP-MIX-L180-ofd, EXP-MIX-L270-ofd, EXP-MIX-P270-ofd, EXP-HEALTH-R0-ofd, EXP-HEALTH-P270-ofd）**

| 用例 | 说明 | 期望尺寸(mm) | 导出尺寸(mm) | 旋转方向 导出/打印 | 文字条数 导出/打印 | OFD审计 | 结果 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| EXP-MIX-R0-pdf | 基线 outputRotation=0 | 210×297 / 297×210 / 210×297 | 210×297 / 297×210 / 210×297 | h/h/h / h/h/h | 29/124/17 / 29/125/17 | - | PASS |
| EXP-MIX-R0-ofd | 基线 outputRotation=0 | 210×297 / 297×210 / 210×297 | - | - | 166 | ok | PASS |
| EXP-MIX-L90-pdf | 横向页 90° | 210×297 / 210×297 / 210×297 | 210×297 / 210×297 / 210×297 | h/r90/h / h/r90/h | 29/124/17 / 29/125/17 | - | PASS |
| EXP-MIX-L90-ofd | 横向页 90° | 210×297 / 210×297 / 210×297 | - | - | 573 | ok | PASS |
| EXP-MIX-L180-pdf | 横向页 180°（页尺寸不变，最易漏检） | 210×297 / 297×210 / 210×297 | 210×297 / 297×210 / 210×297 | h/r180/h / h/r180/h | 29/124/17 / 29/125/17 | - | PASS |
| EXP-MIX-L180-ofd | 横向页 180°（页尺寸不变，最易漏检） | 210×297 / 297×210 / 210×297 | - | - | 166 | FAIL | **FAIL**（A6） |
| EXP-MIX-L270-pdf | 横向页 270° | 210×297 / 210×297 / 210×297 | 210×297 / 210×297 / 210×297 | h/r270/h / h/r270/h | 29/124/17 / 29/125/17 | - | PASS |
| EXP-MIX-L270-ofd | 横向页 270° | 210×297 / 210×297 / 210×297 | - | - | 543 | FAIL | **FAIL**（A6） |
| EXP-MIX-P90-pdf | 纵向页 90° | 297×210 / 297×210 / 210×297 | 297×210 / 297×210 / 210×297 | r90/h/h / r90/h/h | 29/124/17 / 23/125/17 | - | PASS |
| EXP-MIX-P90-ofd | 纵向页 90° | 297×210 / 297×210 / 210×297 | - | - | 469 | ok | PASS |
| EXP-MIX-P270-pdf | 纵向页 270° | 297×210 / 297×210 / 210×297 | 297×210 / 297×210 / 210×297 | r270/h/h / r270/h/h | 29/124/17 / 23/125/17 | - | PASS |
| EXP-MIX-P270-ofd | 纵向页 270° | 297×210 / 297×210 / 210×297 | - | - | 465 | FAIL | **FAIL**（A6） |
| EXP-HEALTH-R0-pdf | 基线 outputRotation=0 | 210×297 / 210×297 | 210×297 / 210×297 | h/h / h/h | 46/53 / 46/57 | - | PASS |
| EXP-HEALTH-R0-ofd | 基线 outputRotation=0 | 210×297 / 210×297 | - | - | 100 | FAIL | **FAIL**（A6） |
| EXP-HEALTH-P90-pdf | 纵向页 90° | 297×210 / 210×297 | 297×210 / 210×297 | r90/h / r90/h | 46/53 / 44/57 | - | PASS |
| EXP-HEALTH-P90-ofd | 纵向页 90° | 297×210 / 210×297 | - | - | 439 | ok | PASS |
| EXP-HEALTH-P270-pdf | 纵向页 270° | 297×210 / 210×297 | 297×210 / 210×297 | r270/h / r270/h | 46/53 / 44/57 | - | PASS |
| EXP-HEALTH-P270-ofd | 纵向页 270° | 297×210 / 210×297 | - | - | 429 | FAIL | **FAIL**（A6） |

## 异常明细

- [A6] EXP-MIX-L180-ofd：OFD 结构审计错误 90 条：A2:第 2 页 TextObject ID=43 存在非正/NaN DeltaX 导致字符叠绘 | A2:第 2 页 TextObject ID=45 存在非正/NaN DeltaX 导致字符叠绘 | A2:第 2 页 TextObject ID=47 存在非正/NaN DeltaX 导致字符叠绘
- [A6] EXP-MIX-L270-ofd：OFD 结构审计错误 50 条：A2:第 2 页 TextObject ID=52 存在非正/NaN DeltaX 导致字符叠绘 | A2:第 2 页 TextObject ID=53 存在非正/NaN DeltaX 导致字符叠绘 | A2:第 2 页 TextObject ID=58 存在非正/NaN DeltaX 导致字符叠绘
- [A6] EXP-MIX-P270-ofd：OFD 结构审计错误 27 条：A2:第 1 页 TextObject ID=15 存在非正/NaN DeltaX 导致字符叠绘 | A2:第 1 页 TextObject ID=20 存在非正/NaN DeltaX 导致字符叠绘 | A2:第 1 页 TextObject ID=24 存在非正/NaN DeltaX 导致字符叠绘
- [A6] EXP-HEALTH-R0-ofd：OFD 结构审计错误 1 条：A2:第 1 页 TextObject ID=27 存在非正/NaN DeltaX 导致字符叠绘
- [A6] EXP-HEALTH-P270-ofd：OFD 结构审计错误 29 条：A2:第 1 页 TextObject ID=25 存在非正/NaN DeltaX 导致字符叠绘 | A2:第 1 页 TextObject ID=42 存在非正/NaN DeltaX 导致字符叠绘 | A2:第 1 页 TextObject ID=43 存在非正/NaN DeltaX 导致字符叠绘

## 未覆盖项

- 服务端 PDF（render 微服务）未纳入本 harness，属 L5 三端对照
- 客户端静默打印未纳入本 harness，属 L5 三端对照
- OFD 文字旋转方向未做与浏览器打印的 transform 对照（OFD @Transform 语义不同，判据 A3/A4 不硬套）
