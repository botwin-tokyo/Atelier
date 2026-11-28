import { surface, Raster } from '../render/raster'
import { compact, maskRegion, type Mask, type XY } from '../selection/mask'
import { selectedTree } from '../layers'
import { layer, type Drawing, type Layer } from '../document'
export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export function rect(a: XY, b: XY): Box {
  return {
    x: Math.floor(Math.min(a.x, b.x)),
    y: Math.floor(Math.min(a.y, b.y)),
    w: Math.max(1, Math.round(Math.abs(a.x - b.x))),
    h: Math.max(1, Math.round(Math.abs(a.y - b.y))),
  }
}
export function transformed(
  r: Raster,
  x: number,
  y: number,
  m: DOMMatrix,
  smooth = true,
  clip?: Box,
  quality: ImageSmoothingQuality = 'high',
) {
  const corners = [
    [0, 0],
    [r.width, 0],
    [0, r.height],
    [r.width, r.height],
  ].map(([dx, dy]) => m.transformPoint({ x: x + dx, y: y + dy }))
  const a = {
      x: Math.floor(Math.min(...corners.map((p) => p.x))),
      y: Math.floor(Math.min(...corners.map((p) => p.y))),
    },
    b = {
      x: Math.ceil(Math.max(...corners.map((p) => p.x))),
      y: Math.ceil(Math.max(...corners.map((p) => p.y))),
    }
  const bounds = clip ?? rect(a, b),
    c = surface(bounds.w, bounds.h),
    g = c.getContext('2d')!
  g.imageSmoothingEnabled = smooth
  g.imageSmoothingQuality = quality
  g.translate(-bounds.x, -bounds.y)
  g.transform(m.a, m.b, m.c, m.d, m.e, m.f)
  r.draw(g, x, y)
  const pixels = new Raster(c.width, c.height)
  pixels.importImage(c)
  return { pixels, x: bounds.x, y: bounds.y }
}
export function transformLayer(
  l: Layer,
  m: DOMMatrix,
  smooth = true,
  bounds?: Box,
  quality: ImageSmoothingQuality = 'high',
) {
  const target = transformed(l.pixels, l.x, l.y, m, smooth, bounds, quality)
  const mask = l.mask ? transformed(l.mask, l.x, l.y, m, smooth, bounds, quality).pixels : undefined
  return { ...l, ...target, mask }
}
function transformSelection(m: Mask | undefined, matrix: DOMMatrix, w: number, h: number) {
  if (!m) return
  const c = surface(w, h),
    g = c.getContext('2d')!
  g.setTransform(matrix)
  g.drawImage(m.canvas, m.x, m.y)
  return compact(c)
}
export function reframe(doc: Drawing, box: Box, trim = false, angle = 0) {
  const { w, h } = box
  surface(w, h)
  const m = new DOMMatrix()
    .translate(w / 2, h / 2)
    .rotate(-angle)
    .translate(-box.x - w / 2, -box.y - h / 2)
  const clip = trim ? { x: 0, y: 0, w, h } : undefined
  const layers = doc.layers.map((l) =>
    !angle && !trim ? { ...l, x: l.x - box.x, y: l.y - box.y } : transformLayer(l, m, true, clip),
  )
  return {
    ...doc,
    width: w,
    height: h,
    layers,
    selection: transformSelection(doc.selection, m, w, h),
    previousSelection: undefined,
  }
}
export function resample(
  doc: Drawing,
  w: number,
  h: number,
  smooth: boolean,
  quality: ImageSmoothingQuality = 'high',
) {
  const m = new DOMMatrix().scale(w / doc.width, h / doc.height)
  return {
    ...doc,
    width: w,
    height: h,
    layers: doc.layers.map((l) => transformLayer(l, m, smooth, undefined, quality)),
    selection: transformSelection(doc.selection, m, w, h),
    previousSelection: undefined,
  }
}
export function moveLayers(doc: Drawing, ids: string[], dx: number, dy: number) {
  dx = Math.round(dx)
  dy = Math.round(dy)
  if (!dx && !dy) return doc
  const moving = selectedTree(doc, ids)
  return {
    ...doc,
    layers: doc.layers.map((l) =>
      moving.includes(l) && !l.locked ? { ...l, x: l.x + dx, y: l.y + dy } : l,
    ),
  }
}
export function floatSelection(doc: Drawing, dx: number, dy: number) {
  const m = doc.selection,
    l = doc.layers.find((l) => l.id === doc.active)!
  if (!m || l.locked || l.group || l.text || l.lockAlpha) return doc
  const c = surface(m.canvas.width, m.canvas.height),
    g = c.getContext('2d')!
  l.pixels.draw(g, l.x - m.x, l.y - m.y)
  g.globalCompositeOperation = 'destination-in'
  g.drawImage(m.canvas, 0, 0)
  const original = l.pixels.toCanvas(),
    og = original.getContext('2d')!
  og.globalCompositeOperation = 'destination-out'
  og.drawImage(m.canvas, m.x - l.x, m.y - l.y)
  const remaining = new Raster(original.width, original.height)
  remaining.importImage(original)
  const next = layer('Floating selection', c.width, c.height)
  next.x = m.x + Math.round(dx)
  next.y = m.y + Math.round(dy)
  next.parent = l.parent
  next.pixels.importImage(c)
  const moved = { ...m, x: next.x, y: next.y }
  return {
    ...doc,
    layers: doc.layers.flatMap((row) => (row === l ? [{ ...l, pixels: remaining }, next] : [row])),
    active: next.id,
    selection: compact(maskRegion(moved, 0, 0, doc.width, doc.height)),
  }
}
