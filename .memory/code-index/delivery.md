# delivery：render 服务、桌面客户端、验收 harness、demos 与脚本

> 路径相对仓库根。

## 渲染微服务

| 关键词 | 位置 |
| --- | --- |
| PDF 渲染 | `services/render/src/pdf-render.ts` |
| Playwright 驱动 | `services/render/src/driver-playwright.ts` |
| 浏览器池 | `services/render/src/browser-pool.ts` |
| 字体内联 | `services/render/src/font-inline.ts` |
| 三端一致性校验 | `services/render/src/cross-end.parity.mjs` |

## 桌面客户端

| 关键词 | 位置 |
| --- | --- |
| Electron 打印驱动 | `clients/client/src/main/driver-electron.ts` |
| 浏览器打印 | `clients/client/src/main/html-printer.ts` |
| PDF 输出 | `clients/client/src/main/pdf-output.ts` |
| MCP 宿主 | `clients/client/src/main/mcp-host.ts` |
| 本地 WebSocket 服务 | `clients/client/src/main/ws-server.ts` |
| 客户端配置 | `clients/client/src/main/config.ts` |
| 渲染进程 | `clients/client/src/renderer` |
| 预加载桥 | `clients/client/src/preload` |

## 验收 harness 与判据

| 关键词 | 位置 |
| --- | --- |
| PDF/OFD 导出验收 | `testing/harnesses/export-lab/src` |
| OFD 验收 | `testing/harnesses/ofd-lab/src` |
| 表格嵌套兼容验收 | `testing/harnesses/table-compat/src` |
| 导出判据真源 | `testing/plans/pdf-ofd-export.md` |
| 表格嵌套判据真源 | `testing/plans/table-compat.md` |

## demos 与脚本

| 关键词 | 位置 |
| --- | --- |
| Vue 3 示例 | `demos/apps/vue3` |
| Vue 2 示例 | `demos/apps/vue2` |
| React 示例 | `demos/apps/react` |
| jQuery 示例 | `demos/apps/jquery` |
| 业务接入示例 | `demos/apps/print-demo` |
| 记忆检索 CLI | `scripts/memory.mjs` |
| 技能镜像同步 | `scripts/sync-agent-skills.mjs` |
| Git hooks 安装 | `scripts/install-git-hooks.mjs` |
| 设计令牌校验 | `scripts/check-design-tokens.mjs` |
| 安全体检 | `scripts/security-canary.mjs` |
| workspace 构建链 | `scripts/build-workspace-chain.mjs` |
