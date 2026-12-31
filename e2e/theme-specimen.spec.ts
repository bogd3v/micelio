import { test, expect } from '@playwright/test'
import { openPage } from './theme/support'

const PAGE_SECTIONS = ['hero', 'feature-grid', 'media-showcase', 'stats', 'logo-cloud', 'testimonials', 'pricing', 'faq', 'cta', 'post-list', 'newsletter', 'rich-text', 'gallery', 'scene']
const GROUPS = ['foundations', 'controls', 'labels', 'cards', 'prose', 'forms', 'states', 'regions', ...PAGE_SECTIONS.map(kind => `page-${kind}`)]

test('renders every group of the specimen', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { level: 1, name: 'Theme specimen' })).toBeVisible()
  for (const id of GROUPS) await expect(page.locator(`[data-section="${id}"]`)).toHaveCount(1)
  // Drawn when near the viewport: scroll each block in
  const blocks = page.locator('[data-section="prose"] micelio-mermaid')
  for (let index = 0; index < await blocks.count(); index++) await blocks.nth(index).scrollIntoViewIfNeeded()
  await expect(page.locator('[data-section="prose"] .myc-mermaid-diagram svg')).toHaveCount(2)
})

test('renders every page section through the real components', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  for (const kind of PAGE_SECTIONS) {
    await expect(page.locator(`.myc-specimen-group[data-section="page-${kind}"] section.myc-section[data-section="${kind}"]`).first()).toBeVisible()
  }
  // 32 variants + rich-text, each once (the newsletter is on in the e2e site)
  await expect(page.locator('.myc-specimen-group[data-section^="page-"] section.myc-section')).toHaveCount(33)
})

test('a page section shows an eyebrow and an anchored heading with its self-link', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const section = page.locator('section.myc-section[data-section="feature-grid"]:has(#what-you-need)')
  await expect(section).toHaveCount(1)
  await expect(section.locator('.myc-section-head > .myc-eyebrow')).toHaveText('The basics')
  const heading = section.locator('h2#what-you-need')
  await expect(heading).toHaveClass(/myc-section-title/)
  const selfLink = heading.getByRole('link', { name: 'What you need' })
  await expect(selfLink).toHaveAttribute('href', '#what-you-need')
  await expect(section).toHaveAttribute('aria-labelledby', 'what-you-need')
  await selfLink.click()
  await expect(page).toHaveURL(/#what-you-need$/)
})

test('the specimen hero shows its badge with a decorative icon, and the full-bleed one paints its background', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const heroes = page.locator('.myc-specimen-group[data-section="page-hero"] section.myc-section[data-section="hero"]')
  await expect(heroes.locator('.myc-section-badge')).toHaveCount(1)
  const badge = heroes.and(page.locator('[data-variant="centered"]')).locator('.myc-section-head > .myc-section-badge')
  await expect(badge).toHaveText('Spring notes')
  await expect(badge.locator('svg.myc-icon')).toHaveAttribute('aria-hidden', 'true')
  expect((await badge.locator('svg').boundingBox())?.width).toBeGreaterThan(4)
  // The specimen's full-bleed hero has a background and no media: the picture is behind the text
  await expect(heroes.and(page.locator('[data-variant="full-bleed"]')).locator(':scope > .myc-section-media img')).toBeVisible()
})

test('the specimen media showcase draws an eyebrow and bullets, and its other variants none', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const showcases = page.locator('.myc-specimen-group[data-section="page-media-showcase"] section.myc-section[data-section="media-showcase"]')
  await expect(showcases).toHaveCount(3)
  const stacked = showcases.and(page.locator('[data-variant="stacked"]'))
  await expect(stacked.locator('.myc-section-head > .myc-eyebrow')).toHaveText('On the balcony')
  const bullets = stacked.locator('ul.myc-section-items > li.myc-section-item')
  await expect(bullets).toHaveText(['Four hours of sun a day', 'Any container with a hole', 'A little water, often'])
  await expect(bullets.locator('svg.myc-icon[aria-hidden="true"]')).toHaveCount(2)
  await expect(showcases.locator('.myc-eyebrow')).toHaveCount(1)
  await expect(showcases.locator('.myc-section-items')).toHaveCount(1)
})

