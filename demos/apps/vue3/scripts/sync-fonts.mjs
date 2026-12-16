import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const demoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceDir = resolve(demoRoot, '../../assets/fonts')
const targetDir = join(demoRoot, 'public/fonts')
const fonts = readdirSync(sourceDir).filter(name => name.toLowerCase().endsWith('.ttf'))

if (fonts.length === 0) throw new Error(`示例字体目录为空：${sourceDir}`)

mkdirSync(targetDir, { recursive: true })
let copied = 0
for (const name of fonts) {
  const source = join(sourceDir, name)
  const target = join(targetDir, name)
  const sourceStat = statSync(source)
  if (existsSync(target)) {
    const targetStat = statSync(target)
    if (targetStat.size === sourceStat.size && targetStat.mtimeMs >= sourceStat.mtimeMs) continue
  }
  copyFileSync(source, target)
  copied++
}

console.log(`[sync-fonts] 示例字体已就绪：${fonts.length} 个文件，本次复制 ${copied} 个`)
