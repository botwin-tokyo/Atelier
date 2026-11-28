import { Raster, surface } from '../render/raster'
export interface TextStyle {
  value: string
  font: string
  size: number
  color: string
  bold: boolean
  italic: boolean
  align: 'left' | 'center' | 'right'
  vertical: boolean
  leading: number
  tracking: number
  boxWidth?: number
  boxHeight?: number
}
export function renderText(t: TextStyle) {
  const measure = surface(1, 1).getContext('2d')!,
    font =
      (t.italic ? 'italic ' : '') +
      (t.bold ? 'bold ' : '') +
      t.size +
      'px ' +
      JSON.stringify(t.font)
  measure.font = font
  measure.letterSpacing = t.tracking + 'px'
  const lines: string[] = []
  for (const line of t.value.split('\n')) {
    if (!t.boxWidth || t.vertical) {
      lines.push(line)
      continue
    }
    let row = ''
    for (const ch of line) {
      if (row && measure.measureText(row + ch).width > t.boxWidth) {
        lines.push(row)
        row = ''
      }
      row += ch
    }
    lines.push(row)
  }
  const advance = t.size * t.leading,
    margin = Math.ceil(t.size * 0.2)
  const width =
    t.boxWidth ??
    (t.vertical
      ? advance * lines.length
      : Math.max(1, ...lines.map((l) => measure.measureText(l).width)) + 2 * margin)
  const height =
    t.boxHeight ??
    (t.vertical
      ? Math.max(1, ...lines.map((l) => Array.from(l).length)) * (t.size + t.tracking)
      : advance * lines.length) +
      2 * margin
  const c = surface(
      Math.max(1, Math.min(8192, Math.ceil(width))),
      Math.max(1, Math.min(8192, Math.ceil(height))),
    ),
    g = c.getContext('2d')!
  g.font = font
  g.fillStyle = t.color
  g.textBaseline = 'top'
  g.textAlign = t.align
  g.letterSpacing = t.tracking + 'px'
  for (const [i, line] of lines.entries()) {
    if (t.vertical) {
      g.textAlign = 'center'
      Array.from(line).forEach((ch, j) =>
        g.fillText(ch, c.width - (i + 0.5) * advance, margin + j * (t.size + t.tracking)),
      )
    } else
      g.fillText(
        line,
        t.align === 'center' ? c.width / 2 : t.align === 'right' ? c.width - margin : margin,
        margin + i * advance,
      )
  }
  const r = new Raster(c.width, c.height)
  r.importImage(c)
  return r
}
