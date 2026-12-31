import { createHash } from 'node:crypto'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { join } from 'node:path'
import sanitizeHtml from 'sanitize-html'
import { z } from 'zod'
import { $fetch as typedFetch, fetch, setup, useTestContext } from '@nuxt/test-utils/e2e'
import type { FetchOptions } from 'ofetch'
import type { RawStrapiArticle } from '~/interfaces/strapi-post'
import type { Page, PageSection } from '~/interfaces/page'
import type { ThemeStatus } from '~/interfaces/theme'
import type { StrapiRichText } from '~/interfaces/strapi-blocks'
import { HASHED_TOKENS, startMockStrapi, WEBFINGER_JRD } from './mock-strapi'
import { MOCK_REDIRECT_TARGET, MOCK_TRACKER_SCRIPT, startMockUmami } from './mock-umami'
import { confirmationToken, resetCode, testUsers } from '../../e2e/fixtures/auth.mjs'
import { pageFixtures } from '../../e2e/fixtures/pages.mjs'
import { draftArticles as draftArticleFixtures, draftPage as draftPageFixture } from '../../e2e/fixtures/drafts.mjs'
import { aboutSchema } from '~/schemas/blocks'
import { commentSchema, commentsResponseSchema, commentTreeSchema } from '~/schemas/comments'
import { draftListResponseSchema, draftPageResponseSchema } from '~/schemas/drafts'
import { pageResponseSchema } from '~/schemas/pages'
import { siteSchema } from '~/schemas/site'
import { themeCatalogueSchema, themeContentsSchema, themeStatusSchema } from '~/schemas/theme'
import { articlePageSchema, articleSchema, categoryCountSchema, draftArticleResponseSchema, readingPathSchema, searchResultSchema } from '~/schemas/posts'
import { contrastRatio, parseHex } from '~/helpers/color'
import { inlineScripts } from '~/helpers/securityHeaders'
import { declaredAssets, fontsOf, kb as weightKb } from '~/helpers/weight'
import type { WeightReport } from '~/interfaces/preview'
import { weightReportResponseSchema } from '~/schemas/preview'
import { renderSocialCard } from '../../server/lib/socialCard'
import { DEFAULT_LAYOUT, SLOT_NAMES } from '../../modules/theme/constants'

const SITE_URL = 'https://bogdev.test'

// The drafts fixtures are plain JavaScript, and the tests read and write these fields of them: typed once, the same objects
const draftPage = draftPageFixture as { slug: string, title: string, updatedAt: string }
const draftArticles = draftArticleFixtures as Array<{ documentId: string, locale: string, updatedAt: string }>

/** `$fetch` without the typed Nitro routes, whose type instantiation passes the compiler's depth limit in a file this long. */
const $fetch = typedFetch as <T = unknown>(request: string, options?: FetchOptions) => Promise<T>

const mock = await startMockStrapi()
const umami = await startMockUmami()
process.env.NUXT_PUBLIC_STRAPI_URL = mock.url
process.env.NUXT_SMTP_PORT = '1'
// A full SMTP setting keeps the newsletter module on; port 1 makes every send fail fast
process.env.NUXT_SMTP_HOST = '127.0.0.1'
process.env.NUXT_SMTP_USER = 'test'
process.env.NUXT_SMTP_PASS = 'test'
process.env.NUXT_NEWSLETTER_FROM = 'BogDev <no-reply@bogdev.test>'
process.env.NUXT_STRAPI_API_TOKEN = 'test-api-token'
const ADMIN_ORIGIN = 'https://cms.bogdev.test'
process.env.NUXT_PREVIEW_ADMIN_ORIGIN = ADMIN_ORIGIN
const FORWARDER_SECRET = 'forwarder-secret-0123456789-abcdefghij'
process.env.NUXT_STRAPI_FORWARDER_SECRET = FORWARDER_SECRET
process.env.NUXT_PUBLIC_SITE_URL = SITE_URL
// Module switches must take effect at once in these tests
process.env.NUXT_SITE_CACHE_SECONDS = '0'
process.env.NUXT_MEDIA_URL = 'https://resources.bogdev.com.co'
process.env.NUXT_PUBLIC_FEDIVERSE_HANDLE = '@bogdev@api.bogdev.com.co'
process.env.NUXT_PUBLIC_FEDIVERSE_ACTOR_URL = 'https://api.bogdev.com.co/fediverse/user/devbog'
process.env.NUXT_PUBLIC_FEDIVERSE_ARTICLES_URL = 'https://api.bogdev.com.co/fediverse/articles'
process.env.NUXT_UMAMI_URL = umami.url
process.env.NUXT_PUBLIC_UMAMI_WEBSITE_ID = 'site-1'

await setup({
  server: true,
  setupTimeout: 600_000,
  nuxtConfig: {
    nitro: { prerender: { crawlLinks: false } },
  },
})

beforeEach(() => {
  mock.requests.length = 0
  mock.siteRequests.length = 0
  mock.failures.pathOrder = false
  mock.failures.about = false
  mock.failures.site = false
  mock.failures.categories = false
  mock.failures.broken = ''
  mock.failures.webfinger = ''
  mock.webfingerHeaders.value = null
  mock.theme.value = null
  mock.preview.calls.length = 0
  mock.preview.state.permission = true
  mock.preview.state.omitActor = false
  mock.homePage.value = null
  mock.securityContact.value = null
  mock.fediverseUsername.value = null
  for (const module of Object.keys(mock.modules) as (keyof typeof mock.modules)[]) mock.modules[module] = true
  umami.requests.length = 0
})

/** The CMS route that finds a subscriber by a request body. */
const LOOKUP_PATH = '/api/subscribers/lookup'

// Nitro caches the category list for ten minutes per locale and a failure is never stored. The server reads the English list while it boots,
// so these tests use the Spanish one, which nothing has read yet: they must stay before every other test that asks for Spanish categories
describe('when the CMS cannot list the categories', () => {
  it('does not guess a redirect for a legacy filter: without the list a category cannot be told from a tag', async () => {
    mock.failures.categories = true
    const response = await fetch('/es/blog?category=linux', { redirect: 'manual' })
    expect(response.status).toBe(200)
    expect(response.headers.get('location')).toBeNull()
  })

  it('answers 502 for the category list and the category feed, and stores nothing', async () => {
    mock.failures.categories = true
    await expect($fetch('/api/categories', { query: { locale: 'es' } })).rejects.toMatchObject({ response: { status: 502 } })
    expect((await fetch('/es/feed/linux.xml')).status).toBe(502)
  })

  it('serves the list again once the CMS recovers', async () => {
    const result = await $fetch<unknown[]>('/api/categories', { query: { locale: 'es' } })
    expect(result.length).toBeGreaterThan(0)
  })
})

describe('/api/categories', () => {
  it('returns the categories of the CMS by order, whatever their slugs, and hides those without a slug', async () => {
    const result = await $fetch<Array<{ slug: string | null, name: string, count: number, featured: boolean, color: number | null }>>('/api/categories', { query: { locale: 'en' } })
    expect(result.map(category => [category.slug, category.count])).toEqual([
      ['privacidad', 0],
      ['diy', 0],
      ['ia', 0],
      ['software', 1],
      ['linux', 1],
      ['garden', 0],
      ['kitchen', 0],
    ])
    expect(Object.keys(result[0]!).sort()).toEqual(['color', 'count', 'description', 'featured', 'id', 'name', 'order', 'slug'])
    expect(result.map(category => [category.slug, category.featured, category.color])).toEqual([
      ['privacidad', true, null], ['diy', true, null], ['ia', false, null], ['software', false, 2], ['linux', false, null], ['garden', false, null], ['kitchen', false, null],
    ])
    expect(z.array(categoryCountSchema).safeParse(result).error?.issues ?? []).toEqual([])
  })

  it('counts articles of the requested locale only', async () => {
    const result = await $fetch<Array<{ slug: string | null, count: number }>>('/api/categories', { query: { locale: 'es' } })
    expect(result.find(category => category.slug === 'software')?.count).toBe(1)
    expect(result.find(category => category.slug === 'linux')?.count).toBe(0)
  })

  it('names each category in the requested locale and falls back to the slug when it has no translation', async () => {
    const english = await $fetch<Array<{ slug: string, name: string }>>('/api/categories', { query: { locale: 'en' } })
    expect(english.find(category => category.slug === 'linux')?.name).toBe('Linux and open source')
    expect(english.find(category => category.slug === 'kitchen')?.name).toBe('Kitchen')
    const spanish = await $fetch<Array<{ slug: string, name: string }>>('/api/categories', { query: { locale: 'es' } })
    expect(spanish.find(category => category.slug === 'linux')?.name).toBe('Linux y código abierto')
    expect(spanish.find(category => category.slug === 'garden')?.name).toBe('Jardín')
    expect(spanish.find(category => category.slug === 'kitchen')?.name).toBe('kitchen')
    // Every category of the default locale stays in the list, in its order; one that exists only in Spanish is added at the end
    expect(english.map(category => category.slug)).not.toContain('invierno')
    expect(spanish.map(category => category.slug)).toEqual([...english.map(category => category.slug), 'invierno'])
  })
})

describe('/api/posts category filter', () => {
  it('filters by category slug', async () => {
    const result = await $fetch<{ data: Array<{ slug: string }> }>('/api/posts', { query: { locale: 'en', category: 'linux' } })
    expect(result.data.map(post => post.slug)).toEqual(['linux-server-hardening-guide'])
    const strapiRequests = mock.requests.filter(request => request.method === 'GET' && request.path === '/api/articles')
    expect(getNestedValue(strapiRequests.at(-1)!.query, ['filters', 'category', 'slug', '$eq'])).toBe('linux')
  })
})

describe('/api/tags', () => {
  it('returns the tags used in the locale, most used first, and hides unused ones', async () => {
    const result = await $fetch<Array<{ slug: string, name: string, count: number }>>('/api/tags', { query: { locale: 'en' } })
    expect(result).toEqual([
      { slug: 'devops', name: 'DevOps', count: 2 },
      { slug: 'linux', name: 'Linux', count: 1 },
      { slug: 'typescript', name: 'TypeScript', count: 1 },
      { slug: 'vue', name: 'Vue', count: 1 },
    ])
    const upstream = mock.requests.find(request => request.path === '/api/tags')
    expect(upstream?.query).toMatchObject({ locale: 'en', fields: ['name', 'slug'] })
  })

  it('counts articles of the requested locale only', async () => {
    const result = await $fetch<Array<{ slug: string, count: number }>>('/api/tags', { query: { locale: 'es' } })
    expect(result).toEqual([{ slug: 'vue', name: 'Vue', count: 1 }])
  })
})

describe('/api/posts tag filter', () => {
  it('filters by the tag relation and returns each article with its tags', async () => {
    const result = await $fetch<{ data: RawStrapiArticle[] }>('/api/posts', { query: { locale: 'en', tag: 'devops' } })
    expect(result.data.map(post => post.slug)).toEqual(['understanding-vue-composables', 'linux-server-hardening-guide'])
    expect(result.data[1]?.tags).toEqual([
      { id: 53, documentId: 'tag-linux', name: 'Linux', slug: 'linux' },
      { id: 54, documentId: 'tag-devops', name: 'DevOps', slug: 'devops' },
    ])
    const upstream = mock.requests.filter(request => request.path === '/api/articles').at(-1)!
    expect(getNestedValue(upstream.query, ['filters', 'tags', 'slug', '$eq'])).toBe('devops')
    expect(getNestedValue(upstream.query, ['populate', 'tags', 'fields'])).toEqual(['name', 'slug'])
  })

  it('returns an empty page for a tag no article has', async () => {
    const result = await $fetch<{ data: RawStrapiArticle[] }>('/api/posts', { query: { locale: 'en', tag: 'docker' } })
    expect(result.data).toEqual([])
  })
})

