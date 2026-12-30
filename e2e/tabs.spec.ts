import AxeBuilder from '@axe-core/playwright'
import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import sharp from 'sharp'

// The `tabs` block (bogd3v/micelio-cms#465): the island builds the row of tabs from the headings the server wrote

test('the tablist moves with the arrow keys and shows one panel', async ({ page }) => {
  await page.goto('/tabs-fields', { waitUntil: 'networkidle' })
  const block = page.locator('[data-section="tabs"][data-variant="tabs"]')
  await block.scrollIntoViewIfNeeded()
  const tabs = block.getByRole('tablist', { name: 'Sections' }).getByRole('tab')
  await expect(tabs).toHaveText(['Linux', 'macOS', 'Windows'])
  const panels = block.getByRole('tabpanel')
  await expect(panels).toHaveCount(1)
  await expect(block.getByRole('tabpanel', { name: 'Linux' })).toContainText('Run the installer')
  // The tab names the panel, so its heading leaves
  await expect(block.getByRole('heading')).toHaveCount(0)

  // One stop for the row, then the panel
  await tabs.first().focus()
  await page.keyboard.press('Tab')
  await expect(panels).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  for (const [key, name, text] of [['ArrowRight', 'macOS', 'Open the disk image.'], ['ArrowRight', 'Windows', 'Run install.exe.'], ['ArrowRight', 'Linux', 'Run the installer'], ['ArrowLeft', 'Windows', 'Run install.exe.'], ['Home', 'Linux', 'Run the installer'], ['End', 'Windows', 'Run install.exe.']] as const) {
    await page.keyboard.press(key)
    await expect(tabs.filter({ hasText: name })).toBeFocused()
    await expect(tabs.and(page.locator('[aria-selected="true"]'))).toHaveText([name])
    await expect(panels).toHaveCount(1)
    await expect(panels).toContainText(text)
  }
  const { violations } = await new AxeBuilder({ page }).include('[data-section="tabs"]').analyze()
  expect(violations).toEqual([])
})

test('a click selects a tab of its own block, and paper gets every panel under its heading', async ({ page }) => {
  await page.goto('/tabs-fields', { waitUntil: 'networkidle' })
  const pills = page.locator('[data-section="tabs"][data-variant="pills"]')
  await pills.scrollIntoViewIfNeeded()
  await pills.getByRole('tab', { name: 'pnpm' }).click()
  await expect(pills.getByRole('tabpanel')).toHaveText('Use pnpm add.', { useInnerText: true })
  await expect(page.locator('[data-variant="tabs"]').getByRole('tabpanel', { name: 'Linux' })).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('[data-section="tabs"] .myc-panels-item:visible')).toHaveCount(5)
  await expect(page.locator('[data-section="tabs"] .myc-panels-label:visible')).toHaveText(['Linux', 'macOS', 'Windows', 'npm', 'pnpm'])
  await expect(page.locator('.myc-panels-list:visible')).toHaveCount(0)
})

test('the icons are drawn in the style of the block, and an article has the block too', async ({ page, request }) => {
  const body = await (await request.get('/api/pages/tabs-fields?locale=en')).json() as { iconSymbols?: Record<string, string> }
  expect(Object.keys(body.iconSymbols ?? {}).sort()).toEqual(['myc-i-heart-filled', 'myc-i-leaf-filled'])
  await page.goto('/es/blog/guia-vue-composables', { waitUntil: 'networkidle' })
  const block = page.locator('.myc-article-content micelio-tabs')
  await expect(block).toHaveCSS('display', 'grid')
  await block.scrollIntoViewIfNeeded()
  const list = block.getByRole('tablist', { name: 'Secciones' })
  await expect(list.locator('use')).toHaveAttribute('href', '#myc-i-leaf')
  await list.getByRole('tab', { name: 'Con Nuxt' }).click()
  await expect(block.getByRole('tabpanel')).toHaveText('Nuxt lo importa solo.', { useInnerText: true })
})

