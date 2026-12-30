# 桌面客户端打印机探活实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让桌面客户端在打印前和刷新打印机列表时探活打印机；确认离线/未连接时在渲染和下发系统队列前返回 `PRINTER_OFFLINE`（文案含「打印机未连接」和打印机名称），并把探活结果写入任务历史。

**Architecture:** 在 `clients/client/src/main` 新增可注入的 `PrinterProbe`（Windows 用 PowerShell/CIM + TCP；macOS/Linux 用本机 CUPS IPP + `device-uri` TCP），由 `PrinterService` 同时服务 `printers.list` 与 `PrintEngine` 打印前预检；`PrintEngine` 负责预检错误、统一文案与 `JobRecord.probe`。

**Tech Stack:** TypeScript（ES2022 strict）、Electron 主进程、Node 内置模块（`node:child_process` / `node:http` / `node:net`）、Vitest；不引入新依赖。

**Spec:** `docs/superpowers/2026-12-27-printer-liveness/2026-12-27-printer-liveness-design.md`

**Executor:** 通过 Orca 委托 `codebuddy`（模型 `hy4.1-flash`，完全权限）按任务顺序实施；每个任务完成测试后提交中文 commit。

## Global Constraints

- 只改 `clients/client` 与 `packages/core/src/client/protocol.ts` 的注释；不改渲染、模板、协议结构，不新增 MCP 工具、npm 依赖或原生模块。
- 平台覆盖 Windows / macOS / Linux；macOS/Linux 必须用 locale 无关的 CUPS IPP，不解析会被系统语言翻译的 `lpstat` 文本。
- 所有外部命令用 `execFile`（不经过 shell）；Windows PowerShell 使用固定脚本，绝不把打印机名称拼进脚本。
- 探活总预算 `1500ms`，TCP 超时 `800ms`；只有确认 `offline` 才拦截；命令超时、缺失、异常、未知状态一律 `unknown` 并放行。
- `PRINTER_OFFLINE` 文案固定为 `打印机未连接：<打印机名称>`（无名称时 `打印机未连接`）；不新增错误码。
- 打印前探活必须在渲染/生成 PDF/调用 `printHtmlDocument` 之前完成；失败与 `PRINTER_NOT_FOUND` 都要写任务历史。
- 严格 TypeScript（无 `any`，满足 `noUncheckedIndexedAccess`）；文件 UTF-8 无 BOM；代码注释与提交信息用简体中文。

## Review Focus

1. macOS 系统语言为中文时，`lpstat` 输出被本地化；探活不得依赖英文状态词，必须解析 IPP 二进制属性。
2. Electron 打印机名与 CUPS 队列名/`printer-info` 可能不同（空格/下划线、中文名）；匹配失败应记 `unknown`，不得误报离线。
3. 探活超时/命令缺失/HTTP 异常时不得抛出、不得留下未处理 Promise 拒绝，且必须在预算内给每个名称返回 `unknown`。
4. 离线预检必须早于模板渲染与 PDF 生成；失败仍要进入 `JobRecord`，`PRINTER_NOT_FOUND` 也一样。
5. `dnssd://` 解析失败、USB/虚拟打印机、本地 URI 不得被误标 `offline`。

---

### Task 1: 共享探活类型与 CUPS IPP 编解码

**Files:**
- Create: `clients/client/src/shared/printer-probe.ts`
- Create: `clients/client/src/main/cups-ipp.ts`
- Test: `clients/client/src/shared/printer-probe.test.ts`
- Test: `clients/client/src/main/cups-ipp.test.ts`

