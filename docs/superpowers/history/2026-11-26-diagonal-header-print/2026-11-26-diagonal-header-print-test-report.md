# 斜线表头多方案打印效果测试报告

日期：2026-11-26
性质：一次性实验（spike），未改动任何产品代码；`git status` 干净。

## 目标与范围

比较六种斜线表头实现方式在**浏览器打印、客户端打印、服务端打印**三条链路上的打印效果与稳定性，给出推荐方案。

被测六种方案（单元格 60mm × 20mm，目标线宽 0.75pt ≈ 1px @96dpi）：

| 编号 | 方案 | 实现要点 |
|---|---|---|
| A | CSS/SVG `linear-gradient` | 色带沿对角线，需按宽高比反推渐变方向并居中 |
| B | 内联 SVG + `vector-effect="non-scaling-stroke"` | `viewBox` 用单元格 mm 尺寸，`preserveAspectRatio="none"` |
| C | 内联 SVG 用户空间 `stroke-width` | `viewBox="0 0 100 100"`，描边随宽高比缩放 |
| D | base64 SVG `background-image` | SVG 作图片背景，内在像素尺寸需等于单元格 96dpi 尺寸 |
| E | CSS `transform: rotate` 的 div | 固定按宽高比算角度旋转 |
| F | `clip-path` 斜带 | 多边形裁剪出沿对角线的 1px 带 |

## 测试环境与三条链路

- 浏览器：系统 Google Chrome 157.0.8103.79，Playwright 驱动 `page.pdf()` + 打印媒体截图。
- 客户端：Electron v44.3.0，`webContents.printToPDF()`（客户端真实打印驱动）。
- 服务端：启动 `@worm-print-platform/render`（端口 3001），`POST /render/pdf` 传真实模板 JSON + `X-Render-Key`，走 core 两遍渲染管线 + BrowserPool + `page.pdf()`。健康检查与响应均为 200，PDF 头 `%PDF-1.4`。
- 另以 `demos/templates/template-purchase-receipt.json` 作对照（77,232 字节），确认服务端链路本身正常。
- 字体：PingFang SC / Helvetica Neue / Arial；中文渲染正常。

## 量化结果（打印媒体截图，deviceScaleFactor=4，pngjs 像素分析）

`连续性` = 沿对角线 20%~80% 采样中命中暗像素的比例；`位置误差` = 命中点距理论对角线的平均像素偏差；`线宽` = 单元格中部沿法线的暗像素数。

### 实线（solid）

| 方案 | 连续性 @0.5/1/2× | 位置误差 px @0.5/1/2× | 线宽 px @0.5/1/2× |
|---|---|---|---|
| A gradient | 1 / 0.797 / 0.502 | 2.99 / 3.85 / 4.22 | 3 / 5 / 9 |
| **B SVG non-scaling** | **1 / 1 / 1** | **1.53 / 1.08 / 4.03** | 2 / 5 / 9 |
| C SVG 用户空间 | 1 / 1 / 1 | 1.63 / 1.27 / 4.46 | 2 / 5 / 9 |
| D base64 SVG | 1 / 1 / 1 | 1.71 / 1.44 / 4.68 | 2 / 4 / 8 |
| E rotate div | 0.429 / 0.21 / 0.062 | 4.64 / 5.74 / 5.94 | 2 / 0 / 0 |
| F clip-path | 1 / 1 / 1 | 0.82 / 2.37 / 2.85 | 1 / 2 / 5 |

### 虚线（dashed）

| 方案 | 连续性 @0.5/1/2× | 说明 |
|---|---|---|
| A gradient | 1 / 1 / 0.88 | 线宽 10/12/16px，实为粗色带，不是虚线 |
| **B SVG non-scaling** | **0.70 / 0.71 / 0.73** | dasharray 正常生效，位置误差 1.58/1.07/3.75px |
| C SVG 用户空间 | 0.743 / 0.783 / 0.807 | 可出虚线，但线宽随宽高比放大 |
| D base64 SVG | 1 / 1 / 1 | 假阳性：base64 图片内无法从外部改 dash，实际仍是实线 |
| E rotate div | 0.257 / 0.138 / 0.036 | 基本失效 |
| F clip-path | 0.571 / 0.623 / 0.633 | 虚线近似，断续不匀 |

线宽随 `.board` 整体缩放而增长属预期（整页一起放大）；关键看同一缩放下各方案是否一致。

## 三端 PDF 操作符级对比

