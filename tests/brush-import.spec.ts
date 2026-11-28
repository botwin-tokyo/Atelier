import { expect, test, type Page } from '@playwright/test'
import { zipSync, strToU8 } from 'fflate'
import { readFile } from 'node:fs/promises'

const vbr = strToU8('GIMP-VBR\n1.5\nInk\ndiamond\n35\n18\n2\n1\n2\n0\n')
async function pick(page: Page, files: { name: string; buffer: Buffer; mimeType: string }[]) {
  const picker = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import brushes…' }).click()
  await (await picker).setFiles(files)
}

test('imports a mixed pack, draws, persists it and switches back to a factory tip', async ({
  page,
}) => {
  await page.goto('/')
  const pack = zipSync({ 'brush/Ink.vbr': vbr, 'broken.gbr': new Uint8Array([1, 2, 3]) })
  await pick(page, [{ name: 'Ink.zip', buffer: Buffer.from(pack), mimeType: 'application/zip' }])
  const selected = page.getByRole('button', { name: 'Ink (2)', exact: true })
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.brush-report')).toContainText('Imported 1 brush.')
  await page.getByText('Import details', { exact: true }).click()
  await expect(page.locator('.brush-report')).toContainText('broken.gbr')
  await page.reload()
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  const mark = await page.evaluate(() => JSON.parse(localStorage.getItem('atelier:last-brush')!))
  expect(mark.stamp).toHaveLength(49152)
  expect(mark.size).toBe(36)
  const board = page.getByTestId('artboard'),
    box = (await board.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled()
  await page.locator('.preset').filter({ hasText: 'Pencil' }).click()
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('atelier:last-brush')!).stamp))
    .toBeUndefined()
})

test('imports only embedded Procreate shapes and respects opaque PNG masks', async ({ page }) => {
  await page.goto('/')
  const png = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 32
      c.height = 16
      const g = c.getContext('2d')!
      g.fillStyle = 'white'
      g.fillRect(0, 0, 32, 16)
      g.fillStyle = 'black'
      g.fillRect(0, 0, 16, 16)
      return c.toDataURL().split(',')[1]
    }),
    'base64',
  )
  const pack = zipSync({
    'One/Shape.png': png,
    'Two/Brush.archive': strToU8('bundled'),
    'Two/QuickLook/Thumbnail.png': png,
    'One/Reset/Shape.png': png,
  })
  await pick(page, [
    { name: 'Studio.brushset', mimeType: 'application/zip', buffer: Buffer.from(pack) },
    { name: 'Split.png', buffer: png, mimeType: 'image/png' },
  ])
  await expect(page.locator('.brush-report')).toContainText('Imported 2 brushes.')
  const sample = () =>
    page.evaluate(() => {
      const alpha = atob(JSON.parse(localStorage.getItem('atelier:last-brush')!).stamp)
      return [
        alpha.charCodeAt(96 * 192 + 45),
        alpha.charCodeAt(96 * 192 + 145),
        alpha.charCodeAt(4),
      ]
    })
  expect(await sample()).toEqual([0, 255, 0])
  await page.getByRole('button', { name: 'Split', exact: true }).click()
  expect(await sample()).toEqual([255, 0, 0])
  await page.getByText('Import details', { exact: true }).click()
  await expect(page.locator('.brush-report')).toContainText('Two — shape is stored in Procreate')
})

// ABR v1, one computed tip. Keep the standard regression independent of downloads.
function computedAbr() {
  const header = Buffer.alloc(10)
  header.writeUInt16BE(1, 0)
  header.writeUInt16BE(1, 2)
  header.writeUInt16BE(1, 4)
  header.writeUInt32BE(14, 6)
  const shape = Buffer.alloc(14)
  ;[12, 36, 50, 30, 85].forEach((value, i) => shape.writeUInt16BE(value, 4 + i * 2))
  return Buffer.concat([header, shape])
}

test('checks a brush pack through export and reload', async ({ page }) => {
  const path = process.env.ATELIER_BRUSH_EXAMPLE
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }),
  )
  await page.goto('/')
  await pick(page, [
    {
      name: path?.split(/[\\/]/).pop() || 'Computed.abr',
      buffer: path ? await readFile(path) : computedAbr(),
      mimeType: 'application/octet-stream',
    },
  ])
  await expect(page.locator('.brush-report')).toContainText(/Imported [1-9]\d* brush/)
  const name = await page.locator('.preset.selected').innerText()
  const exported = async () => {
    const next = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
    return readFile((await (await next).path())!)
  }
  const before = await exported()
  await page.getByTestId('artboard').evaluate((el) => {
    const box = el.getBoundingClientRect(),
      y = (box.top + box.height / 2) / innerHeight,
      x = (v: number) => (box.left + v * box.width) / innerWidth
    window.atelierPenBatch!([
      [x(0.4), y, true, 0.8, true],
      [x(0.6), y, true, 0.8, true],
      [x(0.6), y, false, 0, true],
    ])
  })
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled()
  expect((await exported()).equals(before)).toBe(false)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  expect((await exported()).equals(before)).toBe(true)
  await page.reload()
  await expect(page.locator('.preset.selected')).toHaveText(name.trim())
})
