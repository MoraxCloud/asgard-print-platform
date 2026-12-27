import { describe, it, expect, vi } from 'vitest'
import { createPrinterProbe } from './printer-probe.js'
import type { CupsPrinterAttributes } from './cups-ipp.js'
import type { RunCommand, TcpConnect } from './printer-probe.js'

const WINDOWS_JSON = [
  {
    Name: 'Win-Offline',
    Default: false,
    WorkOffline: true,
    PrinterStatus: 3,
    ExtendedPrinterStatus: 3,
    PrinterState: 0,
    PortName: 'PORTPROMPT:',
    PortHost: '',
    PortNumber: 0,
  },
  {
    Name: 'Win-Reachable',
    Default: true,
    WorkOffline: false,
    PrinterStatus: 3,
    ExtendedPrinterStatus: 3,
    PrinterState: 0,
    PortName: 'IP_192.168.1.50',
    PortHost: '192.168.1.50',
    PortNumber: 9100,
  },
  {
    Name: 'Win-Unreachable',
    Default: false,
    WorkOffline: false,
    PrinterStatus: 3,
    ExtendedPrinterStatus: 3,
    PrinterState: 0,
    PortName: 'IP_192.168.1.60',
    PortHost: '192.168.1.60',
    PortNumber: 9100,
  },
  {
    Name: 'Win-Unresolved',
    Default: false,
    WorkOffline: false,
    PrinterStatus: 3,
    ExtendedPrinterStatus: 3,
    PrinterState: 0,
    PortName: 'IP_offline.example',
    PortHost: 'offline.example',
    PortNumber: 9100,
  },
  {
    Name: 'Win-Printing',
    Default: false,
    WorkOffline: false,
    PrinterStatus: 4,
    ExtendedPrinterStatus: 4,
    PrinterState: 0,
    PortName: 'IP_192.168.1.70',
    PortHost: '192.168.1.70',
    PortNumber: 9100,
  },
  {
    Name: 'Win-USB',
    Default: false,
    WorkOffline: false,
    PrinterStatus: 3,
    ExtendedPrinterStatus: 3,
    PrinterState: 0,
    PortName: 'USB001',
    PortHost: '',
    PortNumber: 0,
  },
  {
    Name: '中文打印机',
    Default: false,
    WorkOffline: false,
    PrinterStatus: 7,
    ExtendedPrinterStatus: 3,
    PrinterState: 0,
    PortName: 'USB002',
    PortHost: '',
    PortNumber: 0,
  },
]

function windowsRunCommand(payload: unknown): RunCommand {
  return vi.fn(async () => ({ stdout: JSON.stringify(payload) }))
}

function windowsTcpConnect(): TcpConnect {
  return vi.fn(async ({ host }) => {
    if (host === '192.168.1.50' || host === '192.168.1.70') return 'reachable'
    if (host === 'offline.example') return 'unresolved'
    return 'unreachable'
  })
}

