import type { Brush } from '../brush'
import type { Editor } from '../editor'
import type { XY, Mask } from '../selection/mask'
import { surface, type Bounds } from '../render/raster'
import { rgb } from '../color/model'
import { rect } from './geometry'
export function paint(
  editor: Editor,
  label: string,
  bounds: Bounds,
  render: (g: CanvasRenderingContext2D) => void,
  brush: Brush,
) {
  if (!editor.startStroke(label)) throw Error('Select a visible, unlocked raster layer.')
  try {
    editor.brushDab(bounds, render)
    editor.flushBrush(brush.opacity ?? 1, false, brush.color, brush.blend)
    editor.endStroke(true)
  } catch (e) {
    editor.endStroke(false)
    throw e
  }
}
export function fillMask(editor: Editor, mask: Mask | undefined, brush: Brush) {
  if (!mask) return
  const { x, y, canvas } = mask,
    c = surface(canvas.width, canvas.height),
    g = c.getContext('2d')!
  g.drawImage(canvas, 0, 0)
  g.globalCompositeOperation = 'source-in'
  g.fillStyle = brush.color
  g.fillRect(0, 0, c.width, c.height)
  paint(
    editor,
    'Bucket fill',
    { x, y, right: x + c.width, bottom: y + c.height },
    (g) => g.drawImage(c, x, y),
    brush,
  )
}
export function geometric(editor: Editor, a: XY, b: XY, brush: Brush) {
  const box = rect(a, b),
    r = brush.size / 2 + 2
  paint(
    editor,
    brush.tool === 'rectangle' ? 'Rectangle' : 'Ellipse',
    { x: box.x - r, y: box.y - r, right: box.x + box.w + r, bottom: box.y + box.h + r },
    (g) => {
      g.fillStyle = g.strokeStyle = brush.color
      g.lineWidth = brush.size
      g.beginPath()
      if (brush.tool === 'rectangle') g.rect(box.x, box.y, box.w, box.h)
      else g.ellipse(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2, 0, 0, Math.PI * 2)
      if (brush.solid) g.fill()
      else g.stroke()
    },
    brush,
  )
}
export function gradient(editor: Editor, a: XY, b: XY, brush: Brush, background: string) {
  const doc = editor.getSnapshot(),
    sel = doc.selection
  const x = sel?.x ?? 0,
    y = sel?.y ?? 0,
    c = surface(sel?.canvas.width ?? doc.width, sel?.canvas.height ?? doc.height),
    g = c.getContext('2d')!,
    img = g.createImageData(c.width, c.height)
  const fg = rgb(brush.color),
    bg = brush.transparent ? fg : rgb(background),
    dx = b.x - a.x,
    dy = b.y - a.y,
    length = dx * dx + dy * dy || 1
  for (let j = 0; j < c.height; j++)
    for (let i = 0; i < c.width; i++) {
      const px = x + i + 0.5 - a.x,
        py = y + j + 0.5 - a.y,
        along = (px * dx + py * dy) / length,
        across = (py * dx - px * dy) / length
      let t = along
      if (brush.gradient === 'radial') t = Math.hypot(along, across)
      if (brush.gradient === 'angle') t = (Math.atan2(across, along) / (2 * Math.PI) + 1) % 1
      if (brush.gradient === 'reflected') t = Math.abs(along)
      if (brush.gradient === 'diamond') t = Math.abs(along) + Math.abs(across)
      t = Math.max(0, Math.min(1, brush.reverse ? 1 - t : t))
      const k = (j * c.width + i) * 4,
        dither = brush.dither === false ? 0 : ((i * 73 + j * 151) % 17) / 16 - 0.5
      for (let k2 = 0; k2 < 3; k2++) img.data[k + k2] = fg[k2] + (bg[k2] - fg[k2]) * t + dither
      img.data[k + 3] = brush.transparent ? 255 * (1 - t) : 255
    }
  g.putImageData(img, 0, 0)
  paint(
    editor,
    'Gradient',
    { x, y, right: x + c.width, bottom: y + c.height },
    (ctx) => ctx.drawImage(c, x, y),
    brush,
  )
}
