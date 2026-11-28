import { hexRGB, rgb } from '../engine/color/model'
export type PaletteFormat = 'gpl' | 'aco' | 'ase'
export function encodePalette(colors: string[], format: PaletteFormat) {
  if (format === 'gpl')
    return new Blob([
      [
        'GIMP Palette',
        'Name: Atelier',
        'Columns: 5',
        '#',
        ...colors.map((c) => rgb(c).join(' ') + ' ' + c),
      ].join('\n') + '\n',
    ])
  const bytes = new Uint8Array(format === 'aco' ? 4 + 10 * colors.length : 12 + 28 * colors.length),
    v = new DataView(bytes.buffer)
  if (format === 'aco') {
    v.setUint16(0, 1)
    v.setUint16(2, colors.length)
    colors.forEach((c, i) => rgb(c).forEach((n, k) => v.setUint16(6 + 10 * i + k * 2, n * 257)))
  } else {
    bytes.set([65, 83, 69, 70])
    v.setUint16(4, 1)
    v.setUint32(8, colors.length)
    colors.forEach((c, i) => {
      const p = 12 + 28 * i
      v.setUint16(p, 1)
      v.setUint32(p + 2, 22)
      v.setUint16(p + 6, 1)
      bytes.set([82, 71, 66, 32], p + 10)
      rgb(c).forEach((n, k) => v.setFloat32(p + 14 + 4 * k, n / 255))
      v.setUint16(p + 26, 2)
    })
  }
  return new Blob([bytes])
}
export async function decodePalette(file: Blob, format: string) {
  if (file.size > 4 * 1024 * 1024) throw Error('Palette exceeds 4 MB.')
  const colors: string[] = []
  if (format === 'gpl') {
    const text = await file.text()
    if (!text.startsWith('GIMP Palette')) throw Error('Invalid GIMP palette.')
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)/)
      if (m) colors.push(hexRGB(m.slice(1, 4).map(Number)))
    }
  } else {
    const bytes = await file.arrayBuffer(),
      v = new DataView(bytes)
    if (format === 'aco') {
      const version = v.getUint16(0),
        count = v.getUint16(2)
      if (version !== 1 && version !== 2) throw Error('Unknown ACO version.')
      for (let i = 0, p = 4; i < count; i++) {
        const space = v.getUint16(p)
        if (space === 0) colors.push(hexRGB([2, 4, 6].map((k) => v.getUint16(p + k) / 257)))
        p += 10
        if (version === 2) p += 4 + v.getUint32(p) * 2
      }
    } else if (format === 'ase') {
      if (v.getUint32(0) !== 0x41534546 || v.getUint16(4) !== 1) throw Error('Invalid ASE file.')
      for (let i = 0, p = 12; i < v.getUint32(8); i++) {
        const type = v.getUint16(p),
          end = p + 6 + v.getUint32(p + 2)
        if (end > bytes.byteLength) throw Error('Incomplete ASE block.')
        if (type === 1) {
          const model = p + 8 + 2 * v.getUint16(p + 6)
          if (model + 16 <= end && v.getUint32(model) === 0x52474220)
            colors.push(hexRGB([4, 8, 12].map((k) => v.getFloat32(model + k) * 255)))
        }
        p = end
      }
    }
  }
  if (!colors.length) throw Error('The file contains no RGB swatches.')
  return colors.slice(0, 4096)
}
