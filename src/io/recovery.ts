import { zipSync } from 'fflate'
import { projectFiles } from './project'
import type { Drawing } from '../engine/document'
interface Snapshot {
  name: string
  blob: Blob
}
interface Index {
  name: string
  paths: string[]
  time: number
}
let database: Promise<IDBDatabase> | undefined
function db() {
  return (database ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('atelier-recovery', 2)
    req.onupgradeneeded = () => {
      for (const name of ['snapshots', 'index', 'parts'])
        if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name)
    }
    req.onerror = () => {
      database = undefined
      reject(req.error)
    }
    req.onblocked = () => {
      database = undefined
      reject(Error('Another Atelier window is using recovery storage.'))
    }
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close()
        database = undefined
      }
      resolve(req.result)
    }
  }))
}
const complete = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = tx.onerror = () => reject(tx.error)
  })
const result = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
const range = (id: string) => IDBKeyRange.bound([id, ''], [id, '\uffff'])
const known = new Map<string, Record<string, Uint8Array>>()
export async function snapshots(): Promise<{ key: string; value: Snapshot }[]> {
  const handle = await db(),
    tx = handle.transaction(['index', 'snapshots']),
    index = tx.objectStore('index'),
    legacy = tx.objectStore('snapshots')
  const [ids, items, oldIds, old] = await Promise.all([
    result(index.getAllKeys()),
    result(index.getAll()) as Promise<Index[]>,
    result(legacy.getAllKeys()),
    result(legacy.getAll()) as Promise<Snapshot[]>,
  ])
  const out = oldIds.map((id, i) => ({ key: String(id), value: old[i] }))
  for (const [i, id] of ids.entries()) {
    const key = String(id),
      entry = items[i],
      parts = handle.transaction('parts').objectStore('parts')
    const bytes = await Promise.all(entry.paths.map((path) => result(parts.get([key, path]))))
    if (bytes.some((v) => !v)) throw Error('A recovery record is missing pixels.')
    const files = Object.fromEntries(entry.paths.map((path, j) => [path, bytes[j]]))
    out.push({
      key,
      value: { name: entry.name, blob: new Blob([new Uint8Array(zipSync(files, { level: 0 }))]) },
    })
  }
  return out
}
export async function setSnapshot(key: string) {
  const handle = await db(),
    tx = handle.transaction(['index', 'parts', 'snapshots'], 'readwrite'),
    done = complete(tx)
  tx.objectStore('index').delete(key)
  tx.objectStore('snapshots').delete(key)
  tx.objectStore('parts').delete(range(key))
  await done
  known.delete(key)
}
export async function writeSnapshot(id: string, name: string, doc: Drawing, valid: () => boolean) {
  const files = await projectFiles(doc, false),
    handle = await db()
  if (!valid()) return false
  const previous = known.get(id),
    tx = handle.transaction(['index', 'parts', 'snapshots'], 'readwrite'),
    parts = tx.objectStore('parts'),
    done = complete(tx)
  if (!previous) parts.delete(range(id))
  for (const path of Object.keys(previous ?? {})) if (!(path in files)) parts.delete([id, path])
  for (const [path, bytes] of Object.entries(files))
    if (previous?.[path] !== bytes) parts.put(bytes, [id, path])
  tx.objectStore('index').put({ name, paths: Object.keys(files), time: Date.now() }, id)
  tx.objectStore('snapshots').delete(id)
  await done
  known.set(id, files)
  return true
}
