import { test, expect } from '@playwright/test'
test('blur crosses the tile seam, selection gates the result, and undo restores the edge', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { newDrawing, surface } = await import('/src/engine/document.ts'),
      { Editor } = await import('/src/engine/editor.ts')
    const { filterPixels } = await import('/src/engine/filters/apply.ts'),
      { shape } = await import('/src/engine/selection/mask.ts')
    const d = newDrawing(512, 12),
      layer = d.layers.at(-1),
      c = surface(512, 12),
      g = c.getContext('2d')
    g.fillStyle = 'black'
    g.fillRect(0, 0, 512, 12)
    g.fillStyle = 'white'
    g.fillRect(256, 0, 256, 12)
    layer.pixels.importImage(c)
    d.selection = shape(d, 'marquee', [
      { x: 255, y: 0 },
      { x: 260, y: 12 },
    ])
    const editor = new Editor(d),
      pixels = await filterPixels(d, layer, 'Box Blur', [2])
    editor.changeLayer(layer.id, { pixels })
    const sample = () =>
      Array.from(
        editor
          .getSnapshot()
          .layers.at(-1)
          .pixels.toCanvas()
          .getContext('2d')
          .getImageData(254, 6, 4, 1).data,
      ).filter((_, i) => i % 4 === 0)
    const after = sample()
    await editor.undo()
    return { after, before: sample() }
  })
  expect(result.after).toEqual([0, 102, 153, 204])
  expect(result.before).toEqual([0, 0, 255, 255])
})
