import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { PRIVACY_NOTICE_STORAGE_KEY } from '../../app/helpers/privacy'
import { DEFAULT_THEME, discoverThemes, selectTheme, themeRoots } from '../../modules/theme/themes'
import { PAGES, openPage } from './support'

// Core markup that every theme renders the same way (bogd3v/micelio#782): the Spanish article's citations, the specimen's frames
// and the focus indicator of the post-list variants. Axe and the line-by-line manual check are in docs/themes/accessibility-checklist.md

const SPANISH_ARTICLE = { name: 'article-es', path: '/es/blog/guia-vue-composables' }
const specimen = PAGES.find(item => item.name === 'specimen')!

async function openSpecimen(page: Page): Promise<void> {
  // The frames are adjusted when the page mounts (modules/theme/specimen/page.vue); `openPage` waits for hydration
  await openPage(page, specimen)
}

test('the Spanish article has no axe violations, citations included', async ({ page }) => {
  await openPage(page, SPANISH_ARTICLE)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(results.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.target.join(' ')).join(' | ')}`)).toEqual([])
})

test('the links of the reference list and the citations are named by their visible text', async ({ page }) => {
  await openPage(page, SPANISH_ARTICLE)
  const links = page.locator('.myc-prose a.myc-cite, #references a.myc-ref-back')
  await expect(links).toHaveCount(9)
  for (const link of await links.all()) {
    const visible = (await link.textContent())!.replace(/[^\p{L}\p{N} ]/gu, '').trim().toLowerCase()
    // As a whole word: "Referencia 12" must not pass for "[1]"
    expect((await link.getAttribute('aria-label'))!.toLowerCase()).toMatch(new RegExp(`(^|[^\\p{L}\\p{N}])${visible}($|[^\\p{L}\\p{N}])`, 'u'))
  }
  await expect(page.locator('#ref-2').getByRole('link', { name: 'Volver al texto, cita 2' })).toBeVisible()
})

test('the specimen has one h1: the frames\' copies read as level-4 headings', async ({ page }) => {
  await openSpecimen(page)
  const levelOne = await page.evaluate(() => Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]'))
    .filter(heading => !heading.closest('[hidden],[aria-hidden="true"],[inert]'))
    .filter(heading => Number(heading.getAttribute('aria-level') ?? heading.tagName[1]) === 1)
    .map(heading => heading.textContent.trim()))
  expect(levelOne).toHaveLength(1)
  // The copies are still there, as `h1` elements of the markup (a theme's CSS hooks on them)
  expect(await page.locator('.myc-specimen-frame h1').count()).toBeGreaterThan(0)
})

test('the buttons of the specimen\'s header copies cannot take focus', async ({ page }) => {
  await openSpecimen(page)
  const buttons = page.locator('.myc-specimen-frame button[aria-haspopup="dialog"]')
  // The search and menu triggers of every header variant: a blind test would pass on none
  expect(await buttons.count()).toBeGreaterThan(0)
  for (const button of await buttons.all()) {
    expect(await button.evaluate((element: HTMLElement) => element.inert)).toBe(true)
    // `focus()` on an inert element does nothing
    await button.evaluate(element => element.focus())
    expect(await button.evaluate(element => element === document.activeElement)).toBe(false)
  }
  // Tabbing through the whole specimen never lands in one
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const total = await page.evaluate(() => document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]').length)
  for (let step = 0; step < total; step++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement?.matches('.myc-specimen-frame button[aria-haspopup="dialog"]'))).toBe(false)
  }
})

/**
 * What a capture of a selected `control` shows, in forced colors: the contrast of its fill (a pixel of its left padding) with the
 * page and, for the box of each of its texts, whether the fill is the most common color (a text backplate would be) and the
 * highest contrast of a pixel with the fill. With it, what of the control's own style is not the color of its label.
 */
async function selectedLabel(page: Page, control: Locator) {
  await control.evaluate(element => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
  const png = (await control.screenshot()).toString('base64')
  return control.evaluate(async (element, data) => {
    const bytes = Uint8Array.from(atob(data), character => character.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    function luminance(color: ArrayLike<number>): number {
      const [red, green, blue] = [0, 1, 2].map((offset) => {
        const channel = color[offset]! / 255
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
    }
    function contrast(one: ArrayLike<number>, two: ArrayLike<number>): number {
      const [high, low] = [luminance(one), luminance(two)].sort((a, b) => b - a)
      return (high! + 0.05) / (low! + 0.05)
    }
    const fill = context.getImageData(5, Math.floor(bitmap.height / 2), 1, 1).data
    const probe = document.body.appendChild(document.createElement('div'))
    probe.style.cssText = 'forced-color-adjust: none; color: Canvas'
    const canvas = getComputedStyle(probe).color.match(/\d+/g)!.map(Number)
    probe.remove()

    const box = element.getBoundingClientRect()
    const texts: { text: string, fillIsCommonest: boolean, glyphs: number }[] = []
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent!.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const rect = range.getBoundingClientRect()
      const pixels = context.getImageData(Math.ceil(rect.x - box.x), Math.ceil(rect.y - box.y), Math.floor(rect.width) - 1, Math.floor(rect.height) - 1).data
      const counts = new Map<string, number>()
      let glyphs = 1
      for (let index = 0; index < pixels.length; index += 4) {
        const color = pixels.slice(index, index + 3)
        counts.set(color.join(), (counts.get(color.join()) ?? 0) + 1)
        glyphs = Math.max(glyphs, contrast(color, fill))
      }
      const commonest = [...counts].sort((a, b) => b[1] - a[1])[0]![0].split(',').map(Number)
      texts.push({ text: node.textContent!.trim(), fillIsCommonest: commonest.every((channel, index) => Math.abs(channel - fill[index]!) <= 2), glyphs })
    }

    // What a text box does not show: a theme's underline, shadow or border, and a child's own color (a count, a category dot)
    const style = getComputedStyle(element)
    const own: string[] = []
    if (style.textDecorationColor !== style.color) own.push(`text-decoration-color ${style.textDecorationColor}`)
    if (style.boxShadow !== 'none') own.push(`box-shadow ${style.boxShadow}`)
    if (style.textShadow !== 'none') own.push(`text-shadow ${style.textShadow}`)
    if (parseFloat(style.borderTopWidth) > 0 && style.borderTopColor !== style.backgroundColor) own.push(`border-color ${style.borderTopColor}`)
    for (const child of element.querySelectorAll('*')) {
      if (getComputedStyle(child).color !== style.color) own.push(`${child.className} color ${getComputedStyle(child).color}`)
    }
    for (const dot of element.querySelectorAll('.myc-latest-dot')) {
      if (getComputedStyle(dot).backgroundColor !== style.color) own.push(`dot ${getComputedStyle(dot).backgroundColor}`)
    }
    return { fill: contrast(fill, canvas), texts, own }
  }, png)
}

test('a selected segment or chip shows its label in forced colors', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await page.addInitScript(key => localStorage.setItem(key, '1'), PRIVACY_NOTICE_STORAGE_KEY)
  await openPage(page, PAGES.find(item => item.name === 'blog')!)
  const { manifest } = selectTheme(discoverThemes(themeRoots(process.cwd())), process.env.NUXT_PUBLIC_THEME || DEFAULT_THEME)

  async function expectLabel(control: Locator, name: string): Promise<void> {
    await expect(control, name).toHaveCount(1)
    const { fill, texts, own } = await selectedLabel(page, control)
    // The fill is what says which one is selected
    expect.soft(fill, `${name}: fill against the page`).toBeGreaterThanOrEqual(3)
    expect(texts.length, name).toBeGreaterThan(0)
    for (const { text, fillIsCommonest, glyphs } of texts) {
      expect.soft(fillIsCommonest, `${name}, "${text}": the fill behind the label, no backplate`).toBe(true)
      expect.soft(glyphs, `${name}, "${text}": glyphs against the fill`).toBeGreaterThanOrEqual(4.5)
    }
    expect.soft(own, `${name}: painted in a color that is not the label's`).toEqual([])
  }

  // A theme whose `postList` is `list` has no view switch
  const views = page.locator('.myc-blog-views')
  if (manifest.layout?.postList === 'list') await expect(views).toHaveCount(0)
  else await expectLabel(views.locator('.myc-seg[aria-pressed="true"]'), 'view switch')
  await expectLabel(page.locator('.myc-blog-chips .myc-chip[aria-current]'), 'category chip')

  // On a phone the theme and language switches are in the menu sheet
  let switches = page.locator('.myc-header')
  if (page.viewportSize()!.width < 768) {
    await page.locator('.myc-tabbar [aria-expanded]').click()
    switches = page.locator('dialog.myc-sheet')
    await expect(switches).toBeVisible()
  }
  if (manifest.modes.length > 1) await expectLabel(switches.locator('.myc-seg[data-mode][aria-pressed="true"]').filter({ visible: true }), 'theme switch')
  await expectLabel(switches.locator('.myc-lang .myc-seg:is([aria-pressed="true"], [aria-current="true"])').filter({ visible: true }), 'language switch')
})

