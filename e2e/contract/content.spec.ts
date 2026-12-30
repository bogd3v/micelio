import { test, expect } from '@playwright/test'
import { z } from 'zod'
import { authUserResponseSchema } from '../../app/schemas/auth'
import { aboutSchema } from '../../app/schemas/blocks'
import { pageResponseSchema } from '../../app/schemas/pages'
import { siteSchema } from '../../app/schemas/site'
import { articlePageSchema, articleSchema, categoryCountSchema, readingPathSchema, searchResultSchema, tagCountSchema } from '../../app/schemas/posts'
import { jsonOf } from '../fixtures/json'
import { DEMO, expectShape } from './support'

// What the frontend's read routes get from a real CMS: the keys and types the app's interfaces rely on (docs/api.md), on the demo seed.

test('site settings: the identity, the modules and the social links', async ({ request }) => {
  const response = await request.get('/api/site?locale=en')
  expect(response.status()).toBe(200)
  const site = await jsonOf<{ name: string, modules: unknown }>(response)
  // The demo seed sets no theme override, so `theme` is absent
  expect(siteSchema.safeParse(site).error?.issues ?? []).toEqual([])
  expectShape(site, { name: 'string', description: 'string', url: 'string', defaultLocale: 'string', socialLinks: 'array', modules: 'object', logo: 'object?', favicon: 'object?' })
  expect(site.name).toBe(DEMO.siteName)
  expectShape(site.modules, { newsletter: 'boolean', comments: 'boolean', accounts: 'boolean', drafts: 'boolean', fediverse: 'boolean', search: 'boolean', support: 'boolean' })
})

for (const locale of ['en', 'es'] as const) {
  test(`the post list in ${locale}: a page of articles with their category and tags`, async ({ request }) => {
    const response = await request.get(`/api/posts?locale=${locale}`)
    expect(response.status()).toBe(200)
    const body = await jsonOf<{ data: Array<{ locale: string }>, meta: { pagination: { total: number } } }>(response)
    expect(articlePageSchema.safeParse(body).error?.issues ?? []).toEqual([])
    expectShape(body, { data: 'array', meta: 'object' })
    expectShape(body.meta.pagination, { page: 'number', pageSize: 'number', pageCount: 'number', total: 'number' })
    expect(body.meta.pagination.total).toBe(DEMO.articles[locale])
    for (const article of body.data) {
      expectShape(article, { documentId: 'string', title: 'string', description: 'string', slug: 'string', locale: 'string', publishedAt: 'string', tags: 'array', category: 'object?' })
      expect(article.locale).toBe(locale)
    }
  })
}

test('one post: the blocks, the category and its other language', async ({ request }) => {
  const response = await request.get(`/api/posts/${DEMO.firstArticle}?locale=en`)
  expect(response.status()).toBe(200)
  const article = await jsonOf<{ slug: string, blocks: unknown[], category: unknown, localizations: Array<{ locale: string }> }>(response)
  expect(articleSchema.safeParse(article).error?.issues ?? []).toEqual([])
  expectShape(article, { documentId: 'string', title: 'string', slug: 'string', locale: 'string', blocks: 'array', tags: 'array', category: 'object?', references: 'array', localizations: 'array' })
  expect(article.slug).toBe(DEMO.firstArticle)
  expect(article.blocks.length).toBeGreaterThan(0)
  for (const block of article.blocks) expectShape(block, { __component: 'string' })
  expect(article.localizations.map((entry: { locale: string }) => entry.locale)).toContain('es')
  expectShape(article.category, { slug: 'string', name: 'string' })
})

test('a post that does not exist answers 404', async ({ request }) => {
  expect((await request.get('/api/posts/no-such-article?locale=en')).status()).toBe(404)
})

for (const locale of ['en', 'es'] as const) {
  test(`a page with sections in ${locale}`, async ({ request }) => {
    const response = await request.get(`/api/pages/${DEMO.page[locale]}?locale=${locale}`)
    expect(response.status()).toBe(200)
    const page = await jsonOf<{ sections: [{ __component: string }, ...Array<{ __component: string }>] }>(response)
    expect(pageResponseSchema.safeParse(page).error?.issues ?? []).toEqual([])
    expectShape(page, { documentId: 'string', title: 'string', slug: 'string', locale: 'string', sections: 'array' })
    expect(page.sections.length).toBeGreaterThan(0)
    for (const section of page.sections) expect(section.__component).toMatch(/^(section|shared)\./)
    expect(page.sections[0].__component).toBe('section.hero')
  })
}