**Interfaces:**
- Produces:
  - `export type PrinterProbeStatus = 'idle' | 'printing' | 'offline' | 'error' | 'unknown'`
  - `export interface JobProbeRecord { status: PrinterProbeStatus; source?: string; reason?: string; detail?: string }`
  - `export function printerProbeLabel(status?: PrinterProbeStatus | string): string`
  - `export function printerProbeTitle(probe?: JobProbeRecord): string`
  - `export interface CupsPrinterAttributes { name: string; info?: string; state: number; stateReasons: string[]; acceptingJobs: boolean; deviceUri?: string }`
  - `export interface IppHttpPostOptions { host: string; port: number; path: string; headers: Record<string, string>; body: Uint8Array; timeoutMs: number }`
  - `export type IppHttpPost = (options: IppHttpPostOptions) => Promise<Uint8Array>`
  - `export function encodeCupsGetPrintersRequest(requestId?: number): Uint8Array`
  - `export function parseCupsGetPrintersResponse(bytes: Uint8Array): CupsPrinterAttributes[]`
  - `export async function queryCupsPrinters(options?: { post?: IppHttpPost; timeoutMs?: number }): Promise<CupsPrinterAttributes[]>`

- [ ] **Step 1: 写失败测试**

在 `clients/client/src/shared/printer-probe.test.ts` 覆盖：

```ts
expect(printerProbeLabel('idle')).toBe('正常')
expect(printerProbeLabel('printing')).toBe('正常')
expect(printerProbeLabel('offline')).toBe('未连接')
expect(printerProbeLabel('error')).toBe('异常')
expect(printerProbeLabel('unknown')).toBe('未知')
expect(printerProbeLabel(undefined)).toBe('—')
expect(printerProbeTitle({ status: 'offline', source: 'cups', reason: 'cups-offline-report', detail: 'stopped' }))
  .toBe('cups · cups-offline-report · stopped')
expect(printerProbeTitle(undefined)).toBe('—')
```

在 `clients/client/src/main/cups-ipp.test.ts` 覆盖：

- `encodeCupsGetPrintersRequest()` 前 8 字节为 `[0x02, 0x00, 0x40, 0x02, 0x00, 0x00, 0x00, 0x01]`，正文包含 `attributes-charset`、`attributes-natural-language`、`requested-attributes` 和 6 个属性名。
- `parseCupsGetPrintersResponse()` 解析含两个 `printer-attributes-tag (0x04)` 组的响应：
  - 打印机 1：`printer-name=HP_OfficeJet_Pro_8020_series`、`printer-info=HP OfficeJet Pro 8020 series`、`printer-state=3`、`printer-state-reasons=none`、`printer-is-accepting-jobs=true`、`device-uri=dnssd://...`。
  - 打印机 2：`printer-name=PDFwriter`、`printer-state=5`、`printer-state-reasons` 两个值 `paused` / `media-empty`、`printer-is-accepting-jobs=false`、`device-uri=pdfwriter:/`。
  - 断言数组长度 2、字段值、`stateReasons` 完整保留 1setOf 多值。
- 非 `successful-ok` 状态码（如 `0x0400`）抛出含 `IPP` 的错误。
- `queryCupsPrinters({ post })` 使用 `host: 'localhost'`、`port: 631`、`path: '/'`、`Content-Type: application/ipp`，返回解析结果；`post` 抛错时向上抛出。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/client -- src/shared/printer-probe.test.ts src/main/cups-ipp.test.ts`
Expected: 模块/导出不存在而失败。

- [ ] **Step 3: 实现共享类型与 IPP 编解码**

- `shared/printer-probe.ts` 只放纯类型与标签函数，不引入 Node/Electron 模块（渲染进程会引用）。
- `main/cups-ipp.ts` 实现最小 IPP/2.0 编解码：
  - 操作码 `CUPS-Get-Printers = 0x4002`；默认 `requestId = 1`；大端整数。
  - 请求属性使用标签：charset `0x47`、naturalLanguage `0x48`、keyword `0x44`；`requested-attributes` 依次写 `printer-name`、`printer-info`、`printer-state`、`printer-state-reasons`、`printer-is-accepting-jobs`、`device-uri`。
  - 响应先读 8 字节头（版本、状态码、request-id），仅 `0x0000` / `0x0001` 视为成功，其余抛 `IPP 错误`；按组遍历，遇 `0x04` 开新打印机，跳过 `0x01`；属性值标签支持 `0x21/0x23`（大端整数/枚举）、`0x22`（布尔 1 字节）、`0x41/0x42/0x44/0x45/0x47/0x48`（UTF-8 字符串）；空名称紧跟同标签值追加到 1setOf。
  - 默认 `post` 用 `node:http` POST `http://localhost:631/`，带超时、响应体上限（如 2 MiB）与 `POST http://localhost:631/` 错误处理；`timeoutMs` 缺省 1500。

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test -w @worm-print-platform/client -- src/shared/printer-probe.test.ts src/main/cups-ipp.test.ts`
Expected: 2 个文件全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add clients/client/src/shared/printer-probe.ts clients/client/src/shared/printer-probe.test.ts clients/client/src/main/cups-ipp.ts clients/client/src/main/cups-ipp.test.ts
git commit -m "feat(client): 增加打印机探活共享类型与 CUPS IPP 解析"
```

