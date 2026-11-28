# AI 代理服务（DeepSeek Flash）

本地 OpenAI 兼容代理，供打印设计器 AI 助手使用。Vite 把 `/v1` 转发到本服务的 8787 端口，服务再转发到 DeepSeek 官方接口。

## 配置

1. 复制 `config.example.json` 为 `config.json`（该文件已被 git 忽略）。
2. 把 `apiKey` 改为你的 DeepSeek API Key。其他字段一般无需修改：
   - `baseUrl`：`https://api.deepseek.com`
   - `model`：`deepseek-flash`
   - `port` / `host`：默认 `8787` / `127.0.0.1`

密钥只保存在本地 `config.json`，不要提交。

## 启动

在仓库根目录运行：

```bash
npm run dev:ai-proxy
```

然后启动 Vue3 demo（`npm run dev:demos:vue3`），点击顶部「AI 助手」即可使用。

## 说明

- 服务强制把聊天请求中的 `model` 改为配置值，避免宿主传入其他模型名。
- `/v1/chat/completions` 与 `/v1/models` 均按 OpenAI 兼容路径转发，SSE 流式响应逐块透传。
- 仅允许 `allowedOrigins` 中的浏览器来源访问。
