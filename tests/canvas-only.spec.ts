import { expect, test } from '@playwright/test'

test('canvas-only mode fills the existing window and restores the workspace and stroke history', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'atelier:settings',
      JSON.stringify({ dockLeft: true, visible: ['Layers'] }),
    ),
  )
  await page.goto('/')
  const viewport = page.locator('.viewport')
  const entry = page.getByRole('button', { name: 'Canvas only', exact: true })
  const exit = page.getByRole('button', { name: 'Show panels' })
  await expect(page.locator('.studio')).not.toHaveAttribute('inert', '')
  const original = await viewport.boundingBox()
  const originalWindow = await page.evaluate(() => [screenX, screenY, outerWidth, outerHeight])
  await entry.click()
  expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true)
  expect(await page.evaluate(() => [screenX, screenY, outerWidth, outerHeight])).toEqual(
    originalWindow,
  )
  await expect(exit).toBeVisible()
  await expect
    .poll(() =>
      viewport.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return r.x === 0 && r.y === 0 && r.width === innerWidth && r.height === innerHeight
      }),
    )
    .toBe(true)
  for (const selector of ['.mast', '.options', '.tabbar', '.rail', '.dock', '.studio-footer'])
    await expect(page.locator(selector)).toBeHidden()
  const view = (await viewport.boundingBox())!
  for (const side of ['left', 'right']) {
    const handle = page.getByRole('button', { name: 'Rotate view from ' + side + ' corner' })
    const r = (await handle.boundingBox())!
    expect(r.y).toBeLessThan(20)
    expect(side === 'left' ? r.x : view.width - r.x - r.width).toBeLessThan(20)
    await handle.focus()
    await page.keyboard.press('ArrowRight')
  }
  const slider = page.getByRole('slider', { name: 'Canvas zoom' })
  await slider.focus()
  await page.keyboard.press('Home')
  await expect(slider).toHaveAttribute('aria-valuetext', '1%')
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
  await expect(slider).toHaveAttribute('aria-valuetext', '2%')
  // Exercise the tablet's raw tip fallback independently of platform-generated pointer events.
  await slider.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const y = (r.y + r.height / 2) / innerHeight
    for (const [fraction, down] of [
      [0.4, true],
      [0.55, true],
      [0.55, false],
    ] as const)
      window.atelierPenBatch!([
        [
          (r.x + r.width * fraction) / innerWidth,
          y,
          down,
          down ? 0.55 : 0,
          true,
          down ? 400 : 0,
          8191,
        ],
      ])
  })
  await expect.poll(() => slider.getAttribute('aria-valuetext')).not.toBe('2%')
  await expect(page.locator('.studio-footer button').filter({ hasText: 'Undo' })).toBeDisabled()
  await page.mouse.click(view.width / 2, view.height / 2)
  await exit.click()
  await expect(entry).toBeVisible()
  await expect.poll(() => viewport.boundingBox()).toEqual(original)
  await expect(page.locator('[data-panel="Layers"]')).toBeVisible()
  await expect(page.locator('[data-panel="Color"]')).toBeHidden()
  await expect(page.getByRole('spinbutton', { name: 'View rotation' })).toHaveValue('30')
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled()
  await page.keyboard.press('F11')
  await expect(exit).toBeVisible()
  await slider.focus()
  await page.keyboard.press('Escape')
  await expect(entry).toBeVisible()
})

test('a window pointer can finish a pencil stroke when the native monitor is silent', async ({
  page,
}) => {
  await page.goto('/')
  const canvas = page.getByTestId('artboard')
  await expect(page.locator('.studio')).not.toHaveAttribute('inert', '')
  await canvas.evaluate(async (el) => {
    const { penPointerFallback } = await import('/src/input/penPointerFallback.ts')
    const fallback = penPointerFallback(el, () => false)
    el.addEventListener(
      'pointerdown',
      (e) => {
        if (e.isTrusted && el.dataset.nativeNext)
          setTimeout(() => {
            el.dataset.accepted = String(fallback.acceptNative())
          })
      },
      true,
    )
    for (const event of [
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'lostpointercapture',
    ])
      el.addEventListener(event, fallback.handle, true)
  })
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.5, { steps: 5 })
  await expect.poll(() => page.locator('.brush-ring').isVisible()).toBe(true)
  await page.mouse.up()
  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  await expect(undo).toBeEnabled()
  await undo.click()
  await expect(undo).toBeDisabled()
  // An overlapping native contact owns the next stroke. WebKit must not add a second mark.
  await canvas.evaluate((el) => {
    el.dataset.nativeNext = '1'
  })
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.up()
  await expect(canvas).toHaveAttribute('data-accepted', 'true')
  await expect(undo).toBeDisabled()
})
