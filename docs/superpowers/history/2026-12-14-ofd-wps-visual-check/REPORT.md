# OFD 产物 WPS 目视验证(2026-12-14)

## 目的与定位

对 `testing/harnesses/ofd-lab/out/` 的 17 份 OFD 产物,用第三方查看器 WPS Office(macOS,`com.kingsoft.wpsoffice.mac`)逐一打开并截图留证,确认产物可被真实办公软件正常解析与渲染。

**定位**:本验证属人工抽验证据(第三方查看器兼容性),**不替代** `ofd:lab` 的结构审计与像素对照判据。WPS 的解析宽容度与规范实现可能与 `testing/plans/pdf-ofd-export.md` 的判据不同,不能据此反证产物合规。

## 环境

- macOS(darwin),Orca 内置运行时提供窗口截图与辅助功能树
- WPS Office:`/Applications/wpsoffice.app`
- 输入:`testing/harnesses/ofd-lab/out/*.ofd`(由 `npm run ofd:lab` 生成,结构审计 17/17 通过、负面用例 3/3)

## 方法

1. 逐个 `open -a /Applications/wpsoffice.app <file>`
2. `orca computer wait --window-title <basename>` 确认 WPS 窗口标题等于文件名
3. `orca computer get-app-state --window-id 688 --query <basename> --screenshot-max-edge 900 --json`
4. 截图按文件名落盘到本目录(`<basename>.png`)
5. 用 pngjs 统计非白像素比例,判定是否为空白的假渲染

## 结果

窗口标题 17/17 与文件名一致,说明 WPS 正确识别 OFD 格式并打开;全部截图非空白(ink 33%–71%,含 WPS 界面 chrome)。

| 语料 | 窗口标题 | 截图 | ink% | 结论 |
| --- | --- | --- | --- | --- |
| synth-barcode-qrcode | ✔ | ✔ | 67.93 | 渲染有内容 |
| synth-cjk-wrap-surrogate | ✔ | ✔ | 67.24 | 渲染有内容 |
| synth-images-opacity | ✔ | ✔ | 67.07 | 渲染有内容 |
| synth-mixed-paper | ✔ | ✔ | 55.52 | 渲染有内容 |
| synth-rotation-watermark | ✔ | ✔ | 66.91 | 渲染有内容,目视确认旋转水印正常 |
| synth-rounded-dashed-card | ✔ | ✔ | 66.98 | 渲染有内容 |
| synth-svg-path-arcs | ✔ | ✔ | 67.10 | 渲染有内容 |
| synth-table-multipage-dashed | ✔ | ✔ | 48.25 | 渲染有内容 |
| template-comprehensive-showcase | ✔ | ✔ | 47.06 | 渲染有内容 |
| template-dot-matrix-triplicate | ✔ | ✔ | 33.26 | 渲染有内容 |
| template-health-report | ✔ | ✔ | 69.25 | 渲染有内容,目视确认中文/表格正常 |
| template-multipage-mixed-orientation | ✔ | ✔ | 66.76 | 渲染有内容,目视确认纵横混排正常 |
| template-pagination-edge | ✔ | ✔ | 66.33 | 渲染有内容 |
| template-payment-request | ✔ | ✔ | 37.07 | 渲染有内容 |
| template-purchase-receipt | ✔ | ✔ | 48.57 | 渲染有内容 |
| template-sampling-form | ✔ | ✔ | 71.47 | 渲染有内容 |
| template-unified-font-pagination | ✔ | ✔ | 47.00 | 渲染有内容 |

## 未覆盖项与原因

- **多页完整性**:仅对首页窗口截图,未逐页翻页核对(WPS 页导航属交互操作;完整页比对由 ofd-lab 的逐页 PNG 对照承担)。
- **字体/几何精度**:目视只能发现明显错误,像素级偏差判据以 ofd-lab 报告为准。
- **真机打印**:实体出纸属 L5 人工抽验,本验证不涉及。

## 复现命令

```bash
npm run ofd:lab   # 生成 out/*.ofd
# 逐个: open -a /Applications/wpsoffice.app testing/harnesses/ofd-lab/out/<name>.ofd
#       orca computer wait --app com.kingsoft.wpsoffice.mac --window-title <name>
#       orca computer get-app-state --app com.kingsoft.wpsoffice.mac --window-id <id> --screenshot-max-edge 900 --json
```
