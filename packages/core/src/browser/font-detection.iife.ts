// 注入用产物：Electron 主进程把本文件注入隐藏窗口后，用 __wormFontDetection 探测本机字体。
import { detectInstalledFontFamilies } from './font-detection.js'

;(globalThis as any).__wormFontDetection = { detectInstalledFontFamilies, version: '1' }
