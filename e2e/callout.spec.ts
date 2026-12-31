import AxeBuilder from '@axe-core/playwright'
import { test, expect } from '@playwright/test'

// The `callout` block (bogd3v/micelio-cms#464): the four kinds of `/callout-fields`, and the one of an article

test('every kind shows its name, its role and its icon, with the script of a body left out', async ({ page }) => {
  await page.goto('/callout-fields', { waitUntil: 'networkidle' })
  const callouts = page.locator('[data-section="callout"] .myc-callout')
  // The fifth has no text
  await expect(callouts).toHaveCount(4)
  await expect(callouts.locator('.myc-callout-label')).toHaveText(['Note', 'Tip', 'Warning', 'Danger'])
  await expect(callouts.locator('.myc-callout-title')).toHaveText(['Before you sow', 'Mind the frost', 'Do not eat the leaves'])
  expect(await callouts.evaluateAll(all => all.map(callout => callout.getAttribute('role')))).toEqual(['note', 'note', 'note', 'alert'])
  expect(await callouts.locator('use').evaluateAll(icons => icons.map(icon => icon.getAttribute('href')))).toEqual(['#myc-i-info-circle', '#myc-i-leaf-filled', '#myc-i-alert-triangle', '#myc-i-alert-octagon'])
  // Each icon is in the page's sprite, so it draws
  for (const icon of await callouts.locator('svg.myc-icon use').all()) expect(await icon.evaluate(use => document.querySelector(use.getAttribute('href')!)?.tagName)).toBe('symbol')
  await expect(callouts.last().locator('script')).toHaveCount(0)
  const { violations } = await new AxeBuilder({ page }).include('[data-section="callout"]').analyze()
  expect(violations).toEqual([])
})

test('the response carries the symbol of a default icon, which a client-side navigation draws', async ({ request }) => {
  const body = await (await request.get('/api/pages/callout-fields?locale=en')).json() as { iconSymbols?: Record<string, string> }
  expect(Object.keys(body.iconSymbols ?? {}).sort()).toEqual(['myc-i-alert-octagon', 'myc-i-alert-triangle', 'myc-i-info-circle', 'myc-i-leaf-filled'])
})

test('a wide callout fills its section, and one with no width keeps its measure', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/callout-fields', { waitUntil: 'networkidle' })
  const widths = await page.locator('[data-section="callout"] .myc-callout').evaluateAll(all => all.map(callout => callout.getBoundingClientRect().width / callout.parentElement!.clientWidth))
  expect(widths[2]!).toBeGreaterThan(0.95)
  expect(widths[0]!).toBeLessThan(0.8)
})

test('an article has the block, wider than its text', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/es/blog/guia-vue-composables', { waitUntil: 'networkidle' })
  const callout = page.locator('.myc-article-content .myc-callout')
  await expect(callout).toHaveAttribute('role', 'alert')
  await expect(callout.locator('.myc-callout-label')).toHaveText('Peligro')
  await expect(callout.locator('use')).toHaveAttribute('href', '#myc-i-heart-filled')
  await expect(callout.locator('.myc-callout-body strong')).toHaveText('desarrollo')
  // The space between its two paragraphs, and none after the last
  expect(await callout.locator('.myc-callout-body .myc-prose p').evaluateAll(all => all.map(text => getComputedStyle(text).marginBottom))).toEqual(['24px', '0px'])
  expect(await callout.evaluate(element => element.getBoundingClientRect().width - element.parentElement!.clientWidth)).toBeGreaterThan(0)
})

test.describe('without JavaScript, at 320 px', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 700 } })

  test('the block is whole and the page does not scroll sideways', async ({ page }) => {
    await page.goto('/callout-fields')
    await expect(page.locator('.myc-callout:visible')).toHaveCount(4)
    await expect(page.locator('.myc-callout-label').first()).toHaveText('Note')
    // Nothing is past the edge of its callout or of the screen, where the page would cut it off, with no width and with `full`
    const past = await page.locator('.myc-callout').evaluateAll(all => all.map((callout) => {
      const edge = Math.min(callout.getBoundingClientRect().right, innerWidth)
      return [callout, ...callout.querySelectorAll('.myc-callout-label, .myc-callout-body, pre, td, th')].filter(part => part.getBoundingClientRect().right > edge).map(part => part.tagName)
    }))
    expect(past).toEqual([[], [], [], []])
    // Each long line of code scrolls in its own box
    expect(await page.locator('.myc-callout pre').evaluateAll(all => all.map(pre => pre.scrollWidth > pre.clientWidth))).toEqual([true, true])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  })
})