test('the current tab of the bottom bar differs from the others in forced colors', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await page.setViewportSize({ width: 390, height: 844 })
  await openPage(page, PAGES.find(item => item.name === 'blog')!)
  const tabs = await page.locator('.myc-tabbar .myc-tab').evaluateAll(elements => elements.map((element) => {
    const { borderTopWidth, borderTopStyle } = getComputedStyle(element)
    return {
      current: element.getAttribute('aria-current') === 'page',
      border: `${borderTopWidth} ${borderTopStyle}`,
      label: element.querySelector('span')!.getBoundingClientRect().top,
    }
  }))
  const current = tabs.filter(tab => tab.current)
  const others = tabs.filter(tab => !tab.current)
  expect(current).toHaveLength(1)
  expect(others.length).toBeGreaterThan(0)
  for (const other of others) expect(other.border).not.toBe(current[0]!.border)
  // The border that is not drawn keeps its room: every label stays on one line
  for (const other of others) expect(other.label).toBe(current[0]!.label)
})

/**
 * How many pixels around `row` change by a contrast of 3:1 or more when the keyboard focuses `link` (WCAG 1.4.11).
 * The outline sits outside the row, so the clip is wider than its box.
 */
async function indicatorPixels(page: Page, link: Locator, row: Locator): Promise<{ pixels: number, edge: number }> {
  await link.scrollIntoViewIfNeeded()
  const box = (await row.boundingBox())!
  const clip = { x: Math.max(0, box.x - 8), y: box.y - 8, width: box.width + 16, height: box.height + 16 }
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const before = (await page.screenshot({ clip })).toString('base64')
  await link.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  expect(await link.evaluate(element => element.matches(':focus-visible'))).toBe(true)
  const after = (await page.screenshot({ clip })).toString('base64')
  const pixels = await page.evaluate(async ([first, second]) => {
    async function read(png: string): Promise<Uint8ClampedArray> {
      const bytes = Uint8Array.from(atob(png), character => character.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      return context.getImageData(0, 0, bitmap.width, bitmap.height).data
    }
    function luminance(data: Uint8ClampedArray, index: number): number {
      const [red, green, blue] = [0, 1, 2].map((offset) => {
        const channel = data[index + offset]! / 255
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
    }
    const [one, two] = [await read(first!), await read(second!)]
    let count = 0
    for (let index = 0; index < one.length; index += 4) {
      const [high, low] = [luminance(one, index), luminance(two, index)].sort((a, b) => b - a)
      if ((high! + 0.05) / (low! + 0.05) >= 3) count++
    }
    return count
  }, [before, after])
  return { pixels, edge: Math.round(box.width) }
}

for (const forcedColors of ['none', 'active'] as const) {
  test(`the log and row post-list variants show a focus indicator of 3:1 (forced colors ${forcedColors})`, async ({ page }) => {
    await page.emulateMedia({ forcedColors })
    // A theme whose `postList` is `list` has rows only: the blog hides the view switch, so the log never renders
    await openPage(page, PAGES.find(item => item.name === 'blog')!)
    const hasLogView = (await page.locator('.myc-blog-views').count()) > 0
    await openSpecimen(page)
    const log = page.locator('.myc-log-link').first()
    const rows = page.locator('.myc-post-row-link').first()
    // A theme that shows the log must have its links on the specimen: fail now, not by timeout
    if (hasLogView) await expect(log).toBeAttached()
    else await expect(page.locator('.myc-log-link')).toHaveCount(0)
    await expect(rows).toBeAttached()
    for (const link of hasLogView ? [log, rows] : [rows]) {
      const { pixels, edge } = await indicatorPixels(page, link, link.locator('xpath=ancestor::li[1]'))
      // At least one whole edge of the row: a stray changed pixel (a hover, a transition) is not an indicator
      expect(pixels).toBeGreaterThanOrEqual(edge)
    }
  })
}

// The photo behind a control of the slider can be any: painted white, black and the middle gray that is the worst case for a ring of one tone
const PHOTOS = { white: 'brightness(0) invert(1)', black: 'brightness(0)', gray: 'brightness(0) invert(0.46)' }

/** The pixels of two captures of the same size that differ by a contrast of 3:1 or more: their indexes, row by row, and the size. */
async function contrastingPositions(page: Page, before: string, after: string) {
  return page.evaluate(async ([first, second]) => {
    async function read(png: string): Promise<ImageData> {
      const bytes = Uint8Array.from(atob(png), character => character.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      return context.getImageData(0, 0, bitmap.width, bitmap.height)
    }
    function luminance(data: Uint8ClampedArray, index: number): number {
      const [red, green, blue] = [0, 1, 2].map((offset) => {
        const channel = data[index + offset]! / 255
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
    }
    const [one, two] = [await read(first!), await read(second!)]
    const changed: number[] = []
    for (let index = 0; index < one.data.length; index += 4) {
      const [high, low] = [luminance(one.data, index), luminance(two.data, index)].sort((a, b) => b - a)
      if ((high! + 0.05) / (low! + 0.05) >= 3) changed.push(index / 4)
    }
    return { width: one.width, height: one.height, changed }
  }, [before, after])
}

/** The pixels of two captures of the same size that differ by a contrast of 3:1 or more: all of them, and those within 4 px of each side. */
async function contrastingPixels(page: Page, before: string, after: string) {
  const { width, height, changed } = await contrastingPositions(page, before, after)
  const count = { total: 0, top: 0, bottom: 0, left: 0, right: 0 }
  for (const position of changed) {
    const [x, y] = [position % width, Math.floor(position / width)]
    count.total++
    if (y < 4) count.top++
    if (y >= height - 4) count.bottom++
    if (x < 4) count.left++
    if (x >= width - 4) count.right++
  }
  return count
}

/**
 * The pixels of `area`, grown by `margin`, that change by 3:1 or more when the keyboard focuses `stop`, with the box of `area`.
 */
async function focusChange(page: Page, stop: Locator, area: Locator, margin: number) {
  async function capture() {
    await area.evaluate(element => element.scrollIntoView({ block: 'center' }))
    const box = (await area.boundingBox())!
    const clip = { x: box.x - margin, y: box.y - margin, width: box.width + 2 * margin, height: box.height + 2 * margin }
    return { box, png: (await page.screenshot({ clip })).toString('base64') }
  }
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const before = await capture()
  await stop.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  expect(await stop.evaluate(element => element.matches(':focus-visible'))).toBe(true)
  const after = await capture()
  return { ...await contrastingPixels(page, before.png, after.png), box: before.box }
}

test('the slider\'s dots show at 3:1 on any photo (forced colors active)', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await page.addInitScript(key => localStorage.setItem(key, '1'), PRIVACY_NOTICE_STORAGE_KEY)
  await openSpecimen(page)
  const slider = page.locator('.myc-specimen-group[data-section="page-gallery"] .myc-slider')
  const image = slider.locator('.myc-slider-slide-active img')
  const list = slider.locator('.myc-slider-dots')
  const dots = slider.locator('.myc-slider-dot')
  await expect(dots).toHaveCount(3)
  for (const [photo, filter] of Object.entries(PHOTOS)) {
    await page.addStyleTag({ content: `.myc-slider-img { filter: ${filter} !important; }` })
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0)
    for (const [index, dot] of (await dots.all()).entries()) {
      await dot.evaluate(element => element.scrollIntoView({ block: 'center' }))
      const box = (await dot.boundingBox())!
      // 3 px around the dot: less than the gap to the next one
      const clip = { x: box.x - 3, y: box.y - 3, width: box.width + 6, height: box.height + 6 }
      const shown = (await page.screenshot({ clip })).toString('base64')
      await list.evaluate((element: HTMLElement) => element.style.setProperty('visibility', 'hidden'))
      const hidden = (await page.screenshot({ clip })).toString('base64')
      await list.evaluate((element: HTMLElement) => element.style.removeProperty('visibility'))
      // One long side of the dot
      expect.soft((await contrastingPixels(page, shown, hidden)).total, `dot ${index + 1}, ${photo}`).toBeGreaterThanOrEqual(Math.round(box.width))
    }
  }
  // The progress line of the current dot: reduced motion keeps the autoplay at 0, so it is set here
  const current = slider.locator('.myc-slider-dot-active')
  await current.evaluate(element => element.scrollIntoView({ block: 'center' }))
  const box = (await current.boundingBox())!
  const empty = (await page.screenshot({ clip: box })).toString('base64')
  await current.locator('.myc-slider-dot-fill').evaluate((element: HTMLElement) => element.style.setProperty('width', '60%'))
  const filled = (await page.screenshot({ clip: box })).toString('base64')
  // At least one row of pixels along the 60%
  expect((await contrastingPixels(page, empty, filled)).total, 'progress line').toBeGreaterThanOrEqual(Math.round(box.width * 0.6))
})

async function expectSliderFocus(page: Page, forcedColors: 'none' | 'active'): Promise<void> {
  await page.emulateMedia({ forcedColors })
  // The privacy notice is a fixed layer that could cover the dots on a narrow screen
  await page.addInitScript(key => localStorage.setItem(key, '1'), PRIVACY_NOTICE_STORAGE_KEY)
  await openSpecimen(page)
  const slider = page.locator('.myc-specimen-group[data-section="page-gallery"] .myc-slider')
  const link = slider.locator('.myc-slider-slide-active a')
  for (const [photo, filter] of Object.entries(PHOTOS)) {
    await page.addStyleTag({ content: `.myc-slider-img { filter: ${filter} !important; }` })
    // A picture that did not load would leave the surface behind it, not the photo this asks for
    await expect.poll(() => link.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)

    // The picture: at least one whole edge of the frame on each of its four sides
    const picture = await focusChange(page, link, slider.locator('.myc-slider-frame'), 0)
    for (const side of ['top', 'bottom'] as const) expect.soft(picture[side], `picture, ${side}, ${photo}`).toBeGreaterThanOrEqual(Math.round(picture.box.width))
    for (const side of ['left', 'right'] as const) expect.soft(picture[side], `picture, ${side}, ${photo}`).toBeGreaterThanOrEqual(Math.round(picture.box.height))

    // An arrow: the length of the edge of its 44 px circle
    const arrow = slider.locator('.myc-slider-prev')
    expect.soft((await focusChange(page, arrow, arrow, 8)).total, `arrow, ${photo}`).toBeGreaterThanOrEqual(138)

    // A dot: the edge of its 24 by 4 px box
    const dot = slider.locator('.myc-slider-dot').nth(1)
    expect.soft((await focusChange(page, dot, dot, 8)).total, `dot, ${photo}`).toBeGreaterThanOrEqual(56)
  }
}

test('the slider shows a focus indicator of 3:1 on any photo (forced colors none)', async ({ page }) => {
  await expectSliderFocus(page, 'none')
})

test('the slider shows a focus indicator of 3:1 on any photo (forced colors active)', async ({ page }) => {
  await expectSliderFocus(page, 'active')
})

// What the page has under the Back to top button can be any color: black, a dark and a middle green, the middle gray and white
const FILLS = ['#000000', '#1b2620', '#2f6b45', '#808080', '#ffffff']

/** The Back to top button of the home page, scrolled to its end, over a plain layer that covers everything under the button. */
async function openBackToTop(page: Page, forcedColors: 'none' | 'active') {
  await page.emulateMedia({ forcedColors })
  await page.addInitScript(key => localStorage.setItem(key, '1'), PRIVACY_NOTICE_STORAGE_KEY)
  await openPage(page, PAGES.find(item => item.name === 'home')!)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const button = page.locator('.myc-back-to-top')
  await expect(button).toBeVisible()
  const layer = await button.evaluateHandle((element) => {
    const under = document.createElement('div')
    under.style.cssText = `position: fixed; inset: 0; z-index: ${Number(getComputedStyle(element).zIndex) - 1}; forced-color-adjust: none`
    element.before(under)
    return under
  })
  return { button, layer }
}

/**
 * The share of each side of `button` along which the keyboard focus changes the picture by 3:1 or more, by one pixel (`any`) and by
 * two or more (`thick`). A pixel belongs to the side it is nearest to, between the diagonals of the box, so a circle's sides are its quarters.
 */
async function focusSides(page: Page, button: Locator, fill: string) {
  const margin = 10
  const box = (await button.boundingBox())!
  const clip = { x: box.x - margin, y: box.y - margin, width: box.width + 2 * margin, height: box.height + 2 * margin }
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const before = await page.screenshot({ clip })
  // The layer is what the button floats over: without it every fill would measure the page
  expect(await cornerColor(page, before.toString('base64'))).toBe(fill)
  await button.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  expect(await button.evaluate(element => element.matches(':focus-visible'))).toBe(true)
  const after = await page.screenshot({ clip })
  const { width, changed } = await contrastingPositions(page, before.toString('base64'), after.toString('base64'))
  const sides = { top: new Map<number, number>(), right: new Map<number, number>(), bottom: new Map<number, number>(), left: new Map<number, number>() }
  for (const position of changed) {
    const [x, y] = [position % width + 0.5 - margin, Math.floor(position / width) + 0.5 - margin]
    const [across, down] = [x / box.width - 0.5, y / box.height - 0.5]
    const horizontal = Math.abs(down) >= Math.abs(across)
    const [along, length] = horizontal ? [x, box.width] : [y, box.height]
    if (along < 0 || along >= length) continue
    const side = horizontal ? sides[down < 0 ? 'top' : 'bottom'] : sides[across < 0 ? 'left' : 'right']
    side.set(along, (side.get(along) ?? 0) + 1)
  }
  return Object.entries(sides).map(([side, counts]) => {
    const length = side === 'top' || side === 'bottom' ? box.width : box.height
    return { side, any: counts.size / length, thick: Array.from(counts.values()).filter(count => count >= 2).length / length }
  })
}

/** The color of the first pixel of a capture, as `#rrggbb`. */
async function cornerColor(page: Page, png: string): Promise<string> {
  return page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), character => character.charCodeAt(0))
    const context = new OffscreenCanvas(1, 1).getContext('2d')!
    context.drawImage(await createImageBitmap(new Blob([bytes], { type: 'image/png' })), 0, 0)
    return `#${Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3), channel => channel.toString(16).padStart(2, '0')).join('')}`
  }, png)
}

