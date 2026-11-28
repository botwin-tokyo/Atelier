import { presets as factory, type Preset } from '../../engine/brushes/presets'

export function legacyPresets(): Preset[] {
  try {
    const data = JSON.parse(localStorage.getItem('atelier:brush-presets') ?? 'null')
    if (
      Array.isArray(data) &&
      data.length &&
      data.every(
        (p) =>
          typeof p?.name === 'string' &&
          factory.some((f) => f.tip === p.tip) &&
          [p.size, p.flow, p.opacity].every(Number.isFinite),
      )
    )
      return data
  } catch {
    /* Use the factory library for a new installation. */
  }
  return factory
}

type Row = { order: number; brush: Preset }
let database: Promise<IDBDatabase> | undefined
function open() {
  if (!database)
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('atelier-brush-library', 1)
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('presets', { keyPath: 'brush.name' })
        store.createIndex('order', 'order', { unique: true })
        legacyPresets().forEach((brush, order) => store.put({ brush, order }))
      }
      request.onblocked = () =>
        reject(Error('Close other Atelier windows to update the brush library.'))
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          database = undefined
        }
        resolve(db)
      }
    }).catch((e) => {
      database = undefined
      throw e
    })
  return database
}

export async function readLibrary(): Promise<Preset[]> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const request = db.transaction('presets').objectStore('presets').index('order').getAll()
    request.onsuccess = () => resolve((request.result as Row[]).map((row) => row.brush))
    request.onerror = () => reject(request.error)
  })
}

export async function storeBrushes(brushes: Preset[], replace = false): Promise<Preset[]> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('presets', 'readwrite'),
      store = tx.objectStore('presets')
    const keys = store.index('order').getAllKeys(),
      written: Preset[] = []
    tx.oncomplete = () => resolve(written)
    tx.onabort = () => reject(tx.error || Error('Could not save the brush library.'))
    keys.onsuccess = () => {
      const names = new Map(keys.result.map((name, index) => [String(name), index]))
      for (const brush of brushes) {
        let name = brush.name,
          suffix = 2
        while (!replace && names.has(name)) name = brush.name + ' (' + suffix++ + ')'
        const order = names.get(name) ?? names.size,
          renamed = { ...brush, name }
        names.set(name, order)
        store.put({ order, brush: renamed })
        written.push(renamed)
      }
    }
  })
}
