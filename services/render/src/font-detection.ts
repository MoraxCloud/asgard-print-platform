// 服务端本机字体探测：fontconfig 的 fc-list 是唯一来源，失败一律视为未安装（保留 URL 字体）。
import { execFile } from 'node:child_process'
import { normalizeFontQuery } from '@worm-print-platform/core'

let cached: Promise<readonly string[]> | undefined

export interface DetectInstalledFontOptions {
  /** true 时跳过进程缓存，重新执行 fc-list 并把结果写回缓存 */
  fresh?: boolean
}

/** 进程级缓存：字体清单不会在请求间变化，避免每个请求都起子进程；fresh 用于运行期新增字体后的主动刷新 */
export function detectInstalledFontFamilies(
  options: DetectInstalledFontOptions = {},
): Promise<readonly string[]> {
  if (!options.fresh && cached) return cached
  cached = new Promise(resolve => {
    execFile('fc-list', ['--format=%{family}\n'], { maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      if (err) {
        resolve([])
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
      resolve(families)
    })
  })
  return cached
}
