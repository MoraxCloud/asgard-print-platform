import { describe, it, expect } from 'vitest'
import { printerProbeLabel, printerProbeTitle } from './printer-probe.js'

describe('printerProbeLabel', () => {
  it('映射探活状态为设置页任务历史文案', () => {
    expect(printerProbeLabel('idle')).toBe('正常')
    expect(printerProbeLabel('printing')).toBe('正常')
    expect(printerProbeLabel('offline')).toBe('未连接')
    expect(printerProbeLabel('error')).toBe('异常')
    expect(printerProbeLabel('unknown')).toBe('未知')
    expect(printerProbeLabel(undefined)).toBe('—')
  })

  it('旧记录或非标准状态显示为占位符', () => {
    expect(printerProbeLabel('')).toBe('—')
    expect(printerProbeLabel('online')).toBe('—')
  })
})

describe('printerProbeTitle', () => {
  it('组合来源、原因与详情作为悬浮提示', () => {
    expect(
      printerProbeTitle({ status: 'offline', source: 'cups', reason: 'cups-offline-report', detail: 'stopped' }),
    ).toBe('cups · cups-offline-report · stopped')
  })

  it('无探活记录时显示占位符', () => {
    expect(printerProbeTitle(undefined)).toBe('—')
  })

  it('仅展示存在的字段', () => {
    expect(printerProbeTitle({ status: 'offline', reason: 'network-unreachable' })).toBe('network-unreachable')
    expect(printerProbeTitle({ status: 'idle' })).toBe('—')
  })
})
