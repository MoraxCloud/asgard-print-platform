// 打印机探活共享类型与展示文案（主进程与设置页渲染进程共用，不引入 Node/Electron 模块）。
export type PrinterProbeStatus = 'idle' | 'printing' | 'offline' | 'error' | 'unknown'

export interface JobProbeRecord {
  status: PrinterProbeStatus
  source?: string
  reason?: string
  detail?: string
}

const STATUS_LABELS: Record<PrinterProbeStatus, string> = {
  idle: '正常',
  printing: '正常',
  offline: '未连接',
  error: '异常',
  unknown: '未知',
}

export function printerProbeLabel(status?: PrinterProbeStatus | string): string {
  if (status === 'idle' || status === 'printing' || status === 'offline' || status === 'error' || status === 'unknown') {
    return STATUS_LABELS[status]
  }
  return '—'
}

export function printerProbeTitle(probe?: JobProbeRecord): string {
  if (!probe) return '—'
  const parts = [probe.source, probe.reason, probe.detail].filter((part): part is string => !!part)
  return parts.length > 0 ? parts.join(' · ') : '—'
}
