import { test, expect } from '@playwright/test'

// The lightbox island of a gallery (bogd3v/micelio-cms#446): it opens a picture from its thumbnail once the gallery is near the viewport, and the link to the file
// is what the visitor gets before that, with a modified click and without the island.
const ARTICLE = '/es/blog/guia-vue-composables'

test('a thumbnail opens its picture in a dialog with its caption and credit, and Escape closes it', async ({ page }) => {
  await page.goto(ARTICLE)
  const grid = page.locator('[data-section="gallery"][data-variant="grid"]')
  await grid.scrollIntoViewIfNeeded()
  await expect(grid.locator('micelio-lightbox[data-state="ready"]')).toHaveCount(1)
  await grid.locator('li a').nth(1).click()
  const dialog = page.locator('micelio-lightbox dialog[open]')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('img')).toHaveAttribute('src', /\/uploads\/laguna\.png$/)
  await expect(dialog.locator('figcaption')).toContainText('Laguna.')
  await expect(dialog.locator('nav')).toContainText('Imagen 2 de 2')
  await page.keyboard.press('ArrowLeft')
  await expect(dialog.locator('img')).toHaveAttribute('src', /\/uploads\/frailejon\.png$/)
  await expect(dialog.locator('figcaption')).toContainText('Frailejones.')
  await page.keyboard.press('Escape')
  await expect(page.locator('micelio-lightbox dialog[open]')).toHaveCount(0)
})

test('a click with a modifier keeps the link to the file', async ({ page }) => {
  await page.goto(ARTICLE)
  const link = page.locator('[data-section="gallery"][data-variant="grid"] li a').first()
  await link.scrollIntoViewIfNeeded()
  await expect(page.locator('micelio-lightbox[data-state="ready"]').first()).toBeAttached()
  // The lightbox leaves the click alone: a listener above it sees the event not prevented (and stops the window the browser would open)
  const prevented = await page.evaluate(() => new Promise<boolean>((resolve) => {
    addEventListener('click', (event) => {
      resolve(event.defaultPrevented)
      event.preventDefault()
    }, { once: true })
    document.querySelector<HTMLAnchorElement>('[data-section="gallery"][data-variant="grid"] li a')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }))
  }))
  expect(prevented).toBe(false)
  await expect(link).toHaveAttribute('href', /\/uploads\/frailejon\.png$/)
  await expect(page.locator('micelio-lightbox dialog[open]')).toHaveCount(0)
})

test('the slider shows one slide at a time and opens the one on show in the lightbox', async ({ page }) => {
  await page.goto(ARTICLE)
  const slider = page.locator('figure.myc-slider').last()
  await slider.scrollIntoViewIfNeeded()
  await expect(slider.locator('micelio-lightbox[data-state="ready"]')).toHaveCount(1)
  await slider.getByRole('button', { name: 'Siguiente diapositiva' }).click()
  await expect(slider.locator('figcaption .myc-fig-cap')).toHaveText(/^Fig\. \d+ Laguna\.$/)
  await slider.locator('.myc-slider-slide-active a').click()
  await expect(page.locator('micelio-lightbox dialog[open] img')).toHaveAttribute('src', /\/uploads\/laguna\.png$/)
})

test('the keys of the lightbox do not move the carousel behind it', async ({ page }) => {
  await page.goto(ARTICLE)
  const slider = page.locator('figure.myc-slider').last()
  await slider.scrollIntoViewIfNeeded()
  await expect(slider.locator('micelio-lightbox[data-state="ready"]')).toHaveCount(1)
  const active = slider.locator('.myc-slider-slide-active')
  const before = await active.locator('a').getAttribute('href')
  await active.locator('a').click()
  const dialog = page.locator('micelio-lightbox dialog[open]')
  await expect(dialog.locator('img')).toHaveAttribute('src', /\/uploads\/frailejon\.png$/)
  await page.keyboard.press('ArrowRight')
  await expect(dialog.locator('img')).toHaveAttribute('src', /\/uploads\/laguna\.png$/)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(slider.locator('.myc-slider-slide-active a')).toHaveAttribute('href', before ?? '')
  await expect(slider.locator('.myc-slider-slide-active a')).toBeFocused()
})

// The arrows and the counter of the slider (bogd3v/micelio#1103): a pointer that hovers shows them on hover, a touch screen at rest, and the keyboard the counter
const SLIDER_PARTS = ['.myc-slider-prev', '.myc-slider-next', '.myc-slider-count'] as const

test('on a touch screen the slider shows its arrows and its counter at rest', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL!, hasTouch: true, isMobile: true, colorScheme: 'light' })
  const page = await context.newPage()
  await page.goto(ARTICLE)
  expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true)
  const slider = page.locator('figure.myc-slider').last()
  await slider.scrollIntoViewIfNeeded()
  for (const part of SLIDER_PARTS) {
    await expect(slider.locator(part)).toHaveCSS('opacity', '1')
  }
  await context.close()
})

test('with a pointer that hovers the slider shows its arrows and counter only on hover', async ({ page }) => {
  await page.goto(ARTICLE)
  expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(true)
  const slider = page.locator('figure.myc-slider').last()
  await slider.scrollIntoViewIfNeeded()
  await page.mouse.move(0, 0)
  for (const part of SLIDER_PARTS) {
    await expect(slider.locator(part)).toHaveCSS('opacity', '0')
  }
  await slider.locator('.myc-slider-media').hover()
  for (const part of SLIDER_PARTS) {
    await expect(slider.locator(part)).toHaveCSS('opacity', '1')
  }
})

test('the slider shows its counter while focus is within it', async ({ page }) => {
  await page.goto(ARTICLE)
  const slider = page.locator('figure.myc-slider').last()
  await slider.scrollIntoViewIfNeeded()
  await page.mouse.move(0, 0)
  const count = slider.locator('.myc-slider-count')
  await expect(count).toHaveCSS('opacity', '0')
  await slider.getByRole('button', { name: 'Ir a diapositiva 1' }).focus()
  await expect(count).toHaveCSS('opacity', '1')
  await page.evaluate(() => (document.activeElement as HTMLElement).blur())
  await expect(count).toHaveCSS('opacity', '0')
})
