import { layer, flatten, type Drawing, type Layer } from '../document'
import { selectedTree } from '../layers'
import { compact, maskRegion, all, type Mask } from '../selection/mask'
import { transformLayer, reframe } from './geometry'
import { surface } from '../render/raster'
export function rotateImage(doc: Drawing, angle: number, flip?: 'horizontal' | 'vertical') {
  const r = (angle * Math.PI) / 180,
    c = Math.abs(Math.cos(r)),
    s = Math.abs(Math.sin(r)),
    w = Math.round(doc.width * c + doc.height * s),
    h = Math.round(doc.width * s + doc.height * c)
  const m = new DOMMatrix()
    .translate(w / 2, h / 2)
    .rotate(angle)
    .scale(flip === 'horizontal' ? -1 : 1, flip === 'vertical' ? -1 : 1)
    .translate(-doc.width / 2, -doc.height / 2)
  let selection: Mask | undefined
  if (doc.selection) {
    const canvas = surface(w, h),
      g = canvas.getContext('2d')!
    g.setTransform(m)
    g.drawImage(doc.selection.canvas, doc.selection.x, doc.selection.y)
    selection = compact(canvas)
  }
  return {
    ...doc,
    width: w,
    height: h,
    layers: doc.layers.map((l) => transformLayer(l, m)),
    selection,
    previousSelection: undefined,
  }
}
export function trimDoc(doc: Drawing, selection = false) {
  const m = selection ? doc.selection : compact(flatten(doc))
  if (!m) return doc
  return reframe(doc, { x: m.x, y: m.y, w: m.canvas.width, h: m.canvas.height })
}
export function ungroup(doc: Drawing, group: Layer) {
  if (!group.group) return doc
  const layers = doc.layers
    .filter((l) => l !== group)
    .map((l) => (l.parent === group.id ? { ...l, parent: group.parent } : l))
  if (!layers.length) layers.push(layer('Ink', doc.width, doc.height))
  return { ...doc, layers, active: layers.at(-1)!.id }
}
export function selectMatching(doc: Drawing, tolerance: number, contiguous: boolean, hex?: string) {
  const c = flatten(doc),
    g = c.getContext('2d')!,
    i = g.getImageData(0, 0, c.width, c.height),
    d = i.data,
    w = c.width,
    h = c.height,
    n = w * h
  const initial = doc.selection
    ? maskRegion(doc.selection, 0, 0, w, h).getContext('2d')!.getImageData(0, 0, w, h).data
    : undefined
  if (!hex && !initial) return
  const palette = new Set<number>(),
    q: number[] = []
  const bin = Math.max(1, Math.min(256, tolerance + 1))
  const key = (r: number, g: number, b: number, a: number) =>
    Math.floor(r / bin) * 16777216 +
    Math.floor(g / bin) * 65536 +
    Math.floor(b / bin) * 256 +
    Math.floor(a / bin)
  if (hex) {
    const [r, g, b] = hex
      .slice(1)
      .match(/../g)!
      .map((v) => parseInt(v, 16))
    palette.add(key(r, g, b, 255))
  } else
    for (let j = 0; j < n; j++)
      if (initial![4 * j + 3] > 127) {
        palette.add(key(d[j * 4], d[j * 4 + 1], d[j * 4 + 2], d[j * 4 + 3]))
        if (contiguous) q.push(j)
      }
  const mask = new Uint8Array(n)
  for (let j = 0; j < n; j++)
    if (palette.has(key(d[4 * j], d[4 * j + 1], d[4 * j + 2], d[4 * j + 3]))) mask[j] = 1
  if (contiguous) {
    while (q.length) {
      const at = q.pop()!
      if (mask[at] !== 1) continue
      mask[at] = 2
      if (at % w) q.push(at - 1)
      if (at % w < w - 1) q.push(at + 1)
      if (at >= w) q.push(at - w)
      if (at + w < n) q.push(at + w)
    }
  }
  for (let j = 0; j < n; j++) d[4 * j + 3] = mask[j] === (contiguous ? 2 : 1) ? 255 : 0
  g.putImageData(i, 0, 0)
  return compact(c)
}
export function layerIds(doc: Drawing, ids: string[]) {
  return selectedTree(doc, ids).map((l) => l.id)
}
export const selectedArea = (doc: Drawing) => doc.selection ?? all(doc)
