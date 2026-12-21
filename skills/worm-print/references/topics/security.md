---
name: worm-print-platform-security
description: 用于对 worm-print-platform 接入工程或本仓做只读安全体检：按桌面客户端鉴权、render 密钥、静态设计器与宿主、dev server 四个 web 暴露面扫描核验，输出分级发现、证据、最小修复与上线建议；默认静态，回环探测需显式确认；demos 不开启鉴权仅为测试便利，不作为扫描目标或生产范例。
---

# worm-print-platform 安全体检

对使用 `@worm-print-platform/*` 的工程做只读审计。默认只读、只建议，不改宿主代码。**demos 永远不是扫描目标**：它不开启桌面客户端鉴权只是为了本地测试。

## 0. 先判定模式

**宿主工程（主场景）**：接入方项目。按实际链路决定扫哪几组，不适用就跳过并说明。

**本仓自检（次场景）**：仅当用户明确说「扫本仓」，或同时满足以下全部条件时启用：

- 仓库根 `package.json` 的 `name` 为 `worm-print-platform`；
- 同时存在 `packages/core`、`clients/client`、`services/render`。

本仓自检扫 `packages/`、`services/`、`clients/`、`marketplace/`、`scripts/`；`docs/` 只查密钥/token 真实值泄漏；`demos/` 跳过。自检必须使用 [检查清单](references/checklist.md) 的「本仓自检基线例外表」，案例默认值不报高危。

把判定结果复述给用户：模式、范围、跳过的组、以及为什么跳过。

## 1. 四组适用面

| 组 | 适用判据 |
| --- | --- |
| 桌面客户端 | 源码或依赖出现 `@worm-print-platform/core/client` 的 `PrintClient`、`print.submitHtml` / `print.submit` 调用，或配置了客户端地址 |
| render 服务 | 调用 `/render/*`、配置 `RENDER_API_KEY`，或自带 render 部署 |
| 静态设计器 / 宿主 | 使用 `<print-designer>`、`canvas/vue3` 或 UMD `canvas.js` |
| dev server / 供应链 | 任何工程都扫；供应链只给提示 |

注意：`@worm-print-platform/client` 是私有 Electron 包，不会出现在宿主依赖里，不能拿它当客户端判据。

## 2. 流程

1. 判定并复述模式与范围。
2. 只读收集事实：依赖、Vite/构建配置、render 部署与反代、客户端配置、构建产物。不要修改文件。
3. 按 [检查清单](references/checklist.md) 逐项核对，每条标 `verified` / `inferred` / `unknown`。
4. 需要运行时事实时，从 [探测命令](references/probe-commands.md) 取对应命令，先向用户展示目标与命令全文，确认后执行。只允许 `127.0.0.1` / `localhost`。
5. 输出报告：默认在对话给摘要；用户要求时按 [报告模板](references/report-template.md) 写 `security-report.md`。
6. 给最小修复与验证判据，等用户决定是否改。

## 3. 判级

高危 / 中危 / 低危 / 提示，定义见检查清单。同一配置在开发与生产含义不同：报告必须写明判级依据；判不了环境标 `unknown`，不要猜。宿主没装对应链路时整组跳过，不按「未启用」记漏洞。

## 4. 探测边界

- 只探测回环。远端 render 不探测，记录 `unknown`，请用户在服务器本机执行。
- 结果三态：`pass` / `fail` / `unknown`（不可达、无权限、无法确认进程）。`unknown` 不算通过。
- 端口监听必须用 PID 核验进程，不能仅凭端口被占用判定为打印客户端。
- `/render/pdf` 的 401 只证明鉴权中间件存在，不证明密钥强度。
- 产物搜索只搜真实 token/密钥值或高熵串，不搜字段名与源码常量。

## 5. 禁止项

- 不做绕过验证：不伪造 Origin、不爆破或枚举 token、不做时序侧信道、不做 SSRF/路径穿越利用。
- 不扫描 `demos/`。
- 不回显配对 token、`RENDER_API_KEY` 明文或业务数据。
- 不向非回环目标发请求。
- 不提交 `X-Render-Key`，不携带 `templateJson` 或任何非空业务体。
- 不触发出纸、不打印测试页、不自动修改宿主文件。