describe('createPrinterProbe Windows', () => {
  const names = [
    'Win-Offline',
    'Win-Reachable',
    'Win-Unreachable',
    'Win-Unresolved',
    'Win-Printing',
    'Win-USB',
    '中文打印机',
  ]

  it('解析 PowerShell JSON 并映射系统状态与 TCP 可达性', async () => {
    const runCommand = windowsRunCommand(WINDOWS_JSON)
    const tcpConnect = windowsTcpConnect()
    const probe = createPrinterProbe({
      platform: 'win32',
      runCommand,
      tcpConnect,
      timeoutMs: 1000,
    })
    const results = await probe.probeMany(names)
    expect(results.get('Win-Offline')?.status).toBe('offline')
    expect(results.get('Win-Offline')?.source).toBe('windows')
    expect(results.get('Win-Reachable')?.status).toBe('idle')
    expect(results.get('Win-Unreachable')?.status).toBe('offline')
    expect(results.get('Win-Unreachable')?.source).toBe('tcp')
    expect(results.get('Win-Unreachable')?.reason).toBe('network-unreachable')
    expect(results.get('Win-Unresolved')?.status).toBe('unknown')
    expect(results.get('Win-Unresolved')?.reason).toBe('tcp-unresolved')
    expect(results.get('Win-Printing')?.status).toBe('printing')
    expect(results.get('Win-USB')?.status).toBe('idle')
    expect(results.get('中文打印机')?.status).toBe('offline')
  })

  it('固定 PowerShell 调用且不拼接打印机名称', async () => {
    const runCommand = windowsRunCommand(WINDOWS_JSON)
    const tcpConnect = windowsTcpConnect()
    const probe = createPrinterProbe({ platform: 'win32', runCommand, tcpConnect })
    await probe.probeMany(names)
    expect(runCommand).toHaveBeenCalledTimes(1)
    const [file, args] = (runCommand as ReturnType<typeof vi.fn>).mock.calls[0] ?? []
    expect(file).toBe('powershell.exe')
    expect(args).toContain('-NoProfile')
    expect(args).toContain('-NonInteractive')
    expect(args).toContain('-Command')
    const script = args?.join(' ') ?? ''
    for (const name of names) expect(script).not.toContain(name)
  })

  it('同时支持单对象 JSON 输出', async () => {
    const runCommand = windowsRunCommand(WINDOWS_JSON[0])
    const probe = createPrinterProbe({ platform: 'win32', runCommand })
    const results = await probe.probeMany(['Win-Offline'])
    expect(results.get('Win-Offline')?.status).toBe('offline')
  })

  it('USB 打印机不触发 TCP 探测', async () => {
    const runCommand = windowsRunCommand(WINDOWS_JSON)
    const tcpConnect = windowsTcpConnect()
    const probe = createPrinterProbe({ platform: 'win32', runCommand, tcpConnect })
    await probe.probeMany(['Win-USB'])
    expect(tcpConnect).not.toHaveBeenCalled()
  })

  it('PowerShell 拒绝、非法 JSON 或超时全部降级 unknown', async () => {
    for (const runCommand of [
      vi.fn(async () => {
        throw new Error('powershell missing')
      }),
      vi.fn(async () => ({ stdout: 'not-json' })),
      vi.fn(() => new Promise<{ stdout: string }>(() => {})),
    ]) {
      const probe = createPrinterProbe({
        platform: 'win32',
        runCommand: runCommand as RunCommand,
        timeoutMs: 20,
      })
      const results = await probe.probeMany(['Win-USB', 'Win-Offline'])
      expect(results.size).toBe(2)
      for (const result of results.values()) {
        expect(result.status).toBe('unknown')
        expect(result.source).toBe('windows')
        expect(['windows-probe-failed', 'probe-timeout']).toContain(result.reason)
      }
    }
  })

  it('CIM 非离线异常映射 error，其余离线标志映射 offline', async () => {
    const records = [
      { Name: 'Status7', WorkOffline: false, PrinterStatus: 7, ExtendedPrinterStatus: 3, PrinterState: 0, PortName: 'USB001' },
      { Name: 'Extended11', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 11, PrinterState: 0, PortName: 'USB001' },
      { Name: 'State8', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 3, PrinterState: 8, PortName: 'USB001' },
      { Name: 'Paused', WorkOffline: false, PrinterStatus: 8, ExtendedPrinterStatus: 3, PrinterState: 0, PortName: 'USB001' },
    ]
    const probe = createPrinterProbe({ platform: 'win32', runCommand: windowsRunCommand(records) })
    const results = await probe.probeMany(records.map(item => item.Name))
    expect(results.get('Status7')?.status).toBe('offline')
    expect(results.get('Extended11')?.status).toBe('offline')
    expect(results.get('State8')?.status).toBe('offline')
    expect(results.get('Paused')?.status).toBe('error')
  })

  it('Windows WMI 状态按枚举映射，不用 winspool 位掩码误判', async () => {
    const records = [
      { Name: 'State8Offline', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 3, PrinterState: 8, PortName: 'USB001' },
      { Name: 'State13NotAvailable', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 3, PrinterState: 13, PortName: 'USB001' },
      { Name: 'State24ServerUnknown', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 3, PrinterState: 24, PortName: 'USB001' },
      { Name: 'State11Printing', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 3, PrinterState: 11, PortName: 'USB001' },
      { Name: 'State10Busy', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 3, PrinterState: 10, PortName: 'USB001' },
      { Name: 'State2Error', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 3, PrinterState: 2, PortName: 'USB001' },
      { Name: 'State3PendingDeletion', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 3, PrinterState: 3, PortName: 'USB001' },
      { Name: 'State0x80UnknownEnum', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 3, PrinterState: 0x80, PortName: 'USB001' },
      { Name: 'Extended7Offline', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 7, PrinterState: 0, PortName: 'USB001' },
      { Name: 'Extended8Paused', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 8, PrinterState: 0, PortName: 'USB001' },
      { Name: 'Extended9Error', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 9, PrinterState: 0, PortName: 'USB001' },
      { Name: 'Extended12Waiting', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 12, PrinterState: 0, PortName: 'USB001' },
      { Name: 'Extended16PendingDeletion', WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 16, PrinterState: 0, PortName: 'USB001' },
      { Name: 'Status6StoppedPrinting', WorkOffline: false, PrinterStatus: 6, ExtendedPrinterStatus: 3, PrinterState: 0, PortName: 'USB001' },
    ]
    const probe = createPrinterProbe({ platform: 'win32', runCommand: windowsRunCommand(records) })
    const results = await probe.probeMany(records.map(item => item.Name))
    expect(results.get('State8Offline')?.status).toBe('offline')
    expect(results.get('State13NotAvailable')?.status).toBe('offline')
    expect(results.get('State24ServerUnknown')?.status).toBe('offline')
    expect(results.get('State11Printing')?.status).toBe('printing')
    expect(results.get('State11Printing')?.status).not.toBe('offline')
    expect(results.get('State10Busy')?.status).not.toBe('offline')
    expect(results.get('State10Busy')?.status).not.toBe('error')
    expect(results.get('State2Error')?.status).toBe('error')
    expect(results.get('State2Error')?.status).not.toBe('offline')
    expect(results.get('State3PendingDeletion')?.status).toBe('error')
    expect(results.get('State0x80UnknownEnum')?.status).not.toBe('offline')
    expect(results.get('Extended7Offline')?.status).toBe('offline')
    expect(results.get('Extended8Paused')?.status).toBe('error')
    expect(results.get('Extended9Error')?.status).toBe('error')
    expect(results.get('Extended12Waiting')?.status).not.toBe('error')
    expect(results.get('Extended12Waiting')?.status).not.toBe('offline')
    expect(results.get('Extended16PendingDeletion')?.status).toBe('error')
    expect(results.get('Status6StoppedPrinting')?.status).toBe('error')
  })
})

