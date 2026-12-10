import { test, expect } from '@playwright/test'

// A gallery of an article (bogd3v/micelio-cms#446) in a static site, which runs no script: every picture links to its file with its caption and credit under it, and
// the slider shows its first slide, with its caption and credit and with no control to press.
test.use({ javaScriptEnabled: false })

test('a static article with galleries links every picture to its file and shows the first slide of the slider', async ({ page }) => {
  await page.goto('/es/blog/guia-vue-composables')

  const grid = page.locator('[data-section="gallery"][data-variant="grid"]')
  await expect(grid.locator('li.myc-section-item')).toHaveCount(2)
  // The build copies the files and points each link at its copy: the CMS is not there once the site is served
  await expect(grid.locator('li a[href^="/_media/"][href$="-frailejon.png"]')).toHaveCount(1)
  await expect(grid.locator('li a[href^="/_media/"][href$="-laguna.png"]')).toHaveCount(1)
  const copy = await grid.locator('li a').first().getAttribute('href')
  expect((await page.request.get(copy!)).status()).toBe(200)
  await expect(grid.locator('li').first().locator('figcaption .myc-fig-cap')).toHaveText('Frailejones.')
  await expect(grid.locator('li').first().locator('figcaption .myc-credit')).toContainText('Alejandro Ramírez')

  // The gallery stored before `items`, which has plain files
  const old = page.locator('[data-section="gallery"][data-variant="masonry"]')
  await expect(old.locator('li.myc-section-item a')).toHaveCount(2)

  const slider = page.locator('figure.myc-slider').last()
  await expect(slider.locator('button')).toHaveCount(0)
  await expect(slider.locator('.myc-slider-slide').nth(0)).toHaveCSS('opacity', '1')
  await expect(slider.locator('.myc-slider-slide').nth(1)).toHaveCSS('opacity', '0')
  await expect(slider.locator('figcaption .myc-fig-cap')).toHaveText(/^Fig\. \d+ Frailejones\.$/)
  await expect(slider.locator('figcaption .myc-credit')).toContainText('Alejandro Ramírez')
  await expect(slider.locator('.myc-slider-slide a').first()).toHaveAttribute('href', /^\/_media\/.+-frailejon\.png$/)
})
