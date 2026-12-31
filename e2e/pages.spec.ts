import { test, expect } from '@playwright/test'
import type { APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { parseJson } from './fixtures/json'

interface FaqJsonLd {
  '@type': string
  'mainEntity': [{ name: string }, ...unknown[]]
}

// How many stylesheets (linked or inline) of a page hold the section rules
async function sectionStylesheets(request: APIRequestContext, path: string): Promise<number> {
  const html = await (await request.get(path)).text()
  // The core's section rules are one stylesheet of the bundle; the theme's own `sections.css` is a file of its store entry (`/_t/<digest>/`)
  const hrefs = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(match => match[1]!).filter(href => !href.startsWith('/_t/'))
  let count = [...html.matchAll(/<style[^>]*>([^]*?)<\/style>/g)].filter(match => match[1]!.includes('myc-section-logo-track')).length
  for (const href of hrefs) {
    if ((await (await request.get(href)).text()).includes('myc-section-logo-track')) count++
  }
  return count
}

test('section CSS is one stylesheet on a section page and absent from the home and the blog', async ({ request }) => {
  expect(await sectionStylesheets(request, '/showcase')).toBe(1)
  expect(await sectionStylesheets(request, '/')).toBe(0)
  expect(await sectionStylesheets(request, '/blog')).toBe(0)
})

test('the theme\'s section styles are linked from its store entry, only on a section page', async ({ request }) => {
  const link = /<link rel="stylesheet" href="\/_t\/[0-9a-f]{64}\/sections\.css"/
  expect(await (await request.get('/showcase')).text()).toMatch(link)
  expect(await (await request.get('/')).text()).not.toMatch(link)
  expect(await (await request.get('/blog')).text()).not.toMatch(link)
})

const PAGES = [
  { path: '/showcase', title: 'Field Notes', description: 'A demo of every section a Micelio page can use.', canonical: 'https://bogdev.com.co/showcase', lang: 'en' },
  { path: '/es/muestra', title: 'Notas de campo', description: 'Una muestra de todas las secciones que puede usar una página de Micelio.', canonical: 'https://bogdev.com.co/es/muestra', lang: 'es' },
]

for (const entry of PAGES) {
  test(`${entry.path} renders every section with one h1 and its SEO`, async ({ page, request }) => {
    const response = await page.goto(entry.path, { waitUntil: 'networkidle' })
    expect(response?.status()).toBe(200)
    await expect(page.locator('[data-section]')).toHaveCount(17)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    // The hero opens the page, so its title is the h1
    await expect(page.locator('[data-section="hero"] h1')).toHaveCount(1)

    const html = await (await request.get(entry.path)).text()
    expect(html).toContain(`<title>${entry.title}</title>`)
    expect(html).toContain(`<meta name="description" content="${entry.description}">`)
    expect(html).toContain(`<link rel="canonical" href="${entry.canonical}">`)
    expect(html).toMatch(/<meta property="og:image" content="http[^"]*\/uploads\/page-og\.png">/)
    expect(html).toContain('<link rel="alternate" hreflang="en" href="https://bogdev.com.co/showcase">')
    expect(html).toContain('<link rel="alternate" hreflang="es" href="https://bogdev.com.co/es/muestra">')
    expect(html).toContain('<link rel="alternate" hreflang="x-default" href="https://bogdev.com.co/showcase">')
  })
}

// bogd3v/micelio-cms#460: the badge above the title, with no icon when it has none (the specimen covers the icon); a split hero draws its media, not its background
test('the showcase hero shows its badge, and draws its media', async ({ page }) => {
  await page.goto('/showcase', { waitUntil: 'networkidle' })
  const hero = page.locator('section[data-section="hero"]')
  const badge = hero.locator('.myc-section-head > .myc-section-badge')
  await expect(badge).toHaveText('Spring notes')
  await expect(badge.locator('svg')).toHaveCount(0)
  expect(await hero.locator('.myc-section-head > *').evaluateAll(nodes => nodes.map((node): unknown => node.className))).toEqual(['myc-section-badge', 'myc-section-title', 'myc-section-text'])
  await expect(hero.locator('.myc-section-media img')).toHaveAttribute('src', /hero\.png/)
})

test('the locale switcher goes to the translated slug', async ({ page }) => {
  await page.goto('/showcase', { waitUntil: 'networkidle' })
  await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'Español' }).click()
  await expect(page).toHaveURL(/\/es\/muestra$/)
})