---

### Task 2: 跨平台 `PrinterProbe`

**Files:**
- Create: `clients/client/src/main/printer-probe.ts`
- Test: `clients/client/src/main/printer-probe.test.ts`

**Interfaces:**
- Consumes: `CupsPrinterAttributes`、`queryCupsPrinters`（Task 1）；`PrinterProbeStatus`（Task 1）。
- Produces:
  - `export type TcpConnectResult = 'reachable' | 'unreachable' | 'unresolved'`
  - `export type TcpConnect = (target: { host: string; port: number }, timeoutMs: number) => Promise<TcpConnectResult>`
  - `export type RunCommand = (file: string, args: readonly string[], options: { timeoutMs: number }) => Promise<{ stdout: string }>`
  - `export interface PrinterProbeResult { name: string; status: PrinterProbeStatus; source: 'windows' | 'cups' | 'tcp' | 'fallback'; reason: string; detail?: string }`
  - `export interface PrinterProbe { probeMany(names: readonly string[]): Promise<Map<string, PrinterProbeResult>> }`
  - `export interface PrinterProbeOptions { platform?: NodeJS.Platform; timeoutMs?: number; tcpTimeoutMs?: number; runCommand?: RunCommand; queryCups?: (timeoutMs: number) => Promise<CupsPrinterAttributes[]>; tcpConnect?: TcpConnect; resolveDnssd?: (serviceName: string, timeoutMs: number) => Promise<string | null> }`
  - `export function createPrinterProbe(options?: PrinterProbeOptions): PrinterProbe`

- [ ] **Step 1: 写失败测试（Windows）**

在 `clients/client/src/main/printer-probe.test.ts` 用注入的 `platform: 'win32'`、`runCommand`、`tcpConnect` 覆盖：

- 固定 PowerShell JSON（同时覆盖单对象与数组；中文名称 `中文打印机`）映射：
  - `Win-Offline`：`WorkOffline: true` → `status: 'offline'`、`source: 'windows'`。
  - `Win-Reachable`：空闲状态 + `PortHost: '192.168.1.50'`、`PortNumber: 9100` + `tcpConnect` 返回 `'reachable'` → `idle`。
  - `Win-Unreachable`：空闲 + TCP 端口 + `'unreachable'` → `offline`、`source: 'tcp'`、`reason: 'network-unreachable'`。
  - `Win-Unresolved`：空闲 + TCP 端口 + `'unresolved'` → `unknown`、`reason: 'tcp-unresolved'`。
  - `Win-Printing`：`PrinterStatus: 4` + 端口可达 → `printing`。
  - `Win-USB`：无 `PortHost`、正常状态 → `idle`，且不调用 `tcpConnect`。
- 断言 `runCommand` 用 `powershell.exe` + `-NoProfile` + `-NonInteractive` + `-Command`，脚本文本不包含任何输入打印机名称。
- `runCommand` 拒绝、返回非法 JSON、超时：`probeMany` 不抛错，所有名称返回 `unknown`（`source: 'windows'`，`reason: 'windows-probe-failed'` 或 `'probe-timeout'`）。
- CIM 状态均为 WMI 枚举（不是 winspool 位掩码）：`PrinterStatus: 7`、`ExtendedPrinterStatus: 7/11`、`PrinterState: 8/13/24` 判离线；`PrinterStatus: 6/8/9`、`ExtendedPrinterStatus: 8/9/16`、`PrinterState: 1/2/3/4/5/7/12/19/20/21/22/23` 判 `error`；`PrinterStatus: 4/5`、`ExtendedPrinterStatus: 4`、`PrinterState: 10/11/15/16/17` 判 `printing`；其余未知枚举保持 `idle`，不得误拦打印。