test('the specimen cta card draws its illustration beside its text, and the banner has none', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const calls = page.locator('.myc-specimen-group[data-section="page-cta"] section.myc-section[data-section="cta"]')
  await expect(calls).toHaveCount(2)
  await expect(calls.locator('.myc-section-media')).toHaveCount(1)
  await expect(calls.and(page.locator('[data-variant="card"]')).getByRole('img', { name: 'Specimen spring.svg' })).toBeVisible()
})

test('the specimen feature grids draw icons, a linked title and badges, and the numbered one its numbers', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const grids = page.locator('.myc-specimen-group[data-section="page-feature-grid"] section.myc-section[data-section="feature-grid"]')
  await expect(grids).toHaveCount(4)
  const numbered = grids.and(page.locator('[data-variant="numbered"]'))
  const items = numbered.locator('ol.myc-section-items > li.myc-section-item')
  await expect(items).toHaveCount(4)
  expect(await items.evaluateAll(nodes => nodes.map(node => [getComputedStyle(node).counterIncrement, getComputedStyle(node, '::before').content]))).toEqual(Array(4).fill(['myc-feature 1', 'counter(myc-feature)']))
  await expect(items.first().getByRole('link', { name: 'Light', exact: true })).toHaveAttribute('href', '/blog')
  expect((await items.first().locator('svg.myc-section-icon').boundingBox())?.width).toBeGreaterThan(24)
  const badges = items.nth(1).locator('.myc-section-badge')
  await expect(badges).toHaveText(['Balcony', 'Circle Seeds'])
  const mark = badges.nth(1).locator('img')
  await expect(mark).toHaveAttribute('alt', '')
  // A wide mark (120 by 40) keeps its shape: as tall as the text, three times as wide
  await mark.scrollIntoViewIfNeeded()
  await expect.poll(async () => {
    const box = await mark.boundingBox()
    return [box?.width, box?.height].map(side => Math.round(side ?? 0))
  }).toEqual([48, 16])
  // The link of a badge covers its whole box: a click on the mark, outside the text, reaches it
  expect(await badges.nth(1).evaluate((badge) => {
    badge.scrollIntoView({ block: 'center', behavior: 'instant' })
    const box = badge.getBoundingClientRect()
    return document.elementFromPoint(box.left + 4, box.top + box.height / 2)?.tagName
  })).toBe('A')
})

test('the specimen pricing cards show the billing toggle, and the table a plan of the old shape', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const blocks = page.locator('.myc-specimen-group[data-section="page-pricing"] section.myc-section[data-section="pricing"]')
  const cards = blocks.and(page.locator('[data-variant="cards"]'))
  await cards.scrollIntoViewIfNeeded()
  await expect(cards.locator('micelio-pricing-toggle')).toHaveAttribute('data-state', 'ready')
  const amounts = cards.locator('.myc-section-plan-amount:visible')
  await expect(amounts).toHaveText(['5 EUR per month', 'from 12 EUR per month', '300 EUR one-time payment'])
  await cards.getByRole('button', { name: 'Yearly' }).click()
  await expect(amounts).toHaveText(['50 EUR per year', 'from 120 EUR per year', '300 EUR one-time payment'])
  await expect(cards.locator('.myc-section-plan-feature-excluded')).toHaveText(['Not included: Email support'])
  const table = blocks.and(page.locator('[data-variant="table"]'))
  await expect(table.locator('micelio-pricing-toggle')).toHaveCount(0)
  await expect(table.locator('.myc-section-plan-amount')).toHaveText(['$5 per season', '$12 per season', '$30'])
})

