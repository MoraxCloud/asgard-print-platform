# OFD 结构审计 A2（DeltaX 非正）· 根因调查

## 0. 结论（根因分组 + 一句话）

- **根因只有一组，且与旋转无关**：体检报告 `el7` 长文本元素的 HTML 因 `line-height:1.5pt`（=2px，小于字号 12px）且 `white-space:normal`（模板 `\n` 被折叠）而在 190mm 框内**视觉换行**；`extractTextLineBoxes` 用 `top` 容差（max(2, 17×0.45)=7.65px）把只差 2px 的两行误判为同一行，再用逐码点 Range 的 `left` 差算 DeltaX，跨行处 `37.78 − 736.5 = −698.72px` 被 `toCharAdvancesMm` 钳制成 **0**，触发 A2。
- 三例同源：`R0 / P90 / P270` 的 `TextObject ID=27` **文本、字体、字号、DeltaX 数组完全一致**（26 步，仅第 23 步为 0），差异只有转子施加后的 Boundary/CTM；修复 `5734158` 后转子不再进入探测坐标系，所以旋转档与基线同步失败或同步通过，不存在「P90 单独正常」的机制。
- 任务描述中「P90 ok、P270 29 条、零步在『如』」与当前可复现状态不符：29 条是 `full.md` 的**修复前**快照，零步实际在「时→就」之间（`如` 是第 15 字，步进正常 11.03px）。本轮未改任何代码。

## 1. 复跑与证据（命令、退出码、产物路径、报告路径）

| 项 | 内容 |
| --- | --- |
| 命令 | `npm run export:lab -- --corpus health --format ofd --report ofd-a2-round3 --keep-artifacts` |
| 退出码 | **1**（3/3 用例 FAIL，均报 A6；`npm` 管道尾命令为 0，harness 自身退出 1） |
| 控制台 | `[export-lab] 矩阵：health × 全档 × ofd = 3 用例`；R0/P90/P270 各 `→ FAIL（A6）`；`汇总：通过 0/3，异常 3 条` |
| 报告（仓库） | `testing/harnesses/export-lab/reports/ofd-a2-round3.md` / `.json` |
| 报告（临时副本） | `/tmp/ofd-a2-round3/reports/ofd-a2-round3.md` / `.json` |
| 产物 | `testing/harnesses/export-lab/out/EXP-HEALTH-{R0,P90,P270}-ofd.ofd`，字节数 **1,127,928 / 1,128,031 / 1,128,167**；已复制到 `/tmp/ofd-a2-round3/out/` |
| 解包与取证脚本（仅临时） | `/tmp/ofd-audit/parse.mjs`（解析 TextObject）、`/tmp/ofd-audit/html-range.mjs`（浏览器 Range 逐码点量测）、`/tmp/ofd-audit/html-detail.mjs`（DOM/样式链） |
| 打印 HTML（临时） | `/tmp/ofd-audit/health-{R0,P90,P270}.html` |

复跑严格遵守只读约束：未修改/创建/删除仓库源码或配置，未 `git add`、未重启 dev server；上述 harness 产物是执行任务第 1 步时按其默认路径生成的 git-ignored `out/` 与新报告文件，已同步复制到临时目录供分析。历史对照：`testing/harnesses/export-lab/reports/full.md`（修复前：P90 ok、P270 29 条 A2）、`report-2026-12-13.md`（修复后：3 例各 1 条 A2，与本次一致）、`tasks.md` 任务 16。

## 2. 逐对象取证（ID / 文本 / 字符 / DeltaX / Boundary / CTM）

三例命中同一个对象：`第 1 页 TextObject ID=27`（全文 47 个 TextObject，只有 1 个坏对象）。

