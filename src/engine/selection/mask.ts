import { surface } from '../render/raster'
import type { Drawing, Layer } from '../document'
export interface Mask {
  x: number
  y: number
  canvas: HTMLCanvasElement
}
export type Combine = 'new' | 'add' | 'subtract' | 'intersect'
export type Modify = 'expand' | 'contract' | 'feather' | 'smooth' | 'border'
export function compact(canvas: HTMLCanvasElement, x = 0, y = 0): Mask | undefined {
  const w = canvas.width,
    h = canvas.height,
    g = canvas.getContext('2d')!,
    data = g.getImageData(0, 0, w, h).data
  let left = w,
    top = h,
    right = -1,
    bottom = -1
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      if (data[(j * w + i) * 4 + 3]) {
        left = Math.min(left, i)
        right = Math.max(right, i)
        top = Math.min(top, j)
        bottom = j
      }
  if (right < 0) return
  if (left === 0 && top === 0 && right === w - 1 && bottom === h - 1) return { x, y, canvas }
  const c = surface(right - left + 1, bottom - top + 1)
  c.getContext('2d')!.drawImage(canvas, -left, -top)
  return { x: x + left, y: y + top, canvas: c }
}
export function maskRegion(mask: Mask, x: number, y: number, w: number, h: number) {
  const c = surface(w, h)
  c.getContext('2d')!.drawImage(mask.canvas, mask.x - x, mask.y - y)
  return c
}
export function combine(doc: Drawing, incoming: Mask | undefined, mode: Combine) {
  if (mode === 'new' || (!doc.selection && mode === 'add')) return incoming
  if (!doc.selection) return undefined
  const base = maskRegion(doc.selection, 0, 0, doc.width, doc.height),
    g = base.getContext('2d')!
  if (!incoming) return mode === 'intersect' ? undefined : doc.selection
  g.globalCompositeOperation =
    mode === 'add' ? 'source-over' : mode === 'subtract' ? 'destination-out' : 'destination-in'
  g.drawImage(incoming.canvas, incoming.x, incoming.y)
  return compact(base)
}
export function all(doc: Drawing) {
  const c = surface(doc.width, doc.height),
    g = c.getContext('2d')!
  g.fillRect(0, 0, c.width, c.height)
  return { canvas: c, x: 0, y: 0 }
}
export function inverse(doc: Drawing) {
  const m = all(doc),
    g = m.canvas.getContext('2d')!
  if (doc.selection) {
    g.globalCompositeOperation = 'destination-out'
    g.drawImage(doc.selection.canvas, doc.selection.x, doc.selection.y)
  }
  return compact(m.canvas)
}
export function layerAlpha(doc: Drawing, l: Layer) {
  const c = surface(doc.width, doc.height)
  l.pixels.draw(c.getContext('2d')!, l.x, l.y)
  return compact(c)
}
export type XY = { x: number; y: number }
export function shape(doc: Drawing, kind: string, points: XY[], antialias = true) {
  if (!points.length) return
  const minX = Math.max(0, Math.floor(Math.min(...points.map((p) => p.x))) - 1),
    minY = Math.max(0, Math.floor(Math.min(...points.map((p) => p.y))) - 1)
  const w = Math.min(doc.width, Math.ceil(Math.max(...points.map((p) => p.x))) + 1) - minX,
    h = Math.min(doc.height, Math.ceil(Math.max(...points.map((p) => p.y))) + 1) - minY
  if (w <= 0 || h <= 0) return
  const c = surface(w, h),
    g = c.getContext('2d')!
  g.translate(-minX, -minY)
  const a = points[0],
    b = points.at(-1)!
  g.beginPath()
  if (kind === 'marquee')
    g.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
  else if (kind === 'ellipse-select')
    g.ellipse(
      (a.x + b.x) / 2,
      (a.y + b.y) / 2,
      Math.abs(a.x - b.x) / 2,
      Math.abs(a.y - b.y) / 2,
      0,
      0,
      2 * Math.PI,
    )
  else {
    points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))
    g.closePath()
  }
  g.fill('evenodd')
  if (!antialias) {
    const data = g.getImageData(0, 0, w, h)
    for (let i = 3; i < data.data.length; i += 4) data.data[i] = data.data[i] >= 128 ? 255 : 0
    g.putImageData(data, 0, 0)
  }
  return compact(c, minX, minY)
}
export function modify(doc: Drawing, mask: Mask | undefined, op: Modify, radius: number) {
  if (!mask || radius < 1) return mask
  const n = Math.min(256, Math.round(radius)),
    x = Math.max(0, mask.x - n * 3),
    y = Math.max(0, mask.y - n * 3)
  const w = Math.min(doc.width, mask.x + mask.canvas.width + n * 3) - x,
    h = Math.min(doc.height, mask.y + mask.canvas.height + n * 3) - y
  const c = maskRegion(mask, x, y, w, h),
    g = c.getContext('2d')!,
    pixels = g.getImageData(0, 0, w, h),
    base = new Uint8Array(w * h)
  for (let i = 0; i < base.length; i++) base[i] = pixels.data[4 * i + 3]
  const result = refine(base, w, h, op, n)
  for (let i = 0; i < base.length; i++) pixels.data[4 * i + 3] = result[i]
  g.putImageData(pixels, 0, 0)
  return compact(c, x, y)
}
import { refine } from './morphology'
const paths = new WeakMap<Mask, string>()
export function outline(m: Mask) {
  const cached = paths.get(m)
  if (cached !== undefined) return cached
  const { width: w, height: h } = m.canvas,
    d = m.canvas.getContext('2d')!.getImageData(0, 0, w, h).data,
    edges: string[] = []
  const on = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] >= 128
  // Join adjacent threshold crossings into horizontal and vertical contour segments.
  for (let y = 0; y <= h; y++) {
    let start = -1
    for (let x = 0; x <= w; x++) {
      const boundary = x < w && on(x, y) !== on(x, y - 1)
      if (boundary && start < 0) start = x
      if (!boundary && start >= 0) {
        edges.push('M' + (m.x + start) + ' ' + (m.y + y) + 'h' + (x - start))
        start = -1
      }
    }
  }
  for (let x = 0; x <= w; x++) {
    let start = -1
    for (let y = 0; y <= h; y++) {
      const boundary = y < h && on(x, y) !== on(x - 1, y)
      if (boundary && start < 0) start = y
      if (!boundary && start >= 0) {
        edges.push('M' + (m.x + x) + ' ' + (m.y + start) + 'v' + (y - start))
        start = -1
      }
    }
  }
  const path = edges.join('')
  paths.set(m, path)
  return path
}