test('the specimen logo clouds show both treatments: no filter on the row, gray on the marquee', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const clouds = page.locator('.myc-specimen-group[data-section="page-logo-cloud"] section.myc-section[data-section="logo-cloud"]')
  for (const [variant, treatment, filter] of [['row', 'original', 'none'], ['marquee', 'monochrome', 'grayscale(1)']] as const) {
    const cloud = clouds.and(page.locator(`[data-variant="${variant}"]`))
    await expect(cloud).toHaveAttribute('data-treatment', treatment)
    const filters = await cloud.locator('img').evaluateAll(images => images.map(image => getComputedStyle(image).filter))
    expect(new Set(filters)).toEqual(new Set([filter]))
  }
})

test('the specimen shows both variants of the tabs block, and the first draws its icons', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const blocks = page.locator('[data-section="prose"] micelio-tabs')
  await expect(blocks).toHaveCount(2)
  await blocks.first().scrollIntoViewIfNeeded()
  await expect(blocks.first().getByRole('tab')).toHaveText(['In a pot', 'In the ground', 'In water'])
  expect(await blocks.first().getByRole('tab').locator('use').evaluateAll(icons => icons.map(icon => icon.getAttribute('href')))).toEqual(['#myc-i-leaf', '#myc-i-star'])
  await expect(blocks.last()).toHaveClass(/myc-panels-pills/)
  await expect(blocks.last().getByRole('tab')).toHaveText(['Spring', 'Autumn'])
})

test('the specimen shows every kind of the callout block, each with its icon', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const callouts = page.locator('[data-section="prose"] .myc-callout:has(.myc-icon)')
  await expect(callouts.locator('.myc-callout-label')).toHaveText(['Note', 'Tip', 'Warning', 'Danger', 'Tip'])
  expect(await callouts.locator('use').evaluateAll(icons => icons.map(icon => icon.getAttribute('href')))).toEqual(['#myc-i-info-circle', '#myc-i-bulb', '#myc-i-alert-triangle', '#myc-i-alert-octagon', '#myc-i-leaf-filled'])
})

test('shows the code block with its file name, a marked line, a caption and the colors of the code roles', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const figure = page.locator('[data-section="prose"] figure.myc-code', { has: page.locator('.myc-code-filename', { hasText: 'slugify.ts' }) }).filter({ has: page.locator('figcaption') })
  await expect(figure).toHaveCount(1)
  await expect(figure.locator('figcaption')).toHaveText('A function that makes a slug.')
  await expect(figure.locator('.myc-code-line[data-highlighted]')).toHaveCount(2)
  const colors = await figure.evaluate(root => ['keyword', 'string', 'function', 'muted'].map(role => getComputedStyle(root.querySelector(`.myc-code-${role}`)!).color))
  expect(new Set(colors).size, 'each role has its own color').toBeGreaterThan(2)
})

test('draws the code in the ink of the code, and a marked line on the surface of the block', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const figure = page.locator('[data-section="prose"] figure.myc-code[data-line-numbers]')
  await expect(figure).toHaveCount(1)
  // The themes here give `code-ink` the value of `ink`: a value of its own shows that the text reads the role
  const colors = await figure.evaluate((root) => {
    (root as HTMLElement).style.setProperty('--code-ink', 'rgb(1, 2, 3)')
    return ['.myc-code-line', '.myc-code-text'].map(selector => getComputedStyle(root.querySelector(selector)!).color)
  })
  expect(colors).toEqual(['rgb(1, 2, 3)', 'rgb(1, 2, 3)'])
  // The contract holds the code roles on `surface-sunken` only, so a marked line paints no surface of its own: it has a bar and a bolder number
  const styles = await figure.evaluate(root => ['.myc-code-line:not([data-highlighted])', '.myc-code-line[data-highlighted]'].map((selector) => {
    const line = root.querySelector(selector)!
    return { background: getComputedStyle(line).backgroundColor, bar: getComputedStyle(line).boxShadow !== 'none', number: getComputedStyle(line, '::before').fontWeight }
  }))
  expect(styles).toEqual([
    { background: 'rgba(0, 0, 0, 0)', bar: false, number: '400' },
    { background: 'rgba(0, 0, 0, 0)', bar: true, number: '700' },
  ])
})

