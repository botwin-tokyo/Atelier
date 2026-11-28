import { type Editor } from '../editor'
import { flatten, type Drawing, surface, encodeCanvas } from '../document'
import { all, combine, layerAlpha, maskRegion, type Combine, type Mask } from './mask'
import { Raster } from '../render/raster'
export function select(
  editor: Editor,
  mask: Mask | undefined,
  mode: Combine = 'new',
  label = 'Selection',
) {
  editor.edit(label, (d) => ({
    ...d,
    previousSelection: d.selection ?? d.previousSelection,
    selection: combine(d, mask, mode),
  }))
}
export function selectAlpha(editor: Editor, id: string) {
  const doc = editor.getSnapshot(),
    l = doc.layers.find((l) => l.id === id)
  if (l) select(editor, layerAlpha(doc, l), 'new', 'Select layer transparency')
}
export function selectionRaster(doc: Drawing, l: Drawing['layers'][number], hide: boolean) {
  if (!doc.selection)
    return new Raster(l.pixels.width, l.pixels.height, hide ? undefined : '#ffffff')
  const canvas = maskRegion(doc.selection, l.x, l.y, l.pixels.width, l.pixels.height)
  const r = new Raster(canvas.width, canvas.height)
  r.importImage(canvas)
  return r
}
let clipboard: { c: HTMLCanvasElement; x: number; y: number } | undefined
export async function copy(editor: Editor, cut = false, merged = false) {
  const doc = editor.getSnapshot(),
    l = doc.layers.find((l) => l.id === doc.active)!
  if (l.group || (cut && l.locked)) throw Error('Select an editable raster layer.')
  const m = doc.selection ?? all(doc),
    c = surface(m.canvas.width, m.canvas.height),
    g = c.getContext('2d')!
  if (merged) g.drawImage(flatten(doc), -m.x, -m.y)
  else l.pixels.draw(g, l.x - m.x, l.y - m.y)
  g.globalCompositeOperation = 'destination-in'
  g.drawImage(m.canvas, 0, 0)
  clipboard = { c, x: m.x, y: m.y }
  if (cut && editor.startStroke('Cut')) {
    editor.brushDab({ x: m.x, y: m.y, right: m.x + c.width, bottom: m.y + c.height }, (ctx) => {
      ctx.fillRect(m.x, m.y, c.width, c.height)
    })
    editor.flushBrush(1, true)
    editor.endStroke(true)
  }
  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': encodeCanvas(c) })])
    } catch {
      /* The studio clipboard also works offline. */
    }
  }
}
export async function paste(editor: Editor, inPlace = false) {
  let image = clipboard?.c
  if (!image && navigator.clipboard?.read) {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((t) => t.startsWith('image/'))
      if (!type) continue
      const bmp = await createImageBitmap(await item.getType(type))
      image = surface(bmp.width, bmp.height)
      image.getContext('2d')!.drawImage(bmp, 0, 0)
      bmp.close()
      break
    }
  }
  if (!image) throw Error('The clipboard contains no image.')
  const source = image
  editor.transaction('Paste', () => {
    editor.add(source, [source.width, source.height], 'Pasted layer')
    const d = editor.getSnapshot(),
      l = d.layers.find((l) => l.id === d.active)!
    if (inPlace && clipboard)
      editor.changeLayer(l.id, {
        x: l.x + clipboard.x - Math.floor((d.width - source.width) / 2),
        y: l.y + clipboard.y - Math.floor((d.height - source.height) / 2),
      })
  })
}
