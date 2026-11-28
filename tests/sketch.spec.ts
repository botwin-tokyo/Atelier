import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

// Exercise the browser download/input fallback independently of OS picker dialogs.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showOpenFilePicker', { value: undefined })
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined })
  })
})
async function image(page: Page, w: number, h: number, color: string) {
  return Buffer.from(
    await page.evaluate(
      ([w, h, color]) => {
        const c = document.createElement('canvas')
        c.width = Number(w)
        c.height = Number(h)
        const g = c.getContext('2d')!
        g.fillStyle = String(color)
        g.fillRect(0, 0, c.width, c.height)
        return c.toDataURL().split(',')[1]
      },
      [w, h, color],
    ),
    'base64',
  )
}
async function open(page: Page, name: string, data: Buffer, asLayer = false) {
  await page.getByRole('menuitem', { name: 'File', exact: true }).click()
  const wait = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: asLayer ? 'Import as layer…' : 'Open…' }).click()
  await (
    await wait
  ).setFiles({
    name,
    mimeType: name.endsWith('png') ? 'image/png' : 'application/zip',
    buffer: data,
  })
}
async function download(page: Page, label: string) {
  const wait = page.waitForEvent('download')
  await page.getByRole('button', { name: label, exact: true }).click()
  const file = await wait
  return readFile((await file.path())!)
}
async function exportPixels(page: Page) {
  const png = await download(page, 'Export PNG')
  return page.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    return {
      width: c.width,
      height: c.height,
      center: [...g.getImageData(c.width / 2, c.height / 2, 1, 1).data],
      corner: [...g.getImageData(0, 0, 1, 1).data],
    }
  }, png.toString('base64'))
}
test('trace, undo, save layers, reopen and export ink at document resolution', async ({ page }) => {
  await page.goto('/')
  await open(page, 'reference.png', await image(page, 240, 160, '#cc3366'))
  await expect(page.getByTitle('Unlock Reference')).toBeVisible()
  await expect(page.locator('.studio')).not.toHaveAttribute('inert', '')
  const board = page.getByTestId('artboard')
  // Exercise the native batch path using the same window coordinates as the physical tablet.
  await board.evaluate((el) => {
    const r = el.getBoundingClientRect(),
      y = (r.top + r.height / 2) / innerHeight
    const at = (t: number) => (r.left + r.width * t) / innerWidth
    window.atelierPenBatch!([
      [at(0.3), y, true, 0.25, true],
      [at(0.7), y, true, 0.7, true],
      [at(0.7), y, false, 0, true],
    ])
  })
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled()
  expect((await exportPixels(page)).center).toEqual([34, 34, 34, 255])
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  expect((await exportPixels(page)).center).toEqual([204, 51, 102, 255])
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  const project = await download(page, 'Save project')
  await open(page, 'trace.atelier', project)
  await expect(page.locator('.doc-tab')).toContainText('trace.atelier')
  await page.getByTitle('Hide Reference').click()
  await page.getByTitle('Zoom in', { exact: true }).click()
  const ink = await exportPixels(page)
  expect(ink).toEqual({ width: 240, height: 160, center: [34, 34, 34, 255], corner: [0, 0, 0, 0] })
  await page.getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Close document' }).click()
  await expect(page.getByRole('dialog')).toContainText('Save changes')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.locator('.doc-tab')).toContainText('trace.atelier')
})
test('an oversized reference retains off-canvas pixels in the archive', async ({ page }) => {
  await page.goto('/')
  await open(page, 'base.png', await image(page, 120, 80, 'white'))
  await expect(page.locator('.doc-tab')).toContainText('base.png')
  await open(page, 'wide.png', await image(page, 220, 80, 'teal'), true)
  await expect(page.getByRole('option', { name: 'wide.png', exact: true })).toBeVisible()
  const project = await download(page, 'Save project')
  const { unzipSync, strFromU8 } = await import('fflate')
  const files = unzipSync(project),
    manifest = JSON.parse(strFromU8(files['manifest.json']))
  const wide = manifest.layers.find((l: { name: string }) => l.name === 'wide.png')
  expect(wide.x).toBe(-50)
  expect(wide.width).toBe(220)
  expect(Buffer.from(files['layers/' + wide.id + '/0_0.png']).readUInt32BE(16)).toBe(220)
  await open(page, 'wider.atelier', project)
  await expect(page.locator('.doc-tab')).toContainText('wider.atelier')
  expect((await exportPixels(page)).corner).toEqual([0, 128, 128, 255])
})

test('a pressure-only tap operates the eraser shortcut on the tool rail', async ({ page }) => {
  await page.goto('/')
  const button = page.getByRole('button', { name: 'Eraser', exact: true })
  await expect(page.locator('.studio')).not.toHaveAttribute('inert', '')
  await button.evaluate((el) => {
    const box = el.getBoundingClientRect(),
      x = (box.left + box.width / 2) / innerWidth,
      y = (box.top + box.height / 2) / innerHeight
    window.atelierPenBatch!([
      [x, y, true, 0.2, true, 1638, 8191],
      [x, y, false, 0, true, 0, 8191],
    ])
  })
  await expect(button).toHaveAttribute('aria-pressed', 'true')
})

test('tabs isolate history and keep edited projects open', async ({ page }) => {
  await page.goto('/')
  await open(page, 'first.png', await image(page, 80, 80, '#eeeeee'))
  await page.getByTitle('Add layer', { exact: true }).click()
  await page.getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: 'New sketch' }).click()
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled()
  await page.getByRole('tab', { name: /first.png/ }).click()
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByRole('option', { name: 'Layer 3', exact: true })).toHaveCount(0)
})