| 属性 | R0 | P90 | P270 |
| --- | --- | --- | --- |
| 文本（27 码点） | `3. 三个月后复查血脂、血压；如有头晕胸闷请及时就诊。` | 同左 | 同左 |
| 字体 / 字号 | `Font=1`（ZCOOL KuaiLe）/ `Size=3.175mm`（9pt） | 同左 | 同左 |
| Boundary(mm) | `9.996 134.669 187.792 3.704` | `158.626 9.996 3.704 187.792` | `134.669 12.208 3.704 187.792` |
| CTM | 无 | `0,1,-1,0,3.704,0` | `0,-1,1,0,0,187.792` |
| TextCode X/Y | `0 / 2.794` | 同左 | 同左 |
| DeltaX(26) | 见下 | **完全相同** | **完全相同** |

DeltaX 原始序列（三例逐值一致）：

```
索引: 0     1     2    3     4     5     6     7     8     9    10    11    12    13    14    15    16    17    18    19    20    21    22    23    24    25
值:   2.092 0.711 0.794 2.919 2.923 2.919 2.923 2.919 2.923 2.923 2.919 2.923 2.919 2.923 2.919 2.923 2.919 2.923 2.919 2.919 2.919 2.919 2.919 0(ZERO) 2.919 2.923
字符: 3     .     <空> 三    个    月    后    复    查    血    脂    、    血    压    ；    如    有    头    晕    胸    闷    请    及    时    就    诊    。
```

- 非正步位于 **i=23**：前字「时」（第 24 码点）→ 后字「就」（第 25 码点），前前字「及」、后后字「诊」。`如` 在 i=15，步进 2.923mm，正常。
- 浏览器打印 HTML（`/tmp/ofd-audit/health-R0.html`）里同一文本节点 `div.print-element[data-element-id=el7]`，computed `font-family:"ZCOOL KuaiLe",…`、`font-size:12px`、`line-height:2px`、`white-space:normal`、盒宽 `718.11px`（190mm）。逐码点 Range 左坐标：`时`=736.50px（top 508.98），`就`=37.78px（top 510.98），差 **−698.72px**；其后 `诊`=48.81、`。` 续在下一行。其余相邻步为 11.03~11.05px（≈2.919~2.923mm），与 OFD DeltaX 一一对应。
- 打印路径正常：Chromium 直接把这两段画成两行（Range 盒已体现换行），不生成 DeltaX，A2 审计管不到；只有 OFD 探测把两行塞进一个 TextObject 才暴露 0 步。
- 字体缺字假设排除：ofd-lab 报告 `miss=0`、A4 cmap 检查通过，`时/就` 均有字形；`measureText` 在 OFD 探测链路里根本未被调用；Range 回退（`hardLines` 分支，无 `charLeftsPx`）会走 `estimateCharAdvancesMm` 给出正的字宽估计，也不会产生 0。

## 3. 根因分析（机制 → 代码路径 → 为什么 R0/P90/P270 不同）

**机制链（单一根因）：**

1. `demos/templates/template-health-report.json:289-299`：`el7` 为 `longText`，`formatter="{summary.advice}"`，`fontSize:9`、`lineHeight:1.5`。`packages/core/src/render/html-generator.ts:436` 把它输出为 `line-height:1.5pt`（=2px）而字号是 12px；模板 `keepLineBreaks` 未开 → `white-space:normal`，`advice` 里的 `\n` 被折叠为空格，三段建议在 190mm 框内连续排布并在接近右边界处换行（`时` 在 736.5px，`就` 回退到 37.78px）。
2. `marketplace/plugins/export-ofd/src/dom-probe.ts:279-281`：行首 `startRect.top=508.98`，容差 `tol=Math.max(2, 17×0.45)=7.65`；下一视觉行 top=510.98，差 2px **远小于容差**，因此 `:296-301` 的逐字符扫描不会在此断行。
3. `dom-probe.ts:306-324`：收集 `charLeftsPx` 时把跨行的 `37.78` 当作第 24 个字符的左坐标；`:323` 判断数量齐全，于是 27 个字符被写进**一个** `textLine` 命令。
4. `dom-probe.ts:218-226 toCharAdvancesMm`：`step = pxToMm(37.78−736.5) = −184.85mm`，`:223` 的三元 `step > 0 ? step : 0` 把负数钳成 **0**（不是 NaN、不是 measureText=0）。
5. `exporter.ts:905-919`：`cmd.charAdvancesMm` 非空（含 0），优先于 `estimateCharAdvancesMm`，原样写入 `DeltaX`；`ofd-xml.ts:336-337` 序列化为 `DeltaX="… 2.919 0 2.919 2.923"`。
6. `testing/harnesses/ofd-lab/src/ofd-reader.mjs:253-254`：A2 规定 `deltaX.some(d => !Number.isFinite(d) || d <= 0)` 即 error；`testing/harnesses/export-lab/src/assert.mjs:78-79` 把 error 汇报为 A6 → 用例 FAIL。

