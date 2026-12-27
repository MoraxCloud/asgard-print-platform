import { describe, it, expect, vi } from 'vitest'
import {
  PrinterService,
  describePrinterStatus,
  normalizePrinters,
} from './printer-service.js'
import type { PrinterProbe, PrinterProbeResult } from './printer-probe.js'

const RAW = [
  { name: '针式-发票', isDefault: false, status: 0 },
  { name: '热敏-80', isDefault: true, status: 0 },
]

describe('describePrinterStatus', () => {
  it('非 Windows 平台只区分 idle 与 unknown', () => {
    expect(describePrinterStatus(0, 'darwin')).toBe('idle')
    expect(describePrinterStatus(0, 'linux')).toBe('idle')
    expect(describePrinterStatus(99, 'darwin')).toBe('unknown')
  })

  it('Windows 按位掩码识别 offline/error/printing/idle', () => {
    // PRINTER_STATUS_ERROR = 0x2，OFFLINE = 0x80，PRINTING = 0x400
    expect(describePrinterStatus(0x00000002, 'win32')).toBe('error')
    expect(describePrinterStatus(0x00000080, 'win32')).toBe('offline')
    expect(describePrinterStatus(0x00000400, 'win32')).toBe('printing')
    expect(describePrinterStatus(0, 'win32')).toBe('idle')
  })
})

describe('normalizePrinters', () => {
  it('映射为协议 PrinterInfo（名称/默认/状态字符串）', () => {
    expect(normalizePrinters(RAW, 'darwin')).toEqual([
      { name: '针式-发票', isDefault: false, status: 'idle' },
      { name: '热敏-80', isDefault: true, status: 'idle' },
    ])
  })
})

describe('PrinterService.resolve', () => {
  it('未指定打印机时返回系统默认', async () => {
    const svc = new PrinterService(async () => RAW)
    expect(await svc.resolve()).toEqual({ name: '热敏-80', isDefault: true })
  })

  it('指定名称精确匹配', async () => {
    const svc = new PrinterService(async () => RAW)
    expect(await svc.resolve('针式-发票')).toEqual({ name: '针式-发票', isDefault: false })
  })

  it('指定的打印机不存在时抛 PRINTER_NOT_FOUND', async () => {
    const svc = new PrinterService(async () => RAW)
    await expect(svc.resolve('不存在')).rejects.toMatchObject({ code: 'PRINTER_NOT_FOUND' })
  })

  it('无默认打印机且未指定名称时抛 PRINTER_NOT_FOUND', async () => {
    const svc = new PrinterService(async () => [{ name: 'A', status: 0 }])
    await expect(svc.resolve()).rejects.toMatchObject({ code: 'PRINTER_NOT_FOUND' })
  })
})

function probeResult(name: string, status: PrinterProbeResult['status']): PrinterProbeResult {
  return { name, status, source: 'cups', reason: 'test' }
}

describe('PrinterService.list 探活合并', () => {
  const RAW_WITH_STATUS = [
    { name: 'A', isDefault: false, status: 0 },
    { name: 'B', isDefault: false, status: 0 },
    { name: 'C', isDefault: true, status: 0x80 },
    { name: 'D', isDefault: false, status: 0 },
    { name: 'E', isDefault: false, status: 0 },
    { name: 'F', isDefault: false, status: 0 },
  ]

  it('一次探活全部名称，并按策略合并状态与保留默认标记', async () => {
    const probeMany = vi.fn(async (names: readonly string[]) => {
      const statuses: Record<string, PrinterProbeResult['status']> = {
        A: 'offline',
        B: 'idle',
        C: 'unknown',
        D: 'unknown',
        E: 'error',
        F: 'printing',
      }
      return new Map(names.map(name => [name, probeResult(name, statuses[name] ?? 'unknown')]))
    })
    const prober: PrinterProbe = { probeMany }
    const svc = new PrinterService(async () => RAW_WITH_STATUS, prober, 'win32')
    expect(await svc.list()).toEqual([
      { name: 'A', isDefault: false, status: 'offline' },
      { name: 'B', isDefault: false, status: 'idle' },
      { name: 'C', isDefault: true, status: 'offline' },
      { name: 'D', isDefault: false, status: 'unknown' },
      { name: 'E', isDefault: false, status: 'error' },
      { name: 'F', isDefault: false, status: 'printing' },
    ])
    expect(probeMany).toHaveBeenCalledTimes(1)
    expect(probeMany).toHaveBeenCalledWith(RAW_WITH_STATUS.map(item => item.name))
  })

  it('探活结果缺项时按基线判定：idle 降级 unknown，显式 offline 保留', async () => {
    const prober: PrinterProbe = {
      probeMany: vi.fn(async (names: readonly string[]) => {
        const map = new Map<string, PrinterProbeResult>()
        for (const name of names) {
          if (name === 'C') map.set(name, probeResult(name, 'unknown'))
        }
        return map
      }),
    }
    const svc = new PrinterService(async () => RAW_WITH_STATUS, prober, 'win32')
    const list = await svc.list()
    expect(list.find(item => item.name === 'A')?.status).toBe('unknown')
    expect(list.find(item => item.name === 'C')?.status).toBe('offline')
  })
})

describe('PrinterService.probePrinter', () => {
  it('调用 probeMany 单台探活并返回结果', async () => {
    const result = probeResult('A', 'offline')
    const probeMany = vi.fn(async () => new Map([['A', result]]))
    const svc = new PrinterService(async () => RAW, { probeMany })
    expect(await svc.probePrinter('A')).toEqual(result)
    expect(probeMany).toHaveBeenCalledWith(['A'])
  })

  it('探活结果缺项时返回 probe-result-missing 的 unknown', async () => {
    const svc = new PrinterService(async () => RAW, {
      probeMany: vi.fn(async () => new Map<string, PrinterProbeResult>()),
    })
    expect(await svc.probePrinter('A')).toEqual({
      name: 'A',
      status: 'unknown',
      source: 'fallback',
      reason: 'probe-result-missing',
    })
  })
})
