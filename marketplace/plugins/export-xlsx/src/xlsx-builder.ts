import { strToU8, zipSync, type Zippable } from 'fflate'
import type { XlsxSheetModel } from './types.js'

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export function escapeXml(raw: string): string {
  return String(raw)
    // 移除 XML 1.0 非法控制字符（保留 \t \n \r）
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** 将 0-based 列下标转换为 Excel 列名（0 -> A, 25 -> Z, 26 -> AA） */
export function colIndexToLetter(index: number): string {
  let n = index + 1
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

/** 净化并去重工作表名称（遵循 Excel 规则：禁 : \ / ? * [ ]，长度 ≤ 31） */
export function sanitizeSheetName(raw: string, usedNames: Set<string>): { name: string; changed: boolean } {
  const cleaned = (raw || 'Sheet')
    .replace(/[:\\/?*\[\]]/g, '_')
    .replace(/^'+|'+$/g, '')
    .trim() || 'Sheet'
  let base = cleaned.slice(0, 31)
  let candidate = base
  let seq = 2
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = `_${seq++}`
    candidate = base.slice(0, Math.max(1, 31 - suffix.length)) + suffix
  }
  usedNames.add(candidate.toLowerCase())
  return { name: candidate, changed: candidate !== raw }
}

/** 估算字符串在 Excel 中的字符显示宽度（CJK 全角计 2，ASCII 计 1） */
function estimateDisplayWidth(val: string | number): number {
  const s = String(val)
  const lines = s.split(/\r?\n/)
  let maxLen = 0
  for (const line of lines) {
    let w = 0
    for (const ch of Array.from(line)) {
      const cp = ch.codePointAt(0) ?? 0
      w += cp > 0x2e7f ? 2 : 1
    }
    if (w > maxLen) maxLen = w
  }
  return maxLen
}

function buildStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><name val="Arial"/></font>
    <font><b/><sz val="10"/><name val="Arial"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF0F3F8"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD0D7DE"/></left>
      <right style="thin"><color rgb="FFD0D7DE"/></right>
      <top style="thin"><color rgb="FFD0D7DE"/></top>
      <bottom style="thin"><color rgb="FFD0D7DE"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`
}

function buildWorksheetXml(sheet: XlsxSheetModel): string {
  const occupied = new Set<string>()
  const merges: string[] = []
  const colWidths = new Map<number, number>()
  const rowXmls: string[] = []

  for (let r = 0; r < sheet.rows.length; r++) {
    const row = sheet.rows[r]!
    const rowNum = r + 1
    const cellXmls: string[] = []

    for (let c = 0; c < row.cells.length; c++) {
      const cell = row.cells[c]
      if (!cell) continue
      const key = `${r}:${c}`
      if (occupied.has(key)) continue

      const colspan = Math.max(1, Math.floor(cell.colspan ?? 1))
      const rowspan = Math.max(1, Math.floor(cell.rowspan ?? 1))

      // 冲突防线：校验合并区域内是否全空闲，避免生成非法重叠 <mergeCell>
      let safeColspan = colspan
      let safeRowspan = rowspan
      if (colspan > 1 || rowspan > 1) {
        let conflict = false
        for (let dr = 0; dr < rowspan && !conflict; dr++) {
          for (let dc = 0; dc < colspan; dc++) {
            if (occupied.has(`${r + dr}:${c + dc}`)) {
              conflict = true
              break
            }
          }
        }
        if (conflict) {
          safeColspan = 1
          safeRowspan = 1
        } else {
          for (let dr = 0; dr < safeRowspan; dr++) {
            for (let dc = 0; dc < safeColspan; dc++) {
              occupied.add(`${r + dr}:${c + dc}`)
            }
          }
          const startRef = `${colIndexToLetter(c)}${rowNum}`
          const endRef = `${colIndexToLetter(c + safeColspan - 1)}${rowNum + safeRowspan - 1}`
          merges.push(`<mergeCell ref="${startRef}:${endRef}"/>`)
        }
      } else {
        occupied.add(key)
      }

      // 仅用非跨列单元格估算自动列宽，避免超长标题把第一列撑得过宽
      if (safeColspan === 1) {
        const w = Math.min(50, Math.max(8, estimateDisplayWidth(cell.value) + 3))
        colWidths.set(c, Math.max(colWidths.get(c) ?? 8, w))
      }

      const ref = `${colIndexToLetter(c)}${rowNum}`
      if (typeof cell.value === 'number' && Number.isFinite(cell.value)) {
        cellXmls.push(`<c r="${ref}" s="${cell.style}" t="n"><v>${cell.value}</v></c>`)
      } else {
        const str = String(cell.value ?? '')
        cellXmls.push(`<c r="${ref}" s="${cell.style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(str)}</t></is></c>`)
      }
    }

    if (cellXmls.length > 0) {
      rowXmls.push(`    <row r="${rowNum}">${cellXmls.join('')}</row>`)
    }
  }

  let colsXml = ''
  if (colWidths.size > 0) {
    const sorted = [...colWidths.entries()].sort((a, b) => a[0] - b[0])
    const items = sorted
      .map(([idx, w]) => `    <col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`)
      .join('\n')
    colsXml = `\n  <cols>\n${items}\n  </cols>`
  }

  const mergeXml = merges.length > 0
    ? `\n  <mergeCells count="${merges.length}">\n    ${merges.join('\n    ')}\n  </mergeCells>`
    : ''

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${colsXml}
  <sheetData>
${rowXmls.join('\n')}
  </sheetData>${mergeXml}
</worksheet>`
}

/** 将结构化 Sheet 模型打包为标准 ECMA-376 .xlsx 字节流与 Blob */
export function buildXlsxArchive(
  sheets: readonly XlsxSheetModel[],
  meta: { creator?: string } = {},
): { bytes: Uint8Array; blob: Blob } {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [] }]
  const files: Zippable = {}

  const sheetOverrides = safeSheets
    .map((_, i) => `  <Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    .join('\n')

  files['[Content_Types].xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
${sheetOverrides}
</Types>`)

  files['_rels/.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`)

  const nowIso = new Date().toISOString()
  files['docProps/core.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:creator>${escapeXml(meta.creator || 'worm-print-platform')}</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
</cp:coreProperties>`)

  const sheetTags = safeSheets
    .map((s, i) => `    <sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('\n')

  files['xl/workbook.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${sheetTags}
  </sheets>
</workbook>`)

  const wbRels = safeSheets
    .map((_, i) => `  <Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
    .join('\n')

  files['xl/_rels/workbook.xml.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${wbRels}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`)

  files['xl/styles.xml'] = strToU8(buildStylesXml())

  for (let i = 0; i < safeSheets.length; i++) {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(buildWorksheetXml(safeSheets[i]!))
  }

  const bytes = zipSync(files, { level: 6 })
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: XLSX_MIME })
  return { bytes, blob }
}
