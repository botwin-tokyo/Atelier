import { test, expect } from '@playwright/test'
test('PSD retains nested raster pixels and editable type, and recovery publishes a complete revision', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { newDrawing, layer, flatten } = await import('/src/engine/document.ts')
    const { renderText } = await import('/src/engine/tools/text.ts')
    const { openPsd, exportPsd } = await import('/src/io/psd.ts')
    const { writeSnapshot, snapshots, setSnapshot } = await import('/src/io/recovery.ts')
    const { unpack } = await import('/src/io/project.ts')
    const d = newDrawing(100, 80),
      folder = { ...layer('Group', 100, 80), group: true },
      ink = layer('Ink', 10, 8, '#bb2211')
    ink.parent = folder.id
    ink.x = 18
    ink.y = 12
    const text = layer('Caption', 50, 30)
    text.text = {
      value: 'Ink',
      font: 'Helvetica',
      size: 12,
      color: '#222222',
      bold: false,
      italic: false,
      align: 'left',
      vertical: false,
      tracking: 0,
      leading: 1.2,
    }
    text.pixels = renderText(text.text)
    text.x = 50
    text.y = 40
    d.layers = [d.layers[0], ink, folder, text]
    d.active = ink.id
    const psd = await exportPsd(d),
      opened = (await openPsd(psd)).doc
    const pixel = (doc) => [...flatten(doc).getContext('2d').getImageData(20, 14, 1, 1).data]
    await writeSnapshot('test', 'Study', d, () => true)
    const snap = await unpack((await snapshots()).find((s) => s.key === 'test').value.blob)
    await setSnapshot('test')
    return {
      source: pixel(d),
      psd: pixel(opened),
      recovered: pixel(snap),
      caption: opened.layers.find((l) => l.text)?.text.value,
      grouped: !!opened.layers.find((l) => l.name === 'Ink')?.parent,
    }
  })
  expect(result.psd).toEqual(result.source)
  expect(result.recovered).toEqual(result.source)
  expect(result.caption).toEqual('Ink')
  expect(result.grouped).toBe(true)
})

test('RGBA import keeps sparse partial edge tiles and semitransparent pixels', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { Raster, tileKey } = await import('/src/engine/render/raster.ts')
    const width = 515,
      height = 259,
      data = new Uint8ClampedArray(width * height * 4)
    data.set([255, 0, 0, 128], (width * 258 + 514) * 4)
    // Invisible RGB does not allocate a tile.
    data.set([23, 12, 9, 0], 0)
    const raster = Raster.fromRgba(width, height, data),
      last = raster.tiles.get(tileKey(2, 1))
    return [
      raster.tiles.size,
      last.width,
      last.height,
      ...last.getContext('2d').getImageData(2, 2, 1, 1).data,
    ]
  })
  expect(result).toEqual([1, 3, 3, 255, 0, 0, 128])
})
