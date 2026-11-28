interface Tile {
  image: ImageBitmap
  x: number
  y: number
  w: number
  h: number
}
self.onmessage = (
  e: MessageEvent<{
    id: number
    w: number
    h: number
    fill?: string
    bounds: number[]
    tiles: Tile[]
  }>,
) => {
  const { id, w, h, fill, bounds, tiles } = e.data
  const canvas = new OffscreenCanvas(w, h),
    g = canvas.getContext('2d')!
  if (fill) {
    g.fillStyle = fill
    g.fillRect(bounds[0], bounds[1], bounds[2], bounds[3])
  }
  for (const tile of tiles) {
    g.clearRect(tile.x, tile.y, tile.w, tile.h)
    g.drawImage(tile.image, tile.x, tile.y, tile.w, tile.h)
    tile.image.close()
  }
  const image = canvas.transferToImageBitmap()
  self.postMessage({ id, image }, { transfer: [image] })
}
export {}
