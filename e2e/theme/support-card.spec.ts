import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PAGES, openPage } from './support'

// The support card (app/components/blog/BuyMeACoffee.vue) is as narrow as its column, not as the window: an `aside` article
// gives it 7 of 12 columns from 1024 px. Both tests set their own widths, so they run once per mode
const ARTICLE = PAGES.find(entry => entry.name === 'article')!
const SPECIMEN = PAGES.find(entry => entry.name === 'specimen')!
const HEIGHT = 800
const MIN_TEXT_WIDTH = 150

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.metadata.viewport !== 'desktop', 'the test sets the widths itself')
  await page.addInitScript(() => localStorage.setItem('micelio-privacy-notice', '1'))
})

/** One sentence per fault of each support card of the page. */
function cardFaults(page: Page): Promise<string[]> {
  return page.locator('.myc-coffee').evaluateAll((cards, minWidth) => cards.flatMap((card, index) => {
    const faults: string[] = []
    const body = card.querySelector('.myc-coffee-body')!
    const button = card.querySelector('.myc-coffee-button')!.getBoundingClientRect()
    const edge = card.getBoundingClientRect()
    const lines = (root: Element) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, node => node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT)
      const rects: DOMRect[] = []
      while (walker.nextNode()) {
        const range = document.createRange()
        range.selectNodeContents(walker.currentNode)
        rects.push(...range.getClientRects())
      }
      return rects
    }
    const covered = lines(body).filter(line => line.left < button.right && line.right > button.left && line.top < button.bottom && line.bottom > button.top)
    if (covered.length) faults.push(`the button covers ${covered.length} line(s) of the text`)
    const width = body.getBoundingClientRect().width
    if (width < minWidth) faults.push(`the text is ${Math.round(width)} px wide`)
    const inside = [...Array.from(card.children, child => child.getBoundingClientRect()), ...lines(card)]
    // Half a pixel of rounding
    const past = inside.filter(rect => rect.left < edge.left - 0.5 || rect.right > edge.right + 0.5 || rect.top < edge.top - 0.5 || rect.bottom > edge.bottom + 0.5)
    if (past.length) faults.push(`${past.length} box(es) pass the edge of the card`)
    return faults.map(fault => `card ${index + 1}: ${fault}`)
  }), MIN_TEXT_WIDTH)
}

test('the support card of an article gives its text room, and its button covers none of it', async ({ page }) => {
  // Soft, so one run lists every place that fails
  for (const width of [768, 1024, 1100, 1280]) {
    await page.setViewportSize({ width, height: HEIGHT })
    await openPage(page, ARTICLE)
    await expect(page.locator('.myc-coffee')).toHaveCount(1)
    expect.soft(await cardFaults(page), `the article at ${width} px`).toEqual([])
  }
  await page.setViewportSize({ width: 1280, height: HEIGHT })
  await openPage(page, SPECIMEN)
  await expect(page.locator('.myc-coffee')).not.toHaveCount(0)
  expect.soft(await cardFaults(page), '/_theme at 1280 px').toEqual([])
})

test('the support card stays in one row in an article at 1280 px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: HEIGHT })
  await openPage(page, ARTICLE)
  const layout = await page.locator('.myc-article-page').getAttribute('data-layout')
  test.skip(layout === 'centered', 'a centered article keeps the card in a column')
  const card = page.locator('.myc-coffee')
  const [drawing, text, button] = await Promise.all(['.myc-coffee-cup', '.myc-coffee-body', '.myc-coffee-button'].map(async part => (await card.locator(part).boundingBox())!))
  for (const [left, right] of [[drawing!, text!], [text!, button!], [drawing!, button!]] as const) {
    expect(left.x + left.width).toBeLessThanOrEqual(right.x)
    expect(left.y).toBeLessThan(right.y + right.height)
    expect(right.y).toBeLessThan(left.y + left.height)
  }
})
