# 第 1 轮 PDCA · 方案探针与范围加固

- 路径：B（复核加固）；基线：`checkboxLabel` 已在 `65827a7` 实现，基线测试全绿（core 43 / contract 4 / canvas 5 例）。
- 执行方式：只读探针，不改产品实现；临时探针跑通后归移动到 `evidence/` 留存。

## P（Plan）

按提示词 B.7 列出 8 条假设及判据，开工前不写产品实现。

## D（Do）· 8 条假设实测

| # | 假设 | 实测方式 | 结论 |
| --- | --- | --- | --- |
| 1 | OFD `parseSvgVector` 只认 `g/rect/path/text`，`polyline/line/circle` 被整条静默丢弃 | 探针 `ofd-svg.probe.spec.ts`：同段 SVG 含 4 种标签，断言只解析出 `path` | 成立：解析出 1 条 path，其余 3 种被忽略 |
| 2 | OFD 只读 SVG 标签属性，不读 CSS 的 `stroke-width` | 同上探针：属性写法 vs style 写法 | 成立：`stroke-width` 写成属性保留(12)、写成 style 丢失(undefined)；附带记录 `stroke`/`fill` 属性与 style 都读（非本假设范围，现行实现写成属性，安全） |
| 3 | `acceptsElementBorder:false` → `resolveElementBorder` 返回 null，不叠第二圈 | 读 `element-border.ts:53` + 能力登记 `element-capabilities.ts:206` | 成立：`acceptsElementBorder` 为 false 时首行返回 null |
| 4 | `html-generator` switch 对未知类型走文本回落，新 case 必须显式加 | 读 `html-generator.ts:569` switch + `checkbox-render.test.ts` 快照 | 成立：`case 'checkboxLabel'` 显式存在，输出 `<path>`/`<rect>` 而非文本空壳 |
| 5 | 契约漂移闸门：漏登记 option/类型时 `tsc` 报错 | 读 `contract/src/schema/element.ts:3,85`：`elementTypeSchema` 只列 `checkboxLabel`，`OPTION_META` 由 `DYNAMIC_OPTION_KEYS` 映射 | 成立：契约从 core 单一真源派生，漏登记会类型不通过 |
| 6 | `DYNAMIC_OPTION_KEYS` 含 `checked` 后 `dynamic` 规则可逐行驱动勾选 | 探针 `dynamic-checked.probe.spec.ts`：白名单含 `checked` + `dynamic.checked` 求真写回 | 成立（**盲区已补探针**）：现有 `dynamic-rules.business.test.ts` 白名单表未含 `checked`，本次补探针确认逐行驱动可用 |
| 7 | 单类型内空/非空标签切换时 DOM 与边框落点正确且不叠两圈 | `checkbox-render.test.ts` 快照：空标签 border 在外层且无 `print-checkbox-box`；非空标签 border 在内层方框、外层无 border | 成立 |
| 8 | `S=min(w,h)-2p`（空）/`S=h-2p`（非空）；`S<=0` 不画勾并记诊断 | `checkbox.test.ts` 几何用例 + `checkbox-render.test.ts` 退化用例 | 成立 |

## C（Check）

- 8/8 假设逐条有实测结论，无与 spec 冲突项。
- 唯一新发现：`checked` 的 dynamic 逐行驱动缺显式测试（盲区），已补探针并转绿。

## A（Act）

- 成立假设固化为硬约束；探针 6 升级为第 2 轮补测项（写入正式测试矩阵）。
- 探针副本：`evidence/ofd-svg.probe.spec.ts`、`evidence/dynamic-checked.probe.spec.ts`。
- **门槛达成**：8 条假设逐条有结论，冲突项 0 → 可进入第 2 轮。
