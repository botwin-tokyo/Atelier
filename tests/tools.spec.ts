import { test, expect } from '@playwright/test'
test('shape, editable text and non-destructive crop run through the toolbox', async ({ page }) => {
  await page.goto('/')
  const board = page.getByTestId('artboard'),
    r = (await board.boundingBox())!,
    x = r.x + r.width * 0.35,
    y = r.y + r.height * 0.35
  await page.keyboard.press('u')
  await page.getByLabel('Filled', { exact: true }).check()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 30)
  await page.mouse.up()
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Text', exact: true }).click()
  await page.mouse.click(x, y)
  const text = page.getByRole('textbox', { name: 'Layer text' })
  await text.fill('Study')
  await text.press('Escape')
  await expect(page.getByRole('option', { name: 'Study', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Crop', exact: true }).click()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 90, y + 75)
  await page.mouse.up()
  await page.keyboard.press('Enter')
  await expect(page.locator('.dimensions')).not.toContainText('3000')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.locator('.dimensions')).toContainText('3000')
})
