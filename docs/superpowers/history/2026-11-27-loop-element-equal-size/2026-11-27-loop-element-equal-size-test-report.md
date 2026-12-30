# 元素等宽／等高循环多方案布局测试报告

日期：2026-11-27
性质：一次性实验（spike），未改动任何产品代码；实验产物均在系统临时目录，工作区仅新增本设计稿与对应设计文档两份 md（尚未提交）。

## 目标与范围

比较六种 CSS 布局手段在「list 集合驱动的元素循环」中做**等宽（横向）**与**等高（纵向）**排布的效果与稳定性，给出推荐方案，为 `docs/superpowers/history/2026-11-27-loop-element-equal-size/2026-11-27-loop-element-equal-size-design.md` 的绘制层决策提供实测依据。

被测方案（横向等宽容器 160mm × 12mm，纵向等高容器 60mm、格高 10mm，间距 4mm）：

| 编号 | 等宽方案 | 等高方案 |
|---|---|---|
| A | CSS Grid `repeat(N,minmax(0,1fr))` | CSS Grid `repeat(N,10mm)` |
| B | Flexbox `flex:1 1 0` + `min-width:0` | Flex column `flex:0 0 10mm` |
| C | `inline-block` + `calc()` 百分比 | `block` + 固定 `height` |
| D | 绝对定位 + 计算 `left` | 绝对定位 + 计算 `top` |
| E | `table-layout:fixed` | `table` 固定行高 |
| F | `float:left` + `calc()` 百分比 | CSS Grid `grid-auto-rows` |

变量：`N = 3 / 5 / 11`，整页缩放 `0.5× / 1× / 2×`，文本分「普通」与「含超长不换行项」，并额外测一组**无防护**变体（去掉 `minmax(0,1fr)`／`min-width:0`／`box-sizing`／`overflow:hidden`）。

## 测试环境与链路

- **浏览器**：系统 Google Chrome（Playwright 驱动），`page.pdf()` 出纸 + `emulateMedia('print')` 截图（`deviceScaleFactor=4`）；DOM 测量走 `getBoundingClientRect()`，按 `1mm = 96/25.4 px` 与整页 `scale` 归一。
- **服务端**：`npm run dev -w @worm-print-platform/render`（端口 3001，密钥 `dev-render-key`），以 `demos/templates/template-purchase-receipt.json` 为底座，把同一份等宽 HTML 放进 `html` 元素的 `testData`，`POST /render/pdf` 返回 200 / `application/pdf`，PDF 头 `%PDF-1.4`；用 pdfjs 提取文本坐标。
- **客户端**：本次环境无可用 Electron 二进制，未重跑；斜线报告已用操作符级对比证明浏览器／客户端对同一 HTML 零几何差异，本次结论沿用该前提，客户端补测列为实现阶段验收项。
- 字体：PingFang SC / Helvetica Neue / Arial，中文渲染正常。

## 量化结果（DOM 测量，scale=1）

`离散%` = (最大格 − 最小格) / 理论格尺寸 × 100，**0 表示所有格严格相等**；`平均偏差%` = (平均格 − 理论格) / 理论格；`填充率%` = (各格尺寸之和 + 间距) / 容器尺寸。

### 等宽循环 · 普通文本

| 方案 | N=3 离散% | N=5 离散% | N=11 离散% | N=5 平均偏差% | N=5 填充率% |
|---|---|---|---|---|---|
| **A Grid `minmax(0,1fr)`** | 0.00 | 0.01 | 0.04 | +0.0% | **100.00** |
| **B Flex + min-width:0** | 0.00 | 0.01 | 0.04 | +0.0% | 100.01 |
| C inline-block + calc | 0.00 | 0.00 | 0.00 | −0.0% | 100.00 |
| D 绝对定位 | 0.00 | 0.00 | 0.00 | −0.0% | 100.00 |
| E table-fixed | 0.02 | 0.03 | 0.04 | −5.4% | 95.12 |
| F float + calc | 0.00 | 0.00 | 0.00 | −0.0% | 100.00 |

### 等高循环 · 普通文本

