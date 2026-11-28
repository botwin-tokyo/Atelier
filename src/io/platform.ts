import { registerHandle, getHandle, type BrowserHandle } from './recent'
export { reopenPath, recentFiles, rememberFile } from './recent'
type PickerOptions = {
  suggestedName?: string
  types: { description: string; accept: Record<string, string[]> }[]
}
const browser = window as Window & {
  showOpenFilePicker?: (options: PickerOptions) => Promise<BrowserHandle[]>
  showSaveFilePicker?: (options: PickerOptions) => Promise<BrowserHandle>
}
const pickerTypes = (extensions: string[]) => [
  {
    description: 'Atelier',
    accept: { 'application/octet-stream': extensions.map((e) => '.' + e) },
  },
]
import { invoke, isTauri } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { readFile } from '@tauri-apps/plugin-fs'

export interface Picked {
  name: string
  file: Blob
  path?: string
}
export async function pickFile(imagesOnly = false): Promise<Picked | null> {
  const extensions = imagesOnly ? ['png', 'jpg', 'jpeg'] : ['atelier', 'psd', 'png', 'jpg', 'jpeg']
  return pickExtensions(extensions)
}
export async function pickExtensions(extensions: string[]): Promise<Picked | null> {
  if (isTauri()) {
    const path = await open({ multiple: false, filters: [{ name: 'Atelier', extensions }] })
    if (!path) return null
    const bytes = await readFile(path)
    return { name: path.split(/[\\/]/).pop()!, file: new Blob([new Uint8Array(bytes)]), path }
  }
  if (browser.showOpenFilePicker && navigator.userActivation?.isActive) {
    try {
      const [h] = await browser.showOpenFilePicker({ types: pickerTypes(extensions) })
      return { name: h.name, file: await h.getFile(), path: await registerHandle(h) }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return null
      if (!(e instanceof DOMException && e.name === 'SecurityError')) throw e
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = extensions.map((x) => '.' + x).join(',')
    input.oncancel = () => resolve(null)
    input.onchange = () => {
      const f = input.files?.[0]
      resolve(f ? { name: f.name, file: f } : null)
    }
    input.click()
  })
}
export async function output(blob: Blob, name: string, ext: string, existing?: string) {
  if (isTauri()) {
    const path =
      existing ||
      (await save({ defaultPath: name, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }))
    if (!path) return null
    if (!path.toLowerCase().endsWith('.' + ext))
      throw new Error('Choose a destination ending in .' + ext)
    await invoke('write_document', new Uint8Array(await blob.arrayBuffer()), {
      headers: { 'x-atelier-path': encodeURIComponent(path) },
    })
    return path
  }
  if (
    existing?.startsWith('handle:') ||
    (browser.showSaveFilePicker && navigator.userActivation?.isActive)
  ) {
    try {
      const h = existing
        ? await getHandle(existing)
        : await browser.showSaveFilePicker!({ suggestedName: name, types: pickerTypes([ext]) })
      const writer = await h.createWritable()
      try {
        await writer.write(blob)
        await writer.close()
      } catch (e) {
        await writer.abort().catch(() => {})
        throw e
      }
      return existing ?? (await registerHandle(h))
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return null
      if (existing || !(e instanceof DOMException && e.name === 'SecurityError')) throw e
    }
  }
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  return name
}
