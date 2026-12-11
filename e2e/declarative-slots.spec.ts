import { test, expect } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import type { ThemeStatus } from '../app/interfaces/theme'

// Run by playwright.declarative-slots.config.ts: the slots the fixtures of test/fixtures/drawn-marks draw with files, over the built CSS
// (ADR 0005, section 4, amendment of 2026-12-01; #1029)
test.skip(!process.env.E2E_BUILD, 'Needs the e2e build, made with test/fixtures/drawn-marks in MICELIO_THEME_DIRS and MICELIO_SPECIMEN=1, then E2E_BUILD=1: the order of the CSS layers is the built stylesheet\'s')
test.describe.configure({ mode: 'serial' })

const MOCK = `http://127.0.0.1:${Number(process.env.E2E_MOCK_PORT ?? 4337)}`

/** Tells the mock which theme the site settings name and waits for the server to serve it. */
async function serve(request: APIRequestContext, themeId: string): Promise<void> {
  expect((await request.post(`${MOCK}/__mock/theme`, { data: { themeId } })).ok()).toBe(true)
  await request.get('/api/site')
  await expect.poll(async () => ((await (await request.get('/api/theme/status')).json()) as ThemeStatus).active.id).toBe(themeId)
}

/** The number and the markup of the drawing of each category of the home's guide. */
async function drawings(page: Page): Promise<Record<string, { index: string, drawing: string }>> {
  const guide = page.locator('.myc-guide-grid')
  const shown: Record<string, { index: string, drawing: string }> = {}
  for (const category of ['software', 'garden']) {
    const slot = guide.locator(`[data-slot="ThemeIllustration"][data-category="${category}"]`)
    await expect(slot.locator('svg')).toBeVisible()
    shown[category] = { index: (await slot.getAttribute('data-index'))!, drawing: await slot.locator('svg').innerHTML() }
  }
  return shown
}

test('shows two categories different drawings, and each keeps its own after a reload and after a client-side navigation', async ({ page, request }) => {
  await serve(request, 'mark-both')
  await page.goto('/', { waitUntil: 'networkidle' })
  const first = await drawings(page)
  expect([first.software!.index, first.garden!.index]).toEqual(['3', '2'])
  expect(first.software!.drawing).toContain('<polygon')
  expect(first.garden!.drawing).toContain('<rect')
  await page.reload({ waitUntil: 'networkidle' })
  expect(await drawings(page)).toEqual(first)
  // Away and back without a document load: this time the client draws the guide
  await page.evaluate(() => {
    (window as unknown as { stayed: boolean }).stayed = true
  })
  await page.locator('header.myc-header .myc-nav-link[href="/blog"]').click()
  await expect(page).toHaveURL(/\/blog$/)
  await expect(page.locator('.myc-guide-grid')).toHaveCount(0)
  await page.locator('header.myc-header .myc-brand').click()
  await expect(page).toHaveURL(/\/$/)
  expect(await drawings(page)).toEqual(first)
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true)
})

test('shows the mark as symbol, name and both in the header and the footer, and axe reports the link to the home with the site name', async ({ page, request }) => {
  const { name } = await (await request.get('/api/site?locale=en')).json() as { name: string }
  const links = { header: 'header.myc-header .myc-brand', footer: 'footer.myc-foot .myc-foot-brand' }
  const heights = { header: 30, footer: 56 }
  for (const form of ['symbol', 'name', 'both']) {
    await serve(request, `mark-${form}`)
    await page.goto('/', { waitUntil: 'networkidle' })
    for (const [context, selector] of Object.entries(links)) {
      const mark = page.locator(`${selector} [data-slot="ThemeMark"][data-context="${context}"]`)
      await expect(mark).toHaveAttribute('aria-hidden', 'true')
      // The name as the link shows it, to the eye
      await expect(page.locator(selector)).toHaveText(form === 'symbol' ? '' : name)
      await expect(mark.locator('svg')).toHaveCount(form === 'name' ? 0 : 1)
      if (form !== 'name') {
        await expect(mark.locator('svg')).toBeVisible()
        // As tall as the caller's size, and as wide as the viewBox of the fixture makes it
        const box = (await mark.locator('svg').boundingBox())!
        expect([Math.round(box.width), Math.round(box.height)], `${form} ${context}`).toEqual([heights[context as keyof typeof heights], heights[context as keyof typeof heights]])
      }
      await expect(page.locator(selector)).toBeVisible()
      await expect(page.locator(selector)).toHaveAccessibleName(`${name}, home`)
    }
    const results = await new AxeBuilder({ page }).include('header.myc-header').include('footer.myc-foot').withRules(['link-name', 'label-content-name-mismatch', 'aria-hidden-focus']).analyze()
    expect(results.violations, form).toEqual([])
    const named = results.passes.find(pass => pass.id === 'link-name')!.nodes.map(node => node.html).filter(html => html.includes(`aria-label="${name}, home"`))
    expect(named, form).toHaveLength(2)
  }
})

test('gives the drawn hero its box at each width, and the wrapper of the divider no box', async ({ page, request }) => {
  await serve(request, 'mark-both')
  const full = page.locator('.myc-hero-art[data-slot="ThemeHero"]')
  const compact = page.locator('.myc-hero-art-compact[data-slot="ThemeHero"]')
  // `null` for an element with no box of its own, as a wrapper left with `display: contents`
  const size = async (box: typeof full): Promise<number[] | null> => {
    const found = await box.boundingBox()
    return found && [Math.round(found.width), Math.round(found.height)]
  }
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/', { waitUntil: 'networkidle' })
  await expect(compact).toBeVisible()
  expect(await size(compact)).toEqual([390, 300])
  await expect(full).toBeHidden()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(full).toBeVisible()
  expect(await size(full)).toEqual([760, 720])
  await expect(compact).toBeHidden()
  await expect(page.locator('footer.myc-foot [data-slot="ThemeDivider"]')).toHaveCSS('display', 'contents')
  expect((await request.post(`${MOCK}/__mock/theme`, { data: {} })).ok()).toBe(true)
})
