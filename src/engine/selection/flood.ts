import { flatten, surface, type Drawing } from '../document'
import type { FloodInput } from './flood.worker'
import { compact } from './mask'
export async function flood(
  doc: Drawing,
  x: number,
  y: number,
  all: boolean,
  options: Omit<FloodInput, 'pixels' | 'x' | 'y'>,
) {
  x = Math.floor(x)
  y = Math.floor(y)
  if (x < 0 || y < 0 || x >= doc.width || y >= doc.height) return
  const c = all ? flatten(doc) : surface(doc.width, doc.height),
    g = c.getContext('2d')!
  if (!all) {
    const l = doc.layers.find((l) => l.id === doc.active)!
    l.pixels.draw(g, l.x, l.y)
  }
  const pixels = g.getImageData(0, 0, c.width, c.height)
  const worker = new Worker(new URL('./flood.worker.ts', import.meta.url), { type: 'module' })
  try {
    const alpha = await new Promise<Uint8Array>((resolve, reject) => {
      worker.onmessage = (e) => resolve(e.data)
      worker.onerror = (e) => reject(Error(e.message))
      worker.postMessage({ pixels, x, y, ...options }, [pixels.data.buffer])
    })
    const result = g.createImageData(c.width, c.height)
    for (let i = 0; i < alpha.length; i++) result.data[4 * i + 3] = alpha[i]
    g.putImageData(result, 0, 0)
    return compact(c)
  } finally {
    worker.terminate()
  }
}