test('the Back to top button shows its focus over any color', async ({ page }) => {
  const { button, layer } = await openBackToTop(page, 'none')
  for (const fill of FILLS) {
    await layer.evaluate((element, color) => {
      element.style.background = color
    }, fill)
    for (const { side, any, thick } of await focusSides(page, button, fill)) {
      expect.soft(any, `${side}, ${fill}`).toBeGreaterThanOrEqual(0.6)
      // Two pixels thick, as the core's rings are: the browser's own has two tones of one pixel
      expect.soft(thick, `${side}, ${fill}, 2 px thick`).toBeGreaterThanOrEqual(0.5)
    }
  }
})

test('the Back to top button keeps the system\'s focus color in forced colors', async ({ page }) => {
  const { button, layer } = await openBackToTop(page, 'active')
  // The color of a page in forced colors, and the system's focus color
  const [canvas, highlight] = await layer.evaluate((element) => {
    const read = (color: string) => {
      element.style.background = color
      return getComputedStyle(element).backgroundColor
    }
    const system = read('Highlight')
    return [read('Canvas'), system]
  })
  const fill = `#${canvas.match(/\d+/g)!.slice(0, 3).map(channel => Number(channel).toString(16).padStart(2, '0')).join('')}`
  for (const { side, any } of await focusSides(page, button, fill)) expect.soft(any, side).toBeGreaterThanOrEqual(0.6)
  const outline = await button.evaluate((element) => {
    const { outlineColor, outlineStyle } = getComputedStyle(element)
    return { outlineColor, outlineStyle }
  })
  expect(outline.outlineColor).toBe(highlight)
  expect(outline.outlineStyle).not.toBe('none')
})

