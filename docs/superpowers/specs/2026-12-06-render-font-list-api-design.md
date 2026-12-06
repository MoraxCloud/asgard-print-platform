# Render 本机字体清单 API 设计

日期：2026-12-06
状态：范围已确认（宿主端自行实现界面，本仓只提供 API）

## 背景

Gitee issue IKXVYF 要求 Render 服务支持本地离线静态字体。现有实现已经具备：

- `services/render/src/font-detection.ts` 用 `fc-list` 探测已装字体族名；
- `PREFER_INSTALLED_FONTS=1` 时跳过命中字体的 `@font-face`；
- 文档说明构建期 COPY 或运行期挂载字体目录。

缺口是：用户装完字体后无法确认 `fc-list` 实际识别到的 Family 名称，只能靠猜或进容器执行命令，模板里的 `fonts[].family` 很容易写错且没有反馈。

本设计只补一个查询接口。界面由业务宿主应用（`demos/*` 或接入方后台）自行实现，桌面客户端本次不改。

## 目标

1. 新增 `GET /fonts`，返回 Render 进程所在环境（容器或宿主机）已安装的字体族名。
2. 查询不受 `PREFER_INSTALLED_FONTS` 开关影响。
3. 运行期新增字体后，无需重启服务即可查到新字体。
4. 补充 README 接口与使用顺序说明。

## 非目标

- 不预置、不打包任何客户字体，不改 `Dockerfile` 的字体安装策略。
- 不改桌面客户端、`demos/*`、设计器，不做字体查看弹窗。
- 不新增 CLI。
- 不改变渲染默认行为与开关默认值。
- skills 文档后续单独完善。

## 接口契约

### `GET /fonts`

鉴权：请求头 `X-Render-Key` 必须等于 `RENDER_API_KEY`，与 `/render/pdf` 同一把密钥。

成功响应 `200 application/json`：

```json
{
  "families": ["Ma Shan Zheng", "Noto Sans CJK SC"]
}
```

约定：

- `families` 为字符串数组，已按 `normalizeFontQuery`（小写去空白）去重，保留 `fc-list` 返回的原始大小写与顺序。
- `fc-list` 不存在或执行失败时返回 `200 { "families": [] }`，不抛 500；宿主应把空数组展示为「未探测到字体」而不是「没有字体」。
- 列表每次请求都重新执行 `fc-list`，并把结果写回进程缓存，供后续渲染复用。
- 鉴权失败返回 `401 { "code": "UNAUTHORIZED", "message": "Invalid render key" }`，不返回字体清单。

## 缓存语义

`detectInstalledFontFamilies(options?: { fresh?: boolean })`：

- 不传参数：沿用现有进程级 Promise 缓存，渲染路径行为不变。
- `fresh: true`：跳过缓存，重新执行 `fc-list`，把新 Promise 写回缓存。查询接口固定使用该模式。
- 失败结果仍然缓存为空数组，但 `fresh: true` 会绕过它；即先失败后装字体，再查询即可恢复，无需重启。

## 改动文件

| 文件 | 改动 |
|------|------|
| `services/render/src/font-detection.ts` | 函数增加可选 `{ fresh }` 参数 |
| `services/render/src/font-detection.test.ts` | 增加 fresh 绕过缓存、失败后恢复的用例 |
| `services/render/src/server.ts` | 新增 `GET /fonts` 路由 |
| `services/render/README.md` | 接口表、鉴权说明、字体配置顺序 |

## 验证

1. `npx vitest run src/font-detection.test.ts`（在 `services/render` 下）。
2. `npm run build -w @worm-print-platform/render`。
3. 用临时 PATH 注入假 `fc-list`，启动服务后验证：
   - 无 key 或错误 key 返回 401；
   - 正确 key 返回假 `fc-list` 输出的字体族名。
4. 检查 `PREFER_INSTALLED_FONTS` 未设置时接口仍返回清单。

## 风险与已知限制

- `execFile` 的 `maxBuffer` 为 4MB；字体极多导致输出超限时按失败处理，返回空数组。当前不调整。
- 接口无额外限流，依赖既有部署边界；每次查询会启动一次 `fc-list`，频率低可接受。
- 字体族名以 `fc-list` 输出为准，与 Chromium 实际可用字体可能存在个别差异；最终渲染仍以 Chromium 为准。