test('shows the table block with its caption and the headers of its columns and rows', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const table = page.locator('[data-section="prose"] .myc-table table')
  await expect(table).toHaveCount(1)
  await expect(table.locator('caption')).toHaveText('When to sow, by crop.')
  await expect(table.locator('thead th[scope="col"]')).toHaveText(['Crop', 'Sow', 'Days to harvest'])
  await expect(table.locator('tbody th[scope="row"]')).toHaveText(['Lettuce', 'Tomato', 'Garlic'])
})

test('is not indexable', async ({ page, request }) => {
  const response = await request.get('/_theme')
  expect(response.status()).toBe(200)
  expect(response.headers()['x-robots-tag']).toBe('noindex, nofollow')
  await page.goto('/_theme')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
})

test('keeps the active header\'s height although the alternate header\'s CSS is bundled', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/_theme')
  // The e2e build uses Bogotá: the bar (136px on desktop), not the centered header's 152px
  await expect(page.locator('html')).toHaveAttribute('data-layout-header', 'bar')
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--myc-header-h').trim())).toBe('136px')
})

test('follows the color mode toggle', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  await page.locator('[data-section="controls"]').getByRole('group', { name: 'Color theme' }).getByRole('button', { name: 'Night' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'noche')
})

test('shows six neutral categories whose colors use every role and wrap to the first', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const tags = page.locator('[data-section="labels"] .myc-specimen-row').first().locator('.myc-tag')
  await expect(tags).toHaveText(['Garden', 'Kitchen', 'Travel', 'Music', 'Books', 'Workshop'])
  const colors = await tags.evaluateAll(elements => elements.map(element => (element as HTMLElement).style.getPropertyValue('--tag-color')))
  expect(colors).toEqual(['var(--category-1)', 'var(--category-2)', 'var(--category-3)', 'var(--category-4)', 'var(--category-5)', 'var(--category-1)'])
})

test('draws the illustrations of the theme, one per slug it ships art for', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const row = page.locator('[data-specimen="illustrations"]')
  const count = await row.count()
  // A theme with no art (the starter) has no row; one with art (bogota) shows each picture
  if (count) await expect(row.locator('svg')).not.toHaveCount(0)
})

// ADR 0021, section 3: the server inlines one sprite with the names the page uses; no icon file is requested and the CSP is the page's own
test('draws its icons from one inline sprite, with no icon request', async ({ page }) => {
  const requested: string[] = []
  page.on('request', request => requested.push(new URL(request.url()).pathname))
  const response = await page.goto('/_theme', { waitUntil: 'networkidle' })
  expect(await page.locator('body > svg#myc-icons').count()).toBe(1)
  expect(await page.locator('svg#myc-icons > symbol').count()).toBe(22)
  const icon = page.locator('[data-specimen="icons-outline"] svg.myc-icon').first()
  const box = await icon.boundingBox()
  expect(box?.width).toBeGreaterThan(8)
  // The glyph is drawn: its path is in the symbol the use points at, and the stroke follows the text color
  await expect(page.locator('#myc-i-leaf path').first()).toHaveAttribute('d', /.+/)
  expect(requested.filter(path => (/\.svg$/.test(path) && !/\/_?media\//.test(path)) || /\/icons?\//.test(path))).toEqual([])
  expect(response?.headers()['content-security-policy']).not.toMatch(/icon/i)
})

test('shows the links of a call to action with an icon before, after and instead of the label, and a download', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const group = page.locator('.myc-specimen-group[data-section="page-cta"]')
  const banner = group.locator('[data-variant="banner"]')
  await expect(banner.getByRole('link', { name: 'Read the guide', exact: true }).locator('use')).toHaveAttribute('href', '#myc-i-leaf')
  const external = banner.getByRole('link', { name: 'Micelio', exact: true })
  await expect(external.locator('use')).toHaveAttribute('href', '#myc-i-heart')
  await expect(external).toHaveAttribute('rel', 'noopener noreferrer')
  const card = group.locator('[data-variant="card"]')
  await expect(card.getByRole('link', { name: 'Write to us', exact: true }).getByRole('img', { name: 'Write to us' })).toBeVisible()
  await expect(card.getByRole('link', { name: 'Download robots.txt' })).toHaveAttribute('download', '')
})

// Groups and reusable blocks (ADR 0022): the bands of the myc-group hook and a reference drawn as its target
test('shows a group in myc-group with its data-tone', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const groups = page.locator('.myc-specimen-group[data-section="composition"] .myc-group')
  await expect(groups).toHaveCount(3)
  expect(await groups.evaluateAll(nodes => nodes.map(node => [node.tagName, node.getAttribute('data-tone'), [...node.children].map(child => child.getAttribute('data-section'))]))).toEqual([
    ['DIV', 'default', ['stats']],
    ['DIV', 'raised', ['cta', 'cta']],
    ['DIV', 'accent', ['stats']],
  ])
  // Each tone takes its role's surface, and a member writes no tone of its own (the accent band's stats store `raised`)
  const surfaces = await groups.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundColor))
  expect(new Set(surfaces).size).toBe(3)
  await expect(groups.nth(2).locator('[data-tone]')).toHaveCount(0)
  // The band owns the vertical spacing: its first member yields the top of its own
  await expect(groups.first().locator('> section.myc-section')).toHaveCSS('padding-top', '0px')
})