// The field has the focus from the moment the palette opens, and its caret blinks: a capture hides the caret, so only an indicator counts
async function expectPaletteFieldFocus(page: Page, forcedColors: 'none' | 'active'): Promise<void> {
  await page.emulateMedia({ forcedColors })
  await page.addInitScript(key => localStorage.setItem(key, '1'), PRIVACY_NOTICE_STORAGE_KEY)
  await openPage(page, PAGES.find(item => item.name === 'blog')!)
  await page.keyboard.press('Control+k')
  const field = page.locator('dialog.myc-palette .myc-palette-input')
  await expect(field).toBeFocused()
  const { total, box } = await focusChange(page, field, field, 8)
  // One long side of the field at a width of 2 px
  expect(total).toBeGreaterThanOrEqual(2 * Math.round(box.width))
}

test('the field of the search palette shows its focus (forced colors none)', async ({ page }) => {
  await expectPaletteFieldFocus(page, 'none')
})

test('the field of the search palette shows its focus (forced colors active)', async ({ page }) => {
  await expectPaletteFieldFocus(page, 'active')
})

/**
 * The share of each side of a focused `control` along which its ring changes the picture by 3:1 or more, from 4 px outside
 * the edge to 4 px inside it. `bare` is the CSS that takes the ring away; `corner` is the length that a rounded corner takes
 * at each end of a side, across and down, which is not counted: a side with no straight part left is read in the 2 px at its
 * middle. What falls outside the window is not in the capture, so it counts as unchanged.
 */
