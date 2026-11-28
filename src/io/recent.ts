import { isTauri } from '@tauri-apps/api/core'
import { readFile } from '@tauri-apps/plugin-fs'
import type { Picked } from './platform'
type Recent = { id: string; name: string }
export type BrowserHandle = FileSystemFileHandle & {
  createWritable(): Promise<{
    write: (blob: Blob) => Promise<void>
    close: () => Promise<void>
    abort: () => Promise<void>
  }>
}
let db: Promise<IDBDatabase> | undefined
async function table(mode: IDBTransactionMode) {
  const h = await (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('atelier-files', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('files')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  }))
  return h.transaction('files', mode).objectStore('files')
}
async function store(id: string, value: Blob | BrowserHandle) {
  const s = await table('readwrite')
  s.put(value, id)
  await new Promise<void>((res, rej) => {
    s.transaction.oncomplete = () => res()
    s.transaction.onerror = s.transaction.onabort = () => rej(s.transaction.error)
  })
}
async function read(id: string) {
  const s = await table('readonly'),
    req = s.get(id)
  return new Promise<Blob | BrowserHandle | undefined>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export async function registerHandle(h: BrowserHandle) {
  const id = 'handle:' + crypto.randomUUID() + '/' + h.name
  await store(id, h)
  return id
}
export async function getHandle(id: string) {
  const h = await read(id)
  if (!h || h instanceof Blob) throw Error('Choose the file again.')
  return h
}
export function recentFiles(): Recent[] {
  try {
    return JSON.parse(localStorage.getItem('atelier:recent-files') ?? '[]')
  } catch {
    return []
  }
}
export async function rememberFile(f: Picked) {
  try {
    const id = f.path ?? 'local:' + f.name
    if (!f.path) await store(id, f.file)
    const all = [{ id, name: f.name }, ...recentFiles().filter((e) => e.id !== id)]
    localStorage.setItem('atelier:recent-files', JSON.stringify(all.slice(0, 12)))
    const s = await table('readwrite')
    for (const old of all.slice(12)) if (old.id.startsWith('local:')) s.delete(old.id)
  } catch {
    /* A full recent-file cache must never invalidate a successful save. */
  }
}
export async function reopenPath(id: string): Promise<Picked> {
  const name = id
    .split(/[\\/]/)
    .at(-1)!
    .replace(/^local:/, '')
  if (id.startsWith('handle:')) {
    const h = await getHandle(id)
    return { name: h.name, file: await h.getFile(), path: id }
  }
  if (id.startsWith('local:')) {
    const file = await read(id)
    if (!(file instanceof Blob)) throw Error('Open the file again.')
    return { name, file }
  }
  if (isTauri()) {
    const bytes = await readFile(id)
    return { name, path: id, file: new Blob([new Uint8Array(bytes)]) }
  }
  throw Error('Open the file again.')
}
