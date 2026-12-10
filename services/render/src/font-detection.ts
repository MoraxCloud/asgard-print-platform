// 服务端本机字体探测：fontconfig 的 fc-list 是唯一来源，失败一律视为未安装（保留 URL 字体）。
import { execFile } from 'node:child_process'
import { normalizeFontQuery } from '@worm-print-platform/core'

let cached: Promise<readonly string[]> | undefined

/** 进程级缓存：字体清单不会在请求间变化，避免每次渲染都起子进程。 */
export function detectInstalledFontFamilies(): Promise<readonly string[]> {
  if (cached) return cached

  let resolveProbe!: (families: readonly string[]) => void
  const probe = new Promise<readonly string[]>(resolve => {
    resolveProbe = resolve
  })
  cached = probe

  execFile('fc-list', ['--format=%{family}\n'], { maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
    if (err) {
      cached = Promise.resolve([])
      resolveProbe([])
      return
    }
    const families: string[] = []
    const seen = new Set<string>()
    for (const chunk of stdout.split(/[\n,]/)) {
      const family = chunk.trim()
      if (!family) continue
      const key = normalizeFontQuery(family)
      if (!key || seen.has(key)) continue
      seen.add(key)
      families.push(family)
    }
    cached = Promise.resolve(families)
    resolveProbe(families)
  })

  return probe
}