async function ringSides(page: Page, control: Locator, bare = '.myc-skip-link:focus { outline: none !important; box-shadow: none !important; }', corner = { across: 0, down: 0 }) {
  const box = (await control.boundingBox())!
  const [left, top, right, bottom] = [box.x, box.y, box.x + box.width, box.y + box.height]
  const clip = { x: 0, y: 0, width: Math.ceil(right) + 4, height: Math.ceil(bottom) + 4 }
  const ringed = (await page.screenshot({ clip })).toString('base64')
  const style = await page.addStyleTag({ content: bare })
  const unringed = (await page.screenshot({ clip })).toString('base64')
  await style.evaluate(element => (element as Element).remove())
  const { width, changed } = await contrastingPositions(page, ringed, unringed)
  const near = (pixel: number, edge: number) => Math.abs(pixel + 0.5 - edge) < 4
  const along = (pixel: number, from: number, to: number) => pixel >= Math.round(from) && pixel < Math.round(to)
  const sides = { top: new Set<number>(), right: new Set<number>(), bottom: new Set<number>(), left: new Set<number>() }
  const across = Math.min(corner.across, box.width / 2 - 1)
  const down = Math.min(corner.down, box.height / 2 - 1)
  const [fromX, toX, fromY, toY] = [left + across, right - across, top + down, bottom - down]
  for (const position of changed) {
    const [x, y] = [position % width, Math.floor(position / width)]
    if (along(x, fromX, toX) && near(y, top)) sides.top.add(x)
    if (along(x, fromX, toX) && near(y, bottom)) sides.bottom.add(x)
    if (along(y, fromY, toY) && near(x, left)) sides.left.add(y)
    if (along(y, fromY, toY) && near(x, right)) sides.right.add(y)
  }
  const wide = Math.round(toX) - Math.round(fromX)
  const tall = Math.round(toY) - Math.round(fromY)
  return { top: sides.top.size / wide, right: sides.right.size / tall, bottom: sides.bottom.size / wide, left: sides.left.size / tall }
}

