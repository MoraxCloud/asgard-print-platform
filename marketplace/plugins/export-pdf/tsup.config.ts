import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  target: 'es2020',
  external: ['@worm-print-platform/core', '@worm-print-platform/core/browser', 'pdf-lib', '@pdf-lib/fontkit'],
})
