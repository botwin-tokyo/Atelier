import type { BrushImport } from './formats'

export const brushExtensions =
  '.abr,.gbr,.gih,.vbr,.myb,.kpp,.brush,.brushset,.bundle,.zip,.png,.jpg,.jpeg,.webp'
export function importBrushFile(file: File): Promise<BrushImport> {
  if (file.size > 64 * 1024 ** 2)
    return Promise.reject(Error('Choose a brush file smaller than 64 MiB.'))
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' })
    const stop = () => {
      clearTimeout(timer)
      worker.terminate()
    }
    const timer = setTimeout(() => {
      stop()
      reject(Error('Brush decoding timed out.'))
    }, 60000)
    worker.onmessage = ({ data }) => {
      stop()
      if (data.error) reject(Error(data.error))
      else resolve(data)
    }
    worker.onerror = (e) => {
      stop()
      reject(Error(e.message || 'Brush decoder failed.'))
    }
    worker.postMessage(file)
  })
}
