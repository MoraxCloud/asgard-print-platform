# testing/ —— 独立验收测试能力

本目录是「保障项目整体稳定」的独立测试模块，与代码级单元/集成测试（各 workspace `npm test`）分离：这里的能力跨包、跨端，以真实浏览器产物为对象做黑盒验收，后续独立演进。

**给 Agent 的一句话**：用户说「给 X 增加测试 / 把 X 纳入验收」时，按本文《新增测试能力 SOP》执行，产出 `plans/<主题>.md` + `harnesses/<名称>/` + 登记，缺一不可。

## 三层结构（增补能力必须落位）

| 层 | 位置 | 职责 |
| --- | --- | --- |
| 规范层（判据真源） | `plans/<主题>.md` | 测什么、怎么判、何时必须跑（分级、矩阵、判据、准入准出） |
| 可执行层（harness） | `harnesses/<名称>/` | 一条命令跑通规范：fixtures 版本化、reports 落盘、out 产物不入库 |
| 记录层（证据） | `docs/superpowers/<日期>-<主题>/` | 每轮执行的命令、退出码、结论表（历史快照，早于 7 天的归档到 `docs/superpowers/history/<日期>-<主题>/`） |

## 当前能力

| 能力 | 入口 | 规范 |
| --- | --- | --- |
| PDF / OFD 导出双路径验收 | `npm run export:lab`（`harnesses/export-lab/`） | `plans/pdf-ofd-export.md`（发布前全量门禁，见 `worm-print-acceptance` 技能） |
| OFD 语料回归 / 结构审计 | `npm run ofd:lab`（`harnesses/ofd-lab/`） | `plans/pdf-ofd-export.md` §2 L4 档 |
| 表格嵌套兼容验收 | 发布前全量门禁 `npm run test:table-compat -- --suite=all`（A1–A7 + D1–D4）；开发期快速自测 `npm run test:table-compat`（A1–A7）（`harnesses/table-compat/`） | `plans/table-compat.md`（发布前全量门禁，见 `worm-print-acceptance` 技能） |

## 新增测试能力 SOP

### 第 0 步：先判断该不该进 testing/