**为什么三档表现相同（含对任务给定数字的差异说明）：**

- 修复 `5734158` 后，`dom-probe.ts:533-556` 在探测前把 `.print-page-rotor` 的 `transform` 置为 `none`，所有量测回到设计稿坐标系；转子只作为 `page.rotor` 记录，`exporter.ts:992-999` 在**对象几何层**施加 Boundary/CTM 旋转。DeltaX 在此之前的探测阶段已确定，完全不经过转子 CTM。因此三例的 DeltaX 数组逐值相同，Boundary 只按 `buildRotorObjectTransform` 做 90/270 的宽高互换，A2 命中完全一致。
- 本次实测 **P90 也 FAIL（1 条）**、P270 也只有 1 条，并非任务描述的「P90 ok、P270 29 条」。该描述对应 `full.md` 的旧快照：修复前在旋转后的坐标系量测，行盒随转子角碎裂，90° 档大量变成单字 TextObject（`codePoints.length===1` 时 A2 直接跳过，所以审计显示 ok 但文字条数膨胀到 469/573），270° 档仍有跨行多字对象并形成 29 条 A2。`report-2026-12-13.md` 与本次复跑均为修复后稳态：MIX 全档 ok、HEALTH 三档各 1 条。
- 180/270 与 90 在**当前生成逻辑上没有差异**：都是「设计稿坐标探测 → 统一整页转子 CTM」，只有映射方向不同（`90:(Hd-y,x)`、`180:(Wd-x,Hd-y)`、`270:(y,Wd-x)`）。历史差异来自修复前「逐元素旋转 + 旋转坐标系量测」，与 DeltaX 公式本身无关。

## 4. 解决方案候选（不实施）

| 方案 | 改动点 | 影响面 | 回归成本 | 推荐 |
| --- | --- | --- | --- | --- |
| **A. 探测端按「left 回退」断行，拆成两个 TextObject**（根治） | `dom-probe.ts:276-328` 的行分段：在 `top` 容差之外，增加 `charRectAt(i+1).left < charRectAt(i).left − tolLeft` 即结束当前行；让 `就诊。` 作为独立 `textLine`，各自拥有正数 DeltaX；必要时把 `tol` 上限收敛到字号相关值（避免 2px 行距误合并） | 仅 OFD 插件探测；所有窄框/重叠行文本的行盒更贴近浏览器实际排版；文本对象数量在含回行的用例上 +1 | 中：需跑 `npm test -w @worm-print-platform/plugin-export-ofd`、`npm run export:lab` 全矩阵、`npm run ofd:lab` 体检语料几何/像素 diff；确认 `ofd-reader` 文本条数与打印轨不退化（A4 只罚「≈字符数」，拆 2 行不会触发） | **1（首选）** |
| **B. `toCharAdvancesMm` 非正步兜底为正值** | `dom-probe.ts:223`：把 `step > 0 ? step : 0` 改为回退到当前字号 mm 或相邻正步中位数 | 极小，一行代码；A2 立刻转绿 | 低：现有 export-lab 断言可直接验绿 | **2（仅作 A 的兜底）**。单独使用会把跨行文字仍画在同一行右侧并可能越界，属于掩盖缺陷；`testing/plans/pdf-ofd-export.md` 明确不放宽判据 |
| **C. 从 HTML 源头消除异常换行** | `packages/core/src/render/html-generator.ts:436` 对 `lineHeight` 小于字号的情况给出下限（≥字号），或对 `longText` 的 `\n` 输出 `white-space:pre-line` | 跨 core / 三端同构 / PDF / 打印链路；会改变现有模板的视觉排版 | 高：需三端同构 + 全量分页/打印回归，且模板 `lineHeight:1.5pt` 可能是设计意图，须产品确认 | **3（另立议题）** |
| **D. 放宽 A2 审计白名单** | `ofd-reader.mjs:253` 放过「已钳制为 0 的回退步」 | 判据层，掩盖真实叠绘 | 低 | **不采用**，违反判据唯一真源约定 |