- [ ] **Step 2: 写失败测试（macOS/Linux CUPS）**

同一测试文件用注入的 `queryCups`、`tcpConnect`、`resolveDnssd` 覆盖：

- 名称匹配：目标 `HP OfficeJet Pro 8020 series` 能匹配 `printer-name: HP_OfficeJet_Pro_8020_series`（去空白/下划线、大小写不敏感）；匹配不到 → `unknown`（`reason: 'printer-not-found'`）。
- 状态：`printer-state: 3` → `idle`；`4` → `printing`；`stateReasons` 含 `offline-report` → `offline`、`source: 'cups'`、`reason: 'cups-offline-report'`；`state: 5` 且无离线原因，或没有明确离线原因但 `acceptingJobs: false` → `error`（不是 `offline`）。
- `device-uri` 直接网络 URI 的 TCP 目标端口：`ipp://h`/`ipps://h` → `631`、`socket://h` → `9100`、`http://h` → `80`、`https://h` → `443`、`lpd://h` → `515`、`smb://h` → `445`；`'unreachable'` → `offline`（`source: 'tcp'`、`reason: 'network-unreachable'`），`'unresolved'` → `unknown`。
- `usb://...`、`pdfwriter:/` 等本地/虚拟 URI：只采信 CUPS 状态，不调用 `tcpConnect`。
- `dnssd://HP%20OfficeJet..._ipps._tcp.local./?uuid=...`：`resolveDnssd` 返回 `ipp://192.168.1.50:631/ipp/print` 时走 TCP；返回 `null` → `unknown`（`reason: 'dnssd-unresolved'`）。
- `queryCups` 抛错 → 所有名称 `unknown`（`source: 'cups'`、`reason: 'cups-unavailable'`）。
- 总超时：`queryCups` 永不 resolve，`createPrinterProbe({ platform: 'darwin', queryCups, timeoutMs: 20 })` 的 `probeMany(['A'])` 在 500ms 内 resolve 为 `unknown`、`reason: 'probe-timeout'`。
- 不支持平台（如 `'aix'`）返回 `unknown`，不抛错。

- [ ] **Step 3: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/client -- src/main/printer-probe.test.ts`
Expected: 模块不存在而失败。

- [ ] **Step 4: 实现 `createPrinterProbe`**

- 缺省 `platform = process.platform`，`timeoutMs = 1500`，`tcpTimeoutMs = 800`；用 `clients/client/src/main/with-timeout.ts` 的 `withTimeout` 包总预算，捕获超时后把未完成名称填为 `unknown / probe-timeout`，确保不抛错、无未处理拒绝。
- 缺省 `runCommand` 用 `execFile`（UTF-8、`windowsHide: true`、`timeout: max(1, remaining)`、`maxBuffer: 1 MiB`），不经过 shell。
- 缺省 `tcpConnect` 用 `node:net.connect`：`connect` → `'reachable'`；`ECONNREFUSED` / `EHOSTUNREACH` / `ENETUNREACH` / `ETIMEDOUT` / 超时 → `'unreachable'`；`ENOTFOUND` / `EAI_AGAIN` → `'unresolved'`。
- Windows：一次 PowerShell 调用查询 `Win32_Printer`（`Name`、`Default`、`WorkOffline`、`PrinterStatus`、`ExtendedPrinterStatus`、`PrinterState`、`PortName`）与 `Win32_TCPIPPrinterPort`（`Name`、`HostAddress`、`PortNumber`），脚本开头 `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`，`ConvertTo-Json` 输出；Node 侧解析并匹配，端口存在时并发 TCP 探测。
- CUPS：调用 `queryCups(timeoutMs)`；按 `printer-name` / `printer-info` / 规范化名称匹配；解析 `device-uri` 并并发 TCP 探测；`dnssd://` 调 `resolveDnssd`。缺省 `resolveDnssd` 用 `runCommand('ippfind', ['-T', '1', '--name', escapeRegex(serviceName), '--print'], { timeoutMs })`，仅接受 `ipp://`/`ipps://` 输出，失败/无输出返回 `null`。
- 所有异常吞入 probe 结果（`unknown` + 原因），不向上抛。