async function expectSkipLinkRings(page: Page, forcedColors: 'none' | 'active'): Promise<void> {
  await page.emulateMedia({ forcedColors })
  await openPage(page, PAGES.find(item => item.name === 'home')!)
  const links = page.locator('.myc-skip-link')
  await expect(links).toHaveCount(2)
  // The two first stops of the page
  for (const link of await links.all()) {
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    const name = (await link.textContent())!.trim()
    for (const [side, share] of Object.entries(await ringSides(page, link))) expect.soft(share, `${name}, ${side}`).toBeGreaterThanOrEqual(0.9)
  }
}

test('a focused skip link shows its whole ring', async ({ page }) => {
  await expectSkipLinkRings(page, 'none')
})

test('a focused skip link shows its whole ring (forced colors active)', async ({ page }) => {
  await expectSkipLinkRings(page, 'active')
})

// Forced colors replace a theme's colors, so a mark drawn only with them is lost: the item is captured with and without its state

/** The pixels of `item`, and 4 px around it, that change by 3:1 or more when `drop` takes its state away, with the item's width. */
async function stateChange(page: Page, item: Locator, drop: (element: Element) => void) {
  await item.evaluate(element => element.scrollIntoView({ block: 'center' }))
  const box = (await item.boundingBox())!
  const clip = { x: box.x - 4, y: box.y - 4, width: box.width + 8, height: box.height + 8 }
  const before = (await page.screenshot({ clip })).toString('base64')
  await item.evaluate(drop)
  const after = (await page.screenshot({ clip })).toString('base64')
  return { total: (await contrastingPixels(page, before, after)).total, width: Math.round(box.width) }
}

