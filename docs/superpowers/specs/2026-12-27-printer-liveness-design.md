# 桌面客户端打印机探活设计（2026-12-27）

关联：Gitee Issue `IL6DW1`、GitHub Issue #9。

## 背景与目标

桌面客户端（`clients/client`）当前只能在打印前按名称/默认打印机匹配，无法判断打印机是否离线或断开。打印任务会继续交给系统打印队列，表现为任务滞留、超时或误报成功。

目标：

- 打印前主动探活目标打印机；确认离线/未连接时，在渲染与下发系统打印队列之前直接返回 `PRINTER_OFFLINE`。
- 错误文案明确包含「打印机未连接」及打印机名称，统一覆盖设置页测试打印、托盘测试打印、WebSocket `print.submit` / `print.submitHtml`。
- `printers.list` 与打印前检查复用同一套探活，列表返回真实状态；探测失败、超时或未知时降级为 `unknown`，不误标离线。
- 探活结果与错误信息写入任务历史，便于设置页排查。

## 已确认口径

1. **探活失败降级放行**：只有系统明确报告离线/停止或网络端点确认不可达时才判 `offline` 并拦截；命令超时、工具缺失、CUPS/PowerShell 异常、dnssd 无法解析等一律记 `unknown`，不阻塞本次打印。
2. **只覆盖现有打印入口**：设置页测试打印、托盘测试打印、WebSocket `print.submit` / `print.submitHtml`。当前 `/mcp` 没有打印提交工具，本次不新增 MCP 工具，也不改协议消息结构。
3. **列表与打印共用探活**：`PrinterService.list()` 与打印前检查使用同一探活器；`printers.list` 与设置页 `LIST_PRINTERS` 自动获得真实状态。
4. 错误码沿用 `PRINTER_OFFLINE`；不新增错误码。

## 非目标

- 不新增 MCP 打印工具、打印机查询 MCP 工具或协议字段。
- 不引入原生扩展、第三方打印库或新 npm 依赖；只用 Node 内置模块与系统自带能力。
- 不做后台周期轮询；不撤回已经进入系统打印队列的作业。
- 不把暂停、缺纸、卡纸等非离线状态包装成「打印机未连接」；这类状态在列表中可为 `error`，但不触发 `PRINTER_OFFLINE` 预检拦截。
- 不修改渲染、分页或模板产物。

## 方案选择

曾比较三种方案：

1. **只查系统状态**：Windows 查 `Win32_Printer`，macOS/Linux 查 CUPS 状态。实现轻，但 macOS/CUPS 在网络打印机断开后常仍报 `idle`，无法可靠满足「断开后再次打印直接报错」。
2. **系统状态 + 设备端口可达性（采用）**：在系统状态基础上，对网络打印机设备 URI 做短超时 TCP 连接探测；USB、本地虚拟打印机只采信系统状态。无原生依赖，可注入测试，能发现 CUPS/Windows 尚未感知的断网。
3. **直接对设备/Spooler 做能力检查**：直接向设备发 IPP `Get-Printer-Attributes`，Windows 调原生 Spooler API。状态最全，但引入原生依赖/PowerShell 编译、打包与权限复杂度，超出离线/未连接范围。

选择方案 2。

## 设计

### 1. 探活结果模型

在 `clients/client/src/main/printer-probe.ts` 新增可注入探活器：

```ts
export type PrinterProbeStatus = 'idle' | 'printing' | 'offline' | 'error' | 'unknown'

export interface PrinterProbeResult {
  name: string
  status: PrinterProbeStatus
  source: 'windows' | 'cups' | 'tcp' | 'fallback'
  reason: string
  detail?: string
}

export interface PrinterProbe {
  probeMany(names: readonly string[]): Promise<Map<string, PrinterProbeResult>>
}
```

- `offline` 仅表示确认离线/未连接，用于预检拦截。
- `idle` / `printing` 表示明确可用；`error` 表示系统报告非离线异常；`unknown` 表示无法判断。
- 探活器内部吞掉所有异常，始终为每个输入名称返回结果；调用方不会因探活异常中断。
- 所有实现均接受注入的 `runCommand`、`httpRequest`/IPP 请求、`tcpConnect`、`ippfind`，便于纯 Node 单测。

统一预算：单次探活总预算 `1500ms`，单次 TCP 连接超时 `800ms`。批量探活并发执行系统查询与各打印机 TCP 探测，超出总预算的项记为 `unknown`（`reason: 'probe-timeout'`）。

