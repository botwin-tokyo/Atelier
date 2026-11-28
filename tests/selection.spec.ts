import { test, expect } from '@playwright/test'
test('selection gates paint and the wand tracks a contiguous color region', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { Editor } = await import('/src/engine/editor.ts'),
      { newDrawing, flatten } = await import('/src/engine/document.ts')
    const { shape } = await import('/src/engine/selection/mask.ts'),
      { select } = await import('/src/engine/selection/commands.ts'),
      { flood } = await import('/src/engine/selection/flood.ts')
    const d = newDrawing(64, 40),
      editor = new Editor(d)
    select(
      editor,
      shape(d, 'marquee', [
        { x: 12, y: 8 },
        { x: 26, y: 21 },
      ]),
    )
    editor.startStroke()
    editor.brushDab({ x: 0, y: 0, right: 64, bottom: 40 }, (g) => {
      g.fillStyle = '#ff0000'
      g.fillRect(0, 0, 64, 40)
    })
    editor.flushBrush(1, false)
    editor.endStroke(true)
    const g = flatten(editor.getSnapshot()).getContext('2d')
    const wand = await flood(editor.getSnapshot(), 15, 11, true, {
      tolerance: 0,
      contiguous: true,
      gap: 0,
      expand: 0,
      antialias: false,
    })
    const pixels = [...g.getImageData(13, 9, 1, 1).data, ...g.getImageData(30, 9, 1, 1).data]
    await editor.undo()
    return {
      pixels,
      bounds: [wand.x, wand.y, wand.canvas.width, wand.canvas.height],
      after: [...flatten(editor.getSnapshot()).getContext('2d').getImageData(13, 9, 1, 1).data],
    }
  })
  expect(result.bounds).toEqual([12, 8, 14, 13])
  expect(result.pixels).toEqual([255, 0, 0, 255, 251, 242, 224, 255])
  expect(result.after).toEqual([251, 242, 224, 255])
})