function cupsPrinter(partial: Partial<CupsPrinterAttributes> & { name: string }): CupsPrinterAttributes {
  return {
    state: 3,
    stateReasons: ['none'],
    acceptingJobs: true,
    ...partial,
  }
}

describe('createPrinterProbe macOS/Linux CUPS', () => {
  it('按名称、info 与规范化形式匹配并映射状态', async () => {
    const queryCups = vi.fn(async () => [
      cupsPrinter({
        name: 'HP_OfficeJet_Pro_8020_series',
        info: 'HP OfficeJet Pro 8020 series',
        deviceUri: 'usb://HP/OfficeJet',
      }),
      cupsPrinter({ name: 'Stopped', state: 5, stateReasons: ['paused', 'media-empty'], acceptingJobs: false }),
      cupsPrinter({ name: 'Printing', state: 4 }),
    ])
    const probe = createPrinterProbe({ platform: 'darwin', queryCups })
    const results = await probe.probeMany([
      'HP OfficeJet Pro 8020 series',
      'Stopped',
      'Printing',
      'MissingPrinter',
    ])
    expect(results.get('HP OfficeJet Pro 8020 series')?.status).toBe('idle')
    expect(results.get('Stopped')?.status).toBe('error')
    expect(results.get('Stopped')?.status).not.toBe('offline')
    expect(results.get('Printing')?.status).toBe('printing')
    expect(results.get('MissingPrinter')?.status).toBe('unknown')
    expect(results.get('MissingPrinter')?.reason).toBe('printer-not-found')
  })

  it('无明确 offline 原因但 acceptingJobs 为 false 时判 error 而非 offline', async () => {
    const queryCups = vi.fn(async () => [
      cupsPrinter({ name: 'NotAccepting', state: 3, stateReasons: ['none'], acceptingJobs: false, deviceUri: 'usb://HP/A' }),
    ])
    const probe = createPrinterProbe({ platform: 'darwin', queryCups })
    const results = await probe.probeMany(['NotAccepting'])
    expect(results.get('NotAccepting')?.status).toBe('error')
    expect(results.get('NotAccepting')?.status).not.toBe('offline')
    expect(results.get('NotAccepting')?.reason).toBe('cups-not-accepting-jobs')
  })

  it('printer-info 精确匹配', async () => {
    const queryCups = vi.fn(async () => [cupsPrinter({ name: 'queue-1', info: '前台打印机' })])
    const probe = createPrinterProbe({ platform: 'linux', queryCups })
    const results = await probe.probeMany(['前台打印机'])
    expect(results.get('前台打印机')?.status).toBe('idle')
  })

  it('offline-report 离线原因判 offline', async () => {
    const queryCups = vi.fn(async () => [
      cupsPrinter({ name: 'A', state: 5, stateReasons: ['offline-report'], deviceUri: 'usb://HP/A' }),
    ])
    const probe = createPrinterProbe({ platform: 'darwin', queryCups })
    const results = await probe.probeMany(['A'])
    expect(results.get('A')?.status).toBe('offline')
    expect(results.get('A')?.source).toBe('cups')
    expect(results.get('A')?.reason).toBe('cups-offline-report')
  })

  it('各类网络 device-uri 按协议缺省端口做 TCP 探测，不可达判 offline', async () => {
    const cases: Array<[string, string, number]> = [
      ['ipp://192.168.1.1', 'ipp', 631],
      ['ipps://192.168.1.2', 'ipps', 631],
      ['socket://192.168.1.3', 'socket', 9100],
      ['http://192.168.1.4', 'http', 80],
      ['https://192.168.1.5', 'https', 443],
      ['lpd://192.168.1.6', 'lpd', 515],
      ['smb://192.168.1.7', 'smb', 445],
    ]
    const tcpConnect = vi.fn(async () => 'unreachable' as const)
    for (const [uri, , port] of cases) {
      const queryCups = vi.fn(async () => [cupsPrinter({ name: 'Net', deviceUri: uri })])
      const probe = createPrinterProbe({ platform: 'darwin', queryCups, tcpConnect })
      const results = await probe.probeMany(['Net'])
      expect(results.get('Net')?.status).toBe('offline')
      expect(results.get('Net')?.source).toBe('tcp')
      expect(results.get('Net')?.reason).toBe('network-unreachable')
      expect(tcpConnect).toHaveBeenLastCalledWith({ host: uri.match(/\d+\.\d+\.\d+\.\d+/)?.[0], port }, 800)
      void port
    }
  })

  it('TCP unresolved 降级 unknown', async () => {
    const queryCups = vi.fn(async () => [cupsPrinter({ name: 'Net', deviceUri: 'socket://printer.local' })])
    const tcpConnect = vi.fn(async () => 'unresolved' as const)
    const probe = createPrinterProbe({ platform: 'darwin', queryCups, tcpConnect })
    const results = await probe.probeMany(['Net'])
    expect(results.get('Net')?.status).toBe('unknown')
    expect(results.get('Net')?.reason).toBe('tcp-unresolved')
  })

  it('USB 与虚拟 URI 只采信 CUPS 状态，不调用 tcpConnect', async () => {
    const queryCups = vi.fn(async () => [
      cupsPrinter({ name: 'Usb', deviceUri: 'usb://HP/LaserJet' }),
      cupsPrinter({ name: 'Pdf', deviceUri: 'pdfwriter:/' }),
    ])
    const tcpConnect = vi.fn(async () => 'unreachable' as const)
    const probe = createPrinterProbe({ platform: 'darwin', queryCups, tcpConnect })
    const results = await probe.probeMany(['Usb', 'Pdf'])
    expect(results.get('Usb')?.status).toBe('idle')
    expect(results.get('Pdf')?.status).toBe('idle')
    expect(tcpConnect).not.toHaveBeenCalled()
  })

  it('dnssd 解析成功后做 TCP 探测，解析失败降级 unknown', async () => {
    const uri = 'dnssd://HP%20OfficeJet..._ipps._tcp.local./?uuid=1'
    const queryCups = vi.fn(async () => [cupsPrinter({ name: 'DnsSd', deviceUri: uri })])
    const tcpConnect = vi.fn(async () => 'unreachable' as const)
    const resolveDnssd = vi.fn(async () => 'ipp://192.168.1.50:631/ipp/print')
    const probe = createPrinterProbe({ platform: 'darwin', queryCups, tcpConnect, resolveDnssd })
    const results = await probe.probeMany(['DnsSd'])
    expect(resolveDnssd).toHaveBeenCalled()
    expect(tcpConnect).toHaveBeenCalledWith({ host: '192.168.1.50', port: 631 }, 800)
    expect(results.get('DnsSd')?.status).toBe('offline')

    const unresolvedProbe = createPrinterProbe({
      platform: 'darwin',
      queryCups,
      tcpConnect,
      resolveDnssd: vi.fn(async () => null),
    })
    const unresolved = await unresolvedProbe.probeMany(['DnsSd'])
    expect(unresolved.get('DnsSd')?.status).toBe('unknown')
    expect(unresolved.get('DnsSd')?.reason).toBe('dnssd-unresolved')
  })

  it('CUPS 不可用全部返回 unknown 且不抛错', async () => {
    const queryCups = vi.fn(async () => {
      throw new Error('ECONNREFUSED')
    })
    const probe = createPrinterProbe({ platform: 'darwin', queryCups })
    const results = await probe.probeMany(['A', 'B'])
    expect(results.size).toBe(2)
    for (const result of results.values()) {
      expect(result.status).toBe('unknown')
      expect(result.source).toBe('cups')
      expect(result.reason).toBe('cups-unavailable')
    }
  })

  it('总超时内未完成探活降级 probe-timeout 且不抛错', async () => {
    const queryCups = vi.fn(() => new Promise<CupsPrinterAttributes[]>(() => {}))
    const probe = createPrinterProbe({ platform: 'darwin', queryCups, timeoutMs: 20 })
    const start = Date.now()
    const results = await probe.probeMany(['A'])
    expect(Date.now() - start).toBeLessThan(500)
    expect(results.get('A')?.status).toBe('unknown')
    expect(results.get('A')?.reason).toBe('probe-timeout')
  })

  it('不支持的平台返回 unknown', async () => {
    const probe = createPrinterProbe({ platform: 'aix' })
    const results = await probe.probeMany(['A'])
    expect(results.get('A')?.status).toBe('unknown')
    expect(results.get('A')?.reason).toBe('unsupported-platform')
  })
})
