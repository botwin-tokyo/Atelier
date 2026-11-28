import type { Drawing, Layer } from '../document'
import { compositeMode } from './blends'
import { surface, tileSize } from './raster'

export function ancestors(layers: Layer[], item: Layer) {
  const result: Layer[] = [],
    seen = new Set([item.id])
  let id = item.parent
  while (id && !seen.has(id)) {
    seen.add(id)
    const parent = layers.find((l) => l.id === id)
    if (!parent) break
    result.push(parent)
    id = parent.parent
  }
  return result
}
export function structured(layers: Layer[]) {
  return layers.some((l) => l.group || l.mask || l.clipped || l.previewMatrix)
}
export function stackTile(
  layers: Layer[],
  x: number,
  y: number,
  w: number,
  h: number,
  pw = w,
  ph = h,
) {
  function content(l: Layer) {
    const c = l.group ? stack(l.id) : surface(pw, ph),
      g = c.getContext('2d')!
    const region = { x: x - l.x, y: y - l.y, right: x - l.x + w, bottom: y - l.y + h }
    if (!l.group) {
      g.save()
      g.scale(pw / w, ph / h)
      if (l.previewMatrix) {
        g.translate(-x, -y)
        const m = l.previewMatrix
        g.transform(m.a, m.b, m.c, m.d, m.e, m.f)
        l.pixels.draw(g, l.x, l.y)
      } else l.pixels.draw(g, l.x - x, l.y - y, region)
      g.restore()
    }
    if (l.mask && !l.maskDisabled) {
      const mask = surface(pw, ph)
      const mg = mask.getContext('2d')!
      mg.scale(pw / w, ph / h)
      if (l.previewMatrix) {
        mg.translate(-x, -y)
        const m = l.previewMatrix
        mg.transform(m.a, m.b, m.c, m.d, m.e, m.f)
        l.mask.draw(mg, l.x, l.y)
      } else l.mask.draw(mg, l.x - x, l.y - y, region)
      g.globalCompositeOperation = 'destination-in'
      g.drawImage(mask, 0, 0)
    }
    return c
  }
  function stack(parent?: string) {
    const c = surface(pw, ph),
      g = c.getContext('2d')!,
      siblings = layers.filter((l) => l.parent === parent)
    let base: HTMLCanvasElement | undefined
    for (let i = 0; i < siblings.length; i++) {
      const l = siblings[i]
      if (!l.clipped) base = undefined
      if (!l.visible || l.opacity === 0 || (l.clipped && !base)) continue
      const image = content(l)
      if (l.clipped && base) {
        const ctx = image.getContext('2d')!
        ctx.globalCompositeOperation = 'destination-in'
        ctx.drawImage(base, 0, 0)
      } else if (siblings[i + 1]?.clipped) base = image
      g.globalAlpha = l.opacity
      g.globalCompositeOperation = compositeMode(l.blend)
      g.drawImage(image, 0, 0)
    }
    return c
  }
  return stack()
}
export function drawStack(g: CanvasRenderingContext2D, doc: Drawing) {
  g.save()
  if (structured(doc.layers)) {
    for (let y = 0; y < doc.height; y += tileSize)
      for (let x = 0; x < doc.width; x += tileSize) {
        const image = stackTile(
          doc.layers,
          x,
          y,
          Math.min(tileSize, doc.width - x),
          Math.min(tileSize, doc.height - y),
        )
        g.drawImage(image, x, y)
      }
  } else
    for (const l of doc.layers)
      if (l.visible) {
        g.globalAlpha = l.opacity
        g.globalCompositeOperation = compositeMode(l.blend)
        l.pixels.draw(g, l.x, l.y)
      }
  g.restore()
}
