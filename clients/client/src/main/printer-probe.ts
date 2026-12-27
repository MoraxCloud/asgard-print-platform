// 跨平台打印机探活器：系统状态 + 网络设备端口可达性；探测失败一律降级 unknown，不阻塞打印。
import { execFile } from 'node:child_process'
import net from 'node:net'
import { queryCupsPrinters } from './cups-ipp.js'
import type { CupsPrinterAttributes } from './cups-ipp.js'
import type { PrinterProbeStatus } from '../shared/printer-probe.js'
import { withTimeout } from './with-timeout.js'

export type TcpConnectResult = 'reachable' | 'unreachable' | 'unresolved'
export type TcpConnect = (target: { host: string; port: number }, timeoutMs: number) => Promise<TcpConnectResult>
export type RunCommand = (file: string, args: readonly string[], options: { timeoutMs: number }) => Promise<{ stdout: string }>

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

export interface PrinterProbeOptions {
  platform?: NodeJS.Platform
  timeoutMs?: number
  tcpTimeoutMs?: number
  runCommand?: RunCommand
  queryCups?: (timeoutMs: number) => Promise<CupsPrinterAttributes[]>
  tcpConnect?: TcpConnect
  resolveDnssd?: (serviceName: string, timeoutMs: number) => Promise<string | null>
}

const DEFAULT_TIMEOUT_MS = 1500
const DEFAULT_TCP_TIMEOUT_MS = 800

const WINDOWS_POWERSHELL_SCRIPT = [
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  '$printers = @(Get-CimInstance -ClassName Win32_Printer | Select-Object Name, Default, WorkOffline, PrinterStatus, ExtendedPrinterStatus, PrinterState, PortName)',
  '$ports = @(Get-CimInstance -ClassName Win32_TCPIPPrinterPort | Select-Object Name, HostAddress, PortNumber)',
  '$result = foreach ($p in $printers) {',
  '  $port = $ports | Where-Object { $_.Name -eq $p.PortName } | Select-Object -First 1',
  '  [pscustomobject]@{',
  '    Name = $p.Name; Default = [bool]$p.Default; WorkOffline = [bool]$p.WorkOffline',
  '    PrinterStatus = [int]$p.PrinterStatus; ExtendedPrinterStatus = [int]$p.ExtendedPrinterStatus',
  '    PrinterState = [int]$p.PrinterState; PortName = $p.PortName',
  '    PortHost = if ($port) { [string]$port.HostAddress } else { "" }',
  '    PortNumber = if ($port) { [int]$port.PortNumber } else { 0 }',
  '  }',
  '}',
  'ConvertTo-Json -InputObject $result -Depth 3 -Compress',
].join('; ')

interface WindowsPrinterRecord {
  Name?: unknown
  WorkOffline?: unknown
  PrinterStatus?: unknown
  ExtendedPrinterStatus?: unknown
  PrinterState?: unknown
  PortName?: unknown
  PortHost?: unknown
  PortNumber?: unknown
}

interface WindowsTcpTarget {
  host: string
  port: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0
}

function unknownResult(name: string, source: PrinterProbeResult['source'], reason: string, detail?: string): PrinterProbeResult {
  return { name, status: 'unknown', source, reason, ...(detail ? { detail } : {}) }
}

function defaultRunCommand(file: string, args: readonly string[], options: { timeoutMs: number }): Promise<{ stdout: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      [...args],
      {
        encoding: 'utf8',
        windowsHide: true,
        timeout: Math.max(1, options.timeoutMs),
        maxBuffer: 1024 * 1024,
      },
      (error, stdout) => {
        if (error) reject(error)
        else resolve({ stdout: String(stdout) })
      },
    )
  })
}

function defaultTcpConnect(target: { host: string; port: number }, timeoutMs: number): Promise<TcpConnectResult> {
  return new Promise(resolve => {
    const socket = net.connect({ host: target.host, port: target.port })
    let settled = false
    const finish = (result: TcpConnectResult): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket.destroy()
      resolve(result)
    }
    const timer = setTimeout(() => finish('unreachable'), Math.max(1, timeoutMs))
    socket.once('connect', () => finish('reachable'))
    socket.once('error', error => {
      const code = (error as NodeJS.ErrnoException).code
      finish(code === 'ENOTFOUND' || code === 'EAI_AGAIN' ? 'unresolved' : 'unreachable')
    })
  })
}

