import type { TileChange } from './tiles'

// One transient database per editor session keeps independent documents and windows isolated.
export class TileSpill {
  private name = 'atelier-history-' + crypto.randomUUID()
  private db?: Promise<IDBDatabase>
  private database() {
    return (this.db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(this.name, 1)
      req.onupgradeneeded = () => req.result.createObjectStore('tiles')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    }))
  }
  async write(id: string, tiles: TileChange[]) {
    const db = await this.database()
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction('tiles', 'readwrite')
      tx.objectStore('tiles').put(tiles, id)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      tx.onerror = () => reject(tx.error)
    })
  }
  async read(id: string): Promise<TileChange[]> {
    const db = await this.database()
    return new Promise((resolve, reject) => {
      const req = db.transaction('tiles').objectStore('tiles').get(id)
      req.onsuccess = () =>
        req.result ? resolve(req.result) : reject(new Error('History storage was cleared.'))
      req.onerror = () => reject(req.error)
    })
  }
  async remove(id: string) {
    if (this.db) (await this.db).transaction('tiles', 'readwrite').objectStore('tiles').delete(id)
  }
  async dispose() {
    if (this.db) {
      ;(await this.db).close()
      indexedDB.deleteDatabase(this.name)
    }
  }
}
