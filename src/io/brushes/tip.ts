import type { Preset } from '../../engine/brushes/presets'

export const side = 192
export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value))

export function checkDimensions(width: number, height: number) {
  if (
    !width ||
    !height ||
    width < 0 ||
    height < 0 ||
    width * height > 24_000_000 ||
    Math.max(width, height) > 16384
  )
    throw Error('Tip dimensions are empty or exceed the image limit.')
}

export function preset(name: string, stamp: string, size: number, spacing = 0.12): Preset {
  return {
    name: name.trim() || 'Imported brush',
    ja: '',
    tip: 'ink',
    stamp,
    size: clamp(Math.round(size), 1, 2000),
    spacing: clamp(spacing, 0.01, 10),
    flow: 1,
    opacity: 1,
    pressure: true,
  }
}

function encode(alpha: Uint8Array) {
  if (!alpha.some(Boolean)) throw Error('The tip is entirely transparent.')
  return btoa(String.fromCharCode(...alpha))
}

export function generatedTip(
  hardness: number,
  ratio = 1,
  degrees = 0,
  shape = 'circle',
  spikes = 2,
) {
  const alpha = new Uint8Array(side * side)
  const angle = (degrees * Math.PI) / 180
  for (let i = 0; i < alpha.length; i++) {
    const x = (((i % side) + 0.5) / side) * 2 - 1,
      y = ((Math.floor(i / side) + 0.5) / side) * 2 - 1
    let a = x * Math.cos(angle) - y * Math.sin(angle),
      b = x * Math.sin(angle) + y * Math.cos(angle)
    if (spikes > 2) {
      const radius = Math.hypot(a, b),
        wedge = (2 * Math.PI) / spikes
      const theta = Math.atan2(b, a)
      const folded = theta - Math.round(theta / wedge) * wedge
      a = radius * Math.cos(folded)
      b = radius * Math.sin(folded)
    }
    b /= clamp(ratio, 0.01, 1)
    const d =
      shape === 'square'
        ? Math.max(Math.abs(a), Math.abs(b))
        : shape === 'diamond'
          ? Math.abs(a) + Math.abs(b)
          : Math.hypot(a, b)
    alpha[i] = d >= 1 ? 0 : Math.round(255 * clamp((1 - d) / Math.max(0.001, 1 - hardness), 0, 1))
  }
  return encode(alpha)
}

export function sampledTip(
  width: number,
  height: number,
  alpha: Uint8Array,
  angle = 0,
  ratio = 1,
  flipX = false,
  flipY = false,
) {
  checkDimensions(width, height)
  if (alpha.length !== width * height) throw Error('Incomplete brush tip.')
  const source = new OffscreenCanvas(width, height),
    ctx = source.getContext('2d')!
  const image = ctx.createImageData(width, height)
  for (let i = 0; i < alpha.length; i++) image.data[4 * i + 3] = alpha[i]
  ctx.putImageData(image, 0, 0)
  return bitmapTip(source, width, height, 'alpha', angle, ratio, flipX, flipY)
}

export function bitmapTip(
  source: OffscreenCanvas | ImageBitmap,
  w: number,
  h: number,
  mode: 'alpha' | 'image' | 'shape' | 'inverted-shape',
  angle = 0,
  ratio = 1,
  flipX = false,
  flipY = false,
) {
  const canvas = new OffscreenCanvas(side, side),
    g = canvas.getContext('2d')!
  const radians = (-angle * Math.PI) / 180,
    c = Math.abs(Math.cos(radians)),
    s = Math.abs(Math.sin(radians))
  const height = h * clamp(ratio, 0.01, 1)
  const scale = side / Math.max(w * c + height * s, w * s + height * c)
  g.translate(side / 2, side / 2)
  g.rotate(radians)
  g.scale(flipX ? -1 : 1, flipY ? -1 : 1)
  const rw = w * scale,
    rh = height * scale
  g.drawImage(source, -rw / 2, -rh / 2, rw, rh)
  const rgba = g.getImageData(0, 0, side, side).data,
    alpha = new Uint8Array(side * side)
  // Inspect the original image for transparency. Letterboxing a rectangular opaque
  // image also produces transparent pixels on the normalized canvas.
  let useAlpha = mode === 'alpha'
  if (mode === 'image') {
    const probe = new OffscreenCanvas(Math.min(side, w), Math.min(side, h))
    const context = probe.getContext('2d')!
    context.drawImage(source, 0, 0, probe.width, probe.height)
    const data = context.getImageData(0, 0, probe.width, probe.height).data
    for (let i = 3; i < data.length; i += 4)
      if (data[i] < 255) {
        useAlpha = true
        break
      }
  }
  for (let i = 0; i < alpha.length; i++) {
    const p = i * 4,
      light = (rgba[p] * 0.2126 + rgba[p + 1] * 0.7152 + rgba[p + 2] * 0.0722) / 255
    alpha[i] = Math.round(rgba[p + 3] * (useAlpha ? 1 : mode === 'shape' ? light : 1 - light))
  }
  return encode(alpha)
}
