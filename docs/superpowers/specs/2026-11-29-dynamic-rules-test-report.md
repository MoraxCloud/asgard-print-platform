# 元素动态规则与脚本测试报告

日期：2026-11-29
状态：功能与三端专项通过，全量回归见文末

## 1. 原始目标对照

| 要求 | 证据 | 结果 |
|---|---|---|
| 自定义规则动态赋值 | A 页面、`dynamic` 单测、设计器编辑器 | PASS |
| 自定义运行脚本 | D 页面、沙箱单测、Electron 页面内执行 | PASS |
| 元素属性动态赋值 | 颜色 `rgb(208,2,27)`、字号 `24px` | PASS |
| 显示与隐藏 | 徽章显隐、表格第 7 行显隐 | PASS |
| 隐藏后占位变化 | 探针默认 30mm，隐藏徽章后 18mm | PASS |
| 分页引擎 | 60 行模板稳定 2 页；隐藏行后 59 行仍 2 页 | PASS |
| 不少于五种方案 | A–E 五个独立 HTML | PASS |
| 每种 HTML 展示 | 五页均可独立打开并输出实际预览 | PASS |
| 每种实际测试 | `npm run test:dynamic-rules` 9/9 | PASS |
| 三端打印 | 浏览器、render HTTP、Electron PDF 各 2 页且文本一致 | PASS |

## 2. 五方案页面

- `demos/dynamic-rules/a-declarative.html`：声明式规则，产品 API。
- `demos/dynamic-rules/b-styler.html`：styler 解析适配器。
- `demos/dynamic-rules/c-page-controller.html`：页面 Controller resolved 适配器。
- `demos/dynamic-rules/d-script-patch.html`：沙箱预计算补丁，产品 API。
- `demos/dynamic-rules/e-host-preprocess.html`：宿主预处理适配器。
- `demos/dynamic-rules/index.html`：总览导航。

A、D 直接走产品 API；B、C、E 在宿主模拟各自解析时机，输出 resolved 模板后统一复用 core 测量、占位收缩与分页，避免为对比方案引入五套分页引擎。

## 3. 自动测试证据

### 页面实机

命令：`npm run test:dynamic-rules`

结果：9/9 PASS。

覆盖：

- A–E 默认状态：2 页、徽章红色、18pt、探针位置、可见行数。
- A 默认 60 行；B–E 默认隐藏第 7 行后 59 行。
- A、D 隐藏徽章后探针上移 12mm。
- D 浏览器 `page.pdf()` 默认态与隐藏态 PDF 生成。

原始结果：`demos/dynamic-rules/test-results/results.json`。

### core / contract / canvas

- core 动态规则、补丁校验、占位收缩、管线、沙箱端口测试通过。
- contract 全量 114 个测试通过。
- canvas 动态编辑器 6 个测试通过，typecheck 通过。

### 服务端真实 Chromium

命令：`npm run test -w @worm-print-platform/render -- src/dynamic-rules.integration.test.ts`

结果：2/2 PASS。

- A：隐藏徽章、探针上移、2 页 PDF 不含徽章。
- D：Worker 沙箱脚本隐藏徽章与第 7 行，PDF 文本一致。

### render HTTP

命令：`node scripts/verify-dynamic-rules-service.mjs`

结果：PASS，HTTP 200，`application/pdf`，24,100 字节。

产物：`demos/dynamic-rules/test-results/service.pdf`、`service.json`。

### Electron

命令：`node_modules/.bin/electron scripts/verify-dynamic-rules-electron.cjs`

结果：PASS。

- 页面内 Worker 沙箱返回 `{ visible:false, props:{ color:'#d0021b', fontSize:18 } }`。
- 同一 resolved HTML 生成 27,960 字节 PDF。

产物：`demos/dynamic-rules/test-results/electron.pdf`。

## 4. 三端 PDF 对比

使用 pdfjs 提取页数与文本：

| 链路 | 页数 | DYNBADGE | 隐藏行条目07 | 占位探针 |
|---|---:|---|---|---|
| 浏览器 `browser-hidden.pdf` | 2 | 否 | 否 | 是 |
| render HTTP `service.pdf` | 2 | 否 | 否 | 是 |
| Electron `electron.pdf` | 2 | 否 | 否 | 是 |

不做 PDF 字节级比较；字体栅格化与 PDF 对象序列允许差异。

## 5. 实测中发现并修复的问题

1. 跨 realm 纯 JSON 误判：沙箱回传对象原型来自另一 realm，改用原型链终止特征判断。
2. Playwright 顶层页 sandbox iframe 崩溃：改为优先 Worker 沙箱，iframe 仅作回退。
3. Worker 网络边界：屏蔽 `fetch/XMLHttpRequest/WebSocket/EventSource/importScripts`，preflight 文档 CSP 禁止 `connect-src`。
4. 设计器与出纸函数集/字段漂移：新增 `dynamic/script` 同步登记 `OPTION_META` 与 schema。
5. 静态 `visible` 兼容：存量静态 `visible:false` 不改变历史出纸行为，动态显隐只来自 `dynamic.visible` 或脚本补丁。

## 6. 全量回归

- `npm run build`：PASS。
- `npm test`：PASS，全部 workspace 通过。
- `npm run test:dynamic-rules`：9/9 PASS。
- `node scripts/verify-dynamic-rules-service.mjs`：PASS。
- `node_modules/.bin/electron scripts/verify-dynamic-rules-electron.cjs`：PASS。

全量测试第二次运行曾出现客户端 MCP 集成一次性 `ECONNRESET`；单独复跑 17/17 通过，随后全量重跑通过。