describe('/api/posts sort', () => {
  type PostsPage = { data: Array<{ documentId: string }>, meta: { pagination: { page: number, pageSize: number, total: number, pageCount: number } } }
  const ids = (response: PostsPage) => response.data.map(post => post.documentId)

  it('sorts by newest first by default and for unknown values', async () => {
    expect(ids(await $fetch<PostsPage>('/api/posts', { query: { locale: 'en' } }))).toEqual(['doc-vue', 'doc-linux'])
    expect(ids(await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', sort: 'recent' } }))).toEqual(['doc-vue', 'doc-linux'])
    expect(ids(await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', sort: 'popular' } }))).toEqual(['doc-vue', 'doc-linux'])
    const upstream = mock.requests.filter(request => request.path === '/api/articles')
    expect(upstream.every(request => request.query.sort === 'publishedAt:desc')).toBe(true)
  })

  it('sorts by oldest first', async () => {
    const response = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', sort: 'oldest' } })
    expect(ids(response)).toEqual(['doc-linux', 'doc-vue'])
    expect(mock.requests.find(request => request.path === '/api/articles')?.query.sort).toBe('publishedAt:asc')
  })

  it('sorts by fediverse conversation with the backend ranking, page by page', async () => {
    const first = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', sort: 'fediverse', page: 1, pageSize: 1 } })
    const second = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', sort: 'fediverse', page: 2, pageSize: 1 } })
    expect(ids(first)).toEqual(['doc-linux'])
    expect(ids(second)).toEqual(['doc-vue'])
    expect(second.meta.pagination).toEqual({ page: 2, pageSize: 1, pageCount: 2, total: 2 })

    const ranking = mock.requests.filter(request => request.path === '/api/fediverse/articles/ranking')
    expect(ranking.map(request => request.query)).toEqual([
      { page: '1', pageSize: '1', locale: 'en' },
      { page: '2', pageSize: '1', locale: 'en' },
    ])
  })

  it('passes the category and search filters to the ranking', async () => {
    const response = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', sort: 'fediverse', category: 'software', search: 'vue' } })
    expect(ids(response)).toEqual(['doc-vue'])
    const ranking = mock.requests.find(request => request.path === '/api/fediverse/articles/ranking')
    expect(ranking?.query).toMatchObject({ category: 'software', search: 'vue' })
  })

  it('passes the tag to the ranking', async () => {
    const response = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', sort: 'fediverse', tag: 'vue' } })
    expect(ids(response)).toEqual(['doc-vue'])
    const ranking = mock.requests.find(request => request.path === '/api/fediverse/articles/ranking')
    expect(ranking?.query).toMatchObject({ tag: 'vue' })
  })

  it('falls back to newest first when the ranking fails', async () => {
    const response = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', sort: 'fediverse', search: 'fail' } })
    expect(response.data).toEqual([])
    expect(mock.requests.find(request => request.path === '/api/articles')?.query.sort).toBe('publishedAt:desc')
  })
})

describe('content search', () => {
  type PostsPage = { data: Array<{ documentId: string, snippet?: string | null }>, meta: { pagination: { total: number } } }

  it('searches only titles by default', async () => {
    expect(await $fetch('/api/search', { query: { q: 'ssh', locale: 'en' } })).toEqual([])
    const upstream = mock.requests.find(request => request.path === '/api/articles/search')
    expect(upstream?.query).toEqual({ q: 'ssh', locale: 'en', limit: '10' })
  })

  it('also searches descriptions and bodies with content=1 and returns the snippet', async () => {
    const results = await $fetch<Array<Record<string, unknown>>>('/api/search', { query: { q: 'ssh', locale: 'en', content: '1' } })
    expect(results).toEqual([{
      documentId: 'doc-linux',
      slug: 'linux-server-hardening-guide',
      title: 'Linux Server Hardening Guide',
      description: expect.any(String) as string,
      publishedAt: '2026-01-15T10:00:00.000Z',
      category: { slug: 'linux', name: 'Linux y código abierto' },
      matchedIn: 'content',
      snippet: 'Start with SSH key authentication.',
    }])
    expect(mock.requests.find(request => request.path === '/api/articles/search')?.query).toMatchObject({ content: '1' })
  })

  it('does not call the backend for short queries', async () => {
    expect(await $fetch('/api/search', { query: { q: 'ss', content: '1' } })).toEqual([])
    expect(mock.requests.some(request => request.path === '/api/articles/search')).toBe(false)
  })

  it('lists the blog posts whose body matches, with the snippet', async () => {
    const response = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', search: 'ssh', content: '1' } })
    expect(response.data.map(post => post.documentId)).toEqual(['doc-linux'])
    expect(response.data[0]?.snippet).toBe('Start with SSH key authentication.')
    const articles = mock.requests.find(request => request.path === '/api/articles')
    expect(articles?.query.filters).toEqual({ slug: { $notNull: 'true' }, documentId: { $in: ['doc-linux'] } })

    const titlesOnly = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', search: 'ssh' } })
    expect(titlesOnly.data).toEqual([])
  })

  it('keeps the category filter and the sort with content search', async () => {
    const recent = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', search: 'with', content: '1' } })
    expect(recent.data.map(post => post.documentId)).toEqual(['doc-vue', 'doc-linux'])

    const oldest = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', search: 'with', content: '1', sort: 'oldest' } })
    expect(oldest.data.map(post => post.documentId)).toEqual(['doc-linux', 'doc-vue'])

    const fediverse = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', search: 'with', content: '1', sort: 'fediverse', pageSize: 1, page: 2 } })
    expect(fediverse.data.map(post => post.documentId)).toEqual(['doc-vue'])
    expect(fediverse.meta.pagination.total).toBe(2)

    const linux = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', search: 'with', content: '1', category: 'linux' } })
    expect(linux.data.map(post => post.documentId)).toEqual(['doc-linux'])
  })

  it('returns an empty page when nothing matches', async () => {
    const response = await $fetch<PostsPage>('/api/posts', { query: { locale: 'en', search: 'kubernetes', content: '1' } })
    expect(response.data).toEqual([])
    expect(response.meta.pagination.total).toBe(0)
    expect(mock.requests.some(request => request.path === '/api/articles')).toBe(false)
  })
})

describe('/api/posts search', () => {
  it('filters titles from three letters on and combines with the category', async () => {
    const result = await $fetch<{ data: Array<{ slug: string }> }>('/api/posts', { query: { locale: 'en', search: 'vue', category: 'software' } })
    expect(result.data.map(post => post.slug)).toEqual(['understanding-vue-composables'])
    const strapiRequests = mock.requests.filter(request => request.method === 'GET' && request.path === '/api/articles')
    expect(getNestedValue(strapiRequests.at(-1)!.query, ['filters', 'title', '$containsi'])).toBe('vue')
  })

  it('ignores searches shorter than three letters', async () => {
    await $fetch('/api/posts', { query: { locale: 'en', search: 'vu' } })
    const strapiRequests = mock.requests.filter(request => request.method === 'GET' && request.path === '/api/articles')
    expect(getNestedValue(strapiRequests.at(-1)!.query, ['filters', 'title', '$containsi'])).toBeUndefined()
  })
})

describe('/api/reading-path', () => {
  it('follows the editorial pathOrder of the category', async () => {
    const path = await $fetch('/api/reading-path', { query: { category: 'linux', locale: 'en' } })
    expect(path).toEqual({
      category: 'linux',
      editorial: true,
      steps: [{ documentId: 'doc-linux', slug: 'linux-server-hardening-guide', title: 'Linux Server Hardening Guide' }],
    })
    const request = mock.requests.find(item => item.path === '/api/articles')
    expect(request?.query).toMatchObject({
      filters: { category: { slug: { $eq: 'linux' } }, pathOrder: { $notNull: 'true' } },
      sort: ['pathOrder:asc', 'publishedAt:asc'],
      locale: 'en',
    })
  })

  it('falls back to publication date when no article of the category has a pathOrder', async () => {
    const path = await $fetch<{ editorial: boolean, steps: Array<{ documentId: string }> }>('/api/reading-path', { query: { category: 'software', locale: 'es' } })
    expect(path.editorial).toBe(false)
    expect(path.steps.map(step => step.documentId)).toEqual(['doc-vue-es'])
    expect(mock.requests.filter(item => item.path === '/api/articles').at(-1)?.query.sort).toBe('publishedAt:asc')
  })

  it('falls back to publication date when Strapi does not know pathOrder yet', async () => {
    mock.failures.pathOrder = true
    const path = await $fetch<{ editorial: boolean }>('/api/reading-path', { query: { category: 'linux', locale: 'en' } })
    expect(path.editorial).toBe(false)
  })

  it('rejects an unknown locale without calling Strapi', async () => {
    await expect($fetch('/api/reading-path', { query: { category: 'linux', locale: 'legacy' } })).rejects.toMatchObject({ response: { status: 400 } })
    expect(mock.requests).toEqual([])
  })

  it('serves a category the CMS has even when no site constant knows it', async () => {
    const path = await $fetch<{ category: string, editorial: boolean, steps: unknown[] }>('/api/reading-path', { query: { category: 'garden', locale: 'en' } })
    expect(path).toMatchObject({ category: 'garden', editorial: false, steps: [] })
  })

  it('rejects a category the CMS does not have, or a malformed one, without reading articles', async () => {
    await expect($fetch('/api/reading-path', { query: { category: 'cooking' } })).rejects.toMatchObject({ response: { status: 400 } })
    await expect($fetch('/api/reading-path', { query: { category: 'not a slug' } })).rejects.toMatchObject({ response: { status: 400 } })
    await expect($fetch('/api/reading-path')).rejects.toMatchObject({ response: { status: 400 } })
    expect(mock.requests.some(item => item.path === '/api/articles')).toBe(false)
  })
})

describe('articles without a slug', () => {
  const slugless = { ...mock.articles[0], id: 9001, documentId: 'doc-slugless', title: 'Draft without a slug', slug: '' } as RawStrapiArticle

  beforeEach(() => {
    mock.articles.push(slugless)
    return () => {
      mock.articles.splice(mock.articles.indexOf(slugless), 1)
    }
  })

  it('leaves them out of the list and asks Strapi for slugs only', async () => {
    const list = await $fetch<{ data: Array<{ documentId: string, slug: string }> }>('/api/posts', { query: { locale: 'en' } })
    expect(list.data.length).toBeGreaterThan(0)
    expect(list.data.map(post => post.documentId)).not.toContain('doc-slugless')
    expect(list.data.every(post => post.slug)).toBe(true)
    const request = mock.requests.filter(item => item.path === '/api/articles').at(-1)
    expect(getNestedValue(request?.query ?? {}, ['filters', 'slug', '$notNull'])).toBe('true')
  })

  it('leaves them out of the sitemap', async () => {
    const xml = await (await fetch('/sitemap.xml')).text()
    expect(xml).not.toMatch(/\/blog\/<\/loc>/)
    for (const request of mock.requests.filter(item => item.path === '/api/articles').slice(-2)) {
      expect(getNestedValue(request.query, ['filters', 'slug', '$notNull'])).toBe('true')
    }
  })
})

describe('XML output of CMS values', () => {
  // An ampersand that does not start an entity, outside CDATA, makes the document invalid
  const rawAmpersand = /&(?!(?:amp|lt|gt|quot|apos|#\d+);)/

  it('escapes the slug and the cover URL in the feed and the slug in the sitemap', async () => {
    const article = mock.articles[0]!
    const original = { slug: article.slug, cover: article.cover }
    article.slug = 'a&b"c<d'
    article.cover = { ...article.cover!, url: 'https://cdn.example.com/x.png?a=1&b="2"' }
    try {
      const feed = await (await fetch('/feed.xml')).text()
      const sitemap = await (await fetch('/sitemap.xml')).text()
      for (const body of [feed, sitemap]) {
        const markup = body.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
        expect(markup).not.toMatch(rawAmpersand)
        expect(markup).not.toContain('a&b"c<d')
        expect(markup).toContain('a&amp;b&quot;c&lt;d')
      }
      expect(feed).toContain('<enclosure url="https://cdn.example.com/x.png?a=1&amp;b=&quot;2&quot;"')
    } finally {
      article.slug = original.slug
      Object.assign(article, { cover: original.cover })
    }
  })
})

describe('RSS feeds', () => {
  async function feed(path: string): Promise<{ status: number, type: string | null, cache: string | null, body: string }> {
    const response = await fetch(path)
    return {
      status: response.status,
      type: response.headers.get('content-type'),
      cache: response.headers.get('cache-control'),
      body: await response.text(),
    }
  }

  function items(body: string): string[] {
    return [...body.matchAll(/<item>[\s\S]*?<title><!\[CDATA\[(.*?)\]\]><\/title>/g)].map(match => match[1]!)
  }

  it('keeps the full feed in English and Spanish, now also at /es/feed.xml', async () => {
    const english = await feed('/feed.xml')
    expect(english.status).toBe(200)
    expect(english.type).toBe('application/rss+xml; charset=utf-8')
    expect(english.cache).toBe('public, s-maxage=1800, stale-while-revalidate=3600')
    expect(english.body).toContain('<title>Micelio</title>')
    expect(english.body).toContain('<generator>Micelio</generator>')
    // The mock's English description is empty: the neutral fallback
    expect(english.body).toContain('<description>Latest articles from Micelio.</description>')
    expect(english.body).toContain(`<atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml"/>`)
    expect(items(english.body)).toEqual(['Understanding Vue Composables', 'Linux Server Hardening Guide'])

    const spanish = await feed('/es/feed.xml')
    const legacy = await feed('/feed.xml?lang=es')
    expect(spanish.status).toBe(200)
    expect(spanish.body.replace(/<lastBuildDate>.*<\/lastBuildDate>/, '')).toBe(legacy.body.replace(/<lastBuildDate>.*<\/lastBuildDate>/, ''))
    expect(spanish.body).toContain('<title>Micelio (Español)</title>')
    expect(spanish.body).toContain('<description>Un motor de blogs</description>')
    expect(items(spanish.body)).toEqual(['Guía de Vue Composables'])
  })

  it('serves one feed per category with only its articles, in each language', async () => {
    const linux = await feed('/feed/linux.xml')
    expect(linux.status).toBe(200)
    expect(linux.type).toBe('application/rss+xml; charset=utf-8')
    expect(linux.cache).toBe('public, s-maxage=1800, stale-while-revalidate=3600')
    expect(linux.body).toContain('<title>Micelio - Linux and open source</title>')
    expect(linux.body).toContain('<description>Micelio articles about Linux and open source.</description>')
    expect(linux.body).toContain(`<link>${SITE_URL}/blog/category/linux</link>`)
    expect(linux.body).toContain(`<atom:link href="${SITE_URL}/feed/linux.xml" rel="self" type="application/rss+xml"/>`)
    expect(linux.body).toContain(`<atom:link href="${SITE_URL}/es/feed/linux.xml" rel="alternate" type="application/rss+xml" hreflang="es"/>`)
    expect(items(linux.body)).toEqual(['Linux Server Hardening Guide'])

    const software = await feed('/es/feed/software.xml')
    expect(software.status).toBe(200)
    expect(software.body).toContain('<title>Micelio - Desarrollo de software</title>')
    expect(software.body).toContain('<language>es-co</language>')
    expect(software.body).toContain(`<atom:link href="${SITE_URL}/es/feed/software.xml" rel="self" type="application/rss+xml"/>`)
    expect(items(software.body)).toEqual(['Guía de Vue Composables'])

    const request = mock.requests.filter(item => item.path === '/api/articles').at(-1)
    expect(request?.query).toMatchObject({ locale: 'es', filters: { category: { slug: { $eq: 'software' } } } })
  })

  it('returns a valid empty feed for a category without articles', async () => {
    const privacy = await feed('/feed/privacidad.xml')
    expect(privacy.status).toBe(200)
    expect(privacy.body).toContain('<title>Micelio - Privacy</title>')
    expect(privacy.body).not.toContain('<item>')
    expect(privacy.body.trim().endsWith('</channel>\n</rss>')).toBe(true)
  })

  it('serves the feed of a category the CMS has even when no site constant knows it', async () => {
    const garden = await feed('/feed/garden.xml')
    expect(garden.status).toBe(200)
    expect(garden.body).toContain('<title>Micelio - Garden</title>')
    expect(garden.body).toContain(`<link>${SITE_URL}/blog/category/garden</link>`)
    expect(garden.body).not.toContain('<item>')
  })

  it('names the Spanish feed of an untranslated category after its slug', async () => {
    const kitchen = await feed('/es/feed/kitchen.xml')
    expect(kitchen.status).toBe(200)
    expect(kitchen.body).toContain('<title>Micelio - kitchen</title>')
  })

  it('answers 404 for the feed of an unknown category', async () => {
    expect((await feed('/feed/cooking.xml')).status).toBe(404)
    expect((await feed('/es/feed/cooking.xml')).status).toBe(404)
  })

  it('names the feed from app.config.ts (the neutral name) when Strapi has no site-setting', async () => {
    mock.failures.site = true
    const english = await feed('/feed.xml')
    expect(english.status).toBe(200)
    expect(english.body).toContain('<title>Micelio</title>')
    expect(english.body).toContain('<generator>Micelio</generator>')
    expect(english.body).toContain('<description>Latest articles from Micelio.</description>')
  })

  it('answers 404 for unknown categories or files without calling Strapi', async () => {
    expect((await feed('/feed/cooking.xml')).status).toBe(404)
    expect((await feed('/es/feed/cooking.xml')).status).toBe(404)
    expect((await feed('/feed/linux.json')).status).toBe(404)
    expect(mock.requests.some(item => item.path === '/api/articles')).toBe(false)
  })
})

describe('/api/search', () => {
  it('returns an empty array when q is missing', async () => {
    const result = await $fetch('/api/search')
    expect(result).toEqual([])
  })

  it('returns an empty array when q is shorter than 3 characters', async () => {
    const result = await $fetch('/api/search', { query: { q: 'vu' } })
    expect(result).toEqual([])
  })

  it('returns projected results for a matching query, newest first', async () => {
    const result = await $fetch('/api/search', { query: { q: 'composables' } })
    expect(result).toEqual([
      {
        documentId: 'doc-vue-es',
        title: 'Guía de Vue Composables',
        slug: 'guia-vue-composables',
        description: 'Una guía profunda sobre composables de Vue.',
        publishedAt: '2026-02-02T10:00:00.000Z',
        category: { name: 'Desarrollo de software', slug: 'software' },
        matchedIn: 'title',
        snippet: 'Guía de Vue Composables',
      },
      {
        documentId: 'doc-vue',
        title: 'Understanding Vue Composables',
        slug: 'understanding-vue-composables',
        description: 'A deep dive into writing reusable Vue composables.',
        publishedAt: '2026-02-01T10:00:00.000Z',
        category: { name: 'Desarrollo de software', slug: 'software' },
        matchedIn: 'title',
        snippet: 'Understanding Vue Composables',
      },
    ])
  })

  it('searches only the requested locale', async () => {
    const result = await $fetch<Array<{ slug: string }>>('/api/search', { query: { q: 'composables', locale: 'es' } })
    expect(result.map(post => post.slug)).toEqual(['guia-vue-composables'])
    const upstream = mock.requests.filter(request => request.path === '/api/articles/search')
    expect(upstream.at(-1)?.query.locale).toBe('es')
  })

  it('returns an empty array when the backend search fails', async () => {
    expect(await $fetch('/api/search', { query: { q: 'fail-search' } })).toEqual([])
  })
})

describe('/api/posts/[slug]', () => {
  it('returns the full article for a known slug', async () => {
    const result = await $fetch<RawStrapiArticle>('/api/posts/understanding-vue-composables', { query: { locale: 'en' } })
    expect(result.title).toBe('Understanding Vue Composables')
    expect(result.slug).toBe('understanding-vue-composables')
    expect(result.blocks).toHaveLength(1)
    expect(result.category?.slug).toBe('software')
    expect(result.tags?.map(tag => tag.name)).toEqual(['Vue', 'TypeScript', 'DevOps'])
  })

  it('renders the Markdown of each block on the server', async () => {
    const result = await $fetch<RawStrapiArticle>('/api/posts/understanding-vue-composables', { query: { locale: 'en' } })
    const block = result.blocks?.[0] as StrapiRichText
    expect(block.body).toContain('## Getting Started')
    expect(block.html).toBe('<h2 id="getting-started">Getting Started</h2>\n<p>Composables let you share stateful logic across components.</p>\n')
  })

  it('asks Strapi for the article references', async () => {
    await $fetch('/api/posts/understanding-vue-composables', { query: { locale: 'en' } })
    const upstream = mock.requests.filter(request => request.path === '/api/articles')
    expect(getNestedValue(upstream.at(-1)!.query, ['populate', 'references'])).toBe('true')
  })

  it('asks Strapi for the cover credit and the credit of every figure', async () => {
    await $fetch('/api/posts/understanding-vue-composables', { query: { locale: 'en' } })
    const upstream = mock.requests.filter(request => request.path === '/api/articles')
    const query = upstream.at(-1)!.query
    expect(getNestedValue(query, ['populate', 'coverCredit'])).toBe('true')
    expect(getNestedValue(query, ['populate', 'blocks', 'on', 'shared.media', 'populate'])).toMatchObject({ credit: 'true' })
    expect(getNestedValue(query, ['populate', 'blocks', 'on', 'shared.slider', 'populate', 'items', 'populate'])).toMatchObject({ credit: 'true' })
  })

  it('sets revalidation cache headers', async () => {
    let cacheControl = ''
    await $fetch('/api/posts/understanding-vue-composables', {
      query: { locale: 'en' },
      onResponse: (context: { response: { headers: { get: (name: string) => string | null } } }) => {
        cacheControl = context.response.headers.get('cache-control') || ''
      },
    })
    expect(cacheControl).toContain('s-maxage=300')
  })

  it('returns 404 for an unknown slug', async () => {
    await expect($fetch('/api/posts/unknown-slug')).rejects.toMatchObject({ response: { status: 404 } })
  })

  it('refuses a slug that is not a Strapi uid with a 400 before any CMS call', async () => {
    const before = mock.requests.length
    for (const slug of ['a%20b', '%3Cscript%3E', 'a%00b', 'a%2Fb', 'a%2E%2E%2Fb', `a${'b'.repeat(300)}`, '-a', '%E2%82%AC']) {
      await expect($fetch(`/api/posts/${slug}`), slug).rejects.toMatchObject({ response: { status: 400 }, data: { message: 'Invalid slug' } })
    }
    expect(mock.requests.length).toBe(before)
  })

  it('answers 502 when Strapi fails', async () => {
    await expect($fetch('/api/posts/broken-article')).rejects.toMatchObject({ response: { status: 502 } })
  })

  it('returns the slug and language of each translation', async () => {
    const result = await $fetch<RawStrapiArticle>('/api/posts/guia-vue-composables', { query: { locale: 'es' } })
    expect(result.localizations).toEqual([
      { id: 1, documentId: 'doc-vue', slug: 'understanding-vue-composables', locale: 'en', publishedAt: '2026-02-01T10:00:00.000Z' },
    ])
    const upstream = mock.requests.filter(request => request.path === '/api/articles')
    expect(getNestedValue(upstream.at(-1)!.query, ['populate', 'localizations', 'fields'])).toEqual(['slug', 'locale', 'publishedAt'])
  })
})

describe('request bodies', () => {
  const CAP = 64 * 1024

  it('refuses a body over the cap with a 413 before the CMS or any route logic runs', async () => {
    const before = mock.requests.length
    const body = JSON.stringify({ identifier: 'lectora', password: 'x'.repeat(CAP) })
    for (const path of ['/api/auth/login', '/api/auth/register', '/api/auth/forgot-password', '/api/auth/reset-password', '/api/newsletter/subscribe', '/api/comments?relation=api::article.article:doc-vue']) {
      const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'origin': SITE_URL }, body })
      expect(response.status, path).toBe(413)
    }
    expect(mock.requests.length).toBe(before)
  })

  it('refuses it when the length is not declared, by counting what arrives', async () => {
    const { url } = useTestContext()
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(new URL('/api/auth/login', url), { method: 'POST', agent: false, headers: { 'content-type': 'application/json', 'origin': SITE_URL, 'transfer-encoding': 'chunked' } }, (res) => {
        res.resume()
        resolve(res.statusCode ?? 0)
      })
      req.on('error', reject)
      for (let i = 0; i < 40; i++) req.write('x'.repeat(4096))
      req.end()
    })
    expect(status).toBe(413)
  })

  it('still reads a normal body, a form-encoded one included', async () => {
    const response = await fetch('/api/newsletter/unsubscribe', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click&token=unsubscribe-token-unknown-0000001' })
    expect(response.status).toBe(200)
  })
})

describe('HTTP methods', () => {
  // `fetch` refuses to send TRACE, so the request goes through node:http
  function send(method: string, path: string): Promise<{ status: number, allow: string | undefined, body: string }> {
    const { url } = useTestContext()
    return new Promise((resolve, reject) => {
      const req = httpRequest(new URL(path, url), { method, headers: { 'x-probe': 'echo-me' } }, (res) => {
        let body = ''
        res.on('data', (chunk: Buffer) => {
          body += chunk.toString()
        })
        res.on('end', () => resolve({ status: res.statusCode ?? 0, allow: res.headers.allow, body }))
      })
      req.on('error', reject)
      req.end()
    })
  }

  it('answers TRACE and other methods the site does not use with 405 and an Allow list', async () => {
    for (const path of ['/', '/api/posts', '/blog']) {
      const response = await send('TRACE', path)
      expect(response.status, path).toBe(405)
      expect(response.allow, path).toBe('GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS')
      expect(response.body).not.toContain('echo-me')
    }
  })

  it('keeps answering the methods it uses', async () => {
    expect((await send('GET', '/robots.txt')).status).toBe(200)
    expect((await send('HEAD', '/robots.txt')).status).toBe(200)
  })
})

describe('/robots.txt', () => {
  it('allows crawling and lists the sitemap', async () => {
    const response = await fetch('/robots.txt')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    const body = await response.text()
    expect(body).toContain('User-agent: *')
    expect(body).toContain('Allow: /')
    expect(body).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`)
  })
})

describe('/.well-known/security.txt', () => {
  it('answers 404 with an empty body when the site has no security contact', async () => {
    const response = await fetch('/.well-known/security.txt')
    expect(response.status).toBe(404)
    expect(await response.text()).toBe('')
  })

  it('answers 404 for a contact that is not a mailto: or https: URI', async () => {
    mock.securityContact.value = 'http://example.com/security'
    expect((await fetch('/.well-known/security.txt')).status).toBe(404)
  })

  it('serves the contact, the expiry, the languages and the canonical URL', async () => {
    mock.securityContact.value = 'mailto:security@example.com'
    const response = await fetch('/.well-known/security.txt')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    const body = await response.text()
    expect(body).toContain('Contact: mailto:security@example.com\n')
    expect(body).toMatch(/^Expires: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/m)
    expect(body).toContain('Preferred-Languages: en, es\n')
    expect(body).toContain(`Canonical: ${SITE_URL}/.well-known/security.txt\n`)
    const expires = Date.parse(/^Expires: (.+)$/m.exec(body)![1]!)
    expect(Math.round((expires - Date.now()) / 86_400_000)).toBe(180)
  })

  it('answers 404 when the CMS fails, never a default contact', async () => {
    mock.failures.site = true
    expect((await fetch('/.well-known/security.txt')).status).toBe(404)
  })
})

describe('/.well-known/webfinger', () => {
  const HANDLE = 'acct:blog@bogdev.test'

  function webfinger(query: string, init?: RequestInit): Promise<Response> {
    return fetch(`/.well-known/webfinger${query}`, init)
  }

  it('answers the CMS JRD for the handle on the site host, with its status and Content-Type', async () => {
    const response = await webfinger(`?resource=${encodeURIComponent(HANDLE)}`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/jrd+json')
    expect(response.headers.get('cache-control')).toBe('public, max-age=300')
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(await response.json()).toEqual(WEBFINGER_JRD)
  })

  it('answers what the CMS answers for another host and for a missing resource, never a 500', async () => {
    const other = await webfinger(`?resource=${encodeURIComponent('acct:blog@elsewhere.test')}`)
    expect(other.status).toBe(404)
    expect(await other.text()).toBe('Not Found')
    expect(other.headers.get('cache-control')).toBe('no-cache')
    const missing = await webfinger('')
    expect(missing.status).toBe(400)
    expect(await missing.text()).toBe('Missing resource parameter.')
    expect(mock.requests.filter(request => request.path === '/.well-known/webfinger').map(request => request.query)).toEqual([{ resource: 'acct:blog@elsewhere.test' }, {}])
  })

  it('sends only the first resource on, with no visitor header, cookie or credential', async () => {
    const response = await webfinger(`?resource=${encodeURIComponent(HANDLE)}&resource=acct:other@bogdev.test&rel=self&url=https://elsewhere.test`, {
      headers: { 'Cookie': 'micelio_session=secret', 'Authorization': 'Bearer visitor', 'X-Forwarded-For': '203.0.113.7', 'User-Agent': 'probe/1.0' },
    })
    expect(response.status).toBe(200)
    const [request] = mock.requests.filter(recorded => recorded.path === '/.well-known/webfinger')
    expect(request?.query).toEqual({ resource: HANDLE })
    expect(request?.authorization).toBeUndefined()
    expect(request?.forwarder).toBeUndefined()
    const headers = mock.webfingerHeaders.value ?? {}
    expect(headers.cookie).toBeUndefined()
    expect(headers['x-forwarded-for']).toBeUndefined()
    expect(headers['user-agent']).not.toBe('probe/1.0')
  })

  it('answers 404 without calling the CMS when the fediverse module is off', async () => {
    mock.modules.fediverse = false
    const response = await webfinger(`?resource=${encodeURIComponent(HANDLE)}`)
    expect(response.status).toBe(404)
    expect(await response.text()).toBe('')
    expect(mock.requests).toEqual([])
  })

  it('refuses an overlong resource without calling the CMS', async () => {
    expect((await webfinger(`?resource=acct:${'a'.repeat(1100)}@bogdev.test`)).status).toBe(400)
    expect(mock.requests).toEqual([])
  })

  it('passes a CMS error on as it is, and stores none of it', async () => {
    mock.failures.webfinger = 'error'
    const response = await webfinger(`?resource=${encodeURIComponent(HANDLE)}`)
    expect(response.status).toBe(500)
    expect(await response.text()).toBe('Internal Server Error')
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('answers 502 with an empty body when the CMS redirects or sends more than the cap', async () => {
    for (const failure of ['redirect', 'huge'] as const) {
      mock.failures.webfinger = failure
      const response = await webfinger(`?resource=${encodeURIComponent(HANDLE)}`, { redirect: 'manual' })
      expect(response.status).toBe(502)
      expect(response.headers.get('location')).toBeNull()
      expect(await response.text()).toBe('')
    }
  })

  it('sends a body of another type as opaque bytes, sandboxed', async () => {
    mock.failures.webfinger = 'html'
    const response = await webfinger(`?resource=${encodeURIComponent(HANDLE)}`)
    expect(response.headers.get('content-type')).toBe('application/octet-stream')
    expect(response.headers.get('content-security-policy')).toContain('sandbox')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('passes a CMS 429 on with its Retry-After', async () => {
    mock.failures.webfinger = 'limited'
    const response = await webfinger(`?resource=${encodeURIComponent(HANDLE)}`)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('17')
  })

  // Last of the block: the visitor's bucket stays full for a minute
  it('answers 429 with Retry-After once a visitor passes its own limit, without calling the CMS', async () => {
    const statuses: number[] = []
    for (let index = 0; index < 31; index++) statuses.push((await webfinger(`?resource=${encodeURIComponent(HANDLE)}`)).status)
    expect(statuses.filter(status => status === 429).length).toBeGreaterThan(0)
    mock.requests.length = 0
    const limited = await webfinger(`?resource=${encodeURIComponent(HANDLE)}`)
    expect(limited.status).toBe(429)
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(await limited.text()).toBe('')
    expect(mock.requests).toEqual([])
  })
})

describe('fediverse:creator on an article', () => {
  async function creator(): Promise<string | null> {
    const response = await fetch('/blog/understanding-vue-composables', { headers: { accept: 'text/html' } })
    expect(response.status).toBe(200)
    const html = await response.text()
    return /<meta name="fediverse:creator" content="([^"]*)">/.exec(html)?.[1] ?? null
  }

  it('renders the configured handle on the server', async () => {
    expect(await creator()).toBe('@bogdev@api.bogdev.com.co')
  })

  it('takes the @user from the site settings and keeps the configured host', async () => {
    mock.fediverseUsername.value = 'notes'
    expect(await creator()).toBe('@notes@api.bogdev.com.co')
  })

  it('is absent when federation is off', async () => {
    mock.modules.fediverse = false
    expect(await creator()).toBeNull()
  })

  it('is absent when the CMS fails', async () => {
    mock.failures.site = true
    expect(await creator()).toBeNull()
  })
})

describe('/sitemap.xml', () => {
  async function sitemap(): Promise<string> {
    const response = await fetch('/sitemap.xml')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    return response.text()
  }

  function entry(xml: string, loc: string): string {
    const match = xml.match(new RegExp(`<url>\\s*<loc>${SITE_URL}${loc}</loc>[\\s\\S]*?</url>`))
    expect(match, `missing <url> for ${loc}`).not.toBeNull()
    return match![0]
  }

  it('asks Strapi for the articles of each language with their translations', async () => {
    await sitemap()
    const upstream = mock.requests.filter(request => request.path === '/api/articles')
    expect(upstream.map(request => request.query.locale).sort()).toEqual(['en', 'es'])
    for (const request of upstream) {
      expect(getNestedValue(request.query, ['populate', 'localizations', 'fields'])).toEqual(['slug', 'locale', 'publishedAt'])
    }
  })

  it('lists each version of a translated article with the real slug of the other one', async () => {
    const xml = await sitemap()
    const links = [
      `<xhtml:link rel="alternate" hreflang="en" href="${SITE_URL}/blog/understanding-vue-composables"/>`,
      `<xhtml:link rel="alternate" hreflang="es" href="${SITE_URL}/es/blog/guia-vue-composables"/>`,
      `<xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}/blog/understanding-vue-composables"/>`,
    ]
    for (const loc of ['/blog/understanding-vue-composables', '/es/blog/guia-vue-composables']) {
      const url = entry(xml, loc)
      for (const link of links) expect(url).toContain(link)
    }
    expect(xml).not.toContain(`${SITE_URL}/es/blog/understanding-vue-composables`)
    expect(xml).not.toContain(`${SITE_URL}/blog/guia-vue-composables`)
  })

  it('leaves out the language of an article without a published translation', async () => {
    const xml = await sitemap()
    const url = entry(xml, '/blog/linux-server-hardening-guide')
    expect(url).toContain(`hreflang="en" href="${SITE_URL}/blog/linux-server-hardening-guide"`)
    expect(url).toContain(`hreflang="x-default" href="${SITE_URL}/blog/linux-server-hardening-guide"`)
    expect(url).not.toContain('hreflang="es"')
    expect(xml).not.toContain('guia-endurecer-servidor-linux')
  })

  it('lists every static page in both languages', async () => {
    const xml = await sitemap()
    for (const loc of ['/', '/es', '/blog', '/es/blog', '/about', '/es/about', '/privacy', '/es/privacy']) {
      const url = entry(xml, loc)
      expect(url).toContain(`hreflang="es" href="${SITE_URL}${loc.startsWith('/es') ? loc : loc === '/' ? '/es' : `/es${loc}`}"`)
    }
  })

  it('lists the category pages that have an article, in both languages, and no tag or page paths', async () => {
    const xml = await sitemap()
    for (const empty of ['privacidad', 'diy', 'ia', 'garden', 'kitchen']) expect(xml).not.toContain(`/blog/category/${empty}`)
    for (const category of ['software', 'linux']) {
      expect(entry(xml, `/blog/category/${category}`)).toContain(`hreflang="es" href="${SITE_URL}/es/blog/category/${category}"`)
      expect(entry(xml, `/es/blog/category/${category}`)).toContain(`hreflang="en" href="${SITE_URL}/blog/category/${category}"`)
    }
    expect(xml).not.toContain('/blog/tag/')
    expect(xml).not.toContain('/blog/page/')
  })
})

describe('legacy blog URLs', () => {
  it('moves a query-string filter of a category the CMS has to its path, not to a tag', async () => {
    const response = await fetch('/blog?category=garden', { redirect: 'manual' })
    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('/blog/category/garden')
  })
})

describe('cookies without a session', () => {
  it('redirects to the browser language without a language cookie', async () => {
    const response = await fetch('/', { headers: { 'accept-language': 'es-CO,es;q=0.9' }, redirect: 'manual' })
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toMatch(/\/es$/)
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('serves the privacy page without setting cookies', async () => {
    for (const path of ['/privacy', '/es/privacy']) {
      const response = await fetch(path)
      expect(response.status).toBe(200)
      expect(response.headers.get('set-cookie')).toBeNull()
    }
  })
})

describe('errors from the CMS', () => {
  const relation = 'api::article.article:doc-vue'
  const routes: Array<[string, string, RequestInit?]> = [
    ['GET about', '/api/about?locale=en'],
    ['GET comments', `/api/comments?relation=${relation}`],
    ['GET flat comments', `/api/comments/flat?relation=${relation}`],
    ['POST comment', `/api/comments?relation=${relation}`, { method: 'POST', headers: { 'origin': SITE_URL, 'content-type': 'application/json' }, body: JSON.stringify({ author: { name: 'Dani', email: 'dani@example.com' }, content: 'Hello.' }) }],
    ['GET post', '/api/posts/understanding-vue-composables'],
    ['GET reading path', '/api/reading-path?category=linux&locale=en'],
    ['GET page', '/api/pages/privacy'],
    ['GET fediverse stats', '/api/fediverse/stats/doc-vue'],
    ['GET fediverse stats batch', '/api/fediverse/stats?documentIds=doc-vue'],
  ]

  for (const mode of ['json', 'plain'] as const) {
    it(`never put the CMS text, URL or query in a response body (${mode} failure)`, async () => {
      mock.failures.broken = mode
      for (const [name, path, init] of routes) {
        const response = await fetch(path, init)
        // Nitro's error body names the URL the visitor asked for, which is theirs; what must not appear is the CMS's
        const { url: _asked, ...body } = JSON.parse(await response.text()) as Record<string, unknown>
        const text = JSON.stringify(body)
        expect(response.status, name).toBeGreaterThanOrEqual(400)
        expect(text, `${name}: ${text}`).not.toMatch(/PROBE-CMS|select \* from|127\.0\.0\.1|localhost|populate|filters\[|\/api\/(articles|comments|about|pages|fediverse)/i)
      }
    })
  }

  it('does not tell a visitor how the API token is set: a CMS 401 or 403 is not copied', async () => {
    mock.failures.broken = 'json'
    for (const [name, path, init] of routes) {
      const response = await fetch(path, init)
      // A read answers 502 for a CMS 400; only posting a comment passes a 400 on
      expect(response.status, name).toBe(name === 'POST comment' ? 400 : 502)
    }
  })
})

describe('the flat comments list and the draft list rebuild their answer', () => {
  const relation = 'api::article.article:doc-vue'
  const leak = { token: 'cms-internal-token', debug: { sql: 'select 1' } }

  it('drops a top-level key the CMS adds to the flat comments list', async () => {
    mock.leaks.commentsEnvelope = { internalNote: leak, meta: leak }
    try {
      const body = await $fetch<Record<string, unknown>>('/api/comments/flat', { query: { relation, locale: 'en' } })
      expect(Object.keys(body).sort()).toEqual(['data', 'pagination'])
      expect(JSON.stringify(body)).not.toContain(leak.token)
    } finally {
      mock.leaks.commentsEnvelope = {}
    }
  })

  it('drops a key the CMS adds to a draft row', async () => {
    const login = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': SITE_URL },
      body: JSON.stringify({ identifier: testUsers.editor.username, password: testUsers.editor.password }),
    })
    const cookie = login.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_session='))!.split(';')[0]!
    mock.leaks.draftRow = { createdBy: leak, internalNote: leak.token }
    try {
      const body = await (await fetch('/api/drafts', { headers: { cookie } })).json() as { data: Array<Record<string, unknown>> }
      expect(body.data.length).toBeGreaterThan(0)
      for (const row of body.data) expect(Object.keys(row).sort()).toEqual(['author', 'category', 'documentId', 'locale', 'publishedAt', 'slug', 'state', 'title', 'updatedAt'])
      expect(JSON.stringify(body)).not.toContain(leak.token)
    } finally {
      mock.leaks.draftRow = {}
    }
  })
})

describe('fields of an article that leave the server', () => {
  // What the CMS stores about a file, an author or a share override is not for the browser, whatever populate asked for
  const extras = { provider: 'storage-provider-x', hash: 'secret-hash', folderPath: '/1', email: 'author@example.com', internalNote: 'draft idea' }

  it('returns only the fields of the page for an article and for a list card', async () => {
    const article = mock.articles[0]!
    const original = { cover: article.cover, author: article.author, seo: article.seo, blocks: article.blocks, content: article.content }
    Object.assign(article, { internalNote: extras.internalNote, content: 'legacy body' })
    article.cover = { ...article.cover!, ...extras }
    article.author = { ...article.author!, ...extras }
    article.seo = { ...(article.seo ?? { id: 1, metaTitle: 't', metaDescription: 'd' }), metaSocial: [{ id: 1, socialNetwork: 'Twitter', title: 'x', description: 'y' }], ...extras }
    article.blocks = [...(article.blocks ?? []), { id: 99, __component: 'shared.unknown', secret: 'x' } as never]
    try {
      const post = await $fetch<Record<string, unknown>>(`/api/posts/${article.slug}`, { query: { locale: 'en' } })
      const list = await $fetch<{ data: Array<Record<string, unknown>> }>('/api/posts', { query: { locale: 'en' } })
      const card = list.data.find(entry => entry.slug === article.slug)!
      for (const body of [post, card]) {
        const text = JSON.stringify(body)
        for (const value of Object.values(extras)) expect(text).not.toContain(value)
        expect(text).not.toContain('metaSocial')
        expect(text).not.toContain('shared.unknown')
        expect(text).not.toContain('legacy body')
      }
      expect(post).not.toHaveProperty('content')
      expect(post).toMatchObject({ slug: article.slug, title: article.title, cover: { url: article.cover.url }, author: { name: article.author.name } })
      expect(card).toMatchObject({ slug: article.slug, title: article.title, cover: { url: article.cover.url } })
    } finally {
      Object.assign(article, original)
      delete (article as unknown as Record<string, unknown>).internalNote
      Object.assign(article, { content: original.content })
    }
  })

  it('returns only the fields of a card in the post lists of a page', async () => {
    const originals = mock.articles.map(article => ({ article, cover: article.cover, author: article.author, content: article.content }))
    for (const { article } of originals) {
      Object.assign(article, { internalNote: extras.internalNote, content: 'legacy body' })
      article.cover = { ...article.cover!, ...extras }
      article.author = { ...article.author!, ...extras }
    }
    // No locale: its own cache key, so the answer of the page tests below is not served from memory
    try {
      const page = await $fetch<{ sections: Array<{ __component: string, posts?: Array<Record<string, unknown>> }> }>('/api/pages/showcase')
      const posts = page.sections.find(item => item.__component === 'section.post-list')!.posts!
      expect(posts.length).toBeGreaterThan(0)
      const text = JSON.stringify(posts)
      for (const value of [...Object.values(extras), 'legacy body']) expect(text).not.toContain(value)
      expect(posts[0]).toMatchObject({ slug: expect.any(String) as string, title: expect.any(String) as string })
      expect(posts[0]).not.toHaveProperty('content')
    } finally {
      for (const { article, cover, author, content } of originals) {
        Object.assign(article, { cover, author, content })
        delete (article as unknown as Record<string, unknown>).internalNote
      }
    }
  })
})

describe('response schemas of the content routes', () => {
  it('describe what the real routes answer', async () => {
    const page = articlePageSchema.parse(await $fetch('/api/posts', { query: { locale: 'en' } }))
    expect(page.data.length).toBeGreaterThan(0)
    const post = articleSchema.parse(await $fetch(`/api/posts/${page.data[0]!.slug}`, { query: { locale: 'en' } }))
    expect(post.blocks?.length).toBeGreaterThan(0)
    const hits = z.array(searchResultSchema).parse(await $fetch('/api/search', { query: { q: 'ssh', locale: 'en', content: '1' } }))
    expect(hits.length).toBeGreaterThan(0)
    expect(readingPathSchema.parse(await $fetch('/api/reading-path', { query: { category: 'linux', locale: 'en' } })).steps.length).toBeGreaterThan(0)
    expect(aboutSchema.parse(await $fetch('/api/about', { query: { locale: 'en' } })).blocks.length).toBeGreaterThan(0)
    expect(siteSchema.parse(await $fetch('/api/site', { query: { locale: 'en' } })).name.length).toBeGreaterThan(0)
  })
})

describe('/api/about', () => {
  it('answers 502 with a fixed message when Strapi rejects the query, not with Strapi\'s text', async () => {
    mock.failures.about = true
    await expect($fetch('/api/about', { query: { locale: 'es' } })).rejects.toMatchObject({
      response: { status: 502 },
      data: { message: 'Failed to fetch about page' },
    })
  })

  it('rejects an unknown locale without calling Strapi', async () => {
    await expect($fetch('/api/about', { query: { locale: 'invalid' } })).rejects.toMatchObject({ response: { status: 400 } })
    expect(mock.requests).toEqual([])
  })
})

describe('/api/pages/[slug]', () => {
  type PageBody = Page
  function section<K extends PageSection['__component']>(page: PageBody, name: K): Extract<PageSection, { __component: K }> {
    return page.sections.find(item => item.__component === name) as Extract<PageSection, { __component: K }>
  }
  function pageRequests(): number {
    return mock.requests.filter(request => request.path === '/api/pages').length
  }

  const COMPONENTS = [
    'hero', 'feature-grid', 'media-showcase', 'stats', 'logo-cloud', 'testimonials', 'pricing',
    'faq', 'cta', 'post-list', 'newsletter', 'rich-text', 'gallery', 'scene',
  ].map(name => `section.${name}`)

  // Pages are cached by locale and slug for the life of the server, so the first read of each
  // one is the only one that reaches Strapi: the tests that inspect the requests come first.
  it('asks Strapi for one page, populating every nested relation, with the API token', async () => {
    await $fetch('/api/pages/muestra', { query: { locale: 'es' } })
    const request = mock.requests.find(item => item.path === '/api/pages')!
    expect(request.authorization).toBe('Bearer test-api-token')
    expect(request.query).toMatchObject({
      filters: { slug: { $eq: 'muestra' } },
      locale: 'es',
      pagination: { limit: '1' },
      populate: {
        seo: { populate: { metaImage: { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] } } },
        localizations: { fields: ['slug', 'locale'] },
        sections: {
          on: {
            'section.hero': { populate: { primaryLink: 'true', secondaryLink: 'true', media: { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] } } },
            'section.feature-grid': { populate: { items: { populate: { link: 'true', badges: { populate: { customIcon: { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] } } } } } } },
            'section.media-showcase': { populate: { bullets: 'true', media: { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] }, link: 'true' } },
            'section.logo-cloud': { populate: { logos: { populate: { image: { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] } } } } },
            'section.testimonials': { populate: { items: { populate: { avatar: { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] } } } } },
            'section.pricing': { populate: { plans: { populate: { link: 'true', featureItems: 'true', prices: 'true' } } } },
            'section.cta': { populate: { primaryLink: 'true', secondaryLink: 'true', media: { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] } } },
            'section.post-list': { populate: { category: { fields: ['slug'] }, tag: { fields: ['slug'] } } },
            'section.gallery': { populate: { images: { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] } } },
            'section.scene': { populate: { model: { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] }, poster: { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] } } },
          },
        },
      },
    })
    const populate = request.query.populate as { sections: { on: Record<string, unknown> } }
    // The upload a feature's icon was is not asked for (bogd3v/micelio-cms#461)
    expect(populate.sections.on['section.feature-grid']).not.toHaveProperty('populate.items.populate.icon')
    // The page asks for the prose block (`shared.rich-text`) right after `section.rich-text`, where `PAGE_POPULATE` lists it, and last for the reference (`section.reusable`), reduced to its target's document id
    const afterRichText = COMPONENTS.indexOf('section.rich-text') + 1
    expect(Object.keys(populate.sections.on)).toEqual([...COMPONENTS.slice(0, afterRichText), 'shared.rich-text', 'shared.code', 'shared.table', 'shared.tabs', 'shared.callout', ...COMPONENTS.slice(afterRichText), 'section.reusable'])
    expect(populate.sections.on['section.reusable']).toEqual({ populate: { group: 'true', reusableBlock: { fields: ['documentId'] } } })
  })

  it('resolves the post list on the server', async () => {
    const page = await $fetch<PageBody>('/api/pages/showcase', { query: { locale: 'en' } })
    // Pages are cached per locale and slug and the tests above inspect the first read of some of them, so the response schema is checked here, on a page whose post list is resolved
    expect(pageResponseSchema.parse(page).sections.map(item => item.__component)).toEqual(page.sections.map(item => item.__component))
    const list = section(page, 'section.post-list')
    expect(list.category).toBe('software')
    expect(list.posts!.length).toBeGreaterThan(0)
    expect(list.posts!.length).toBeLessThanOrEqual(3)
    expect(list.posts!.every(post => post.category?.slug === 'software')).toBe(true)
    const articles = mock.requests.find(request => request.path === '/api/articles')!
    expect(articles.query).toMatchObject({
      locale: 'en',
      sort: 'publishedAt:desc',
      filters: { category: { slug: { $eq: 'software' } } },
      pagination: { page: '1', pageSize: '3' },
    })
  })

  it('resolves at most four post lists per page', async () => {
    const page = await $fetch<PageBody>('/api/pages/many-lists', { query: { locale: 'en' } })
    const lists = page.sections.filter(item => item.__component === 'section.post-list')
    expect(lists).toHaveLength(6)
    expect(mock.requests.filter(request => request.path === '/api/articles')).toHaveLength(4)
    expect(lists.map(list => (list.posts?.length ?? 0) > 0)).toEqual([true, true, true, true, false, false])
  })

  it.each([['en', 'showcase', 'muestra'], ['es', 'muestra', 'showcase']])('returns the %s showcase with its 17 sections', async (locale, slug, other) => {
    const response = await fetch(`/api/pages/${slug}?locale=${locale}`)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=300, stale-while-revalidate=600')
    const page = await response.json() as PageBody
    expect(page.slug).toBe(slug)
    expect(page.sections.map(item => item.__component)).toEqual([...COMPONENTS.slice(0, 5), 'shared.tabs', 'shared.callout', ...COMPONENTS.slice(5), 'shared.table'])
    expect(page.seo).toMatchObject({ metaImage: { url: '/uploads/page-og.png' } })
    expect(page.translations).toEqual([{ locale: locale === 'en' ? 'es' : 'en', slug: other }])
  })

  it('serves a page already read from the cache, without calling Strapi', async () => {
    const first = await $fetch<PageBody>('/api/pages/showcase', { query: { locale: 'en' } })
    const second = await $fetch<PageBody>('/api/pages/showcase', { query: { locale: 'en' } })
    expect(second).toEqual(first)
    expect(mock.requests).toEqual([])
  })

  it('renders the Markdown of the sections to sanitized HTML and drops the sources', async () => {
    const page = await $fetch<PageBody>('/api/pages/showcase', { query: { locale: 'en' } })
    expect(section(page, 'section.media-showcase').html).toContain('<strong>cherry tomatoes</strong>')
    expect(section(page, 'section.faq').items[1]!.html).toContain('<a href="https://github.com/bogd3v/micelio"')
    expect(section(page, 'section.rich-text').html).toContain('<h2 id="about-this-page">About this page</h2>')
    expect(section(page, 'section.rich-text')).not.toHaveProperty('body')
    expect(section(page, 'section.pricing').plans[0]!.features).toEqual(['3 seed packs', 'A planting guide'])
  })

  it('drops invalid and unknown sections alone and gives an empty list when no post matches', async () => {
    const page = await $fetch<PageBody>('/api/pages/partial', { query: { locale: 'en' } })
    expect(page.sections.map(item => item.__component)).toEqual(['section.hero', 'section.post-list'])
    expect(section(page, 'section.post-list').posts).toEqual([])
    expect(page.translations).toEqual([])
    expect(page.seo).toBeUndefined()
  })

  it('answers 404 for a missing page, and does not store it: the page appears once published', async () => {
    const missing = await fetch('/api/pages/late-page?locale=en')
    expect(missing.status).toBe(404)
    expect(missing.headers.get('cache-control')).not.toContain('public')
    expect((await fetch('/api/pages/showcase?locale=es')).status).toBe(404)

    const late = { id: 99, documentId: 'page-late', title: 'Late', slug: 'late-page', locale: 'en', seo: null, sections: [], localizations: [] }
    pageFixtures.push(late)
    try {
      mock.requests.length = 0
      expect((await fetch('/api/pages/late-page?locale=en')).status).toBe(200)
      expect(pageRequests()).toBe(1)
    } finally {
      pageFixtures.splice(pageFixtures.indexOf(late), 1)
    }
  })

  it('rejects a bad slug or locale without calling Strapi', async () => {
    for (const path of ['/api/pages/Showcase', '/api/pages/a%20b', '/api/pages/-x', `/api/pages/${'x'.repeat(65)}`, '/api/pages/showcase?locale=fr']) {
      const response = await fetch(path)
      expect(response.status, path).toBe(400)
    }
    expect(mock.requests).toEqual([])
  })

  it('answers 502, never cached, when Strapi fails', async () => {
    const attempts: number[] = []
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await fetch('/api/pages/broken-page')
      expect(response.status).toBe(502)
      expect(response.headers.get('cache-control')).not.toContain('public')
      attempts.push(pageRequests())
    }
    // The second failure reached Strapi again (fetch may retry, so compare, not count)
    expect(attempts[1]).toBeGreaterThan(attempts[0]!)
  })
})

