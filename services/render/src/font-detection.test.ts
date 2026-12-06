import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('node:child_process', () => ({ execFile: vi.fn() }))

type Callback = (err: Error | null, stdout: string, stderr: string) => void

beforeEach(() => {
  // 探测结果进程级缓存，每个用例重新加载模块以拿到独立缓存
  vi.resetModules()
})

async function loadWithExecFile(stdout: string, err: Error | null = null) {
  const cp = await import('node:child_process')
  vi.mocked(cp.execFile).mockImplementation(((_cmd: unknown, _args: unknown, _opts: unknown, cb: Callback) =>
    cb(err, stdout, '')) as never)
  return await import('./font-detection.js')
}

describe('detectInstalledFontFamilies', () => {
  it('解析 fc-list 输出并按 normalizeFontQuery 口径去重', async () => {
    const { detectInstalledFontFamilies } = await loadWithExecFile('Ma Shan Zheng,Sans\nNoto Sans CJK SC\nma shanzheng\n')
    expect(await detectInstalledFontFamilies()).toEqual(['Ma Shan Zheng', 'Sans', 'Noto Sans CJK SC'])
  })

  it('fc-list 失败时返回空数组（全部保留 URL）', async () => {
    const { detectInstalledFontFamilies } = await loadWithExecFile('', new Error('ENOENT'))
    expect(await detectInstalledFontFamilies()).toEqual([])
  })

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

  it('fresh 失败时保留此前的成功缓存，本次仍返回空数组', async () => {
    const cp = await import('node:child_process')
    const { detectInstalledFontFamilies } = await loadWithExecFile('Old Font\n')
    expect(await detectInstalledFontFamilies()).toEqual(['Old Font'])

    vi.mocked(cp.execFile).mockImplementation(((_cmd: unknown, _args: unknown, _opts: unknown, cb: Callback) =>
      cb(new Error('EIO'), '', '')) as never)

    expect(await detectInstalledFontFamilies({ fresh: true })).toEqual([])
    expect(await detectInstalledFontFamilies()).toEqual(['Old Font'])
  })

  it('乱序完成时只认最新探测的成功结果', async () => {
    const cp = await import('node:child_process')
    const callbacks: Callback[] = []
    vi.mocked(cp.execFile).mockImplementation(((_cmd: unknown, _args: unknown, _opts: unknown, cb: Callback) => {
      callbacks.push(cb)
    }) as never)
    const { detectInstalledFontFamilies } = await import('./font-detection.js')

    const first = detectInstalledFontFamilies({ fresh: true })
    const second = detectInstalledFontFamilies({ fresh: true })
    callbacks[1](null, 'New Font\n', '')
    expect(await second).toEqual(['New Font'])
    callbacks[0](null, 'Old Font\n', '')
    expect(await first).toEqual(['Old Font'])
    expect(await detectInstalledFontFamilies()).toEqual(['New Font'])

    const third = detectInstalledFontFamilies({ fresh: true })
    callbacks[2](new Error('EIO'), '', '')
    expect(await third).toEqual([])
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
})