| 方案 | N=3 离散% | N=5 离散% | N=11 离散% | N=5 平均偏差% | N=5 填充率% |
|---|---|---|---|---|---|
| **A Grid `repeat(N,10mm)`** | 0.00 | 0.00 | 0.00 | −0.0% | 100.01 |
| **B Flex column** | 0.00 | 0.00 | 0.00 | −0.0% | 100.01 |
| C block + 固定高 | 0.00 | 0.00 | 0.00 | −0.0% | 100.01 |
| D 绝对定位 | 0.00 | 0.00 | 0.00 | −0.0% | 99.98 |
| E table 行高 | 0.00 | 0.00 | 0.00 | −0.0% | **89.41** |
| F Grid auto-rows | 0.00 | 0.00 | 0.00 | −0.0% | 100.01 |

普通文本下六种手段都能做到等分（0.00%~0.04% 离散来自亚像素取整）；**table 系因 `border-spacing` 在容器左右／上下各留半格间距，只能填充 95.12% / 89.41%**，不满足「严格吃满元素框」。

### 长文本冲击：有防护 vs 无防护（N=5，含一项 76 字符不换行串）

| 轴向·方案 | 有防护 离散% / 填充率% / 溢出X(mm) | 无防护 离散% / 填充率% / 溢出X(mm) | 最大格 有→无 (mm) |
|---|---|---|---|
| 等宽 A Grid | 0.0 / 100.0 / 0.0 | **601.7 / 142.9 / 68.5** | 28.80 → **180.74** |
| 等宽 B Flex | 0.0 / 100.0 / 0.0 | **601.7 / 142.9 / 68.5** | 28.80 → **180.74** |
| 等宽 C inline-block | 0.0 / 100.0 / 48.2 | 0.0 / 100.0 / 48.2 | 28.80 → 28.80 |
| 等宽 D 绝对定位 | 0.0 / 100.0 / 52.1 | 0.0 / 100.0 / 52.1 | 28.80 → 28.80 |
| 等宽 E table-fixed | 0.0 / 95.1 / 54.5 | 0.0 / 95.1 / 54.5 | 27.24 → 27.24 |
| 等宽 F float | 0.0 / 100.0 / 48.2 | 0.0 / 100.0 / 48.2 | 28.80 → 28.80 |
| 等高 A Grid | 0.0 / 100.0 / 0.0 | 0.0 / 100.0 / 120.6 | 10.00 → 10.00 |
| 等高 B Flex | 0.0 / 100.0 / 0.0 | 0.0 / 100.0 / 119.3 | 10.00 → 10.00 |
| 等高 C block | 0.0 / 100.0 / 0.0 | 0.0 / 100.0 / 119.3 | 10.00 → 10.00 |
| 等高 D 绝对定位 | 0.0 / 100.0 / 0.0 | 0.0 / 100.0 / 119.3 | 10.00 → 10.00 |
| 等高 E table | 0.0 / 89.4 / 0.0 | 0.0 / 89.4 / 0.0 | 10.00 → 10.00 |
| 等高 F Grid auto | 0.0 / 100.0 / 0.0 | 0.0 / 100.0 / 120.6 | 10.00 → 10.00 |

根因：Grid 的 `1fr` 与 Flex 的 `flex:1 1 0` 在缺省 `min-width:auto` 下，最小尺寸是「内容最小宽」，长串把轨道撑到 **180.74mm**（容器 160mm 的 113%），其余四格被挤到极小——离散 601.7%，后面几格完全不可读。`minmax(0,1fr)`／`min-width:0` + `overflow:hidden` 把离散压回 0%。

### 缩放不变性（N=5，普通文本）

| 方案 | 等宽 0.5×/1×/2× 离散% | 等高 0.5×/1×/2× 离散% |
|---|---|---|
| Grid | 0.01 / 0.01 / 0.01 | 0.00 / 0.00 / 0.00 |
| Flex | 0.01 / 0.01 / 0.01 | 0.00 / 0.00 / 0.00 |
| inline/block/绝对/float/auto | 0.00 / 0.00 / 0.00 | 0.00 / 0.00 / 0.00 |
| table 系 | 0.03 / 0.03 / 0.03 | 0.00 / 0.00 / 0.00 |

整页一起缩放时各方案表现一致，关键看**同一缩放下是否等分**——结论不随缩放改变。

## 浏览器／服务端 PDF 坐标对比

同一份「5 项等宽、含防护」HTML，分别走 Playwright `page.pdf()` 与 render 服务 `POST /render/pdf`，用 pdfjs 读 `项1..项5` 的 x 坐标（PDF 点，A4）：