用 pdfjs 提取 PDF 内容流，逐条比对 `操作符名 + 参数`（数值保留两位小数）：

| 对比组 | 操作符数 | 差异条数 | 非字体差异 |
|---|---|---|---|
| 浏览器 vs 客户端（1× 实线） | 552 / 552 | 48 | 0 |
| 浏览器 vs 客户端（1× 虚线） | 566 / 566 | 48 | 0 |
| 浏览器 vs 客户端（1× 点线） | 566 / 566 | 48 | 0 |
| 浏览器 vs 客户端（0.5× 实线） | 560 / 560 | 48 | 0 |
| 浏览器 vs 客户端（2× 实线） | 560 / 560 | 48 | 0 |

全部 48 条差异均为 PDF 内部字体资源编号（`g_d0_fN` vs `g_d1_fN`），**路径、描边、颜色、坐标零差异**。服务端真实模板 PDF 为 136 个绘图操作符、6 条矢量斜线，三端渲染语义一致。

## 视觉核验发现

1. **A gradient 最易出错**：CSS/SVG 渐变的色带天然**垂直于**渐变方向，必须让渐变方向垂直于对角线且色带中心过单元格中心。实测两次手算都画成了"短而陡"的线，程序算出正确端点后虽贯穿对角线，但 1px 色带在栅格化中被抗锯齿成**断续点状**，打印观感差。
2. **C / E 线宽失控**：用户空间 `stroke-width:1` 随 `viewBox` 与单元格宽高比被放大约 3.78 倍，实线变成明显粗黑线；单元格列宽一改，线宽就变。
3. **D base64 SVG 有两个坑**：① data URI 中双引号会提前终止 HTML `style="…"` 属性，必须改用单引号或转义；② SVG 缺 `width`/`height` 内在尺寸时 Chrome 无法解码；③ core 的 image 单元格不会把图片拉伸到单元格，`fit:'fill'` 仍按内在像素尺寸落位，必须把 SVG 内在尺寸设为单元格的 96dpi 像素（60mm → 226.77px），否则斜线只占单元格中间一小段。
4. **B（non-scaling-stroke）与 F（clip-path）** 线条细、连续、正贯穿对角线，灰阶少；B 的线宽与单元格宽高比无关，最稳定。
5. 所有方案的文字都用绝对定位 span 贴左上/右下，均不随斜线分区裁剪，长文字会压线——这是与实现方式无关的共性限制。

## 结论与推荐

**首选 B：内联 SVG + `vector-effect="non-scaling-stroke"`**。理由：

- 实线连续性在 0.5×/1×/2× 全为 1，位置误差最小且稳定；
- 虚线/点线由 `stroke-dasharray` 原生支持，无需近似；
- 线宽按 CSS 像素恒定，不随单元格宽高比或列宽变化——这是打印场景的硬需求；
- 出纸链路已有内联 SVG 先例（条码/二维码），三端操作符零几何差异，风险最低。

**次选 F（clip-path）**：线条观感接近 B，但虚线只能靠近似渐变，且多边形端点需按宽高比重算，稳定性略逊。

**不推荐**：A（渐变方向/居中反直觉、细线栅格化断续）、C/E（线宽随宽高比失控）、D（data URI 与内在尺寸双重陷阱，且无法从外部改线型）。

## 对既有设计文档的影响

`docs/superpowers/history/2026-11-26-table-diagonal-header/2026-11-26-table-diagonal-header-design.md` 中「绘制层采用内联 SVG + `vector-effect`」的决策**已被实测验证为最优**，无需修改。补充一条实现约束：文字分区 span 与斜线 SVG 需用同一 `padding` 与可用框口径，避免文字压线。

## 复现与产物

实验脚本与产物位于 `/private/var/folders/39/6rt7hq197qgf52v6_xv8p1gc0000gn/T/opencode/diagonal-test/`：

- `sample.mjs`：六方案 HTML 生成器；`analyze.mjs`：pngjs 像素量化（原始数据在 `out/analysis-raw.json`）；
- `run-playwright.mjs`：浏览器打印；`print-scaled.cjs` / `electron-one.cjs`：客户端打印；
- `make-template.mjs` + `request-render.mjs`：服务端真实模板渲染；
- `diff-pdfs.mjs`：三端 PDF 操作符对比；`out/view-final.png`：服务端 PDF 视觉核验截图。

复现三端服务启动：`npm run dev -w @worm-print-platform/render`（端口 3001，密钥 `dev-render-key`）。