现有 `export-lab` 断言已能覆盖 A/B 的门禁结果（A6 来自 `readAndAuditOfd` 的 A2 error）；A 方案还需要第 5 节补充的判据来防止「拆行后文字越界」被 A2 转绿掩盖。

## 5. 需要补充的判据/测试

1. **单测（OFD 插件）**：在 `src/__tests__/dom-probe.spec.ts` 用可控 `createRange`（仿现有「10px 步进」桩）构造「前 23 字左坐标递增、第 24 字左坐标回退、`top` 仅差 2px」的文本节点，断言拆成 2 个 `textLine` 且所有 `charAdvancesMm > 0`；同时断言不拆行时也不会产生 0。
2. **A2 强化的反向用例**：在 `ofd-lab` 加一条 fixture，故意让相邻字 `left` 回退且 `top` 差小于容差，确认输出不再含 0 DeltaX（防止改判据绕过）。
3. **几何/越界判据**：A6/A2 只查 DeltaX 数值与页框，查不到「被拆掉的行被画到页外」。建议对 `EXP-HEALTH-*-ofd` 增加「文本对象有效盒必须落在 `PhysicalBox` 内」的页级断言（或复用 ofd-lab 的几何 diff 并设阈值），否则方案 B 可能假绿。
4. **行盒一致性判据**：把「OFD 文本对象数量不应暴增到≈字符数」的 A4 精神扩展到 OFD 侧（当前 A4 只查对象总数非 0），避免回到修复前「拆成单字但审计 ok」的假绿状态（`full.md` 中 469/573 条对象即为教训）。
5. **快照对比**：`EXP-HEALTH-R0/P90/P270-ofd` 三例的 `DeltaX` 数组应逐值相同（旋转只改 Boundary/CTM），可作为回归不变量写入报告或断言，防止旋转再次污染探测坐标系。

## 6. 仍不确定的点

1. **任务给定的「P90 ok / P270 29 条」与本次实测不一致**：以 `ofd-a2-round3` 复跑为准（3 例各 1 条 A2）。若协调者看到的是另一工作树/未提交改动产生的状态，需要同步确认；本轮未改任何代码。
2. **`line-height:1.5pt` 是否被判定为模板缺陷**：从渲染看 2px 行距导致文字行重叠，可能是模板配置错误而非产品逻辑问题；方案 C 需要产品/设计确认后才能动，本轮未验证其业务正确性。
3. **跨行文本在真实 OFD 阅读器中的观感**：本次只核对了 XML/Range 几何，未用 ofdrw 等第三方阅读器目视确认 DeltaX=0 时「时」「就」是否真的叠绘（A2 按规范判红，但视觉严重度未量化）。
4. **历史 29 条 A2 的逐对象细节已不可复现**：`full.md` 对应的修复前产物已被后续 `--keep-artifacts` 覆盖，文中对「修复前 90 档变单字对象、270 档仍有跨行多字对象」的解释基于对象数量与错误数的历史记录推断，没有逐对象 XML 证据。
