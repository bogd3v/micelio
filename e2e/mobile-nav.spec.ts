import { test, expect } from '@playwright/test'
import { tabThroughDialog } from './fixtures/focus'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

test('shows the tab bar without horizontal scroll', async ({ page }) => {
  for (const path of ['/', '/blog', '/about', '/blog/understanding-vue-composables']) {
    await page.goto(path, { waitUntil: 'networkidle' })
    const tabs = page.getByRole('navigation', { name: 'Bottom navigation' })
    await expect(tabs).toBeVisible()
    await expect(tabs).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
})

test('keeps the footer clear of the tab bar', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const footer = await page.locator('footer').last().boundingBox()
  const tabs = await page.getByRole('navigation', { name: 'Bottom navigation' }).boundingBox()
  expect(footer!.y + footer!.height).toBeLessThanOrEqual(tabs!.y + 1)
})

test('navigates with the tab bar', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  const tabs = page.getByRole('navigation', { name: 'Bottom navigation' })
  await expect(tabs.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  await tabs.getByRole('link', { name: 'Blog' }).click()
  await expect(page).toHaveURL(/\/blog$/)
  await expect(tabs.getByRole('link', { name: 'Blog' })).toHaveAttribute('aria-current', 'page')
  await tabs.getByRole('button', { name: 'Search' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('opens the menu sheet and closes it with the button, Esc and the backdrop', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  const menuTab = page.getByRole('navigation', { name: 'Bottom navigation' }).getByRole('button', { name: 'Menu' })
  const sheet = page.getByRole('dialog', { name: 'Menu' })

  await menuTab.click()
  await expect(sheet).toBeVisible()
  await expect(menuTab).toHaveAttribute('aria-expanded', 'true')
  await sheet.getByRole('button', { name: 'Close menu' }).click()
  await expect(sheet).toBeHidden()
  await expect(menuTab).toBeFocused()
  await expect(menuTab).toHaveAttribute('aria-expanded', 'false')

  await menuTab.click()
  await expect(sheet).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(menuTab).toBeFocused()

  await page.getByRole('button', { name: 'Open menu' }).click()
  await expect(sheet).toBeVisible()
  await page.mouse.click(195, 20)
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeFocused()
})

test('keeps Tab inside the sheet or on the browser UI, never on the page behind', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await page.getByRole('navigation', { name: 'Bottom navigation' }).getByRole('button', { name: 'Menu' }).click()
  const sheet = page.getByRole('dialog', { name: 'Menu' })
  await expect(sheet).toBeVisible()
  await tabThroughDialog(page, sheet, 20)
})

test('closes the sheet when swiped down', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await page.getByRole('navigation', { name: 'Bottom navigation' }).getByRole('button', { name: 'Menu' }).click()
  const sheet = page.getByRole('dialog', { name: 'Menu' })
  await expect(sheet).toBeVisible()
  const grip = await sheet.locator('.myc-sheet-handle').boundingBox()
  const x = grip!.x + grip!.width / 2
  const y = grip!.y + grip!.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + 60, { steps: 4 })
  await page.mouse.move(x, y + 160, { steps: 4 })
  await page.mouse.up()
  await expect(sheet).toBeHidden()
})

test('navigates from the sheet and filters by topic', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  const menuTab = page.getByRole('navigation', { name: 'Bottom navigation' }).getByRole('button', { name: 'Menu' })
  const sheet = page.getByRole('dialog', { name: 'Menu' })

  await menuTab.click()
  await sheet.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'About' }).click()
  await expect(page).toHaveURL(/\/about$/)
  await expect(sheet).toBeHidden()

  await menuTab.click()
  await sheet.getByRole('link', { name: 'Linux' }).click()
  await expect(page).toHaveURL(/\/blog\/category\/linux$/)
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Linux Server Hardening Guide', level: 3 })).toBeVisible()
})

test('changes theme and language from the sheet', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  const menuTab = page.getByRole('navigation', { name: 'Bottom navigation' }).getByRole('button', { name: 'Menu' })
  await menuTab.click()
  const sheet = page.getByRole('dialog', { name: 'Menu' })
  await sheet.getByRole('group', { name: 'Color theme' }).getByRole('button', { name: 'Night' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'noche')
  await sheet.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'Español' }).click()
  await expect(page).toHaveURL(/\/es$/)
  await expect(page.getByRole('dialog', { name: 'Menú' })).toBeHidden()
})

test('keeps the blog filters when switching language from the sheet', async ({ page }) => {
  await page.goto('/blog/tag/vue?sort=fediverse', { waitUntil: 'networkidle' })
  await page.getByRole('navigation', { name: 'Bottom navigation' }).getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('group', { name: 'Language' }).getByRole('button', { name: 'Español' }).click()
  await expect(page).toHaveURL(/\/es\/blog\/tag\/vue\?sort=fediverse$/)
})

test('hides the tab bar on desktop and leaves the page as it is', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/', { waitUntil: 'networkidle' })
  await expect(page.getByRole('navigation', { name: 'Bottom navigation' })).toBeHidden()
  await page.getByRole('region', { name: 'Privacy notice' }).getByRole('button', { name: 'Got it' }).click()
  await expect(page.locator('.myc-privacy-notice')).toHaveCount(0)
  expect(await page.evaluate(() => getComputedStyle(document.body).paddingBottom)).toBe('0px')
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom)).toBe('0px')
})

test('keeps the end of the page clear of the privacy notice on desktop', async ({ page }) => {
  for (const width of [800, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/', { waitUntil: 'networkidle' })
    const notice = page.locator('.myc-privacy-notice')
    await expect(notice).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const noticeBox = await notice.boundingBox()
    const footerBox = await page.locator('footer').last().boundingBox()
    expect(footerBox!.y + footerBox!.height, `${width} px`).toBeLessThanOrEqual(noticeBox!.y + 1)
  }
})

test('opens the menu on the first tap after a swipe closed it', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  const menuTab = page.getByRole('navigation', { name: 'Bottom navigation' }).getByRole('button', { name: 'Menu' })
  const sheet = page.getByRole('dialog', { name: 'Menu' })
  await menuTab.tap()
  await expect(sheet).toBeVisible()
  // The sheet slides in: the grip is read where it stops
  await sheet.evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)))
  const grip = (await sheet.locator('.myc-sheet-handle').boundingBox())!
  const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }
  // A flick, which the browser turns into a fling unless the grip keeps the gesture. `page.mouse` and `page.touchscreen`
  // cannot send one, so it goes through the debugging protocol (Chromium). The timestamps fix the finger's speed whatever the load
  const touch = await page.context().newCDPSession(page)
  let at = Date.now() / 1000
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: typeof from[]) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints, timestamp: (at += 0.016) })
  await send('touchStart', [from])
  for (let down = 40; down <= 240; down += 40) await send('touchMove', [{ x: from.x, y: from.y + down }])
  await send('touchEnd', [])
  await expect(sheet).toBeHidden()
  await menuTab.tap()
  await expect(sheet).toBeVisible()
})