### 2. Windows 探活

- 一次 `powershell.exe -NoProfile -NonInteractive -Command <固定脚本>` 调用（`windowsHide: true`，`timeout` 受总预算限制），脚本设置 UTF-8 输出，通过 `Get-CimInstance` 读取：
  - `Win32_Printer`：`Name`、`WorkOffline`、`PrinterStatus`、`ExtendedPrinterStatus`、`PrinterState`、`Default`、`PortName`。
  - `Win32_TCPIPPrinterPort`：`Name`、`HostAddress`、`PortNumber`，用于把打印机端口映射为 TCP 目标。
- 不在脚本中拼接任何打印机名称（避免注入）；在 Node 侧解析 JSON 并按名称匹配。
- 判定：`WorkOffline === true`、CIM 状态枚举/位掩码表明 Offline 或 Not Available → `offline`；匹配到 TCP/IP 端口时，用 `node:net` 连接 `host:port`，连接被拒绝、超时或主机不可达 → `offline`；连接成功按系统状态返回 `idle` / `printing` / `error`。
- PowerShell 不存在、超时、返回非法 JSON 或找不到对应打印机 → `unknown`（记录原因，不抛异常）。

### 3. macOS / Linux 探活（CUPS）

- 通过 `node:http` 向本机 CUPS（`http://localhost:631/`）发送 IPP `CUPS-Get-Printers`（操作码 `0x4002`）请求，只请求以下属性：
  - `printer-name`、`printer-info`、`printer-state`、`printer-state-reasons`、`printer-is-accepting-jobs`、`device-uri`。
- 自己实现最小 IPP 编解码，不依赖 `lpstat` 文本（macOS 下 `lpstat` 会按系统语言本地化，英文关键词不可靠）。
- 打印机匹配顺序：`printer-name` 精确匹配 → `printer-info` 精确匹配 → 去空白/下划线后大小写不敏感匹配；匹配不到 → `unknown`。
- 状态映射：
  - `printer-state`：3=`idle`，4=`printing`，5=停止。
  - `printer-state-reasons` 含 `offline` 类原因（如 `offline-report`）→ `offline`。
  - 停止/暂停/拒绝作业等非离线原因 → `error`，不触发预检拦截。
- 网络设备 URI 探测：解析 `device-uri` 中的 `ipp` / `ipps` / `http` / `https` / `socket` / `lpd` / `smb`，提取 host 与端口（缺省端口按协议：ipp/ipps=631，socket=9100，lpd=515，smb=445，http=80，https=443）做 TCP 连接探测；连接被拒绝、超时或主机/网络不可达 → `offline`。USB、并行口、`pdfwriter:/` 等本地/虚拟 URI 只采信 CUPS 状态。
- `dnssd://`：在 macOS（以及 PATH 中存在 `ippfind` 的 Linux）尝试 `ippfind -T 1 --name <转义后的服务名> --print` 解析出实际 URI，再按上述规则做 TCP 探测；无 `ippfind`、匹配不到或解析超时 → `unknown`。
- CUPS 不可达、HTTP 非 200、IPP 响应解析失败或超时 → 对应打印机 `unknown`（记录原因，不抛异常）。

### 4. PrinterService 与列表状态

- `PrinterService` 构造函数增加可选 `probe: PrinterProbe`（缺省为本机平台探活器），保留现有 `fetchRaw` 注入方式。
- `list()`：
  1. `fetchRaw()` 取 Electron 打印机列表并按现有 `normalizePrinters` 得到基线状态；
  2. 并发探活全部名称；
  3. 合并状态：探活 `offline` → `offline`；探活 `idle` / `printing` / `error` 保留探活结论（`printing` 优先于基线）；探活 `unknown` 且基线明确 `offline` 时保留 `offline`，否则 `unknown`。
- `probe(name)`：供 `PrintEngine` 预检使用的单台探活入口，内部复用 `probeMany([name])`。
- `resolve(printerName?)` 的「按名称/默认打印机解析」职责不变；打印前探活由 `PrintEngine` 统一编排。
- 协议 `PrinterInfo.status` 保持字符串形状，不破坏兼容；更新 `packages/core/src/client/protocol.ts` 的注释说明可能返回 `idle / printing / offline / error / unknown`。

### 5. 打印前预检与任务历史

在 `clients/client/src/main/print-engine.ts` 的 `PrintEngine.runJob` 中：

