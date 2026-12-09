import { test, expect } from '@playwright/test'

// The `table` block (bogd3v/micelio-cms#449) is itself in a static site: styled with no script, and the box scrolls, not the page.
test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 700 } })

test('a static article with a table carries its styles and scrolls it inside its box', async ({ page }) => {
  await page.goto('/es/blog/guia-vue-composables')
  const box = page.locator('.myc-table')
  await expect(box).toHaveCSS('overflow-x', 'auto')
  // `.myc-prose table` would give it margins of its own and its own type size
  await expect(box.locator('table')).toHaveCSS('margin-top', '0px')
  await expect(box.locator('table')).not.toHaveCSS('font-size', '15px')
  expect(await box.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})