- 单包内逻辑正确性 → 写进该包 `src/__tests__/`，随 `npm test` 跑，**不进 testing/**。
- 跨包/跨端、以最终产物（PDF/OFD/图片/契约 JSON/网络协议响应）为对象、需要真实浏览器或真实环境的 → 进 testing/。
- 两类都要：单元用例留包里，产物验收进 harness。

### 第 1 步：定主题名与触发面

- 主题名用短横线小写（如 `pdf-ofd-export`），同时用作 plan 文件名、harness 目录名、脚本名主干。
- 写清触发面：改动命中哪些路径/行为时该验收**强制生效**（精确到目录，如 `marketplace/plugins/export-pdf/`）。

### 第 2 步：先写规范，再写代码 `plans/<主题>.md`

必须包含以下小节（对齐 `plans/pdf-ofd-export.md` 先例）：

1. **范围与触发面**：强制生效的路径清单、明确不测什么。
2. **测试分级**：L0 单元 / L1 轻量 DOM / L2 真实浏览器产物 / L3 基线对照 / L4 语料回归 / L5 真机三端；每级写明载体、环境、频率（每次提交/门禁/发版）。分层原则：低级别全绿不能证明高级别结论（如 happy-dom 无真实排版）。
3. **固定样例（等价类）**：每个样例写模板真源路径与入选理由，缺一不可；区分门禁档与发版档。
4. **用例矩阵与判据**：用例 ID 规则（如 `EXP-{样例}-{档}-{格式}`）；判据逐条编号（A1、A2…），每条**可断言、有阈值、注明依据**，禁止「看起来正常」。
5. **执行规程**：harness 如何产出被检对象、双路径/对照如何做。
6. **准入 / 准出**：跑什么命令、绿到什么程度算过（提交档与发版档分别写）。
7. **证据规范**：报告落哪、拷哪。
8. **追溯表**：AGENTS.md 条目、技能路由、harness、历史缺陷与任务编号。

### 第 3 步：建 harness `harnesses/<名称>/`

```
harnesses/<名称>/
├── src/cli.mjs        # 唯一入口，头部注释写：用途、判据规范路径、用法、退出码
├── src/…              # 按职责分文件（corpus/matrix/harness/analyze/assert/report 先例）
├── fixtures/          # 版本化输入数据（入库）
├── reports/           # 结论表（入库留证）
├── out/               # 产物字节（不入库，跑完默认清理，--keep-artifacts 保留）
└── README.md          # 运行方法、原理、当前基线、已知边界
```

约定（沿用 export-lab 先例）：

- **退出码**：`0`=全过，`1`=断言失败，`2`=环境/执行错误（含非法参数）。门禁一律以退出码判定。
- **自包含**：不依赖外部 dev server；需要浏览器用 Playwright headless Chromium（根 `node_modules`，launchBrowser 三级 fallback）；字体等资源走仓内映射，禁止外链，保证离线可复现。
- **数据真源**：模板放 `demos/templates/`，printData/输入 fixture 版本化在 `harnesses/<名称>/fixtures/`，注明来源。
- **跨 harness 复用工具真源**（语料加载、产物 reader 等）允许同层相对 import，**不得复制判据**；判据只存在于 `plans/` 与 assert 实现两处，且注释标明对应关系。
- 产物断言读**指标**（页尺寸、对象数、文本条数、结构审计），不比对字节 golden，避免环境抖动误报。

### 第 4 步：接入根 `package.json` 与 `.gitignore`

- 脚本名用 `<主题>:lab` 或 `test:<面>`，值为 `node testing/harnesses/<名称>/src/cli.mjs`。
- `.gitignore` 增 `testing/harnesses/<名称>/out/`。

### 第 5 步：登记（少一处即未完成）

1. `.agents/skills/worm-print-acceptance/SKILL.md`：在 §1 改动面矩阵新增「改动面 → 必跑 → 判据」行（写清触发面、命令、判据真源路径、不得以更弱的测试结案）；若该能力纳入发布前全量兜底，再在 §0.1 补对应命令。
2. `.agents/skills/worm-print-acceptance/references/<面>.md`：路由文件（只写触发面、必跑命令、已知缺口；细节指向 `plans/`，不重复判据）。
3. `tasks.md`：登记遗留失败/缺口（若有），依据指向 harness 报告路径。

若该能力还需对外发布到技能真源（`skills/<name>/`），同步更新对应 reference；`worm-print-acceptance` 目前仅存在于 `.agents/skills/`，可直接编辑。

### 第 6 步：有效性自检（防假绿，做完才算交付）

- **突变测试**：人为注入一个已知缺陷场景，确认对应用例判红；再恢复，确认健康场景 0 误报。判据红不出来 = 判据无效。
- 跨引擎/跨路径对照先实测噪声再定阈值，宁可用绝对特征（如「条数≈字符数即退化」）不用高噪声比值。
- 失败路径（不可达、解析失败、超时）必须有断言降级行为的用例。

### 第 7 步：跑通并留证

1. `npm run <脚本>` 全矩阵跑通，报告自动落 `harnesses/<名称>/reports/`。
2. 结论表（命令、退出码、逐用例结果、未覆盖项+原因）拷入 `docs/superpowers/<日期>-<主题>/`。
3. 如实报告失败：真实缺陷登记 tasks.md，**不得放宽判据让它变绿**。

## 通用约定

- 开发期按需自测与发布前全量门禁在每个 plan 的 §4/§6 里显式区分。
- 「未覆盖」必须写明原因（链路离线、需真机、需人工目视），不得默认通过。
- 历史 verification 报告是一次性快照，路径迁移时只修失效链接，不改写其结论。
- 修复类任务关闭前必须重跑对应 harness 全矩阵，以退出码为准。
