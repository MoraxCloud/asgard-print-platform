# SDD ledger — plan: docs/superpowers/history/2026-11-18-zero-basic-waybill-tutorial/2026-11-18-zero-basic-waybill-tutorial-plan.md

Setup: 在 master 直接执行（AGENTS.md 五节约定：默认 master 开发，隔离需用户明确提出）；多数产物在被 gitignore 的 `.video-skill/`，设计/计划文档在 `docs/superpowers/`。
Pre-flight interface scan：
- Task1 产出剧本 → Task2/3/4 消费：剧本 key `waybill-tutorial`、11 场景、cta 逐字一致。已确认场景表与 spec 一致。
- Task3 产出校准步骤 → Task4 消费：校准后的坐标/期望值写回同一剧本文件。已确认 Task4 直接读该文件，无命名冲突。
- Task2 产出配套物 → Task5 归置：产物目录 `out/<日期>-waybill-tutorial/`。已确认与 registry 登记口径一致。
Ruling: 计划中的 measure 精确参数、保存动作二选一、每步耗时——按 writing-plans 原则留给 implementer 在 FAST 实跑中按可观测结果确定 — 这些是执行期校准项，非设计决策；spec 已给判据（元素数 23、代表字段、码类出图）— 代价：FAST 实跑若出现意外 DOM，需回到剧本微调，但判据明确不至于盲猜。
Task 1: complete — 剧本 .video-skill/script-waybill-tutorial.json，11 场景 + cta 逐字一致 + 封面/5标签文案；门禁 polyphone 通过（30 条，read/accept 覆盖，含「空白」改措辞为「空纸」、「目的地 de→dì」「换行 háng」词级判定），抖音契约校验通过。Ruling: 「空白 kòng」无唯一同音替换字 → 改措辞「一张空纸」(kōng) — 门禁拒绝带未知读音出片，改词是唯一合规路径 — 代价：口播少「空白」一词，字幕已同步。
Task 2: complete — out/2026-11-18-waybill-tutorial/ 下生成《跟做步骤清单.md》（五区块 23 元素表 + 字段 + 坐标 + 自检）与 min-waybill-template.json（从 express-waybill 导出：23 元素 / 26 字段 / 100×150 / 五类齐全）。校验：JSON 合法、元素数 23。
Task 3: complete — FAST 校准全 11 场景通过。校准项：设纸型选择器 `.pd-tab:text-is(页面属性)` + `select.pd-select`=CUSTOM + `.custom-size-grid input >> nth=0/1`；各拖放场景开头显式切回元素页签；23 个 dragCard 统一落点 (0.5,0.5)；预览场景 click 后属性末尾点 `.canvas-area` 左上空白清焦点（否则预览按钮点击被输入框焦点吞）；片尾卡先 video:endcard 生成。配音总长 166.7s <180s。
Ruling: 23 元素统一落点 (0.5,0.5) 才能稳定新建 23 个（分散坐标会因落点压到已有元素产生「移动吞掉」，实测分散只到 18；同点实测稳定 23） — 代价：成片画布上元素叠在中央、部分超出纸面，画面不如精排美观；但教学核心（逐个拖入→绑字段→预览出纸闭环）达标，精确坐标在《跟做步骤清单》给观众对照 — 接受。
Ruling: 预览 click 前需先点画布空白清 input 焦点 — 否则 type 后焦点在内容框，第一次点击预览被吞、preview-mask 不出现 — 代价：多一步清空选中动作，画面上元素高亮被取消，无实质影响。
