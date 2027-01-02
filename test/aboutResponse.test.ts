import { describe, expect, it } from 'vitest'
import { aboutSchema } from '~/schemas/blocks'
import { publicAbout } from '../server/lib/publicShapes'
import type { StrapiAbout } from '~/interfaces'
import { aboutBlocks } from '../e2e/fixtures/about.mjs'

// The mock CMS answer of e2e/, reduced by the route's allow-list as `GET /api/about` does
const about = publicAbout({
  id: 1,
  documentId: 'about',
  title: 'About',
  locale: 'en',
  blocks: aboutBlocks('en'),
  seo: { id: 43, metaTitle: 'About', metaDescription: 'About the author', metaImage: { url: '/uploads/about-og.png' }, createdAt: 'dropped' },
  createdAt: 'dropped',
} as unknown as StrapiAbout)

describe('aboutSchema', () => {
  it('accepts what GET /api/about sends, with every About block of the fixture', () => {
    const parsed = aboutSchema.parse(about)
    expect(parsed.blocks.map(block => block.__component)).toEqual(expect.arrayContaining(['about.profile', 'about.projects', 'about.contact']))
    expect(parsed.blocks).toHaveLength(about.blocks.length)
  })

  it('accepts the badges of a project, with what the CMS stores about a mark left out', () => {
    const blocks = [{ id: 1, __component: 'about.projects', projects: [{ id: 1, title: 'x', visual: 'none', stack: [], badges: [
      { id: 1, label: 'Koa', icon: null, customIcon: { id: 2, url: '/uploads/koa.svg', width: 48, height: 48, hash: 'dropped' }, url: 'https://koajs.com', createdAt: 'dropped' },
      { id: 2, label: 'i18n', icon: 'world', customIcon: null, url: null },
    ] }] }]
    const sent = publicAbout({ id: 1, documentId: 'about', title: null, locale: 'es', seo: null, blocks } as unknown as StrapiAbout)
    expect(aboutSchema.parse(sent).blocks).toMatchObject([{ projects: [{ badges: [
      { id: 1, label: 'Koa', icon: null, customIcon: { id: 2, url: '/uploads/koa.svg', width: 48, height: 48 }, url: 'https://koajs.com' },
      { id: 2, label: 'i18n', icon: 'world', customIcon: null, url: null },
    ] }] }])
    expect(JSON.stringify(sent)).not.toContain('dropped')
  })

  it('accepts the null SEO and title the CMS sends for an empty component and an untitled page', () => {
    const block = { id: 1, __component: 'shared.rich-text', body: 'A **page**.', html: '<p>A <strong>page</strong>.</p>' }
    expect(aboutSchema.parse({ id: 1, documentId: 'a', title: null, locale: 'en', seo: null, blocks: [block] }).blocks).toEqual([block])
  })

  it('takes the topics of any category slug, since the CMS defines them (ADR 0016)', () => {
    expect(aboutSchema.safeParse({ ...about, blocks: [{ id: 1, __component: 'about.topics', topics: [{ id: 1, category: 'cooking', title: 'x' }] }] }).success).toBe(true)
  })

  it('rejects an unknown block, a category that is not a slug and an extra key', () => {
    expect(aboutSchema.safeParse({ ...about, blocks: [{ id: 1, __component: 'about.unknown' }] }).success).toBe(false)
    expect(aboutSchema.safeParse({ ...about, blocks: [{ id: 1, __component: 'about.topics', topics: [{ id: 1, category: 'Not A Slug', title: 'x' }] }] }).success).toBe(false)
    expect(aboutSchema.safeParse({ ...about, extra: 1 }).success).toBe(false)
    expect(aboutSchema.safeParse({ ...about, title: undefined }).success).toBe(false)
  })
})