test('shows a reference as its target under the target\'s own data-section hook, with no root of its own', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const band = page.locator('.myc-specimen-group[data-section="composition"] .myc-group[data-tone="raised"]')
  const target = band.locator('> section.myc-section[data-section="cta"]', { has: page.getByRole('heading', { name: 'A reusable call to action' }) })
  await expect(target).toBeVisible()
  await expect(target).toHaveAttribute('data-variant', 'card')
  await expect(page.locator('[data-section="composition"] [data-section="reusable"], [data-section="composition"] [data-myc-block]')).toHaveCount(0)
})

// A band whose members all draw nothing is left with Vue's comments alone (a reference without its block, a module that is off):
// it takes no room, while a band with a member keeps its surface
test('takes no room for a band whose members draw nothing', async ({ page }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const frame = page.locator('.myc-specimen-group[data-section="composition"] .myc-specimen-frame')
  const [empty, held] = await frame.evaluate((node) => {
    const band = (inner: Node[]): HTMLElement => {
      const element = document.createElement('div')
      element.className = 'myc-group'
      element.dataset.tone = 'accent'
      element.append(...inner)
      node.append(element)
      return element
    }
    const measure = (element: HTMLElement): [string, number] => [getComputedStyle(element).display, element.getBoundingClientRect().height]
    return [measure(band([document.createComment('['), document.createComment(']')])), measure(band([document.createElement('div')]))] as const
  })
  expect(empty).toEqual(['none', 0])
  expect(held[0]).toBe('flow-root')
  expect(held[1]).toBeGreaterThan(0)
})

test('every picture of the specimen loads', async ({ page }) => {
  await openPage(page, { name: 'specimen', path: '/_theme' })
  await expect(page.locator('.myc-specimen-group[data-section="page-gallery"] img')).toHaveCount(9)
  // Bogotá's hero keeps a copy per breakpoint: the hidden one has no source and no box, and fetches nothing
  const broken = await page.locator('img').evaluateAll(images => (images as HTMLImageElement[])
    .filter(image => image.naturalWidth === 0 && (image.currentSrc || image.getClientRects().length > 0))
    .map(image => ({ src: image.currentSrc || image.getAttribute('src'), group: image.closest('.myc-specimen-group')?.getAttribute('data-section') })))
  expect(broken, 'broken pictures').toEqual([])
})

test('every picture of the specimen\'s galleries links to a file that exists', async ({ page, request }) => {
  await page.goto('/_theme', { waitUntil: 'networkidle' })
  const links = page.locator('.myc-specimen-group[data-section="page-gallery"] a[data-lightbox]')
  await expect(links).toHaveCount(9)
  const hrefs = await links.evaluateAll(anchors => (anchors as HTMLAnchorElement[]).map(anchor => anchor.href))
  const answers = await Promise.all(hrefs.map(async href => ({ href, status: (await request.get(href)).status() })))
  expect(answers.filter(answer => answer.status !== 200)).toEqual([])
})