async function openInForcedColors(page: Page, name: string): Promise<void> {
  await page.emulateMedia({ forcedColors: 'active' })
  await page.addInitScript(key => localStorage.setItem(key, '1'), PRIVACY_NOTICE_STORAGE_KEY)
  await openPage(page, PAGES.find(item => item.name === name)!)
}

test('the current page of the header keeps its mark in forced colors', async ({ page }) => {
  test.skip(test.info().project.metadata.viewport === 'mobile', 'the header has no links on a phone')
  // The page's own header, then the other layout, which the specimen draws in a frame
  const layouts: (string | null)[] = []
  for (const [name, scope] of [['blog', 'body'], ['specimen', '.myc-specimen-frame']] as const) {
    await openInForcedColors(page, name)
    const link = page.locator(`${scope} .myc-header .myc-nav-link[aria-current="page"]`).first()
    layouts.push(await link.evaluate(element => element.closest('.myc-header')!.getAttribute('data-layout')))
    const { total, width } = await stateChange(page, link, element => element.removeAttribute('aria-current'))
    expect.soft(total, name).toBeGreaterThanOrEqual(1.5 * width)
  }
  expect(new Set(layouts).size).toBe(2)
})

test('the active result of the search palette keeps its mark in forced colors', async ({ page }) => {
  await openInForcedColors(page, 'blog')
  await page.keyboard.press('Control+k')
  const palette = page.locator('dialog.myc-palette')
  await expect(palette.locator('.myc-palette-input')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  const active = palette.locator('.myc-result-active')
  await expect(active).toHaveCount(1)

  // The other results draw no left line: their border has the color of the panel behind them
  const panel = await palette.locator('.myc-palette-panel').evaluate(element => getComputedStyle(element).backgroundColor)
  const lines = await palette.locator('.myc-result:not(.myc-result-active)').evaluateAll(all => all.map(element => getComputedStyle(element).borderLeftColor))
  expect(lines.length).toBeGreaterThan(0)
  expect.soft(lines).toEqual(lines.map(() => panel))

  // By id: the measure takes away the class that names the active result
  const result = page.locator(`#${await active.getAttribute('id')}`)
  const { total, width } = await stateChange(page, result, element => element.classList.remove('myc-result-active'))
  expect(total).toBeGreaterThanOrEqual(2 * width)
})

// A control joined to another, a segment of a switch or a field with its button: the fill of the neighbour must not hide a side of its ring
const SELECTED = ':is([aria-pressed="true"], [aria-current="true"])'

/** The radius, across and down, that the browser draws on the corners of `control` or of the switch that clips it. */
async function cornerRadius(control: Locator): Promise<{ across: number, down: number }> {
  return control.evaluate((element) => {
    const drawn = { across: 0, down: 0 }
    for (const rounded of [element, element.closest('.myc-seg-group')]) {
      if (!rounded) continue
      const { width, height } = rounded.getBoundingClientRect()
      const style = getComputedStyle(rounded)
      // A computed radius is one or two lengths, across and down, and a percentage is of that side of the box
      const corners = [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius].map(value => value.split(' '))
      const length = (value: string, side: number) => parseFloat(value) * (value.endsWith('%') ? side / 100 : 1)
      const across = Math.max(...corners.map(([x]) => length(x!, width)))
      const down = Math.max(...corners.map(([x, y = x]) => length(y!, height)))
      // Radii that do not fit the box are drawn scaled down together
      const scale = Math.min(1, width / (2 * across), height / (2 * down))
      drawn.across = Math.max(drawn.across, across * scale)
      drawn.down = Math.max(drawn.down, down * scale)
    }
    return drawn
  })
}

async function expectJoinedRings(page: Page, forcedColors: 'none' | 'active'): Promise<void> {
  await page.emulateMedia({ forcedColors })
  await page.addInitScript(key => localStorage.setItem(key, '1'), PRIVACY_NOTICE_STORAGE_KEY)
  const { manifest } = selectTheme(discoverThemes(themeRoots(process.cwd())), process.env.NUXT_PUBLIC_THEME || DEFAULT_THEME)
  // On a phone the theme and language switches are in the menu sheet
  const phone = page.viewportSize()!.width < 768
  const language = { switcher: true, path: '/' }
  const stops = [
    { ...language, name: 'language beside the selected one', control: `.myc-lang .myc-seg:not(${SELECTED})` },
    { ...language, name: 'language beside the selected one, in Spanish', path: '/es', control: `.myc-lang .myc-seg:not(${SELECTED})` },
    { ...language, name: 'selected language', control: `.myc-lang .myc-seg${SELECTED}` },
    ...(manifest.modes.length > 1
      ? [
          { ...language, name: 'color mode beside the selected one', control: '.myc-seg[data-mode][aria-pressed="true"] + .myc-seg, .myc-seg[data-mode]:has(+ [aria-pressed="true"])' },
          { ...language, name: 'selected color mode', control: '.myc-seg[data-mode][aria-pressed="true"]' },
        ]
      : []),
    { switcher: false, path: '/', name: 'newsletter field', control: '.myc-news .myc-input' },
    { switcher: false, path: '/', name: 'fediverse field', control: '.myc-fedi-row .myc-input' },
  ]
  for (const { name, path, control: selector, switcher } of stops) {
    await openPage(page, { name, path })
    let scope = page.locator('body')
    if (switcher) {
      scope = page.locator('.myc-header')
      if (phone) {
        await page.locator('.myc-tabbar [aria-expanded]').click()
        scope = page.locator('dialog.myc-sheet')
        await expect(scope).toBeVisible()
      }
    }
    const control = scope.locator(selector).filter({ visible: true }).first()
    await control.evaluate(element => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
    await control.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(control, name).toBeFocused()
    // Only the outline goes: a theme's glow is not the ring
    const sides = await ringSides(page, control, '.myc-seg:focus, .myc-input:focus { outline: none !important; }', await cornerRadius(control))
    for (const [side, share] of Object.entries(sides)) expect.soft(share, `${name}, ${side}`).toBeGreaterThanOrEqual(0.9)
  }
}

test('a control joined to another shows its whole focus ring', async ({ page }) => {
  await expectJoinedRings(page, 'none')
})

test('a control joined to another shows its whole focus ring (forced colors active)', async ({ page }) => {
  await expectJoinedRings(page, 'active')
})
