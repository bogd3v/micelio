import { test, expect } from '@playwright/test'
import { PAGES, openPage } from './theme/support'
import { SPECIMEN_MAX_STOPS, tabStops } from './fixtures/focus'

// e2e/theme/focus-order.spec.ts gives a theme 400 Tab presses on the specimen; the core keeps its own at SPECIMEN_MAX_STOPS, so a section
// that adds stops fails its own pull request here, not the run with the published themes (theme-compat-runs.yml) after the merge
const SCROLLED = 400

// As the projects of playwright.theme.config.ts: without it the slider of the gallery group advances by the clock and may add a stop
test.use({ reducedMotion: 'reduce' })

test('the specimen keeps a margin of Tab stops under the focus-order limit', async ({ page }) => {
  await openPage(page, PAGES.find(entry => entry.name === 'specimen')!)
  // As focus-order.spec.ts counts them: the privacy notice is shown on a first visit and the Back to top button once scrolled
  await expect(page.locator('.myc-privacy-notice')).toBeVisible()
  await page.evaluate(y => window.scrollTo(0, y), SCROLLED)
  await expect(page.locator('.myc-back-to-top')).toBeVisible()
  const stops = (await tabStops(page, SCROLLED)).length
  console.warn(`/_theme has ${stops} Tab stops on desktop (the most it may have: ${SPECIMEN_MAX_STOPS})`)
  expect(stops, `/_theme has ${stops} Tab stops on desktop, the most it may have is ${SPECIMEN_MAX_STOPS}`).toBeLessThanOrEqual(SPECIMEN_MAX_STOPS)
})