function defaultResolveDnssd(runCommand: RunCommand): (serviceName: string, timeoutMs: number) => Promise<string | null> {
  return async (serviceName: string, timeoutMs: number): Promise<string | null> => {
    try {
      const escaped = serviceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const { stdout } = await runCommand('ippfind', ['-T', '1', '--name', escaped, '--print'], { timeoutMs })
      const line = stdout
        .split(/\r?\n/)
        .map(item => item.trim())
        .find(item => item.startsWith('ipp://') || item.startsWith('ipps://'))
      return line ?? null
    } catch {
      return null
    }
  }
}

// Win32_Printer 的 PrinterStatus / ExtendedPrinterStatus / PrinterState 均为 WMI 枚举，不是 winspool 位掩码。
const WINDOWS_OFFLINE_PRINTER_STATUS = new Set([7])
const WINDOWS_OFFLINE_EXTENDED_STATUS = new Set([7, 11])
const WINDOWS_OFFLINE_STATE = new Set([8, 13, 24])
const WINDOWS_ERROR_PRINTER_STATUS = new Set([6, 8, 9])
const WINDOWS_ERROR_EXTENDED_STATUS = new Set([8, 9, 16])
const WINDOWS_ERROR_STATE = new Set([1, 2, 3, 4, 5, 7, 12, 19, 20, 21, 22, 23])
const WINDOWS_PRINTING_PRINTER_STATUS = new Set([4, 5])
const WINDOWS_PRINTING_EXTENDED_STATUS = new Set([4])
const WINDOWS_PRINTING_STATE = new Set([10, 11, 15, 16, 17])

function isWindowsOffline(status: number, extendedStatus: number, state: number): boolean {
  return (
    WINDOWS_OFFLINE_PRINTER_STATUS.has(status) ||
    WINDOWS_OFFLINE_EXTENDED_STATUS.has(extendedStatus) ||
    WINDOWS_OFFLINE_STATE.has(state)
  )
}

function windowsStatusFromRecord(record: WindowsPrinterRecord): Exclude<PrinterProbeStatus, 'unknown' | 'offline'> {
  const state = toInt(record.PrinterState)
  const status = toInt(record.PrinterStatus)
  const extended = toInt(record.ExtendedPrinterStatus)
  if (
    WINDOWS_ERROR_PRINTER_STATUS.has(status) ||
    WINDOWS_ERROR_EXTENDED_STATUS.has(extended) ||
    WINDOWS_ERROR_STATE.has(state)
  ) {
    return 'error'
  }
  if (
    WINDOWS_PRINTING_PRINTER_STATUS.has(status) ||
    WINDOWS_PRINTING_EXTENDED_STATUS.has(extended) ||
    WINDOWS_PRINTING_STATE.has(state)
  ) {
    return 'printing'
  }
  return 'idle'
}

function parseWindowsJson(stdout: string): WindowsPrinterRecord[] {
  const parsed: unknown = JSON.parse(stdout)
  if (Array.isArray(parsed)) return parsed.filter(isRecord)
  if (isRecord(parsed)) return [parsed]
  return []
}

function normalizeName(name: string): string {
  return name.replace(/[\s_-]+/g, '').toLowerCase()
}

function extractDnssdServiceName(deviceUri: string): string {
  const raw = deviceUri.slice('dnssd://'.length).split('/')[0] ?? ''
  try {
    return decodeURIComponent(raw.split('._')[0] ?? raw)
  } catch {
    return raw.split('._')[0] ?? raw
  }
}

