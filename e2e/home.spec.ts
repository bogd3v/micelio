import { test, expect } from '@playwright/test'
import { parseJson } from './fixtures/json'

test('renders a single h1 and the featured post', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toHaveCount(1)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Articles, notes and ideas.')
  await expect(page.getByRole('heading', { name: 'Understanding Vue Composables', level: 2 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Linux Server Hardening Guide', level: 3 }).getByRole('link', { name: 'Linux Server Hardening Guide' })).toBeVisible()
})

test('emits WebSite JSON-LD structured data', async ({ page }) => {
  await page.goto('/')
  const script = page.locator('script[type="application/ld+json"]').first()
  const json = await script.textContent()
  const data = parseJson<{ '@graph'?: Array<{ '@type': string }> }>(json || '{}')
  const types = data['@graph']?.map((node: { '@type': string }) => node['@type']) || []
  expect(types).toContain('WebSite')
  expect(types).toContain('Organization')
})

test('resolves relative site media against the Strapi origin', async ({ page }) => {
  await page.goto('/')
  const origin = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 4310}/uploads/`
  expect(await page.locator('link[rel="icon"]').getAttribute('href')).toBe(`${origin}favicon.svg`)
  expect(await page.locator('meta[property="og:image"]').getAttribute('content')).toBe(`${origin}og.png`)
  const graph = parseJson<{ '@graph': Array<{ '@type': string, 'logo': { url: string } }> }>(await page.locator('script[type="application/ld+json"]').first().textContent() || '{}')['@graph']
  expect(graph.find((node: { '@type': string }) => node['@type'] === 'Organization')!.logo.url).toBe(`${origin}logo.svg`)
})

test('filters the latest articles by the topics that have articles', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  const filters = page.getByRole('group', { name: 'Filter by topic' })
  // Categories without articles (privacy, DIY, AI) have no chip
  await expect(filters.getByRole('button')).toHaveText([/All/, /Software development/, /Linux and open source/])
  await filters.getByRole('button', { name: /Linux/ }).click()
  await expect(filters.getByRole('button', { name: /Linux/ })).toHaveAttribute('aria-pressed', 'true')
  // The featured card above repeats the newest article, so look in the list only
  const latest = page.locator('.myc-latest-grid')
  await expect(latest.getByRole('link', { name: 'Linux Server Hardening Guide' })).toBeVisible()
  await expect(latest.getByRole('link', { name: 'Understanding Vue Composables' })).toHaveCount(0)
  await filters.getByRole('button', { name: /All/ }).click()
  await expect(latest.getByRole('link', { name: 'Understanding Vue Composables' })).toBeVisible()
})

test('links every field guide topic that has articles to its blog filter', async ({ page }) => {
  await page.goto('/')
  const hrefs = await page.locator('.myc-guide-card').evaluateAll(cards => cards.map(card => card.getAttribute('href')))
  expect(hrefs).toEqual(['software', 'linux'].map(slug => `/blog/category/${slug}`))
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('keeps the hero art still', async ({ page }) => {
    await page.goto('/')
    const art = page.locator('.myc-hero-art').first()
    await expect(art).toBeAttached()
    const running = await art.evaluate(node => node.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length)
    expect(running).toBe(0)
  })
})

test('follows the blog from an instance', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await context.route('https://mastodon.social/**', route => route.fulfill({ status: 200, body: 'ok' }))
  await page.goto('/', { waitUntil: 'networkidle' })
  const section = page.locator('#fediverso')
  await section.getByRole('button', { name: 'Copy the account @bogdev@api.bogdev.com.co' }).click()
  await expect(section.locator('[aria-live="polite"]')).toHaveText('@bogdev@api.bogdev.com.co copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('@bogdev@api.bogdev.com.co')

  await section.getByRole('textbox', { name: 'Type the server where you have your account' }).fill('@ana@Mastodon.Social')
  const popupPromise = page.waitForEvent('popup')
  await section.getByRole('button', { name: 'Follow' }).click()
  const popup = await popupPromise
  expect(popup.url()).toBe('https://mastodon.social/authorize_interaction?uri=https%3A%2F%2Fapi.bogdev.com.co%2Ffediverse%2Fuser%2Fdevbog')
})

test('explains the fediverse on desktop with the cards side by side', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/', { waitUntil: 'networkidle' })
  const section = page.locator('#fediverso')
  await expect(section.getByRole('img', { name: 'Mastodon logo' })).toBeVisible()
  const cards = section.getByRole('region', { name: 'How the fediverse works' }).getByRole('article')
  await expect(cards).toHaveCount(3)
  const tops = await cards.evaluateAll(items => items.map(item => Math.round(item.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBe(1)
  await expect(section.getByText('How it works', { exact: true })).toBeHidden()
  await expect(section.getByRole('link', { name: 'Pick a server on joinmastodon.org (opens in a new tab)' })).toHaveAttribute('href', 'https://joinmastodon.org/servers')
  await expect(section.locator('.myc-fedi-glossary dt')).toHaveText(['Fediverse', 'Server or instance', 'Follow', 'Boost'])
})

test('slides through the fediverse cards on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/es', { waitUntil: 'networkidle' })
  const section = page.locator('#fediverso')
  await expect(section.getByRole('img', { name: 'Logo de Mastodon' })).toBeVisible()
  await expect(section.getByText('Cómo funciona', { exact: true })).toBeVisible()
  const track = section.getByRole('region', { name: 'Cómo funciona el fediverso' })
  await track.scrollIntoViewIfNeeded()
  const last = track.getByRole('article').last()
  await expect(last).not.toBeInViewport()
  await track.focus()
  await expect(track).toBeFocused()
  for (let press = 0; press < 12; press++) await page.keyboard.press('ArrowRight')
  await expect.poll(() => track.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport({ ratio: 0.9 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await expect(section.getByRole('link', { name: /joinmastodon\.org/ })).toHaveAttribute('href', 'https://joinmastodon.org/es/servers')
})

test('reaches the fediverse section from the header chip', async ({ page }) => {
  await page.goto('/blog', { waitUntil: 'networkidle' })
  await page.getByRole('banner').getByRole('link', { name: '@bogdev on the fediverse', exact: true }).click()
  await expect(page).toHaveURL(/\/#fediverso$/)
  await expect(page.getByRole('heading', { name: 'Follow the blog from Mastodon' })).toBeInViewport()
})
