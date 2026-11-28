import { processPixels } from './process'
import { gpuBlur } from './blur'
import type { Effect } from './catalog'
self.onmessage = (e: MessageEvent<{ image: ImageData; effect: Effect; values: number[] }>) => {
  try {
    const { image, effect, values } = e.data
    const blurred =
      ['Box Blur', 'Gaussian Blur', 'High Pass', 'Unsharp Mask'].includes(effect) &&
      typeof OffscreenCanvas !== 'undefined'
        ? gpuBlur(image, values[0], effect === 'Box Blur')
        : undefined
    const output = processPixels(image, effect, values, blurred)
    self.postMessage({ output }, { transfer: [output.data.buffer] })
  } catch (e) {
    self.postMessage({ error: String(e) })
  }
}
