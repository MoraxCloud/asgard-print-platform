# Render 本机字体清单 API 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Render 服务新增 `GET /fonts`，让用户能查到容器内 `fc-list` 识别到的字体族名，运行期新增字体无需重启即可查询。

**Architecture:** 在现有 `detectInstalledFontFamilies` 上增加 `fresh` 选项，查询接口每次强制重新探测并回写进程缓存；渲染路径继续使用缓存，行为不变。接口复用现有 `x-render-key` 鉴权。

**Tech Stack:** TypeScript、Express 4、Node `child_process.execFile`、Vitest。

**Spec:** `docs/superpowers/specs/2026-12-06-render-font-list-api-design.md`

## Global Constraints

- 所有代码注释、提交信息、文档使用简体中文；文件 UTF-8 无 BOM。
- 不新增依赖，不改 `packages/core`、桌面客户端、`demos/*`、`Dockerfile`。
- 不改变 `PREFER_INSTALLED_FONTS` 的默认值与渲染路径缓存行为。
- 服务包为 ESM：相对导入必须带 `.js` 后缀。
- 只提供 API，不做 CLI 与界面。

## Review Focus

- `fc-list` 输出含逗号、空行、大小写不同的重复族名：必须去重且保留首次出现的写法，已有解析逻辑与用例覆盖。
- 服务已查询过一次后再装字体：`fresh: true` 必须绕过缓存并回写，非 fresh 读取新缓存。
- 首次 `fc-list` 失败后再装字体：空数组被缓存，但 fresh 查询必须能恢复。
- 鉴权缺失或错误：返回 401，响应体不得包含字体清单。
- `fc-list` 不存在或输出超过 4MB：返回空数组而不是让请求崩溃。

---

### Task 1: `detectInstalledFontFamilies` 支持 fresh 探测

**Files:**
- Modify: `services/render/src/font-detection.ts`
- Test: `services/render/src/font-detection.test.ts`

**Interfaces:**
- Consumes: 现有 `normalizeFontQuery`、`execFile`。
- Produces: `detectInstalledFontFamilies(options?: { fresh?: boolean }): Promise<readonly string[]>`；Task 2 的 `/fonts` 路由调用 `detectInstalledFontFamilies({ fresh: true })`。

- [ ] **Step 1: 写失败用例**

在 `services/render/src/font-detection.test.ts` 的 `describe` 内追加两个用例：

```ts
it('fresh: true 绕过缓存并回写新结果', async () => {
  const cp = await import('node:child_process')
  const { detectInstalledFontFamilies } = await loadWithExecFile('Old Font\n')
  expect(await detectInstalledFontFamilies()).toEqual(['Old Font'])

  vi.mocked(cp.execFile).mockImplementation(((_cmd: unknown, _args: unknown, _opts: unknown, cb: Callback) =>
    cb(null, 'New Font\n', '')) as never)

  expect(await detectInstalledFontFamilies()).toEqual(['Old Font'])
  expect(await detectInstalledFontFamilies({ fresh: true })).toEqual(['New Font'])
  expect(await detectInstalledFontFamilies()).toEqual(['New Font'])
})

it('首次探测失败后，fresh 可恢复', async () => {
  const cp = await import('node:child_process')
  const { detectInstalledFontFamilies } = await loadWithExecFile('', new Error('ENOENT'))
  expect(await detectInstalledFontFamilies()).toEqual([])

  vi.mocked(cp.execFile).mockImplementation(((_cmd: unknown, _args: unknown, _opts: unknown, cb: Callback) =>
    cb(null, 'Late Font\n', '')) as never)

  expect(await detectInstalledFontFamilies()).toEqual([])
  expect(await detectInstalledFontFamilies({ fresh: true })).toEqual(['Late Font'])
})
```

- [ ] **Step 2: 运行用例确认失败**

Run: `cd services/render && npx vitest run src/font-detection.test.ts`
Expected: 新用例失败，报错信息指向 `detectInstalledFontFamilies` 不接受参数或 fresh 未绕过缓存（实际收到 `['Old Font']` 而非 `['New Font']`）。

- [ ] **Step 3: 实现 fresh 选项**

`services/render/src/font-detection.ts` 中增加导出类型，并把现有 `detectInstalledFontFamilies` 的签名与缓存判断改成：