- [ ] **Step 5: 运行测试确认通过**

Run: `npm test -w @worm-print-platform/client -- src/main/printer-probe.test.ts`
Expected: 全部 PASS。

- [ ] **Step 6: 提交**

```bash
git add clients/client/src/main/printer-probe.ts clients/client/src/main/printer-probe.test.ts
git commit -m "feat(client): 实现跨平台打印机探活器"
```

---

### Task 3: `PrinterService` 接入探活

**Files:**
- Modify: `clients/client/src/main/printer-service.ts`
- Test: `clients/client/src/main/printer-service.test.ts`

**Interfaces:**
- Consumes: `PrinterProbe`、`PrinterProbeResult`、`createPrinterProbe`（Task 2）。
- Produces:
  - `PrinterService` 构造函数 `(fetchRaw: () => Promise<RawPrinter[]>, prober?: PrinterProbe)`
  - `async list(): Promise<PrinterInfo[]>`
  - `async resolve(printerName?: string): Promise<{ name: string; isDefault: boolean }>`（语义不变）
  - `async probePrinter(printerName: string): Promise<PrinterProbeResult>`

- [ ] **Step 1: 写失败测试**

在 `clients/client/src/main/printer-service.test.ts` 增加：

- `list()` 用假 `prober.probeMany` 一次返回全部名称；构造 raw：
  - `A` 基线 `idle` + probe `offline` → `offline`；
  - `B` 基线 `idle` + probe `idle` → `idle`；
  - `C` Windows `status: 0x80`（winspool `PRINTER_STATUS_OFFLINE` 位掩码）基线 `offline` + probe `unknown` → 保留 `offline`；
  - `D` 基线 `idle` + probe `unknown` → `unknown`；
  - `E` 基线 `idle` + probe `error` → `error`；
  - `F` 基线 `idle` + probe `printing` → `printing`。
  - 断言 `probeMany` 只调用一次且参数为全部名称；`isDefault` 保留。