test('a page that does not exist answers 404', async ({ request }) => {
  expect((await request.get('/api/pages/no-such-page?locale=en')).status()).toBe(404)
})

test('the about page: blocks with their rendered html', async ({ request }) => {
  const response = await request.get('/api/about?locale=en')
  expect(response.status()).toBe(200)
  const about = await jsonOf<{ blocks: Array<{ __component: string }> }>(response)
  // Strapi sends `seo: null` for an empty component, which the demo About page has
  expect(aboutSchema.safeParse(about).error?.issues ?? []).toEqual([])
  expectShape(about, { documentId: 'string', title: 'string', locale: 'string', blocks: 'array' })
  const richText = about.blocks.find((block: { __component: string }) => block.__component === 'shared.rich-text')
  expectShape(richText, { body: 'string', html: 'string' })
})

test('the reading path of a category the CMS has, whatever its slug', async ({ request }) => {
  const response = await request.get('/api/reading-path?category=garden&locale=en')
  expect(response.status()).toBe(200)
  expect(readingPathSchema.safeParse(await response.json()).error?.issues ?? []).toEqual([])
})

test('the blog page of a category the CMS has, and a 404 for one it does not', async ({ request }) => {
  expect((await request.get('/blog/category/garden')).status()).toBe(200)
  expect((await request.get('/es/blog/category/garden')).status()).toBe(200)
  expect((await request.get('/blog/category/cooking')).status()).toBe(404)
})

test('search finds an article by its title', async ({ request }) => {
  const response = await request.get('/api/search?q=compost&locale=en')
  expect(response.status()).toBe(200)
  const results = await jsonOf<Array<{ slug: string }>>(response)
  expect(Array.isArray(results)).toBe(true)
  expect(z.array(searchResultSchema).safeParse(results).error?.issues ?? []).toEqual([])
  const hit = results.find((result: { slug: string }) => result.slug === 'compost-in-a-small-space')
  expectShape(hit, { documentId: 'string', slug: 'string', title: 'string', description: 'string', publishedAt: 'string', matchedIn: 'string', snippet: 'string', category: 'object?' })
})

test('categories and tags with their article counts', async ({ request }) => {
  const categories = await jsonOf<Array<{ slug: string, color: number | null, count: number }>>(await request.get('/api/categories?locale=en'))
  expect(z.array(categoryCountSchema).safeParse(categories).error?.issues ?? []).toEqual([])
  for (const category of categories) expectShape(category, { id: 'number', slug: 'string', name: 'string', featured: 'boolean', count: 'number' })
  // `color` is the pinned role (1 to 5) or null
  for (const category of categories) expect([null, 1, 2, 3, 4, 5]).toContain(category.color)
  for (const [slug, count] of Object.entries(DEMO.categories)) expect(categories.find((category: { slug: string }) => category.slug === slug)?.count).toBe(count)

  // The count is of the requested locale: every category stays listed, with at most the articles of that locale
  const spanish = await jsonOf<Array<{ slug: string, count: number }>>(await request.get('/api/categories?locale=es'))
  expect(z.array(categoryCountSchema).safeParse(spanish).error?.issues ?? []).toEqual([])
  // Same categories in both languages; the order may differ when no `order` is set, because the tie is broken by the localized name
  const slugsOf = (list: Array<{ slug: string }>): string[] => list.map(category => category.slug).sort()
  expect(slugsOf(spanish)).toEqual(slugsOf(categories))
  const spanishTotal = spanish.reduce((total: number, category: { count: number }) => total + category.count, 0)
  expect(spanishTotal).toBeLessThanOrEqual(DEMO.articles.es)

  const tags = await jsonOf<Array<{ slug: string, count: number }>>(await request.get('/api/tags?locale=en'))
  expect(z.array(tagCountSchema).safeParse(tags).error?.issues ?? []).toEqual([])
  for (const tag of tags) expectShape(tag, { slug: 'string', name: 'string', count: 'number' })
  for (const [slug, count] of Object.entries(DEMO.tags)) expect(tags.find((tag: { slug: string }) => tag.slug === slug)?.count).toBe(count)
})

// The schemas of app/schemas/ are what docs/openapi.json publishes: the real answer must satisfy them. The newsletter and fediverse modules are off
// on the contract server (no SMTP and no fediverse configuration, `effectiveModules`), and the signed-in routes need a session, so only the session
// check, which answers without a cookie, is parsed here
test('the session check without a session answers user null, as its response schema says', async ({ request }) => {
  const response = await request.get('/api/auth/me')
  expect(response.status()).toBe(200)
  expect(authUserResponseSchema.parse(await response.json())).toEqual({ user: null })
})