/** The contrast of two colors, red, green and blue from 0 to 255 (WCAG 1.4.3). */
function contrast(one: number[], two: number[]): number {
  const [high, low] = [one, two].map((color) => {
    const [red, green, blue] = color.map(value => value / 255).map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue! + 0.05
  }).sort((a, b) => b - a)
  return high! / low!
}

/** The colors a rectangle of the viewport is painted with. Computed colors do not say it: forced colors paint a plate behind the text. */
async function painted(page: Page, clip: { x: number, y: number, width: number, height: number }): Promise<number[][]> {
  const data = await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer()
  return Array.from({ length: data.length / 3 }, (_, index) => [...data.subarray(index * 3, index * 3 + 3)])
}

/** What shows of a tab: how far its text stands out from what is behind it, its background, and the color 3px out of its edge, where the focus ring is. */
async function shown(page: Page, tab: Locator): Promise<{ text: number, background: number[], ring: number[] }> {
  const text = await tab.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element.lastChild!)
    const { x, y, width, height } = range.getBoundingClientRect()
    return { x, y, width, height }
  })
  const box = (await tab.boundingBox())!
  const middle = box.y + box.height / 2
  const [behind, ...rest] = await painted(page, text)
  const [background] = await painted(page, { x: box.x + 6, y: middle, width: 1, height: 1 })
  const [ring] = await painted(page, { x: box.x - 3, y: middle, width: 1, height: 1 })
  return { text: Math.max(...rest.map(color => contrast(behind!, color))), background: background!, ring: ring! }
}

for (const colorScheme of ['light', 'dark'] as const) {
  for (const variant of ['tabs', 'pills']) {
    test(`forced colors keep the selected tab readable and apart from the others (${variant}, ${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active', colorScheme })
      await page.goto('/tabs-fields', { waitUntil: 'networkidle' })
      const block = page.locator(`[data-section="tabs"][data-variant="${variant}"]`)
      await block.scrollIntoViewIfNeeded()
      const [first, second] = [block.getByRole('tab').first(), block.getByRole('tab').nth(1)]
      await expect(first).toHaveAttribute('aria-selected', 'true')
      // Clear of the sticky header, which would be what is painted there
      await first.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
      const [selected, other] = [await shown(page, first), await shown(page, second)]
      expect.soft(selected.text, 'the label of the selected tab').toBeGreaterThanOrEqual(4.5)
      expect.soft(other.text, 'the label of another tab').toBeGreaterThanOrEqual(4.5)
      expect.soft(contrast(selected.background, other.background), 'the selected tab against another').toBeGreaterThanOrEqual(3)

      await first.focus()
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowLeft')
      await expect(first).toBeFocused()
      const { ring } = await shown(page, first)
      expect.soft(contrast(ring, selected.ring), 'the focus ring of the selected tab').toBeGreaterThanOrEqual(3)
      // Both are the system's highlight, not a color of the theme
      expect.soft(ring, 'the color of the focus ring').toEqual(selected.background)
    })
  }
}

test.describe('at 320 px', () => {
  test.use({ viewport: { width: 320, height: 700 } })

  test('the row of tabs wraps and the page does not scroll sideways', async ({ page }) => {
    await page.goto('/tabs-fields', { waitUntil: 'networkidle' })
    const block = page.locator('micelio-tabs').first()
    await block.scrollIntoViewIfNeeded()
    await expect(block.getByRole('tab')).toHaveCount(3)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  })
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('every panel shows in order under its label', async ({ page }) => {
    await page.goto('/tabs-fields')
    const block = page.locator('[data-section="tabs"][data-variant="tabs"]')
    await expect(block.getByRole('heading', { level: 2 })).toHaveText(['Linux', 'macOS', 'Windows'])
    await expect(block.locator('.myc-panels-item:visible')).toHaveCount(3)
    await expect(block.getByRole('tab')).toHaveCount(0)
  })
})