describe('/api/theme/status', () => {
  it('answers the state of the theme switch from memory, without calling Strapi, and no method changes it', async () => {
    const response = await fetch('/api/theme/status')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=5, stale-while-revalidate=10')
    const status = themeStatusSchema.parse(await response.json())
    expect(status.error).toBeNull()
    expect(status.available.builtIn.map(theme => theme.id)).toContain(status.active.id)
    expect(status.available.registry.install).toBe(false)
    expect(mock.requests).toEqual([])
    for (const method of ['POST', 'PUT', 'DELETE']) expect((await fetch('/api/theme/status', { method })).status, method).toBeGreaterThanOrEqual(404)
  })

  it('follows the theme the site settings name, and says why when it cannot', async () => {
    const before = mock.theme.value
    mock.theme.value = { id: 1, themeId: 'nowhere', themeVersion: null, themeDigest: null, defaultMode: null, displayFont: null, accentOverrides: [] }
    try {
      await fetch('/api/site')
      const status = themeStatusSchema.parse(await (await fetch('/api/theme/status')).json())
      expect(status.requested).toEqual({ id: 'nowhere' })
      expect(status.error).toMatchObject({ rule: 'unknown' })
      expect(status.error!.message).not.toMatch(/https?:|\//)
    } finally {
      mock.theme.value = before
    }
  })
})

describe('/api/theme/status and the list of installed themes', () => {
  it('reads the list with the site settings and reports each pin, with no list in /api/site', async () => {
    const before = mock.theme.value
    const digest = `sha256:${'a'.repeat(64)}`
    mock.theme.value = { id: 1, themeId: null, themeVersion: null, themeDigest: null, defaultMode: null, displayFont: null, accentOverrides: [], installed: [{ id: 2, themeId: 'calm', themeVersion: '1.0.0', themeDigest: digest }] }
    const pins = async (): Promise<ThemeStatus['pins']> => themeStatusSchema.parse(await (await fetch('/api/theme/status')).json()).pins
    try {
      const site = await (await fetch('/api/site')).text()
      expect(site).not.toContain(digest)
      // This server has no theme store, so the pin can never be installed here
      await vi.waitFor(async () => expect(await pins()).toEqual([{ id: 'calm', version: '1.0.0', digest, state: 'failed', reason: expect.stringContaining('MICELIO_THEME_STORE') as string, retryable: false }]))
      mock.theme.value = before
      await fetch('/api/site')
      expect(await pins()).toEqual([])
    } finally {
      mock.theme.value = before
    }
  })
})

describe('/api/theme/catalogue', () => {
  it('answers GET /api/theme/catalogue with the built-in themes and public caching', async () => {
    const response = await fetch('/api/theme/catalogue')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=60')
    const catalogue = themeCatalogueSchema.parse(await response.json())
    const status = themeStatusSchema.parse(await (await fetch('/api/theme/status')).json())
    expect(catalogue.installed.map(theme => theme.id).sort()).toEqual(status.available.builtIn.map(theme => theme.id).sort())
    expect(catalogue.installed.every(theme => theme.store === 'built-in' && /^sha256:[0-9a-f]{64}$/.test(theme.packageDigest) && /^\d+\.\d+$/.test(theme.contract))).toBe(true)
    // A registry without its signer identity is not read, and the catalogue says why without a URL or a path
    expect(catalogue.registry).toBeNull()
    expect(catalogue.reason).toMatch(/MICELIO_THEME_REGISTRY_IDENTITY is not set/)
    expect(JSON.stringify(catalogue)).not.toMatch(/https?:|127\.0\.0\.1|\/(?:home|app|tmp)\//)
    expect(mock.requests).toEqual([])
    for (const method of ['POST', 'PUT', 'DELETE']) expect((await fetch('/api/theme/catalogue', { method })).status, method).toBeGreaterThanOrEqual(404)
  })

  it('answers GET /api/theme/catalogue with each built-in theme\'s name, modes and layout', async () => {
    const catalogue = themeCatalogueSchema.parse(await (await fetch('/api/theme/catalogue')).json())
    expect(catalogue.installed.map(theme => theme.id)).toEqual(expect.arrayContaining(['bogota', 'starter']))
    for (const theme of catalogue.installed) {
      // The theme's own folder in the repository, or the one theme:pull installed it into
      const file = [join('themes', theme.id, 'theme.json'), join('.micelio/themes', theme.id, 'theme.json')].find(path => existsSync(path))
      expect(file, theme.id).toBeDefined()
      const manifest = JSON.parse(readFileSync(file!, 'utf8')) as { name?: string, modes: unknown[], layout?: Record<string, string> }
      expect({ name: theme.name, modes: theme.modes, layout: theme.layout }, theme.id).toEqual({ name: manifest.name ?? null, modes: manifest.modes, layout: { ...DEFAULT_LAYOUT, ...manifest.layout } })
    }
    expect(mock.requests).toEqual([])
  })

  it('answers GET /api/theme/catalogue with how each built-in theme fills its slots', async () => {
    const catalogue = themeCatalogueSchema.parse(await (await fetch('/api/theme/catalogue')).json())
    const slotsOf = (id: string) => catalogue.installed.find(theme => theme.id === id)?.slots
    const listed = (dir: string, filled: Record<string, [form: string, file: string]>) => SLOT_NAMES.map((slot) => {
      const [form, file] = filled[slot] ?? ['default']
      return { slot, form, files: file === undefined ? [] : [{ file, bytes: statSync(join(dir, file)).size }] }
    })
    expect(slotsOf('starter')).toEqual(listed('themes/starter', { ThemeMark: ['component', 'slots/ThemeMark.vue'], ThemeEmptyState: ['drawing', 'slots/ThemeEmptyState.svg'] }))
    // Bogota, which theme:pull installed, has a component in every slot
    expect(slotsOf('bogota')).toEqual(listed('.micelio/themes/bogota', Object.fromEntries(SLOT_NAMES.map(slot => [slot, ['component', `slots/${slot}.vue`]]))))
    expect(mock.requests).toEqual([])
  })
})

describe('/api/theme/contents', () => {
  it('answers GET /api/theme/contents for a built-in theme, 404 for one no store lists and 400 for a value outside the grammar', async () => {
    const response = await fetch('/api/theme/contents?id=starter&version=0.1.0')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=60')
    const contents = themeContentsSchema.parse(await response.json())
    expect(contents).toMatchObject({ id: 'starter', version: '0.1.0', fonts: ['Fraunces'], languages: ['en', 'es'] })
    expect(contents.drawings.map(drawing => [drawing.slot, drawing.file])).toEqual([['ThemeEmptyState', 'slots/ThemeEmptyState.svg']])
    for (const [query, status, code] of [
      ['id=nothing&version=1.0.0', 404, 'notFound'],
      ['id=starter&version=9.9.9', 404, 'notFound'],
      ['id=../starter&version=0.1.0', 400, 'invalidRequest'],
      ['id=starter&version=latest', 400, 'invalidRequest'],
      ['id=starter', 400, 'invalidRequest'],
      ['id=starter&id=starter&version=0.1.0', 400, 'invalidRequest'],
    ] as const) {
      const refused = await fetch(`/api/theme/contents?${query}`)
      expect(refused.status, query).toBe(status)
      expect(refused.headers.get('content-type'), query).toContain('application/problem+json')
      expect(await refused.json(), query).toMatchObject({ code })
    }
    for (const method of ['POST', 'PUT', 'DELETE']) expect((await fetch('/api/theme/contents?id=starter&version=0.1.0', { method })).status, method).toBeGreaterThanOrEqual(404)
    expect(mock.requests).toEqual([])
  })
})

describe('/api/site', () => {
  it('merges Strapi\'s site-setting over app.config, reading it with the API token', async () => {
    const response = await fetch('/api/site?locale=es')
    const site: unknown = await response.json()
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=300, stale-while-revalidate=600')
    expect(site).toMatchObject({
      name: 'Micelio',
      description: 'Un motor de blogs',
      url: 'https://micelio.test',
      author: { name: 'Grace', url: '' },
      logo: { url: `${mock.url}/uploads/logo.svg`, alternativeText: 'Micelio', width: 120, height: 40 },
      socialLinks: [{ network: 'codeberg', url: 'https://codeberg.org/micelio' }],
      contactEmail: 'hola@micelio.test',
      privacyContactEmail: '',
      supportHandle: 'micelio',
      modules: { comments: true, newsletter: true },
      fediverseHandle: '@bogdev@api.bogdev.com.co',
    })
    expect(mock.siteRequests).toEqual([expect.objectContaining({
      path: '/api/site-setting',
      query: { populate: { author: { fields: ['name', 'url'] }, logo: { fields: ['url', 'alternativeText', 'width', 'height'] }, favicon: { fields: ['url', 'alternativeText', 'width', 'height'] }, defaultOgImage: { fields: ['url', 'alternativeText', 'width', 'height'] }, socialLinks: 'true', modules: 'true', theme: { populate: '*' }, homePage: { fields: ['slug'] }, fediverse: { fields: ['username'] } }, locale: 'es' },
      authorization: 'Bearer test-api-token',
    })])
  })

  it('falls back field by field when a value is empty, to the empty default', async () => {
    const site = await $fetch<{ description: string, privacyContactEmail: string }>('/api/site', { query: { locale: 'en' } })
    expect(site.description).toBe('')
    expect(site.privacyContactEmail).toBe('')
    expect(site).toMatchObject({ privacyJurisdiction: '' })
  })

  it('answers with app.config\'s values, cached briefly, when Strapi fails', async () => {
    mock.failures.site = true
    const response = await fetch('/api/site')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=30, stale-while-revalidate=60')
    expect(await response.json()).toMatchObject({ name: 'Micelio', url: '', description: '', author: { name: '', url: '' }, socialLinks: [], supportHandle: '', modules: { comments: true } })
  })

  it('rejects an unknown locale without calling Strapi', async () => {
    await expect($fetch('/api/site', { query: { locale: 'fr' } })).rejects.toMatchObject({ response: { status: 400 } })
    expect(mock.requests).toEqual([])
  })
})

describe('homePage from Strapi', () => {
  async function html(path: string): Promise<string> {
    return (await fetch(path)).text()
  }

  it('is absent from /api/site when the site settings have none', async () => {
    const site = await $fetch<{ homePage?: unknown }>('/api/site')
    expect(site.homePage).toBeUndefined()
  })

  it('exposes the slug of the locale and nothing else', async () => {
    mock.homePage.value = { en: 'showcase', es: 'muestra' }
    expect(await $fetch('/api/site', { query: { locale: 'en' } })).toMatchObject({ homePage: { slug: 'showcase' } })
    const es = await $fetch<{ homePage: Record<string, unknown> }>('/api/site', { query: { locale: 'es' } })
    expect(es.homePage).toEqual({ slug: 'muestra' })
  })

  it('drops a slug that is not a page slug and keeps the rest of the site', async () => {
    mock.homePage.value = { en: '../etc' }
    const site = await $fetch<{ homePage?: unknown, name: string }>('/api/site', { query: { locale: 'en' } })
    expect(site.homePage).toBeUndefined()
    expect(site.name).toBe('Micelio')
  })

  it('renders the page at /, canonical /, and keeps /<slug> with a canonical to /', async () => {
    mock.homePage.value = { en: 'showcase', es: 'muestra' }
    const home = await html('/')
    expect(home).toContain('data-section="hero"')
    expect(home.match(/<h1[\s>]/g)).toHaveLength(1)
    expect(home).toContain(`<link rel="canonical" href="${SITE_URL}/">`)
    const slug = await html('/showcase')
    expect(slug).toContain('data-section="hero"')
    expect(slug).toContain(`<link rel="canonical" href="${SITE_URL}/">`)
    const es = await html('/es/muestra')
    expect(es).toContain(`<link rel="canonical" href="${SITE_URL}/es">`)
  })

  it('points hreflang at canonical URLs, pairing the roots only when both are home pages', async () => {
    const link = (lang: string, path: string): string => `<link rel="alternate" hreflang="${lang}" href="${SITE_URL}${path}">`
    mock.homePage.value = { en: 'showcase', es: 'muestra' }
    const both = await html('/')
    expect(both).toContain(link('en', '/'))
    expect(both).toContain(link('es', '/es'))
    mock.homePage.value = { en: 'showcase', es: 'many-lists' }
    const enOnly = await html('/')
    expect(enOnly).toContain(link('en', '/'))
    expect(enOnly).toContain(link('es', '/es/muestra'))
    mock.homePage.value = { es: 'muestra' }
    const esOnly = await html('/showcase')
    expect(esOnly).toContain(link('en', '/showcase'))
    expect(esOnly).toContain(link('es', '/es'))
    expect(await html('/es/muestra')).toContain(link('en', '/showcase'))
    mock.homePage.value = null
    const neither = await html('/showcase')
    expect(neither).toContain(link('en', '/showcase'))
    expect(neither).toContain(link('es', '/es/muestra'))
  })

  it('falls back to the blog home when the page does not exist', async () => {
    mock.homePage.value = { en: 'ghost' }
    const response = await fetch('/')
    expect(response.status).toBe(200)
    const home = await response.text()
    expect(home).not.toContain('data-section="hero"')
    expect(home).toMatch(/<h1[\s>]/)
    expect(home).toContain('application/ld+json')
  })
})

describe('theme from Strapi', () => {
  // Pages that are not ISR, so every request renders
  const PAGE = '/account/sign-in'
  const SURFACE_RAISED = '#fbf6f0'
  const savedTheme = {
    id: 1,
    themeId: 'bogota',
    defaultMode: 'dia',
    displayFont: null,
    accentOverrides: [{ id: 1, mode: 'dia', color: '#FFFF00' }, { id: 2, mode: 'sepia', color: '#112233' }],
  }

  async function page(path: string): Promise<{ html: string, csp: string }> {
    const response = await fetch(path)
    return { html: await response.text(), csp: response.headers.get('content-security-policy') ?? '' }
  }

  it('without a theme renders the first mode and no overrides', async () => {
    const { html } = await page(PAGE)
    expect(html).toMatch(/<html[^>]* data-theme="noche" data-scheme="dark"/)
    // Only the specimen build names the header variant (ADR 0009, 2026-10-22 amendment)
    expect(html).not.toMatch(/<html[^>]*data-layout-header/)
    expect(html).not.toMatch(/<html[^>]*data-mode-default/)
    expect(html).not.toContain('theme-overrides')
    const site = await $fetch<{ theme?: unknown }>('/api/site')
    expect(site.theme).toBeUndefined()
  })

  it('writes the default mode and a corrected accent, and the CSP stays the same', async () => {
    const without = await page(PAGE)
    mock.theme.value = savedTheme
    const { html, csp } = await page(PAGE)
    expect(html).toMatch(/<html[^>]* data-theme="dia" data-scheme="light" data-mode-default="dia"/)
    const style = /<style id="theme-overrides">(\[data-theme="dia"\]\{--accent:(#[\da-f]{6});--accent-soft:#[\da-f]{6};--accent-hover:#[\da-f]{6};--on-accent:#[\da-f]{6}\})<\/style>/.exec(html)
    expect(style, 'one rule, for dia only').not.toBeNull()
    expect(style![2]).not.toBe('#ffff00')
    expect(contrastRatio(parseHex(style![2]!)!, parseHex(SURFACE_RAISED)!)).toBeGreaterThanOrEqual(4.5)
    expect(html).not.toContain('sepia')
    expect(csp).toBe(without.csp)
    const site = await $fetch<{ theme?: { id: string, defaultMode: string, accents: Record<string, { accent: string }> } }>('/api/site')
    expect(site.theme).toMatchObject({ id: 'bogota', defaultMode: 'dia', accents: { dia: { accent: style![2] } } })
    expect(Object.keys(site.theme!.accents)).toEqual(['dia'])
  })

  it('uses the request locale for the page and ignores another theme id', async () => {
    mock.theme.value = { themeId: 'other', defaultMode: 'noche', accentOverrides: [] }
    const { html } = await page(`/es${PAGE}`)
    expect(html).toMatch(/<html[^>]* data-theme="noche" data-scheme="dark" data-mode-default="noche"/)
    expect(html).not.toContain('theme-overrides')
    expect(mock.siteRequests.at(-1)?.query).toMatchObject({ locale: 'es' })
  })

  it('emits the display font, its fallback faces and a preload, same-origin, with the CSP unchanged', async () => {
    const without = await page(PAGE)
    mock.theme.value = { themeId: 'bogota', accentOverrides: [], displayFont: 'newsreader' }
    const { html, csp } = await page(PAGE)
    const href = /<link rel="preload" as="font" type="font\/woff2" href="(\/fonts\/display\/newsreader-latin-wght\.woff2\?v=[\da-f]{8})" crossorigin>/.exec(html)?.[1]
    expect(href, 'a preload for the font').toBeDefined()
    const style = /<style id="theme-overrides">([^<]*)<\/style>/.exec(html)?.[1] ?? ''
    expect(style).toContain(`@font-face{font-family:"Newsreader";font-style:normal;font-display:swap;font-weight:200 800;src:url("${href}") format("woff2")`)
    expect(style).toContain('font-family:"Newsreader Fallback"')
    expect(style).toContain(':root{--font-display:"Newsreader","Newsreader Fallback",Georgia,"Times New Roman",serif}')
    expect(html.indexOf('rel="preload" as="font" type="font/woff2" href="/fonts/display/')).toBeLessThan(html.indexOf('<style id="theme-overrides">'))
    expect(csp).toBe(without.csp)
    expect(csp).toContain('font-src \'self\'')
    const file = await fetch(href!)
    expect(file.status).toBe(200)
    expect(file.headers.get('content-type')).toContain('font/woff2')
    expect(file.headers.get('content-security-policy')).toBe('default-src \'none\'; style-src \'unsafe-inline\'; frame-ancestors \'none\'; sandbox')
    expect(file.headers.get('cache-control')).toContain('max-age=31536000')
    expect((await file.arrayBuffer()).byteLength).toBeLessThanOrEqual(60 * 1024)
  })

  it('emits nothing for the theme\'s own display font, mono stays, and an unknown font is dropped', async () => {
    mock.theme.value = { themeId: 'bogota', accentOverrides: [], displayFont: 'archivo' }
    expect((await page(PAGE)).html).not.toContain('theme-overrides')
    mock.theme.value = { themeId: 'bogota', accentOverrides: [], displayFont: 'comic-sans' }
    const { html } = await page(PAGE)
    expect(html).not.toContain('theme-overrides')
    expect(html).not.toContain('/fonts/display/')
    mock.theme.value = { themeId: 'bogota', accentOverrides: [], displayFont: 'fraunces' }
    expect((await page(PAGE)).html).not.toMatch(/--font-mono|--font-sans/)
  })

  it('renders as before when Strapi fails', async () => {
    mock.theme.value = savedTheme
    mock.failures.site = true
    const { html } = await page(PAGE)
    expect(html).toMatch(/<html[^>]* data-theme="noche" data-scheme="dark"/)
    expect(html).not.toMatch(/<html[^>]*data-mode-default/)
    expect(html).not.toContain('theme-overrides')
  })
})

describe('site modules', () => {
  const offRoutes: [keyof typeof mock.modules, string, string?][] = [
    ['newsletter', '/api/newsletter/unsubscribe', 'POST'],
    ['comments', '/api/comments?relation=api::article.article:doc-vue'],
    ['accounts', '/api/auth/me'],
    ['drafts', '/api/drafts'],
    ['fediverse', '/api/fediverse/stats?documentIds=doc-vue'],
    ['search', '/api/search?q=vue'],
  ]

  it.each(offRoutes)('answers 404 on the %s routes when the module is off, without calling Strapi', async (module, path, method = 'GET') => {
    mock.modules[module] = false
    const response = await fetch(path, { method })
    expect(response.status).toBe(404)
    expect(mock.requests).toEqual([])
  })

  it('answers 404 on the weight route when drafts are off, without a call to the CMS, whatever the grant', async () => {
    const response = await fetch(`/_preview?token=${mock.preview.issue({ kind: 'page', documentId: 'doc-page-draft', locale: 'en', adminOrigin: ADMIN_ORIGIN })}`, { redirect: 'manual', headers: { 'x-forwarded-for': '2001:db8:98::2' } })
    const cookie = response.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_preview='))!.split(';')[0]!
    mock.modules.drafts = false
    mock.preview.calls.length = 0
    mock.requests.length = 0
    const weight = await fetch('/api/preview/api%3A%3Apage.page/doc-page-draft/weight?locale=en', { headers: { cookie, 'x-forwarded-for': '2001:db8:98::1' } })
    expect(weight.status).toBe(404)
    expect(mock.preview.calls).toEqual([])
    expect(mock.requests).toEqual([])
  })

  it('answers 404 on the pages of a module that is off, in both locales', async () => {
    mock.modules.accounts = false
    mock.modules.newsletter = false
    for (const path of ['/account/sign-in', '/es/account/sign-up', '/drafts', '/newsletter/unsubscribe', '/confirm']) {
      expect((await fetch(path)).status, path).toBe(404)
    }
    expect((await fetch('/blog')).status).toBe(200)
  })

  it('turns drafts off with accounts, and reports the modules that work in /api/site', async () => {
    mock.modules.accounts = false
    const site = await $fetch<{ modules: Record<string, boolean> }>('/api/site')
    expect(site.modules).toMatchObject({ accounts: false, drafts: false, comments: true })
  })
})

describe('/api/fediverse/stats', () => {
  it('returns likes and boosts of several federated articles in one request', async () => {
    const response = await fetch('/api/fediverse/stats?documentIds=doc-vue-es,doc-linux,doc-missing')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=60, stale-while-revalidate=120')
    expect(await response.json()).toEqual({
      'doc-vue-es': { likes: 4, boosts: 2 },
      'doc-linux': { likes: 0, boosts: 1 },
    })
    const upstream = mock.requests.filter(request => request.path === '/api/fediverse/articles/stats')
    expect(upstream).toHaveLength(1)
    expect(upstream[0]?.query.documentIds).toBe('doc-vue-es,doc-linux,doc-missing')
  })

  it('rejects missing, malformed or too many ids without calling the backend', async () => {
    const tooMany = Array.from({ length: 51 }, (_, index) => `doc-${index}`).join(',')
    await expect($fetch('/api/fediverse/stats')).rejects.toMatchObject({ response: { status: 400 } })
    await expect($fetch('/api/fediverse/stats', { query: { documentIds: 'doc-vue-es,../admin' } })).rejects.toMatchObject({ response: { status: 400 } })
    await expect($fetch('/api/fediverse/stats', { query: { documentIds: tooMany } })).rejects.toMatchObject({ response: { status: 400 } })
    expect(mock.requests.some(request => request.path.startsWith('/api/fediverse'))).toBe(false)
  })

  it('answers 502 when the backend fails', async () => {
    await expect($fetch('/api/fediverse/stats', { query: { documentIds: 'doc-broken' } })).rejects.toMatchObject({ response: { status: 502 } })
  })
})

describe('/api/fediverse/stats/[documentId]', () => {
  it('returns the likes and boosts of a federated article with a short cache', async () => {
    const response = await fetch('/api/fediverse/stats/doc-vue-es')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=60, stale-while-revalidate=120')
    expect(await response.json()).toEqual({ likes: 4, boosts: 2 })
    expect(mock.requests.map(request => request.path)).toContain('/api/fediverse/articles/doc-vue-es/stats')
  })

  it('answers 404 when the article is not federated', async () => {
    await expect($fetch('/api/fediverse/stats/doc-missing')).rejects.toMatchObject({ response: { status: 404 } })
  })

  it('answers 502 when the backend fails', async () => {
    await expect($fetch('/api/fediverse/stats/doc-broken')).rejects.toMatchObject({ response: { status: 502 } })
  })

  it('rejects malformed document ids without calling the backend', async () => {
    await expect($fetch('/api/fediverse/stats/doc%2F..%2Fadmin')).rejects.toMatchObject({ response: { status: 400 } })
    expect(mock.requests.some(request => request.path.startsWith('/api/fediverse'))).toBe(false)
  })
})

describe('/api/comments', () => {
  const relation = 'api::article.article:doc-vue'

  it('returns approved comments with the fediverse fields and hides pending or rejected ones', async () => {
    const response = await $fetch<{ data: Array<Record<string, unknown>> }>('/api/comments/flat', { query: { relation } })
    const byId = new Map(response.data.map(comment => [comment.id, comment]))

    expect(commentsResponseSchema.safeParse(response).error?.issues ?? []).toEqual([])
    expect([...byId.keys()]).toEqual([201, 202, 203, 205])
    expect(byId.get(201)).toMatchObject({
      content: 'Great introduction to composables.',
      isAdminComment: false,
      fediverseActorHandle: null,
      fediverseUri: null,
    })
    expect(byId.get(202)).toMatchObject({
      fediverseActorHandle: '@bea@mastodon.social',
      fediverseUri: 'https://mastodon.social/users/bea/statuses/1',
      author: { name: 'Bea' },
    })
    expect(byId.get(203)).toMatchObject({ isAdminComment: true, threadOf: { id: 202 } })
  })

  it('keeps fediverse content as plain text and drops links that are not http(s)', async () => {
    const response = await $fetch<{ data: Array<Record<string, unknown>> }>('/api/comments/flat', { query: { relation } })
    const unsafe = response.data.find(comment => comment.id === 205)
    expect(unsafe).toMatchObject({ content: '<script>alert(1)</script>', fediverseActorHandle: '@eve@evil.example', fediverseUri: null })
  })

  it('never exposes the commenter email', async () => {
    const response = await $fetch<{ data: Array<{ author: Record<string, unknown> }> }>('/api/comments/flat', { query: { relation } })
    expect(response.data.every(comment => !('email' in comment.author))).toBe(true)
  })

  it('never returns an email or a report anywhere in a comment, the parent of a reply included', async () => {
    const flat = await $fetch<{ data: Array<{ id: number, threadOf?: Record<string, unknown> | null, reports?: unknown }> }>('/api/comments/flat', { query: { relation } })
    const tree = await $fetch<unknown>('/api/comments', { query: { relation } })
    for (const text of [JSON.stringify(flat), JSON.stringify(tree)]) {
      expect(text).not.toMatch(/example\.(com|org)/)
      expect(text).not.toContain('a reader wrote this')
    }
    expect(flat.data.find(comment => comment.id === 203)?.threadOf).toEqual({ id: 202 })
    expect(flat.data.every(comment => !comment.reports || (comment.reports as unknown[]).length === 0)).toBe(true)
  })

  it('does not return the parent author\'s email when a reply is posted', async () => {
    const response = await $fetch<Record<string, unknown>>('/api/comments', {
      method: 'POST',
      query: { relation },
      headers: { origin: SITE_URL },
      body: { author: { name: 'Dani', email: 'dani@example.com' }, content: 'Replying.', threadOf: 201 },
    })
    expect(commentSchema.safeParse(response).error?.issues ?? []).toEqual([])
    expect(JSON.stringify(response)).not.toContain('ana@example.com')
    expect(response.threadOf).toEqual({ id: 201 })
  })

  it('prunes hidden comments from the hierarchy, children included', async () => {
    const response = await $fetch<Array<{ id: number, children?: Array<{ id: number }> }>>('/api/comments', { query: { relation } })
    expect(commentTreeSchema.safeParse(response).error?.issues ?? []).toEqual([])
    expect(response.map(comment => comment.id)).toEqual([201, 202])
    expect(response[1]?.children?.map(child => child.id)).toEqual([203])
  })

  it('returns the posted blog comment without fediverse fields or email', async () => {
    const response = await $fetch<Record<string, unknown>>('/api/comments', {
      method: 'POST',
      query: { relation },
      headers: { origin: SITE_URL },
      body: { author: { name: 'Dani', email: 'dani@example.com' }, content: 'Nice post.' },
    })
    expect(commentSchema.safeParse(response).error?.issues ?? []).toEqual([])
    expect(response).toMatchObject({
      content: 'Nice post.',
      author: { name: 'Dani' },
      fediverseActorHandle: null,
      fediverseUri: null,
    })
    expect(response.author).not.toHaveProperty('email')
  })

  it('forwards only the allowed fields with an author id chosen by the server', async () => {
    await $fetch('/api/comments', {
      method: 'POST',
      query: { relation },
      headers: { origin: SITE_URL },
      body: { author: { id: 'admin', name: 'Eva', email: 'eva@example.com' }, content: 'Hola.', approvalStatus: 'APPROVED', isAdminComment: true, threadOf: 201 },
    })
    const request = mock.requests.filter(recorded => recorded.method === 'POST' && recorded.path === `/api/comments/${relation}`).at(-1)
    expect(Object.keys(request?.rawBody ?? {}).sort()).toEqual(['author', 'content', 'threadOf'])
    expect(request?.rawBody?.author).toMatchObject({ name: 'Eva', email: 'eva@example.com' })
    expect((request?.rawBody?.author as { id?: string }).id).toMatch(/^guest-[\w-]{36}$/)
  })

  it('rejects a comment from another origin or without one before calling Strapi', async () => {
    const body = { author: { name: 'Mallory', email: 'm@example.com' }, content: 'Spam.' }
    for (const headers of [{ origin: 'https://otro.sitio' }, {}] as Array<Record<string, string>>) {
      await expect($fetch('/api/comments', { method: 'POST', query: { relation }, headers, body })).rejects.toMatchObject({ response: { status: 403 } })
    }
    expect(mock.requests).toEqual([])
  })

  it('rejects an incomplete or oversized comment before calling Strapi', async () => {
    for (const body of [
      { author: { name: 'Ana' }, content: 'Sin correo.' },
      { author: { name: 'Ana', email: 'ana@example.com' }, content: 'x'.repeat(5001) },
    ]) {
      await expect($fetch('/api/comments', { method: 'POST', query: { relation }, headers: { origin: SITE_URL }, body })).rejects.toMatchObject({ response: { status: 400 } })
    }
    expect(mock.requests).toEqual([])
  })

  it('rejects a relation that is not an article without calling Strapi', async () => {
    for (const bad of ['../users', 'api::article.article:../../users', 'api::article.article:doc?x=1', 'api::user.user:1']) {
      await expect($fetch('/api/comments/flat', { query: { relation: bad } })).rejects.toMatchObject({ response: { status: 400 } })
      await expect($fetch('/api/comments', { query: { relation: bad } })).rejects.toMatchObject({ response: { status: 400 } })
      await expect($fetch('/api/comments', {
        method: 'POST',
        query: { relation: bad },
        headers: { origin: SITE_URL },
        body: { author: { name: 'Ana', email: 'ana@example.com' }, content: 'Hola.' },
      })).rejects.toMatchObject({ response: { status: 400 } })
    }
    expect(mock.requests).toEqual([])
  })

  it('no longer exposes comment edit or delete endpoints', async () => {
    for (const method of ['PUT', 'DELETE'] as const) {
      const response = await fetch(`/api/comments/201?relation=${relation}&authorId=guest-1`, { method, headers: { origin: SITE_URL } })
      expect(response.status).toBeGreaterThanOrEqual(404)
    }
    expect(mock.requests.filter(request => request.method === 'PUT' || request.method === 'DELETE')).toEqual([])
  })

  it('counts the IPv6 addresses of one /64 as one visitor', async () => {
    const body = { author: { name: 'Bot', email: 'bot6@example.com' }, content: 'Again.' }
    for (let i = 1; i <= 10; i++) {
      await $fetch('/api/comments', { method: 'POST', query: { relation }, headers: { 'origin': SITE_URL, 'x-forwarded-for': `2001:db8:77:1::${i}` }, body })
    }
    const blocked = await fetch(`/api/comments?relation=${relation}`, {
      method: 'POST',
      headers: { 'origin': SITE_URL, 'x-forwarded-for': '2001:db8:77:1::ffff', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    expect(blocked.status).toBe(429)
    const otherNetwork = await fetch(`/api/comments?relation=${relation}`, {
      method: 'POST',
      headers: { 'origin': SITE_URL, 'x-forwarded-for': '2001:db8:78:1::1', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    expect(otherNetwork.status).toBe(200)
  })

  it('limits how many comments one visitor can post', async () => {
    const headers = { 'origin': SITE_URL, 'x-forwarded-for': '203.0.113.10' }
    const body = { author: { name: 'Bot', email: 'bot@example.com' }, content: 'Again.' }
    for (let i = 0; i < 10; i++) {
      await $fetch('/api/comments', { method: 'POST', query: { relation }, headers, body })
    }
    const blocked = await fetch(`/api/comments?relation=${relation}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)
  })

  it('requires the relation parameter', async () => {
    await expect($fetch('/api/comments/flat')).rejects.toMatchObject({ response: { status: 400 } })
  })

  it('forwards the locale so each language gets its own thread', async () => {
    const english = await $fetch<{ data: Array<{ id: number }> }>('/api/comments/flat', { query: { relation, locale: 'en' } })
    const spanish = await $fetch<{ data: Array<{ id: number }> }>('/api/comments/flat', { query: { relation, locale: 'es' } })
    expect(english.data.map(comment => comment.id)).toEqual([201, 202, 203, 205])
    expect(spanish.data.map(comment => comment.id)).toEqual([208])

    const flatRequests = mock.requests.filter(request => request.path === `/api/comments/${relation}/flat`)
    expect(flatRequests.slice(-2).map(request => request.query.locale)).toEqual(['en', 'es'])
  })

  it('forwards the locale to the hierarchical thread', async () => {
    await $fetch('/api/comments', { query: { relation, locale: 'es' } })
    const request = mock.requests.filter(recorded => recorded.method === 'GET' && recorded.path === `/api/comments/${relation}`).at(-1)
    expect(request?.query.locale).toBe('es')
  })

  it('posts the comment in the language it was written in', async () => {
    await $fetch('/api/comments', {
      method: 'POST',
      query: { relation },
      headers: { origin: SITE_URL },
      body: { author: { name: 'Luis', email: 'luis@example.com' }, content: 'Buen artículo.', locale: 'es' },
    })
    const request = mock.requests.filter(recorded => recorded.method === 'POST' && recorded.path === `/api/comments/${relation}`).at(-1)
    expect(request?.body?.locale).toBe('es')
  })

  it('rejects an unknown locale without calling Strapi', async () => {
    const before = mock.requests.length
    await expect($fetch('/api/comments/flat', { query: { relation, locale: 'fr' } })).rejects.toMatchObject({ response: { status: 400 } })
    await expect($fetch('/api/comments', { query: { relation, locale: 'fr' } })).rejects.toMatchObject({ response: { status: 400 } })
    await expect($fetch('/api/comments', {
      method: 'POST',
      query: { relation },
      headers: { origin: SITE_URL },
      body: { author: { name: 'Jean', email: 'jean@example.com' }, content: 'Bonjour.', locale: 'fr' },
    })).rejects.toMatchObject({ response: { status: 400 } })
    expect(mock.requests.length).toBe(before)
  })
})

describe('/api/newsletter/subscribe', () => {
  const headers = { origin: SITE_URL }
  const subscribe = (body: Record<string, unknown>, extra: Record<string, string> = {}) =>
    $fetch('/api/newsletter/subscribe', { method: 'POST', headers: { ...headers, ...extra }, body })

  it('returns 400 when email is missing', async () => {
    await expect(subscribe({})).rejects.toMatchObject({
      response: { status: 400 },
      data: { statusMessage: 'Email is required' },
    })
  })

  it('returns 400 for an invalid email', async () => {
    await expect(subscribe({ email: 'not-an-email' })).rejects.toMatchObject({ response: { status: 400 } })
    await expect(subscribe({ email: 42 })).rejects.toMatchObject({ response: { status: 400 } })
  })

  it('rejects a subscription from another origin or without one before calling Strapi', async () => {
    for (const origin of ['https://otro.sitio', undefined]) {
      await expect($fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: origin ? { origin } : {},
        body: { email: 'victim@example.com' },
      })).rejects.toMatchObject({ response: { status: 403 } })
    }
    expect(mock.requests).toEqual([])
  })

  it('answers an already confirmed subscriber like a new one, without touching it', async () => {
    expect(await subscribe({ email: 'confirmed@example.com' })).toMatchObject({ success: true })
    const writes = mock.requests.filter(request => request.method !== 'GET' && request.path.startsWith('/api/subscribers') && request.path !== LOOKUP_PATH)
    expect(writes).toEqual([])
  })

  it('deletes the subscriber it created when the confirmation email cannot be sent', async () => {
    const email = 'rollback@example.com'
    await expect(subscribe({ email })).rejects.toMatchObject({ response: { status: 500 } })
    const calls = mock.requests.filter(request => request.path.startsWith('/api/subscribers') && request.method !== 'GET' && request.path !== LOOKUP_PATH)
    const created = calls.findIndex(request => request.method === 'POST' && request.body?.data?.email === email)
    expect(created).toBeGreaterThanOrEqual(0)
    // The record the route just made is deleted, by the id the CMS gave it
    expect(calls.slice(created + 1).map(request => `${request.method} ${request.path.replace(/\d+$/, 'N')}`)).toEqual(['DELETE /api/subscribers/sub-N'])
  })

  it('replaces a pending subscriber before creating a new one', async () => {
    await expect(subscribe({ email: 'pending@example.com' })).rejects.toMatchObject({ response: { status: 500 } })
    const deleteRequest = mock.requests.find(
      request => request.method === 'DELETE' && request.path === '/api/subscribers/sub-pending',
    )
    expect(deleteRequest).toBeDefined()
    const posts = mock.requests.filter(
      request =>
        request.method === 'POST'
        && request.path === '/api/subscribers'
        && request.body?.data?.email === 'pending@example.com'
        && request.body?.data?.confirmed === false,
    )
    expect(posts.length).toBeGreaterThan(0)
  })

  it('returns 500 when SMTP is unreachable but still creates the subscriber in Strapi', async () => {
    await expect(subscribe({ email: 'new@example.com', locale: 'en' })).rejects.toMatchObject({ response: { status: 500 } })
    const posts = mock.requests.filter(request => request.method === 'POST' && request.path === '/api/subscribers')
    const lastPost = posts[posts.length - 1]
    expect(lastPost?.body?.data).toMatchObject({ email: 'new@example.com', confirmed: false, language: 'en' })
    // The CMS keeps the hash of the token the email carries, and no unsubscribe token before the subscriber confirms
    expect(lastPost?.body?.data?.confirmationToken).toMatch(/^[0-9a-f]{64}$/)
    expect(lastPost?.body?.data).not.toHaveProperty('unsubscribeToken')
    expect(lastPost?.body?.data).not.toHaveProperty('locale')
  })

  it('stores the Spanish language and treats any other locale as English', async () => {
    await ignoreError(subscribe({ email: 'es@example.com', locale: 'es' }))
    await ignoreError(subscribe({ email: 'fr@example.com', locale: 'fr' }))
    const languages = mock.requests
      .filter(request => request.method === 'POST' && request.path === '/api/subscribers')
      .map(request => [request.body?.data?.email, request.body?.data?.language])
    expect(languages).toEqual([['es@example.com', 'es'], ['fr@example.com', 'en']])
  })

  it('limits confirmation emails to the same address, whatever the visitor', async () => {
    for (let i = 0; i < 3; i++) {
      await ignoreError(subscribe({ email: 'Target@Example.com' }, { 'x-forwarded-for': `198.51.100.${i}` }))
    }
    await expect(subscribe({ email: 'target@example.com' }, { 'x-forwarded-for': '198.51.100.9' })).rejects.toMatchObject({ response: { status: 429 } })
    const created = mock.requests.filter(request => request.method === 'POST' && request.body?.data?.email === 'target@example.com')
    expect(created).toHaveLength(3)
  })

  it('limits how many subscriptions one visitor can request', async () => {
    const visitor = { 'x-forwarded-for': '198.51.100.50' }
    for (let i = 0; i < 10; i++) {
      await ignoreError(subscribe({ email: `reader${i}@example.com` }, visitor))
    }
    await expect(subscribe({ email: 'reader10@example.com' }, visitor)).rejects.toMatchObject({ response: { status: 429 } })
  })
})

describe('/api/newsletter/confirm', () => {
  const confirm = (token: unknown, headers: Record<string, string> = { origin: SITE_URL }) =>
    $fetch('/api/newsletter/confirm', { method: 'POST', headers, body: { token } })

  it('confirms the subscriber, keeps an unsubscribe token and succeeds even if the welcome email fails', async () => {
    const result = await confirm('confirmation-token-to-confirm-0001')
    expect(result).toMatchObject({ success: true, alreadyConfirmed: false })
    const update = mock.requests.find(request => request.method === 'PUT' && request.path === '/api/subscribers/sub-to-confirm')
    expect(update?.body?.data).toMatchObject({ confirmed: true })
    expect(update?.body?.data).not.toHaveProperty('confirmationToken')
    expect(update?.body?.data?.unsubscribeToken).toMatch(/^[0-9a-f]{64}$/)
  })

  it('looks a hashed token up by its hash, so the token never reaches the CMS', async () => {
    const result = await confirm(HASHED_TOKENS.confirm)
    expect(result).toMatchObject({ success: true, alreadyConfirmed: false })
    const lookups = mock.requests.filter(request => request.path === LOOKUP_PATH)
    expect(lookups).toHaveLength(1)
    expect(lookups[0]?.rawBody).toEqual({ field: 'confirmationToken', value: createHash('sha256').update(HASHED_TOKENS.confirm).digest('hex') })
    const update = mock.requests.find(request => request.method === 'PUT' && request.path === '/api/subscribers/sub-hashed-to-confirm')
    expect(update?.body?.data?.unsubscribeToken).toMatch(/^[0-9a-f]{64}$/)
  })

  it('answers a reopened link as already confirmed without writing again', async () => {
    const result = await confirm('confirmation-token-to-confirm-0001')
    expect(result).toMatchObject({ success: true, alreadyConfirmed: true })
    expect(mock.requests.filter(request => request.method !== 'GET' && request.path !== LOOKUP_PATH)).toEqual([])
  })

  it('answers 404 for an unknown or malformed token and 400 for none', async () => {
    for (const token of ['confirmation-token-unknown-0001', 'bad token']) {
      await expect(confirm(token), token).rejects.toMatchObject({ response: { status: 404 } })
    }
    await expect(confirm(undefined)).rejects.toMatchObject({ response: { status: 400 } })
  })

  it('does not change anything on a GET, which is what a link scanner sends', async () => {
    const before = mock.requests.length
    for (const query of [{ token: 'confirmation-token-to-confirm-0001' }, {}]) {
      await expect($fetch('/api/newsletter/confirm', { query }), JSON.stringify(query)).rejects.toMatchObject({ response: { status: 404 } })
    }
    expect(mock.requests.slice(before)).toEqual([])
  })

  it('refuses a request from another origin or without one before calling Strapi', async () => {
    const before = mock.requests.length
    for (const headers of [{ origin: 'https://otro.sitio' }, {}] as Array<Record<string, string>>) {
      await expect(confirm('confirmation-token-to-confirm-0001', headers)).rejects.toMatchObject({ response: { status: 403 } })
    }
    expect(mock.requests.slice(before)).toEqual([])
  })
})

describe('/api/newsletter/unsubscribe', () => {
  const deletes = () => mock.requests.filter(request => request.method === 'DELETE' && request.path.startsWith('/api/subscribers/'))

  it('deletes the subscriber of the token sent by the unsubscribe page', async () => {
    const result = await $fetch('/api/newsletter/unsubscribe', { method: 'POST', body: { token: 'unsubscribe-token-leaving-0001' } })
    expect(result).toEqual({ success: true })
    expect(deletes().map(request => request.path)).toEqual(['/api/subscribers/sub-leaving'])
  })

  it('accepts the RFC 8058 one-click POST with the token in the URL', async () => {
    const response = await fetch('/api/newsletter/unsubscribe?token=unsubscribe-token-one-click-0001', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(deletes().map(request => request.path)).toEqual(['/api/subscribers/sub-one-click'])
  })

  it('answers the same for an unknown or already used token, without deleting anything', async () => {
    for (const token of ['unsubscribe-token-leaving-0001', 'unsubscribe-token-unknown-0001']) {
      expect(await $fetch('/api/newsletter/unsubscribe', { method: 'POST', body: { token } })).toEqual({ success: true })
    }
    expect(deletes()).toEqual([])
  })

  it('rejects a missing or malformed token without calling Strapi', async () => {
    for (const body of [{}, { token: 'short' }, { token: 'has spaces in it, sadly' }]) {
      await expect($fetch('/api/newsletter/unsubscribe', { method: 'POST', body })).rejects.toMatchObject({ response: { status: 400 } })
    }
    expect(mock.requests.filter(request => request.path.startsWith('/api/subscribers'))).toEqual([])
  })
})

describe('the newsletter requests to the CMS', () => {
  it('carry no email and no token in a URL, only in the body of the lookup', async () => {
    const visitor = { 'x-forwarded-for': '203.0.113.90' }
    const email = 'confirmed@example.com'
    const tokens = ['confirmation-token-to-confirm-0001', 'unsubscribe-token-leaving-0001']
    await ignoreError($fetch('/api/newsletter/subscribe', { method: 'POST', headers: { origin: SITE_URL, ...visitor }, body: { email, locale: 'en' } }))
    await ignoreError($fetch('/api/newsletter/confirm', { method: 'POST', headers: { origin: SITE_URL }, body: { token: tokens[0] } }))
    await $fetch('/api/newsletter/unsubscribe', { method: 'POST', body: { token: tokens[1] } })
    const calls = mock.requests.filter(request => request.path.startsWith('/api/subscribers'))
    expect(calls.map(request => request.path)).toContain(LOOKUP_PATH)
    for (const call of calls) {
      expect(call.path, call.path).not.toMatch(/@|%40/)
      expect(JSON.stringify(call.query), call.path).toBe('{}')
      for (const token of tokens) expect(call.path).not.toContain(token)
    }
    expect(calls.some(request => request.method === 'GET')).toBe(false)
  })
})

describe('/api/newsletter/unsubscribe with hashed tokens', () => {
  it('deletes the subscriber without sending the token to the CMS', async () => {
    expect(await $fetch('/api/newsletter/unsubscribe', { method: 'POST', body: { token: HASHED_TOKENS.unsubscribe } })).toEqual({ success: true })
    expect(mock.requests.some(request => request.method === 'DELETE' && request.path === '/api/subscribers/sub-hashed-leaving')).toBe(true)
    const lookups = mock.requests.filter(request => request.path === LOOKUP_PATH)
    expect(JSON.stringify(lookups.map(request => request.rawBody))).not.toContain(`"${HASHED_TOKENS.unsubscribe}"`)
  })

  it('does not accept a stored hash as the token', async () => {
    const stored = createHash('sha256').update(HASHED_TOKENS.unsubscribe).digest('hex')
    expect(await $fetch('/api/newsletter/unsubscribe', { method: 'POST', body: { token: stored } })).toEqual({ success: true })
    expect(mock.requests.filter(request => request.method === 'DELETE')).toEqual([])
  })
})

describe('/newsletter/unsubscribe', () => {
  it('is private and kept out of search engines', async () => {
    for (const path of ['/newsletter/unsubscribe?token=unsubscribe-token-x-0001', '/es/newsletter/unsubscribe']) {
      const response = await fetch(path)
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    }
  })
})

describe('Umami', () => {
  it('adds the tracker served from the site to the page', async () => {
    const html = await $fetch<string>('/about')
    expect(html).toMatch(/<script[^>]*src="\/bd\.js"[^>]*data-website-id="site-1"[^>]*data-domains="bogdev\.test"/)
    expect(html).not.toContain('plausible.io')
  })

  it('serves the tracker script through the proxy', async () => {
    const response = await fetch('/bd.js')
    expect(response.status).toBe(200)
    expect(await response.text()).toBe(MOCK_TRACKER_SCRIPT)
    expect(umami.requests.map(request => [request.method, request.path])).toEqual([['GET', '/bd.js']])
  })

  it('does not hand the visitor a redirect from Umami', async () => {
    const response = await fetch('/bd.js', { headers: { 'x-mock-redirect': '1' }, redirect: 'manual' })
    expect(response.status).toBe(502)
    expect(response.headers.get('location')).toBeNull()
    // The target is served by the mock itself, so a followed redirect would answer 200 and show up here, with no network involved
    expect(umami.requests.map(request => request.path)).not.toContain(MOCK_REDIRECT_TARGET)
  })

  it('forwards collected events with the visitor IP', async () => {
    const payload = JSON.stringify({ type: 'event', payload: { website: 'site-1', url: '/blog' } })
    const response = await fetch('/api/bd', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7, 10.0.0.2', 'user-agent': 'Mozilla/5.0 Test' },
      body: payload,
    })
    expect(response.status).toBe(200)
    const [request] = umami.requests
    expect(request).toMatchObject({ method: 'POST', path: '/api/bd', body: payload })
    expect(request?.headers['x-real-ip']).toBe('203.0.113.7')
    expect(request?.headers['user-agent']).toBe('Mozilla/5.0 Test')
  })

  it('replaces every client address header with the resolved one', async () => {
    await fetch('/api/bd', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '6.6.6.6, 203.0.113.8',
        'x-real-ip': '7.7.7.7',
        'cf-connecting-ip': '8.8.8.8',
        'true-client-ip': '9.9.9.9',
        'x-client-ip': '5.5.5.5',
        'forwarded': 'for=4.4.4.4',
        'cookie': '__Host-micelio_session=secret-session',
        'authorization': 'Bearer secret',
      },
      body: '{}',
    })
    const headers = umami.requests[0]?.headers
    expect(headers?.['x-forwarded-for']).toBe('203.0.113.8')
    expect(headers?.['x-real-ip']).toBe('203.0.113.8')
    for (const name of ['cf-connecting-ip', 'true-client-ip', 'x-client-ip', 'forwarded', 'cookie', 'authorization']) expect(headers?.[name]).toBeUndefined()
  })

  it('does not pass the Referer on: it holds the address of the page, query included, which can carry a reset code or a token', async () => {
    const referer = `${SITE_URL}/account/reset-password?code=PROBECODE0123456789`
    await fetch('/bd.js', { headers: { referer } })
    await fetch('/api/bd', { method: 'POST', headers: { 'content-type': 'application/json', referer }, body: '{}' })
    expect(umami.requests).toHaveLength(2)
    for (const request of umami.requests) expect(request.headers.referer, `${request.method} ${request.path}`).toBeUndefined()
  })

  it('leaves the other API routes alone', async () => {
    await $fetch('/api/categories', { query: { locale: 'en' } })
    expect(umami.requests).toEqual([])
  })
})

describe('/api/auth', () => {
  const origin = SITE_URL

  function post(path: string, body: unknown, headers: Record<string, string> = { origin }): Promise<Response> {
    return fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
  }

  function sessionCookie(response: Response): string {
    return response.headers.getSetCookie().find(cookie => cookie.startsWith('__Host-micelio_session=')) ?? ''
  }

  async function signIn(identifier: string, password: string): Promise<string> {
    const response = await post('/api/auth/login', { identifier, password })
    expect(response.status).toBe(200)
    return sessionCookie(response).split(';')[0]!
  }

  async function errorCode(response: Response): Promise<string | undefined> {
    return ((await response.json()) as { data?: { code?: string } }).data?.code
  }

  it('signs in with an httpOnly session cookie and returns the public user without the JWT', async () => {
    const response = await post('/api/auth/login', { identifier: testUsers.editor.email, password: testUsers.editor.password })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const cookie = sessionCookie(response)
    expect(cookie).toMatch(/^__Host-micelio_session=mock-jwt-102;/)
    expect(cookie).toContain('Max-Age=604800')
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Secure')
    expect(cookie).toContain('SameSite=Lax')
    // What the `__Host-` prefix asks of a cookie: Secure, Path=/ and no Domain
    expect(cookie).not.toMatch(/Domain=/i)
    const text = await response.text()
    expect(text).not.toContain('mock-jwt')
    expect(JSON.parse(text)).toEqual({ user: { username: 'alejandro', email: testUsers.editor.email, role: 'editor', createdAt: '2026-01-15T15:00:00.000Z' } })
    const me = mock.requests.find(request => request.path === '/api/users/me')
    expect(me?.authorization).toBe('Bearer mock-jwt-102')
    expect(me?.query).toMatchObject({ populate: 'role' })
  })

  it('rejects state changes from another origin or without one before calling Strapi', async () => {
    const foreign = await post('/api/auth/login', { identifier: testUsers.reader.username, password: testUsers.reader.password }, { origin: 'https://otro.sitio' })
    expect(foreign.status).toBe(403)
    expect(await errorCode(foreign)).toBe('forbiddenOrigin')
    const missing = await post('/api/auth/logout', {}, {})
    expect(missing.status).toBe(403)
    expect(mock.requests).toEqual([])
  })

  it('translates wrong credentials, unconfirmed emails and rate limits', async () => {
    const wrong = await post('/api/auth/login', { identifier: testUsers.reader.username, password: 'no-es-esta-1' })
    expect([wrong.status, await errorCode(wrong)]).toEqual([400, 'invalidCredentials'])
    expect(sessionCookie(wrong)).toBe('')
    const unconfirmed = await post('/api/auth/login', { identifier: testUsers.unconfirmed.username, password: testUsers.unconfirmed.password })
    expect([unconfirmed.status, await errorCode(unconfirmed)]).toEqual([400, 'emailNotConfirmed'])
    const limited = await post('/api/auth/login', { identifier: testUsers.rateLimited.username, password: testUsers.rateLimited.password })
    expect([limited.status, await errorCode(limited)]).toEqual([429, 'tooManyRequests'])
  })

  it('returns the current user from the cookie and null without it', async () => {
    const cookie = await signIn(testUsers.reader.username, testUsers.reader.password)
    const signedIn = await fetch('/api/auth/me', { headers: { cookie } })
    expect(signedIn.headers.get('cache-control')).toBe('private, no-store')
    expect(await signedIn.json()).toEqual({ user: { username: 'lectora', email: testUsers.reader.email, role: 'reader', createdAt: '2026-09-29T15:00:00.000Z' } })
    expect(await $fetch('/api/auth/me')).toEqual({ user: null })
    const expired = await fetch('/api/auth/me', { headers: { cookie: '__Host-micelio_session=mock-jwt-999' } })
    expect(await expired.json()).toEqual({ user: null })
    expect(sessionCookie(expired)).toContain('Max-Age=0')
  })

  it('signs out by clearing the cookie', async () => {
    const response = await post('/api/auth/logout', {})
    expect(response.status).toBe(200)
    expect(sessionCookie(response)).toMatch(/^__Host-micelio_session=;.*Max-Age=0/)
  })

  it('treats the cookies of earlier releases as no session, and does not touch them on logout', async () => {
    for (const cookie of ['micelio_session=mock-jwt-101', 'bd_session=mock-jwt-101']) {
      const me = await fetch('/api/auth/me', { headers: { cookie } })
      expect(await me.json()).toEqual({ user: null })
      expect(me.headers.getSetCookie()).toEqual([])
      const out = await fetch('/api/auth/logout', { method: 'POST', headers: { origin, cookie } })
      expect(out.status).toBe(200)
      expect(out.headers.getSetCookie().filter(value => /^(micelio|bd)_session=/.test(value))).toEqual([])
    }
  })

  it('refuses a password that holds the username, the email address or the site name, before the CMS', async () => {
    const site = await (await fetch('/api/site?locale=en')).json() as { name: string }
    mock.requests.length = 0
    for (const [body, why] of [
      [{ username: 'sofia.perez', email: 'otra@example.com', password: 'mi-sofia.perez-1-2' }, 'username'],
      [{ username: 'unnombre', email: 'camila.rojas@example.com', password: 'Camila-Rojas-1234' }, 'email'],
      [{ username: 'unnombre', email: 'otra@example.com', password: `${site.name.toLowerCase()}-es-mi-sitio-1` }, 'site name'],
    ] as const) {
      const response = await post('/api/auth/register', { ...body, acceptPrivacy: true })
      expect([response.status, await errorCode(response)], why).toEqual([400, 'weakPassword'])
    }
    expect(mock.requests.filter(request => request.path === '/api/auth/local/register')).toEqual([])
  })

  it('refuses a common password when registering and when resetting, before the CMS', async () => {
    mock.requests.length = 0
    const register = await post('/api/auth/register', { username: 'nuevo-usuario', email: 'nuevo@example.com', password: 'Qwertyuiop', acceptPrivacy: true })
    expect([register.status, await errorCode(register)]).toEqual([400, 'commonPassword'])
    const reset = await post('/api/auth/reset-password', { code: resetCode(testUsers.reader.username), password: '1234567890', passwordConfirmation: '1234567890' })
    expect([reset.status, await errorCode(reset)]).toEqual([400, 'commonPassword'])
    expect(mock.requests.filter(request => ['/api/auth/local/register', '/api/auth/reset-password'].includes(request.path))).toEqual([])
  })

  it('registers only with valid data and reports taken accounts', async () => {
    const invalid = await post('/api/auth/register', { username: 'ab', email: 'nuevo@example.com', password: 'corta', acceptPrivacy: true })
    expect([invalid.status, await errorCode(invalid)]).toEqual([400, 'invalidInput'])
    const noPrivacy = await post('/api/auth/register', { username: 'nueva', email: 'nueva@example.com', password: 'una-frase-larga', acceptPrivacy: false })
    expect(noPrivacy.status).toBe(400)
    expect(mock.requests).toEqual([])
    const taken = await post('/api/auth/register', { username: 'otra', email: testUsers.reader.email, password: 'una-frase-larga', acceptPrivacy: true })
    expect([taken.status, await errorCode(taken)]).toEqual([409, 'emailTaken'])
    const created = await post('/api/auth/register', { username: 'nueva', email: 'Nueva@Example.com', password: 'una-frase-larga', acceptPrivacy: true, role: 'editor' })
    expect(created.status).toBe(201)
    expect(sessionCookie(created)).toBe('')
    expect(mock.users.find(user => user.username === 'nueva')).toMatchObject({ email: 'nueva@example.com', confirmed: false, role: 'authenticated' })
  })

  it('never tells whether an email exists when recovering a password', async () => {
    const unknown = await post('/api/auth/forgot-password', { email: 'nadie@example.com' })
    const known = await post('/api/auth/forgot-password', { email: testUsers.reader.email })
    expect([unknown.status, await unknown.json()]).toEqual([200, { ok: true }])
    expect([known.status, await known.json()]).toEqual([200, { ok: true }])
    const resent = await post('/api/auth/resend-confirmation', { email: 'nadie@example.com' })
    expect(await resent.json()).toEqual({ ok: true })
    const limited = await post('/api/auth/forgot-password', { email: testUsers.rateLimited.email })
    expect(limited.status).toBe(429)
  })

  it('confirms the email only on the POST, with no session, and refuses a bad or used token before or at the CMS', async () => {
    // Its own account: confirming a seeded one would change other tests
    mock.users.push({ id: 152, username: 'porconfirmar', email: 'porconfirmar@example.com', password: 'por-confirmar-1', confirmed: false, role: 'authenticated' })
    const token = confirmationToken('porconfirmar')
    mock.requests.length = 0
    for (const confirmation of ['nope', token.toUpperCase(), token.slice(1), '']) {
      const malformed = await post('/api/auth/confirm-email', { confirmation })
      expect([malformed.status, await errorCode(malformed)], confirmation).toEqual([400, 'invalidInput'])
    }
    const foreign = await post('/api/auth/confirm-email', { confirmation: token }, { origin: 'https://evil.example' })
    expect(foreign.status).toBe(403)
    expect(mock.requests).toEqual([])

    const confirmed = await post('/api/auth/confirm-email', { confirmation: token })
    expect([confirmed.status, await confirmed.json()]).toEqual([200, { ok: true }])
    expect(sessionCookie(confirmed)).toBe('')
    expect(confirmed.headers.get('cache-control')).toContain('no-store')
    expect(mock.requests.map(request => [request.method, request.path, request.authorization])).toEqual([['POST', '/api/auth/email-confirmation', undefined]])
    expect(mock.users.find(user => user.username === 'porconfirmar')).toMatchObject({ confirmed: true })

    const reused = await post('/api/auth/confirm-email', { confirmation: token })
    expect([reused.status, await errorCode(reused)]).toEqual([400, 'invalidCode'])
    const unknown = await post('/api/auth/confirm-email', { confirmation: 'f'.repeat(40) })
    expect([unknown.status, await errorCode(unknown)]).toEqual([400, 'invalidCode'])
  })

  it('resets the password with a valid code without starting a session', async () => {
    const invalid = await post('/api/auth/reset-password', { code: 'nope', password: 'otra-frase-larga', passwordConfirmation: 'otra-frase-larga' })
    expect([invalid.status, await errorCode(invalid)]).toEqual([400, 'invalidCode'])
    const mismatch = await post('/api/auth/reset-password', { code: resetCode('pendiente'), password: 'otra-frase-larga', passwordConfirmation: 'distinta-frase-1' })
    expect(mismatch.status).toBe(400)
    const reset = await post('/api/auth/reset-password', { code: resetCode('pendiente'), password: 'otra-frase-larga', passwordConfirmation: 'otra-frase-larga' })
    expect(reset.status).toBe(200)
    expect(sessionCookie(reset)).toBe('')
    expect(await reset.text()).not.toContain('mock-jwt')
  })

  describe('change password', () => {
    const OLD = 'cambiable-segura-1'
    const NEW = 'una-frase-larga-y-nueva-2'
    let cookie: string

    beforeEach(async () => {
      mock.users.splice(mock.users.findIndex(user => user.username === 'cambiable') >>> 0, 1)
      mock.users.push({ id: 151, username: 'cambiable', email: 'cambiable@example.com', password: OLD, confirmed: true, role: 'authenticated' })
      cookie = await signIn('cambiable', OLD)
    })

    function change(body: unknown, headers: Record<string, string> = { origin, cookie }): Promise<Response> {
      return fetch('/api/auth/change-password', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
    }
    const changes = () => mock.requests.filter(request => request.path === '/api/auth/change-password')

    it('changes the password with the session, asks the CMS with the person\'s own JWT and renews the cookie', async () => {
      mock.requests.length = 0
      const response = await change({ currentPassword: OLD, password: NEW, passwordConfirmation: NEW })
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(await response.json()).toEqual({ ok: true })
      const request = changes()[0]!
      expect(request.authorization).toBe('Bearer mock-jwt-151')
      expect(request.rawBody).toEqual({ currentPassword: OLD, password: NEW, passwordConfirmation: NEW })
      expect(sessionCookie(response)).toMatch(/^__Host-micelio_session=mock-jwt-151;.*HttpOnly/)
      expect((await post('/api/auth/login', { identifier: 'cambiable', password: NEW })).status).toBe(200)
      const old = await post('/api/auth/login', { identifier: 'cambiable', password: OLD })
      expect([old.status, await errorCode(old)]).toEqual([400, 'invalidCredentials'])
    })

    it('refuses a new password that is common or built from the username, the address or the site, before the CMS', async () => {
      mock.requests.length = 0
      for (const [password, code] of [['Qwertyuiop', 'commonPassword'], ['mi-cambiable-nueva-1', 'weakPassword'], ['cambiable-segura-2', 'weakPassword']] as const) {
        const response = await change({ currentPassword: OLD, password, passwordConfirmation: password })
        expect([response.status, await errorCode(response)], password).toEqual([400, code])
      }
      expect(changes()).toEqual([])
    })

    it('says the current password is wrong without touching the session or the account', async () => {
      const response = await change({ currentPassword: 'no-es-esta-1', password: NEW, passwordConfirmation: NEW })
      expect([response.status, await errorCode(response)]).toEqual([400, 'wrongPassword'])
      expect(sessionCookie(response)).toBe('')
      expect((await post('/api/auth/login', { identifier: 'cambiable', password: OLD })).status).toBe(200)
    })

    it('refuses bad input before calling the CMS', async () => {
      mock.requests.length = 0
      for (const body of [
        { currentPassword: OLD, password: 'corta', passwordConfirmation: 'corta' },
        { currentPassword: OLD, password: NEW, passwordConfirmation: 'otra-frase-larga-3' },
        { currentPassword: OLD, password: OLD, passwordConfirmation: OLD },
        { currentPassword: '', password: NEW, passwordConfirmation: NEW },
        { password: NEW, passwordConfirmation: NEW },
        {},
      ]) {
        const response = await change(body)
        expect([response.status, await errorCode(response)], JSON.stringify(body)).toEqual([400, 'invalidInput'])
      }
      expect(changes()).toEqual([])
    })

    it('needs a session and the site origin, and calls nothing without them', async () => {
      mock.requests.length = 0
      const noSession = await change({ currentPassword: OLD, password: NEW, passwordConfirmation: NEW }, { origin })
      expect([noSession.status, await errorCode(noSession)]).toEqual([401, 'unauthorized'])
      for (const headers of [{ origin: 'https://otro.sitio', cookie }, { cookie }] as Array<Record<string, string>>) {
        const response = await change({ currentPassword: OLD, password: NEW, passwordConfirmation: NEW }, headers)
        expect([response.status, await errorCode(response)]).toEqual([403, 'forbiddenOrigin'])
      }
      expect(changes()).toEqual([])
    })

    it('clears the session when the CMS refuses the token', async () => {
      const response = await change({ currentPassword: OLD, password: NEW, passwordConfirmation: NEW }, { origin, cookie: '__Host-micelio_session=mock-jwt-999' })
      expect([response.status, await errorCode(response)]).toEqual([401, 'unauthorized'])
      expect(sessionCookie(response)).toMatch(/^__Host-micelio_session=;.*Max-Age=0/)
    })
  })

  it('deletes the account only with the right username and password', async () => {
    mock.users.push({ id: 150, username: 'borrable', email: 'borrable@example.com', password: 'borrable-segura-1', confirmed: true, role: 'authenticated' })
    const cookie = await signIn('borrable', 'borrable-segura-1')

    function remove(body: unknown): Promise<Response> {
      return fetch('/api/auth/me', { method: 'DELETE', headers: { 'content-type': 'application/json', origin, cookie }, body: JSON.stringify(body) })
    }

    const wrongPassword = await remove({ username: 'borrable', password: 'no-es-esta-1' })
    expect([wrongPassword.status, await errorCode(wrongPassword)]).toEqual([400, 'wrongPassword'])
    expect(sessionCookie(wrongPassword)).toBe('')
    const wrongUser = await remove({ username: 'lectora', password: 'borrable-segura-1' })
    expect(wrongUser.status).toBe(400)
    expect(mock.users.some(user => user.username === 'borrable')).toBe(true)
    expect(mock.requests.filter(request => request.method === 'DELETE')).toHaveLength(1)

    const deleted = await remove({ username: 'borrable', password: 'borrable-segura-1' })
    expect(deleted.status).toBe(200)
    expect(sessionCookie(deleted)).toContain('Max-Age=0')
    expect(mock.users.some(user => user.username === 'borrable')).toBe(false)
    const strapiDelete = mock.requests.filter(request => request.method === 'DELETE').at(-1)
    expect(strapiDelete).toMatchObject({ path: '/api/users/me', authorization: 'Bearer mock-jwt-150' })
  })

  it('asks for a session before deleting', async () => {
    const response = await fetch('/api/auth/me', { method: 'DELETE', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ username: 'lectora', password: 'x' }) })
    expect([response.status, await errorCode(response)]).toEqual([401, 'unauthorized'])
  })
})

describe('account pages', () => {
  it('are private, noindex and kept out of the sitemap', async () => {
    const response = await fetch('/account/sign-in')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    expect(await response.text()).toMatch(/<meta name="robots" content="noindex, nofollow">/)
    const xml = await (await fetch('/sitemap.xml')).text()
    expect(xml).not.toContain('/account')
  })

  it('sends visitors without a session from /account to the sign-in page', async () => {
    const response = await fetch('/es/account', { redirect: 'manual' })
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/es/account/sign-in?redirect=/es/account')
  })

  it('renders the account page for a signed-in reader', async () => {
    const login = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': SITE_URL },
      body: JSON.stringify({ identifier: testUsers.reader.username, password: testUsers.reader.password }),
    })
    const cookie = login.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_session='))!.split(';')[0]!
    const html = await (await fetch('/account', { headers: { cookie } })).text()
    expect(html).toContain(testUsers.reader.email)
    expect(html).not.toContain('mock-jwt')
  })
})

describe('/api/drafts', () => {
  async function sessionFor(identifier: string, password: string): Promise<string> {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': SITE_URL },
      body: JSON.stringify({ identifier, password }),
    })
    expect(response.status).toBe(200)
    mock.requests.length = 0
    return response.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_session='))!.split(';')[0]!
  }

  it('answers 404 without a session, before calling Strapi', async () => {
    for (const path of ['/api/drafts', '/api/drafts/doc-linux?locale=en']) {
      const response = await fetch(path)
      expect(response.status).toBe(404)
      expect(response.headers.get('cache-control')).toMatch(/^(no-cache|private, no-store)$/)
    }
    expect(mock.requests).toEqual([])
  })

  it('answers 404 to a reader, with the reader JWT and not the API token', async () => {
    const cookie = await sessionFor(testUsers.reader.username, testUsers.reader.password)
    const list = await fetch('/api/drafts', { headers: { cookie } })
    const draft = await fetch('/api/drafts/doc-draft-pihole?locale=es', { headers: { cookie } })
    expect([list.status, draft.status]).toEqual([404, 404])
    expect(list.headers.get('cache-control')).toMatch(/^(no-cache|private, no-store)$/)
    expect(mock.requests.length).toBeGreaterThan(0)
    expect(mock.requests.every(request => request.authorization === 'Bearer mock-jwt-101')).toBe(true)
  })

  it('lists the drafts of every language for an editor, newest edit first', async () => {
    const cookie = await sessionFor(testUsers.editor.username, testUsers.editor.password)
    const response = await fetch('/api/drafts', { headers: { cookie } })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json() as { data: Array<{ documentId: string, locale: string, state: string }>, meta: { count: number } }
    expect(draftListResponseSchema.safeParse(body).error?.issues ?? []).toEqual([])
    expect(body.meta.count).toBe(2)
    expect(body.data.map(draft => [draft.documentId, draft.locale, draft.state])).toEqual([
      ['doc-draft-pihole', 'es', 'never-published'],
      ['doc-linux', 'en', 'modified'],
    ])
    expect(mock.requests).toMatchObject([{ path: '/api/articles/drafts', authorization: 'Bearer mock-jwt-102' }])
  })

  it('returns a draft with the article populate and its published version', async () => {
    const cookie = await sessionFor(testUsers.editor.username, testUsers.editor.password)
    const response = await fetch('/api/drafts/doc-linux?locale=en', { headers: { cookie } })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json() as { article: { title: string, blocks: unknown[] }, published: { slug: string } | null }
    expect(draftArticleResponseSchema.safeParse(body).error?.issues ?? []).toEqual([])
    expect(body.article.title).toBe('Linux Server Hardening Guide, second edition')
    expect(body.article.blocks).toHaveLength(1)
    expect(body.published).toMatchObject({ slug: 'linux-server-hardening-guide' })

    const draftRequest = mock.requests.find(request => request.query.status === 'draft')
    expect(draftRequest).toMatchObject({ path: '/api/articles/doc-linux', authorization: 'Bearer mock-jwt-102' })
    expect(draftRequest?.query.locale).toBe('en')
    expect(getNestedValue(draftRequest?.query, ['populate', 'blocks', 'on', 'shared.media', 'populate', 'credit'])).toBe('true')
    expect(getNestedValue(draftRequest?.query, ['populate', 'references'])).toBe('true')
    const publishedRequest = mock.requests.find(request => request.query.status === 'published')
    expect(publishedRequest?.authorization).toBe('Bearer mock-jwt-102')
  })

  it('marks a never published draft and answers 404 to an unknown one', async () => {
    const cookie = await sessionFor(testUsers.editor.username, testUsers.editor.password)
    const draft = await $fetch<{ article: { slug: string }, published: unknown }>('/api/drafts/doc-draft-pihole', { query: { locale: 'es' }, headers: { cookie } })
    expect(draftArticleResponseSchema.safeParse(draft).error?.issues ?? []).toEqual([])
    expect(draft).toMatchObject({ article: { slug: 'pi-hole-raspberry-pi' }, published: null })
    const missing = await fetch('/api/drafts/doc-nope?locale=es', { headers: { cookie } })
    expect(missing.status).toBe(404)
  })

  it('keeps drafts out of the sitemap, the feeds and the search', async () => {
    const pages = await Promise.all(['/sitemap.xml', '/feed.xml', '/es/feed.xml', '/feed/linux.xml', '/feed/privacidad.xml'].map(async path => (await fetch(path)).text()))
    const searches = await Promise.all([
      $fetch('/api/search', { query: { q: 'pi-hole', locale: 'es', content: '1' } }),
      $fetch('/api/search', { query: { q: 'second edition', locale: 'en', content: '1' } }),
    ])
    const output = [...pages, JSON.stringify(searches)].join('\n')
    for (const leak of ['pi-hole-raspberry-pi', 'Pi-hole en una Raspberry Pi', 'second edition']) {
      expect(output).not.toContain(leak)
    }
    const articleRequests = mock.requests.filter(request => request.path.startsWith('/api/articles'))
    expect(articleRequests.length).toBeGreaterThan(0)
    expect(articleRequests.every(request => request.query.status === undefined || request.query.status === 'published')).toBe(true)
  })
})

describe('error answers outside /api/', () => {
  it('answers the error of a page without the query of its address, as JSON and as a page', async () => {
    const secret = 'secret-code-992'
    const json = await fetch(`/no-such-page-992?code=${secret}`, { headers: { accept: 'application/json' } })
    expect(json.status).toBe(404)
    const body = await json.text()
    expect(body).not.toContain(secret)
    const url = new URL((JSON.parse(body) as { url: string }).url)
    expect(url.pathname + url.search).toBe('/no-such-page-992')
    const page = await fetch(`/no-such-page-992?code=${secret}`, { headers: { accept: 'text/html' } })
    expect(page.status).toBe(404)
    const html = await page.text()
    expect(html).toContain('myc-error-page')
    expect(html).not.toContain(secret)
  })

  it('answers a path no page matches without its query in any member, as JSON and as a page', async () => {
    const secret = 'secret-code-992-router'
    for (const accept of ['application/json', 'text/html']) {
      const response = await fetch(`/no/such-page-992?code=${secret}`, { headers: { accept } })
      expect(response.status, accept).toBe(404)
      expect(response.statusText, accept).not.toContain(secret)
      for (const [name, value] of response.headers) expect(value, `${accept} ${name}`).not.toContain(secret)
      const body = await response.text()
      // The router's 404 names the path in its message: the path stays, its query goes
      if (accept === 'application/json') expect(body).toContain('Page not found: /no/such-page-992"')
      expect(body, accept).not.toContain(secret)
    }
  })
})

describe('the preview of the admin (ADR 0019)', () => {
  const FRAME_ANCESTORS_NONE = 'frame-ancestors \'none\''
  const noRedirect = { redirect: 'manual' } as const

  /** Opens `/_preview` with a fresh token and returns the response and the grant cookie it sets. */
  async function openPreview(binding: Parameters<typeof mock.preview.issue>[0], suffix = ''): Promise<{ response: Response, cookie: string }> {
    const token = mock.preview.issue(binding)
    const response = await fetch(`/_preview?token=${token}${suffix}`, noRedirect)
    const cookie = response.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_preview='))?.split(';')[0] ?? ''
    return { response, cookie }
  }

  it('sets the grant cookie and redirects to the draft route without the token', async () => {
    const token = mock.preview.issue({ documentId: 'doc-linux', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    const response = await fetch(`/_preview?token=${token}`, noRedirect)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/drafts/doc-linux?locale=en')
    expect(response.headers.get('location')).not.toContain(token)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    const cookie = response.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_preview='))!
    expect(cookie).toMatch(/; Path=\/(;|$)/)
    expect(cookie).not.toMatch(/Domain=/i)
    for (const attribute of ['HttpOnly', 'Secure', 'SameSite=None', 'Partitioned']) expect(cookie, attribute).toContain(attribute)
    expect(Number(/Max-Age=(\d+)/i.exec(cookie)?.[1])).toBeGreaterThan(800)
    expect(Number(/Max-Age=(\d+)/i.exec(cookie)?.[1])).toBeLessThanOrEqual(900)
    expect(cookie).not.toContain(token)
    // The frontend's own API token, and nothing else, exchanged the token
    expect(mock.preview.calls).toMatchObject([{ kind: 'exchange', authorization: 'Bearer test-api-token', token }])
  })

  it('redirects a page to the page draft route, in Spanish with its prefix, and keeps the mode', async () => {
    expect((await openPreview({ kind: 'page', documentId: 'doc-page-draft', locale: 'en', adminOrigin: ADMIN_ORIGIN })).response.headers.get('location')).toBe('/drafts/pages/doc-page-draft?locale=en')
    expect((await openPreview({ documentId: 'doc-draft-pihole', locale: 'es', adminOrigin: ADMIN_ORIGIN })).response.headers.get('location')).toBe('/es/drafts/doc-draft-pihole?locale=es')
    expect((await openPreview({ documentId: 'doc-linux', locale: 'en', adminOrigin: ADMIN_ORIGIN }, '&mode=static')).response.headers.get('location')).toBe('/drafts/doc-linux?locale=en&mode=static')
  })

  it('answers the same 404 to a used, unknown, altered, missing or repeated token, never a 403', async () => {
    const token = mock.preview.issue({ documentId: 'doc-linux', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    expect((await fetch(`/_preview?token=${token}`, noRedirect)).status).toBe(303)
    const attempts = [`token=${token}`, 'token=never-issued', `token=${token}x`, 'token=', '', `token=${token}&token=${token}`, `token=${'a'.repeat(300)}`]
    for (const query of attempts) {
      const response = await fetch(`/_preview?${query}`, noRedirect)
      expect(response.status, query).toBe(404)
      expect(response.headers.getSetCookie().filter(value => value.startsWith('__Host-micelio_preview='))).toEqual([])
      expect(response.headers.get('cache-control')).toMatch(/^(no-cache|private, no-store)$/)
    }
  })

  it('answers 404 to a grant for another admin origin or a content type it cannot show', async () => {
    expect((await openPreview({ documentId: 'doc-linux', locale: 'en', adminOrigin: 'https://evil.test' })).response.status).toBe(404)
    const token = mock.preview.issue({ documentId: 'doc-linux', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    mock.preview.state.permission = false
    const refused = await fetch(`/_preview?token=${token}`, noRedirect)
    expect(refused.status).toBe(404)
  })

  it('does not call the CMS for a request with no token', async () => {
    expect((await fetch('/_preview', noRedirect)).status).toBe(404)
    expect(mock.preview.calls).toEqual([])
  })

  it('shows the article draft to the grant and says who may frame it', async () => {
    const { cookie } = await openPreview({ documentId: 'doc-linux', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    mock.preview.calls.length = 0
    const response = await fetch('/api/drafts/doc-linux?locale=en', { headers: { cookie } })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json() as { article: { title: string }, published: unknown, preview: { adminOrigin: string } }
    expect(draftArticleResponseSchema.safeParse(body).error?.issues ?? []).toEqual([])
    expect(body).toMatchObject({ article: { title: 'Linux Server Hardening Guide, second edition' }, published: null, preview: { adminOrigin: ADMIN_ORIGIN } })
    // The API token and the grant, from the cookie; the editor session and its JWT are not involved
    expect(mock.preview.calls).toMatchObject([{ kind: 'draft', authorization: 'Bearer test-api-token', grant: cookie.split('=')[1] }])
    expect(JSON.stringify(body)).not.toContain(cookie.split('=')[1]!)
  })

  it('shows the page draft to the grant, with the sections of the page', async () => {
    const { cookie } = await openPreview({ kind: 'page', documentId: 'doc-page-draft', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    const response = await fetch('/api/drafts/pages/doc-page-draft?locale=en', { headers: { cookie } })
    expect(response.status).toBe(200)
    const body = await response.json() as { page: { title: string, sections: unknown[] }, updatedAt: string, preview: { adminOrigin: string } }
    expect(draftPageResponseSchema.safeParse(body).error?.issues ?? []).toEqual([])
    expect(body.page.title).toBe('Field Notes, draft')
    expect(body.page.sections.length).toBeGreaterThan(1)
    expect(body).toMatchObject({ updatedAt: '2026-10-24T09:30:00.000Z', preview: { adminOrigin: ADMIN_ORIGIN } })
  })

  it('shows the page draft to an editor session, with the editor JWT and no grant', async () => {
    const login = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': SITE_URL },
      body: JSON.stringify({ identifier: testUsers.editor.username, password: testUsers.editor.password }),
    })
    const cookie = login.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_session='))!.split(';')[0]!
    mock.requests.length = 0
    mock.preview.calls.length = 0
    const response = await fetch('/api/drafts/pages/doc-page-draft?locale=en', { headers: { cookie } })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json() as { page: { title: string }, updatedAt: string, preview?: unknown }
    expect(draftPageResponseSchema.safeParse(body).error?.issues ?? []).toEqual([])
    expect(body.page.title).toBe('Field Notes, draft')
    expect(body.preview).toBeUndefined()
    const draftRequest = mock.requests.find(request => request.path === '/api/pages/doc-page-draft')
    expect(draftRequest).toMatchObject({ authorization: 'Bearer mock-jwt-102' })
    expect(draftRequest?.query.status).toBe('draft')
    expect(mock.preview.calls).toEqual([])
    expect((await fetch('/api/drafts/pages/doc-nope?locale=en', { headers: { cookie } })).status).toBe(404)
  })

  it('answers 404 to a reader asking for a page draft', async () => {
    const login = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': SITE_URL },
      body: JSON.stringify({ identifier: testUsers.reader.username, password: testUsers.reader.password }),
    })
    const cookie = login.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_session='))!.split(';')[0]!
    expect((await fetch('/api/drafts/pages/doc-page-draft?locale=en', { headers: { cookie } })).status).toBe(404)
  })

  it('rate limits the token exchange by address bucket, so an IPv6 /64 cannot rotate past it', async () => {
    const from = (address: string) => fetch('/_preview?token=never-issued', { ...noRedirect, headers: { 'x-forwarded-for': address } })
    for (let i = 0; i < 30; i++) expect((await from(`2001:db8:99:1::${i + 1}`)).status).toBe(404)
    const sameNetwork = await from('2001:db8:99:1:ffff::1')
    expect(sameNetwork.status).toBe(429)
    expect(sameNetwork.headers.get('retry-after')).toBeTruthy()
    expect((await from('2001:db8:99:2::1')).status).toBe(404)
  })

  it('keeps the token out of every refusal of /_preview, as JSON and as a page', async () => {
    /** Asks once as JSON and once as a page, from one address, and checks the status and that no body or header holds the token. */
    async function refusals(token: string, address: string, status: number): Promise<void> {
      for (const accept of ['application/json', 'text/html']) {
        const response = await fetch(`/_preview?token=${token}`, { ...noRedirect, headers: { 'accept': accept, 'x-forwarded-for': address } })
        expect(response.status, accept).toBe(status)
        expect(await response.text(), accept).not.toContain(token)
        for (const [name, value] of response.headers) expect(value, `${accept} ${name}`).not.toContain(token)
      }
    }
    const used = mock.preview.issue({ documentId: 'doc-linux', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    expect((await fetch(`/_preview?token=${used}`, { ...noRedirect, headers: { 'x-forwarded-for': '2001:db8:99:3::1' } })).status).toBe(303)
    await refusals(used, '2001:db8:99:3::1', 404)
    await refusals('never-issued-token-992', '2001:db8:99:3::1', 404)
    // A bucket of its own, filled to its limit, so the token is refused by the rate limit before any exchange
    for (let i = 0; i < 30; i++) expect((await fetch('/_preview?token=never-issued', { ...noRedirect, headers: { 'x-forwarded-for': `2001:db8:99:4::${i + 1}` } })).status).toBe(404)
    await refusals(mock.preview.issue({ documentId: 'doc-linux', locale: 'en', adminOrigin: ADMIN_ORIGIN }), '2001:db8:99:4::ff', 429)
  })

  it('answers the same 404 to a grant for another document, an ended grant and a made up one, and 404 to a page draft without a session', async () => {
    const { cookie } = await openPreview({ documentId: 'doc-linux', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    expect((await fetch('/api/drafts/doc-draft-pihole?locale=es', { headers: { cookie } })).status).toBe(404)
    expect((await fetch('/api/drafts/doc-linux?locale=en', { headers: { cookie: '__Host-micelio_preview=made-up-grant' } })).status).toBe(404)
    mock.preview.expireGrants()
    expect((await fetch('/api/drafts/doc-linux?locale=en', { headers: { cookie } })).status).toBe(404)
    mock.requests.length = 0
    expect((await fetch('/api/drafts/pages/doc-page-draft')).status).toBe(404)
    expect(mock.requests).toEqual([])
  })

  it('does not take a grant for a session: the editor routes still need the editor', async () => {
    const { cookie } = await openPreview({ documentId: 'doc-linux', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    for (const path of ['/api/drafts', '/api/drafts/doc-draft-pihole?locale=es']) {
      expect((await fetch(path, { headers: { cookie } })).status, path).toBe(404)
    }
  })

  it('frames the draft page for the admin origin and nothing else', async () => {
    const { cookie } = await openPreview({ documentId: 'doc-linux', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    const framed = await fetch('/drafts/doc-linux?locale=en', { headers: { cookie } })
    expect(framed.status).toBe(200)
    expect(await framed.text()).toContain('Linux Server Hardening Guide, second edition')
    const policy = framed.headers.get('content-security-policy') ?? ''
    expect(policy).toContain(`frame-ancestors ${ADMIN_ORIGIN};`)
    expect(policy).not.toContain(FRAME_ANCESTORS_NONE)
    expect(framed.headers.get('x-frame-options')).toBeNull()
    // The rest of the policy is a page's own
    expect(policy).toContain('base-uri \'none\'')
    expect(policy).toContain('object-src \'none\'')
    expect(framed.headers.get('cache-control')).toBe('private, no-store')
    expect(framed.headers.get('x-robots-tag')).toBe('noindex, nofollow')
  })

  it('frames the page draft the same way', async () => {
    const { cookie } = await openPreview({ kind: 'page', documentId: 'doc-page-draft', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    const framed = await fetch('/drafts/pages/doc-page-draft?locale=en', { headers: { cookie } })
    expect(framed.status).toBe(200)
    expect(await framed.text()).toContain('Field Notes, draft')
    expect(framed.headers.get('content-security-policy')).toContain(`frame-ancestors ${ADMIN_ORIGIN};`)
    expect(framed.headers.get('x-frame-options')).toBeNull()
  })

  it('keeps \'none\' and DENY on the draft route without a grant, with a refused grant and on its errors', async () => {
    const { cookie } = await openPreview({ documentId: 'doc-linux', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    const responses = [
      await fetch('/drafts/doc-linux?locale=en'),
      await fetch('/drafts/doc-linux?locale=en', { headers: { cookie: '__Host-micelio_preview=made-up-grant' } }),
      await fetch('/drafts/doc-draft-pihole?locale=es', { headers: { cookie } }),
      await fetch('/drafts/pages/doc-page-draft', { headers: { cookie } }),
      await fetch('/_preview?token=never-issued'),
      await fetch('/_preview'),
    ]
    for (const response of responses) {
      expect(response.status).toBe(404)
      expect(response.headers.get('content-security-policy') ?? '').toContain(FRAME_ANCESTORS_NONE)
      expect(response.headers.get('content-security-policy') ?? '').not.toContain(ADMIN_ORIGIN)
      expect(response.headers.get('x-frame-options')).toBe('DENY')
    }
  })

  it('leaves every public page byte for byte as it was: \'none\' and DENY, no preview code, no admin origin', async () => {
    for (const path of ['/', '/blog', '/es/blog', '/about', '/privacy', '/showcase', '/blog/linux-server-hardening-guide']) {
      const response = await fetch(path)
      const html = await response.text()
      expect(response.headers.get('content-security-policy') ?? '', path).toContain(FRAME_ANCESTORS_NONE)
      expect(response.headers.get('x-frame-options'), path).toBe('DENY')
      for (const trace of [ADMIN_ORIGIN, 'preview-grant', 'previewAdminOrigin', 'micelio_preview']) expect(html, `${path} ${trace}`).not.toContain(trace)
    }
    expect(mock.preview.calls).toEqual([])
  })

  it('keeps the preview routes out of the sitemap, the feeds and the robots file', async () => {
    const output = (await Promise.all(['/sitemap.xml', '/feed.xml', '/robots.txt'].map(async path => (await fetch(path)).text()))).join('\n')
    for (const trace of ['/_preview', 'doc-page-draft', 'field-notes-draft']) expect(output).not.toContain(trace)
  })

  it('leaves the islands on their static alternative in the static mode, and loads them in the dynamic one', async () => {
    const { cookie } = await openPreview({ kind: 'page', documentId: 'doc-page-draft', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    const dynamic = await (await fetch('/drafts/pages/doc-page-draft?locale=en', { headers: { cookie } })).text()
    const staticMode = await (await fetch('/drafts/pages/doc-page-draft?locale=en&mode=static', { headers: { cookie } })).text()
    for (const html of [dynamic, staticMode]) expect(html).toContain('<micelio-scene')
    expect(dynamic).toMatch(/<script[^>]*id="micelio-island-scene"/)
    expect(dynamic).toMatch(/<script[^>]*src="[^"]*\/_islands\/[^"]*loader[^"]*"/)
    expect(staticMode).not.toMatch(/<script[^>]*id="micelio-island-/)
    expect(staticMode).not.toMatch(/<script[^>]*src="[^"]*\/_islands\//)
  })

  // The weight of a block is the difference between two renders of the draft; the payload writes each shared object once, where it first meets it,
  // so the order of its keys (the order the data calls finished) changed the length of the page between two renders (bogd3v/micelio#980)
  it('writes the keys of the payload of a draft in order, so two renders of one draft have the same length', async () => {
    const { cookie } = await openPreview({ kind: 'page', documentId: 'doc-page-draft', locale: 'en', adminOrigin: ADMIN_ORIGIN })
    const html = await (await fetch('/drafts/pages/doc-page-draft?locale=en&mode=static', { headers: { cookie } })).text()
    const payload = JSON.parse(/id="__NUXT_DATA__">(.*?)<\/script>/s.exec(html)![1]!) as unknown[]
    // `data` is a ShallowReactive wrapper, `["ShallowReactive", <index of the record>]`
    const wrapper = payload[(payload[1] as { data: number }).data] as [string, number]
    const data = payload[wrapper[1]] as Record<string, number>
    expect(Object.keys(data).length).toBeGreaterThan(1)
    expect(Object.keys(data)).toEqual(Object.keys(data).toSorted())
  })
})

describe('the weight of a draft (bogd3v/micelio#730)', () => {
  const PAGE = 'api%3A%3Apage.page/doc-page-draft'
  const ARTICLE = 'api::article.article/doc-linux'

  /** Opens `/_preview` with a fresh token and returns the grant cookie. */
  async function grantFor(binding: Omit<Parameters<typeof mock.preview.issue>[0], 'adminOrigin'>): Promise<string> {
    const response = await fetch(`/_preview?token=${mock.preview.issue({ locale: 'en', ...binding, adminOrigin: ADMIN_ORIGIN })}`, { redirect: 'manual', headers: visitor() })
    return response.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_preview='))!.split(';')[0]!
  }

  const pageGrant = () => grantFor({ kind: 'page', documentId: 'doc-page-draft' })

  // Each call comes from an address of its own, so the rate limit of one test does not reach the next
  let visitors = 0
  const visitor = (): Record<string, string> => ({ 'x-forwarded-for': `2001:db8:97:${++visitors}::1` })

  async function weigh(path: string, cookie: string, query = ''): Promise<{ response: Response, report?: WeightReport }> {
    const response = await fetch(`/api/preview/${path}/weight${query}`, { headers: { cookie, ...visitor() } })
    if (response.status !== 200) return { response }
    const body: unknown = await response.json()
    expect(weightReportResponseSchema.safeParse(body).error?.issues ?? []).toEqual([])
    return { response, report: (body as { data: WeightReport }).data }
  }

  /** What `npm run perf` does for a page, over a real socket: the bytes as the server sends them with `Accept-Encoding: br, gzip`. */
  async function sentOverHttp(url: string, cookie?: string): Promise<{ sent: number, text: string }> {
    return new Promise((resolve, reject) => {
      httpRequest(url, { headers: { 'accept-encoding': 'br, gzip', ...(cookie && { cookie }) } }, (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => {
          const raw = Buffer.concat(chunks)
          const encoding = res.headers['content-encoding']
          const body = encoding === 'br' ? brotliDecompressSync(raw) : encoding === 'gzip' ? gunzipSync(raw) : raw
          resolve({ sent: raw.length, text: body.toString('utf8') })
        })
        res.on('error', reject)
      }).on('error', reject).end()
    })
  }

  it('measures the page draft in both modes, one entry per section, and keeps the on-demand script out of the total', async () => {
    const cookie = await pageGrant()
    const { response, report } = await weigh(PAGE, cookie, '?locale=en')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    const sections = (await (await fetch('/api/drafts/pages/doc-page-draft?locale=en', { headers: { cookie } })).json() as { page: { sections: Array<{ __component: string }> } }).page.sections
    expect(report!.mode).toBe('dynamic')
    expect(report!.blocks.map(block => block.id)).toEqual(sections.map(section => section.__component.replace(/^(?:section|shared)\./, '')))
    expect(report!.blocks.length).toBeGreaterThan(5)
    for (const part of ['htmlKb', 'cssKb', 'jsKb', 'fontKb', 'imagesKb'] as const) expect(report![part], part).toBeGreaterThan(0)
    // The sum of the parts is the total, within the rounding of five numbers to a tenth
    expect(Math.abs(report!.totalKb - (report!.htmlKb + report!.cssKb + report!.jsKb + report!.fontKb + report!.imagesKb))).toBeLessThan(0.3)
    // The tabs, the lightbox of the gallery and the scene are the three islands of the page: their scripts are on demand and each belongs to its block alone
    expect(report!.onDemandKb).toBeGreaterThan(100)
    expect(report!.blocks.filter(block => block.onDemandKb > 0).map(block => block.id)).toEqual(['tabs', 'gallery', 'scene'])
    expect(report!.blocks.find(block => block.id === 'scene')!.onDemandKb).toBeGreaterThan(100)
    for (const id of ['tabs', 'gallery']) expect(report!.blocks.find(block => block.id === id)!.onDemandKb, id).toBeLessThan(5)
    expect(report!.blocks.reduce((sum, block) => sum + block.onDemandKb, 0)).toBeCloseTo(report!.onDemandKb, 0)
    expect(report!.totalKb).toBeLessThan(report!.totalKb + report!.onDemandKb)
    for (const block of report!.blocks) expect(block.kb, block.id).toBeGreaterThanOrEqual(0)
    // At least the markup of each block is attributed to it
    expect(report!.blocks.some(block => block.kb > 0)).toBe(true)

    const staticMode = (await weigh(PAGE, cookie, '?locale=en&mode=static')).report!
    expect(staticMode.mode).toBe('static')
    expect(staticMode.onDemandKb).toBe(0)
    expect(staticMode.blocks.map(block => block.id)).toEqual(report!.blocks.map(block => block.id))
    // No island declaration and no loader: the static mode sends less script than the dynamic one
    expect(staticMode.jsKb).toBeLessThan(report!.jsKb)
  })

  /** `measureWeight` of `scripts/perf/measure.mjs` for a URL: the columns `npm run perf` reports, in kilobytes, from the bytes as sent. */
  async function measuredAsCi(url: string): Promise<Record<'htmlKb' | 'cssKb' | 'jsKb' | 'fontKb', number>> {
    const page = await sentOverHttp(url)
    const { scripts, stylesheets, fonts } = declaredAssets(page.text, url)
    const total = async (urls: Iterable<string>) => (await Promise.all([...urls].map(asset => sentOverHttp(asset)))).reduce(
      (sum, asset) => ({ sent: sum.sent + asset.sent, texts: [...sum.texts, asset.text] }),
      { sent: 0, texts: [] as string[] },
    )
    const js = await total(scripts)
    const css = await total(stylesheets)
    ;[...stylesheets].forEach((cssUrl, index) => {
      for (const font of fontsOf(css.texts[index]!, cssUrl)) fonts.add(font)
    })
    const font = await total(fonts)
    return { htmlKb: weightKb(page.sent), cssKb: weightKb(css.sent), jsKb: weightKb(js.sent), fontKb: weightKb(font.sent) }
  }

  // The draft is an edit of the showcase page. Published as `/showcase` it is a page of the app; set as the home page it is `/`, a route of its own whose script differs
  it.each([
    ['a page published at its own path', '/showcase', null],
    ['the page set as the home page', '/', { en: 'showcase' }],
  ])('weighs %s as npm run perf measures it, within 2 % on every column', async (_, path, home) => {
    const cookie = await pageGrant()
    const saved = { slug: draftPage.slug, updatedAt: draftPage.updatedAt }
    try {
      draftPage.slug = 'showcase'
      draftPage.updatedAt = `2026-10-25T12:0${path === '/' ? 1 : 0}:00.000Z`
      mock.homePage.value = home
      const { report } = await weigh(PAGE, cookie, '?locale=en')
      const expected = await measuredAsCi(new URL(path, useTestContext().url).href)
      for (const name of ['htmlKb', 'cssKb', 'jsKb', 'fontKb'] as const) {
        expect(Math.abs(report![name] - expected[name]) / expected[name], `${name}: ${report![name]} against ${expected[name]}`).toBeLessThan(0.02)
      }
    } finally {
      Object.assign(draftPage, saved)
      mock.homePage.value = null
    }
  })

  it('measures the draft route alone when the page is not published at its path', async () => {
    const cookie = await pageGrant()
    expect((await fetch('/field-notes-draft')).status).toBe(404)
    const { report } = await weigh(PAGE, cookie, '?locale=en')
    const url = new URL('/drafts/pages/doc-page-draft?locale=en', useTestContext().url).href
    const page = await sentOverHttp(url, cookie)
    // The page the admin's frame receives carries the origin that may frame it in its payload; the render of the report is made in process from the draft the
    // route kept and carries none, as a published page has none (ADR 0019, amendment of 2026-10-25), so it is that much lighter and never heavier
    expect(page.text).toContain(new URL(ADMIN_ORIGIN).host)
    const difference = weightKb(page.sent) - report!.htmlKb
    expect(difference, `${report!.htmlKb} KB against ${weightKb(page.sent)} KB`).toBeGreaterThanOrEqual(0)
    expect(difference).toBeLessThanOrEqual(0.2)
    // The scripts the draft route declares and nothing of another route
    const { scripts } = declaredAssets(page.text, url)
    const sent = (await Promise.all([...scripts].map(script => sentOverHttp(script)))).reduce((sum, script) => sum + script.sent, 0)
    expect(report!.jsKb).toBe(weightKb(sent))
  })

  it('measures an article draft too, and a bare unencoded content type', async () => {
    const cookie = await grantFor({ documentId: 'doc-linux' })
    const { report } = await weigh(ARTICLE, cookie)
    expect(report!.blocks.map(block => block.id)).toEqual(['rich-text'])
    expect(report!.totalKb).toBeGreaterThan(0)
  })

  it('leaves out the block it is asked to, only for a grant', async () => {
    const cookie = await pageGrant()
    const count = async (query: string, headers: Record<string, string>) => ((await (await fetch(`/api/drafts/pages/doc-page-draft${query}`, { headers })).json()) as { page: { sections: unknown[] } }).page.sections.length
    const all = await count('?locale=en', { cookie })
    expect(await count('?locale=en&without=0', { cookie })).toBe(all - 1)
    expect(await count(`?locale=en&without=${all - 1}`, { cookie })).toBe(all - 1)
    // A position past the zone, or not a number, leaves everything in
    for (const without of ['999', '-1', 'x', '']) expect(await count(`?locale=en&without=${without}`, { cookie }), without).toBe(all)
    const login = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': SITE_URL },
      body: JSON.stringify({ identifier: testUsers.editor.username, password: testUsers.editor.password }),
    })
    const session = login.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_session='))!.split(';')[0]!
    expect(await count('?locale=en&without=0', { cookie: session })).toBe(all)
  })

  it('keeps a report 5 minutes per version of the draft and measures again once the draft is saved', async () => {
    const cookie = await pageGrant()
    mock.preview.calls.length = 0
    const first = (await weigh(PAGE, cookie, '?locale=es')).report!
    const rendered = mock.preview.calls.filter(call => call.kind === 'draft').length
    // The CMS is asked for the draft once for the whole report: the renders read the copy the route kept (ADR 0019, amendment of 2026-10-25)
    expect(rendered).toBe(1)
    mock.preview.calls.length = 0
    expect((await weigh(PAGE, cookie, '?locale=es')).report).toEqual(first)
    expect(mock.preview.calls.filter(call => call.kind === 'draft')).toHaveLength(1)
    const saved = draftPage.updatedAt
    try {
      draftPage.updatedAt = '2026-10-25T10:00:00.000Z'
      mock.preview.calls.length = 0
      await weigh(PAGE, cookie, '?locale=es')
      expect(mock.preview.calls.filter(call => call.kind === 'draft')).toHaveLength(1)
    } finally {
      draftPage.updatedAt = saved
    }
  })

  it('shares a report in progress between the requests that ask for it', async () => {
    const cookie = await pageGrant()
    const saved = draftPage.updatedAt
    try {
      draftPage.updatedAt = '2026-10-25T11:00:00.000Z'
      mock.preview.calls.length = 0
      const [first, second] = await Promise.all([weigh(PAGE, cookie, '?locale=en'), weigh(PAGE, cookie, '?locale=en')])
      expect(second.report).toEqual(first.report)
      // One read for each request and nothing for the renders: the second request rendered nothing
      expect(mock.preview.calls.filter(call => call.kind === 'draft')).toHaveLength(2)
    } finally {
      draftPage.updatedAt = saved
    }
  })

  it('answers within 3 seconds for a page of ten blocks', async () => {
    const cookie = await pageGrant()
    // A locale and mode no test above asked for, so nothing is cached
    const started = performance.now()
    const { report } = await weigh(PAGE, cookie, '?locale=es&mode=static')
    const seconds = (performance.now() - started) / 1000
    expect(report!.blocks.length).toBeGreaterThanOrEqual(10)
    expect(seconds).toBeLessThan(3)
  })

  describe('with a system grant (ADR 0019, amendment of 2026-10-25, bogd3v/micelio#746)', () => {
    const SYSTEM_HEADER = 'x-micelio-preview-grant'
    const FRAME_ANCESTORS_NONE = 'frame-ancestors \'none\''

    /** A system grant for the draft page or article as it is now, minted the way the plugin does at publish: bound to its `updatedAt`. */
    function systemGrantFor(binding: { kind: 'article' | 'page', documentId: string, locale?: string }, version?: string): string {
      const locale = binding.locale ?? 'en'
      const current = binding.kind === 'page' ? draftPage.updatedAt : draftArticles.find(article => article.documentId === binding.documentId && article.locale === locale)!.updatedAt
      return mock.preview.issueSystem({ ...binding, locale, version: version ?? current })
    }

    const pageSystemGrant = (version?: string) => systemGrantFor({ kind: 'page', documentId: 'doc-page-draft' }, version)

    async function weighWithSystem(grant: string, path = PAGE, query = '?locale=en', headers: Record<string, string> = {}): Promise<Response> {
      return fetch(`/api/preview/${path}/weight${query}`, { headers: { [SYSTEM_HEADER]: grant, ...visitor(), ...headers } })
    }

    // The three hops through the real routes with no cookie: the weight route, the draft page with its `editor` middleware, and the draft API route.
    // This is the pin of the mechanism that rests on `__unenv__`, an internal of Nitro 2 (ADR 0019, amendment): a Nitro major re-runs it before it merges
    it('measures a page of ten blocks whole with one system grant, asking the CMS once and sending no cookie', async () => {
      const grant = pageSystemGrant()
      mock.preview.calls.length = 0
      const response = await weighWithSystem(grant, PAGE, '?locale=en&mode=static')
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(response.headers.get('set-cookie')).toBeNull()
      expect(response.headers.get('content-security-policy') ?? '').toContain(FRAME_ANCESTORS_NONE)
      expect(response.headers.get('x-frame-options')).toBe('DENY')
      const body: unknown = await response.json()
      expect(weightReportResponseSchema.safeParse(body).error?.issues ?? []).toEqual([])
      const report = (body as { data: WeightReport }).data
      expect(report.blocks.length).toBeGreaterThanOrEqual(10)
      expect(report.totalKb).toBeGreaterThan(0)
      expect(mock.preview.calls).toMatchObject([{ kind: 'draft', authorization: 'Bearer test-api-token', grant }])
      expect(JSON.stringify(body)).not.toContain(grant)
    })

    it('measures the same as the editor\'s grant does, so there is one way to measure', async () => {
      const saved = draftPage.updatedAt
      try {
        // A version of its own for each report, so neither is the other's cached copy
        draftPage.updatedAt = '2026-10-26T08:00:00.000Z'
        const system = (await (await weighWithSystem(pageSystemGrant(), PAGE, '?locale=en&mode=static')).json() as { data: WeightReport }).data
        draftPage.updatedAt = '2026-10-26T08:01:00.000Z'
        const editors = (await weigh(PAGE, await pageGrant(), '?locale=en&mode=static')).report!
        expect(system.blocks.length).toBeGreaterThanOrEqual(10)
        expect(system).toEqual(editors)
      } finally {
        draftPage.updatedAt = saved
      }
    })

    it('measures an article with a system grant', async () => {
      const response = await weighWithSystem(systemGrantFor({ kind: 'article', documentId: 'doc-linux' }), ARTICLE, '')
      expect(response.status).toBe(200)
      expect(((await response.json()) as { data: WeightReport }).data.blocks.map(block => block.id)).toEqual(['rich-text'])
    })

    it('spends the grant on its one use: a second request with it is the same 404', async () => {
      const grant = pageSystemGrant()
      expect((await weighWithSystem(grant, PAGE, '?locale=en&mode=static')).status).toBe(200)
      expect((await weighWithSystem(grant, PAGE, '?locale=en&mode=static')).status).toBe(404)
    })

    it('refuses a grant that was minted for another version or another document, that ended, or that nobody minted, with the same 404', async () => {
      const refused = [
        await weighWithSystem(pageSystemGrant('2026-01-01T00:00:00.000Z'), PAGE, '?locale=es'),
        await weighWithSystem(systemGrantFor({ kind: 'page', documentId: 'doc-other' }), PAGE, '?locale=es'),
        await weighWithSystem('never-minted', PAGE, '?locale=es'),
        await weighWithSystem('x'.repeat(300), PAGE, '?locale=es'),
      ]
      const ended = pageSystemGrant()
      mock.preview.expireGrants()
      refused.push(await weighWithSystem(ended, PAGE, '?locale=es'))
      for (const response of refused) {
        expect(response.status).toBe(404)
        expect(await response.text()).not.toMatch(/version|document|locale|spent|expired/i)
      }
    })

    it('does not ask the CMS for a grant that is too long or a path that is not a preview kind', async () => {
      mock.preview.calls.length = 0
      expect((await weighWithSystem('x'.repeat(300))).status).toBe(404)
      for (const path of ['api::tag.tag/doc-page-draft', 'toString/doc-page-draft', 'api%3A%3Apage.page/a%20b']) {
        expect((await weighWithSystem(pageSystemGrant(), path)).status, path).toBe(404)
      }
      expect(mock.preview.calls).toEqual([])
    })

    it('is accepted by the weight route only: the draft routes, the page and the exchange refuse it, and nothing frames', async () => {
      const grant = pageSystemGrant()
      const asCookie = { cookie: `__Host-micelio_preview=${grant}` }
      const asHeader = { [SYSTEM_HEADER]: grant }
      const articleGrant = systemGrantFor({ kind: 'article', documentId: 'doc-linux' })
      const articleCookie = { cookie: `__Host-micelio_preview=${articleGrant}` }
      const responses = [
        await fetch('/api/drafts/pages/doc-page-draft?locale=en', { headers: asCookie }),
        await fetch('/api/drafts/pages/doc-page-draft?locale=en', { headers: asHeader }),
        await fetch('/drafts/pages/doc-page-draft?locale=en', { headers: asCookie }),
        await fetch('/drafts/pages/doc-page-draft?locale=en', { headers: asHeader }),
        await fetch('/api/drafts/doc-linux?locale=en', { headers: articleCookie }),
        await fetch('/api/drafts/doc-linux?locale=en', { headers: { [SYSTEM_HEADER]: articleGrant } }),
        await fetch('/drafts/doc-linux?locale=en', { headers: articleCookie }),
        await fetch('/drafts/doc-linux?locale=en', { headers: { [SYSTEM_HEADER]: articleGrant } }),
        await fetch(`/_preview?token=${grant}`, { redirect: 'manual', headers: visitor() }),
      ]
      // The CMS did answer the cookie requests with an actor of `system`: the refusal is the frontend's
      expect(mock.preview.calls.filter(call => call.grant === grant).length).toBeGreaterThanOrEqual(1)
      for (const response of responses) {
        expect(response.status).toBe(404)
        expect(response.headers.getSetCookie()).toEqual([])
        expect(response.headers.get('content-security-policy') ?? '').toContain(FRAME_ANCESTORS_NONE)
        expect(response.headers.get('content-security-policy') ?? '').not.toContain(ADMIN_ORIGIN)
        expect(response.headers.get('x-frame-options')).toBe('DENY')
      }
    })

    it('takes only a system grant in the header: the editor\'s grant is the cookie\'s', async () => {
      const editor = await pageGrant()
      expect((await weighWithSystem(editor.replace('__Host-micelio_preview=', ''), PAGE, '?locale=en&mode=static')).status).toBe(404)
    })

    it('does not let the network set what the weight route hands down', async () => {
      mock.preview.calls.length = 0
      mock.requests.length = 0
      const forged = JSON.stringify({ kind: 'page', documentId: 'doc-page-draft', draft: { title: 'FORGED-TITLE-746', sections: [] } })
      const attempts: Array<{ headers: Record<string, string> }> = [
        { headers: { 'x-previewdraft': forged, 'cookie': `previewDraft=${forged}` } },
        { headers: { 'x-nitro-context': forged, 'x-forwarded-for': '2001:db8:97:ff::1' } },
      ]
      for (const path of ['/api/drafts/pages/doc-page-draft?previewDraft=forged&context[previewDraft]=forged', '/drafts/pages/doc-page-draft?previewDraft=forged', '/api/drafts/doc-linux?previewDraft=forged']) {
        for (const attempt of attempts) {
          const response = await fetch(path, { ...attempt, method: 'GET' })
          expect(response.status, path).toBe(404)
          expect(await response.text(), path).not.toContain('FORGED-TITLE-746')
        }
      }
      for (const path of ['/api/drafts/pages/doc-page-draft', '/drafts/pages/doc-page-draft']) {
        const withBody = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: forged })
        expect(withBody.status, path).not.toBe(200)
        expect(await withBody.text(), path).not.toContain('FORGED-TITLE-746')
      }
      expect(mock.preview.calls).toEqual([])
    })

    it('answers 404, not a measurement, when the CMS does not say who the grant acts for', async () => {
      mock.preview.state.omitActor = true
      expect((await weighWithSystem(pageSystemGrant(), PAGE, '?locale=en&mode=static')).status).toBe(404)
      const cookie = await pageGrant()
      expect((await weigh(PAGE, cookie, '?locale=en&mode=static')).response.status).toBe(404)
      expect((await fetch('/api/drafts/pages/doc-page-draft?locale=en', { headers: { cookie } })).status).toBe(404)
      const articleCookie = await grantFor({ documentId: 'doc-linux' })
      for (const path of ['/api/drafts/doc-linux?locale=en', '/drafts/doc-linux?locale=en']) {
        const response = await fetch(path, { headers: { cookie: articleCookie } })
        expect(response.status, path).toBe(404)
        expect(response.headers.get('content-security-policy') ?? '').toContain(FRAME_ANCESTORS_NONE)
        expect(response.headers.get('x-frame-options')).toBe('DENY')
      }
    })

    it('limits a caller of the header per address in a bucket of its own, and never lets a refused grant use up the bucket of the document', async () => {
      const PIHOLE = 'api%3A%3Aarticle.article/doc-draft-pihole'
      const from = (address: string, grant: string, path = PIHOLE, query = '?locale=es&mode=static') => weighWithSystem(grant, path, query, { 'x-forwarded-for': address })
      const pihole = () => systemGrantFor({ kind: 'article', documentId: 'doc-draft-pihole', locale: 'es' })
      // Grants nobody minted still cost a call to the CMS, so 120 a minute from one address are counted, and the next one is limited
      for (let i = 0; i < 120; i++) expect((await from('2001:db8:96:1::1', `never-minted-${i}`)).status).toBe(404)
      const limited = await from('2001:db8:96:1::1', 'never-minted-last')
      expect(limited.status).toBe(429)
      expect(limited.headers.get('retry-after')).toBeTruthy()
      // None of them reached the bucket of the document: a valid grant for it, from another address, is served
      expect((await from('2001:db8:96:2::1', pihole())).status).toBe(200)
    })

    it('limits a document only after the CMS confirmed a system grant for it, and not the other documents of one address', async () => {
      const targets = [
        { path: PAGE, query: '?locale=en&mode=static', grant: pageSystemGrant },
        { path: ARTICLE, query: '?locale=en&mode=static', grant: () => systemGrantFor({ kind: 'article', documentId: 'doc-linux' }) },
        { path: 'api%3A%3Aarticle.article/doc-draft-pihole', query: '?locale=es&mode=static', grant: () => systemGrantFor({ kind: 'article', documentId: 'doc-draft-pihole', locale: 'es' }) },
      ]
      // 13 requests for three documents from one address: more than one document's bucket, fewer than each one's
      const address = { 'x-forwarded-for': '2001:db8:96:3::1' }
      const sizes = [3, 5, 5]
      for (const [index, target] of targets.entries()) {
        for (let i = 0; i < sizes[index]!; i++) expect((await weighWithSystem(target.grant(), target.path, target.query, address)).status, `${target.path} ${i}`).toBe(200)
      }
      // A burst for one document ends in a 429 with Retry-After, from any address
      const burst = []
      for (let i = 0; i < 6; i++) burst.push(await weighWithSystem(targets[2]!.grant(), targets[2]!.path, targets[2]!.query))
      const refused = burst.find(response => response.status === 429)
      expect(refused).toBeDefined()
      expect(refused!.headers.get('retry-after')).toBeTruthy()
    })
  })

  it('answers the same 404 without a grant, for another content type or a document id outside the alphabet, and never calls the CMS to find out', async () => {
    const cookie = await pageGrant()
    mock.requests.length = 0
    mock.preview.calls.length = 0
    for (const path of [PAGE, 'api::tag.tag/doc-page-draft', 'toString/doc-page-draft', 'api%3A%3Apage.page/a%20b']) {
      expect((await fetch(`/api/preview/${path}/weight`, { headers: visitor() })).status, path).toBe(404)
    }
    // With a grant, the content type and the document id are still checked before the CMS is asked
    for (const path of ['api::tag.tag/doc-page-draft', 'toString/doc-page-draft', 'api%3A%3Apage.page/a%20b']) {
      expect((await fetch(`/api/preview/${path}/weight`, { headers: { cookie, ...visitor() } })).status, path).toBe(404)
    }
    expect(mock.requests.filter(request => request.path.startsWith('/api/micelio/'))).toEqual([])
    expect(mock.preview.calls).toEqual([])
  })

  it('answers the same 404 to a made up grant, a grant for another document and an ended grant, after the CMS refused it', async () => {
    const cookie = await pageGrant()
    expect((await fetch(`/api/preview/${PAGE}/weight`, { headers: { cookie: '__Host-micelio_preview=made-up-grant', ...visitor() } })).status).toBe(404)
    expect((await fetch('/api/preview/api%3A%3Apage.page/doc-other/weight', { headers: { cookie, ...visitor() } })).status).toBe(404)
    mock.preview.expireGrants()
    expect((await fetch(`/api/preview/${PAGE}/weight`, { headers: { cookie, ...visitor() } })).status).toBe(404)
  })

  it('refuses an editor session, which the draft routes accept: the report needs the grant', async () => {
    const login = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': SITE_URL },
      body: JSON.stringify({ identifier: testUsers.editor.username, password: testUsers.editor.password }),
    })
    const cookie = login.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_session='))!.split(';')[0]!
    expect((await fetch(`/api/preview/${PAGE}/weight`, { headers: { cookie, ...visitor() } })).status).toBe(404)
  })

  // The admin page reads the report with the editor's grant in a credentialed `fetch` (ADR 0019, amendment of 2026-10-25, bogd3v/micelio#766)
  describe('for the admin page of another origin', () => {
    const CORS = ['access-control-allow-origin', 'access-control-allow-credentials']

    it('sends the three headers to the admin origin only, with the same report', async () => {
      const cookie = await pageGrant()
      const asAdmin = await fetch(`/api/preview/${PAGE}/weight?locale=en&mode=static`, { headers: { cookie, origin: ADMIN_ORIGIN, ...visitor() } })
      expect(asAdmin.status).toBe(200)
      expect(asAdmin.headers.get('access-control-allow-origin')).toBe(ADMIN_ORIGIN)
      expect(asAdmin.headers.get('access-control-allow-credentials')).toBe('true')
      expect(asAdmin.headers.get('vary')).toContain('Origin')
      const body: unknown = await asAdmin.json()
      expect(weightReportResponseSchema.safeParse(body).error?.issues ?? []).toEqual([])
      // Same report as a request with no Origin: only who may read it changes
      const plain = await fetch(`/api/preview/${PAGE}/weight?locale=en&mode=static`, { headers: { cookie, ...visitor() } })
      expect(plain.headers.get('access-control-allow-origin')).toBeNull()
      expect(Object.keys((body as { data: Record<string, unknown> }).data).sort()).toEqual(Object.keys(((await plain.json()) as { data: Record<string, unknown> }).data).sort())
    })

    it('sends no Access-Control header to another origin, a lookalike or a missing one, and reflects none', async () => {
      const cookie = await pageGrant()
      for (const origin of ['https://evil.test', `${ADMIN_ORIGIN}.evil.test`, `${ADMIN_ORIGIN}/`, 'http://cms.bogdev.test', `${ADMIN_ORIGIN}:8443`, ADMIN_ORIGIN.toUpperCase(), 'null', SITE_URL, '*']) {
        const response = await fetch(`/api/preview/${PAGE}/weight?locale=en&mode=static`, { headers: { cookie, origin, ...visitor() } })
        expect(response.status, origin).toBe(200)
        for (const name of CORS) expect(response.headers.get(name), `${origin} ${name}`).toBeNull()
        expect(response.headers.get('vary') ?? '', origin).not.toContain('Origin')
      }
    })

    it('sends the headers on a refusal to the admin origin, still the same 404, and none to a stranger', async () => {
      const cookie = await pageGrant()
      mock.preview.expireGrants()
      const asAdmin = await fetch(`/api/preview/${PAGE}/weight`, { headers: { cookie, origin: ADMIN_ORIGIN, ...visitor() } })
      expect(asAdmin.status).toBe(404)
      expect(asAdmin.headers.get('access-control-allow-origin')).toBe(ADMIN_ORIGIN)
      const noGrant = await fetch(`/api/preview/${PAGE}/weight`, { headers: { origin: ADMIN_ORIGIN, ...visitor() } })
      expect(noGrant.status).toBe(404)
      const stranger = await fetch(`/api/preview/${PAGE}/weight`, { headers: { cookie, origin: 'https://evil.test', ...visitor() } })
      expect(stranger.status).toBe(404)
      expect(stranger.headers.get('access-control-allow-origin')).toBeNull()
    })

    it('adds no CORS header to the other preview routes', async () => {
      const cookie = await pageGrant()
      for (const path of ['/api/drafts/pages/doc-page-draft?locale=en', '/drafts/pages/doc-page-draft?locale=en']) {
        const response = await fetch(path, { headers: { cookie, origin: ADMIN_ORIGIN, ...visitor() } })
        expect(response.status, path).toBe(200)
        expect(response.headers.get('access-control-allow-origin'), path).toBeNull()
      }
    })
  })

  it('answers 400 to an unsupported locale and rate limits the renders by address bucket', async () => {
    const cookie = await pageGrant()
    expect((await fetch(`/api/preview/${PAGE}/weight?locale=fr`, { headers: { cookie, ...visitor() } })).status).toBe(400)
    const from = (address: string) => fetch(`/api/preview/${PAGE}/weight?locale=en`, { headers: { cookie, 'x-forwarded-for': address } })
    for (let i = 0; i < 12; i++) expect((await from(`2001:db8:98:1::${i + 1}`)).status).toBe(200)
    const limited = await from('2001:db8:98:1:ffff::1')
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBeTruthy()
  })
})

describe('the social card of a draft (bogd3v/micelio#734)', () => {
  const PAGE = 'api%3A%3Apage.page/doc-page-draft'
  const SYSTEM_HEADER = 'x-micelio-preview-grant'

  // Each call comes from an address of its own, so the rate limit of one test does not reach the next
  let visitors = 0
  const visitor = (): Record<string, string> => ({ 'x-forwarded-for': `2001:db8:734:${++visitors}::1` })

  /** Opens `/_preview` with a fresh token and returns the editor's grant cookie. */
  async function editorGrant(binding: { kind: 'article' | 'page', documentId: string, locale?: string } = { kind: 'page', documentId: 'doc-page-draft' }): Promise<string> {
    const response = await fetch(`/_preview?token=${mock.preview.issue({ locale: 'en', ...binding, adminOrigin: ADMIN_ORIGIN })}`, { redirect: 'manual', headers: visitor() })
    return response.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_preview='))!.split(';')[0]!
  }

  /** The width and height a PNG declares in its header, and its signature. */
  function pngSize(bytes: Buffer): { signature: string, width: number, height: number } {
    return { signature: bytes.subarray(1, 4).toString('latin1'), width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  }

  const cardOf = (headers: Record<string, string>, path = PAGE, query = '') => fetch(`/api/preview/${path}/card${query}`, { headers: { ...visitor(), ...headers } })

  it('answers a PNG of 1200 by 630 for the seeded page, asking the CMS once with the grant and setting no cookie', async () => {
    const cookie = await editorGrant()
    mock.preview.calls.length = 0
    const response = await cardOf({ cookie })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    expect(response.headers.get('set-cookie')).toBeNull()
    const bytes = Buffer.from(await response.arrayBuffer())
    expect(pngSize(bytes)).toEqual({ signature: 'PNG', width: 1200, height: 630 })
    expect(response.headers.get('content-length')).toBe(String(bytes.length))
    expect(mock.preview.calls).toMatchObject([{ kind: 'draft', authorization: 'Bearer test-api-token', grant: cookie.split('=')[1] }])
    // The title and the version are fields of the document: no relation is asked for
    expect(mock.preview.calls[0]!.query).toEqual({ documentId: 'doc-page-draft' })
    expect(bytes.includes(Buffer.from(cookie.split('=')[1]!))).toBe(false)
  })

  type Runtime = { modes: Array<{ id: string }>, palette: { modes: Record<string, { surface: string, ink: string, accent: string }> }, display: { family: string, file?: string }, fonts: Array<{ file: string, family: string, url: string }> }

  /** What the server's theme publishes, which is all the card may draw from: its palette and the font file at its public URL. */
  async function themeInputs(): Promise<{ runtime: Runtime, fontFile: Uint8Array, siteName: string }> {
    const { digest } = themeDigests()
    const runtime = await (await fetch(`/_t/${digest}/runtime.json`)).json() as Runtime
    const face = runtime.fonts.find(font => font.file === runtime.display.file) ?? runtime.fonts[0]!
    const fontFile = new Uint8Array(await (await fetch(face.url, { headers: { 'accept-encoding': 'identity' } })).arrayBuffer())
    const site = await (await fetch('/api/site?locale=en')).json() as { name: string }
    return { runtime, fontFile, siteName: site.name }
  }

  const cardBytes = async (response: Response): Promise<Buffer> => Buffer.from(await response.arrayBuffer())

  it('draws the draft\'s title and the site name in the theme\'s colours and display font, from what the theme serves and nothing else', async () => {
    const { runtime, fontFile, siteName } = await themeInputs()
    const mode = runtime.palette.modes[runtime.modes[0]!.id]!
    const cookie = await editorGrant()
    mock.requests.length = 0
    const served = await cardBytes(await cardOf({ cookie }))
    // Only the CMS was asked, and for the draft and the site settings: no font, no image, no other host
    expect(mock.requests.map(request => request.path).filter(path => !path.startsWith('/api/micelio/preview/draft') && !path.startsWith('/api/site-setting'))).toEqual([])
    const style = { title: draftPage.title, siteName, surface: mode.surface, ink: mode.ink, accent: mode.accent, fontFile }
    // The same card, drawn here from the theme's public files: the route used the theme's font and colours
    expect(Buffer.compare(served, await renderSocialCard(style))).toBe(0)
    // Control: a different font, or a different title, is a different card
    const other = new Uint8Array(readFileSync(join(process.cwd(), 'app/assets/fonts/display/archivo-latin-wght.woff2')))
    expect(Buffer.compare(served, await renderSocialCard({ ...style, fontFile: other }))).not.toBe(0)
    expect(Buffer.compare(served, await renderSocialCard({ ...style, title: 'Another title' }))).not.toBe(0)
  })

  describe('with the theme settings of the site', () => {
    const saved = mock.theme.value
    afterEach(() => {
      mock.theme.value = saved
    })

    it('draws the mode the settings name and the accent they override for it, as /api/site resolves it', async () => {
      const { runtime, fontFile, siteName } = await themeInputs()
      const [first, named] = [runtime.modes[0]!.id, Object.keys(runtime.palette.modes).find(id => id !== runtime.modes[0]!.id)!]
      const cookie = await editorGrant()
      const byDefault = await cardBytes(await cardOf({ cookie }))
      mock.theme.value = { id: 1, themeId: 'bogota', defaultMode: named, displayFont: null, accentOverrides: [{ id: 1, mode: named, color: '#FFFF00' }] }
      const site = await $fetch<{ theme?: { accents: Record<string, { accent: string }> } }>('/api/site')
      const accent = site.theme!.accents[named]!.accent
      const served = await cardBytes(await cardOf({ cookie }))
      const mode = runtime.palette.modes[named]!
      expect(Buffer.compare(served, await renderSocialCard({ title: draftPage.title, siteName, surface: mode.surface, ink: mode.ink, accent, fontFile }))).toBe(0)
      // Control: neither the first mode's card nor the theme's own accent in the named mode
      expect(first).not.toBe(named)
      expect(Buffer.compare(served, byDefault)).not.toBe(0)
      expect(Buffer.compare(served, await renderSocialCard({ title: draftPage.title, siteName, surface: mode.surface, ink: mode.ink, accent: mode.accent, fontFile }))).not.toBe(0)
    })

    it('never serves a card kept for another title or another look', async () => {
      const cookie = await editorGrant()
      const savedTitle = draftPage.title
      const savedVersion = draftPage.updatedAt
      try {
        const first = await cardBytes(await cardOf({ cookie }))
        expect(Buffer.compare(await cardBytes(await cardOf({ cookie })), first)).toBe(0)
        // The draft was saved: a new version and a new title
        draftPage.title = 'Edited after a save'
        draftPage.updatedAt = '2026-10-24T09:45:00.000Z'
        const edited = await cardBytes(await cardOf({ cookie }))
        expect(Buffer.compare(edited, first)).not.toBe(0)
        // The site settings change the accent at the same version: drawn again
        const { runtime } = await themeInputs()
        mock.theme.value = { id: 1, themeId: 'bogota', defaultMode: null, displayFont: null, accentOverrides: [{ id: 1, mode: runtime.modes[0]!.id, color: '#FFFF00' }] }
        const restyled = await cardBytes(await cardOf({ cookie }))
        expect(Buffer.compare(restyled, edited)).not.toBe(0)
        // Both back as they were: the first card again
        mock.theme.value = saved
        draftPage.title = savedTitle
        draftPage.updatedAt = savedVersion
        expect(Buffer.compare(await cardBytes(await cardOf({ cookie })), first)).toBe(0)
      } finally {
        draftPage.title = savedTitle
        draftPage.updatedAt = savedVersion
      }
    })
  })

  it('draws the card of an article from its own title', async () => {
    const page = Buffer.from(await (await cardOf({ cookie: await editorGrant() })).arrayBuffer())
    const cookie = await editorGrant({ kind: 'article', documentId: 'doc-linux' })
    const article = Buffer.from(await (await cardOf({ cookie }, 'api::article.article/doc-linux')).arrayBuffer())
    expect(pngSize(article)).toEqual({ signature: 'PNG', width: 1200, height: 630 })
    expect(Buffer.compare(page, article)).not.toBe(0)
  })

  it('answers 404, `no-store` and no PNG to a wrong token, whatever is wrong with it', async () => {
    const editor = await editorGrant()
    const system = mock.preview.issueSystem({ kind: 'page', documentId: 'doc-page-draft', locale: 'en', version: draftPage.updatedAt })
    const refusals: Array<[string, Record<string, string>, string?]> = [
      ['no grant', {}],
      ['a made up cookie', { cookie: '__Host-micelio_preview=made-up-grant' }],
      // The system grant of the amendment of 2026-10-25 belongs to the weight route: not in its header, and not in the cookie, where the CMS says it acts for `system`
      ['a system grant in its header', { [SYSTEM_HEADER]: system }],
      ['a system grant in the cookie', { cookie: `__Host-micelio_preview=${mock.preview.issueSystem({ kind: 'page', documentId: 'doc-page-draft', locale: 'en', version: draftPage.updatedAt })}` }],
      ['the editor\'s grant in the system header', { [SYSTEM_HEADER]: editor.split('=')[1]! }],
      ['an editor session', { cookie: '__Host-micelio_session=made-up' }],
      ['a content type that is not an article or a page', { cookie: editor }, 'api::tag.tag/doc-page-draft'],
      ['a document id outside the alphabet', { cookie: editor }, 'api%3A%3Apage.page/a%20b'],
      ['another document than the grant names', { cookie: editor }, 'api%3A%3Apage.page/doc-other'],
    ]
    for (const [name, headers, path] of refusals) {
      const response = await cardOf(headers, path)
      expect(response.status, name).toBe(404)
      expect(response.headers.get('cache-control'), name).toBe('private, no-store')
      expect(response.headers.get('content-type'), name).not.toContain('image/png')
    }
    mock.preview.expireGrants()
    expect((await cardOf({ cookie: editor })).status, 'an ended grant').toBe(404)
  })

  it('refuses without asking the CMS when the request cannot be a card request', async () => {
    const editor = await editorGrant()
    mock.preview.calls.length = 0
    for (const path of ['api::tag.tag/doc-page-draft', 'toString/doc-page-draft', 'api%3A%3Apage.page/a%20b']) expect((await cardOf({ cookie: editor }, path)).status, path).toBe(404)
    expect((await cardOf({})).status).toBe(404)
    expect((await cardOf({ [SYSTEM_HEADER]: 'any-grant' })).status).toBe(404)
    expect(mock.preview.calls).toEqual([])
  })

  it('answers 404 for a draft with no title, and the card again once it has one', async () => {
    const cookie = await editorGrant()
    const saved = draftPage.title
    try {
      // Nothing to draw: blank, control characters and zero-width characters are no title
      for (const title of ['  ', '\u0001\u0002', '\u200B\u200D\uFEFF', '\u200E', '\u00AD', '\u202A\u202C']) {
        draftPage.title = title
        expect((await cardOf({ cookie })).status, JSON.stringify(title)).toBe(404)
      }
    } finally {
      draftPage.title = saved
    }
    expect((await cardOf({ cookie })).status).toBe(200)
  })

  it('reads the site name in the language of the draft the grant names, and no query changes it', async () => {
    const lastSiteLocale = (): unknown => mock.siteRequests.at(-1)?.query.locale
    const spanish = await editorGrant({ kind: 'article', documentId: 'doc-draft-pihole', locale: 'es' })
    const { runtime, fontFile, siteName } = await themeInputs()
    const mode = runtime.palette.modes[runtime.modes[0]!.id]!
    const card = await cardBytes(await cardOf({ cookie: spanish }, 'api::article.article/doc-draft-pihole'))
    expect(lastSiteLocale()).toBe('es')
    expect(Buffer.compare(card, await renderSocialCard({ title: 'Pi-hole en una Raspberry Pi', siteName, surface: mode.surface, ink: mode.ink, accent: mode.accent, fontFile }))).toBe(0)
    // A query for another language, or an unsupported one, is not read: the grant's language decides
    for (const query of ['?locale=en', '?locale=fr']) {
      const response = await cardOf({ cookie: spanish }, 'api::article.article/doc-draft-pihole', query)
      expect(response.status, query).toBe(200)
      expect(lastSiteLocale(), query).toBe('es')
    }
    const english = await editorGrant()
    expect((await cardOf({ cookie: english }, PAGE, '?locale=es')).status).toBe(200)
    expect(lastSiteLocale()).toBe('en')
  })

  it('rate limits the cards by address bucket', async () => {
    const cookie = await editorGrant()
    const from = (address: string) => fetch(`/api/preview/${PAGE}/card`, { headers: { cookie, 'x-forwarded-for': address } })
    for (let index = 0; index < 30; index++) expect((await from(`2001:db8:734:ff:${index + 1}::1`)).status).toBe(200)
    const limited = await from('2001:db8:734:ff:ffff::1')
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBeTruthy()
  })

  // The admin page reads the card with the editor's grant in a credentialed `fetch` and stores it as media: the headers of the weight route (bogd3v/micelio#766)
  describe('for the admin page of another origin', () => {
    const CORS = ['access-control-allow-origin', 'access-control-allow-credentials']

    it('sends the headers to the admin origin only, with the same card', async () => {
      const cookie = await editorGrant()
      const asAdmin = await cardOf({ cookie, origin: ADMIN_ORIGIN })
      expect(asAdmin.status).toBe(200)
      expect(asAdmin.headers.get('access-control-allow-origin')).toBe(ADMIN_ORIGIN)
      expect(asAdmin.headers.get('access-control-allow-credentials')).toBe('true')
      expect(asAdmin.headers.get('vary')).toContain('Origin')
      const plain = await cardOf({ cookie })
      for (const name of CORS) expect(plain.headers.get(name), name).toBeNull()
      expect(Buffer.compare(await cardBytes(asAdmin), await cardBytes(plain))).toBe(0)
    })

    it('sends no Access-Control header to another origin, a lookalike or a missing one, and reflects none', async () => {
      const cookie = await editorGrant()
      for (const origin of ['https://evil.test', `${ADMIN_ORIGIN}.evil.test`, `${ADMIN_ORIGIN}/`, 'http://cms.bogdev.test', `${ADMIN_ORIGIN}:8443`, ADMIN_ORIGIN.toUpperCase(), 'null', SITE_URL, '*']) {
        const response = await cardOf({ cookie, origin })
        expect(response.status, origin).toBe(200)
        for (const name of CORS) expect(response.headers.get(name), `${origin} ${name}`).toBeNull()
        expect(response.headers.get('vary') ?? '', origin).not.toContain('Origin')
      }
    })

    it('sends the headers on a refusal to the admin origin, still the same 404, and none to a stranger', async () => {
      const cookie = await editorGrant()
      const noGrant = await cardOf({ origin: ADMIN_ORIGIN })
      expect(noGrant.status).toBe(404)
      expect(noGrant.headers.get('access-control-allow-origin')).toBe(ADMIN_ORIGIN)
      expect(noGrant.headers.get('cache-control')).toBe('private, no-store')
      mock.preview.expireGrants()
      const ended = await cardOf({ cookie, origin: ADMIN_ORIGIN })
      expect(ended.status).toBe(404)
      expect(ended.headers.get('access-control-allow-origin')).toBe(ADMIN_ORIGIN)
      const stranger = await cardOf({ cookie, origin: 'https://evil.test' })
      expect(stranger.status).toBe(404)
      expect(stranger.headers.get('access-control-allow-origin')).toBeNull()
    })

    it('still refuses the system grant, whatever the origin', async () => {
      const system = mock.preview.issueSystem({ kind: 'page', documentId: 'doc-page-draft', locale: 'en', version: draftPage.updatedAt })
      const response = await cardOf({ [SYSTEM_HEADER]: system, origin: ADMIN_ORIGIN })
      expect(response.status).toBe(404)
      expect(response.headers.get('content-type')).not.toContain('image/png')
    })
  })
})

/** The digest of the theme the server renders and of another one in the store: the production build copies the store next to the server entry, and these are what the server loaded at boot. */
function themeDigests(): { digest: string, other: string } {
  const output = useTestContext().nuxt!.options.nitro.output!.dir!
  const index = JSON.parse(readFileSync(join(output, 'server/micelio/store/index.json'), 'utf8')) as { buildTheme: string, themes: Record<string, { digest: string }> }
  return { digest: index.themes[index.buildTheme]!.digest, other: Object.entries(index.themes).find(([id]) => id !== index.buildTheme)![1].digest }
}

async function ignoreError(task: Promise<unknown>): Promise<void> {
  try {
    await task
  } catch {
    // The request is made for its side effects on the mock
  }
}

function getNestedValue(obj: unknown, path: string[]): unknown {
  let current = obj
  for (const key of path) {
    if (typeof current === 'object' && current !== null && key in current) {
      current = (current as Record<string, unknown>)[key]
    } else {
      return undefined
    }
  }
  return current
}

describe('security headers', () => {
  const sha256 = (content: string) => `'sha256-${createHash('sha256').update(content).digest('base64')}'`
  const scriptSources = (policy: string) => policy.split('; ').find(directive => directive.startsWith('script-src '))?.split(' ').slice(1) ?? []

  it('tells every response it cannot be framed, with a CSP, not only the pages', async () => {
    const digest = (await $fetch<string>('/')).match(/href="\/_t\/([0-9a-f]{64})\/theme\.css"/)?.[1]
    expect(digest, 'the page links the theme stylesheet').toBeTruthy()
    for (const path of ['/api/tags', '/api/posts', '/feed.xml', '/robots.txt', '/sitemap.xml', '/theme/images/bogdev.svg', `/_t/${digest}/fonts/archivo-latin-var.woff2`, `/_t/${digest}/theme.css`]) {
      const response = await fetch(path)
      expect(response.status, path).toBe(200)
      expect(response.headers.get('content-security-policy') ?? '', path).toContain('frame-ancestors \'none\'')
    }
  })

  it('serves a Worker script with its own policy, which the default framing policy does not replace', async () => {
    const dir = join(useTestContext().nuxt!.options.nitro.output!.dir!, 'public/_islands/workers')
    const file = readdirSync(dir).find(name => name.endsWith('.js'))!
    const response = await fetch(`/_islands/workers/${file}`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-security-policy')).toBe(`default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src ${SITE_URL}/_islands/runtimes/; frame-ancestors 'none'`)
  })

  it('sends no <base> element, which base-uri \'none\' would block', async () => {
    for (const path of ['/', '/blog', '/es/blog']) {
      expect(await (await fetch(path)).text(), path).not.toMatch(/<base[\s>]/i)
    }
    expect((await fetch('/blog')).headers.get('content-security-policy') ?? '').toContain('base-uri \'none\'')
  })

  it('tells the pages that carry a reset code or a token not to send a Referer', async () => {
    for (const path of ['/account/reset-password?code=x', '/es/account/reset-password?code=x', '/confirm?token=confirmation-token-0000001', '/es/confirm?token=confirmation-token-0000001', '/newsletter/unsubscribe?token=unsubscribe-token-0000001', '/es/newsletter/unsubscribe?token=unsubscribe-token-0000001']) {
      const response = await fetch(path)
      expect(response.headers.get('referrer-policy'), path).toBe('no-referrer')
    }
  })

  it('asks the tracker on those pages to leave the query string out', async () => {
    const html = await (await fetch('/account/reset-password?code=x')).text()
    expect(html).toMatch(/<script[^>]*src="\/bd\.js"[^>]*data-exclude-search="true"/)
  })

  it('sends the fixed headers on pages and API routes', async () => {
    for (const path of ['/', '/account/sign-in', '/api/tags']) {
      const response = await fetch(path)
      expect(response.headers.get('strict-transport-security')).toBe('max-age=31536000')
      expect(response.headers.get('x-content-type-options')).toBe('nosniff')
      expect(response.headers.get('x-frame-options')).toBe('DENY')
      expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
      expect(response.headers.get('cross-origin-opener-policy')).toBe('same-origin')
    }
  })

  it('allows exactly the inline scripts of each page by hash, also when the page comes from the ISR cache', async () => {
    for (const path of ['/', '/', '/blog', '/es/blog', '/account/sign-in', '/privacy']) {
      const response = await fetch(path)
      const policy = response.headers.get('content-security-policy') ?? ''
      const html = await response.text()
      const hashes = inlineScripts(html).map(sha256)
      expect(hashes.length).toBeGreaterThan(0)
      expect(scriptSources(policy).sort()).toEqual(['\'self\'', ...new Set(hashes)].sort())
      expect(policy).not.toContain('\'unsafe-inline\' \'sha256')
      expect(policy).toContain('frame-ancestors \'none\'')
    }
  })

  it('serves one theme init script, with the same hash on every page, and the first mode on <html>', async () => {
    const hashes = new Set<string>()
    for (const path of ['/', '/es/blog', '/account/sign-in', '/privacy']) {
      const html = await (await fetch(path)).text()
      expect(html).toMatch(/<html[^>]* data-theme="noche" data-scheme="dark"/)
      const init = inlineScripts(html).filter(script => script.includes('data-scheme'))
      expect(init).toHaveLength(1)
      hashes.add(sha256(init[0]!))
    }
    expect(hashes.size).toBe(1)
  })

  it('adds the model origin to connect-src on a page with a scene, and only there', async () => {
    const connect = (policy: string): string => policy.split('; ').find(directive => directive.startsWith('connect-src ')) ?? ''
    const scene = await fetch('/showcase')
    const html = await scene.text()
    expect(html).toContain('<micelio-scene data-model="')
    expect(connect(scene.headers.get('content-security-policy') ?? '')).toBe(`connect-src 'self' ${new URL(mock.url).origin}`)
    const other = await fetch('/blog')
    expect(connect(other.headers.get('content-security-policy') ?? '')).toBe('connect-src \'self\'')
  })

  it('allows images from Strapi and the media host', async () => {
    const policy = (await fetch('/blog')).headers.get('content-security-policy') ?? ''
    const images = policy.split('; ').find(directive => directive.startsWith('img-src ')) ?? ''
    expect(images).toContain(new URL(mock.url).origin)
    expect(images).toContain('https://resources.bogdev.com.co')
  })
})

describe('/api/posts pagination', () => {
  const articleRequests = () => mock.requests.filter(request => request.method === 'GET' && request.path === '/api/articles')

  it('caps the page size before asking Strapi', async () => {
    await $fetch('/api/posts', { query: { pageSize: 10000 } })
    expect((articleRequests().at(-1)?.query.pagination as { pageSize?: string })?.pageSize).toBe('50')
  })

  it('rejects a page or page size that is not a positive integer without calling Strapi', async () => {
    for (const query of [{ page: 'abc' }, { page: '0' }, { pageSize: 'NaN' }, { pageSize: '-5' }]) {
      await expect($fetch('/api/posts', { query })).rejects.toMatchObject({ response: { status: 400 } })
    }
    expect(articleRequests()).toEqual([])
  })

  it('rejects unknown locales and repeated parameters on the read routes without calling Strapi', async () => {
    for (const path of ['/api/posts?locale=fr', '/api/posts?category=a&category=b', '/api/posts?tag=vue&tag=ts', '/api/search?q=vue&locale=fr', '/api/categories?locale=fr', '/api/tags?locale=en&locale=es', '/api/posts/understanding-vue-composables?locale=fr']) {
      const response = await fetch(path)
      expect(response.status, path).toBe(400)
    }
    expect(mock.requests).toEqual([])
  })
})

describe('Strapi API token', () => {
  const API_TOKEN = 'Bearer test-api-token'

  it('sends the API token on content, comment and newsletter calls', async () => {
    await $fetch('/api/posts')
    await $fetch('/api/tags')
    await $fetch('/api/comments/flat', { query: { relation: 'api::article.article:doc-vue' } })
    await ignoreError($fetch('/api/newsletter/confirm', { method: 'POST', headers: { origin: SITE_URL }, body: { token: 'confirmation-token-unknown-0002' } }))
    const paths = ['/api/articles', '/api/tags', '/api/comments/api::article.article:doc-vue/flat', LOOKUP_PATH]
    for (const path of paths) {
      const request = mock.requests.find(recorded => recorded.path === path)
      expect(request, path).toBeDefined()
      expect(request?.authorization, path).toBe(API_TOKEN)
    }
  })

  it('keeps the public fediverse endpoints anonymous', async () => {
    await ignoreError($fetch('/api/fediverse/stats', { query: { documentIds: 'doc-vue' } }))
    await ignoreError($fetch('/api/posts', { query: { sort: 'fediverse' } }))
    const anonymous = mock.requests.filter(request => request.path.startsWith('/api/fediverse/'))
    expect(anonymous.length).toBeGreaterThan(0)
    expect(anonymous.every(request => request.authorization === undefined)).toBe(true)
  })

  it('sends the API token when the sitemap lists the articles (the static build reads the same data)', async () => {
    await fetch('/sitemap.xml')
    const articles = mock.requests.filter(request => request.path === '/api/articles')
    expect(articles.length).toBeGreaterThan(0)
    expect(articles.every(request => request.authorization === API_TOKEN)).toBe(true)
  })
})

describe('theme fonts', () => {
  /** The `/_t/<digest>/fonts/` base of the active theme, read from its preload links. */
  async function fontsBase(): Promise<string> {
    const html = await $fetch<string>('/')
    const base = html.match(/<link rel="preload" href="(\/_t\/[0-9a-f]{64}\/fonts\/)archivo-latin-var\.woff2"/)?.[1]
    expect(base, 'the page preloads the theme font from its store entry').toBeTruthy()
    return base!
  }

  it('preloads the preloaded font of the theme exactly once, and not the others', async () => {
    const base = await fontsBase()
    const html = await $fetch<string>('/')
    expect(html.split(`<link rel="preload" href="${base}archivo-latin-var.woff2"`)).toHaveLength(2)
    expect(html).not.toContain(`<link rel="preload" href="${base}jetbrains-mono-latin-var.woff2"`)
    expect(html).not.toContain('href="/fonts/archivo')
  })

  it('serves the fonts from the store entry like other static assets, and no longer at /fonts/', async () => {
    const base = await fontsBase()
    const font = await fetch(`${base}archivo-latin-var.woff2`)
    const asset = await fetch('/theme/images/bogdev.svg')
    expect(font.status).toBe(200)
    expect(font.headers.get('content-type')).toBe('font/woff2')
    for (const header of ['strict-transport-security', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy']) {
      expect(font.headers.get(header)).toBe(asset.headers.get(header))
    }
    expect((await fetch('/fonts/archivo-latin-var.woff2')).status).toBe(404)
  })

  it('serves fonts and their licenses from the entry, with the sandbox CSP of the theme\'s static assets', async () => {
    const base = await fontsBase()
    const csp = 'default-src \'none\'; style-src \'unsafe-inline\'; frame-ancestors \'none\'; sandbox'
    expect((await fetch(`${base}archivo-latin-var.woff2`)).headers.get('content-security-policy')).toBe(csp)
    for (const license of ['OFL-Archivo.txt', 'OFL-JetBrainsMono.txt']) {
      const response = await fetch(`${base}${license}`)
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
      expect(response.headers.get('content-security-policy')).toBe(csp)
    }
    expect((await fetch(`${base}archivo-latin-var.woff2.map`)).status).toBe(404)
  })
})

describe('/_islands/ (islands are built in every mode, ADR 0006)', () => {
  const islandFile = (): string => readdirSync(join(useTestContext().nuxt!.options.nitro.output!.dir!, 'public/_islands')).find(file => /^search-[\w-]+\.js$/.test(file))!

  it('serves an island of the dynamic build as immutable JavaScript', async () => {
    const response = await fetch(`/_islands/${islandFile()}`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/javascript/)
    expect(response.headers.get('cache-control')).toMatch(/max-age=31536000/)
    expect(response.headers.get('cache-control')).toMatch(/immutable/)
    expect((await response.text()).length).toBeGreaterThan(1000)
  })

  it('answers 404 for an island that does not exist', async () => {
    expect((await fetch('/_islands/search-missing.js')).status).toBe(404)
  })

  it('renders no island script on a dynamic page', async () => {
    expect(await $fetch<string>('/blog')).not.toContain('/_islands/')
  })
})

describe('what the HTML of a dynamic page does not ask for (docs/performance.md)', () => {
  it('builds no chunk of the static search island', () => {
    const dir = join(useTestContext().nuxt!.options.nitro.output!.dir!, 'public/_nuxt')
    const files = readdirSync(dir).filter(file => file.endsWith('.js'))
    expect(files.length).toBeGreaterThan(0)
    // `data-kind-page` is an attribute only MycSearchIsland writes
    expect(files.filter(file => readFileSync(join(dir, file), 'utf8').includes('data-kind-page'))).toEqual([])
  })

  it('prefetches no script on an article: neither the search island nor a route middleware', async () => {
    const html = await $fetch<string>('/blog/understanding-vue-composables')
    expect(html).toMatch(/<link rel="modulepreload"/)
    expect(html.match(/<link rel="prefetch" as="script"[^>]*>/g) ?? []).toEqual([])
  })
})

describe('layout variants chosen at runtime (#402)', () => {
  const CHOSEN: Record<string, string[]> = {
    '/': ['RegionHeaderBar', 'RegionFooterColumns', 'RegionHomeShowcase'],
    '/blog': ['RegionHeaderBar', 'RegionFooterColumns', 'RegionPostListGrid'],
    '/blog/understanding-vue-composables': ['RegionHeaderBar', 'RegionFooterColumns', 'RegionArticleAside'],
  }
  const VARIANTS = ['RegionHeaderBar', 'RegionHeaderCentered', 'RegionHomeShowcase', 'RegionHomeIndex', 'RegionPostListGrid', 'RegionPostListList', 'RegionArticleAside', 'RegionArticleCentered', 'RegionFooterColumns', 'RegionFooterMinimal']

  // Each variant is its own chunk, found by the component name it declares (defineOptions)
  function variantChunks(): Map<string, string> {
    const dir = join(useTestContext().nuxt!.options.nitro.output!.dir!, 'public/_nuxt')
    const chunks = new Map<string, string>()
    for (const file of readdirSync(dir).filter(name => name.endsWith('.js'))) {
      const source = readFileSync(join(dir, file), 'utf8')
      for (const name of VARIANTS) if (new RegExp(`["'\`]${name}["'\`]`).test(source)) chunks.set(name, file)
    }
    return chunks
  }

  it('builds all ten variants, each one the build\'s theme does not use in a chunk of its own', () => {
    const chunks = variantChunks()
    expect([...chunks.keys()].sort()).toEqual([...VARIANTS].sort())
    // The chosen ones are bundled with their region (the header and footer share the layout's chunk)
    const unchosen = VARIANTS.filter(name => !Object.values(CHOSEN).flat().includes(name))
    expect(unchosen).toHaveLength(5)
    const files = [...chunks.values()]
    for (const name of unchosen) expect(files.filter(file => file === chunks.get(name)), name).toHaveLength(1)
  })

  it('sends a page only the chunks of the variants the active theme chose, preloaded, and no other', async () => {
    const chunks = variantChunks()
    for (const [path, chosen] of Object.entries(CHOSEN)) {
      const html = await $fetch<string>(path)
      for (const name of VARIANTS) {
        const file = chunks.get(name)!
        if (chosen.includes(name)) expect(html, `${path} ${name}`).toMatch(new RegExp(`<link rel="modulepreload"[^>]*${file.replace('.', '\\.')}`))
        else expect(html.includes(file), `${path} ${name}`).toBe(false)
      }
    }
  })
})

describe('slots and images of the other built-in themes (#402)', () => {
  const SANDBOX = 'default-src \'none\'; style-src \'unsafe-inline\'; frame-ancestors \'none\'; sandbox'

  it('builds the starter\'s own ThemeMark as a chunk no Bogota page references', async () => {
    const dir = join(useTestContext().nuxt!.options.nitro.output!.dir!, 'public/_nuxt')
    const starter = readdirSync(dir).filter(file => file.endsWith('.js') && readFileSync(join(dir, file), 'utf8').includes('starter-mark'))
    expect(starter).toHaveLength(1)
    for (const path of ['/', '/blog', '/blog/understanding-vue-composables', '/about']) {
      expect((await $fetch<string>(path)).includes(starter[0]!), path).toBe(false)
    }
  })

  it('serves the build theme\'s images at /theme/images/ and another theme\'s at /theme/<id>/images/, sandboxed', async () => {
    for (const path of ['/theme/images/copeton.png', '/theme/starter/images/favicon.svg']) {
      const response = await fetch(path)
      expect(response.status, path).toBe(200)
      expect(response.headers.get('content-security-policy'), path).toBe(SANDBOX)
    }
    expect((await fetch('/theme/bogota/images/copeton.png')).status).toBe(404)
  })

  it('keeps the build theme\'s slots on /theme/images/', async () => {
    expect(await $fetch<string>('/')).toMatch(/\/theme\/images\/copeton\.png/)
  })
})

describe('theme specimen (built only with MICELIO_SPECIMEN=1)', () => {
  it('has no /_theme route', async () => {
    for (const path of ['/_theme', '/es/_theme']) expect((await fetch(path)).status, path).toBe(404)
  })

  it('ships none of its markup, name or messages', () => {
    const dir = join(useTestContext().nuxt!.options.nitro.output!.dir!, 'public/_nuxt')
    const files = readdirSync(dir).filter(file => /\.(js|css)$/.test(file))
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const source = readFileSync(join(dir, file), 'utf8')
      for (const needle of ['myc-specimen', 'ThemeSpecimenPage', 'Every component, state and layout region']) {
        expect(source.includes(needle), `${file} contains ${needle}`).toBe(false)
      }
    }
  })
})

describe('visitor address for the CMS rate limits', () => {
  const relation = 'api::article.article:doc-vue'
  const visitor = { 'x-forwarded-for': '6.6.6.6, 203.0.113.77' }
  const commentBody = { author: { name: 'Ana', email: 'ana@example.com' }, content: 'Hello' }

  async function signIn(identifier: string, password: string): Promise<string> {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'origin': SITE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    })
    expect(response.status).toBe(200)
    return response.headers.getSetCookie().find(cookie => cookie.startsWith('__Host-micelio_session='))!.split(';')[0]!
  }

  beforeEach(() => {
    mock.failures.rateLimited = false
    mock.failures.retryAfter = '42'
    mock.failures.rateLimitedReads = []
  })

  it('names the visitor, not the client-written entry, on reads and writes', async () => {
    await $fetch('/api/comments/flat', { query: { relation }, headers: visitor })
    await $fetch('/api/posts', { query: { locale: 'en' }, headers: visitor })
    const forwarded = mock.requests.map(request => request.forwarder)
    expect(forwarded.length).toBeGreaterThan(1)
    for (const entry of forwarded) expect(entry).toEqual({ secret: FORWARDER_SECRET, ip: '203.0.113.77' })
  })

  it('forwards the address on token-less auth calls too', async () => {
    await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'origin': SITE_URL, 'content-type': 'application/json', ...visitor },
      body: JSON.stringify({ email: 'reader@example.com' }),
    })
    const call = mock.requests.find(request => request.path === '/api/auth/forgot-password')
    expect(call?.authorization).toBeUndefined()
    expect(call?.forwarder).toEqual({ secret: FORWARDER_SECRET, ip: '203.0.113.77' })
  })

  it('does not forward for the cached site settings or the sitemap', async () => {
    await $fetch('/api/site', { query: { locale: 'en' }, headers: visitor })
    await $fetch('/sitemap.xml', { headers: visitor })
    expect(mock.siteRequests.length).toBeGreaterThan(0)
    for (const request of [...mock.siteRequests, ...mock.requests]) expect(request.forwarder).toBeUndefined()
  })

  it('passes a CMS 429 on to the browser with its Retry-After on comments', async () => {
    mock.failures.rateLimited = true
    const response = await fetch(`/api/comments?relation=${relation}`, {
      method: 'POST',
      headers: { 'origin': SITE_URL, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.78' },
      body: JSON.stringify(commentBody),
    })
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('42')
  })

  it('passes a CMS 429 on to the browser with its Retry-After on the newsletter', async () => {
    mock.failures.rateLimited = true
    const response = await fetch('/api/newsletter/subscribe', {
      method: 'POST',
      headers: { 'origin': SITE_URL, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.79' },
      body: JSON.stringify({ email: 'limited@example.com' }),
    })
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('42')
  })

  it('names the visitor on comment writes, newsletter calls and calls made with a session', async () => {
    const headers = { 'origin': SITE_URL, 'content-type': 'application/json', 'x-forwarded-for': '6.6.6.6, 203.0.113.80' }
    await fetch(`/api/comments?relation=${relation}`, { method: 'POST', headers, body: JSON.stringify(commentBody) })
    await fetch('/api/newsletter/subscribe', { method: 'POST', headers, body: JSON.stringify({ email: 'fwd@example.com' }) })
    const cookie = await signIn(testUsers.reader.username, testUsers.reader.password)
    mock.requests.length = 0
    await fetch('/api/auth/me', { headers: { cookie, 'x-forwarded-for': '203.0.113.80' } })
    const seen = (path: string, method: string) => mock.requests.find(request => request.path.startsWith(path) && request.method === method)
    expect(seen('/api/users/me', 'GET')?.forwarder).toEqual({ secret: FORWARDER_SECRET, ip: '203.0.113.80' })
    expect(seen('/api/users/me', 'GET')?.authorization).toMatch(/^Bearer mock-jwt/)
    const written = await fetch(`/api/comments?relation=${relation}`, { method: 'POST', headers, body: JSON.stringify(commentBody) })
    expect(written.status).toBeLessThan(500)
    expect(seen(`/api/comments/${relation}`, 'POST')?.forwarder).toEqual({ secret: FORWARDER_SECRET, ip: '203.0.113.80' })
    await fetch('/api/newsletter/subscribe', { method: 'POST', headers, body: JSON.stringify({ email: 'fwd2@example.com' }) })
    expect(seen(LOOKUP_PATH, 'POST')?.forwarder).toEqual({ secret: FORWARDER_SECRET, ip: '203.0.113.80' })
  })

  it('carries the visitor through the server-side render, which calls /api in process', async () => {
    const cookie = await signIn(testUsers.reader.username, testUsers.reader.password)
    mock.requests.length = 0
    const page = await fetch('/blog', { headers: { 'cookie': cookie, 'x-forwarded-for': '6.6.6.6, 203.0.113.81' } })
    expect(page.status).toBe(200)
    const articles = mock.requests.filter(request => request.path === '/api/articles')
    const me = mock.requests.filter(request => request.path === '/api/users/me')
    expect(articles.length).toBeGreaterThan(0)
    expect(me.length).toBeGreaterThan(0)
    for (const request of [...articles, ...me]) expect(request.forwarder).toEqual({ secret: FORWARDER_SECRET, ip: '203.0.113.81' })
  })

  it('ignores the internal headers on a request from outside, with a wrong nonce or none', async () => {
    const spoof = { 'x-micelio-internal-ip': '9.9.9.9', 'x-forwarded-for': '203.0.113.82' }
    await fetch(`/api/comments/flat?relation=${relation}`, { headers: { ...spoof, 'x-micelio-internal-nonce': 'guess' } })
    await fetch(`/api/comments/flat?relation=${relation}`, { headers: spoof })
    const ips = mock.requests.map(request => request.forwarder?.ip)
    expect(ips).toEqual(['203.0.113.82', '203.0.113.82'])
  })

  it('passes the Retry-After of a CMS 429 on the auth routes, clamped to an hour', async () => {
    mock.failures.rateLimited = true
    const post = (path: string, body: unknown) => fetch(path, {
      method: 'POST',
      headers: { 'origin': SITE_URL, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const login = await post('/api/auth/login', { identifier: 'someone', password: 'password-1' })
    expect(login.status).toBe(429)
    expect(login.headers.get('retry-after')).toBe('42')
    const confirm = await post('/api/auth/confirm-email', { confirmation: confirmationToken(testUsers.unconfirmed.username) })
    expect(confirm.status).toBe(429)
    expect(confirm.headers.get('retry-after')).toBe('42')
    mock.failures.retryAfter = '99999'
    const forgot = await post('/api/auth/forgot-password', { email: 'someone@example.com' })
    expect(forgot.status).toBe(429)
    expect(forgot.headers.get('retry-after')).toBe('3600')
    const comment = await fetch(`/api/comments?relation=${relation}`, {
      method: 'POST',
      headers: { 'origin': SITE_URL, 'content-type': 'application/json' },
      body: JSON.stringify(commentBody),
    })
    expect(comment.headers.get('retry-after')).toBe('3600')
    expect(comment.headers.get('cache-control')).toBe('no-store')
  })

  it('answers a CMS 429 on the post list with 429, Retry-After and no cache', async () => {
    mock.failures.rateLimitedReads = ['/api/articles']
    const response = await fetch('/api/posts?locale=en')
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('42')
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('answers a CMS 429 on the fediverse stats routes with 429', async () => {
    mock.failures.rateLimitedReads = ['/api/fediverse/articles/']
    const one = await fetch('/api/fediverse/stats/doc-vue')
    const many = await fetch('/api/fediverse/stats?documentIds=doc-vue')
    expect([one.status, many.status]).toEqual([429, 429])
    expect(one.headers.get('retry-after')).toBe('42')
    expect(one.headers.get('cache-control')).toBe('no-store')
  })

  it('degrades search and the fediverse fallbacks without caching them while the CMS limits', async () => {
    mock.failures.rateLimitedReads = ['/api/articles/search']
    const search = await fetch('/api/search?q=vue&locale=en')
    expect(search.status).toBe(200)
    expect(await search.json()).toEqual([])
    expect(search.headers.get('cache-control')).toBe('no-store')

    mock.failures.rateLimitedReads = ['/api/fediverse/articles/']
    const ranking = await fetch('/api/posts?locale=en&sort=fediverse')
    expect(ranking.status).toBe(200)
    expect(ranking.headers.get('cache-control')).toBe('no-store')
    const stats = await fetch('/api/posts?locale=en&sort=fediverse&search=vue&content=1')
    expect(stats.status).toBe(200)
    expect(stats.headers.get('cache-control')).toBe('no-store')
  })

  it('does not forward a visitor to the CMS from a request without a socket address or valid nonce', async () => {
    // The same bytes an in-process call would carry, sent from outside with a guessed nonce
    await fetch(`/api/comments/flat?relation=${relation}`, { headers: { 'x-micelio-internal-ip': '9.9.9.9', 'x-micelio-internal-nonce': '0'.repeat(64) } })
    expect(mock.requests.map(request => request.forwarder?.ip)).not.toContain('9.9.9.9')
  })
})

// Last on purpose: the site-wide cap lives in the process and this test uses it up, so no later test may send a confirmation email
describe('the site-wide cap on confirmation emails', () => {
  it('caps the confirmation emails the site sends in an hour, whoever asks', async () => {
    // Every request comes from another address and asks for another email, so only the global cap can answer
    let blocked = 0
    for (let i = 0; i < 120; i++) {
      const response = await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'origin': SITE_URL, 'content-type': 'application/json', 'x-forwarded-for': `198.51.${i >> 8}.${i & 255}` },
        body: JSON.stringify({ email: `flood-${i}@example.com` }),
      })
      if (response.status === 429) blocked++
    }
    expect(blocked).toBeGreaterThanOrEqual(20)
  })
})

describe('security event logs', () => {
  type LogLine = { time: string, level: string, event: string, route?: string, requestId?: string, visitor?: string, cause?: string }

  /** The structured lines the server wrote to standard error so far (docs/security.md, "Logs"). */
  function lines(): LogLine[] {
    return useTestContext().serverLogs.flatMap(chunk => chunk.split('\n'))
      .filter(text => text.startsWith('{'))
      .flatMap((text) => {
        try {
          return [JSON.parse(text) as LogLine]
        } catch {
          return []
        }
      })
  }

  /** Runs `action`, then waits for the server's stderr to deliver the lines it wrote. */
  async function written(action: () => Promise<unknown>, wanted: string[]): Promise<LogLine[]> {
    const before = lines().length
    await action()
    await vi.waitFor(() => {
      const events = lines().slice(before).map(line => line.event)
      for (const event of wanted) expect(events).toContain(event)
    })
    return lines().slice(before)
  }

  function login(identifier: string, password: string, headers: Record<string, string> = { origin: SITE_URL }): Promise<Response> {
    return fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ identifier, password }) })
  }

  it('records a failed and a successful sign-in with the route, a request id and a hashed visitor, and nothing the visitor typed', async () => {
    const got = await written(async () => {
      await login(testUsers.reader.username, 'no-es-esta-1')
      await login(testUsers.reader.username, testUsers.reader.password)
    }, ['auth.failure', 'auth.login.success'])
    const failure = got.find(line => line.event === 'auth.failure')!
    expect(failure).toMatchObject({ level: 'warn', route: '/api/auth/login', cause: 'invalidCredentials' })
    expect(failure.requestId).toMatch(/^[0-9a-f-]{36}$/)
    expect(failure.visitor).toMatch(/^[0-9a-f]{12}$/)
    expect(got.find(line => line.event === 'auth.login.success')).toMatchObject({ level: 'info', route: '/api/auth/login' })
    expect(JSON.stringify(got)).not.toMatch(/no-es-esta-1|lectora-segura-1|lectora|example\.com|mock-jwt/)
  })

  it('records a request from another origin and a draft request without a session', async () => {
    const got = await written(async () => {
      await login(testUsers.reader.username, testUsers.reader.password, { origin: 'https://otro.sitio' })
      await fetch('/api/drafts')
    }, ['authz.origin-refused', 'authz.draft-refused'])
    expect(got.find(line => line.event === 'authz.origin-refused')).toMatchObject({ level: 'warn', route: '/api/auth/login' })
    expect(got.find(line => line.event === 'authz.draft-refused')).toMatchObject({ level: 'warn', cause: 'noSession' })
    expect(JSON.stringify(got)).not.toContain('otro.sitio')
  })

  it('records a body the schema refused by field name, never by value', async () => {
    const got = await written(() => login('', 'a-secret-value'), ['input.refused'])
    const refused = got.find(line => line.event === 'input.refused')!
    expect(refused).toMatchObject({ level: 'warn', route: '/api/auth/login' })
    expect(refused.cause).toContain('identifier')
    expect(JSON.stringify(got)).not.toContain('a-secret-value')
  })

  it('records a refused newsletter token without the token', async () => {
    const got = await written(() => fetch('/api/newsletter/unsubscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'x' }) }), ['input.refused'])
    expect(got.find(line => line.event === 'input.refused')).toMatchObject({ level: 'warn', route: '/api/newsletter/unsubscribe', cause: 'invalidToken' })
    expect(JSON.stringify(got)).not.toMatch(/guessed|"x"/)
  })

  it('records a sign-out, a common password, a body over the cap and a refused query', async () => {
    const got = await written(async () => {
      await fetch('/api/auth/logout', { method: 'POST', headers: { origin: SITE_URL } })
      await fetch('/api/auth/reset-password', { method: 'POST', headers: { 'origin': SITE_URL, 'content-type': 'application/json' }, body: JSON.stringify({ code: 'some-code', password: 'password1234', passwordConfirmation: 'password1234' }) })
      await login('someone', 'x'.repeat(100 * 1024))
      await fetch('/api/about?locale=zz-invalid')
    }, ['auth.logout', 'auth.failure', 'input.refused'])
    expect(got.map(line => line.cause).filter(Boolean)).toEqual(expect.arrayContaining(['commonPassword', 'payloadTooLarge']))
    expect(got.find(line => line.event === 'auth.logout')).toMatchObject({ level: 'info', route: '/api/auth/logout' })
    expect(JSON.stringify(got)).not.toMatch(/password1234|zz-invalid|some-code/)
  })

  it('records a failed analytics proxy call, a dropped connection and a redirect alike, without the query', async () => {
    const statuses: number[] = []
    const got = await written(async () => {
      statuses.push((await fetch('/bd.js', { headers: { 'x-mock-redirect': '1' }, redirect: 'manual' })).status)
      statuses.push((await fetch('/api/bd?token=secret-in-query', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mock-destroy': '1' }, body: '{}' })).status)
    }, ['analytics.proxy'])
    const proxy = got.filter(line => line.event === 'analytics.proxy')
    expect(proxy).toHaveLength(2)
    // The visitor's answer is a 502 either way, and the logged route has no query
    expect(statuses).toEqual([502, 502])
    expect(proxy.map(line => line.route).sort()).toEqual(['/api/bd', '/bd.js'])
    expect(proxy.every(line => line.level === 'error' && /^upstream 502/.test(line.cause ?? '') && /^[0-9a-f-]{36}$/.test(line.requestId ?? ''))).toBe(true)
    expect(JSON.stringify(got)).not.toContain('secret-in-query')
  })

  it('records a rate-limit hit with its bucket', async () => {
    const relation = 'api::article.article:doc-vue'
    const body = JSON.stringify({ author: { name: 'Bot', email: 'bot-log@example.com' }, content: 'Again.' })
    const got = await written(async () => {
      for (let i = 0; i < 11; i++) {
        await fetch(`/api/comments?relation=${relation}`, { method: 'POST', headers: { 'origin': SITE_URL, 'content-type': 'application/json', 'x-forwarded-for': '2001:db8:99:1::1' }, body })
      }
    }, ['limit.rate'])
    expect(got.find(line => line.event === 'limit.rate')).toMatchObject({ level: 'warn', cause: 'commentPerIp' })
    expect(JSON.stringify(got)).not.toMatch(/2001:db8|bot-log@example\.com/)
  })
})

describe('problem details', () => {
  const JSON_HEADERS = { 'origin': SITE_URL, 'content-type': 'application/json' }

  interface Problem {
    type: string
    title: string
    status: number
    detail: string
    code: string
    statusCode: number
    statusMessage: string
    message: string
    data?: { code?: string }
  }

  async function problemOf(response: Response): Promise<Problem> {
    expect(response.headers.get('content-type')).toMatch(/^application\/problem\+json/)
    return await response.json() as Problem
  }

  it.each([
    ['400', () => fetch('/api/posts/a%20b'), 400, 'invalidRequest'],
    ['401', () => fetch('/api/auth/change-password', { method: 'POST', headers: JSON_HEADERS, body: '{}' }), 401, 'unauthorized'],
    ['403', () => fetch('/api/auth/login', { method: 'POST', headers: { ...JSON_HEADERS, origin: 'https://other.example' }, body: '{}' }), 403, 'forbiddenOrigin'],
    ['404', () => fetch('/api/posts/unknown-slug'), 404, 'notFound'],
    ['429', () => fetch('/api/auth/login', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ identifier: testUsers.rateLimited.username, password: testUsers.rateLimited.password }) }), 429, 'tooManyRequests'],
    ['502', () => fetch('/api/posts/broken-article'), 502, 'upstreamUnavailable'],
    ['400 token', () => fetch('/api/newsletter/confirm', { method: 'POST', headers: JSON_HEADERS, body: '{}' }), 400, 'invalidToken'],
    ['400 unsubscribe token', () => fetch('/api/newsletter/unsubscribe', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ token: 'bad token' }) }), 400, 'invalidToken'],
    ['404 module off', () => {
      mock.modules.comments = false
      return fetch('/api/comments?relation=api::article.article:doc-vue')
    }, 404, 'notFound'],
    ['405', () => fetch('/api/posts', { method: 'PROPFIND' }), 405, 'methodNotAllowed'],
    ['413', () => fetch('/api/comments?relation=api::article.article:doc-vue', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ content: 'x'.repeat(70_000) }) }), 413, 'payloadTooLarge'],
  ] as const)('answers a %s as application/problem+json, with the legacy members', async (_name, call, status, code) => {
    const response = await call()
    expect(response.status).toBe(status)
    const body = await problemOf(response)
    expect(body).toMatchObject({ type: 'about:blank', status, statusCode: status, code })
    expect(body.title).toEqual(expect.any(String))
    expect(body.detail).toEqual(expect.any(String))
    expect(body.statusMessage).toEqual(expect.any(String))
    expect(body.message).toEqual(expect.any(String))
    if (status === 502) expect(response.headers.get('cache-control')).toBe('no-store')
    // Every error carries its code in data.code; the auth codes are also the status message
    expect(body.data?.code).toBe(code)
    if (['unauthorized', 'forbiddenOrigin', 'tooManyRequests'].includes(code)) expect(body.statusMessage).toBe(code)
    // The detail is fixed text: nothing from Strapi, no URL
    expect(body.detail).not.toContain(mock.url)
    expect(body.detail).not.toMatch(/https?:\/\/|strapi/i)
  })

  it('keeps Retry-After on a rate-limited answer', async () => {
    const relation = 'api::article.article:doc-vue'
    const send = (): Promise<Response> => fetch(`/api/comments?relation=${relation}`, { method: 'POST', headers: { ...JSON_HEADERS, 'x-forwarded-for': '2001:db8:79:1::1' }, body: JSON.stringify({ author: { name: 'Bot', email: 'bot-pd@example.com' }, content: 'Again.' }) })
    let last = await send()
    for (let i = 0; i < 12 && last.status !== 429; i++) last = await send()
    expect(last.status).toBe(429)
    expect(Number(last.headers.get('retry-after'))).toBeGreaterThan(0)
    expect((await problemOf(last)).code).toBe('tooManyRequests')
  })

  it('does not copy a Strapi message into detail', async () => {
    mock.failures.about = true
    const response = await fetch('/api/about?locale=es')
    expect(response.status).toBe(502)
    const body = await problemOf(response)
    expect(body.detail).toBe('The content service failed or is unreachable.')
  })

  it('keeps the Nuxt error page for a page', async () => {
    const response = await fetch('/blog/no-such-article', { headers: { accept: 'text/html' } })
    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toMatch(/^text\/html/)
  })
})

describe('the built-in theme store under /_t/', () => {
  const digests = themeDigests

  it('serves the stylesheet of the active theme, immutable and sandboxed, with its URLs under its own digest', async () => {
    const { digest } = digests()
    const response = await fetch(`/_t/${digest}/theme.css`, { headers: { 'accept-encoding': 'identity' } })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/css; charset=utf-8')
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('content-security-policy')).toContain('sandbox')
    const css = await response.text()
    expect(css).toContain(`/_t/${digest}/fonts/`)
    expect(css).not.toMatch(/url\(["']?\/fonts\//)
  })

  it('negotiates brotli and serves the data file and the fonts', async () => {
    const { digest } = digests()
    const compressed = await fetch(`/_t/${digest}/theme.css`, { headers: { 'accept-encoding': 'br' } })
    expect(compressed.headers.get('content-encoding')).toBe('br')
    expect(compressed.headers.get('vary')).toBe('Accept-Encoding')
    const runtime = (await (await fetch(`/_t/${digest}/runtime.json`)).json()) as { id: string, fonts: Array<{ url: string }> }
    expect(runtime.id).toBeTruthy()
    const font = await fetch(runtime.fonts[0]!.url)
    expect(font.status).toBe(200)
    expect(font.headers.get('content-type')).toBe('font/woff2')
  })

  it('names the theme\'s own images by digest in the page, and they are served', async () => {
    const { digest } = digests()
    const html = await (await fetch('/')).text()
    const urls = [...new Set(html.match(new RegExp(`/_t/${digest}/images/[\\w./-]+`, 'g')))]
    expect(urls.length).toBeGreaterThan(0)
    expect(html).not.toMatch(/\/theme\/images\/(favicon|og)/)
    for (const url of urls) expect((await fetch(url)).status, url).toBe(200)
  })

  it('puts the theme data in the payload for the client, without the palette or the messages', async () => {
    const { digest } = digests()
    const html = await (await fetch('/')).text()
    const payload = /<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ''
    expect(payload).toContain(digest)
    expect(payload).toContain('myc-theme-data')
    expect(payload).not.toContain('surface-sunken')
  })

  // The messages are also in the payload: the text the page renders is what a parser keeps once it drops every tag and script
  const withoutPayload = (html: string): string => sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })

  it('renders the theme text in the language of the page, and no request sees another request\'s language', async () => {
    const english = 'Made in Bogotá, Colombia'
    const spanish = 'Hecho en Bogotá, Colombia'
    const pages = await Promise.all(Array.from({ length: 12 }, async (_, index) => {
      const path = index % 2 === 0 ? '/' : '/es'
      return { path, html: withoutPayload(await (await fetch(path)).text()) }
    }))
    for (const { path, html } of pages) {
      expect(html, path).toContain(path === '/' ? english : spanish)
      expect(html, path).not.toContain(path === '/' ? spanish : english)
    }
    // After Spanish pages, an English one still gets English: the shared messages were not written to
    const after = withoutPayload(await (await fetch('/')).text())
    expect(after).toContain(english)
    expect(after).not.toContain(spanish)
  })

  it('sends the messages of the page\'s locale in the payload and the rest from the immutable file', async () => {
    const { digest } = digests()
    const html = await (await fetch('/es')).text()
    const payload = /<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ''
    expect(payload).toContain('myc-theme-messages')
    expect(payload).not.toContain('Made in Bogotá')
    const file = (await (await fetch(`/_t/${digest}/runtime.json`)).json()) as { messages: Record<string, unknown> }
    expect(Object.keys(file.messages).sort()).toEqual(['en', 'es'])
  })

  it('answers the same empty 404 for an unknown digest, a theme this site does not serve and an unknown file', async () => {
    const { digest, other } = digests()
    const missing = [`/_t/${'0'.repeat(64)}/theme.css`, `/_t/${other}/theme.css`, `/_t/${digest}/nope.css`, `/_t/${digest}/manifest.json`, `/_t/${digest}/theme.css.br`, `/_t/${digest}/fonts/..%2ftheme.css`, '/_t/not-a-digest/theme.css', `/_t/${digest}/`, `/_t/${digest}`]
    for (const path of missing) {
      const response = await fetch(path)
      expect(response.status, path).toBe(404)
      expect(await response.text(), path).toBe('')
    }
  })
})
