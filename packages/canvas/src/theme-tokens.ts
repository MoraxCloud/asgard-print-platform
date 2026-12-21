/**
 * 画布保真令牌：换肤只影响设计器外壳，纸张、画布背景、标尺、手柄与纸张阴影保持原值。
 * 暗色外壳预设已迁到由 core/src/styles/theme.css 派生的 dark-theme-tokens.ts。
 */
import type { PrintDesignerThemeToken } from './host-contract'

/** 暗色模式下保持浅色原值的令牌（画布区 / 非颜色项），刻意不写入行内覆盖 */
export const CANVAS_UNCHANGED_TOKENS = [
  '--pd-canvas-bg', '--pd-paper', '--pd-handle', '--pd-ruler',
  '--pd-ruler-bg', '--pd-ruler-cursor', '--pd-shadow-paper', '--pd-radius',
] as const satisfies readonly PrintDesignerThemeToken[]
