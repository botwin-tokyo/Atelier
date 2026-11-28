import type { Drawing, Layer } from '../document'
import { tileOrigin } from './raster'
let worker: Worker | undefined,
  id = 0
const pending = new Map<
  number,
  { resolve: (image: ImageBitmap) => void; reject: (reason: Error) => void }
>()
function instance() {
  if (worker) return worker
  worker = new Worker(new URL('./thumbnail.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e) => {
    const task = pending.get(e.data.id)
    if (task) task.resolve(e.data.image)
    else e.data.image.close()
    pending.delete(e.data.id)
  }
  worker.onerror = () => {
    for (const task of pending.values()) task.reject(Error('Thumbnail worker failed'))
    pending.clear()
    worker?.terminate()
    worker = undefined
  }
  return worker
}
export async function thumbnail(layer: Layer, doc: Drawing, w: number, h: number) {
  const sx = w / doc.width,
    sy = h / doc.height
  const tiles = await Promise.all(
    [...layer.pixels.tiles].map(async ([key, c]) => {
      const point = tileOrigin(key),
        tw = Math.max(1, Math.ceil(c.width * sx)),
        th = Math.max(1, Math.ceil(c.height * sy))
      const image = await createImageBitmap(c, {
        resizeWidth: tw,
        resizeHeight: th,
        resizeQuality: 'high',
      })
      return {
        image,
        x: (layer.x + point.x) * sx,
        y: (layer.y + point.y) * sy,
        w: c.width * sx,
        h: c.height * sy,
      }
    }),
  )
  const seq = ++id,
    service = instance()
  return new Promise<ImageBitmap>((resolve, reject) => {
    pending.set(seq, { resolve, reject })
    service.postMessage(
      {
        id: seq,
        w,
        h,
        fill: layer.pixels.fill,
        bounds: [layer.x * sx, layer.y * sy, layer.pixels.width * sx, layer.pixels.height * sy],
        tiles,
      },
      tiles.map((t) => t.image),
    )
  })
}
