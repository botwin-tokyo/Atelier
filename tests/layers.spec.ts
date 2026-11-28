import { test, expect } from '@playwright/test'
test('group opacity, clipping and painted masks survive save, merge and undo', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { newDrawing, layer, flatten } = await import('/src/engine/document.ts')
    const { Raster } = await import('/src/engine/render/raster.ts')
    const { group, merge } = await import('/src/engine/layers.ts')
    const { Editor } = await import('/src/engine/editor.ts')
    const { pack, unpack } = await import('/src/io/project.ts')
    const d = newDrawing(16, 16)
    const base = layer('Base', 8, 16, '#efefef'),
      ink = layer('Ink', 16, 16, '#ff0000')
    ink.clipped = true
    ink.mask = new Raster(16, 16, '#ffffff')
    d.layers = [base, ink]
    d.active = ink.id
    const editor = new Editor(group(d, [base.id, ink.id]))
    editor.changeLayer(editor.getSnapshot().active, { opacity: 0.5 })
    editor.select(ink.id, true)
    editor.startStroke()
    editor.brushDab({ x: 0, y: 0, right: 4, bottom: 16 }, (g) => g.fillRect(0, 0, 4, 16))
    editor.flushBrush(1, false, '#000000')
    editor.endStroke(true)
    const samples = (doc) => {
      const g = flatten(doc).getContext('2d')
      return [1, 6, 12].map((x) => Array.from(g.getImageData(x, 8, 1, 1).data))
    }
    const before = samples(editor.getSnapshot())
    const decoded = samples(await unpack(await pack(editor.getSnapshot())))
    editor.edit('Merge visible', (d) => merge(d, 'visible'))
    const merged = samples(editor.getSnapshot())
    await editor.undo()
    return { before, decoded, merged, undo: samples(editor.getSnapshot()) }
  })
  expect(result.before[0][0]).toBeGreaterThan(230)
  expect(result.before[0][1]).toBeGreaterThan(230)
  expect(result.before[1]).toEqual([255, 0, 0, 128])
  expect(result.before[2][3]).toBe(0)
  expect(result.decoded).toEqual(result.before)
  expect(result.merged).toEqual(result.before)
  expect(result.undo).toEqual(result.before)
})
