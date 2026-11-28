import type { Drawing } from '../../engine/document'
import { type Raster, type Bounds, tileSize } from '../../engine/render/raster'
export { tileSize }
export interface TileChange {
  key: number
  x: number
  y: number
  before?: ImageData
  after?: ImageData
}
export type Direction = 'before' | 'after'
export function captureTiles(
  before: Raster,
  after: Raster,
  dirty: Map<number, Bounds>,
): TileChange[] {
  return Array.from(dirty, ([key, { x, y, right, bottom }]) => {
    const read = (raster: Raster) =>
      raster.tiles
        .get(key)
        ?.getContext('2d')!
        .getImageData(x, y, right - x, bottom - y)
    return { key, x, y, before: read(before), after: read(after) }
  })
}
export function applyTiles(
  doc: Drawing,
  id: string,
  tiles: TileChange[],
  direction: Direction,
  revision: string,
): Drawing {
  const target = doc.layers.find((l) => l.id === id)
  if (!target) throw Error('History layer is unavailable.')
  const pixels = target.pixels.fork()
  for (const t of tiles) {
    const patch = t[direction]
    if (!patch) pixels.tiles.delete(t.key)
    else {
      const tile = pixels.copyTile(t.key)
      tile.getContext('2d')!.putImageData(patch, t.x, t.y)
      pixels.tiles.set(t.key, tile)
    }
  }
  return {
    ...doc,
    active: id,
    revision,
    layers: doc.layers.map((l) => (l === target ? { ...l, pixels } : l)),
  }
}
