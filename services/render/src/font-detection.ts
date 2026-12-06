// 服务端本机字体探测：fontconfig 的 fc-list 是唯一来源，失败一律视为未安装（保留 URL 字体）。
import { execFile } from 'node:child_process'
import { normalizeFontQuery } from '@worm-print-platform/core'

let cached: Promise<readonly string[]> | undefined
/** 最新一次探测的成功结果：fresh 失败时回退到它，避免查询接口清空渲染路径的可用字体 */
let lastSuccess: readonly string[] | undefined
let probeGeneration = 0

export interface DetectInstalledFontOptions {
  /** true 时跳过进程缓存，重新执行 fc-list 并把结果写回缓存；失败不覆盖此前成功结果 */
  fresh?: boolean
}

/** 进程级缓存：字体清单不会在请求间变化，避免每个请求都起子进程；fresh 用于运行期新增字体后的主动刷新 */
export function detectInstalledFontFamilies(
  options: DetectInstalledFontOptions = {},
): Promise<readonly string[]> {
  if (!options.fresh && cached) return cached

  const generation = ++probeGeneration
  let resolveProbe!: (families: readonly string[]) => void
  const probe = new Promise<readonly string[]>(resolve => {
    resolveProbe = resolve
  })
  cached = probe

  execFile('fc-list', ['--format=%{family}\n'], { maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
    if (err) {
      if (generation === probeGeneration) {
        cached = lastSuccess ? Promise.resolve(lastSuccess) : Promise.resolve([])
      }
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
    if (generation === probeGeneration) {
      lastSuccess = families
      cached = Promise.resolve(families)
    }
    resolveProbe(families)
  })

  return probe
}
