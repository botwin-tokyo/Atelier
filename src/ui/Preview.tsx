import { thumbnail } from '../engine/render/thumbnail'
import { stackTile, ancestors } from '../engine/render/stack'
import { useLayoutEffect, useRef } from 'react'
import type { Drawing, Layer } from '../engine/document'
export function Preview({ doc, layer, tick = 0 }: { doc: Drawing; layer?: Layer; tick?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const c = ref.current!,
      g = c.getContext('2d')!
    const width = layer ? 76 : 320
    if (c.width !== width) c.width = width
    const height = Math.max(1, Math.min(320, Math.round((c.width * doc.height) / doc.width)))
    if (c.height !== height) c.height = height
    let live = true
    const timer = setTimeout(() => {
      g.resetTransform()
      g.clearRect(0, 0, c.width, c.height)
      if (layer && !layer.group) {
        const fallback = () => {
          if (live) {
            g.resetTransform()
            g.scale(c.width / doc.width, c.height / doc.height)
            layer.pixels.draw(g, layer.x, layer.y)
          }
        }
        if (typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function') {
          void thumbnail(layer, doc, c.width, c.height)
            .then((img) => {
              if (live) g.drawImage(img, 0, 0)
              img.close()
            })
            .catch(fallback)
        } else fallback()
      } else {
        const layers = layer
          ? doc.layers
              .filter((l) => ancestors(doc.layers, l).includes(layer))
              .map((l) => (l.parent === layer.id ? { ...l, parent: undefined } : l))
          : doc.layers
        g.drawImage(stackTile(layers, 0, 0, doc.width, doc.height, c.width, c.height), 0, 0)
      }
    }, 120)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [doc, layer, tick])
  return <canvas ref={ref} aria-hidden="true" />
}
