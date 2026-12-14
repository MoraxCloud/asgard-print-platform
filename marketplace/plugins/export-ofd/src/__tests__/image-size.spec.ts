import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readImagePixelSize } from '../image-size.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')

describe('readImagePixelSize', () => {
  it('读取 PNG 尺寸（IHDR）', () => {
    const bytes = new Uint8Array(readFileSync(resolve(REPO_ROOT, '.agents/plugins/superpowers/assets/app-icon.png')))
    const size = readImagePixelSize(bytes, 'png')
    expect(size && size.width > 0 && size.height > 0).toBe(true)
  })

  it('读取 JPEG 尺寸（SOF 段）', () => {
    const bytes = new Uint8Array(readFileSync(resolve(REPO_ROOT, 'docs/images/alipay.jpg')))
    const size = readImagePixelSize(bytes, 'jpeg')
    expect(size && size.width > 0 && size.height > 0).toBe(true)
  })

  it('非法字节返回 undefined', () => {
    expect(readImagePixelSize(new Uint8Array([1, 2, 3]), 'png')).toBeUndefined()
    expect(readImagePixelSize(new Uint8Array([1, 2, 3]), 'jpeg')).toBeUndefined()
  })
})