- probe 返回的 Map 缺少某个名称且基线为 `idle` 时，`list()` 该项为 `unknown`；缺少且基线 `offline` 时为 `offline`。
- `probePrinter('A')` 调用 `probeMany(['A'])` 并返回结果；Map 缺项时返回 `{ name: 'A', status: 'unknown', source: 'fallback', reason: 'probe-result-missing' }`。
- 保留原有 `describePrinterStatus`、`normalizePrinters`、`resolve` 断言不变。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/client -- src/main/printer-service.test.ts`
Expected: 构造参数/方法不存在而失败。

- [ ] **Step 3: 实现 `PrinterService` 合并逻辑**

- 构造器第二个参数默认 `createPrinterProbe()`，以字段 `prober` 保存，避免与 `probePrinter` 同名。
- `list()` 用 `normalizePrinters(raw, platform)` 得基线，`await this.prober.probeMany(raw.map(p => p.name))` 一次探活；按规格合并状态：probe `idle`/`printing`/`error` 直接采用，probe `offline` 采用，probe `unknown` 时仅基线 `offline` 保留否则 `unknown`。
- `probePrinter(name)` 内部调用 `prober.probeMany([name])`，缺项返回 `probe-result-missing` 的 `unknown`。
- `resolve()` 保持现有逻辑，不做网络探活。

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test -w @worm-print-platform/client -- src/main/printer-service.test.ts`
Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add clients/client/src/main/printer-service.ts clients/client/src/main/printer-service.test.ts
git commit -m "feat(client): 打印机列表接入探活状态"
```

---

### Task 4: `PrintEngine` 预检、历史记录与统一离线错误

**Files:**
- Modify: `clients/client/src/main/print-engine.ts`
- Modify: `clients/client/src/main/html-printer.ts`
- Modify: `clients/client/src/main/job-history.ts`
- Test: `clients/client/src/main/html-printer.test.ts`
- Test: `clients/client/src/main/print-engine.test.ts`
- Test: `clients/client/src/main/job-history.test.ts`

**Interfaces:**
- Consumes: `PrinterService.probePrinter`（Task 3）；`JobProbeRecord`（Task 1）。
- Produces:
  - `export function describePrintFailure(failureReason: string | undefined, deviceName?: string): ProtocolFailure`（`html-printer.ts`）
  - `JobRecord.probe?: JobProbeRecord`（`job-history.ts`）

- [ ] **Step 1: 写失败测试**

- `html-printer.test.ts`：
  - `describePrintFailure('offline', 'HP A')` → `code: 'PRINTER_OFFLINE'`、`message: '打印机未连接：HP A'`。
  - `describePrintFailure('Printer unavailable', undefined)` → `code: 'PRINTER_OFFLINE'`、`message: '打印机未连接'`。
  - `describePrintFailure('no paper', 'HP A')` → `code: 'PRINT_FAILED'`、`message: '打印失败：no paper'`。
  - `describePrintFailure(undefined, 'HP A')` → `code: 'PRINT_FAILED'`、`message: '打印失败'`。
- `job-history.test.ts`：带 `probe: { status: 'offline', source: 'cups', reason: 'cups-offline-report', detail: 'stopped' }` 的记录 append 后 `list()` 完整回读。
- `print-engine.test.ts`：
  - `createEngine` 的 `printerService` 桩增加 `probePrinter: vi.fn(async (name: string) => ({ name, status: 'idle', source: 'fallback', reason: 'test' }))`，并允许测试覆盖返回值。
  - 离线预检（模板直打与 `submitHtml` 各一例或至少 `submitHtml` + `submit` 各覆盖）：`probePrinter` 返回 `offline` 时，`submitHtml` 拒绝 `{ code: 'PRINTER_OFFLINE', message: '打印机未连接：测试打印机' }`；`printHtmlDocument` 与 `toPdf` 均未被调用；`records[0]` 为 `outcome: 'failed'`、`errorCode: 'PRINTER_OFFLINE'`、`errorMessage` 含「打印机未连接」、`printerName: '测试打印机'`、`probe.status: 'offline'`。
  - 探活发生在渲染前：`probePrinter.mock.invocationCallOrder[0] < printHtmlDocument.mock.invocationCallOrder[0]`。
  - 探活 `unknown`：`submitHtml` 成功，`printHtmlDocument` 被调用，成功记录含 `probe.status: 'unknown'`。
  - `printerService.resolve` 抛 `PRINTER_NOT_FOUND`：`submitHtml` 拒绝，`records[0]` 仍写入 `outcome: 'failed'`、`errorCode: 'PRINTER_NOT_FOUND'`、`printerName` 取输入请求名。
  - 原有「出纸失败」测试：探活 `idle` 后 `printHtmlDocument` 抛错，失败记录也包含 `probe.status: 'idle'`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/client -- src/main/html-printer.test.ts src/main/job-history.test.ts src/main/print-engine.test.ts`
Expected: `describePrintFailure`/`probe` 字段/预检行为缺失而失败。

- [ ] **Step 3: 实现**

