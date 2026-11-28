import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
test('the studio is accessible and F6 cycles through all six regions', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('listbox', { name: 'Layers', exact: true })).toBeAttached()
  const audit = await new AxeBuilder({ page }).analyze()
  expect(
    audit.violations
      .filter((v) => v.impact === 'critical' || v.impact === 'serious')
      .map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
  ).toEqual([])
  for (const region of ['.app-menu', '.options', '.rail', '.viewport', '.dock', '.studio-footer']) {
    await page.keyboard.press('F6')
    await expect
      .poll(() => page.evaluate((s) => !!document.activeElement?.closest(s), region))
      .toBe(true)
  }
  await page.keyboard.press('Control+Shift+Alt+p')
  await expect(page.locator('.performance-panel')).toBeVisible()
  await page.keyboard.press('Control+Shift+Alt+p')
  await expect(page.locator('.performance-panel')).toHaveCount(0)
})
test('batched pressure and hover samples produce undoable strokes', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.studio')).not.toHaveAttribute('inert', '')
  const board = page.getByTestId('artboard')
  await expect(board).toBeVisible()
  await board.evaluate((el) => {
    const r = el.getBoundingClientRect()
    for (let line = 0; line < 6; line++) {
      const x = (r.left + r.width * 0.25) / innerWidth,
        y = (r.top + r.height * (0.3 + line * 0.05)) / innerHeight
      const samples: Parameters<NonNullable<typeof window.atelierPenBatch>>[0] = []
      for (let i = 0; i < 40; i++) {
        const p = (i + 1) / 40
        samples.push([
          x + 0.1 * p,
          y + 0.01 * Math.sin(i / 6),
          true,
          p,
          true,
          Math.round(p * 8191),
          8191,
        ])
      }
      samples.push([x + 0.1, y, false, 0, true, 0, 8191])
      window.atelierPenBatch!(samples)
    }
  })
  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  for (let i = 0; i < 6; i++) {
    await expect(undo).toBeEnabled()
    await undo.click()
  }
  await expect(undo).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeEnabled()
})

test('normal writing calibrates the pen and survives restart', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Calibrate pen', exact: true }).click()
  await page.getByLabel('Draw here').evaluate((el) => {
    const r = el.getBoundingClientRect(),
      y = (r.top + r.height * 0.5) / innerHeight
    const samples: Parameters<NonNullable<typeof window.atelierPenBatch>>[0] = []
    for (let i = 0; i < 30; i++)
      samples.push([
        (r.left + r.width * (0.2 + i / 100)) / innerWidth,
        y,
        true,
        0.09 + i / 1000,
        true,
        800,
        8191,
      ])
    samples.push([0.5, y, false, 0, true, 0, 8191])
    window.atelierPenBatch!(samples)
  })
  await expect(page.getByText('Pressure calibrated. Return to sketch to try it.')).toBeVisible()
  await page.getByRole('button', { name: 'Return to sketch' }).click()
  await expect.poll(() => page.evaluate(() => typeof window.atelierPenBatch)).toBe('function')
  await page.reload()
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('atelier:settings')!).fullForce),
  ).toBeCloseTo(0.137, 2)
})