function parseNetworkUri(uri: string): { host: string; port: number } | null {
  const match = /^(?:ipp|ipps|http|https|socket|lpd|smb):\/\/([^/?#]+)/i.exec(uri)
  if (!match?.[1]) return null
  const authority = match[1]
  const scheme = uri.slice(0, uri.indexOf('://')).toLowerCase()
  const hostPort = authority.includes('@') ? authority.slice(authority.lastIndexOf('@') + 1) : authority
  const host = hostPort.startsWith('[')
    ? hostPort.slice(1, hostPort.indexOf(']'))
    : hostPort.split(':')[0] ?? ''
  const portText = hostPort.startsWith('[') ? hostPort.slice(hostPort.indexOf(']') + 1).replace(/^:/, '') : hostPort.split(':')[1]
  const defaultPorts: Record<string, number> = {
    ipp: 631,
    ipps: 631,
    socket: 9100,
    lpd: 515,
    smb: 445,
    http: 80,
    https: 443,
  }
  const port = portText ? Number(portText) : defaultPorts[scheme]
  if (!host || !port || !Number.isInteger(port) || port <= 0 || port > 65535) return null
  return { host, port }
}

function tcpResultToStatus(
  name: string,
  result: TcpConnectResult,
  baseStatus: Exclude<PrinterProbeStatus, 'unknown' | 'offline'>,
  baseSource: PrinterProbeResult['source'],
  baseReason: string,
): PrinterProbeResult {
  if (result === 'reachable') {
    return { name, status: baseStatus, source: baseSource, reason: baseReason }
  }
  if (result === 'unreachable') {
    return { name, status: 'offline', source: 'tcp', reason: 'network-unreachable' }
  }
  return unknownResult(name, 'tcp', 'tcp-unresolved')
}

function matchCupsPrinter(
  name: string,
  printers: readonly CupsPrinterAttributes[],
): CupsPrinterAttributes | undefined {
  return (
    printers.find(item => item.name === name) ??
    printers.find(item => item.info === name) ??
    printers.find(item => normalizeName(item.name) === normalizeName(name)) ??
    printers.find(item => !!item.info && normalizeName(item.info) === normalizeName(name))
  )
}

function cupsStatusFromPrinter(printer: CupsPrinterAttributes): {
  status: Exclude<PrinterProbeStatus, 'unknown'>
  reason: string
} {
  const reasons = printer.stateReasons
  if (reasons.some(reason => /offline/i.test(reason))) {
    return { status: 'offline', reason: 'cups-offline-report' }
  }
  if (printer.state === 4) return { status: 'printing', reason: 'cups-printing' }
  if (printer.state === 5) return { status: 'error', reason: 'cups-stopped' }
  if (printer.acceptingJobs === false) return { status: 'error', reason: 'cups-not-accepting-jobs' }
  if (printer.state === 3) return { status: 'idle', reason: 'cups-idle' }
  return { status: 'error', reason: 'cups-state' }
}

export function createPrinterProbe(options: PrinterProbeOptions = {}): PrinterProbe {
  const platform = options.platform ?? process.platform
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const tcpTimeoutMs = options.tcpTimeoutMs ?? DEFAULT_TCP_TIMEOUT_MS
  const runCommand = options.runCommand ?? defaultRunCommand
  const tcpConnect = options.tcpConnect ?? defaultTcpConnect
  const queryCups = options.queryCups ?? ((budget: number) => queryCupsPrinters({ timeoutMs: budget }))
  const resolveDnssd = options.resolveDnssd ?? defaultResolveDnssd(runCommand)

  async function probeWindows(names: readonly string[]): Promise<Map<string, PrinterProbeResult>> {
    let records: WindowsPrinterRecord[]
    try {
      const { stdout } = await runCommand('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_POWERSHELL_SCRIPT], {
        timeoutMs: Math.max(1, timeoutMs),
      })
      records = parseWindowsJson(stdout)
    } catch {
      return new Map(names.map(name => [name, unknownResult(name, 'windows', 'windows-probe-failed')]))
    }

    const results = new Map<string, PrinterProbeResult>()
    const pendingTcp: Array<{ name: string; target: WindowsTcpTarget; baseStatus: Exclude<PrinterProbeStatus, 'unknown' | 'offline'>; reason: string }> = []
    for (const name of names) {
      const record = records.find(item => typeof item.Name === 'string' && item.Name === name)
      if (!record) {
        results.set(name, unknownResult(name, 'windows', 'printer-not-found'))
        continue
      }
      const status = toInt(record.PrinterStatus)
      const extended = toInt(record.ExtendedPrinterStatus)
      const state = toInt(record.PrinterState)
      if (record.WorkOffline === true || isWindowsOffline(status, extended, state)) {
        results.set(name, { name, status: 'offline', source: 'windows', reason: 'windows-offline' })
        continue
      }
      const baseStatus = windowsStatusFromRecord(record)
      const host = typeof record.PortHost === 'string' ? record.PortHost.trim() : ''
      const port = toInt(record.PortNumber)
      if (host && port > 0) {
        pendingTcp.push({ name, target: { host, port }, baseStatus, reason: 'windows-status' })
      } else {
        results.set(name, { name, status: baseStatus, source: 'windows', reason: 'windows-status' })
      }
    }
    await Promise.all(
      pendingTcp.map(async item => {
        try {
          const tcp = await tcpConnect(item.target, tcpTimeoutMs)
          results.set(item.name, tcpResultToStatus(item.name, tcp, item.baseStatus, 'windows', item.reason))
        } catch {
          results.set(item.name, unknownResult(item.name, 'tcp', 'tcp-probe-failed'))
        }
      }),
    )
    return results
  }

  async function probeCups(names: readonly string[]): Promise<Map<string, PrinterProbeResult>> {
    let printers: CupsPrinterAttributes[]
    try {
      printers = await queryCups(timeoutMs)
    } catch {
      return new Map(names.map(name => [name, unknownResult(name, 'cups', 'cups-unavailable')]))
    }

    const results = new Map<string, PrinterProbeResult>()
    const pendingTcp: Array<{ name: string; target: { host: string; port: number }; baseStatus: Exclude<PrinterProbeStatus, 'unknown' | 'offline'>; reason: string }> = []
    const pendingDnssd: Array<{ name: string; deviceUri: string; baseStatus: Exclude<PrinterProbeStatus, 'unknown' | 'offline'>; reason: string }> = []
    for (const name of names) {
      const printer = matchCupsPrinter(name, printers)
      if (!printer) {
        results.set(name, unknownResult(name, 'cups', 'printer-not-found'))
        continue
      }
      const mapped = cupsStatusFromPrinter(printer)
      if (mapped.status === 'offline') {
        results.set(name, { name, status: 'offline', source: 'cups', reason: mapped.reason })
        continue
      }
      const baseStatus = mapped.status
      const deviceUri = printer.deviceUri?.trim() ?? ''
      if (deviceUri.startsWith('dnssd://')) {
        pendingDnssd.push({ name, deviceUri, baseStatus, reason: mapped.reason })
        continue
      }
      const target = parseNetworkUri(deviceUri)
      if (target) {
        pendingTcp.push({ name, target, baseStatus, reason: mapped.reason })
      } else {
        results.set(name, { name, status: baseStatus, source: 'cups', reason: mapped.reason })
      }
    }
    await Promise.all([
      ...pendingTcp.map(async item => {
        try {
          const tcp = await tcpConnect(item.target, tcpTimeoutMs)
          results.set(item.name, tcpResultToStatus(item.name, tcp, item.baseStatus, 'cups', item.reason))
        } catch {
          results.set(item.name, unknownResult(item.name, 'tcp', 'tcp-probe-failed'))
        }
      }),
      ...pendingDnssd.map(async item => {
        try {
          const resolved = await resolveDnssd(extractDnssdServiceName(item.deviceUri), timeoutMs)
          if (!resolved) {
            results.set(item.name, unknownResult(item.name, 'cups', 'dnssd-unresolved'))
            return
          }
          const target = parseNetworkUri(resolved)
          if (!target) {
            results.set(item.name, unknownResult(item.name, 'cups', 'dnssd-unresolved'))
            return
          }
          const tcp = await tcpConnect(target, tcpTimeoutMs)
          results.set(item.name, tcpResultToStatus(item.name, tcp, item.baseStatus, 'cups', item.reason))
        } catch {
          results.set(item.name, unknownResult(item.name, 'cups', 'dnssd-unresolved'))
        }
      }),
    ])
    return results
  }

  return {
    async probeMany(names: readonly string[]): Promise<Map<string, PrinterProbeResult>> {
      const uniqueNames = [...new Set(names)]
      if (uniqueNames.length === 0) return new Map()
      try {
        return await withTimeout(
          async () => {
            if (platform === 'win32') return probeWindows(uniqueNames)
            if (platform === 'darwin' || platform === 'linux') return probeCups(uniqueNames)
            return new Map(uniqueNames.map(name => [name, unknownResult(name, 'fallback', 'unsupported-platform')]))
          },
          { timeoutMs, code: 'PROBE_TIMEOUT', message: '探活超时' },
        )
      } catch {
        const source: PrinterProbeResult['source'] =
          platform === 'win32' ? 'windows' : platform === 'darwin' || platform === 'linux' ? 'cups' : 'fallback'
        return new Map(uniqueNames.map(name => [name, unknownResult(name, source, 'probe-timeout')]))
      }
    },
  }
}
