import assert from 'node:assert/strict'
import test from 'node:test'
import { PNG } from 'pngjs'
import { comparePagePng } from './a7.mjs'

function pageWithRect(width, height, rect) {
  const png = new PNG({ width, height })
  png.data.fill(255)
  for (let y = rect.y; y < rect.y + rect.height; y++) {
    for (let x = rect.x; x < rect.x + rect.width; x++) {
      const idx = (y * width + x) * 4
      png.data[idx] = 0
      png.data[idx + 1] = 0
      png.data[idx + 2] = 0
    }
  }
  return PNG.sync.write(png)
}

test('宽元素的偏移超过 5mm 时必须判红', () => {
  const baseline = pageWithRect(100, 50, { x: 10, y: 20, width: 70, height: 2 })
  const artifact = pageWithRect(100, 50, { x: 10, y: 23, width: 70, height: 2 })

  const result = comparePagePng(baseline, artifact, { dpi: 10, tolerance: 20, blobRadius: 3 })

  assert.equal(result.diffPixels > 0, true)
  assert.equal(result.wideBlobs, 1)
  assert.equal(result.offsetViolations, 1)
  assert.equal(result.verdict, 'offsets')
})