```ts
export interface DetectInstalledFontOptions {
  /** true 时跳过进程缓存，重新执行 fc-list 并把结果写回缓存 */
  fresh?: boolean
}

export function detectInstalledFontFamilies(
  options: DetectInstalledFontOptions = {},
): Promise<readonly string[]> {
  if (!options.fresh && cached) return cached
  cached = new Promise(resolve => {
    // 原有 execFile 调用、解析、去重逻辑整体保留
  })
  return cached
}
```

只改签名和 `if` 条件；`cached = new Promise(...)` 内部的内容、失败分支行为保持原样，不要清空缓存。

- [ ] **Step 4: 运行用例确认通过**

Run: `cd services/render && npx vitest run src/font-detection.test.ts`
Expected: 4 个用例全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add services/render/src/font-detection.ts services/render/src/font-detection.test.ts
git commit -m "feat(render): 字体探测支持 fresh 模式"
```

---

### Task 2: 新增 `GET /fonts` 并补文档

**Files:**
- Modify: `services/render/src/server.ts`
- Modify: `services/render/README.md`

**Interfaces:**
- Consumes: Task 1 的 `detectInstalledFontFamilies({ fresh: true })`。
- Produces: HTTP `GET /fonts`，成功 `200 { families: string[] }`，鉴权失败 `401`。

- [ ] **Step 1: 加路由**

在 `services/render/src/server.ts` 顶部导入：

```ts
import { detectInstalledFontFamilies } from './font-detection.js'
```

在 `/health` 路由之后、`POST /render/pdf` 之前加：

```ts
// ─── 本机字体清单端点 ───

app.get('/fonts', authMiddleware, async (_req, res) => {
  const families = await detectInstalledFontFamilies({ fresh: true })
  res.json({ families })
})
```

- [ ] **Step 2: 更新 README**

`services/render/README.md` 三处：

1. 「接口」表格加一行：

```md
| `GET`  | `/fonts` | 返回 `fc-list` 识别到的本机/容器字体族名（宿主配置字体用） |
```

2. 鉴权说明改为：`/render/*` 与 `/fonts` 需携带请求头 `X-Render-Key`。

3. 「本机字体优先」一节的运行期挂载命令后补：

```md
挂载并刷新缓存后可查询 Family 名称，再写入模板 `fonts[].family`：

```bash
curl -H "X-Render-Key: $RENDER_API_KEY" http://localhost:3001/fonts
# {"families":["Noto Sans CJK SC","Ma Shan Zheng"]}
```

该接口每次都重新执行 `fc-list`，运行期新增字体后直接再查即可，无需重启；`PREFER_INSTALLED_FONTS` 未开启时也可查询。
```

- [ ] **Step 3: 构建**

Run: `npm run build -w @worm-print-platform/render`
Expected: `tsc` 退出码 0，无类型错误。

- [ ] **Step 4: 端到端验证**

在仓库根执行（macOS 无 `fc-list`，用临时 PATH 注入假命令）：

```bash
TMPBIN=$(mktemp -d)
cat > "$TMPBIN/fc-list" <<'EOF'
#!/bin/sh
printf 'Ma Shan Zheng\nNoto Sans CJK SC\n'
EOF
chmod +x "$TMPBIN/fc-list"

cd services/render
PATH="$TMPBIN:$PATH" PORT=3901 RENDER_API_KEY=test-key npx tsx src/server.ts >/tmp/render-fonts.log 2>&1 &
PID=$!
sleep 2

curl -s -o /tmp/fonts-401.json -w '%{http_code}\n' http://127.0.0.1:3901/fonts
curl -s -H 'X-Render-Key: test-key' http://127.0.0.1:3901/fonts
kill $PID
rm -rf "$TMPBIN"
```

Expected:
- 第一条输出 `401`，`/tmp/fonts-401.json` 含 `UNAUTHORIZED`；
- 第二条输出 `{"families":["Ma Shan Zheng","Noto Sans CJK SC"]}`。

- [ ] **Step 5: 提交**

```bash
git add services/render/src/server.ts services/render/README.md \
  docs/superpowers/specs/2026-12-06-render-font-list-api-design.md \
  docs/superpowers/plans/2026-12-06-render-font-list-api.md
git commit -m "feat(render): 新增本机字体清单接口"
```