test('Pencil leaves visible graphite from light ViewSonic pressure in canvas-only mode', async ({
  page,
}) => {
  await page.goto('/')
  await open(page, 'paper.png', await image(page, 240, 160, 'white'))
  await expect(page.locator('.studio')).not.toHaveAttribute('inert', '')
  await page.getByRole('button', { name: /^Pencil/ }).click()
  await page.getByRole('button', { name: 'Canvas only', exact: true }).click()
  await page.getByTestId('artboard').evaluate((el) => {
    const r = el.getBoundingClientRect()
    const samples: Parameters<NonNullable<typeof window.atelierPenBatch>>[0] = []
    for (let i = 0; i <= 20; i++)
      samples.push([
        (r.left + r.width * (0.3 + i / 50)) / innerWidth,
        (r.top + r.height / 2) / innerHeight,
        true,
        0.035,
        true,
        287,
        8191,
      ])
    samples.push([
      (r.left + r.width * 0.7) / innerWidth,
      (r.top + r.height / 2) / innerHeight,
      false,
      0,
      true,
      0,
      8191,
    ])
    window.atelierPenBatch!(samples)
  })
  await page.getByRole('button', { name: 'Show panels' }).click()
  expect((await exportPixels(page)).center[0]).toBeLessThan(145)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  expect((await exportPixels(page)).center).toEqual([255, 255, 255, 255])
})

test('holding the former Redo switch renders a single straight undoable stroke', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('atelier:pen-bindings-v2'))
      localStorage.setItem(
        'atelier:settings',
        JSON.stringify({ penButton1: 'undo', penButton2: 'redo' }),
      )
  })
  await page.goto('/')
  await open(page, 'paper.png', await image(page, 240, 160, 'white'))
  await expect(page.locator('.studio')).not.toHaveAttribute('inert', '')
  await page.getByRole('button', { name: 'Canvas only', exact: true }).click()
  const board = page.getByTestId('artboard')
  async function sample(x: number, y: number, tip: boolean, mask: number) {
    await board.evaluate(
      (el, [x, y, tip, mask]) => {
        const r = el.getBoundingClientRect()
        window.atelierPenBatch!([
          [
            (r.x + r.width * x) / innerWidth,
            (r.y + r.height * y) / innerHeight,
            !!tip,
            tip ? 0.4 : 0,
            true,
            tip ? 3200 : 0,
            8191,
            false,
            0,
            0,
            false,
            false,
            false,
            mask,
          ],
        ])
      },
      [x, y, Number(tip), mask],
    )
  }
  await sample(0.2, 0.5, false, 2)
  await sample(0.2, 0.5, true, 2)
  await sample(0.5, 0.85, true, 2)
  await expect(page.locator('.pen-line-guide line')).toBeVisible()
  await sample(0.8, 0.5, false, 0)
  await page.getByRole('button', { name: 'Show panels' }).click()
  const png = await download(page, 'Export PNG')
  const pixels = await page.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    const red = (x: number, y: number) => g.getImageData(x, y, 1, 1).data[0]
    return [red(120, 80), red(120, 136)]
  }, png.toString('base64'))
  expect(pixels[0]).toBeLessThan(100)
  expect(pixels[1]).toBe(255)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled()
  expect((await exportPixels(page)).center).toEqual([255, 255, 255, 255])
  // Releasing while the nib is down fixes the line, then resumes freehand.
  await sample(0.2, 0.5, true, 2)
  await sample(0.5, 0.8, true, 2)
  await sample(0.8, 0.5, true, 0)
  await sample(0.8, 0.8, true, 0)
  await sample(0.8, 0.8, false, 0)
  expect((await exportPixels(page)).center[0]).toBeLessThan(100)
})

test('upper switch erases ink and returns to the selected Pencil and size', async ({ page }) => {
  await page.goto('/')
  await open(page, 'paper.png', await image(page, 240, 160, 'white'))
  await expect(page.locator('.studio')).not.toHaveAttribute('inert', '')
  await page.getByRole('button', { name: /^Pencil/ }).click()
  const size = page.getByRole('spinbutton', { name: 'Brush size', exact: true })
  await size.fill('13')
  await size.press('Enter')
  const board = page.getByTestId('artboard')
  const stroke = () =>
    board.evaluate((el) => {
      const r = el.getBoundingClientRect()
      window.atelierPenBatch!(
        [0.3, 0.5, 0.7, 0.7].map((x, i) => [
          (r.x + r.width * x) / innerWidth,
          (r.y + r.height * 0.5) / innerHeight,
          i < 3,
          i < 3 ? 0.8 : 0,
          true,
          i < 3 ? 6500 : 0,
          8191,
        ]),
      )
    })
  const press = () =>
    board.evaluate((el) => {
      const r = el.getBoundingClientRect()
      window.atelierPenBatch!(
        [1, 1, 1, 0].map((mask) => [
          (r.x + r.width / 2) / innerWidth,
          (r.y + r.height / 2) / innerHeight,
          false,
          0,
          true,
          0,
          8191,
          false,
          0,
          0,
          false,
          false,
          false,
          mask,
        ]),
      )
    })
  await stroke()
  const original = (await exportPixels(page)).center
  expect(original[0]).toBeLessThan(100)
  await press()
  await expect(page.getByRole('button', { name: 'Eraser', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await stroke()
  expect((await exportPixels(page)).center).toEqual([255, 255, 255, 255])
  await press()
  await expect(page.getByRole('button', { name: 'Brush', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(size).toHaveValue('13')
  await stroke()
  expect((await exportPixels(page)).center).toEqual(original)
})
