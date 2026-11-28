export const tileSize = 256
export interface Bounds {
  x: number
  y: number
  right: number
  bottom: number
}
export const tileKey = (col: number, row: number) => row * 65536 + col
export const tileOrigin = (key: number) => ({
  x: (key % 65536) * tileSize,
  y: Math.floor(key / 65536) * tileSize,
})

export function surface(width: number, height: number) {
  if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 8192))
    throw new Error('Choose a canvas from 1 to 8192 pixels per side.')
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c
}
export class Raster {
  readonly tiles: Map<number, HTMLCanvasElement>
  constructor(
    readonly width: number,
    readonly height: number,
    readonly fill?: string,
    tiles?: Map<number, HTMLCanvasElement>,
  ) {
    if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 8192))
      throw new Error('Unsupported raster dimensions.')
    this.tiles = new Map(tiles)
  }
  static fromRgba(width: number, height: number, data: Uint8Array | Uint8ClampedArray) {
    if (data.length !== width * height * 4) throw Error('Incomplete RGBA layer data.')
    const raster = new Raster(width, height)
    raster.each({ x: 0, y: 0, right: width, bottom: height }, (key, x, y, w, h) => {
      // Transparent tiles need no backing store. Inspect decoded bytes before allocating a canvas.
      let occupied = false
      for (let row = 0; row < h && !occupied; row++) {
        const offset = ((row + y) * width + x) * 4
        for (let alpha = offset + 3; alpha < offset + w * 4; alpha += 4) {
          if (data[alpha]) {
            occupied = true
            break
          }
        }
      }
      if (!occupied) return
      const c = surface(w, h),
        g = c.getContext('2d', { willReadFrequently: true })!
      const tile = g.createImageData(w, h)
      for (let row = 0; row < h; row++) {
        const offset = ((y + row) * width + x) * 4
        tile.data.set(data.subarray(offset, offset + w * 4), row * w * 4)
      }
      g.putImageData(tile, 0, 0)
      raster.tiles.set(key, c)
    })
    return raster
  }
  fork() {
    return new Raster(this.width, this.height, this.fill, this.tiles)
  }
  each(bounds: Bounds, visit: (key: number, x: number, y: number, w: number, h: number) => void) {
    const rowStart = Math.max(0, Math.floor(bounds.y / tileSize)),
      colStart = Math.max(0, Math.floor(bounds.x / tileSize))
    const rowEnd = Math.ceil(Math.min(this.height, bounds.bottom) / tileSize),
      colEnd = Math.ceil(Math.min(this.width, bounds.right) / tileSize)
    for (let row = rowStart; row < rowEnd; row++)
      for (let col = colStart; col < colEnd; col++) {
        const x = col * tileSize,
          y = row * tileSize
        visit(
          tileKey(col, row),
          x,
          y,
          Math.min(tileSize, this.width - x),
          Math.min(tileSize, this.height - y),
        )
      }
  }
  copyTile(key: number) {
    const { x, y } = tileOrigin(key),
      c = surface(Math.min(tileSize, this.width - x), Math.min(tileSize, this.height - y))
    const g = c.getContext('2d', { willReadFrequently: true })!,
      prev = this.tiles.get(key)
    if (prev) g.drawImage(prev, 0, 0)
    else if (this.fill) {
      g.fillStyle = this.fill
      g.fillRect(0, 0, c.width, c.height)
    }
    return c
  }
  importImage(image: CanvasImageSource, x = 0, y = 0) {
    this.each({ x: 0, y: 0, right: this.width, bottom: this.height }, (key, tx, ty, w, h) => {
      const c = surface(w, h),
        g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(image, x - tx, y - ty)
      const bytes = g.getImageData(0, 0, w, h).data
      if (this.fill || new Uint32Array(bytes.buffer).some((v) => v !== 0)) this.tiles.set(key, c)
    })
  }
  draw(g: CanvasRenderingContext2D, dx = 0, dy = 0, region?: Bounds) {
    let painted = false
    this.each(
      region ?? { x: 0, y: 0, right: this.width, bottom: this.height },
      (key, x, y, w, h) => {
        const tile = this.tiles.get(key)
        if (tile) {
          g.drawImage(tile, dx + x, dy + y)
          painted = true
        } else if (this.fill) {
          g.fillStyle = this.fill
          g.fillRect(dx + x, dy + y, w, h)
          painted = true
        }
      },
    )
    return painted
  }
  toCanvas() {
    const c = surface(this.width, this.height)
    this.draw(c.getContext('2d')!)
    return c
  }
}
