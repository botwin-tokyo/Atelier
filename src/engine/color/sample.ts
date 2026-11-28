import { stackTile } from '../render/stack'
import type { Drawing } from '../document'
import { hexRGB } from './model'
export function sampleColor(doc: Drawing, x: number, y: number, size: number, all: boolean) {
  const cx = Math.floor(x),
    cy = Math.floor(y),
    half = Math.floor(size / 2)
  if (cx < 0 || cy < 0 || cx >= doc.width || cy >= doc.height) return
  const left = Math.max(0, cx - half),
    top = Math.max(0, cy - half),
    w = Math.min(doc.width, cx + half + 1) - left,
    h = Math.min(doc.height, cy + half + 1) - top
  const layers = all
    ? doc.layers
    : doc.layers
        .filter((l) => l.id === doc.active)
        .map((l) => ({
          ...l,
          parent: undefined,
          clipped: false,
          visible: true,
          opacity: 1,
          blend: 'normal' as const,
        }))
  const data = stackTile(layers, left, top, w, h).getContext('2d')!.getImageData(0, 0, w, h).data
  const values = [0, 0, 0]
  let total = 0
  for (let i = 0; i < data.length; i += 4) {
    const weight = data[i + 3]
    total += weight
    for (let k = 0; k < 3; k++) values[k] += data[i + k] * weight
  }
  if (total) return hexRGB(values.map((v) => v / total))
}
