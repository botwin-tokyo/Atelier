import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { encodeCanvas, layer, type Drawing } from '../engine/document'
import { stackTile, ancestors } from '../engine/render/stack'
import { Raster, tileOrigin, tileSize, surface } from '../engine/render/raster'
import { blends, type Blend } from '../engine/render/blends'

export async function decodeImage(blob: Blob) {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}
// Committed raster tiles are immutable and safely share their encoded bytes across saves.
const encoded = new WeakMap<HTMLCanvasElement, Promise<Uint8Array>>()
function encodeTile(canvas: HTMLCanvasElement) {
  let result = encoded.get(canvas)
  if (!result) {
    result = encodeCanvas(canvas)
      .then(async (blob) => new Uint8Array(await blob.arrayBuffer()))
      .catch((e) => {
        encoded.delete(canvas)
        throw e
      })
    encoded.set(canvas, result)
  }
  return result
}
export async function projectFiles(doc: Drawing, thumbnail = true) {
  const files: Record<string, Uint8Array> = {}
  const layers = []
  for (const { pixels, mask, ...meta } of doc.layers) {
    if (mask) files['masks/' + meta.id + '.png'] = await encodeTile(mask.toCanvas())
    const keys = [...pixels.tiles.keys()]
    layers.push({
      ...meta,
      hasMask: !!mask,
      width: pixels.width,
      height: pixels.height,
      fill: pixels.fill,
      tiles: keys,
    })
    for (const key of keys) {
      const { x, y } = tileOrigin(key)
      files['layers/' + meta.id + '/' + x / tileSize + '_' + y / tileSize + '.png'] =
        await encodeTile(pixels.tiles.get(key)!)
    }
  }
  if (doc.selection) files['selection.png'] = await encodeTile(doc.selection.canvas)
  files['manifest.json'] = strToU8(
    JSON.stringify({
      version: 3,
      dpi: doc.dpi,
      guides: doc.guides,
      width: doc.width,
      height: doc.height,
      active: doc.active,
      selection: doc.selection ? { x: doc.selection.x, y: doc.selection.y } : undefined,
      layers,
    }),
  )
  if (!thumbnail) return files
  const preview = surface(
    256,
    Math.max(1, Math.min(256, Math.round((256 * doc.height) / doc.width))),
  )
  const g = preview.getContext('2d')!
  g.drawImage(
    stackTile(doc.layers, 0, 0, doc.width, doc.height, preview.width, preview.height),
    0,
    0,
  )
  files['thumbnail.png'] = new Uint8Array(await (await encodeCanvas(preview)).arrayBuffer())
  return files
}
export async function pack(doc: Drawing) {
  const start = performance.now()
  const files = await projectFiles(doc)
  const blob = new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: 'application/zip' })
  performance.clearMeasures('atelier:save')
  performance.measure('atelier:save', { start })
  return blob
}
function validSize(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 8192
}
function validFill(n: unknown) {
  return n === undefined || (typeof n === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(n))
}
function imageBlob(bytes: Uint8Array | undefined) {
  if (!bytes) throw Error('Missing layer pixels.')
  return new Blob([new Uint8Array(bytes)], { type: 'image/png' })
}
export async function unpack(blob: Blob): Promise<Drawing> {
  let total = 0
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()), {
    filter(entry) {
      total += entry.originalSize
      if (total > 1024 ** 3) throw Error('Project exceeds the decoding budget.')
      return true
    },
  })
  const m = JSON.parse(strFromU8(files['manifest.json']))
  if (
    ![1, 2, 3].includes(m.version) ||
    !Array.isArray(m.layers) ||
    !m.layers.length ||
    !validSize(m.width) ||
    !validSize(m.height)
  )
    throw Error('Unsupported project dimensions or version.')
  const layers: Drawing['layers'] = [],
    ids = new Set<string>()
  for (const item of m.layers) {
    if (
      typeof item.id !== 'string' ||
      !/^[-a-zA-Z0-9]+$/.test(item.id) ||
      ids.has(item.id) ||
      typeof item.name !== 'string' ||
      typeof item.locked !== 'boolean' ||
      typeof item.visible !== 'boolean' ||
      !Number.isFinite(item.opacity) ||
      item.opacity < 0 ||
      item.opacity > 1 ||
      (item.blend !== undefined && !blends.includes(item.blend))
    )
      throw Error('Invalid layer metadata.')
    ids.add(item.id)
    const legacy =
      m.version === 1 ? await decodeImage(imageBlob(files['layers/' + item.id + '.png'])) : null
    const w = legacy?.width ?? item.width,
      h = legacy?.height ?? item.height,
      x = item.x ?? 0,
      y = item.y ?? 0
    if (
      !validSize(w) ||
      !validSize(h) ||
      !Number.isSafeInteger(x) ||
      !Number.isSafeInteger(y) ||
      !validFill(item.fill)
    )
      throw Error('Invalid layer bounds.')
    const l = layer(item.name, w, h, item.fill)
    if (legacy) l.pixels.importImage(legacy)
    else {
      if (
        !Array.isArray(item.tiles) ||
        item.tiles.length > Math.ceil(w / tileSize) * Math.ceil(h / tileSize)
      )
        throw Error('Invalid tile inventory.')
      for (const key of item.tiles) {
        if (!Number.isSafeInteger(key) || key < 0 || l.pixels.tiles.has(key))
          throw Error('Invalid tile key.')
        const pos = tileOrigin(key)
        if (pos.x >= w || pos.y >= h) throw Error('Tile outside layer bounds.')
        const path = 'layers/' + item.id + '/' + pos.x / tileSize + '_' + pos.y / tileSize + '.png'
        const img = await decodeImage(imageBlob(files[path]))
        if (
          img.width !== Math.min(tileSize, w - pos.x) ||
          img.height !== Math.min(tileSize, h - pos.y)
        )
          throw Error('Unexpected tile size.')
        const c = surface(img.width, img.height)
        c.getContext('2d')!.drawImage(img, 0, 0)
        l.pixels.tiles.set(key, c)
      }
    }
    if (item.hasMask) {
      const img = await decodeImage(imageBlob(files['masks/' + item.id + '.png']))
      if (img.width !== w || img.height !== h) throw Error('Invalid mask dimensions.')
      l.mask = new Raster(w, h)
      l.mask.importImage(img)
    }
    layers.push({
      ...l,
      text:
        item.text &&
        typeof item.text.value === 'string' &&
        typeof item.text.font === 'string' &&
        Number.isFinite(item.text.size)
          ? item.text
          : undefined,
      group: item.group === true,
      parent: item.parent,
      clipped: item.clipped === true,
      lockAlpha: item.lockAlpha === true,
      maskDisabled: item.maskDisabled === true,
      x,
      y,
      id: item.id,
      visible: item.visible,
      locked: item.locked,
      opacity: item.opacity,
      blend: (item.blend ?? 'normal') as Blend,
    })
  }
  for (const l of layers) {
    if (l.parent !== undefined && !layers.some((p) => p.id === l.parent && p.group))
      throw Error('Invalid layer parent.')
    const chain = ancestors(layers, l)
    if (chain.at(-1)?.parent !== undefined || l.parent === l.id)
      throw Error('Circular layer group.')
  }
  let selection: Drawing['selection']
  if (m.selection) {
    const { x, y } = m.selection
    const img = await decodeImage(imageBlob(files['selection.png']))
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0 ||
      x + img.width > m.width ||
      y + img.height > m.height
    )
      throw Error('Invalid selection bounds.')
    const canvas = surface(img.width, img.height)
    canvas.getContext('2d')!.drawImage(img, 0, 0)
    selection = { canvas, x, y }
  }
  return {
    selection,
    guides: Array.isArray(m.guides)
      ? m.guides.filter(
          (g: { axis: string; value: number }) =>
            g && (g.axis === 'x' || g.axis === 'y') && Number.isFinite(g.value),
        )
      : undefined,
    dpi: Number.isFinite(m.dpi) && m.dpi > 0 ? m.dpi : 300,
    width: m.width,
    height: m.height,
    layers,
    active: ids.has(m.active) ? m.active : layers[layers.length - 1].id,
    revision: crypto.randomUUID(),
  }
}
