import type { Mask } from './selection/mask'
import { Raster, surface } from './render/raster'
export { surface }
import { drawStack } from './render/stack'
import { type Blend } from './render/blends'
export interface Layer {
  id: string
  name: string
  x: number
  y: number
  pixels: Raster
  visible: boolean
  locked: boolean
  text?: import('./tools/text').TextStyle
  previewMatrix?: DOMMatrix
  group?: boolean
  parent?: string
  clipped?: boolean
  lockAlpha?: boolean
  mask?: Raster
  maskDisabled?: boolean
  blend?: Blend
  opacity: number
}
export interface Drawing {
  guides?: { axis: 'x' | 'y'; value: number }[]
  dpi?: number
  selection?: Mask
  previousSelection?: Mask
  width: number
  height: number
  layers: Layer[] // bottom to top
  active: string
  revision: string
}
export function layer(name: string, width: number, height: number, fill?: string): Layer {
  return {
    id: crypto.randomUUID(),
    name,
    x: 0,
    y: 0,
    pixels: new Raster(width, height, fill),
    visible: true,
    locked: false,
    opacity: 1,
  }
}
export function newDrawing(width = 3000, height = 2000, reference?: CanvasImageSource): Drawing {
  const base = layer(
    reference ? 'Reference' : 'Paper',
    width,
    height,
    reference ? undefined : '#fbf2e0',
  )
  if (reference) base.pixels.importImage(reference)
  base.locked = true
  const ink = layer('Ink', width, height)
  return {
    width,
    height,
    layers: reference
      ? [base, ink]
      : [base, layer('Rough Sketch', width, height), layer('Colors', width, height), ink],
    active: ink.id,
    revision: crypto.randomUUID(),
  }
}
export function flatten(doc: Drawing, matte?: string) {
  const canvas = surface(doc.width, doc.height)
  const g = canvas.getContext('2d')!
  if (matte) {
    g.fillStyle = matte
    g.fillRect(0, 0, doc.width, doc.height)
  }
  drawStack(g, doc)
  return canvas
}
export function encodeCanvas(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image encoding failed.'))),
      type,
      0.94,
    ),
  )
}