test('an unknown page and a bad slug show the 404 page', async ({ page }) => {
  for (const path of ['/does-not-exist', '/Showcase', '/es/does-not-exist']) {
    const response = await page.goto(path, { waitUntil: 'networkidle' })
    expect(response?.status(), path).toBe(404)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/not found|no encontrada/i)
  }
})

test('static routes win over the catch-all', async ({ page }) => {
  await page.goto('/about', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi, I am Alejandro.')
})

test('a page without a hero names itself with its title as the h1', async ({ page }) => {
  await page.goto('/many-lists', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Many lists')
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
})

test('the prose block of a page renders next to rich-text, with an id on every heading', async ({ page }) => {
  await page.goto('/scene-hero', { waitUntil: 'networkidle' })
  const prose = page.locator('[data-section="rich-text"]').nth(1)
  await expect(prose.locator('h2')).toHaveText(['Prose in a page', 'Prose in a page'])
  expect(await prose.locator('h2').evaluateAll(headings => headings.map(heading => heading.id))).toEqual(['prose-in-a-page', 'prose-in-a-page-2'])
  await expect(prose.locator('p')).toHaveText('The same Markdown as an article.')
})

// Page composition (ADR 0022, section 1): the server reads the targets of the `composition` page's references from the mock Strapi, which answers
// `reusable-newsletter` in English and not `reusable-announcement`, published in Spanish only
test('a reference renders its published target, and nothing for one missing in the locale', async ({ page }) => {
  await page.goto('/composition')
  const band = page.locator('.myc-group')
  await expect(band).toHaveAttribute('data-tone', 'accent')
  // The target draws in the reference's place, inside the band the reference is a member of
  expect(await band.evaluate(node => [...node.children].map(child => child.getAttribute('data-section')))).toEqual(['hero', 'stats', 'newsletter'])
  await expect(band.locator('> section.myc-section[data-section="newsletter"]')).toContainText('A reusable newsletter')
  // The missing target, and the reference with no target, draw nothing
  expect(await page.locator('section.myc-section').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-section')))).toEqual(['hero', 'stats', 'newsletter', 'cta'])
  await expect(page.getByText('Un anuncio')).toHaveCount(0)
})

test('the code block of a page is highlighted on the server, with its file name, a marked line and a caption', async ({ page }) => {
  await page.goto('/scene-hero', { waitUntil: 'networkidle' })
  const figure = page.locator('[data-section="code"] figure.myc-code')
  await expect(figure.locator('.myc-code-filename')).toHaveText('terminal')
  await expect(figure.locator('figcaption')).toHaveText('The command that starts the demo.')
  await expect(figure.locator('.myc-code-line[data-highlighted]')).toHaveCount(1)
  await expect(figure.locator('.myc-code-muted')).toHaveText('# the site answers on http://localhost:3000')
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('the FAQ opens and no video autoplays', async ({ page }) => {
    await page.goto('/showcase')
    const first = page.locator('[data-section="faq"] details').first()
    await expect(first).not.toHaveAttribute('open', '')
    await first.locator('summary').click()
    await expect(first).toHaveAttribute('open', '')
    await expect(page.locator('video[autoplay]')).toHaveCount(0)
  })

  test('a plan shows its monthly and its yearly price, and no toggle', async ({ page }) => {
    await page.goto('/plan-fields')
    const block = page.locator('[data-section="pricing"][data-variant="cards"]')
    await expect(block.locator('.myc-section-plan').nth(1).locator('.myc-section-plan-amount:visible')).toHaveText(['from 12 EUR per month', 'from 120 EUR per year', 'from 500 EUR one-time payment'])
    await expect(block.getByRole('button')).toHaveCount(0)
  })
})

test('/link-fields draws the links of its sections with their icon, external and download', async ({ page, request }) => {
  await page.goto('/link-fields', { waitUntil: 'networkidle' })
  const hero = page.locator('[data-section="hero"] .myc-section-actions')
  await expect(hero.getByRole('link', { name: 'Read the notes', exact: true }).locator('use')).toHaveAttribute('href', '#myc-i-leaf')
  const external = hero.getByRole('link', { name: 'Micelio', exact: true })
  await expect(external).toHaveAttribute('rel', 'noopener noreferrer')
  expect(await external.getAttribute('target')).toBeNull()
  // The icon alone: the label is the name the link has, and the glyph is drawn
  const alone = page.locator('[data-section="pricing"]').getByRole('link', { name: 'Choose', exact: true })
  await expect(alone).toHaveText('')
  expect((await alone.locator('svg').boundingBox())?.width).toBeGreaterThan(8)
  // A click downloads the file and the page stays
  const started = page.waitForEvent('download')
  await page.locator('[data-section="cta"]').getByRole('link', { name: 'Download robots.txt' }).click()
  expect(new URL((await started).url()).pathname).toBe('/robots.txt')
  await expect(page).toHaveURL(/\/link-fields$/)

  // The sprite holds the icons of the links and no other, and a page the browser renders by itself gets the same from the API
  const ids = ['myc-i-brand-github', 'myc-i-leaf', 'myc-i-shopping-cart']
  expect((await page.locator('svg#myc-icons > symbol').evaluateAll(symbols => symbols.map(symbol => symbol.id))).sort()).toEqual(ids)
  const body = await (await request.get('/api/pages/link-fields?locale=en')).json() as { iconSymbols?: Record<string, string> }
  expect(Object.keys(body.iconSymbols ?? {}).sort()).toEqual(ids)
})

test('after a client-side navigation a filled link icon has its symbol in the page', async ({ page }) => {
  // The first page has a sprite of its own, in outline: the filled symbol can only come with the response of the second
  await page.goto('/link-fields', { waitUntil: 'networkidle' })
  const symbol = page.locator('svg#myc-icons > symbol#myc-i-heart-filled')
  await expect(symbol).toHaveCount(0)
  // A mark that a full page load would lose
  await page.evaluate(() => {
    document.documentElement.dataset.sameDocument = 'yes'
  })
  await page.evaluate(async () => {
    const root = document.querySelector('#__nuxt') as unknown as { __vue_app__: { config: { globalProperties: { $router: { push: (path: string) => Promise<unknown> } } } } }
    await root.__vue_app__.config.globalProperties.$router.push('/link-fields-filled')
  })
  const link = page.locator('[data-section="cta"]').getByRole('link', { name: 'Read the notes', exact: true })
  await expect(link.locator('use')).toHaveAttribute('href', '#myc-i-heart-filled')
  await expect(symbol).toHaveCount(1)
  expect(await symbol.locator('path').count()).toBeGreaterThan(0)
  await expect(page.locator('html')).toHaveAttribute('data-same-document', 'yes')
  await expect(page.locator('[data-section="cta"]')).not.toHaveAttribute('data-iconStyle')
})

// bogd3v/micelio-cms#461: the icon is a name drawn from the sprite, the title is the text of the link, and the number of an item is a CSS counter
test('/feature-fields numbers its features and draws their icons, links and badges', async ({ page, request }) => {
  await page.goto('/feature-fields', { waitUntil: 'networkidle' })
  const grid = page.locator('[data-section="feature-grid"][data-variant="numbered"]')
  const items = grid.locator('ol > li.myc-section-item')
  await expect(items).toHaveCount(3)
  expect(await items.evaluateAll(nodes => nodes.map(node => getComputedStyle(node, '::before').content))).toEqual(Array(3).fill('counter(myc-feature)'))
  const title = items.first().getByRole('link', { name: 'Light', exact: true })
  await expect(title).toHaveAttribute('href', '/privacy')
  await expect(items.nth(1).locator('.myc-section-badge')).toHaveText('Balcony')
  await expect(items.nth(2).locator('svg')).toHaveCount(0)
  // The columns option applies to the numbered grid as it does to the plain one
  expect(await grid.locator('ol').evaluate(list => getComputedStyle(list).gridTemplateColumns.split(' ').length)).toBe(2)

  const ids = ['myc-i-arrow-right', 'myc-i-leaf', 'myc-i-plant', 'myc-i-sun']
  expect((await page.locator('svg#myc-icons > symbol').evaluateAll(symbols => symbols.map(symbol => symbol.id))).sort()).toEqual(ids)
  const body = await (await request.get('/api/pages/feature-fields?locale=en')).json() as { iconSymbols?: Record<string, string> }
  expect(Object.keys(body.iconSymbols ?? {}).sort()).toEqual(ids)
})

test('/showcase-fields draws the eyebrow and the bullets of a media showcase', async ({ page, request }) => {
  await page.goto('/showcase-fields', { waitUntil: 'networkidle' })
  const blocks = page.locator('[data-section="media-showcase"]')
  await expect(blocks.first().locator('.myc-section-head > .myc-eyebrow')).toHaveText('On the balcony')
  await expect(blocks.nth(1).locator('.myc-eyebrow')).toHaveCount(0)
  for (const [index, texts] of [['Four hours of sun', 'A little water, often'], ['Water twice a day', 'Shade']].entries()) {
    const items = blocks.nth(index).locator('ul.myc-section-items > li')
    await expect(items).toHaveText(texts)
    // The one with an icon draws it and no dot, the other the core's dot; both texts start at the same place
    const drawn = await items.evaluateAll(nodes => nodes.map((node) => {
      const text = node.querySelector('span')!
      const range = document.createRange()
      range.selectNodeContents(text)
      return { icon: (node.querySelector('svg')?.getBoundingClientRect().width ?? 0) > 8, dot: getComputedStyle(text, '::before').content, start: Math.round(range.getBoundingClientRect().left) }
    }))
    expect(drawn.map(({ icon, dot }) => [icon, dot])).toEqual([[true, 'none'], [false, '"•"']])
    expect(Math.abs(drawn[0]!.start - drawn[1]!.start)).toBeLessThanOrEqual(1)
  }
  const { violations } = await new AxeBuilder({ page }).include('[data-section="media-showcase"]').analyze()
  expect(violations).toEqual([])

  const ids = ['myc-i-heart-filled', 'myc-i-leaf']
  expect((await page.locator('svg#myc-icons > symbol').evaluateAll(symbols => symbols.map(symbol => symbol.id))).sort()).toEqual(ids)
  const body = await (await request.get('/api/pages/showcase-fields?locale=en')).json() as { iconSymbols?: Record<string, string> }
  expect(Object.keys(body.iconSymbols ?? {}).sort()).toEqual(ids)
})

test('/cta-fields draws the illustration of a call to action beside its text or between its text and its links', async ({ page }) => {
  await page.goto('/cta-fields', { waitUntil: 'networkidle' })
  const boxes = (title: string) => page.locator('[data-section="cta"]', { has: page.getByRole('heading', { name: title, exact: true }) }).evaluate(root =>
    ['.myc-section-head', '.myc-section-media', '.myc-section-actions'].map((selector) => {
      const box = root.querySelector(selector)?.getBoundingClientRect()
      return { x: Math.round(box?.x ?? -1), right: Math.round(box?.right ?? -1), y: Math.round(box?.y ?? -1), bottom: Math.round(box?.bottom ?? -1) }
    }))
  await expect(page.getByRole('img', { name: 'A balcony with pots' })).toBeVisible()
  for (const title of ['A card', 'A split card', 'A split banner']) {
    const [head, media, actions] = await boxes(title)
    expect(media!.x, title).toBeGreaterThanOrEqual(head!.right)
    expect(media!.x, title).toBeGreaterThanOrEqual(actions!.right)
    // The links follow the text, however tall the illustration is
    expect(actions!.y - head!.bottom, title).toBeGreaterThanOrEqual(0)
    expect(actions!.y - head!.bottom, title).toBeLessThanOrEqual(48)
  }
  const [head, media, actions] = await boxes('A banner')
  expect(media!.y).toBeGreaterThanOrEqual(head!.bottom)
  expect(actions!.y).toBeGreaterThanOrEqual(media!.bottom)
  expect(Math.abs((media!.x + media!.right) - (head!.x + head!.right))).toBeLessThanOrEqual(2)
  expect((await boxes('No illustration'))[1]!.x).toBe(-1)

  await page.setViewportSize({ width: 390, height: 844 })
  for (const title of ['A card', 'A banner', 'A split card', 'A split banner']) {
    const [top, middle, bottom] = await boxes(title)
    expect(middle!.y, title).toBeGreaterThanOrEqual(top!.bottom)
    expect(bottom!.y, title).toBeGreaterThanOrEqual(middle!.bottom)
  }
  const { violations } = await new AxeBuilder({ page }).include('[data-section="cta"]').analyze()
  expect(violations).toEqual([])
})

// bogd3v/micelio-cms#469: a plan of each shape; the plan with a monthly and a yearly price brings the billing toggle, whose island loads near the viewport
test('/plan-fields draws both shapes of a plan and switches between the monthly and the yearly price', async ({ page, request }) => {
  await page.goto('/plan-fields', { waitUntil: 'networkidle' })
  for (const variant of ['cards', 'table']) {
    const block = page.locator(`[data-section="pricing"][data-variant="${variant}"]`)
    await block.scrollIntoViewIfNeeded()
    await expect(block.locator('micelio-pricing-toggle')).toHaveAttribute('data-state', 'ready')
    const amounts = block.locator('.myc-section-plan-amount:visible')
    await expect(amounts).toHaveText(['$5 per season', 'from 12 EUR per month', 'from 500 EUR one-time payment', '$30 per year'])
    const toggle = block.getByRole('group', { name: 'Billing period' })
    await expect(toggle.getByRole('button', { name: 'Monthly' })).toHaveAttribute('aria-pressed', 'true')
    await toggle.getByRole('button', { name: 'Yearly' }).click()
    await expect(toggle.getByRole('button', { name: 'Monthly' })).toHaveAttribute('aria-pressed', 'false')
    // A plan with a single price keeps it, whatever the period
    await expect(amounts).toHaveText(['$5 per season', 'from 120 EUR per year', 'from 500 EUR one-time payment', '$30 per year'])

    const plans = block.locator('.myc-section-plan')
    // The lines of the old shape keep the check that the core writes before each; a feature item draws its own marker
    expect(await plans.first().locator('.myc-section-plan-features li').evaluateAll(lines => lines.map(line => getComputedStyle(line, '::before').content))).toEqual(['"✓ "', '"✓ "'])
    const features = plans.nth(1).locator('.myc-section-plan-features li')
    expect(await features.evaluateAll(items => items.map(item => [getComputedStyle(item, '::before').content, item.querySelector('use')?.getAttribute('href')]))).toEqual([['none', '#myc-i-check'], ['none', '#myc-i-leaf'], ['none', '#myc-i-x']])
    await expect(features).toHaveText(['Included: 8 seed packs', 'Included: A planting guide', 'Not included: Email support'])
    await expect(plans.nth(1)).toContainText('Most chosen')
  }
  const { violations } = await new AxeBuilder({ page }).include('[data-section="pricing"]').analyze()
  expect(violations).toEqual([])

  const ids = ['myc-i-check', 'myc-i-leaf', 'myc-i-x']
  expect((await page.locator('svg#myc-icons > symbol').evaluateAll(symbols => symbols.map(symbol => symbol.id))).sort()).toEqual(ids)
  const body = await (await request.get('/api/pages/plan-fields?locale=en')).json() as { iconSymbols?: Record<string, string> }
  expect(Object.keys(body.iconSymbols ?? {}).sort()).toEqual(ids)
})

test('the plans stay in place when the billing toggle appears', async ({ page }) => {
  // The page opens with its plans, and the island waits until the test lets it through
  let release = (): void => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/_islands/pricing-toggle*', async (route) => {
    await held
    await route.continue()
  })
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: '[data-section="rich-text"] { display: none }' }))))
  const requested = page.waitForRequest('**/_islands/pricing-toggle*')
  await page.goto('/plan-fields')
  await requested
  const block = page.locator('[data-section="pricing"][data-variant="cards"]')
  const top = () => block.locator('.myc-section-items').evaluate(list => list.getBoundingClientRect().top + window.scrollY)
  await expect(block.getByRole('button')).toHaveCount(0)
  const before = await top()
  release()
  await expect(block.getByRole('button', { name: 'Monthly' })).toBeVisible()
  expect(await top()).toBe(before)
})

test('/showcase emits one FAQPage JSON-LD with the questions of its FAQ block, in Spanish too', async ({ request }) => {
  for (const [path, first] of [['/showcase', 'Do I need a garden?'], ['/es/muestra', '¿Necesito un jardín?']] as const) {
    const html = await (await request.get(path)).text()
    const faqs = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([^]*?)<\/script>/g)].map(match => parseJson<FaqJsonLd>(match[1]!)).filter(block => block['@type'] === 'FAQPage') as [FaqJsonLd]
    expect(faqs, path).toHaveLength(1)
    expect(faqs[0].mainEntity).toHaveLength(2)
    expect(faqs[0].mainEntity[0].name).toBe(first)
  }
})

test('the FAQ item the CMS marks defaultOpen is open on load', async ({ page }) => {
  await page.goto('/showcase')
  const items = page.locator('[data-section="faq"] details')
  await expect(items.nth(0)).not.toHaveAttribute('open', '')
  await expect(items.nth(1)).toHaveAttribute('open', '')
})

test('/showcase has no axe violations', async ({ page }) => {
  await page.goto('/showcase', { waitUntil: 'networkidle' })
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  const summary = results.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.target.join(' ')).join(' | ')}`)
  expect(summary).toEqual([])
})