- `html-printer.ts` 新增并导出 `describePrintFailure`，`silentPrint()` 失败回调改用它（offline/unavailable/not available → `PRINTER_OFFLINE`）。
- `job-history.ts` 的 `JobRecord` 增加 `probe?: JobProbeRecord`（导入 `../shared/printer-probe.js` 类型；`JobHistoryStore` 无需逻辑改动）。
- `print-engine.ts` 的 `runJob`：
  - 提前构造 `settings = buildPrintJobSettings(input.print as PrintOptions)`；
  - 用 `let printerName = printOptionsPrinterName`、`let probeRecord: JobProbeRecord | undefined` 保存失败上下文；
  - 把 `const target = await printerService.resolve(...)` 与 `const probe = await printerService.probePrinter(target.name)` 都放进 `try`，先于 `input.produce(...)`；
  - 若 `probe.status === 'offline'`，抛 `new ProtocolFailure('PRINTER_OFFLINE', `打印机未连接：${target.name}`)`；
  - 成功与失败 `JobRecord` 都带上 `probe`（如果已取得）；`PRINTER_NOT_FOUND` 失败记录用请求中的 `printerName` 或空串；
  - 日志记录探活结果（名称/status/source/reason）与离线拒绝原因。
- 完成后检查既有 `print-engine.test.ts` 的 mock 与断言是否需要同步更新（如原 `resolve` 桩保留）。

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test -w @worm-print-platform/client -- src/main/html-printer.test.ts src/main/job-history.test.ts src/main/print-engine.test.ts`
Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add clients/client/src/main/print-engine.ts clients/client/src/main/html-printer.ts clients/client/src/main/job-history.ts clients/client/src/main/html-printer.test.ts clients/client/src/main/print-engine.test.ts clients/client/src/main/job-history.test.ts
git commit -m "feat(client): 打印前探活并统一离线错误与历史记录"
```

---

### Task 5: 设置页历史展示、文档与全量验证

**Files:**
- Modify: `clients/client/src/renderer/App.vue`
- Modify: `clients/client/README.md`
- Modify: `packages/core/src/client/protocol.ts`（仅状态注释）

**Interfaces:**
- Consumes: `printerProbeLabel`、`printerProbeTitle`、`JobRecord.probe`（Task 1/4）。

- [ ] **Step 1: 更新设置页任务历史表**

- 在 `App.vue` `<script setup>` 引入 `printerProbeLabel`、`printerProbeTitle` 从 `../shared/printer-probe`，引入 `JobRecord` 类型已有。
- 任务历史表在「纸高来源」和「结果」之间新增「探活」列：
  - 表头 `<th>探活</th>`；
  - 单元 `<td :title="printerProbeTitle(j.probe)">{{ printerProbeLabel(j.probe?.status) }}</td>`；
  - 更新 `<colgroup>` 宽度，确保 9 列在 860px 设置窗内不横向溢出（探活列约 54px）。
- 不改其他页签与既有列顺序。

- [ ] **Step 2: 更新文档与注释**

- `clients/client/README.md` 增加「打印机探活」说明：打印前与 `printers.list` 共用探活；Windows/macOS/Linux 方式；`unknown` 降级规则；`PRINTER_OFFLINE` 文案；`dnssd` 限制；任务历史 `probe` 字段。
- `packages/core/src/client/protocol.ts` 的 `PrinterInfo.status` 注释更新为 `idle / printing / offline / error / unknown`。

- [ ] **Step 3: 全量验证**

Run:

```bash
npm run typecheck -w @worm-print-platform/client
npm test -w @worm-print-platform/client
npm run build -w @worm-print-platform/client
```

Expected: typecheck 通过；`clients/client` 全部测试 PASS；Electron 主进程/渲染进程构建通过。

- [ ] **Step 4: 提交**

```bash
git add clients/client/src/renderer/App.vue clients/client/README.md packages/core/src/client/protocol.ts
git commit -m "docs(client): 补充打印机探活说明与任务历史展示"
```

---

## Self-Review

- 规格覆盖：Task 1（类型/IPP）、Task 2（跨平台探活）、Task 3（列表合并）、Task 4（预检/历史/统一文案）、Task 5（设置页/文档/验证）覆盖设计文档全部要求。
- 类型一致：`PrinterProbeStatus` 不含 `online`；`PrinterProbeResult.status` 与 `JobProbeRecord.status` 共用该联合类型；`PrinterProbe.probeMany` 是唯一探活入口，`PrinterService.probePrinter` 是其单台包装。
- 未新增 MCP 工具、协议形状、依赖或渲染改动；已按已确认的分寸保留探测失败降级放行。
