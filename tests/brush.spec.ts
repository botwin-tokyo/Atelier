import { test, expect } from '@playwright/test'
test('a crossing stroke caps opacity once and undo restores the transparent layer', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { Editor } = await import('/src/engine/editor.ts')
    const { newDrawing, flatten } = await import('/src/engine/document.ts')
    const { BrushStroke } = await import('/src/engine/brushes/stroke.ts')
    const doc = newDrawing(80, 80)
    doc.layers[0].visible = false
    const editor = new Editor(doc)
    editor.startStroke()
    const stroke = new BrushStroke(
      { color: '#222222', tool: 'brush', pressure: false, size: 16, flow: 0.7 },
      (b, paint) => editor.brushDab(b, paint),
    )
    for (const [x, y] of [
      [10, 40],
      [70, 40],
      [10, 40],
    ]) {
      stroke.add({ x, y, pressure: 1 })
      editor.flushBrush(0.5, false)
    }
    stroke.finish()
    editor.endStroke(true)
    const pixel = () =>
      flatten(editor.getSnapshot()).getContext('2d').getImageData(40, 40, 1, 1).data[3]
    const after = pixel()
    await editor.undo()
    const before = pixel()
    await editor.redo()
    return [after, before, pixel()]
  })
  expect(result).toEqual([128, 0, 128])
})

test('compact stroke history restores edge tiles, an implicit fill and neighboring pixels', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { Editor } = await import('/src/engine/editor.ts')
    const { newDrawing, layer } = await import('/src/engine/document.ts')
    const doc = newDrawing(270, 101)
    const paint = layer('Color', 270, 101, '#eef3ee')
    doc.layers = [paint]
    doc.active = paint.id
    const editor = new Editor(doc)
    const stroke = (x: number, y: number, width: number, color: string) => {
      editor.startStroke()
      editor.brushDab({ x, y, right: x + width, bottom: y + 3 }, (g) => {
        g.fillStyle = color
        g.fillRect(x, y, width, 3)
      })
      editor.flushBrush(1, false)
      editor.endStroke(true)
    }
    const snapshot = () => {
      const raster = editor.getSnapshot().layers[0].pixels
      return raster.toCanvas().getContext('2d')!.getImageData(0, 0, 270, 101).data
    }
    stroke(248, 93, 5, '#21669a')
    const first = snapshot()
    stroke(250, 94, 25, '#282828')
    const second = snapshot()
    const bytes = editor.history.residentBytes
    await editor.undo()
    const restored = snapshot().every((v, i) => v === first[i])
    const missingEdge = editor.getSnapshot().layers[0].pixels.tiles.size === 1
    await editor.redo()
    return { restored, missingEdge, replay: snapshot().every((v, i) => v === second[i]), bytes }
  })
  expect(result).toMatchObject({ restored: true, missingEdge: true, replay: true })
  expect(result.bytes).toBeLessThan(1024)
})
