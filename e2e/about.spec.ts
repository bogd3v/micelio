import { test, expect } from '@playwright/test'

test('renders the field card from Strapi in each locale', async ({ page }) => {
  await page.goto('/es/about', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hola, soy Alejandro.')
  await expect(page.getByText('Retired block')).toHaveCount(0)
  await page.goto('/about', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi, I am Alejandro.')
  await expect(page.getByRole('heading', { name: 'BogDev on the fediverse', level: 3 })).toBeVisible()
})

test('jumps to the projects and opens the search from the guide', async ({ page }) => {
  await page.goto('/about', { waitUntil: 'networkidle' })
  await page.getByRole('link', { name: 'See projects' }).click()
  await expect(page).toHaveURL(/#projects$/)
  await expect(page.locator('#projects')).toBeInViewport()
  await page.locator('.myc-guide-list').getByRole('link', { name: 'search' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

// bogd3v/micelio-cms#472: the Spanish page has `badges`, the English one the `stack` of before
test('draws the badges of a project, with their links and icons, and the stack of an older one with the same labels', async ({ page, request }) => {
  await page.goto('/es/about', { waitUntil: 'networkidle' })
  const chips = page.locator('.myc-project-stack > li')
  await expect(chips).toHaveText(['Nuxt 4', 'Vue 3', 'i18n', 'Vitest', 'Playwright'])
  await expect(chips.nth(0).getByRole('link', { name: 'Nuxt 4', exact: true })).toHaveAttribute('href', 'https://nuxt.com')
  await expect(chips.nth(1).getByRole('link', { name: 'Vue 3', exact: true })).toHaveAttribute('href', '/es/blog')
  await expect(chips.getByRole('link')).toHaveCount(2)
  // The link of a badge covers its whole box, and a mark is as tall as an icon, whatever its file
  await chips.nth(0).scrollIntoViewIfNeeded()
  const box = (await chips.nth(0).boundingBox())!
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('a')?.textContent, [box.x + 3, box.y + 3])).toBe('Nuxt 4')
  await expect(chips.nth(1).locator('.myc-section-badge-mark')).toHaveCSS('height', '16px')
  // The icon comes with the page, and with the response for a page the browser renders by itself
  await expect(chips.nth(2).locator('use')).toHaveAttribute('href', '#myc-i-world')
  await expect(page.locator('svg#myc-icons > symbol#myc-i-world')).toHaveCount(1)
  const body = await (await request.get('/api/about?locale=es')).json() as { iconSymbols?: Record<string, string> }
  expect(Object.keys(body.iconSymbols ?? {})).toEqual(['myc-i-world'])

  await page.goto('/about', { waitUntil: 'networkidle' })
  await expect(chips).toHaveText(['Nuxt 4', 'Vue 3', 'i18n', 'Vitest', 'Playwright'])
  await expect(chips.getByRole('link')).toHaveCount(0)
})
