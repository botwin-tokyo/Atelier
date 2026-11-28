import type { Drawing, Layer } from '../document'
import { Raster } from '../render/raster'
import { maskRegion } from '../selection/mask'
import type { Effect } from './catalog'
export async function filterPixels(
  doc: Drawing,
  l: Layer,
  effect: Effect,
  values: number[],
  signal?: AbortSignal,
) {
  const canvas = l.pixels.toCanvas(),
    g = canvas.getContext('2d')!,
    source = g.getImageData(0, 0, canvas.width, canvas.height)
  const worker = new Worker(new URL('./filter.worker.ts', import.meta.url), { type: 'module' })
  let abort = () => {}
  try {
    const output = await new Promise<ImageData>((resolve, reject) => {
      abort = () => reject(new DOMException('Cancelled', 'AbortError'))
      if (signal?.aborted) {
        abort()
        return
      }
      signal?.addEventListener('abort', abort, { once: true })
      worker.onmessage = (e) =>
        e.data.error ? reject(Error(e.data.error)) : resolve(e.data.output)
      worker.onerror = (e) => reject(Error(e.message))
      worker.postMessage({ image: source, effect, values })
    })
    const mask = doc.selection
      ? maskRegion(doc.selection, l.x, l.y, canvas.width, canvas.height)
          .getContext('2d')!
          .getImageData(0, 0, canvas.width, canvas.height).data
      : undefined
    for (let k = 0; k < source.data.length; k += 4) {
      const t = mask ? mask[k + 3] / 255 : 1,
        old = source.data[k + 3],
        next = l.lockAlpha ? old : output.data[k + 3],
        alpha = old * (1 - t) + next * t
      for (let c = 0; c < 3; c++)
        output.data[k + c] = alpha
          ? (source.data[k + c] * old * (1 - t) + output.data[k + c] * next * t) / alpha
          : 0
      output.data[k + 3] = alpha
    }
    g.putImageData(output, 0, 0)
    const raster = new Raster(canvas.width, canvas.height)
    raster.importImage(canvas)
    return raster
  } finally {
    signal?.removeEventListener('abort', abort)
    worker.terminate()
  }
}
