# 记忆索引

> **结构约束（后续会话须遵守）**
> 1. 本文件 ≤120 行：只保留最近 7 天（当前 ≥2026-12-08）的会话级摘要行，逐字照写。
> 2. 更早条目整段逐字下沉到 `.memory/projects/worm-print-platform/sessions/<日期>-<主题>.md`，本文件只留「一行指针 + 一句钩子」；下沉不改写原文，也不得摘要压缩。
> 3. 本文件超 120 行或超 Read 上限时，把最旧的一天继续下沉，不要删内容、不要精简正文。
> 4. `decisions.md` / `pitfalls.md` 变大后整本不可 Read，一律经同目录 `*-INDEX.md` 的行偏移定位后用 `Read(offset,limit)` 或 `sed -n 'A,Bp'` 取段；正文只追加、不删除。
> 5. 检索优先：先跑 `node scripts/memory.mjs search "<关键词>"` 拿片段与真实行号，再按坐标取段，不要凭记忆中的旧行号整本读大文件。

## 最近 7 天

### 2026-12-17 09:18 (opencode)
- 完成「布局容器（div）与区块（cell）统一布局」设计文档：`docs/superpowers/specs/2026-12-17-div-cell-unified-layout-design.md`。owner 确认 21 项决策：cell/div 完全内置；div 为布局容器（流式/列位双模式、数据循环、固定占位、动态分页），cell 为最小布局块（组合、接收对象、absolute/flow 双模式）；div 最多 2 层、cell 禁容器嵌套；旧 layoutContainer/loopContainer 直接移除；flowList 只做能力对等不弃用；采样登记动物类别用 div→cell，样品明细继续表格网格行。元素类型由 htmlDiv 更名为 div，中文名「布局容器」。
- 本次只交付设计，不含实施计划。

### 2026-12-15 21:50 (opencode)
- `npm run export:lab` 全矩阵 22/22 全绿（mix/health/cont/tile × 全旋转档 × PDF/OFD 双路径，真实 Chromium 双路径对照），确认图表矢量导出与系统字体回退改动未破坏出纸链路；上一轮改动已随 `29cda00 feat(export): 支持图表矢量导出与系统字体回退` 合入 master。
- 证据：`testing/harnesses/export-lab/reports/gate-check.md`（命令 `npm run export:lab -- --report gate-check --keep-artifacts`）、提交 `29cda00`。

### 2026-12-15 20:48 (opencode)
- 验证 PDF 导出并补齐 demo 字体：浏览器 25/25 模板 PDF 通过（修复前 23/25 因缺字体失败）；新增 Noto Sans SC 正文宿主字体与 `demo-fonts.js` 按需映射（避免 OFD 全量嵌入 76MB），单元测试 4/4、demo 构建通过；OFD 全矩阵因浏览器工具撤回未复验。

### 2026-12-15 08:45 (opencode)
- 初始化代码索引：`code-index/` 分为 core / designer / plugins / delivery 四个域文件，覆盖单位、表达式、渲染分页、打印链路、设计器外壳与属性台、市场插件、render 服务、桌面客户端、验收 harness 与 demos；全部路径经 `memory.mjs check` 校验存在。

### 2026-12-15 08:33 (opencode)
- 建立项目记忆体系（蓝本 worm-base-ai，本仓裁决见 2026-12-05 设计）：`.memory/` 骨架 + `scripts/memory.mjs`（node:sqlite FTS5）+ `docs/memory.md` 协议；rules/decisions/pitfalls 用 AGENTS.md 与提交历史种子化。证据 `docs/superpowers/2026-12-05-memory-system/2026-12-05-memory-system-design.md`。

### 2026-12-15 09:45 (opencode)
- 修复嵌套布局三处根因（布局容器读 options 尺寸、嵌套单元格顶部对齐+td style 分号、采样登记表行高），服务端 PDF 需求字段与 40 条明细齐全；`validate_template.py` 新增嵌套裁切检测。

### 2026-12-15 10:05 (opencode)
- 采样登记表按需求 PDF 对齐：需求清单 fixture、PDF 全量断言（部首归一化）、选项行分组 3/5/5/4 · 3/3/3 · 2/2/2；含 core 嵌套布局与单元格对齐修复。

## 更早会话

（暂无；首次下沉后在此留一行指针）
