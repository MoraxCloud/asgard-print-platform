/** 图片像素尺寸；用于出纸端按 object-fit 计算绘制矩形。 */
export interface ImagePixelSize {
  width: number
  height: number
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47]

/** JPEG 中携带尺寸的 SOF 段（排除 DHT/JPG/DAC 等非 SOF 的 C 段） */
const JPEG_SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

/**
 * 从图片字节读取像素尺寸：PNG 读 IHDR，JPEG 扫描 SOF 段。
 * 字节不足或格式不符时返回 undefined，由调用方退化为铺满。
 */
export function readImagePixelSize(bytes: Uint8Array, format: 'png' | 'jpeg'): ImagePixelSize | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (format === 'png') {
    if (bytes.length < 24 || !PNG_SIGNATURE.every((v, i) => bytes[i] === v)) return undefined
    return { width: view.getUint32(16), height: view.getUint32(20) }
  }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined
  let offset = 2
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1
      continue
    }
    const marker = bytes[offset + 1]!
    // 填充字节（连续多个 FF）与无长度的独立标记
    if (marker === 0xff) {
      offset += 1
      continue
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      offset += 2
      continue
    }
    const segmentLength = view.getUint16(offset + 2)
    if (segmentLength < 2) return undefined
    if (JPEG_SOF_MARKERS.has(marker)) {
      if (offset + 9 > bytes.length) return undefined
      return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) }
    }
    offset += 2 + segmentLength
  }
  return undefined
}
