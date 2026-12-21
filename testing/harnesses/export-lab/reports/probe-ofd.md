# PDF / OFD 导出验收报告（export-lab）

- 生成时间：2026-12-13T11:18:32.542Z
- 判据规范：testing/plans/pdf-ofd-export.md
- 用例：1（门禁档 1）· 异常：1 条
- 结论：**FAIL（EXP-MIX-L180-ofd）**

| 用例 | 说明 | 期望尺寸(mm) | 导出尺寸(mm) | 旋转方向 导出/打印 | 文字条数 导出/打印 | OFD审计 | 结果 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| EXP-MIX-L180-ofd | 横向页 180°（页尺寸不变，最易漏检） | 210×297 / 297×210 / 210×297 | - | - | 166 | FAIL | **FAIL**（A6） |

## 异常明细

- [A6] EXP-MIX-L180-ofd：OFD 结构审计错误 90 条：A2:第 2 页 TextObject ID=43 存在非正/NaN DeltaX 导致字符叠绘 | A2:第 2 页 TextObject ID=45 存在非正/NaN DeltaX 导致字符叠绘 | A2:第 2 页 TextObject ID=47 存在非正/NaN DeltaX 导致字符叠绘

## 未覆盖项

- 服务端 PDF（render 微服务）未纳入本 harness，属 L5 三端对照
- 客户端静默打印未纳入本 harness，属 L5 三端对照
- OFD 文字旋转方向未做与浏览器打印的 transform 对照（OFD @Transform 语义不同，判据 A3/A4 不硬套）
