import { test, expect } from '@playwright/test'
test('rotation and typed zoom update the navigator, and canvas resize is undoable', async ({
  page,
}) => {
  await page.goto('/')
  const zoom = page.getByRole('textbox', { name: 'Zoom percent', exact: true })
  await zoom.fill('0.67')
  await zoom.press('Enter')
  await expect(page.getByLabel('Navigator zoom')).toHaveValue('67%')
  const quad = page.locator('.nav-thumb polygon'),
    before = await quad.getAttribute('points')
  await page.getByLabel('View rotation').fill('30')
  await expect(quad).not.toHaveAttribute('points', before!)
  await page.getByTitle('Canvas size', { exact: true }).click()
  await page.getByLabel('Width', { exact: true }).fill('2000')
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(page.locator('.dimensions')).toContainText('2000 × 2000')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.locator('.dimensions')).toContainText('3000 × 2000')
})
