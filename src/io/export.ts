import { flatten, surface, type Drawing } from '../engine/document'
import { compact } from '../engine/selection/mask'
export interface ExportSettings {
  format: 'png' | 'jpg' | 'webp' | 'psd'
  scale: number
  quality: number
  lossless: boolean
  trim: boolean
  selection: boolean
  matte: string
}
export const defaultExport: ExportSettings = {
  format: 'png',
  scale: 100,
  quality: 94,
  lossless: false,
  trim: false,
  selection: false,
  matte: '#ffffff',
}
export async function exportDocument(doc: Drawing, s: ExportSettings) {
  if (s.format === 'psd') return (await import('./psd')).exportPsd(doc)
  let c = flatten(doc)
  if (s.selection) {
    const mask = doc.selection
    if (!mask) throw Error('Select an area to export.')
    const selected = surface(mask.canvas.width, mask.canvas.height),
      g = selected.getContext('2d')!
    g.drawImage(c, -mask.x, -mask.y)
    g.globalCompositeOperation = 'destination-in'
    g.drawImage(mask.canvas, 0, 0)
    c = selected
  }
  if (s.trim) c = compact(c)?.canvas ?? surface(1, 1)
  const w = Math.max(1, Math.round((c.width * s.scale) / 100)),
    h = Math.max(1, Math.round((c.height * s.scale) / 100))
  if (w * h > 100_000_000 || w > 32768 || h > 32768)
    throw Error('Export exceeds the maximum image size.')
  const target = document.createElement('canvas')
  target.width = w
  target.height = h
  const g = target.getContext('2d')!
  if (s.format === 'jpg') {
    g.fillStyle = s.matte
    g.fillRect(0, 0, w, h)
  }
  g.imageSmoothingQuality = 'high'
  g.drawImage(c, 0, 0, w, h)
  if (s.format === 'webp' && s.lossless) {
    const { default: encode } = await import('@jsquash/webp/encode.js')
    return new Blob([await encode(g.getImageData(0, 0, w, h), { lossless: 1 })], {
      type: 'image/webp',
    })
  }
  const mime = 'image/' + (s.format === 'jpg' ? 'jpeg' : s.format)
  const blob = await new Promise<Blob>((res, rej) =>
    target.toBlob((b) => (b ? res(b) : rej(Error('Export failed.'))), mime, s.quality / 100),
  )
  if (blob.type !== mime && s.format === 'webp') {
    const { default: encode } = await import('@jsquash/webp/encode.js')
    return new Blob([await encode(g.getImageData(0, 0, w, h), { quality: s.quality })], {
      type: mime,
    })
  }
  return blob
}
