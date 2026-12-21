# 探测命令与边界

默认静态核验。只有需要「运行时事实」时才探测，且必须遵守本文件。

## 前置条件

1. 目标只能是 `127.0.0.1` 或 `localhost`。非回环目标一律不探测：记录 `unknown`，说明「请在被测服务器本机执行」。
2. 从项目配置读实际端口：客户端默认 17521 起自动递增；render 默认 3001。
3. 执行前向用户展示目标、命令全文与预期结果，获得确认。单条命令 5 秒超时。

## 守卫

- 禁止添加 `X-Render-Key` 请求头，禁止携带 `templateJson` 或任何非空业务体。
- 禁止触发出纸、打印测试页或写入业务文件。
- 结果只允许三态：`pass` / `fail` / `unknown`（不可达、无权限、无法确认进程）。`unknown` 不计入通过。
- 搜索产物时排除 `.agents/skills/`、`docs/` 与报告自身。

## 端口与进程归属

只看端口有监听不算数，必须用 PID 确认进程。

- macOS：
  ```bash
  lsof -nP -iTCP:<port> -sTCP:LISTEN
  ps -p <pid> -o command=
  ```
- Linux：
  ```bash
  ss -ltnp 'sport = :<port>'
  ps -p <pid> -o command=
  ```
- Windows：
  ```powershell
  netstat -ano | findstr :<port>
  tasklist /FI "PID eq <pid>"
  ```

判定：进程命令包含打印客户端或 render 服务特征才算命中；端口被其他进程占用时记 `unknown`，不得判定为客户端。

## render 鉴权存在性

```bash
curl --max-time 5 -s -o /dev/null -w '%{http_code}' \
  -X POST http://127.0.0.1:<port>/render/pdf \
  -H 'content-type: application/json' -d '{}'
```

期望 `401`。

**401 只证明鉴权中间件存在，不证明密钥强度。** 密钥强弱只做静态检查（见 `RND-01`），禁止用真实或默认密钥再去试探成功路径。

## 健康检查

```bash
curl --max-time 5 -s -o /dev/null -w '%{http_code}' \
  http://127.0.0.1:<port>/health
```

200 说明端点可访问；不代表鉴权或密钥合格。

## 产物泄漏搜索

搜索真实 token/密钥值或高熵字符串，不搜索字段名。

```bash
# 有 ripgrep
rg -n --hidden -g '!node_modules' -g '!.agents/skills' -g '!docs' '<真实token值>' <dist>
```

```bash
# 无 ripgrep（macOS/Linux）
grep -RIn --exclude-dir=node_modules '<真实token值>' <dist>
```

```powershell
# Windows
Select-String -Path <dist>\* -Pattern '<真实token值>' -Recurse
```

## 误报边界

- 不得使用 `dev-render-key|pairingToken` 这类字段名或源码常量做搜索模式：服务源码与文档示例会自命中。
- 拿不到真实 token 值时标 `unknown`，交人工确认，不猜。
- 端口有监听不等于打印客户端；必须核验进程。
- 远端 render 不探测；请用户在服务器本机执行，或标 `unknown`。
- 单次探测失败不等于配置安全；失败原因写进报告证据。
