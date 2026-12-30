import { test, expect } from '@playwright/test'

// The `tabs` block (bogd3v/micelio-cms#465) in a static site, which has no Vue: the loader brings its island, and without scripts every panel shows

test('a static page builds the row of tabs', async ({ page }) => {
  await page.goto('/tabs-fields')
  const block = page.locator('micelio-tabs').first()
  await block.scrollIntoViewIfNeeded()
  await block.getByRole('tab', { name: 'macOS' }).click()
  await expect(block.getByRole('tabpanel')).toHaveText('Open the disk image.', { useInnerText: true })
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('a static article shows every panel under its label, with the styles of the block', async ({ page }) => {
    await page.goto('/es/blog/guia-vue-composables')
    const block = page.locator('.myc-panels')
    await expect(block).toHaveCSS('display', 'grid')
    await expect(block.getByRole('heading', { level: 3 })).toHaveText(['Con Vite', 'Con Nuxt'])
    await expect(block.locator('.myc-panels-item:visible')).toHaveCount(2)
  })
})
