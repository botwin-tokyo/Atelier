import { expect, test } from '@playwright/test'

test('Color restores a hidden panel and its triangle stays centered across hues', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'atelier:settings',
      JSON.stringify({ visible: ['Layers'], collapsed: ['Color'] }),
    ),
  )
  await page.goto('/')
  await page.getByRole('button', { name: 'Show color selector' }).click()
  const wheel = page.locator('[data-panel="Color"] canvas').first()
  await expect(wheel).toBeVisible()
  // Keep the selection marker inside the triangle when measuring its painted edges.
  for (const [field, value] of [
    ['S', '50'],
    ['V', '70'],
  ]) {
    const input = page.getByRole('spinbutton', { name: field, exact: true })
    await input.fill(value)
    await input.press('Enter')
  }
  for (const hue of [0, 120, 240]) {
    const h = page.getByRole('spinbutton', { name: 'H', exact: true })
    await h.fill(String(hue))
    await h.press('Enter')
    await expect
      .poll(() =>
        wheel.evaluate((el) => {
          const c = el as HTMLCanvasElement,
            n = c.width / 180,
            data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
          let left = c.width,
            right = 0,
            top = c.height,
            bottom = 0
          for (let y = 0; y < c.height; y++)
            for (let x = 0; x < c.width; x++) {
              if (Math.hypot(x / n - 90, y / n - 90) > 67 || data[4 * (y * c.width + x) + 3] < 100)
                continue
              left = Math.min(left, x)
              right = Math.max(right, x)
              top = Math.min(top, y)
              bottom = Math.max(bottom, y)
            }
          return (
            Math.max(
              Math.abs((left + right + 1) / 2 - c.width / 2),
              Math.abs((top + bottom + 1) / 2 - c.height / 2),
            ) / n
          )
        }),
      )
      .toBeLessThanOrEqual(1.5)
  }
})

test('both corner handles rotate the view without adding ink history', async ({ page }) => {
  await page.goto('/')
  const angle = page.getByRole('spinbutton', { name: 'View rotation' })
  for (const side of ['left', 'right']) {
    const handle = page.getByRole('button', { name: 'Rotate view from ' + side + ' corner' })
    await handle.scrollIntoViewIfNeeded()
    const rect = (await handle.boundingBox())!,
      canvas = (await page.locator('.viewport').boundingBox())!
    expect(rect.y + rect.height).toBeLessThanOrEqual(canvas.y)
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + 75, { steps: 8 })
    await page.mouse.up()
    expect(Math.abs(Number(await angle.inputValue()))).toBeGreaterThan(1)
    await handle.focus()
    await page.keyboard.press('Home')
    await expect(angle).toHaveValue('0')
  }
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled()
})

test('stylus switches trigger one action per press and respect remapping', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.studio')).not.toHaveAttribute('inert', '')
  const board = page.getByTestId('artboard')
  await board.evaluate((el) => {
    const r = el.getBoundingClientRect(),
      x = (r.x + r.width * 0.45) / innerWidth,
      y = (r.y + r.height * 0.5) / innerHeight
    window.atelierPenBatch!([
      [x, y, true, 0.5, true, 4096, 8191],
      [x + 0.03, y, true, 0.4, true, 3000, 8191],
      [x + 0.05, y, false, 0, true, 0, 8191],
    ])
  })
  async function press(mask: number) {
    await board.evaluate((el, m) => {
      const r = el.getBoundingClientRect(),
        x = (r.x + r.width * 0.4) / innerWidth,
        y = (r.y + r.height * 0.4) / innerHeight
      for (const bits of [m, m, 0])
        window.atelierPenBatch!([
          [x, y, false, 0, true, 0, 8191, false, 0, 0, false, false, false, bits],
        ])
    }, mask)
  }
  await press(1)
  await expect(page.getByRole('button', { name: 'Eraser', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await press(1)
  await expect(page.getByRole('button', { name: 'Brush', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await press(2)
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Preferences…' }).click()
  await page.getByRole('tab', { name: 'Input' }).click()
  await page.getByLabel('Pen button 2').selectOption('eraser')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await press(2)
  await expect(page.getByRole('button', { name: 'Eraser', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('nib-only taps open every title menu and operate its commands and submenus', async ({
  page,
}) => {
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => typeof window.atelierPenBatch)).toBe('function')
  async function tap(name: string) {
    const item = page.getByRole('menuitem', { name, exact: true })
    await expect(item).toBeVisible()
    await item.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const x = (rect.left + rect.width / 2) / innerWidth
      const y = (rect.top + rect.height / 2) / innerHeight
      window.atelierPenBatch!([
        [x, y, true, 0.4, true, 3200, 8191],
        [x, y, false, 0, true, 0, 8191],
      ])
    })
  }
  for (const name of [
    'File',
    'Edit',
    'Image',
    'Layer',
    'Select',
    'Filter',
    'View',
    'Window',
    'Help',
  ]) {
    await tap(name)
    await expect(page.getByRole('menu', { name, exact: true })).toBeVisible()
  }
  await tap('Image')
  await tap('Mode ▸')
  await expect(page.getByRole('menuitem', { name: '16-bit' })).toBeDisabled()
  await tap('Help')
  await tap('About Atelier')
  await expect(page.getByRole('dialog', { name: 'About Atelier' })).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
})