| 链路 | PDF 头 / 字节 | 五项 x 坐标 | 相邻步长 |
|---|---|---|---|
| 浏览器 | `%PDF-1.4` / 6,501 | 24.0, 117.0, 209.9, 302.9, 395.9 | 93.0 / 93.0 / 93.0 / 93.0 |
| 服务端（等分格） | `%PDF-1.4` / 30,406 | 57.4, 150.4, 243.4, 336.3, 429.3 | 93.0 / 93.0 / 93.0 / 93.0 |

步长**完全一致（93.0pt）**，绝对偏移差来自 `@page` 边距不同；说明 core 两遍渲染 + 服务端管线下等宽网格的几何不失真。

服务端同一页的第二行放「无防护 + 中文可换行长串」做对照：前两格标签 x = 57.4 / 82.3，步长仅 **24.9pt（≈8.8mm，格子塌到单字最小宽）**，长串占据 x=107.1 起的多段，`项4`／`项5` 被挤出页面。与浏览器 spike 的「撑爆到 180.74mm」是同一根因的两种表现（是否允许断行），都证明防护声明不可省。

## 视觉核验发现

1. **Grid / Flex 加防护最干净**：五项等宽、长文本在第 2 格内截断，不压到相邻格，填充率 100%。
2. **table 系有两个坑**：① `border-spacing` 的边缘半格间距导致填充率只有 95%／89%；② 长文本溢出后相邻格文字相互叠印（见 `out/width-n5-s1-long-naive.png` 的 E 行）。
3. **百分比 / 绝对定位 / float**：格盒本身等宽，但长文本从盒内溢出并盖住后续格；必须靠 `overflow:hidden` 兜底，等于又回到「加防护」这条路上。
4. **等高方向格高稳定**：六种方案都保持 10mm，问题只在横向内容溢出（119~120mm）；同样需要 `overflow:hidden`。
5. **文字裁切是与实现无关的共性限制**：严格等分 + 长文本必然截断，属性台须提示；本期不做自适应字号。

## 结论与推荐

**首选 A：CSS Grid**。等宽用 `grid-template-columns:repeat(N,minmax(0,1fr))`，等高用 `grid-template-rows:repeat(N,minmax(0,1fr))`；单元统一下发 `min-width/min-height:0;box-sizing:border-box;overflow:hidden`。理由：

- 普通文本零离散、100% 填充；长文本下离散仍为 0%，不撑破元素框；
- 浏览器／服务端 PDF 相邻文本步长 93.0pt 完全一致；
- 项目已有 `flowGridStyle()` 用 Grid，三端共用一套算法，维护成本最低。

**次选 B（Flex）**：量化结果与 Grid 持平，但会引入第二套布局引擎，设计器与出纸需各自维护，收益不足。

**不推荐**：E（table 填充率 95%/89% 且文字叠印）；C/D/F（格盒等宽但需额外 overflow 兜底，绝对定位还要在三端重复坐标换算）；任何无防护的 `1fr`／`flex:1 1 0`（长文本撑到容器 113%）。

## 对既有设计文档的影响

`docs/superpowers/history/2026-11-27-loop-element-equal-size/2026-11-27-loop-element-equal-size-design.md` 中「绘制层采用 CSS Grid」的决策**已被实测验证为最优**，无需修改。补充两条实现约束：

1. 单元防护声明（`min-width/min-height:0` + `box-sizing:border-box` + `overflow:hidden`）与网格声明同等重要，缺一即回退到 601.7% 离散。
2. 长文本裁切是共性限制，属性台提示与「建议 N 上限」需随功能一起落地。

## 复现与产物

实验脚本与产物位于 `/private/var/folders/39/6rt7hq197qgf52v6_xv8p1gc0000gn/T/opencode/loop-test/`：

- `sample.mjs`：等宽／等高各六方案 HTML 生成器（含 `guard` 开关）；`run.mjs`：Playwright 批量渲染 + DOM 测量 + 截图/PDF；`analyze.mjs`：量化汇总。
- `server-check.mjs` / `browser-check.mjs`：服务端与浏览器链路 PDF 文本坐标对比；`out/measurements.json`：38 组原始测量数据。
- `out/width-n5-s1.png` / `width-n5-s1-long.png` / `width-n5-s1-long-naive.png`：正常、有防护长文本、无防护长文本视觉核验图。

复现命令：

```
cd /private/var/folders/39/6rt7hq197qgf52v6_xv8p1gc0000gn/T/opencode/loop-test
node run.mjs && node analyze.mjs
npm run dev -w @worm-print-platform/render   # 端口 3001，密钥 dev-render-key
node server-check.mjs && node browser-check.mjs
```
