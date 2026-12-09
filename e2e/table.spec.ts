import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

test.use({ viewport: { width: 320, height: 700 } })

// The box is wider inside than it shows, it scrolls, and the page has nothing to scroll sideways to
async function expectScrollingBox(page: Page, box: Locator): Promise<void> {
  const size = await box.evaluate(element => ({ shown: element.clientWidth, content: element.scrollWidth }))
  expect(size.shown).toBeLessThanOrEqual(320)
  expect(size.content).toBeGreaterThan(size.shown)
  // Only a scroll container keeps a scroll position
  expect(await box.evaluate((element) => {
    element.scrollLeft = element.scrollWidth
    return element.scrollLeft
  })).toBeGreaterThan(0)
  expect(await page.evaluate(() => {
    window.scrollTo(10_000, window.scrollY)
    return [window.scrollX, document.documentElement.scrollWidth]
  })).toEqual([0, 320])
}

test('a wide table scrolls inside its box at 320 px and the page does not', async ({ page }) => {
  await page.goto('/wide-table', { waitUntil: 'networkidle' })
  const box = page.locator('[data-section="table"] .myc-table')
  await expectScrollingBox(page, box)
  // Scrolled to the end, the last column is in the box and the caption has stayed in it
  const outer = (await box.boundingBox())!
  for (const inside of [box.locator('thead th').last(), box.locator('.myc-table-caption')]) {
    const bounds = (await inside.boundingBox())!
    expect(bounds.x).toBeGreaterThanOrEqual(outer.x - 1)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(outer.x + outer.width + 1)
  }
})

test('a wide table of an article scrolls inside its box too, and the keyboard scrolls it', async ({ page }) => {
  await page.goto('/es/blog/guia-vue-composables', { waitUntil: 'networkidle' })
  const box = page.locator('.myc-article-content .myc-table')
  await expect(box.locator('caption')).toHaveText('Comparación de las formas de compartir estado entre componentes.')
  // table.css comes after prose.css, so `.myc-prose table` does not give the table margins of its own
  await expect(box.locator('table')).toHaveCSS('margin-top', '0px')
  await expectScrollingBox(page, box)
  await box.evaluate((element) => {
    element.scrollLeft = 0
  })
  await box.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => box.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('the table is the whole block: caption, headers with their scope and cells', async ({ page }) => {
    await page.goto('/wide-table')
    const table = page.getByRole('table', { name: /^Harvest of each crop by month/ })
    await expect(table.getByRole('columnheader')).toHaveCount(8)
    await expect(table.locator('th[scope="row"]')).toHaveText(['Lettuce', 'Tomatoes'])
    await expect(table.locator('tbody td')).toHaveCount(14)
  })
})