1. 把 `printerService.resolve(...)` 移入 `try`（此前在 `try` 外，失败不会落历史）。
2. 解析出目标打印机后立即 `await printerService.probe(target.name)`，在渲染与 `printHtmlDocument` 之前完成判断。
3. 若 `probe.status === 'offline'`：
   - 抛出 `new ProtocolFailure('PRINTER_OFFLINE', `打印机未连接：${target.name}`)`；
   - 不渲染、不创建 PDF、不下发系统打印队列，但仍向 `jobs.jsonl` 追加失败记录。
4. 若 `probe.status` 为 `idle` / `printing` / `error` / `unknown`：继续原打印流程；日志记录探活结果与原因，不阻塞打印。
5. `JobRecord` 新增可选字段：

```ts
probe?: {
  status: 'idle' | 'printing' | 'offline' | 'error' | 'unknown'
  source?: string
  reason?: string
  detail?: string
}
```

  成功与失败记录都写入（旧记录无该字段，保持兼容）；`PRINTER_NOT_FOUND` 的记录同步补齐。
6. `html-printer.ts` 的 `silentPrint()` 在系统回调失败且 `failureReason` 表明 offline/unavailable 时，统一改为 `PRINTER_OFFLINE` + `打印机未连接：${options.deviceName}`（缺名称时退回「打印机未连接」），原始原因写日志。

### 6. 任务历史展示与入口一致性

- 设置页任务历史表增加「探活」列：`offline` 显示「未连接」、`unknown` 显示「未知」、`error` 显示「异常」、`idle`/`printing` 显示「正常」，`title` 展示 `reason/detail`；旧记录显示「—」。
- 设置页测试打印（IPC `TEST_PRINT`）、托盘测试打印、WebSocket `print.submit` / `print.submitHtml` 均经 `PrintEngine.runJob`，行为一致；不修改 `packages/mcp`。
- `printers.list`（WebSocket）与设置页 `LIST_PRINTERS` 均使用 `PrinterService.list()` 的探活结果。

## 测试与验收

- 新增 `clients/client/src/main/printer-probe.test.ts`：
  - Windows JSON 解析（离线、在线、打印中、中文名称、单对象/数组）、PowerShell 失败/超时 → `unknown`、TCP 不可达 → `offline`。
  - CUPS IPP 请求编码与响应解析、`printer-name`/`printer-info` 匹配、`offline-report`、停止状态、`device-uri` 各协议端口提取、TCP 不可达 → `offline`、CUPS 不可达/解析失败 → `unknown`。
  - `dnssd` 解析成功/失败、`ippfind` 缺失 → `unknown`。
  - 总超时降级：慢探测不抛出、返回 `unknown`。
- 更新 `printer-service.test.ts`：`list()` 合并探活状态、探活失败显示 `unknown` 且不误标 offline、显式 Electron offline 保留。
- 更新 `print-engine.test.ts`：离线预检不调用 `printHtmlDocument`，返回 `PRINTER_OFFLINE` +「打印机未连接」+名称，并写入失败历史（含 `probe`）；`unknown` 继续打印并记录探活结果；`PRINTER_NOT_FOUND` 进历史。
- 更新 `html-printer.test.ts`：迟到 offline 失败文案统一。
- 更新 `clients/client/README.md` 与 `packages/core/src/client/protocol.ts` 注释。
- 验证命令（`clients/client` 下）：`npm run typecheck`、`npm test`；macOS 本机手工验证 `printers.list` / 测试打印日志与记录（不依赖本机具体打印机写单测）。

## 验收对照

- 打印机离线/断开后再次打印：预检在渲染前返回 `PRINTER_OFFLINE`，文案包含「打印机未连接」和名称，无系统打印队列作业，历史可查。
- 恢复连接：端口可达且状态正常后正常打印，不误报。
- 探活失败/超时：降级 `unknown` 并继续打印，不阻塞、不误标离线。
- 列表：`printers.list` 与设置页返回探活后的真实状态（探测失败显示 `unknown`）。
- 入口一致：设置页测试打印、托盘测试打印、WebSocket 两通道共用 `PrintEngine` 预检与错误码。

## 已知边界

- `dnssd://` 服务无法解析时降级为 `unknown`（按已确认口径不拦截）；已解析出 host 后可 TCP 探活。
- 防火墙/隔离网络可能拒绝探测导致 `offline` 或超时 `unknown`；总超时保证不卡住打印。
- 暂停、卡纸、缺纸、墨量低等非离线异常不映射为「打印机未连接」。
