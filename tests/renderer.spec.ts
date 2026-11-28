import { expect, test } from '@playwright/test'

test('WebGL tile blend pixels match the document compositor', async ({ page }) => {
  await page.goto('/')
  const results = await page.evaluate(async () => {
    const { TileRenderer } = await import('/src/engine/render/gpu.ts')
    const { blends } = await import('/src/engine/render/blends.ts')
    const { layer, flatten } = await import('/src/engine/document.ts')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    const gl = canvas.getContext('webgl2', {
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
    })!
    if (!gl) throw Error('The rendering check requires WebGL2.')
    const renderer = new TileRenderer(gl)
    const base = layer('Base', 8, 8),
      top = layer('Ink', 8, 8)
    function fill(r: typeof base.pixels, value: string) {
      const c = document.createElement('canvas')
      c.width = c.height = 8
      const g = c.getContext('2d')!
      g.fillStyle = value
      g.fillRect(0, 0, 8, 8)
      r.importImage(c)
    }
    fill(base.pixels, '#52749b')
    fill(top.pixels, '#b56c30')
    const actual = new Uint8Array(4)
    const failures = []
    for (const blend of blends) {
      top.blend = blend
      const doc = { width: 8, height: 8, layers: [base, top], active: top.id, revision: 'check' }
      renderer.invalidate()
      renderer.render(doc, new DOMMatrix(), 8, 8, 1)
      gl.readPixels(4, 4, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, actual)
      const expected = flatten(doc).getContext('2d').getImageData(4, 4, 1, 1).data
      const error = Math.max(...actual.map((v, i) => Math.abs(v - expected[i])))
      if (error > 1) failures.push({ blend, error, actual: [...actual], expected: [...expected] })
    }
    renderer.dispose()
    return failures
  })
  expect(results).toEqual([])
})
test('loss and restoration retain the CPU-backed document', async ({ page }) => {
  await page.goto('/')
  const view = page.locator('.viewport')
  await expect(view).toHaveAttribute('data-renderer', 'webgl2')
  const surface = page.locator('.projection').first()
  await surface.evaluate((el) => {
    const ext = (el as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!
    ext.loseContext()
    setTimeout(() => ext.restoreContext(), 300)
  })
  await expect(view).toHaveAttribute('data-renderer', 'canvas2d')
  await expect(view).toHaveAttribute('data-renderer', 'webgl2')
})
