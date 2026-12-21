# 服务端渲染与字体验收

服务端出图（`services/render`）的问题极少以「报错」形式出现，绝大多数是**静默降级**：字体没加载就用回退字体、资源没内联就继续渲染。因此本域验收的核心是「看产物字节，不看页面观感」。

## 1. 必跑

```bash
cd services/render && npm test          # 89 用例
cd services/render && npx tsc --noEmit   # 类型
cd services/render && npm run dev        # 手动/接口验收时启动
```

改字体、资源、代理路由时，除单测外必须做一次真实出图与字节校验。

## 2. 为什么「看起来对了」不算过

- `page.setContent` 生成的文档 origin 为 `null`，绝对字体地址因此是**跨源请求**；字体站不回 `Access-Control-Allow-Origin` 时 Chromium 会拦截。
- 字体加载常写成 `font.load().catch(() => undefined)`，失败后继续渲染——PDF 是好的，字体是错的。
- 回退字体（PingFang SC / Microsoft YaHei）字形观感接近，肉眼在缩略图上分辨不出。

结论：字体验收必须落到 PDF 字节。

## 3. 字节级校验

```bash
# 1) 出图并记录状态与字节数
curl -s -o /tmp/out.pdf -w '%{http_code} %{size_download}\n' \
  -X POST http://127.0.0.1:3001/render/pdf \
  -H 'content-type: application/json' -H "x-render-key: $RENDER_API_KEY" \
  -d @/tmp/payload.json

# 2) 解压内容流扫描字体表
node -e '
const fs=require("fs"),zlib=require("zlib");
const buf=fs.readFileSync("/tmp/out.pdf"); const s=buf.toString("latin1");
const re=/stream\r?\n([\s\S]*?)\r?\nendstream/g; let m,out="";
while((m=re.exec(s))){ try{ out+=zlib.inflateSync(Buffer.from(m[1],"latin1")).toString("latin1"); }catch{} }
const fonts=[...new Set((s.match(/\/BaseFont\s*\/[A-Za-z0-9+\-]+/g)||[]))];
console.log(fonts.join("\n"));
console.log("FontFile2:", /\/FontFile2/.test(s));
'
```

判据：

- `BaseFont` 中出现目标字体名（如 `AAAAAA+ZCOOLKuaiLe-Regular`），**且**带子集前缀——说明字体被内嵌成子集。
- `FontFile2: true` —— 字体字节确实写进了 PDF。
- 只有名字没有 `FontFile2`，说明只声明未内嵌，客户端仍可能回退。
- 出现 `PingFang SC` / `Microsoft YaHei` 而没有目标字体名 → 静默回退，未通过。

## 4. 相对路径与绝对路径

- 相对字体路径在 `about:blank` 文档中无法解析，需要 `fontBaseUrl`（渲染服务入口的 URL 前缀）+ `baseUrl` 参数拼出绝对地址。
- `.eq(0)` 只核对返回值是不够的：控制台冒烟里的断言曾只验证 `calls[0].eq(0)`，把「加载成功」与「加载被调用」混为一谈；必须同时核对已加载 `fontItems` 与最终内联注入项。

## 5. 跨源与 dev server

字体站（`127.0.0.1:9333` 静态站 / demos vite dev）必须对字体响应返回 `Access-Control-Allow-Origin`：

- 生产静态站：`fonts/` 目录全部响应加 `Access-Control-Allow-Origin: *`。
- vite dev：默认对 `Origin: null` 不回 ACAO（真实 Origin 才回显域名），需在 `configureServer` 中间件里强制写 `Access-Control-Allow-Origin: *`。

验收方式：`curl -sI -H 'Origin: null' http://127.0.0.1:9333/fonts/x.ttf | grep -i access-control` 必须看到头。

## 6. 降级必须被测

字体地址不可达时，期望行为是 **HTTP 200 + 告警日志 + 使用原字体声明继续渲染**，而不是 500。反例要写进用例：

- 地址 404 / 超时 / 返回 HTML：断言响应 200，日志含告警，PDF 仍可解压。
- 部分字体失败：其余字体正常内联，失败项保留原 URL。

## 7. 代理链路

宿主经 `127.0.0.1:9333/render-api/render/pdf` 代理到渲染服务时，代理需透传状态码与 `content-type`。验收时两条路径都测一次（直连 3001、走代理），避免只有直连能出图的假象。

## 8. 已知坑

1. 只改字体 URL 不查 CORS：绝对地址解决了寻址，没解决跨源，仍回退。
2. 只看日志「已内联 N 个字体」：日志是服务端声明，不等价于 PDF 内嵌，仍需字节校验。
3. 忘记重启渲染服务：`tsx watch` 之外的启动方式（`node dist`、`npm start`）改代码后必须重启，否则验的是旧代码。
4. 渲染密钥：缺 `x-render-key` 会 401，别把 401 当成字体失败排查。
